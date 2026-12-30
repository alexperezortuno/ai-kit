import { readFile } from 'node:fs/promises';
import { bundledPackRoot } from '../packs/loader.js';
import type { ResolutionPlan } from '../packs/resolver.js';
import { isPortablePath } from '../packs/schema.js';
import { renderTemplate } from '../templates/renderer.js';
import { TemplateError } from '../templates/template-errors.js';
import { InstallationError } from './installation-errors.js';
import {
  assertTargetRoot,
  comparePortablePaths,
  findFileDirectoryCollision,
  inspectDestination,
} from './path-safety.js';
import { locatePackSource, readSourceText } from './source-locator.js';
import type {
  InstallationOptions,
  InstallationOperation,
  InstallationPlan,
} from './types.js';

// Shared mutable configuration paths - these can be legitimately modified by external tools (e.g., APM, user)
export const sharedMutableConfigurationPaths = new Set<string>(['opencode.json']);

export async function planInstallation(
  resolution: ResolutionPlan,
  options: InstallationOptions,
): Promise<InstallationPlan> {
  if (!resolution || !Array.isArray(resolution.packs)) {
    throw new InstallationError(
      'INVALID_INSTALLATION_PLAN',
      'Resolution plan must contain a valid packs array.',
    );
  }
  if (!options || typeof options.target !== 'string') {
    throw new InstallationError(
      'INVALID_TARGET',
      'Installation target must be a path string.',
    );
  }

  const packRoot = options.packRoot ?? bundledPackRoot();
  const target = await assertTargetRoot(options.target);

  // Validate destination mappings lexically before reading pack sources.
  for (const resolvedPack of resolution.packs) {
    for (const mapping of resolvedPack.manifest.files) {
      if (!isPortablePath(mapping.destination)) {
        throw new InstallationError(
          'UNSAFE_PATH',
          `Invalid destination path "${mapping.destination}".`,
          { packId: resolvedPack.id, source: mapping.source },
        );
      }
    }
  }

  const byDestination = new Map<
    string,
    { content: string; packIds: Set<string> }
  >();

  const packs = [...resolution.packs].sort((left, right) =>
    comparePortablePaths(left.id, right.id),
  );

  for (const resolvedPack of packs) {
    const manifest = resolvedPack.manifest;
    const files = [...manifest.files].sort(
      (left, right) =>
        comparePortablePaths(left.destination, right.destination) ||
        comparePortablePaths(left.source, right.source),
    );

    for (const mapping of files) {
      const sourcePath = await locatePackSource(
        packRoot,
        manifest,
        mapping.source,
      );
      const templateText = await readSourceText(
        sourcePath,
        manifest,
        mapping.source,
      );

      let content: string;
      try {
        content = renderTemplate(templateText, options.context);
      } catch (error) {
        if (error instanceof TemplateError) {
          throw new InstallationError(error.code, error.message, {
            packId: resolvedPack.id,
            source: mapping.source,
            destination: mapping.destination,
            variable: error.variable,
            cause: error,
          });
        }
        throw new InstallationError(
          'INVALID_TEMPLATE',
          `Template error in source "${mapping.source}".`,
          {
            packId: resolvedPack.id,
            source: mapping.source,
            destination: mapping.destination,
            cause: error,
          },
        );
      }

      const existing = byDestination.get(mapping.destination);
      if (existing) {
        if (existing.content !== content) {
          const conflictingPackIds = [
            ...new Set([...existing.packIds, resolvedPack.id]),
          ].sort(comparePortablePaths);
          throw new InstallationError(
            'DESTINATION_COLLISION',
            `Conflicting content for destination "${mapping.destination}".`,
            {
              destination: mapping.destination,
              packIds: conflictingPackIds,
            },
          );
        }
        existing.packIds.add(resolvedPack.id);
      } else {
        byDestination.set(mapping.destination, {
          content,
          packIds: new Set([resolvedPack.id]),
        });
      }
    }
  }

  const destinations = [...byDestination.keys()].sort(comparePortablePaths);
  const collision = findFileDirectoryCollision(destinations);
  if (collision) {
    throw new InstallationError(
      'DESTINATION_COLLISION',
      `File-versus-directory collision between "${collision[0]}" and "${collision[1]}".`,
      {
        destination: collision[0],
        packIds: [...byDestination.get(collision[0])!.packIds].sort(
          comparePortablePaths,
        ),
      },
    );
  }

  const operations: InstallationOperation[] = [];

  for (const destination of destinations) {
    const entry = byDestination.get(destination)!;
    const packIds = [...entry.packIds].sort(comparePortablePaths);
    const inspection = await inspectDestination(target, destination);

    let action: 'CREATE' | 'SKIP_IDENTICAL' = 'CREATE';
    let finalContent = entry.content;

    if (inspection.destinationState === 'regular-file') {
      const existingBytes = await readFile(inspection.absolutePath);
      const renderedBytes = Buffer.from(entry.content, 'utf8');
      if (existingBytes.equals(renderedBytes)) {
        action = 'SKIP_IDENTICAL';
      } else {
        // Shared mutable configuration: tolerate external modifications, skip without overwriting
        if (sharedMutableConfigurationPaths.has(destination)) {
          // Use existing content to skip without changing the file
          finalContent = existingBytes.toString('utf8');
          action = 'SKIP_IDENTICAL';
        } else {
          throw new InstallationError(
            'DESTINATION_EXISTS',
            `Destination "${destination}" already exists with different content.`,
            { destination, packIds },
          );
        }
      }
    } else if (inspection.destinationState !== 'missing') {
      throw new InstallationError(
        'DESTINATION_COLLISION',
        `Destination "${destination}" already exists as a ${inspection.destinationState}.`,
        { destination, packIds },
      );
    }

    operations.push(
      Object.freeze({
        destination,
        content: finalContent,
        packIds: Object.freeze(packIds),
        action,
      }),
    );
  }

  return Object.freeze({
    targetRoot: target.absoluteRoot,
    operations: Object.freeze(operations),
  });
}