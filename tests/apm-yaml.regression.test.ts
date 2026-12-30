import { describe, expect, it, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const executable = resolve(root, 'dist/src/cli.js');
const tempDirs: string[] = [];

function makeTempDir(prefix = 'ai-kit-apm-test-') {
  const cwd = mkdtempSync(resolve(tmpdir(), prefix));
  tempDirs.push(cwd);
  return cwd;
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function validateYaml(yamlContent: string) {
  const result = spawnSync('python3', ['-c', 'import yaml, sys; yaml.safe_load(sys.stdin)'], {
    input: yamlContent,
    encoding: 'utf8'
  });
  if (result.status !== 0) {
    throw new Error(`Invalid YAML: ${result.stderr}\nContent:\n${yamlContent}`);
  }
}

describe('AIK-APM-002: APM YAML Serialization Regression', () => {
  it('serializes all supported MCP servers with valid YAML quoting', () => {
    const cwd = makeTempDir('all-mcp-');
    const result = spawnSync(process.execPath, [
      executable,
      '-l', 'angular',
      '--apm',
      '--mcp', 'fetch',
      '--mcp', 'memory',
      '--mcp', 'sequential-thinking',
      '--mcp', 'filesystem',
      '--mcp', 'time',
      '--mcp', 'angular',
      '-t', cwd
    ], { encoding: 'utf8' });
    
    expect(result.status).toBe(0);
    const apmYmlPath = resolve(cwd, 'apm.yml');
    const apmYml = readFileSync(apmYmlPath, 'utf8');
    
    validateYaml(apmYml);
    
    expect(apmYml).toContain('"-y"');
    expect(apmYml).toContain('"@modelcontextprotocol/server-memory"');
    expect(apmYml).toContain('"@modelcontextprotocol/server-sequential-thinking"');
    expect(apmYml).toContain('"@modelcontextprotocol/server-filesystem"');
    expect(apmYml).toContain('"@angular/cli"');

    // Verify native APM installation generated lockfile or successfully completed
    const lockPath = resolve(cwd, 'apm.lock.yaml');
    expect(existsSync(lockPath)).toBe(true);
  });

  it('handles paths with spaces in YAML', () => {
    const base = makeTempDir('space-path-');
    const cwd = resolve(base, 'dir with spaces');
    mkdirSync(cwd, { recursive: true });
    
    const result = spawnSync(process.execPath, [
      executable,
      '-l', 'go',
      '--apm',
      '--mcp', 'filesystem',
      '-t', cwd
    ], { encoding: 'utf8' });
    
    expect(result.status).toBe(0);
    const apmYmlPath = resolve(cwd, 'apm.yml');
    const apmYml = readFileSync(apmYmlPath, 'utf8');
    
    validateYaml(apmYml);
    expect(apmYml).toMatch(/"[^"]*dir with spaces[^"]*"/);
  });

  it('preserves existing opencode.json and blender MCP by delegating to APM', () => {
    const cwd = makeTempDir('blender-preserve-');
    const opencodeJsonPath = resolve(cwd, 'opencode.json');
    const originalConfig = {
      mcp: {
        'blender-mcp': {
          type: 'local',
          enabled: true,
          command: ['blender-cmd']
        }
      }
    };
    writeFileSync(opencodeJsonPath, JSON.stringify(originalConfig, null, 2));

    const result = spawnSync(process.execPath, [
      executable,
      '-l', 'go',
      '--apm',
      '--mcp', 'fetch',
      '-t', cwd
    ], { encoding: 'utf8' });

    expect(result.status).toBe(0);
    
    const finalConfig = JSON.parse(readFileSync(opencodeJsonPath, 'utf8'));
    expect(finalConfig.mcp['blender-mcp']).toBeDefined();
    expect(finalConfig.mcp['fetch']).toBeDefined();
  });
});
