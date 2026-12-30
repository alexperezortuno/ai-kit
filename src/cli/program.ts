import { Command, CommanderError } from 'commander';
import { access } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PackRegistry } from '../packs/registry.js';
import type { PackType, PackId } from '../packs/schema.js';
import {
  executeManagedInstallation,
  planManagedInstallation,
  applyKitTemplateSelection,
} from '../installation/index.js';
import { loadPackRegistry } from '../packs/loader.js';
import { resolvePacks } from '../packs/resolver.js';
import { CliArgumentError, CliOptions, defaultOptions } from './options.js';
import {
  normalizeList,
  normalizeScalar,
  normalizeTarget,
} from './normalize.js';
import {
  findMcpServer,
  getMcpServerNames,
  type McpServerDefinition,
} from '../mcp/catalog.js';
import { sha256Text } from '../manifest/hashing.js';
import {
  loadInstallationManifest,
  publishInitialManifest,
} from '../manifest/store.js';
import { validateInstallationManifest } from '../manifest/schema.js';
import { readFile } from 'node:fs/promises';

function yamlQuote(value: string): string {
  // Emit a plain scalar only when it is unambiguous in YAML; otherwise quote.
  if (
    /^[A-Za-z][A-Za-z0-9._/-]*$/.test(value) &&
    !/^(true|false|null|yes|no|on|off|y|n|~)$/i.test(value)
  ) {
    return value;
  }
  return `"${value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')}"`;
}

function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

function rejectRepeated(
  option: string,
  value: string,
  previous: string | undefined,
): string {
  if (previous !== undefined) {
    throw new CliArgumentError(
      `Option "${option}" may only be specified once.`,
    );
  }
  return value;
}

export function createProgram(version: string): Command {
  const program = new Command();
  program
    .name('ai-kit')
    .description(
      'Parse AI Kit technology selections without modifying projects.',
    )
    .version(version, '-V, --version')
    .helpOption('-h, --help')
    .option('-l, --lang <value>', 'language selector', collect)
    .option('-f, --framework <value>', 'framework selector', collect)
    .option('--db <value>', 'database selector', collect)
    .option(
      '--runtime <value>',
      'runtime selector',
      (value, previous: string | undefined) =>
        rejectRepeated('--runtime', value, previous),
    )
    .option(
      '--provider <value>',
      'provider selector',
      (value, previous: string | undefined) =>
        rejectRepeated('--provider', value, previous),
    )
    .option(
      '--workflow <value>',
      'workflow selector',
      (value, previous: string | undefined) =>
        rejectRepeated('--workflow', value, previous),
    )
    .option('--skills <value>', 'skill selector', collect)
    .option(
      '--kit <value>',
      'kit selector',
      (value, previous: string | undefined) =>
        rejectRepeated('--kit', value, previous),
    )
    .option(
      '-t, --target <path>',
      'target path',
      (value, previous: string | undefined) =>
        rejectRepeated('--target', value, previous),
    )
    .option('--dry-run', 'report parsed arguments without changing files')
    .option('--json', 'write one JSON result document')
    .option('--apm', 'generate project-local apm.yml')
    .option('--mcp <value>', 'mcp server selector', collect);

  program.allowUnknownOption(false).allowExcessArguments(false);
  return program;
}

