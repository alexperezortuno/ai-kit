import { loadInstallationManifest } from '../manifest/store.js';
import { sha256Text, sha256File } from '../manifest/hashing.js';
import {
  serializeInstallationManifest,
  validateInstallationManifest,
  type InstallationManifest,
} from '../manifest/schema.js';
import { ManifestError } from '../manifest/manifest-errors.js';
import { InstallationError } from './installation-errors.js';
import { planInstallation } from './planner.js';
import { inspectManifestFiles } from '../manifest/inspector.js';
import type { ResolutionPlan } from '../packs/resolver.js';
import type { InstallationOptions } from './types.js';
import type {
  ManagedInstallationOptions,
  ManagedInstallationPlan,
} from './managed-types.js';
import { registerManagedInstallationPlan } from './managed-executor.js';
import { sharedMutableConfigurationPaths } from './planner.js';

function candidateManifest(
  resolution: ResolutionPlan,
  installation: Awaited<ReturnType<typeof planInstallation>>,
  current: InstallationManifest | null,
): InstallationManifest {
  return validateInstallationManifest({
    schemaVersion: 1,
    packs: resolution.packs.map((pack) => ({
      id: pack.id,
      version: pack.manifest.version,
      explicit: pack.explicit,
      requiredBy: [...pack.requiredBy],
    })),
    files: installation.operations.map((operation) => {
      const previous = current?.files.find(
        (file) => file.path === operation.destination,
      );
      // For shared mutable configuration, use actual file hash instead of rendered hash
      let sha256: string;
      if (
        current &&
        sharedMutableConfigurationPaths.has(operation.destination)
      ) {
        const currentFile = current.files.find(
          (file) => file.path === operation.destination,
        );
        if (currentFile) {
          sha256 = currentFile.sha256;
        } else {
          sha256 = sha256Text(operation.content);
        }
      } else {
        sha256 = sha256Text(operation.content);
      }
      return {
        path: operation.destination,
        sha256,
        ownership:
          previous?.ownership ??
          (operation.action === 'CREATE' ? 'managed' : 'external'),
        packIds: [...operation.packIds],
      };
    }),
  });
}

function assertSameInstallation(
  current: InstallationManifest,
  candidate: InstallationManifest,
): void {
  // For shared mutable configuration, allow hash differences
  const currentFiles = new Map(current.files.map((f) => [f.path, f]));
  const candidateFiles = new Map(candidate.files.map((f) => [f.path, f]));

  // Check non-shared-mutable files match
  for (const [path, candidateFile] of candidateFiles) {
    if (sharedMutableConfigurationPaths.has(path)) continue;
    const currentFile = currentFiles.get(path);
    if (!currentFile || currentFile.sha256 !== candidateFile.sha256) {
      throw new ManifestError(
        'UPDATE_REQUIRED',
        'Requested installation differs from recorded installation.',
        { destination: path },
      );
    }
  }
}

export async function planManagedInstallation(
  resolution: ResolutionPlan,
  options: ManagedInstallationOptions,
): Promise<ManagedInstallationPlan> {
  const current = await loadInstallationManifest(options.target);
  if (current) {
    const inspections = await inspectManifestFiles(options.target, current);
    for (const inspection of inspections) {
      if (inspection.state === 'MISSING') {
        const code =
          inspection.ownership === 'managed'
            ? 'MANAGED_FILE_MISSING'
            : 'EXTERNAL_FILE_MISSING';
        throw new ManifestError(
          code,
          `Recorded ${inspection.ownership} file "${inspection.path}" is missing.`,
          { destination: inspection.path },
        );
      }
      // Allow shared mutable configuration to be modified without error
      if (inspection.state === 'MODIFIED') {
        if (sharedMutableConfigurationPaths.has(inspection.path)) {
          continue;
        }
        const code =
          inspection.ownership === 'managed'
            ? 'MANAGED_FILE_MODIFIED'
            : 'EXTERNAL_FILE_MODIFIED';
        throw new ManifestError(
          code,
          `Recorded ${inspection.ownership} file "${inspection.path}" was modified.`,
          { destination: inspection.path },
        );
      }
      if (inspection.state === 'UNSAFE')
        throw new InstallationError(
          'UNSAFE_PATH',
          `Recorded file "${inspection.path}" is unsafe.`,
          { destination: inspection.path },
        );
    }
  }
  for (const pack of resolution.packs) {
    for (const file of pack.manifest.files) {
      if (
        file.destination === '.ai-kit' ||
        file.destination.startsWith('.ai-kit/')
      ) {
        throw new ManifestError(
          'RESERVED_DESTINATION',
          `Destination "${file.destination}" targets reserved metadata.`,
          { destination: file.destination, packId: pack.id },
        );
      }
    }
  }
  const installationOptions: InstallationOptions = options;
  let installation: Awaited<ReturnType<typeof planInstallation>>;
  try {
    installation = await planInstallation(resolution, installationOptions);
  } catch (error) {
    if (
      current &&
      error instanceof InstallationError &&
      error.code === 'DESTINATION_EXISTS'
    ) {
      throw new ManifestError(
        'UPDATE_REQUIRED',
        'Generated file content changed; an update operation is required.',
        { destination: error.destination },
      );
    }
    throw error;
  }
  if (!current && resolution.packs.length === 0) {
    const plan = Object.freeze({
      targetRoot: installation.targetRoot,
      resolution,
      installation,
      currentManifest: null,
      candidateManifest: null,
      noOp: true,
    });
    registerManagedInstallationPlan(plan);
    return plan;
  }
  const candidate = candidateManifest(resolution, installation, current);
  if (current) {
    if (
      current.files.some(
        (file) => !candidate.files.some((next) => next.path === file.path),
      )
    ) {
      throw new ManifestError(
        'UPDATE_REQUIRED',
        'Recorded file mappings changed; an update or removal operation is required.',
      );
    }
    assertSameInstallation(current, candidate);
  }
  const noOp =
    current !== null &&
    installation.operations.every(
      (operation) => operation.action === 'SKIP_IDENTICAL',
    );
  const plan = Object.freeze({
    targetRoot: installation.targetRoot,
    resolution,
    installation,
    currentManifest: current,
    candidateManifest: candidate,
    noOp,
  });
  registerManagedInstallationPlan(plan);
  return plan;
}