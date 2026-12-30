import { assertTargetRoot } from './path-safety.js';
import { executeInstallationWithCommit } from './executor.js';
import {
  loadInstallationManifest,
  publishInitialManifest,
} from '../manifest/store.js';
import { ManifestError } from '../manifest/manifest-errors.js';
import { InstallationError } from './installation-errors.js';
import {
  serializeInstallationManifest,
  validateInstallationManifest,
} from '../manifest/schema.js';
import { sha256File, sha256Text } from '../manifest/hashing.js';
import { inspectDestination } from './path-safety.js';
import { inspectManifestFiles } from '../manifest/inspector.js';
import type {
  ManagedInstallationPlan,
  ManagedInstallationResult,
} from './managed-types.js';
import { sharedMutableConfigurationPaths } from './planner.js';

const trustedPlans = new WeakSet<object>();

export function registerManagedInstallationPlan(
  plan: ManagedInstallationPlan,
): void {
  trustedPlans.add(plan);
}

function assertPlanCoverage(plan: ManagedInstallationPlan): void {
  if (!trustedPlans.has(plan))
    throw new ManifestError(
      'INVALID_MANAGED_INSTALLATION_PLAN',
      'Managed installation plan was not produced by the planner.',
    );
  if (!plan.candidateManifest) {
    if (
      plan.resolution.packs.length !== 0 ||
      plan.installation.operations.length
    )
      throw new ManifestError(
        'INVALID_MANAGED_INSTALLATION_PLAN',
        'Managed plan is missing candidate metadata.',
      );
    return;
  }
  const expectedPacks = plan.resolution.packs.map((pack) => ({
    id: pack.id,
    version: pack.manifest.version,
    explicit: pack.explicit,
    requiredBy: [...pack.requiredBy],
  }));
  if (
    JSON.stringify(expectedPacks) !==
    JSON.stringify(plan.candidateManifest.packs)
  )
    throw new ManifestError(
      'INVALID_MANAGED_INSTALLATION_PLAN',
      'Managed plan candidate packs do not match resolution.',
    );
  const operations = new Map(
    plan.installation.operations.map((operation) => [
      operation.destination,
      operation,
    ]),
  );
  if (
    operations.size !== plan.installation.operations.length ||
    operations.size !== plan.candidateManifest.files.length ||
    plan.candidateManifest.files.some((file) => !operations.has(file.path))
  )
    throw new ManifestError(
      'INVALID_MANAGED_INSTALLATION_PLAN',
      'Managed plan candidate files do not match installation operations.',
    );
  const authorized = new Map<string, string[]>();
  for (const pack of plan.resolution.packs)
    for (const file of pack.manifest.files) {
      const packIds = authorized.get(file.destination) ?? [];
      packIds.push(pack.id);
      authorized.set(file.destination, packIds);
    }
  for (const operation of plan.installation.operations) {
    const expectedPackIds = [
      ...(authorized.get(operation.destination) ?? []),
    ].sort();
    if (
      JSON.stringify(expectedPackIds) !==
      JSON.stringify([...operation.packIds].sort())
    )
      throw new ManifestError(
        'INVALID_MANAGED_INSTALLATION_PLAN',
        `Installation operation "${operation.destination}" is not authorized by resolution.`,
        { destination: operation.destination },
      );
  }
}

function validatePlan(plan: ManagedInstallationPlan): void {
  if (
    !plan ||
    typeof plan !== 'object' ||
    !plan.installation ||
    !plan.resolution ||
    !Array.isArray(plan.resolution.packs) ||
    (!plan.candidateManifest &&
      !plan.currentManifest &&
      plan.resolution.packs.length > 0)
  ) {
    throw new ManifestError(
      'INVALID_MANAGED_INSTALLATION_PLAN',
      'Managed installation plan is invalid.',
    );
  }
  if (plan.installation.targetRoot !== plan.targetRoot)
    throw new ManifestError(
      'INVALID_MANAGED_INSTALLATION_PLAN',
      'Managed plan target roots do not match.',
    );
  if (plan.candidateManifest)
    validateInstallationManifest(plan.candidateManifest);
  if (
    plan.currentManifest &&
    plan.candidateManifest &&
    serializeInstallationManifest(plan.currentManifest) !==
      serializeInstallationManifest(plan.candidateManifest)
  )
    throw new ManifestError(
      'INVALID_MANAGED_INSTALLATION_PLAN',
      'Managed plan changes recorded metadata.',
    );
  assertPlanCoverage(plan);
}

