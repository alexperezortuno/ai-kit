import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { categoryDirectories } from '../packs/loader.js';
import {
  canonicalSlug,
  isPortablePath,
  type PackManifest,
} from '../packs/schema.js';
import { InstallationError } from './installation-errors.js';

export type SourcePackReference = Pick<PackManifest, 'id' | 'type'>;

function isWithin(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return (
    rel === '' ||
    (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  );
}

function sourceError(
  code: 'SOURCE_NOT_FOUND' | 'INVALID_SOURCE' | 'UNSAFE_PATH',
  message: string,
  details: {
    packId?: PackManifest['id'];
    source?: string;
    cause?: unknown;
  } = {},
): InstallationError {
  return new InstallationError(code, message, details);
}

async function inspectSegment(
  path: string,
  packId: PackManifest['id'],
  sourcePath: string,
  kind: 'directory' | 'file',
): Promise<void> {
  let info;
  try {
    info = await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw sourceError(
        'SOURCE_NOT_FOUND',
        `Missing ${kind === 'file' ? 'source file' : 'pack directory'} for "${sourcePath}".`,
        { packId, source: sourcePath, cause: error },
      );
    }
    throw sourceError('INVALID_SOURCE', `Unable to inspect "${sourcePath}".`, {
      packId,
      source: sourcePath,
      cause: error,
    });
  }

  if (info.isSymbolicLink()) {
    throw sourceError(
      'UNSAFE_PATH',
      `Symbolic link is not allowed in source path "${sourcePath}".`,
      { packId, source: sourcePath },
    );
  }
  if (kind === 'directory' ? !info.isDirectory() : !info.isFile()) {
    throw sourceError(
      'INVALID_SOURCE',
      kind === 'directory'
        ? `Expected a directory for source path "${sourcePath}".`
        : `Source is not a regular file: "${sourcePath}".`,
      { packId, source: sourcePath },
    );
  }
}

export async function locatePackSource(
  packRoot: string,
  pack: SourcePackReference,
  sourcePath: string,
): Promise<string> {
  if (!isPortablePath(sourcePath)) {
    throw sourceError(
      'UNSAFE_PATH',
      `Source path "${sourcePath}" is not a safe portable path.`,
      {
        packId: pack.id,
        source: sourcePath,
      },
    );
  }

  const categoryDirectory = categoryDirectories[pack.type];
  if (!categoryDirectory) {
    throw sourceError(
      'INVALID_SOURCE',
      `Unsupported pack type "${pack.type}".`,
      {
        packId: pack.id,
        source: sourcePath,
      },
    );
  }

  const root = resolve(packRoot);
  let rootInfo;
  try {
    rootInfo = await lstat(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw sourceError('SOURCE_NOT_FOUND', 'Pack root does not exist.', {
        packId: pack.id,
        source: sourcePath,
        cause: error,
      });
    }
    throw sourceError('INVALID_SOURCE', 'Unable to inspect pack root.', {
      packId: pack.id,
      source: sourcePath,
      cause: error,
    });
  }
  if (rootInfo.isSymbolicLink()) {
    throw sourceError('UNSAFE_PATH', 'Pack root must not be a symbolic link.', {
      packId: pack.id,
      source: sourcePath,
    });
  }
  if (!rootInfo.isDirectory()) {
    throw sourceError('INVALID_SOURCE', 'Pack root is not a directory.', {
      packId: pack.id,
      source: sourcePath,
    });
  }

  const packSegments =
    pack.type === 'core'
      ? [categoryDirectory]
      : [categoryDirectory, canonicalSlug(pack.id)];

  let packDirectory = root;
  for (const segment of packSegments) {
    packDirectory = join(packDirectory, segment);
    await inspectSegment(packDirectory, pack.id, sourcePath, 'directory');
  }

  const physicalRoot = await realpath(root);
  const physicalPackDirectory = await realpath(packDirectory);
  if (!isWithin(physicalRoot, physicalPackDirectory)) {
    throw sourceError(
      'UNSAFE_PATH',
      `Pack directory escapes the trusted pack root for "${pack.id}".`,
      {
        packId: pack.id,
        source: sourcePath,
      },
    );
  }

  const sourceSegments = sourcePath.split('/');
  const absoluteSource = resolve(packDirectory, ...sourceSegments);
  if (
    absoluteSource === packDirectory ||
    !isWithin(packDirectory, absoluteSource)
  ) {
    throw sourceError(
      'UNSAFE_PATH',
      `Source path "${sourcePath}" escapes its pack directory.`,
      {
        packId: pack.id,
        source: sourcePath,
      },
    );
  }

  let current = packDirectory;
  for (let index = 0; index < sourceSegments.length; index += 1) {
    current = join(current, sourceSegments[index]!);
    await inspectSegment(
      current,
      pack.id,
      sourcePath,
      index === sourceSegments.length - 1 ? 'file' : 'directory',
    );
  }

  const physicalSource = await realpath(current);
  if (
    !isWithin(physicalPackDirectory, physicalSource) ||
    !isWithin(physicalRoot, physicalSource)
  ) {
    throw sourceError(
      'UNSAFE_PATH',
      `Source path "${sourcePath}" resolves outside the trusted pack root.`,
      {
        packId: pack.id,
        source: sourcePath,
      },
    );
  }

  return current;
}

export async function readSourceText(
  path: string,
  pack: SourcePackReference,
  sourcePath: string,
): Promise<string> {
  let bytes: Buffer;
  try {
    bytes = await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw sourceError(
        'SOURCE_NOT_FOUND',
        `Source file is missing: "${sourcePath}".`,
        {
          packId: pack.id,
          source: sourcePath,
          cause: error,
        },
      );
    }
    throw sourceError(
      'INVALID_SOURCE',
      `Unable to read source file "${sourcePath}".`,
      {
        packId: pack.id,
        source: sourcePath,
        cause: error,
      },
    );
  }

  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch (error) {
    throw sourceError(
      'INVALID_SOURCE',
      `Source file "${sourcePath}" is not valid UTF-8.`,
      {
        packId: pack.id,
        source: sourcePath,
        cause: error,
      },
    );
  }
}
