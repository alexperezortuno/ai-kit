import { afterEach, describe, expect, it } from 'vitest';
import {
  mkdtemp,
  mkdir,
  writeFile,
  symlink,
  rm,
  readdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadPackRegistry } from '../src/packs/loader.js';
import { resolvePacks, type ResolutionPlan } from '../src/packs/resolver.js';
import { planInstallation } from '../src/installation/planner.js';
import { InstallationError } from '../src/installation/installation-errors.js';
import type { PackManifest, PackType } from '../src/packs/schema.js';

interface PackFileFixture {
  source: string;
  destination: string;
  content: string | Buffer;
}

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ai-kit-plan-'));
  tempDirs.push(dir);
  return dir;
}

async function writePack(
  packRoot: string,
  type: PackType,
  slug: string,
  files: PackFileFixture[],
  dependencies: string[] = [],
): Promise<void> {
  const category = type === 'core' ? 'core' : `${type}s`;
  const packDir =
    type === 'core' ? join(packRoot, category) : join(packRoot, category, slug);
  await mkdir(packDir, { recursive: true });
  const manifest: PackManifest = {
    schemaVersion: 1,
    id: `${type}/${slug}`,
    type,
    name: `Test ${type}/${slug}`,
    version: '1.0.0',
    description: 'Synthetic installation fixture.',
    aliases: [],
    dependencies: dependencies as PackManifest['dependencies'],
    conflicts: [],
    files: files.map((file) => ({
      source: file.source,
      destination: file.destination,
    })),
  };
  await writeFile(join(packDir, 'pack.json'), JSON.stringify(manifest));
  for (const file of files) {
    const sourcePath = join(packDir, file.source);
    await mkdir(join(sourcePath, '..'), { recursive: true });
    await writeFile(sourcePath, file.content);
  }
}

async function planFor(
  packRoot: string,
  requested: PackManifest['id'][],
  target: string,
): Promise<ResolutionPlan> {
  void target;
  const registry = await loadPackRegistry(packRoot);
  return resolvePacks(registry, requested);
}

async function captureError(
  action: Promise<unknown>,
): Promise<InstallationError> {
  try {
    await action;
  } catch (error) {
    expect(error).toBeInstanceOf(InstallationError);
    return error as InstallationError;
  }
  throw new Error('Expected operation to fail.');
}

async function snapshot(root: string): Promise<string[]> {
  const output: string[] = [];
  const visit = async (directory: string, prefix: string) => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      output.push(`${entry.isDirectory() ? 'd' : 'f'}:${rel}`);
      if (entry.isDirectory()) await visit(join(directory, entry.name), rel);
    }
  };
  await visit(root, '');
  return output.sort();
}