export function parseOptions(program: Command): CliOptions {
  const raw = program.opts<{
    lang?: string[];
    framework?: string[];
    db?: string[];
    runtime?: string;
    provider?: string;
    workflow?: string;
    skills?: string[];
    kit?: string;
    target?: string;
    dryRun?: boolean;
    json?: boolean;
    apm?: boolean;
    mcp?: string[];
  }>();

  const mcpNames = normalizeList(raw.mcp, '--mcp');
  const validMcpNames = getMcpServerNames();
  for (const name of mcpNames) {
    if (!validMcpNames.includes(name)) {
      throw new CliArgumentError(
        `Invalid MCP server name "${name}". Available servers: ${validMcpNames.join(', ')}`,
      );
    }
  }

  const options: CliOptions = {
    ...defaultOptions,
    languages: normalizeList(raw.lang, '--lang'),
    frameworks: normalizeList(raw.framework, '--framework'),
    databases: normalizeList(raw.db, '--db'),
    runtime: normalizeScalar(raw.runtime, '--runtime', defaultOptions.runtime),
    provider:
      raw.provider === undefined
        ? null
        : normalizeScalar(raw.provider, '--provider', ''),
    workflow: normalizeScalar(
      raw.workflow,
      '--workflow',
      defaultOptions.workflow,
    ),
    skills: normalizeList(raw.skills, '--skills'),
    kit: raw.kit,
    target: normalizeTarget(raw.target),
    dryRun: raw.dryRun ?? false,
    json: raw.json ?? false,
    apm: raw.apm ?? false,
    mcp: mcpNames,
  };

  // Kit option can bypass language/framework/database requirement
  // since some kits like Blender don't require language selection
  if (!options.kit) {
    if (
      options.languages.length === 0 &&
      options.frameworks.length === 0 &&
      options.databases.length === 0
    ) {
      throw new CliArgumentError(
        'At least one --lang, --framework, or --db selector is required.',
      );
    }
  }
  return options;
}

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

export interface CliRunResult {
  code: number;
  options?: CliOptions;
}

export async function requestedPackIds(
  options: CliOptions,
  registry: PackRegistry,
): Promise<PackId[]> {
  const ids: Set<PackId> = new Set(['core/base', 'runtime/opencode']);

  const findAndAdd = (type: PackType, name: string) => {
    const pack = registry.findByAlias(type, name);
    if (pack) ids.add(pack.id);
  };

  // Angular shorthand: -l angular selects the Angular framework pack.
  for (const lang of options.languages) {
    if (lang === 'angular') findAndAdd('framework', 'angular');
    else findAndAdd('language', lang);
  }

  for (const framework of options.frameworks) {
    findAndAdd('framework', framework);
  }

  findAndAdd('workflow', options.workflow);
  if (options.provider) {
    findAndAdd('provider', options.provider);
  }

  // Handle kit option
  if (options.kit) {
    // The kit option should resolve to a specific pack
    findAndAdd('kit', options.kit);
  }

  return [...ids].sort();
}

