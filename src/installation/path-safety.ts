import { lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isPortablePath } from '../packs/schema.js';
import { InstallationError } from './installation-errors.js';

export function comparePortablePaths(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function isWithinPath(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return (
    rel === '' ||
    (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
}

export interface TargetRoot {
  readonly absoluteRoot: string;
  readonly physicalRoot: string;
}

export async function assertTargetRoot(
  targetRoot: string,
): Promise<TargetRoot> {
  const absoluteRoot = resolve(targetRoot);
  let info;
  try {
    info = await lstat(absoluteRoot);
  } catch (error) {
    const errno = (error as NodeJS.ErrnoException).code;
    throw new InstallationError(
      'INVALID_TARGET',
      errno === 'ENOENT'
        ? 'Target directory does not exist.'
        : `Unable to inspect target directory: ${error instanceof Error ? error.message : String(error)}`,
      { destination: absoluteRoot, cause: error },
    );
  }
  if (info.isSymbolicLink()) {
    throw new InstallationError(
      'INVALID_TARGET',
      'Target root must not be a symbolic link.',
      {
        destination: absoluteRoot,
      },
    );
  }
  if (!info.isDirectory()) {
    throw new InstallationError(
      'INVALID_TARGET',
      'Target root must be a directory.',
      {
        destination: absoluteRoot,
      },
    );
  }
  const physicalRoot = await realpath(absoluteRoot);
  return { absoluteRoot, physicalRoot };
}

export type DestinationState =
  | 'missing'
  | 'regular-file'
  | 'directory'
  | 'special';

export interface DestinationInspection {
  readonly destination: string;
  readonly absolutePath: string;
  readonly destinationState: DestinationState;
  readonly missingParentDirectories: readonly string[];
}

export async function inspectDestination(
  target: TargetRoot,
  destination: string,
): Promise<DestinationInspection> {
  if (typeof destination !== 'string' || !isPortablePath(destination)) {
    throw new InstallationError(
      'UNSAFE_PATH',
      `Destination path "${String(destination)}" is not a safe portable path.`,
      { destination: String(destination) },
    );
  }

  const absolutePath = resolve(target.absoluteRoot, destination);
  if (
    absolutePath === target.absoluteRoot ||
    !isWithinPath(target.absoluteRoot, absolutePath)
  ) {
    throw new InstallationError(
      'UNSAFE_PATH',
      `Destination escapes target root: "${destination}".`,
      {
        destination,
      },
    );
  }

  const segments = destination.split('/');
  const parentSegments = segments.slice(0, -1);
  const missingParentDirectories: string[] = [];
  let current = target.absoluteRoot;
  let missingAncestor = false;
  let nearestExisting = target.absoluteRoot;

  for (let index = 0; index < parentSegments.length; index += 1) {
    const segment = parentSegments[index]!;
    const relativePath = parentSegments.slice(0, index + 1).join('/');
    current = join(current, segment);

    if (missingAncestor) {
      missingParentDirectories.push(relativePath);
      continue;
    }

    let info;
    try {
      info = await lstat(current);
    } catch (error) {
      const errno = (error as NodeJS.ErrnoException).code;
      if (errno === 'ENOENT' || errno === 'ENAMETOOLONG') {
        missingAncestor = true;
        missingParentDirectories.push(relativePath);
        continue;
      }
      throw new InstallationError(
        'INSTALLATION_FAILED',
        `Unable to inspect destination parent "${relativePath}": ${error instanceof Error ? error.message : String(error)}`,
        { destination, cause: error },
      );
    }

    if (info.isSymbolicLink()) {
      throw new InstallationError(
        'UNSAFE_PATH',
        `Destination parent "${relativePath}" is a symbolic link.`,
        { destination },
      );
    }
    if (!info.isDirectory()) {
      throw new InstallationError(
        'UNSAFE_PATH',
        `Destination parent "${relativePath}" is not a directory.`,
        { destination },
      );
    }
    nearestExisting = current;
  }

  let destinationState: DestinationState = 'missing';
  try {
    const info = await lstat(absolutePath);
    if (info.isSymbolicLink()) {
      throw new InstallationError(
        'UNSAFE_PATH',
        `Destination "${destination}" is a symbolic link.`,
        { destination },
      );
    }
    if (info.isDirectory()) destinationState = 'directory';
    else if (info.isFile()) destinationState = 'regular-file';
    else destinationState = 'special';
  } catch (error) {
    if (error instanceof InstallationError) throw error;
    const errno = (error as NodeJS.ErrnoException).code;
    if (errno !== 'ENOENT' && errno !== 'ENAMETOOLONG') {
      throw new InstallationError(
        'INSTALLATION_FAILED',
        `Unable to inspect destination "${destination}": ${error instanceof Error ? error.message : String(error)}`,
        { destination, cause: error },
      );
    }
  }

  const physicalNearest = await realpath(
    destinationState === 'missing' ? nearestExisting : absolutePath,
  );
  if (!isWithinPath(target.physicalRoot, physicalNearest)) {
    throw new InstallationError(
      'UNSAFE_PATH',
      `Destination "${destination}" resolves outside target root.`,
      { destination },
    );
  }

  return {
    destination,
    absolutePath,
    destinationState,
    missingParentDirectories,
  };
}

export function findFileDirectoryCollision(
  destinations: readonly string[],
): readonly [string, string] | undefined {
  const set = new Set(destinations);
  const sorted = [...destinations].sort(comparePortablePaths);
  for (const destination of sorted) {
    const segments = destination.split('/');
    for (let index = 1; index < segments.length; index += 1) {
      const prefix = segments.slice(0, index).join('/');
      if (set.has(prefix)) return [prefix, destination];
    }
  }
  return undefined;
}
