import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const executable = resolve(root, 'dist/src/cli.js');

describe('AIK-APM-002: --apm and --mcp CLI options', () => {
  it('generates apm.yml and updates opencode.json with mcp when --apm and --mcp are specified', () => {
    const cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-apm-test-'));
    const result = spawnSync(process.execPath, [executable, '-l', 'go', '--apm', '--mcp', 'fetch', '-t', cwd], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);

    const apmYmlPath = resolve(cwd, 'apm.yml');
    expect(existsSync(apmYmlPath)).toBe(true);
    const apmYml = readFileSync(apmYmlPath, 'utf8');
    expect(apmYml).toContain('name: ai-kit-project');
    expect(apmYml).toContain('name: fetch');
    expect(apmYml).toContain('targets:');
    expect(apmYml).toContain('- opencode');

    const opencodeJsonPath = resolve(cwd, 'opencode.json');
    expect(existsSync(opencodeJsonPath)).toBe(true);
    const config = JSON.parse(readFileSync(opencodeJsonPath, 'utf8'));
    expect(config.mcp).toBeDefined();
    expect(config.mcp.fetch).toBeDefined();
    expect(config.mcp.fetch.command).toEqual(['uvx', 'mcp-server-fetch']);

    // Verify repetition works (NO_OP)
    const repeatResult = spawnSync(process.execPath, [executable, '-l', 'go', '--apm', '--mcp', 'fetch', '-t', cwd], {
      encoding: 'utf8',
    });
    expect(repeatResult.status).toBe(0);
    expect(repeatResult.stdout).toContain('Status: NO_OP');

    rmSync(cwd, { recursive: true, force: true });
  });

  it('tolerates legitimate opencode.json modifications by APM', () => {
    const cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-apm-mutable-test-'));
    // Initial install
    spawnSync(process.execPath, [executable, '-l', 'go', '-t', cwd]);
    
    const opencodeJsonPath = resolve(cwd, 'opencode.json');
    const originalConfig = JSON.parse(readFileSync(opencodeJsonPath, 'utf8'));
    
    // Simulate external tool (like APM) adding an MCP server
    originalConfig.mcp = {
      'custom-server': {
        type: 'local',
        enabled: true,
        command: ['custom-cmd']
      }
    };
    writeFileSync(opencodeJsonPath, JSON.stringify(originalConfig, null, 2));
    
    // Re-run AI Kit - should be NO_OP and not overwrite custom-server
    const result = spawnSync(process.execPath, [executable, '-l', 'go', '-t', cwd], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Status: NO_OP');
    
    const finalConfig = JSON.parse(readFileSync(opencodeJsonPath, 'utf8'));
    expect(finalConfig.mcp['custom-server']).toBeDefined();
    
    rmSync(cwd, { recursive: true, force: true });
  });

  it('rejects unknown MCP identifiers', () => {
    const cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-apm-unknown-test-'));
    const result = spawnSync(process.execPath, [executable, '-l', 'go', '--apm', '--mcp', 'unknown-server', '-t', cwd], {
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Invalid MCP server name "unknown-server"');
    rmSync(cwd, { recursive: true, force: true });
  });
});
