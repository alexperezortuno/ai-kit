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
    .option('--json', 'write one JSON result document');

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
  }>();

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
