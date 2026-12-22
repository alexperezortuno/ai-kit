import { Command, CommanderError } from 'commander';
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
    target: normalizeTarget(raw.target),
    dryRun: raw.dryRun ?? false,
    json: raw.json ?? false,
  };

  if (
    options.languages.length === 0 &&
    options.frameworks.length === 0 &&
    options.databases.length === 0
  ) {
    throw new CliArgumentError(
      'At least one --lang, --framework, or --db selector is required.',
    );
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
