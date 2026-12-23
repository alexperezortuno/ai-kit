import { lstat, mkdir, open, readFile, rmdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isPackId, isPortablePath, type PackId } from '../packs/schema.js';
import { InstallationError } from './installation-errors.js';
import {
  assertTargetRoot,
  comparePortablePaths,
  findFileDirectoryCollision,
  inspectDestination,
} from './path-safety.js';
import type {
  InstallationOperation,
  InstallationPlan,
  InstallationResult,
  RollbackFailure,
  RollbackStatus,
} from './types.js';

interface CreatedFile {
  readonly absolutePath: string;
  readonly relativePath: string;
  dev?: number;
  ino?: number;
  identityVerified: boolean;
  readonly contentBuffer: Buffer;
  complete: boolean;
}

interface CreatedDirectory {
  readonly absolutePath: string;
  readonly relativePath: string;
  dev?: number;
  ino?: number;
  identityVerified: boolean;
}

interface ValidatedOperation {
  readonly destination: string;
  readonly content: string;
  readonly packIds: readonly PackId[];
  readonly action: 'CREATE' | 'SKIP_IDENTICAL';
}

interface ValidatedPlan {
  readonly targetRoot: string;
  readonly operations: readonly ValidatedOperation[];
}

function invalidPlan(message: string): InstallationError {
  return new InstallationError('INVALID_INSTALLATION_PLAN', message);
}

function validatePlan(plan: InstallationPlan): ValidatedPlan {
  if (typeof plan !== 'object' || plan === null || Array.isArray(plan)) {
    throw invalidPlan('Installation plan must be an object.');
  }
  if (typeof plan.targetRoot !== 'string' || !plan.targetRoot) {
    throw invalidPlan('Installation plan requires a targetRoot string.');
  }
  if (!Array.isArray(plan.operations)) {
    throw invalidPlan('Installation plan requires an operations array.');
  }

  const destinations = new Set<string>();
  const operations: ValidatedOperation[] = [];

  for (const raw of plan.operations as unknown[]) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw invalidPlan('Installation operation must be an object.');
    }
    const operation = raw as Partial<InstallationOperation> &
      Record<string, unknown>;
    if (
      typeof operation.destination !== 'string' ||
      !isPortablePath(operation.destination)
    ) {
      throw invalidPlan('Installation operation has an invalid destination.');
    }
    if (typeof operation.content !== 'string') {
      throw invalidPlan('Installation operation requires string content.');
    }
    if (
      !Array.isArray(operation.packIds) ||
      operation.packIds.length === 0 ||
      !operation.packIds.every(
        (packId) => typeof packId === 'string' && isPackId(packId),
      )
    ) {
      throw invalidPlan(
        'Installation operation requires valid pack provenance.',
      );
    }
    if (
      operation.action !== 'CREATE' &&
      operation.action !== 'SKIP_IDENTICAL'
    ) {
      throw invalidPlan('Installation operation has an invalid action.');
    }
    if (destinations.has(operation.destination)) {
      throw invalidPlan(
        `Installation plan contains duplicate destination "${operation.destination}".`,
      );
    }
    destinations.add(operation.destination);
    operations.push({
      destination: operation.destination,
      content: operation.content,
      packIds: Object.freeze([...operation.packIds] as PackId[]),
      action: operation.action,
    });
  }

  const collision = findFileDirectoryCollision([...destinations]);
  if (collision) {
    throw invalidPlan(
      `Installation plan has file-versus-directory collision between "${collision[0]}" and "${collision[1]}".`,
    );
  }

  return {
    targetRoot: plan.targetRoot,
    operations: operations.sort((left, right) =>
      comparePortablePaths(left.destination, right.destination),
    ),
  };
}

export async function executeInstallation(
  plan: InstallationPlan,
): Promise<InstallationResult> {
  return executeInstallationWithCommit(plan, async () => undefined);
}