function forgedResolution(
  files: PackManifest['files'],
  id = 'core/base',
): ResolutionPlan {
  const manifest: PackManifest = {
    schemaVersion: 1,
    id: id as PackManifest['id'],
    type: 'core',
    name: 'Forged',
    version: '1.0.0',
    description: 'Forged resolution.',
    aliases: [],
    dependencies: [],
    conflicts: [],
    files,
  };
  return {
    requested: [manifest.id],
    packs: [
      {
        id: manifest.id,
        manifest,
        explicit: true,
        requiredBy: [],
      },
    ],
  };
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('Installation planner', () => {
  it('produces an empty plan for an empty resolution', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    const resolution = resolvePacks(await loadPackRegistry(packRoot), []);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: {},
    });
    expect(plan).toEqual({ targetRoot: resolve(project), operations: [] });
  });

  it('renders a single file with nested template properties', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      {
        source: 'templates/base.md',
        destination: '.opencode/base.md',
        content: 'Hello {{project.name}}!',
      },
    ]);
    const resolution = await planFor(packRoot, ['core/base'], project);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: { project: { name: 'Demo' } },
    });
    expect(plan.operations).toEqual([
      {
        destination: '.opencode/base.md',
        content: 'Hello Demo!',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
  });

  it('renders multiple files across packs with deterministic sorted ordering', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'z.md', destination: 'b.md', content: 'B' },
      { source: 'a.md', destination: 'A.md', content: 'A' },
    ]);
    await writePack(
      packRoot,
      'language',
      'go',
      [{ source: 'go.md', destination: 'a.md', content: '{{language}}' }],
      ['core/base'],
    );
    const resolution = await planFor(packRoot, ['language/go'], project);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: { language: 'go' },
    });
    expect(plan.operations.map((op) => op.destination)).toEqual([
      'A.md',
      'a.md',
      'b.md',
    ]);
  });

  it('keeps nested destination paths and does not create them during planning', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      {
        source: 'templates/agents.md',
        destination: '.opencode/agents/nested/reviewer.md',
        content: 'Agent',
      },
    ]);
    const before = await snapshot(project);
    const resolution = await planFor(packRoot, ['core/base'], project);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: {},
    });
    expect(plan.operations.map((op) => op.destination)).toEqual([
      '.opencode/agents/nested/reviewer.md',
    ]);
    expect(await snapshot(project)).toEqual(before);
  });

  it('deduplicates identical destinations and preserves sorted pack provenance', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'one.md', destination: 'shared.md', content: 'Same' },
    ]);
    await writePack(
      packRoot,
      'language',
      'go',
      [{ source: 'two.md', destination: 'shared.md', content: 'Same' }],
      ['core/base'],
    );
    const resolution = await planFor(packRoot, ['language/go'], project);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: {},
    });
    expect(plan.operations).toHaveLength(1);
    expect(plan.operations[0]?.packIds).toEqual(['core/base', 'language/go']);
    expect(plan.operations[0]?.content).toBe('Same');
  });

  it('rejects conflicting duplicate destinations', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'one.md', destination: 'shared.md', content: 'One' },
    ]);
    await writePack(
      packRoot,
      'language',
      'go',
      [{ source: 'two.md', destination: 'shared.md', content: 'Two' }],
      ['core/base'],
    );
    const resolution = await planFor(packRoot, ['language/go'], project);
    const error = await captureError(
      planInstallation(resolution, { packRoot, target: project, context: {} }),
    );
    expect(error.code).toBe('DESTINATION_COLLISION');
    expect(error.destination).toBe('shared.md');
    expect(error.packIds).toEqual(['core/base', 'language/go']);
  });

  it('rejects file-versus-directory collisions regardless of ordering', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'a.md', destination: 'a', content: 'A' },
    ]);
    await writePack(
      packRoot,
      'language',
      'go',
      [{ source: 'b.md', destination: 'a/b.md', content: 'B' }],
      ['core/base'],
    );
    const resolution = await planFor(packRoot, ['language/go'], project);
    const error = await captureError(
      planInstallation(resolution, { packRoot, target: project, context: {} }),
    );
    expect(error.code).toBe('DESTINATION_COLLISION');
  });

  it('skips existing identical destination and rejects existing different destination', async () => {
    const packRoot = await tempDir();
    const identicalProject = await tempDir();
    const differentProject = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      {
        source: 'source.md',
        destination: 'result.md',
        content: 'Same\r\nText',
      },
    ]);
    await writeFile(join(identicalProject, 'result.md'), 'Same\r\nText');
    await writeFile(join(differentProject, 'result.md'), 'Same\nText');

    const resolution = await planFor(packRoot, ['core/base'], identicalProject);
    const skipPlan = await planInstallation(resolution, {
      packRoot,
      target: identicalProject,
      context: {},
    });
    expect(skipPlan.operations[0]?.action).toBe('SKIP_IDENTICAL');

    const differentError = await captureError(
      planInstallation(
        await planFor(packRoot, ['core/base'], differentProject),
        { packRoot, target: differentProject, context: {} },
      ),
    );
    expect(differentError.code).toBe('DESTINATION_EXISTS');
    expect(differentError.destination).toBe('result.md');
  });

  it('identifies existing identical file with UTF-8 BOM as SKIP_IDENTICAL', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const content = 'BOM content';
    const bytes = Buffer.concat([bom, Buffer.from(content, 'utf-8')]);

    await writePack(packRoot, 'core', 'base', [
      {
        source: 'bom.md',
        destination: 'bom.md',
        content: bytes,
      },
    ]);
    await writeFile(join(project, 'bom.md'), bytes);

    const resolution = await planFor(packRoot, ['core/base'], project);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: {},
    });
    expect(plan.operations[0]?.action).toBe('SKIP_IDENTICAL');
  });

  it('does not incorrectly classify missing BOM in destination as identical', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    const bom = Buffer.from([0xef, 0xbb, 0xbf]);
    const content = 'BOM content';
    const bytesWithBom = Buffer.concat([bom, Buffer.from(content, 'utf-8')]);

    await writePack(packRoot, 'core', 'base', [
      {
        source: 'bom.md',
        destination: 'bom.md',
        content: bytesWithBom,
      },
    ]);
    await writeFile(join(project, 'bom.md'), content);

    const resolution = await planFor(packRoot, ['core/base'], project);
    const error = await captureError(
      planInstallation(resolution, {
        packRoot,
        target: project,
        context: {},
      }),
    );
    expect(error.code).toBe('DESTINATION_EXISTS');
  });

  it.each(['missing', 'file', 'symlink'] as const)(
    'rejects invalid target directory kind: %s',
    async (kind) => {
      const packRoot = await tempDir();
      const workspace = await tempDir();
      await writePack(packRoot, 'core', 'base', []);
      const resolution = await planFor(packRoot, ['core/base'], workspace);
      const target =
        kind === 'missing'
          ? join(workspace, 'absent')
          : kind === 'file'
            ? join(workspace, 'file')
            : join(workspace, 'link');
      if (kind === 'file') await writeFile(target, 'file');
      if (kind === 'symlink') {
        const real = await tempDir();
        await symlink(real, target);
      }
      const error = await captureError(
        planInstallation(resolution, { packRoot, target, context: {} }),
      );
      expect(error.code).toBe('INVALID_TARGET');
    },
  );

  it('rejects symbolic-link destinations and parents', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    const outside = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'a.md', destination: 'dest.md', content: 'Dest' },
    ]);
    await writeFile(join(outside, 'real.md'), 'Dest');
    await symlink(join(outside, 'real.md'), join(project, 'dest.md'));
    const resolution = await planFor(packRoot, ['core/base'], project);
    const destError = await captureError(
      planInstallation(resolution, { packRoot, target: project, context: {} }),
    );
    expect(destError.code).toBe('UNSAFE_PATH');

    const parentProject = await tempDir();
    await symlink(outside, join(parentProject, 'nested'));
    await writePack(packRoot, 'core', 'base', [
      { source: 'b.md', destination: 'nested/dest.md', content: 'Dest' },
    ]);
    const parentResolution = await planFor(
      packRoot,
      ['core/base'],
      parentProject,
    );
    const parentError = await captureError(
      planInstallation(parentResolution, {
        packRoot,
        target: parentProject,
        context: {},
      }),
    );
    expect(parentError.code).toBe('UNSAFE_PATH');
  });

  it('rejects existing non-directory parent components', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writeFile(join(project, 'nested'), 'not a directory');
    await writePack(packRoot, 'core', 'base', [
      { source: 'a.md', destination: 'nested/file.md', content: 'A' },
    ]);
    const resolution = await planFor(packRoot, ['core/base'], project);
    const error = await captureError(
      planInstallation(resolution, { packRoot, target: project, context: {} }),
    );
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('rejects destination containment violations and unsafe lexical paths', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'a.md', destination: 'unused', content: 'A' },
    ]);
    const unsafeDestinations = [
      '../escape.md',
      '/absolute.md',
      'C:relative.md',
      '\\\\server\\share.md',
      'dir\\file.md',
      'dir//file.md',
      'a/./b.md',
      'bad\u0000name.md',
    ];
    for (const destination of unsafeDestinations) {
      const resolution = forgedResolution([
        { source: 'templates/a.md', destination },
      ]);
      const error = await captureError(
        planInstallation(resolution, {
          packRoot,
          target: project,
          context: {},
        }),
      );
      expect(error.code).toBe('UNSAFE_PATH');
    }
  });

  it('rejects destination directory and special file where a file is expected', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await mkdir(join(project, 'dest.md'));
    await writePack(packRoot, 'core', 'base', [
      { source: 'a.md', destination: 'dest.md', content: 'A' },
    ]);
    const resolution = await planFor(packRoot, ['core/base'], project);
    const error = await captureError(
      planInstallation(resolution, { packRoot, target: project, context: {} }),
    );
    expect(error.code).toBe('DESTINATION_COLLISION');
  });

  it('preserves resolution input and returns deeply frozen plans', async () => {
    const packRoot = await tempDir();
    const project = await tempDir();
    await writePack(packRoot, 'core', 'base', [
      { source: 'a.md', destination: 'a.md', content: 'A' },
    ]);
    const resolution = await planFor(packRoot, ['core/base'], project);
    const snapshotBefore = JSON.stringify(resolution);
    const plan = await planInstallation(resolution, {
      packRoot,
      target: project,
      context: {},
    });
    expect(JSON.stringify(resolution)).toBe(snapshotBefore);
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.operations)).toBe(true);
    expect(Object.isFrozen(plan.operations[0])).toBe(true);
    expect(Object.isFrozen(plan.operations[0]!.packIds)).toBe(true);
    expect(() => (plan.operations as unknown as unknown[]).push({})).toThrow();
    expect(() =>
      (plan.operations[0]!.packIds as unknown as string[]).push('x'),
    ).toThrow();
  });
});
