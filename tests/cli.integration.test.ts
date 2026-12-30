import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const executable = resolve(root, 'dist/src/cli.js');

function run(
  arguments_: string[],
  cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-')),
) {
  return spawnSync(process.execPath, [executable, ...arguments_], {
    cwd,
    encoding: 'utf8',
  });
}

describe('AIK-001 compiled CLI', () => {
  it('prints help and package version without selectors', () => {
    const help = run(['--help']);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain('Usage: ai-kit');
    expect(help.stderr).toBe('');

    const version = run(['--version']);
    expect(version.status).toBe(0);
    expect(version.stdout.trim()).toBe('0.1.0');
    expect(version.stderr).toBe('');
  });

  it('prints deterministic valid JSON and separates errors', () => {
    const arguments_ = [
      '-l',
      'Go,angular',
      '-l',
      'go',
      '--framework',
      'Gin',
      '--db',
      'PostgreSQL',
      '--runtime',
      'OpenCode',
      '--provider',
      'Future-Provider',
      '--workflow',
      'Audited',
      '--skills',
      'Ponytail',
      '--target',
      'folder with spaces',
      '--dry-run',
      '--json',
    ];
    const first = run(arguments_);
    const second = run(arguments_);
    expect(first.status).toBe(0);
    expect(first.stderr).toBe('');
    expect(first.stdout).toBe(second.stdout);
    expect(JSON.parse(first.stdout)).toEqual({
      status: 'parsed',
      installationImplemented: false,
      languages: ['go', 'angular'],
      frameworks: ['gin'],
      databases: ['postgresql'],
      runtime: 'opencode',
      provider: 'future-provider',
      workflow: 'audited',
      skills: ['ponytail'],
      target: 'folder with spaces',
      dryRun: true,
      apm: false,
      mcp: [],
    });
  });

  it.each([
    [['--unknown'], 'unknown option', 2],
    [['-l'], 'option', 2],
    [['--lang', 'go', 'unexpected'], 'too many arguments', 2],
    [['--lang', 'go', '--runtime', 'one', '--runtime', 'two'], 'only', 2],
    [['--lang', 'go,,rust'], 'Invalid', 2],
    [['--lang', 'future-language'], '', 0],
  ])(
    'handles command line case %j',
    (arguments_, expectedError, expectedStatus) => {
      const result = run(arguments_);
      expect(result.status).toBe(expectedStatus);
      expect(result.stderr).toContain(expectedError);
      if (expectedError) expect(result.stdout).toBe('');
    },
  );

  it.each([
    [['-l', 'go', '-t', 'first', '-t', 'second']],
    [['-l', 'go', '--target', 'first', '--target', 'second']],
    [['-l', 'go', '-t', 'first', '--target', 'second']],
    [['-l', 'go', '--target', 'first', '-t', 'second']],
    [['-l', 'go', '--target=first', '--target=second']],
    [['-l', 'go', '-t', 'first', '--target=second']],
    [['-l', 'go', '--target=first', '-t', 'second']],
    [['-l', 'go', '-tfirst', '--target', 'second']],
    [['-l', 'go', '--target', 'first', '-tfirst']],
    [['-l', 'go', '-t', 'first', '--target', 'first']],
    [['-l', 'go', '--runtime', 'one', '--runtime', 'two']],
    [['-l', 'go', '--runtime=one', '--runtime=two']],
    [['-l', 'go', '--runtime', 'one', '--runtime', 'one']],
    [['-l', 'go', '--provider', 'one', '--provider=two']],
    [['-l', 'go', '--provider', 'one', '--provider', 'one']],
    [['-l', 'go', '--workflow=one', '--workflow', 'two']],
    [['-l', 'go', '--workflow', 'one', '--workflow', 'one']],
  ])('rejects repeated scalar options with clean errors %j', (arguments_) => {
    const result = run([...arguments_, '--json']);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('may only be specified once');
    expect(result.stderr).not.toContain('Error:');
    expect(result.stderr).not.toContain('at ');
  });

  it.each([
    [['-l', 'go', '-t', 'first', '--json']],
    [['-l', 'go', '--target=first', '--json']],
    [['-l', 'go', '--runtime', 'opencode', '--json']],
    [['-l', 'go', '--provider', 'larm', '--json']],
    [['-l', 'go', '--workflow', 'audited', '--json']],
  ])('accepts one explicit scalar value %j', (arguments_) => {
    const result = run(arguments_);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain('"status":"parsed"');
  });

  it.each([
    [
      ['-l', 'go', '--lang', 'angular', '--json'],
      { languages: ['go', 'angular'] },
    ],
    [
      ['-l', 'go', '-f', 'gin', '--framework', 'echo', '--json'],
      { languages: ['go'], frameworks: ['gin', 'echo'] },
    ],
    [
      ['-l', 'go', '--db', 'postgresql', '--db', 'mysql', '--json'],
      { languages: ['go'], databases: ['postgresql', 'mysql'] },
    ],
    [
      ['-l', 'go', '--skills', 'ponytail', '--skills', 'security', '--json'],
      { languages: ['go'], skills: ['ponytail', 'security'] },
    ],
    [
      ['-l', 'GO, Angular, go', '-l', 'python', '--json'],
      { languages: ['go', 'angular', 'python'] },
    ],
  ])(
    'keeps repeatable lists valid and normalized %j',
    (arguments_, expected) => {
      const result = run(arguments_);
      expect(result.status).toBe(0);
      expect(result.stderr).toBe('');
      const output = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(output.status).toBe('parsed');
      for (const [key, value] of Object.entries(expected)) {
        expect(output[key]).toEqual(value);
      }
    },
  );

  it('does not create or modify target paths', () => {
    const target = mkdtempSync(resolve(tmpdir(), 'ai-kit-target-'));
    const before = readdirSync(target);
    const result = run(['--lang', 'go', '--target', target, '--dry-run'], root);
    expect(result.status).toBe(0);
    expect(statSync(target).isDirectory()).toBe(true);
    expect(readdirSync(target)).toEqual(before);
  });

  it('accepts syntactically valid unknown technologies', () => {
    const result = run([
      '--lang',
      'future-language',
      '--framework',
      'spring-boot',
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('future-language');
  });

  it('installs the bundled Go OpenCode kit', () => {
    const target = mkdtempSync(resolve(tmpdir(), 'ai-kit-go-'));
    const result = run(['--lang', 'go'], target);
    expect(result.status).toBe(0);
    expect(existsSync(resolve(target, 'opencode.json'))).toBe(true);
    expect(existsSync(resolve(target, '.opencode/agents/developer.md'))).toBe(
      true,
    );
    expect(
      existsSync(resolve(target, '.opencode/skills/go-conventions/SKILL.md')),
    ).toBe(true);
    expect(existsSync(resolve(target, '.ai-kit/manifest.json'))).toBe(true);
  });

  it('installs the bundled Blender kit with core dependencies', () => {
    const target = mkdtempSync(resolve(tmpdir(), 'ai-kit-blender-'));
    const result = run(['--kit', 'blender'], target);
    expect(result.status).toBe(0);
    expect(existsSync(resolve(target, '.ai-kit/manifest.json'))).toBe(true);

    // Core dependencies
    expect(existsSync(resolve(target, 'opencode.json'))).toBe(true);
    expect(existsSync(resolve(target, '.opencode/agents/developer.md'))).toBe(
      true,
    );

    // Kit agents
    expect(existsSync(resolve(target, '.opencode/agents/modeler.md'))).toBe(
      true,
    );
    expect(
      existsSync(resolve(target, '.opencode/agents/blender-reviewer.md')),
    ).toBe(true);
    expect(existsSync(resolve(target, '.opencode/agents/validator.md'))).toBe(
      true,
    );

    // Kit commands
    expect(existsSync(resolve(target, '.opencode/commands/model.md'))).toBe(
      true,
    );
    expect(existsSync(resolve(target, '.opencode/commands/validate.md'))).toBe(
      true,
    );
    expect(existsSync(resolve(target, '.opencode/commands/export.md'))).toBe(
      true,
    );

    // Kit skills
    expect(
      existsSync(resolve(target, '.opencode/skills/blender-mcp/SKILL.md')),
    ).toBe(true);
    expect(
      existsSync(resolve(target, '.opencode/skills/blender-python/SKILL.md')),
    ).toBe(true);
    expect(
      existsSync(
        resolve(target, '.opencode/skills/procedural-modeling/SKILL.md'),
      ),
    ).toBe(true);
  });
});
