import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  executeManagedInstallation,
  planManagedInstallation,
} from '../src/installation/index.js';
import {
  loadInstallationManifest,
  inspectManifestFiles,
  sha256Bytes,
  serializeInstallationManifest,
  validateInstallationManifest,
} from '../src/manifest/index.js';

const directories: string[] = [];

async function fixture(): Promise<{ target: string; packs: string }> {
  const root = await mkdtemp(join(tmpdir(), 'ai-kit-manifest-'));
  directories.push(root);
  const packs = join(root, 'packs');
  await mkdir(join(packs, 'core', 'templates'), { recursive: true });
  await writeFile(
    join(packs, 'core', 'templates', 'base.md'),
    'hello {{project.name}}',
    'utf8',
  );
  return { target: join(root, 'project'), packs };
}

function resolution() {
  return {
    requested: ['core/base'] as const,
    packs: [
      {
        id: 'core/base' as const,
        explicit: true,
        requiredBy: [] as const,
        manifest: {
          schemaVersion: 1 as const,
          id: 'core/base' as const,
          type: 'core' as const,
          name: 'Base',
          version: '1.0.0',
          description: 'Base',
          aliases: [],
          dependencies: [],
          conflicts: [],
          files: [{ source: 'templates/base.md', destination: 'README.md' }],
        },
      },
    ],
  };
}

describe('installation manifest', () => {
  it('validates and serializes deterministic metadata', () => {
    const manifest = validateInstallationManifest({
      schemaVersion: 1,
      packs: [
        { id: 'core/base', version: '1.0.0', explicit: true, requiredBy: [] },
      ],
      files: [
        {
          path: 'README.md',
          sha256: sha256Bytes(Buffer.from('x')),
          ownership: 'managed',
          packIds: ['core/base'],
        },
      ],
    });
    expect(serializeInstallationManifest(manifest)).toContain(
      '"schemaVersion": 1',
    );
    expect(Object.isFrozen(manifest)).toBe(true);
    expect(() =>
      validateInstallationManifest({ schemaVersion: 2, packs: [], files: [] }),
    ).toThrow();
  });

  it('loads missing metadata without writing', async () => {
    const { target } = await fixture();
    await mkdir(target);
    expect(await loadInstallationManifest(target)).toBeNull();
    await expect(
      readFile(join(target, '.ai-kit', 'manifest.json')),
    ).rejects.toThrow();
  });

  it('installs, records ownership, and repeats as a no-op', async () => {
    const { target, packs } = await fixture();
    await mkdir(target);
    const options = {
      target,
      packRoot: packs,
      context: { project: { name: 'AI Kit' } },
    };
    const first = await executeManagedInstallation(
      await planManagedInstallation(resolution(), options),
    );
    expect(first.status).toBe('INSTALLED');
    expect(first.manifest?.files[0]?.ownership).toBe('managed');
    const bytes = await readFile(join(target, '.ai-kit', 'manifest.json'));
    const second = await executeManagedInstallation(
      await planManagedInstallation(resolution(), options),
    );
    expect(second.status).toBe('NO_OP');
    expect(await readFile(join(target, '.ai-kit', 'manifest.json'))).toEqual(
      bytes,
    );
    expect(
      (await inspectManifestFiles(target, second.manifest!))[0]?.state,
    ).toBe('UNCHANGED');
  });

  it('preserves external ownership and rejects later modification', async () => {
    const { target, packs } = await fixture();
    await mkdir(target);
    await writeFile(join(target, 'README.md'), 'hello AI Kit', 'utf8');
    const options = {
      target,
      packRoot: packs,
      context: { project: { name: 'AI Kit' } },
    };
    const result = await executeManagedInstallation(
      await planManagedInstallation(resolution(), options),
    );
    expect(result.manifest?.files[0]?.ownership).toBe('external');
    await writeFile(join(target, 'README.md'), 'changed', 'utf8');
    await expect(
      planManagedInstallation(resolution(), options),
    ).rejects.toMatchObject({ code: 'EXTERNAL_FILE_MODIFIED' });
  });

  it('revalidates recorded files before returning NO_OP', async () => {
    const { target, packs } = await fixture();
    await mkdir(target);
    const options = {
      target,
      packRoot: packs,
      context: { project: { name: 'AI Kit' } },
    };
    await executeManagedInstallation(
      await planManagedInstallation(resolution(), options),
    );
    const noOpPlan = await planManagedInstallation(resolution(), options);
    await writeFile(join(target, 'README.md'), 'forged no-op', 'utf8');
    await expect(executeManagedInstallation(noOpPlan)).rejects.toMatchObject({
      code: 'MANAGED_FILE_MODIFIED',
    });
    await rm(join(target, 'README.md'));
    await expect(executeManagedInstallation(noOpPlan)).rejects.toMatchObject({
      code: 'MANAGED_FILE_MISSING',
    });
    await expect(
      executeManagedInstallation({ ...noOpPlan }),
    ).rejects.toMatchObject({ code: 'INVALID_MANAGED_INSTALLATION_PLAN' });
  });

  it('rejects forged plans and incomplete or mismatched candidate metadata', async () => {
    const { target, packs } = await fixture();
    await mkdir(target);
    const options = {
      target,
      packRoot: packs,
      context: { project: { name: 'AI Kit' } },
    };
    const original = await planManagedInstallation(resolution(), options);
    const forgedResolution = structuredClone(original.resolution);
    forgedResolution.packs[0].manifest.version = '9.9.9';
    const forgedCandidate = structuredClone(original.candidateManifest!);
    forgedCandidate.packs[0].version = '9.9.9';
    forgedCandidate.files.length = 0;
    await expect(
      executeManagedInstallation({
        ...original,
        resolution: forgedResolution,
        candidateManifest: forgedCandidate,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_MANAGED_INSTALLATION_PLAN' });
  });
});

afterEach(async () => {
  while (directories.length)
    await rm(directories.pop()!, { recursive: true, force: true });
});
