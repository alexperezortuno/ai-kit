import { mkdtemp, mkdir, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadPackRegistry } from '../src/packs/loader.js';
import { InMemoryPackRegistry } from '../src/packs/registry.js';
import {
  packManifestSchema,
  type PackManifest,
  type PackType,
} from '../src/packs/schema.js';

const types: PackType[] = [
  'core',
  'language',
  'framework',
  'database',
  'runtime',
  'provider',
  'workflow',
  'skill',
];

function manifest(
  type: PackType,
  slug = 'sample',
  extra: Partial<PackManifest> = {},
): PackManifest {
  return {
    schemaVersion: 1,
    id: `${type}/${slug}`,
    type,
    name: 'Sample',
    version: '1.2.3-beta.1+build.4',
    description: 'Sample pack.',
    aliases: ['sample-alias'],
    dependencies: [],
    conflicts: [],
    files: [
      { source: 'templates/example.md', destination: '.opencode/example.md' },
    ],
    ...extra,
  };
}

async function writePack(
  root: string,
  type: PackType,
  slug: string,
  value = manifest(type, slug),
) {
  const directory = type === 'core' ? 'core' : `${type}s`;
  const path =
    type === 'core' ? join(root, directory) : join(root, directory, slug);
  await mkdir(path, { recursive: true });
  await writeFile(join(path, 'pack.json'), JSON.stringify(value));
}

describe('pack manifest schema', () => {
  it.each(types)('accepts %s manifests', (type) => {
    expect(packManifestSchema.safeParse(manifest(type)).success).toBe(true);
  });

  it.each([
    ['schemaVersion', { schemaVersion: 2 }],
    ['unknown field', { extra: true }],
    ['id', { id: 'Language/Go' }],
    ['namespace', { id: 'language/go', type: 'framework' }],
    ['version', { version: '1.2' }],
    ['alias', { aliases: ['bad alias'] }],
    ['duplicate alias', { aliases: ['same', 'same'] }],
    ['self dependency', { dependencies: ['language/sample'] }],
    ['self conflict', { conflicts: ['language/sample'] }],
    ['overlap', { dependencies: ['core/base'], conflicts: ['core/base'] }],
    ['path', { files: [{ source: '../secret', destination: 'out.md' }] }],
    [
      'duplicate destination',
      {
        files: [
          { source: 'a', destination: 'same' },
          { source: 'b', destination: 'same' },
        ],
      },
    ],
  ])('rejects invalid %s', (_label, changes) => {
    expect(
      packManifestSchema.safeParse({ ...manifest('language'), ...changes })
        .success,
    ).toBe(false);
  });
});

describe('pack loader and registry', () => {
  it('loads deterministic packs and supports typed aliases and canonical slugs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ai-kit-packs-'));
    await writePack(
      root,
      'language',
      'zeta',
      manifest('language', 'zeta', { aliases: ['shared'] }),
    );
    await writePack(
      root,
      'core',
      'base',
      manifest('core', 'base', { aliases: ['shared'] }),
    );
    const registry = await loadPackRegistry(root);

    expect(registry.list().map((pack) => pack.id)).toEqual([
      'core/base',
      'language/zeta',
    ]);
    expect(registry.get('language/zeta')?.id).toBe('language/zeta');
    expect(registry.findByAlias('language', 'shared')?.id).toBe(
      'language/zeta',
    );
    expect(registry.findByAlias('core', 'shared')?.id).toBe('core/base');
    expect(registry.findByAlias('language', 'zeta')?.id).toBe('language/zeta');
    expect(registry.list('core')).toHaveLength(1);
  });

  it('allows an empty explicit registry and rejects invalid discovery atomically', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'ai-kit-empty-'));
    expect((await loadPackRegistry(empty)).list()).toEqual([]);

    const invalid = await mkdtemp(join(tmpdir(), 'ai-kit-invalid-'));
    await writePack(invalid, 'language', 'go', manifest('framework', 'go'));
    await expect(loadPackRegistry(invalid)).rejects.toThrow(
      'Directory identity mismatch',
    );
    await expect(loadPackRegistry(invalid)).rejects.toThrow();
  });

  it('rejects symbolic links at pack locations', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ai-kit-links-'));
    await mkdir(join(root, 'languages'), { recursive: true });
    const target = await mkdtemp(join(tmpdir(), 'ai-kit-target-'));
    await symlink(target, join(root, 'languages', 'go'));
    await expect(loadPackRegistry(root)).rejects.toThrow(
      'Disallowed symbolic link',
    );
  });

  it('protects nested manifest state and keeps instances independent', () => {
    const first = new InMemoryPackRegistry([manifest('language')]);
    const second = new InMemoryPackRegistry([manifest('language')]);
    expect(() =>
      first.get('language/sample')!.aliases.push('mutated'),
    ).toThrow();
    expect(second.get('language/sample')?.aliases).toEqual(['sample-alias']);
  });

  it('rejects same-category alias and canonical slug collisions', () => {
    expect(
      () =>
        new InMemoryPackRegistry([
          manifest('language', 'one', { aliases: ['same'] }),
          manifest('language', 'two', { aliases: ['same'] }),
        ]),
    ).toThrow('Alias "same"');
    expect(
      () =>
        new InMemoryPackRegistry([
          manifest('language', 'one', { aliases: ['two'] }),
          manifest('language', 'two'),
        ]),
    ).toThrow('Alias "two"');
  });
});
