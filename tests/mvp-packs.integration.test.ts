import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const executable = resolve(root, 'dist/src/cli.js');
const tempDirs: string[] = [];

function makeTempDir() {
  const cwd = mkdtempSync(resolve(tmpdir(), 'ai-kit-pack-test-'));
  tempDirs.push(cwd);
  return cwd;
}

function run(arguments_: string[], cwd = makeTempDir()) {
  const result = spawnSync(process.execPath, [executable, ...arguments_], {
    cwd,
    encoding: 'utf8',
  });
  return { ...result, cwd };
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('AIK-MVP-02 Pack Installation', () => {
  const allSkillPaths = [
    '.opencode/skills/go-conventions/SKILL.md',
    '.opencode/skills/typescript-conventions/SKILL.md',
    '.opencode/skills/angular-conventions/SKILL.md',
    '.opencode/skills/java-conventions/SKILL.md',
    '.opencode/skills/spring-boot-conventions/SKILL.md',
    '.opencode/skills/python-conventions/SKILL.md',
    '.opencode/skills/fastapi-conventions/SKILL.md',
  ];

  it.each([
    [
      'typescript',
      ['-l', 'typescript'],
      ['.opencode/skills/typescript-conventions/SKILL.md'],
    ],
    [
      'angular (shorthand)',
      ['-l', 'angular'],
      [
        '.opencode/skills/typescript-conventions/SKILL.md',
        '.opencode/skills/angular-conventions/SKILL.md',
      ],
    ],
    [
      'angular (explicit)',
      ['-l', 'typescript', '-f', 'angular'],
      [
        '.opencode/skills/typescript-conventions/SKILL.md',
        '.opencode/skills/angular-conventions/SKILL.md',
      ],
    ],
    ['java', ['-l', 'java'], ['.opencode/skills/java-conventions/SKILL.md']],
    [
      'spring-boot',
      ['-l', 'java', '-f', 'spring-boot'],
      [
        '.opencode/skills/java-conventions/SKILL.md',
        '.opencode/skills/spring-boot-conventions/SKILL.md',
      ],
    ],
    [
      'python',
      ['-l', 'python'],
      ['.opencode/skills/python-conventions/SKILL.md'],
    ],
    [
      'fastapi',
      ['-l', 'python', '-f', 'fastapi'],
      [
        '.opencode/skills/python-conventions/SKILL.md',
        '.opencode/skills/fastapi-conventions/SKILL.md',
      ],
    ],
  ])('installs %s pack with %j', (_name, args, expectedSkills) => {
    const result = run(args);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
    expect(existsSync(resolve(result.cwd, 'opencode.json'))).toBe(true);
    expect(
      existsSync(resolve(result.cwd, '.opencode/agents/developer.md')),
    ).toBe(true);
    for (const skill of allSkillPaths) {
      expect(existsSync(resolve(result.cwd, skill))).toBe(
        expectedSkills.includes(skill),
      );
    }
  });

  it('resolves angular shorthand identically to explicit typescript + angular', () => {
    const shorthand = run(['-l', 'angular']);
    const explicit = run(['-l', 'typescript', '-f', 'angular']);
    expect(shorthand.status).toBe(0);
    expect(explicit.status).toBe(0);
    const shorthandManifest = JSON.parse(
      readFileSync(resolve(shorthand.cwd, '.ai-kit/manifest.json'), 'utf8'),
    ) as { files: unknown; packs: Array<{ id: string }> };
    const explicitManifest = JSON.parse(
      readFileSync(resolve(explicit.cwd, '.ai-kit/manifest.json'), 'utf8'),
    ) as { files: unknown; packs: Array<{ id: string }> };
    expect(shorthandManifest.packs.map((pack) => pack.id)).toEqual(
      explicitManifest.packs.map((pack) => pack.id),
    );
    expect(shorthandManifest.files).toEqual(explicitManifest.files);
  });

  it('supports repeated installation as NO_OP and preserves Go behavior', () => {
    const tsDir = makeTempDir();
    expect(run(['-l', 'typescript', '-f', 'angular'], tsDir).status).toBe(0);
    const repeat = run(['-l', 'typescript', '-f', 'angular'], tsDir);
    expect(repeat.status).toBe(0);
    expect(repeat.stdout).toContain('Status: NO_OP');

    const goResult = run(['-l', 'go']);
    expect(goResult.status).toBe(0);
    expect(
      existsSync(
        resolve(goResult.cwd, '.opencode/skills/go-conventions/SKILL.md'),
      ),
    ).toBe(true);
  });
});
