import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const executable = resolve(root, 'dist/src/cli.js');
const tempDirs: string[] = [];

function makeTempDir() {
  const cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-blender-test-'));
  tempDirs.push(cwd);
  return cwd;
}

function run(arguments_: string[], cwd = makeTempDir()) {
  const result = spawnSync(process.execPath, [executable, ...arguments_], {
    cwd,
    encoding: 'utf8',
  });
  return { result, cwd };
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('AIK-3D-002.FIX.2 Blender Kit Installation', () => {
  it('installs blender kit with correct AGENTS.md and opencode.json', () => {
    const { result, cwd } = run(['--kit', 'blender']);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');

    const agentsPath = resolve(cwd, 'AGENTS.md');
    expect(existsSync(agentsPath)).toBe(true);
    const agentsContent = readFileSync(agentsPath, 'utf8');
    expect(agentsContent).toContain('# Blender Project Instructions');
    expect(agentsContent).toContain('modeler: procedural modeling');
    expect(agentsContent).toContain('blender-reviewer: visual inspection');
    expect(agentsContent).toContain('validator: mesh integrity');

    const configPath = resolve(cwd, 'opencode.json');
    expect(existsSync(configPath)).toBe(true);
    const config = JSON.parse(readFileSync(configPath, 'utf8'));
    expect(config.$schema).toBe('https://opencode.ai/config.json');
    expect(config.instructions).toEqual(['AGENTS.md']);
    expect(config.mcp).toBeDefined();
    expect(config.mcp.blender).toBeDefined();
    expect(config.mcp.blender.type).toBe('local');
    expect(config.mcp.blender.command).toEqual(['uvx', 'mcp-for-blender']);
    expect(config.mcp.blender.enabled).toBe(true);
  });

  it('blender plus larm preserves larm and blender replacements', () => {
    const { result, cwd } = run([
      '--kit',
      'blender',
      '--provider',
      'larm',
    ]);
    expect(result.status).toBe(0);

    const config = JSON.parse(
      readFileSync(resolve(cwd, 'opencode.json'), 'utf8'),
    );
    expect(config.mcp.blender.type).toBe('local');

    expect(
      existsSync(resolve(cwd, 'docs/providers/larm.md')),
    ).toBe(true);

    const agentsContent = readFileSync(
      resolve(cwd, 'AGENTS.md'),
      'utf8',
    );
    expect(agentsContent).toContain('# Blender Project Instructions');
  });

  it.each([['go'], ['angular']])(
    'non-blender kit %s keeps core AGENTS.md and opencode.json',
    (kit) => {
      const { result, cwd } = run(['--kit', kit]);
      expect(result.status).toBe(0);

      const agentsContent = readFileSync(
        resolve(cwd, 'AGENTS.md'),
        'utf8',
      );
      expect(agentsContent).not.toContain(
        '# Blender Project Instructions',
      );

      const config = JSON.parse(
        readFileSync(resolve(cwd, 'opencode.json'), 'utf8'),
      );
      expect(config.mcp?.blender).toBeUndefined();
    },
  );

  it('rejects destination that exists with different content', () => {
    const cwd = makeTempDir();
    const target = resolve(cwd, '.opencode/agents/modeler.md');
    mkdirSync(resolve(cwd, '.opencode/agents'), { recursive: true });
    writeFileSync(target, 'existing user content\n');
    const { result } = run(['--kit', 'blender'], cwd);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('already exists with different content');
  });

  it('dry-run and actual installation are consistent', () => {
    const cwd = makeTempDir();
    const dryRun = run(['--kit', 'blender', '--dry-run'], cwd);
    expect(dryRun.result.status).toBe(0);
    expect(existsSync(resolve(cwd, 'AGENTS.md'))).toBe(false);

    const actual = run(['--kit', 'blender'], cwd);
    expect(actual.result.status).toBe(0);
    const agentsContent = readFileSync(
      resolve(cwd, 'AGENTS.md'),
      'utf8',
    );
    expect(agentsContent).toContain(
      '# Blender Project Instructions',
    );
  });

  it('reinstallation is a NO_OP', () => {
    const cwd = makeTempDir();
    const first = run(['--kit', 'blender'], cwd);
    expect(first.result.status).toBe(0);
    const repeat = run(['--kit', 'blender'], cwd);
    expect(repeat.result.status).toBe(0);
    expect(repeat.result.stdout).toContain('Status: NO_OP');
  });
});