export function runCli(
  argv: string[],
  version: string,
  io: CliIo = { stdout: console.log, stderr: console.error },
): CliRunResult {
  const program = createProgram(version);
  program.configureOutput({
    writeOut: io.stdout,
    writeErr: io.stderr,
    outputError: (message, write) => write(message),
  });
  program.exitOverride();

  try {
    program.parse(argv, { from: 'user' });
    const options = parseOptions(program);
    const serializableOptions = { ...options, json: undefined };
    const output = {
      status: 'parsed',
      installationImplemented: false,
      ...serializableOptions,
    };
    if (options.json) {
      io.stdout(`${JSON.stringify(output)}\n`);
    } else {
      io.stdout(
        [
          `AI Kit ${version}`,
          '',
          `Languages: ${options.languages.join(', ')}`,
          `Frameworks: ${options.frameworks.join(', ')}`,
          `Databases: ${options.databases.join(', ')}`,
          `Runtime: ${options.runtime}`,
          `Provider: ${options.provider ?? 'none'}`,
          `Workflow: ${options.workflow}`,
          `Skills: ${options.skills.join(', ')}`,
          `Target: ${options.target}`,
          `Dry run: ${options.dryRun}`,
          '',
          'Arguments parsed successfully.',
          'Pack installation is not implemented yet.',
          '',
        ].join('\n'),
      );
    }
    return { code: 0, options };
  } catch (error) {
    if (error instanceof CommanderError) {
      return { code: error.exitCode === 0 ? 0 : 2 };
    }
    if (error instanceof CliArgumentError) {
      io.stderr(`ai-kit: error: ${error.message}\n`);
      return { code: 2 };
    }
    io.stderr(
      `ai-kit: internal error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return { code: 1 };
  }
}

export async function runCliInstallation(
  argv: string[],
  version: string,
  io: CliIo = { stdout: console.log, stderr: console.error },
): Promise<CliRunResult> {
  const program = createProgram(version);
  program.configureOutput({
    writeOut: io.stdout,
    writeErr: io.stderr,
    outputError: (message, write) => write(message),
  });
  program.exitOverride();

  try {
    program.parse(argv, { from: 'user' });
    const options = parseOptions(program);

    // --mcp requires --apm
    if (options.mcp.length > 0 && !options.apm) {
      throw new CliArgumentError(
        'MCP selection requires --apm flag. Use --apm --mcp to enable MCP servers.',
      );
    }

    if (
      options.dryRun ||
      options.json ||
      options.databases.length > 0 ||
      options.skills.length > 0
    )
      return runCli(argv, version, io);
    try {
      await access(resolve(options.target));
    } catch {
      return runCli(argv, version, io);
    }

    // Detect missing APM before any installation writes
    if (options.mcp.length > 0) {
      const { spawnSync } = await import('node:child_process');
      const apmCheck = spawnSync('apm', ['--version'], { stdio: 'ignore' });
      if (apmCheck.error || (apmCheck.status !== null && apmCheck.status !== 0)) {
        throw new CliArgumentError(
          'APM is required for MCP installation but not found in PATH.',
        );
      }
    }

    const registry = await loadPackRegistry();
    const resolution = resolvePacks(
      registry,
      await requestedPackIds(options, registry),
    );
    const effectiveResolution = applyKitTemplateSelection(resolution);
    const plan = await planManagedInstallation(effectiveResolution, {
      target: options.target,
      context: {
        workflow: options.workflow,
        provider: options.provider ?? 'default',
      },
    });
    const result = await executeManagedInstallation(plan);

    // Generate apm.yml if --apm is specified
    if (options.apm) {
      await generateApmYml(options.target, options.mcp, options);
    }

    // Native APM dependency installation for MCP servers
    if (options.mcp.length > 0) {
      const { spawnSync } = await import('node:child_process');

      const apmResult = spawnSync('apm', ['install', '--only', 'mcp'], {
        cwd: resolve(options.target),
        encoding: 'utf8',
      });
      if (apmResult.status !== 0) {
        throw new CliArgumentError(
          `Native APM installation failed: ${apmResult.stderr}`,
        );
      }
    }

    const output = {
      status: result.status === 'NO_OP' ? 'unchanged' : 'installed',
      installationImplemented: true,
      ...{ ...options, json: undefined },
      created: result.created,
      skipped: result.skipped,
    };
    if (options.json) io.stdout(`${JSON.stringify(output)}\n`);
    else {
      io.stdout(
        [
          `AI Kit ${version}`,
          '',
          `Installed OpenCode kit for: ${options.languages.join(', ')}`,
          `Target: ${options.target}`,
          `Status: ${result.status}`,
          `Created: ${result.created.length}`,
          `Skipped: ${result.skipped.length}`,
          '',
        ].join('\n'),
      );
    }
    return { code: 0, options };
  } catch (error) {
    if (error instanceof CommanderError)
      return { code: error.exitCode === 0 ? 0 : 2 };
    if (error instanceof CliArgumentError) {
      io.stderr(`ai-kit: error: ${error.message}\n`);
      return { code: 2 };
    }
    io.stderr(
      `ai-kit: internal error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return { code: 1 };
  }
}

async function generateApmYml(
  target: string,
  mcpServers: string[],
  options: CliOptions,
): Promise<void> {
  // Validate --mcp requires --apm
  if (mcpServers.length > 0 && !options.apm) {
    throw new CliArgumentError(
      'MCP selection requires --apm flag. Use --mcp only with --apm.',
    );
  }

  // Validate Angular MCP requires Angular framework
  const angularMcp = mcpServers.find((name) => name === 'angular');
  if (angularMcp) {
    const frameworkAngular = options.frameworks.includes('angular');
    const shorthandAngular = options.languages.includes('angular');
    if (!frameworkAngular && !shorthandAngular) {
      throw new CliArgumentError(
        'Angular MCP requires Angular framework selection (--framework angular or -l angular).',
      );
    }
  }

  // Read existing apm.yml to preserve user-managed APM dependencies
  let existingApmSection = '  apm: []';
  const apmYmlPath = resolve(target, 'apm.yml');
  try {
    const existingContent = await readFile(apmYmlPath, 'utf8');
    const lines = existingContent.split('\n');
    const apmIndex = lines.findIndex((line) => /^\s{2}apm:/.test(line));
    if (apmIndex !== -1) {
      const collected = [lines[apmIndex]];
      for (let i = apmIndex + 1; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim() === '' || /^\s{3,}/.test(line)) {
          collected.push(line);
        } else {
          break;
        }
      }
      const trimmedTrailing = [...collected];
      while (trimmedTrailing.length && trimmedTrailing[trimmedTrailing.length - 1].trim() === '') {
        trimmedTrailing.pop();
      }
      const section = trimmedTrailing.join('\n');
      if (section.trim() !== 'apm: []') {
        existingApmSection = section;
      }
    }
  } catch {
    // File doesn't exist yet, will create new
  }

  // Build APM project structure with server-specific configurations
  const getMcpArgs = (name: string, server: McpServerDefinition): string[] => {
    if (name === 'memory') {
      return [
        '-y',
        '@modelcontextprotocol/server-memory',
      ];
    }
    if (name === 'filesystem') {
      return [
        '-y',
        '@modelcontextprotocol/server-filesystem',
        target,
      ];
    }
    if (name === 'angular') {
      return ['-y', '@angular/cli', 'mcp'];
    }
    return server.args;
  };

  const getMcpEnv = (name: string): Record<string, string> | undefined => {
    if (name === 'memory') {
      const memoryPath = `${target}/.ai-kit/memory.json`;
      return { MEMORY_FILE_PATH: memoryPath };
    }
    return undefined;
  };

  const mcpEntries = mcpServers
    .map((name) => {
      const server = findMcpServer(name);
      if (!server) {
        throw new CliArgumentError(`Invalid MCP server name "${name}".`);
      }

      const args = getMcpArgs(name, server);

      let entry = `    - name: ${yamlQuote(name)}\n`;
      entry += `      registry: false\n`;
      entry += `      transport: stdio\n`;
      entry += `      command: ${yamlQuote(server.command)}\n`;
      entry += `      args:\n`;
      for (const arg of args) {
        entry += `        - ${yamlQuote(arg)}\n`;
      }
      const env = getMcpEnv(name);
      if (env) {
        entry += `      env:\n`;
        for (const [key, value] of Object.entries(env)) {
          entry += `        ${yamlQuote(key)}: ${yamlQuote(value)}\n`;
        }
      }
      return entry;
    })
    .join('');

  const apmYmlContent = `name: ai-kit-project
version: 0.1.0
description: AI Kit project with APM configuration
author: alexperezortuno
# Which agent platforms to deploy to.
# Resolution order: --target flag > this field > 'apm config set target'
# > auto-detect from filesystem.
# Accepted values: agent-skills, antigravity, claude, codex, copilot, cursor, gemini, grok-bot, grok-build, hermes, kiro, opencode, pi, windsurf
targets:
  - opencode
dependencies:
${existingApmSection}
  mcp:
${mcpEntries}includes: auto
scripts: {}
`;

  // Write the apm.yml file
  const fs = await import('node:fs/promises');
  await fs.writeFile(apmYmlPath, apmYmlContent);
}