export async function executeManagedInstallation(
  plan: ManagedInstallationPlan,
): Promise<ManagedInstallationResult> {
  validatePlan(plan);
  await assertTargetRoot(plan.targetRoot);
  const before = await loadInstallationManifest(plan.targetRoot);
  if (JSON.stringify(before) !== JSON.stringify(plan.currentManifest)) {
    throw new ManifestError(
      'MANIFEST_CHANGED',
      'Manifest changed after planning.',
    );
  }
  if (plan.noOp) {
    if (plan.currentManifest) {
      for (const inspection of await inspectManifestFiles(
        plan.targetRoot,
        plan.currentManifest,
      )) {
        // Allow shared mutable configuration to be modified without error
        if (sharedMutableConfigurationPaths.has(inspection.path)) {
          continue;
        }
        if (inspection.state === 'MISSING' || inspection.state === 'MODIFIED') {
          const code =
            inspection.ownership === 'managed'
              ? inspection.state === 'MISSING'
                ? 'MANAGED_FILE_MISSING'
                : 'MANAGED_FILE_MODIFIED'
              : inspection.state === 'MISSING'
                ? 'EXTERNAL_FILE_MISSING'
                : 'EXTERNAL_FILE_MODIFIED';
          throw new ManifestError(
            code,
            `Recorded ${inspection.ownership} file "${inspection.path}" is not unchanged.`,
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
    return Object.freeze({
      status: 'NO_OP',
      manifest: plan.currentManifest,
      created: Object.freeze([]),
      skipped: Object.freeze(
        plan.installation.operations
          .map((operation) => operation.destination)
          .sort(),
      ),
      manifestWritten: false,
    });
  }
  let written = false;
  const diagnostics: string[] = [];
  const result = await executeInstallationWithCommit(
    plan.installation,
    async (installationResult) => {
      if (!plan.candidateManifest) return;
      const afterFiles = [...plan.candidateManifest.files];
      for (const file of afterFiles) {
        const operation = plan.installation.operations.find(
          (item) => item.destination === file.path,
        );
        if (!operation)
          throw new ManifestError(
            'INVALID_MANAGED_INSTALLATION_PLAN',
            `Manifest path "${file.path}" has no installation operation.`,
          );
        const previous = plan.currentManifest?.files.find(
          (item) => item.path === file.path,
        );
        const expectedOwnership =
          previous?.ownership ??
          (operation.action === 'CREATE' ? 'managed' : 'external');
        // For shared mutable configuration, verify against actual file hash instead of operation content
        let expectedSha256: string;
        if (sharedMutableConfigurationPaths.has(file.path)) {
          const destination = await inspectDestination(
            await assertTargetRoot(plan.targetRoot),
            file.path,
          );
          if (destination.destinationState !== 'regular-file')
            throw new ManifestError(
              'MANAGED_FILE_MISSING',
              `Installed file "${file.path}" is not a regular file.`,
              { destination: file.path },
            );
          expectedSha256 = await sha256File(destination.absolutePath);
        } else {
          expectedSha256 = sha256Text(operation.content);
        }
        if (
          file.ownership !== expectedOwnership ||
          file.sha256 !== expectedSha256 ||
          JSON.stringify([...file.packIds].sort()) !==
            JSON.stringify([...operation.packIds].sort())
        )
          throw new ManifestError(
            'INVALID_MANAGED_INSTALLATION_PLAN',
            `Manifest provenance for "${file.path}" does not match installation.`,
            { destination: file.path },
          );
        if (
          !installationResult.created.includes(file.path) &&
          !installationResult.skipped.includes(file.path)
        ) {
          throw new ManifestError(
            'INVALID_MANAGED_INSTALLATION_PLAN',
            `Installation did not account for "${file.path}".`,
          );
        }
        const destination = await inspectDestination(
          await assertTargetRoot(plan.targetRoot),
          file.path,
        );
        if (destination.destinationState !== 'regular-file')
          throw new ManifestError(
            'MANAGED_FILE_MISSING',
            `Installed file "${file.path}" is not a regular file.`,
            { destination: file.path },
          );
        if ((await sha256File(destination.absolutePath)) !== file.sha256)
          throw new ManifestError(
            'MANIFEST_WRITE_FAILED',
            `Installed file "${file.path}" failed byte verification.`,
            { destination: file.path },
          );
      }
      diagnostics.push(
        ...(await publishInitialManifest(
          plan.targetRoot,
          plan.candidateManifest,
        )),
      );
      written = true;
    },
  );
  return Object.freeze({
    status: 'INSTALLED',
    manifest: plan.candidateManifest,
    created: result.created,
    skipped: result.skipped,
    manifestWritten: written,
    diagnostics:
      diagnostics.length > 0 ? Object.freeze([...diagnostics]) : undefined,
  });
}