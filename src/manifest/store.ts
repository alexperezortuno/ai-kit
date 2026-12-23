import {
  lstat,
  mkdir,
  open,
  link,
  unlink,
  readFile,
  rmdir,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { ManifestError } from './manifest-errors.js';
import {
  serializeInstallationManifest,
  validateInstallationManifest,
  type InstallationManifest,
} from './schema.js';

const metadataDirectory = '.ai-kit';
const manifestName = 'manifest.json';

export function manifestPath(targetRoot: string): string {
  return join(resolve(targetRoot), metadataDirectory, manifestName);
}

async function inspectMetadata(
  targetRoot: string,
  create: boolean,
): Promise<{ directory: string; manifest: string; created: boolean }> {
  const root = resolve(targetRoot);
  let rootInfo;
  try {
    rootInfo = await lstat(root);
  } catch (error) {
    throw new ManifestError(
      'MANIFEST_READ_FAILED',
      'Unable to inspect target root.',
      { cause: error },
    );
  }
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink())
    throw new ManifestError(
      'MANIFEST_READ_FAILED',
      'Target root must be a regular directory.',
      { destination: root },
    );
  const directory = join(root, metadataDirectory);
  let info;
  try {
    info = await lstat(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !create)
      return {
        directory,
        manifest: join(directory, manifestName),
        created: false,
      };
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      try {
        await mkdir(directory);
      } catch (mkdirError) {
        throw new ManifestError(
          'MANIFEST_WRITE_FAILED',
          'Unable to create metadata directory.',
          { destination: directory, cause: mkdirError },
        );
      }
      info = await lstat(directory);
    } else
      throw new ManifestError(
        create ? 'MANIFEST_WRITE_FAILED' : 'MANIFEST_READ_FAILED',
        'Unable to inspect metadata directory.',
        { destination: directory, cause: error },
      );
  }
  if (info.isSymbolicLink() || !info.isDirectory())
    throw new ManifestError(
      'MANIFEST_READ_FAILED',
      'Metadata path must be a regular directory.',
      { destination: directory },
    );
  return {
    directory,
    manifest: join(directory, manifestName),
    created: create,
  };
}

export async function loadInstallationManifest(
  targetRoot: string,
): Promise<InstallationManifest | null> {
  const paths = await inspectMetadata(targetRoot, false);
  let info;
  try {
    info = await lstat(paths.manifest);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw new ManifestError(
      'MANIFEST_READ_FAILED',
      'Unable to inspect manifest.',
      { destination: paths.manifest, cause: error },
    );
  }
  if (info.isSymbolicLink() || !info.isFile())
    throw new ManifestError(
      'MANIFEST_READ_FAILED',
      'Manifest must be a regular file.',
      { destination: paths.manifest },
    );
  let value: unknown;
  try {
    const bytes = await readFile(paths.manifest);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    value = JSON.parse(text);
  } catch (error) {
    throw new ManifestError(
      'MANIFEST_READ_FAILED',
      'Manifest is not valid UTF-8 JSON.',
      { destination: paths.manifest, cause: error },
    );
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'schemaVersion' in value &&
    (value as { schemaVersion?: unknown }).schemaVersion !== 1
  ) {
    throw new ManifestError(
      'UNSUPPORTED_MANIFEST_VERSION',
      'Manifest schema version is unsupported.',
      { destination: paths.manifest },
    );
  }
  try {
    return validateInstallationManifest(value);
  } catch (error) {
    throw new ManifestError(
      'INVALID_MANIFEST',
      'Manifest schema validation failed.',
      { destination: paths.manifest, cause: error },
    );
  }
}

export async function publishInitialManifest(
  targetRoot: string,
  manifest: InstallationManifest,
): Promise<readonly string[]> {
  const directory = join(resolve(targetRoot), metadataDirectory);
  let createdDirectory = false;
  const diagnostics: string[] = [];
  try {
    await lstat(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      createdDirectory = true;
  }
  const paths = await inspectMetadata(targetRoot, true);
  const bytes = Buffer.from(serializeInstallationManifest(manifest), 'utf8');
  const temporary = join(
    paths.directory,
    `manifest.json.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`,
  );
  let handle;
  try {
    handle = await open(temporary, 'wx', 0o600);
    await handle.writeFile(bytes);
    await handle.close();
    handle = undefined;
    await link(temporary, paths.manifest);
  } catch (error) {
    let cleanupIncomplete = false;
    if (handle) {
      try {
        await handle.close();
      } catch {
        /* preserve primary error */
      }
    }
    try {
      await unlink(temporary);
    } catch (cleanup) {
      if ((cleanup as NodeJS.ErrnoException).code !== 'ENOENT') {
        cleanupIncomplete = true;
        if (createdDirectory) {
          try {
            await rmdir(paths.directory);
          } catch {
            cleanupIncomplete = true;
          }
        }
      }
    }
    if (createdDirectory) {
      try {
        await rmdir(paths.directory);
      } catch {
        cleanupIncomplete = true;
      }
    }
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new ManifestError(
        'MANIFEST_CHANGED',
        `Manifest appeared before publication.${cleanupIncomplete ? ' Cleanup was incomplete.' : ''}`,
        { destination: paths.manifest, cause: error },
      );
    throw new ManifestError(
      'MANIFEST_WRITE_FAILED',
      `Manifest publication failed.${cleanupIncomplete ? ' Cleanup was incomplete.' : ''}`,
      { destination: paths.manifest, cause: error },
    );
  }
  try {
    await unlink(temporary);
  } catch {
    diagnostics.push(
      'Manifest published, but temporary metadata cleanup failed.',
    );
  }
  return Object.freeze(diagnostics);
}
