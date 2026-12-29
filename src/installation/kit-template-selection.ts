import type { PackId, PackManifest } from '../packs/schema.js';
import type { ResolutionPlan, ResolvedPack } from '../packs/resolver.js';
import { InstallationError } from './installation-errors.js';

const BLENDER_KIT_ID: PackId = 'kit/blender';
const CORE_PACK_ID: PackId = 'core/base';

const BLENDER_REPLACEMENT_DESTINATIONS = [
  'AGENTS.md',
  'opencode.json',
] as const;

function findPack(
  resolution: ResolutionPlan,
  packId: PackId,
): ResolvedPack | undefined {
  return resolution.packs.find((pack) => pack.id === packId);
}

function hasAllReplacements(manifest: PackManifest): boolean {
  const destinations = new Set(manifest.files.map((file) => file.destination));
  return BLENDER_REPLACEMENT_DESTINATIONS.every((dest) =>
    destinations.has(dest),
  );
}

function excludeCoreMappings(manifest: PackManifest): PackManifest {
  const destinationsToExclude = new Set<string>(
    BLENDER_REPLACEMENT_DESTINATIONS,
  );
  const filteredFiles = manifest.files.filter(
    (file) => !destinationsToExclude.has(file.destination),
  );

  return {
    ...manifest,
    files: filteredFiles,
  };
}

export function applyKitTemplateSelection(
  resolution: ResolutionPlan,
): ResolutionPlan {
  const blenderPack = findPack(resolution, BLENDER_KIT_ID);
  if (!blenderPack) {
    return resolution;
  }

  const corePack = findPack(resolution, CORE_PACK_ID);
  if (!corePack) {
    return resolution;
  }

  if (!hasAllReplacements(blenderPack.manifest)) {
    throw new InstallationError(
      'INVALID_INSTALLATION_PLAN',
      'Blender kit selected but required replacement templates are missing. The Blender pack must provide both AGENTS.md and opencode.json.',
      { packId: BLENDER_KIT_ID },
    );
  }

  const modifiedPacks = resolution.packs.map((pack) => {
    if (pack.id === CORE_PACK_ID) {
      return {
        ...pack,
        manifest: excludeCoreMappings(pack.manifest),
      };
    }
    return pack;
  });

  return {
    ...resolution,
    packs: modifiedPacks,
  };
}
