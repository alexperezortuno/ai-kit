import { describe, expect, it } from 'vitest';
import { normalizeList, normalizeTarget } from '../src/cli/normalize.js';
import { createProgram, parseOptions, runCli } from '../src/cli/program.js';

function parse(arguments_: string[]) {
  const program = createProgram('0.1.0');
  program.parse(arguments_, { from: 'user' });
  return parseOptions(program);
}

describe('AIK-001 option normalization', () => {
  it('uses approved defaults after a selector is supplied', () => {
    expect(parse(['--lang', 'Go'])).toMatchObject({
      languages: ['go'],
      frameworks: [],
      databases: [],
      runtime: 'opencode',
      provider: null,
      workflow: 'simple',
      skills: [],
      target: '.',
      dryRun: false,
      json: false,
    });
  });

  it('normalizes CSV and repeated lists with stable deduplication', () => {
    expect(
      parse([
        '--lang',
        ' Go, angular ',
        '--lang',
        'go,rust',
        '--framework',
        'Gin',
        '--framework',
        'echo',
        '--db',
        'PostgreSQL,sqlite',
        '--skills',
        'Ponytail,review',
        '--skills',
        'review',
      ]),
    ).toMatchObject({
      languages: ['go', 'angular', 'rust'],
      frameworks: ['gin', 'echo'],
      databases: ['postgresql', 'sqlite'],
      skills: ['ponytail', 'review'],
    });
  });

  it.each(['', ' ', 'go,,rust', 'go, ', 'go rust', 'go_1', '-go'])(
    'rejects invalid list value %j',
    (value) => {
      expect(() => normalizeList([value], '--lang')).toThrow();
    },
  );

  it('preserves target path text and rejects empty targets', () => {
    expect(normalizeTarget('folder with spaces/project')).toBe(
      'folder with spaces/project',
    );
    expect(() => normalizeTarget('  ')).toThrow();
  });

  it('returns argument errors without terminating the test runner', () => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const result = runCli(['--runtime', 'opencode'], '0.1.0', {
      stdout: (text) => stdout.push(text),
      stderr: (text) => stderr.push(text),
    });
    expect(result.code).toBe(2);
    expect(stdout).toEqual([]);
    expect(stderr.join('')).toContain('At least one');
  });

  it.each([
    ['--target', '--target'],
    ['--target', '-t'],
    ['-t', '--target'],
    ['--runtime', '--runtime'],
    ['--provider', '--provider'],
    ['--workflow', '--workflow'],
  ])('rejects repeated scalar option %s then %s', (first, second) => {
    const stdout: string[] = [];
    const stderr: string[] = [];
    const result = runCli(
      ['--lang', 'go', first, 'first', second, 'second'],
      '0.1.0',
      {
        stdout: (text) => stdout.push(text),
        stderr: (text) => stderr.push(text),
      },
    );

    expect(result.code).toBe(2);
    expect(stdout).toEqual([]);
    expect(stderr.join('')).toContain('may only be specified once');
  });

  it('does not share scalar occurrence state between invocations', () => {
    const first = runCli(['--lang', 'go', '--target', 'first'], '0.1.0', {
      stdout: () => undefined,
      stderr: () => undefined,
    });
    const second = runCli(['--lang', 'go', '--target', 'second'], '0.1.0', {
      stdout: () => undefined,
      stderr: () => undefined,
    });

    expect(first.code).toBe(0);
    expect(second.code).toBe(0);
  });

  it('parses kit option correctly', () => {
    expect(parse(['--lang', 'go', '--kit', 'blender'])).toMatchObject({
      languages: ['go'],
      frameworks: [],
      databases: [],
      runtime: 'opencode',
      provider: null,
      workflow: 'simple',
      skills: [],
      kit: 'blender',
      target: '.',
      dryRun: false,
      json: false,
    });
  });

  it('allows kit without language selection', () => {
    expect(parse(['--kit', 'blender'])).toMatchObject({
      languages: [],
      frameworks: [],
      databases: [],
      runtime: 'opencode',
      provider: null,
      workflow: 'simple',
      skills: [],
      kit: 'blender',
      target: '.',
      dryRun: false,
      json: false,
    });
  });
});
