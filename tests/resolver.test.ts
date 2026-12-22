import { describe, expect, it } from 'vitest';
import { InMemoryPackRegistry } from '../src/packs/registry.js';
import {
  PackResolutionError,
  type ResolutionErrorCode,
} from '../src/packs/resolution-errors.js';
import { resolvePacks } from '../src/packs/resolver.js';
import type { PackId, PackManifest, PackType } from '../src/packs/schema.js';

function manifest(
  type: PackType,
  slug: string,
  dependencies: PackId[] = [],
  conflicts: PackId[] = [],
): PackManifest {
  return {
    schemaVersion: 1,
    id: `${type}/${slug}`,
    type,
    name: slug,
    version: '1.0.0',
    description: 'Synthetic resolver fixture.',
    aliases: [],
    dependencies,
    conflicts,
    files: [{ source: 'template.md', destination: 'output.md' }],
  };
}

function registry(...manifests: PackManifest[]) {
  return new InMemoryPackRegistry(manifests);
}

function errorCode(action: () => unknown): ResolutionErrorCode {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(PackResolutionError);
    return (error as PackResolutionError).code;
  }
  throw new Error('Expected resolution to fail.');
}

describe('pack dependency resolver', () => {
  it('returns an empty immutable plan', () => {
    const plan = resolvePacks(registry(manifest('core', 'base')), []);
    expect(plan).toEqual({ requested: [], packs: [] });
    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.packs)).toBe(true);
  });

  it('resolves all pack categories and sorts explicit requests', () => {
    const manifests = [
      manifest('core', 'base'),
      manifest('language', 'go'),
      manifest('framework', 'gin', ['language/go']),
      manifest('database', 'postgresql'),
      manifest('runtime', 'opencode'),
      manifest('provider', 'larm'),
      manifest('workflow', 'audited'),
      manifest('skill', 'ponytail'),
    ];
    const plan = resolvePacks(registry(...manifests), [
      'skill/ponytail',
      'core/base',
      'provider/larm',
      'language/go',
      'runtime/opencode',
      'database/postgresql',
      'workflow/audited',
      'framework/gin',
    ]);
    expect(plan.requested).toEqual([
      'core/base',
      'database/postgresql',
      'framework/gin',
      'language/go',
      'provider/larm',
      'runtime/opencode',
      'skill/ponytail',
      'workflow/audited',
    ]);
    expect(plan.packs.map((pack) => pack.id)).toEqual([
      'core/base',
      'database/postgresql',
      'language/go',
      'framework/gin',
      'provider/larm',
      'runtime/opencode',
      'skill/ponytail',
      'workflow/audited',
    ]);
    expect(plan.packs.find((pack) => pack.id === 'language/go')?.explicit).toBe(
      true,
    );
  });

  it('deduplicates requests and shared transitive dependencies', () => {
    const plan = resolvePacks(
      registry(
        manifest('core', 'base'),
        manifest('language', 'go', ['core/base']),
        manifest('language', 'typescript', ['core/base']),
        manifest('framework', 'gin', ['language/go', 'language/typescript']),
      ),
      ['framework/gin', 'framework/gin', 'language/go'],
    );
    expect(plan.packs.map((pack) => pack.id)).toEqual([
      'core/base',
      'language/go',
      'language/typescript',
      'framework/gin',
    ]);
    expect(
      plan.packs.find((pack) => pack.id === 'core/base')?.requiredBy,
    ).toEqual(['language/go', 'language/typescript']);
    expect(
      plan.packs.find((pack) => pack.id === 'language/go')?.requiredBy,
    ).toEqual(['framework/gin']);
    expect(
      plan.packs.find((pack) => pack.id === 'framework/gin')?.explicit,
    ).toBe(true);
  });

  it('reports invalid IDs, missing packs, and missing dependency chains', () => {
    const empty = registry(manifest('core', 'base'));
    expect(errorCode(() => resolvePacks(empty, ['bad/id'] as PackId[]))).toBe(
      'INVALID_PACK_ID',
    );
    const missingRequested = (() => {
      try {
        resolvePacks(empty, ['language/go']);
      } catch (error) {
        return error as PackResolutionError;
      }
      throw new Error('Expected error');
    })();
    expect(missingRequested.code).toBe('PACK_NOT_FOUND');
    expect(missingRequested.packId).toBe('language/go');

    const missingDependency = (() => {
      try {
        resolvePacks(registry(manifest('framework', 'gin', ['language/go'])), [
          'framework/gin',
        ]);
      } catch (error) {
        return error as PackResolutionError;
      }
      throw new Error('Expected error');
    })();
    expect(missingDependency.code).toBe('DEPENDENCY_NOT_FOUND');
    expect(missingDependency.dependencyChain).toEqual([
      'framework/gin',
      'language/go',
    ]);
  });

  it.each([
    [
      'two-pack cycle',
      [
        manifest('language', 'a', ['language/b']),
        manifest('language', 'b', ['language/a']),
      ],
      ['language/a', 'language/b', 'language/a'],
    ],
    [
      'three-pack cycle',
      [
        manifest('skill', 'a', ['skill/b']),
        manifest('skill', 'b', ['skill/c']),
        manifest('skill', 'c', ['skill/a']),
      ],
      ['skill/a', 'skill/b', 'skill/c', 'skill/a'],
    ],
  ])('%s', (_label, manifests, cycle) => {
    let thrown: PackResolutionError | undefined;
    try {
      resolvePacks(registry(...manifests), [cycle[0] as PackId]);
    } catch (error) {
      thrown = error as PackResolutionError;
    }
    expect(thrown?.code).toBe('DEPENDENCY_CYCLE');
    expect(thrown?.cycle).toEqual(cycle);
  });

  it('ignores unreachable cycles and does not mistake shared dependencies for cycles', () => {
    const plan = resolvePacks(
      registry(
        manifest('core', 'base'),
        manifest('language', 'go', ['core/base']),
        manifest('language', 'a', ['language/b']),
        manifest('language', 'b', ['language/a']),
      ),
      ['language/go'],
    );
    expect(plan.packs.map((pack) => pack.id)).toEqual([
      'core/base',
      'language/go',
    ]);
  });

  it('detects one-sided and symmetric conflicts once, after closure', () => {
    const oneSided = (() => {
      try {
        resolvePacks(
          registry(
            manifest('language', 'go'),
            manifest('framework', 'gin', [], ['language/go']),
          ),
          ['framework/gin', 'language/go'],
        );
      } catch (error) {
        return error as PackResolutionError;
      }
      throw new Error('Expected error');
    })();
    expect(oneSided.code).toBe('PACK_CONFLICT');
    expect(oneSided.conflictingIds).toEqual(['framework/gin', 'language/go']);

    const symmetric = (() => {
      try {
        resolvePacks(
          registry(
            manifest('language', 'go', [], ['framework/gin']),
            manifest('framework', 'gin', [], ['language/go']),
          ),
          ['language/go', 'framework/gin'],
        );
      } catch (error) {
        return error as PackResolutionError;
      }
      throw new Error('Expected error');
    })();
    expect(symmetric.conflictingIds).toEqual(['framework/gin', 'language/go']);
  });

  it('protects inputs, manifests, and future invocations', () => {
    const input = ['framework/gin', 'framework/gin'] as PackId[];
    const source = manifest('framework', 'gin');
    const registryValue = registry(source);
    const plan = resolvePacks(registryValue, input);
    expect(input).toEqual(['framework/gin', 'framework/gin']);
    expect(source.dependencies).toEqual([]);
    expect(() => (plan.requested as PackId[]).push('core/base')).toThrow();
    expect(() => plan.packs[0]!.manifest.aliases.push('mutated')).toThrow();
    expect(resolvePacks(registryValue, ['framework/gin']).packs).toHaveLength(
      1,
    );
  });

  it('is deterministic across registry, request, and dependency order', () => {
    const first = [
      manifest('core', 'base'),
      manifest('language', 'go', ['core/base']),
      manifest('language', 'typescript', ['core/base']),
      manifest('framework', 'gin', ['language/typescript', 'language/go']),
    ];
    const second = [...first].reverse().map((value) => ({
      ...value,
      dependencies: [...value.dependencies].reverse(),
    }));
    const a = resolvePacks(registry(...first), ['framework/gin', 'core/base']);
    const b = resolvePacks(registry(...second), ['core/base', 'framework/gin']);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