export async function executeInstallationWithCommit(
  plan: InstallationPlan,
  commit: (result: InstallationResult) => Promise<void>,
): Promise<InstallationResult> {
  const validated = validatePlan(plan);
  const target = await assertTargetRoot(validated.targetRoot);

  const createdFiles: CreatedFile[] = [];
  const createdDirectories: CreatedDirectory[] = [];
  const skipped: string[] = [];

  const preflight = async (): Promise<void> => {
    for (const operation of validated.operations) {
      const inspection = await inspectDestination(
        target,
        operation.destination,
      );
      if (operation.action === 'SKIP_IDENTICAL') {
        if (inspection.destinationState !== 'regular-file') {
          throw new InstallationError(
            'DESTINATION_CHANGED',
            `Destination "${operation.destination}" no longer matches the planned skip.`,
            { destination: operation.destination, packIds: operation.packIds },
          );
        }
        const existingBytes = await readFile(inspection.absolutePath);
        if (!existingBytes.equals(Buffer.from(operation.content, 'utf8'))) {
          throw new InstallationError(
            'DESTINATION_CHANGED',
            `Destination "${operation.destination}" content changed since planning.`,
            { destination: operation.destination, packIds: operation.packIds },
          );
        }
      } else if (inspection.destinationState !== 'missing') {
        throw new InstallationError(
          'DESTINATION_CHANGED',
          `Destination "${operation.destination}" appeared after planning.`,
          { destination: operation.destination, packIds: operation.packIds },
        );
      }
    }
  };

  const rollback = async (): Promise<{
    status: RollbackStatus;
    remaining: readonly string[];
    errors: readonly RollbackFailure[];
  }> => {
    if (createdFiles.length === 0 && createdDirectories.length === 0) {
      return { status: 'NOT_NEEDED', remaining: [], errors: [] };
    }

    const remaining: string[] = [];
    const errors: RollbackFailure[] = [];

    for (const file of [...createdFiles].reverse()) {
      if (!file.identityVerified) {
        remaining.push(file.relativePath);
        errors.push({
          resource: file.relativePath,
          error:
            'Resource identity could not be established safely; resource was preserved.',
        });
        continue;
      }
      try {
        const info = await lstat(file.absolutePath);
        if (!info.isFile() || info.isSymbolicLink()) {
          remaining.push(file.relativePath);
          errors.push({
            resource: file.relativePath,
            error: 'Resource is no longer a regular file.',
          });
          continue;
        }
        if (info.dev !== file.dev || info.ino !== file.ino) {
          remaining.push(file.relativePath);
          errors.push({
            resource: file.relativePath,
            error: 'Resource identity changed before rollback.',
          });
          continue;
        }
        if (file.complete) {
          const bytes = await readFile(file.absolutePath);
          if (!bytes.equals(file.contentBuffer)) {
            remaining.push(file.relativePath);
            errors.push({
              resource: file.relativePath,
              error: 'Resource content changed before rollback.',
            });
            continue;
          }
        }
        await unlink(file.absolutePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        remaining.push(file.relativePath);
        errors.push({
          resource: file.relativePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    for (const directory of [...createdDirectories].reverse()) {
      if (!directory.identityVerified) {
        remaining.push(directory.relativePath);
        errors.push({
          resource: directory.relativePath,
          error:
            'Resource identity could not be established safely; resource was preserved.',
        });
        continue;
      }
      try {
        const info = await lstat(directory.absolutePath);
        if (!info.isDirectory() || info.isSymbolicLink()) {
          remaining.push(directory.relativePath);
          errors.push({
            resource: directory.relativePath,
            error: 'Resource is no longer a directory.',
          });
          continue;
        }
        if (info.dev !== directory.dev || info.ino !== directory.ino) {
          remaining.push(directory.relativePath);
          errors.push({
            resource: directory.relativePath,
            error: 'Directory identity changed before rollback.',
          });
          continue;
        }
        await rmdir(directory.absolutePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        remaining.push(directory.relativePath);
        errors.push({
          resource: directory.relativePath,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      status:
        errors.length > 0 || remaining.length > 0 ? 'INCOMPLETE' : 'COMPLETE',
      remaining,
      errors,
    };
  };

  try {
    // Revalidate every operation before creating anything.
    await preflight();

    for (const operation of validated.operations) {
      const inspection = await inspectDestination(
        target,
        operation.destination,
      );

      if (operation.action === 'SKIP_IDENTICAL') {
        if (inspection.destinationState !== 'regular-file') {
          throw new InstallationError(
            'DESTINATION_CHANGED',
            `Destination "${operation.destination}" no longer matches the planned skip.`,
            { destination: operation.destination, packIds: operation.packIds },
          );
        }
        const existingBytes = await readFile(inspection.absolutePath);
        if (!existingBytes.equals(Buffer.from(operation.content, 'utf8'))) {
          throw new InstallationError(
            'DESTINATION_CHANGED',
            `Destination "${operation.destination}" content changed before skip.`,
            { destination: operation.destination, packIds: operation.packIds },
          );
        }
        skipped.push(operation.destination);
        continue;
      }

      if (inspection.destinationState !== 'missing') {
        throw new InstallationError(
          'DESTINATION_CHANGED',
          `Destination "${operation.destination}" appeared before execution.`,
          { destination: operation.destination, packIds: operation.packIds },
        );
      }

      for (const relativeParent of inspection.missingParentDirectories) {
        const absoluteParent = resolve(target.absoluteRoot, relativeParent);
        let parentInfo = null;
        try {
          parentInfo = await lstat(absoluteParent);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw new InstallationError(
              'INSTALLATION_FAILED',
              `Unable to inspect destination directory "${relativeParent}".`,
              {
                destination: operation.destination,
                packIds: operation.packIds,
                cause: error,
              },
            );
          }
        }

        if (parentInfo) {
          if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) {
            throw new InstallationError(
              'UNSAFE_PATH',
              `Destination parent "${relativeParent}" is not a safe directory.`,
              {
                destination: operation.destination,
                packIds: operation.packIds,
              },
            );
          }
          continue;
        }

        try {
          await mkdir(absoluteParent, { recursive: false });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
            const info = await lstat(absoluteParent);
            if (info.isSymbolicLink() || !info.isDirectory()) {
              throw new InstallationError(
                'UNSAFE_PATH',
                `Destination parent "${relativeParent}" is not a safe directory.`,
                {
                  destination: operation.destination,
                  packIds: operation.packIds,
                },
              );
            }
            continue;
          }
          throw new InstallationError(
            'INSTALLATION_FAILED',
            `Unable to create destination directory "${relativeParent}": ${error instanceof Error ? error.message : String(error)}`,
            {
              destination: operation.destination,
              packIds: operation.packIds,
              cause: error,
            },
          );
        }

        const createdDirectory: CreatedDirectory = {
          absolutePath: absoluteParent,
          relativePath: relativeParent,
          identityVerified: false,
        };
        createdDirectories.push(createdDirectory);

        let info;
        try {
          info = await lstat(absoluteParent);
        } catch (error) {
          throw new InstallationError(
            'INSTALLATION_FAILED',
            `Unable to record created directory "${relativeParent}".`,
            {
              destination: operation.destination,
              packIds: operation.packIds,
              cause: error,
            },
          );
        }
        createdDirectory.dev = info.dev;
        createdDirectory.ino = info.ino;
        createdDirectory.identityVerified = true;
      }

      // Revalidate the destination immediately before exclusive creation.
      let preCreateInfo = null;
      try {
        preCreateInfo = await lstat(inspection.absolutePath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw new InstallationError(
            'INSTALLATION_FAILED',
            `Unable to inspect destination "${operation.destination}".`,
            {
              destination: operation.destination,
              packIds: operation.packIds,
              cause: error,
            },
          );
        }
      }
      if (preCreateInfo) {
        if (preCreateInfo.isSymbolicLink()) {
          throw new InstallationError(
            'UNSAFE_PATH',
            `Destination "${operation.destination}" is a symbolic link.`,
            { destination: operation.destination, packIds: operation.packIds },
          );
        }
        throw new InstallationError(
          'DESTINATION_CHANGED',
          `Destination "${operation.destination}" appeared before creation.`,
          { destination: operation.destination, packIds: operation.packIds },
        );
      }

      let handle;
      try {
        handle = await open(inspection.absolutePath, 'wx');
      } catch (error) {
        const errno = (error as NodeJS.ErrnoException).code;
        if (errno === 'EEXIST') {
          let existingInfo = null;
          try {
            existingInfo = await lstat(inspection.absolutePath);
          } catch {
            existingInfo = null;
          }
          if (existingInfo?.isSymbolicLink()) {
            throw new InstallationError(
              'UNSAFE_PATH',
              `Destination "${operation.destination}" is a symbolic link.`,
              {
                destination: operation.destination,
                packIds: operation.packIds,
                cause: error,
              },
            );
          }
          throw new InstallationError(
            'DESTINATION_CHANGED',
            `Destination "${operation.destination}" appeared before exclusive creation.`,
            {
              destination: operation.destination,
              packIds: operation.packIds,
              cause: error,
            },
          );
        }
        throw new InstallationError(
          'INSTALLATION_FAILED',
          `Unable to create destination "${operation.destination}": ${error instanceof Error ? error.message : String(error)}`,
          {
            destination: operation.destination,
            packIds: operation.packIds,
            cause: error,
          },
        );
      }

      let info;
      const createdFile: CreatedFile = {
        absolutePath: inspection.absolutePath,
        relativePath: operation.destination,
        contentBuffer: Buffer.from(operation.content, 'utf8'),
        identityVerified: false,
        complete: false,
      };
      createdFiles.push(createdFile);
      try {
        info = await handle.stat();
      } catch (error) {
        let closeError: unknown;
        try {
          await handle.close();
        } catch (error) {
          closeError = error;
        }
        throw new InstallationError(
          'INSTALLATION_FAILED',
          `Unable to record created file "${operation.destination}": ${error instanceof Error ? error.message : String(error)}${closeError ? ` Close also failed: ${closeError instanceof Error ? closeError.message : String(closeError)}` : ''}`,
          {
            destination: operation.destination,
            packIds: operation.packIds,
            cause: error,
          },
        );
      }

      createdFile.dev = info.dev;
      createdFile.ino = info.ino;
      createdFile.identityVerified = true;

      let writeError: unknown;
      try {
        await handle.writeFile(operation.content, 'utf8');
        createdFile.complete = true;
      } catch (error) {
        writeError = error;
      }

      let closeError: unknown;
      try {
        await handle.close();
      } catch (error) {
        closeError = error;
      }

      if (writeError) {
        throw new InstallationError(
          'INSTALLATION_FAILED',
          `Unable to write destination "${operation.destination}": ${writeError instanceof Error ? writeError.message : String(writeError)}${closeError ? ` Close also failed: ${closeError instanceof Error ? closeError.message : String(closeError)}` : ''}`,
          {
            destination: operation.destination,
            packIds: operation.packIds,
            cause: writeError,
          },
        );
      }
      if (closeError) {
        throw new InstallationError(
          'INSTALLATION_FAILED',
          `Unable to close destination "${operation.destination}": ${closeError instanceof Error ? closeError.message : String(closeError)}`,
          {
            destination: operation.destination,
            packIds: operation.packIds,
            cause: closeError,
          },
        );
      }
    }

    const result = Object.freeze({
      created: Object.freeze(
        createdFiles
          .map((file) => file.relativePath)
          .sort(comparePortablePaths),
      ),
      skipped: Object.freeze([...skipped].sort(comparePortablePaths)),
      createdDirectories: Object.freeze(
        createdDirectories
          .map((directory) => directory.relativePath)
          .sort(comparePortablePaths),
      ),
    });
    await commit(result);
    return result;
  } catch (error) {
    const rollbackResult = await rollback();
    const original =
      error instanceof InstallationError
        ? error
        : new InstallationError(
            'INSTALLATION_FAILED',
            error instanceof Error ? error.message : String(error),
            { cause: error },
          );

    throw new InstallationError(original.code, original.message, {
      destination: original.destination,
      packId: original.packId,
      packIds: original.packIds,
      source: original.source,
      variable: original.variable,
      rollbackStatus: rollbackResult.status,
      remainingResources:
        rollbackResult.remaining.length > 0
          ? Object.freeze([...rollbackResult.remaining])
          : undefined,
      rollbackErrors:
        rollbackResult.errors.length > 0
          ? Object.freeze([...rollbackResult.errors])
          : undefined,
      cause: original,
    });
  }
}
