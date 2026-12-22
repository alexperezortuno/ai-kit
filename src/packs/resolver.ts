import type { PackRegistry } from './registry.js';
import { isPackId, type PackId, type PackManifest } from './schema.js';
import { PackResolutionError } from './resolution-errors.js';

export interface ResolvedPack {
  readonly id: PackId;
  readonly manifest: PackManifest;
  readonly explicit: boolean;
  readonly requiredBy: readonly PackId[];
}

export interface ResolutionPlan {
  readonly requested: readonly PackId[];
  readonly packs: readonly ResolvedPack[];
}

type VisitState = 'visiting' | 'visited';

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function freezeManifest(manifest: PackManifest): PackManifest {
  const copy = structuredClone(manifest);
  copy.aliases = [...copy.aliases].sort(compareIds);
  copy.dependencies = [...copy.dependencies].sort(compareIds);
  copy.conflicts = [...copy.conflicts].sort(compareIds);
  copy.files = [...copy.files].sort((left, right) => {
    const destinationOrder = compareIds(left.destination, right.destination);
    return destinationOrder || compareIds(left.source, right.source);
  });
  for (const file of copy.files) Object.freeze(file);
  Object.freeze(copy.aliases);
  Object.freeze(copy.dependencies);
  Object.freeze(copy.conflicts);
  Object.freeze(copy.files);
  return Object.freeze(copy);
}

function missingRequested(packId: string): PackResolutionError {
  return new PackResolutionError(
    'PACK_NOT_FOUND',
    `Requested pack "${packId}" was not found in the registry.`,
    { packId },
  );
}

export function resolvePacks(
  registry: PackRegistry,
  requested: readonly PackId[],
): ResolutionPlan {
  const requestedIds = [...new Set(requested as readonly string[])].sort(
    compareIds,
  );

  for (const id of requestedIds) {
    if (!isPackId(id)) {
      throw new PackResolutionError(
        'INVALID_PACK_ID',
        `Invalid canonical pack ID "${id}".`,
        { packId: id },
      );
    }
  }

  for (const id of requestedIds) {
    if (!registry.get(id as PackId)) throw missingRequested(id);
  }

  if (requestedIds.length === 0) {
    return Object.freeze({
      requested: Object.freeze([]),
      packs: Object.freeze([]),
    });
  }

  const states = new Map<PackId, VisitState>();
  const manifests = new Map<PackId, PackManifest>();
  const reverseDependencies = new Map<PackId, Set<PackId>>();
  const ordered: PackId[] = [];
  const stack: PackId[] = [];

  const visit = (id: PackId, chain: readonly PackId[]): void => {
    const state = states.get(id);
    if (state === 'visited') return;
    if (state === 'visiting') {
      const cycleStart = stack.indexOf(id);
      const cycle = [...stack.slice(cycleStart), id];
      throw new PackResolutionError(
        'DEPENDENCY_CYCLE',
        `Dependency cycle detected: ${cycle.join(' -> ')}`,
        { cycle, dependencyChain: cycle },
      );
    }

    const manifest = registry.get(id);
    if (!manifest) {
      throw new PackResolutionError(
        'DEPENDENCY_NOT_FOUND',
        `Dependency "${id}" was not found in the registry. Chain: ${[
          ...chain,
        ].join(' -> ')}`,
        { packId: id, dependencyChain: chain },
      );
    }

    states.set(id, 'visiting');
    stack.push(id);
    manifests.set(id, manifest);
    const dependencies = [...manifest.dependencies].sort(compareIds);
    for (const dependency of dependencies) {
      visit(dependency, [...chain, dependency]);
      let dependents = reverseDependencies.get(dependency);
      if (!dependents) {
        dependents = new Set<PackId>();
        reverseDependencies.set(dependency, dependents);
      }
      dependents.add(id);
    }
    stack.pop();
    states.set(id, 'visited');
    ordered.push(id);
  };

  for (const id of requestedIds) visit(id, [id]);

  const selectedIds = [...manifests.keys()].sort(compareIds);
  const conflictPairs = new Set<string>();
  for (const id of selectedIds) {
    const manifest = manifests.get(id)!;
    for (const conflict of [...manifest.conflicts].sort(compareIds)) {
      if (!manifests.has(conflict)) continue;
      const pair = [id, conflict].sort(compareIds) as [PackId, PackId];
      conflictPairs.add(pair.join('\u0000'));
    }
  }
  const firstConflict = [...conflictPairs].sort((left, right) =>
    compareIds(left, right),
  )[0];
  if (firstConflict) {
    const conflictingIds = firstConflict.split('\u0000') as [PackId, PackId];
    throw new PackResolutionError(
      'PACK_CONFLICT',
      `Packs "${conflictingIds[0]}" and "${conflictingIds[1]}" conflict.`,
      { conflictingIds },
    );
  }

  const explicit = new Set(requestedIds as PackId[]);
  const packs = ordered.map((id) =>
    Object.freeze({
      id,
      manifest: freezeManifest(manifests.get(id)!),
      explicit: explicit.has(id),
      requiredBy: Object.freeze(
        [...(reverseDependencies.get(id) ?? [])].sort(compareIds),
      ),
    }),
  );
  return Object.freeze({
    requested: Object.freeze([...requestedIds] as PackId[]),
    packs: Object.freeze(packs),
  });
}
