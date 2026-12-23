import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const executable = resolve(root, 'dist/src/cli.js');
const tempDirs: string[] = [];

function makeTempDir() {
  const cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-workflow-test-'));
  tempDirs.push(cwd);
  return cwd;
}

function run(arguments_: string[], cwd = makeTempDir()) {
  return {
    result: spawnSync(process.execPath, [executable, ...arguments_], {
      cwd,
      encoding: 'utf8',
    }),
    cwd,
  };
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('AIK-MVP-03 Workflows and Optional LARM Provider', () => {
  it.each([
    ['simple', ['-l', 'go'], 'Implement directly using primary agent.'],
    [
      'audited',
      ['-l', 'angular', '--workflow', 'audited'],
      'Delegate independent review to reviewer.',
    ],
    [
      'multi-agent',
      ['-l', 'java', '-f', 'spring-boot', '--workflow', 'multi-agent'],
      'Do not delegate recursively.',
    ],
  ])('installs %s workflow instructions', (workflow, args, expected) => {
    const { result, cwd } = run(args);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const workflowFile = resolve(cwd, `.opencode/workflows/${workflow}.md`);
    expect(existsSync(workflowFile)).toBe(true);
    expect(readFileSync(workflowFile, 'utf8')).toContain(expected);

    const feature = readFileSync(
      resolve(cwd, '.opencode/commands/feature.md'),
      'utf8',
    );
    expect(feature).not.toContain('agent:');
    expect(feature).toContain(
      `Act as workflow coordinator. Read \`.opencode/workflows/${workflow}.md\``,
    );

    const review = readFileSync(
      resolve(cwd, '.opencode/commands/review.md'),
      'utf8',
    );
    expect(review).toContain('agent: reviewer');
    expect(review).not.toContain('.opencode/workflows/');

    const test = readFileSync(
      resolve(cwd, '.opencode/commands/test.md'),
      'utf8',
    );
    expect(test).toContain('agent: tester');
    expect(test).not.toContain('.opencode/workflows/');
  });

  it('keeps simple as the default workflow', () => {
    const { result, cwd } = run(['-l', 'go']);
    expect(result.status).toBe(0);
    expect(existsSync(resolve(cwd, '.opencode/workflows/simple.md'))).toBe(
      true,
    );
    expect(existsSync(resolve(cwd, '.opencode/workflows/audited.md'))).toBe(
      false,
    );
  });

  it('installs optional LARM documentation without generating provider definitions', () => {
    const { result, cwd } = run([
      '-l',
      'python',
      '-f',
      'fastapi',
      '--workflow',
      'audited',
      '--provider',
      'larm',
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const larmDoc = resolve(cwd, 'docs/providers/larm.md');
    expect(existsSync(larmDoc)).toBe(true);
    const content = readFileSync(larmDoc, 'utf8');
    expect(content).toContain('/v1');
    expect(content).toContain('Local AI Runtime Manager');
    expect(content).toContain('OpenCode installed separately');
    expect(content).toContain('code-agent');
    expect(content).toContain('code-fast');
    expect(content).toContain('"provider"');
    expect(content).not.toContain('"providers"');

    const config = JSON.parse(
      readFileSync(resolve(cwd, 'opencode.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(config).not.toHaveProperty('provider');
    expect(config).not.toHaveProperty('model');
  });

  it('repeats workflow and provider installation as NO_OP', () => {
    const target = makeTempDir();
    const args = [
      '-l',
      'go',
      '--workflow',
      'multi-agent',
      '--provider',
      'larm',
    ];
    const first = run(args, target);
    expect(first.result.status).toBe(0);
    const repeat = run(args, target);
    expect(repeat.result.status).toBe(0);
    expect(repeat.result.stdout).toContain('Status: NO_OP');
  });
});
