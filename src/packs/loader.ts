import { access, lstat, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InMemoryPackRegistry } from './registry.js';
import {
  packManifestSchema,
  type PackManifest,
  type PackType,
} from './schema.js';
import type { PackRegistry } from './registry.js';

export const categoryDirectories: Readonly<Record<PackType, string>> = {
  core: 'core',
  language: 'languages',
  framework: 'frameworks',
  database: 'databases',
  runtime: 'runtimes',
  provider: 'providers',
  workflow: 'workflows',
  skill: 'skills',
  kit: 'kits',
};

async function assertNotSymlink(path: string, label: string): Promise<void> {
  const info = await lstat(path);
  if (info.isSymbolicLink())
    throw new Error(`Disallowed symbolic link at ${label}: ${path}`);
}

async function readManifest(path: string): Promise<PackManifest> {
  try {
    await assertNotSymlink(path, 'manifest');
    const text = await readFile(path, 'utf8');
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error(`Malformed JSON in manifest "${path}".`);
    }
    const result = packManifestSchema.safeParse(value);
    if (!result.success)
      throw new Error(`Invalid manifest "${path}": ${result.error.message}`);
    return result.data;
  } catch (error) {
    if (error instanceof Error && error.message.includes(`manifest "${path}"`))
      throw error;
    throw new Error(
      `Unable to read manifest "${path}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function bundledPackRoot(): string {
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  const sourceRoot = resolve(moduleDirectory, '../../packs');
  if (existsSync(sourceRoot)) return sourceRoot;
  return resolve(moduleDirectory, '../../../packs');
}

export async function loadPackRegistry(
  root = bundledPackRoot(),
): Promise<PackRegistry> {
  const registryRoot = resolve(root);
  try {
    await access(registryRoot);
    const rootInfo = await lstat(registryRoot);
    if (rootInfo.isSymbolicLink())
      throw new Error(
        `Disallowed symbolic link at registry root: ${registryRoot}`,
      );
    if (!rootInfo.isDirectory())
      throw new Error(`Registry root is not a directory: ${registryRoot}`);
  } catch (error) {
    throw new Error(
      `Unable to access registry root "${registryRoot}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const manifests: PackManifest[] = [];
  for (const [type, directory] of Object.entries(categoryDirectories) as [
    PackType,
    string,
  ][]) {
    const categoryPath = join(registryRoot, directory);
    try {
      const categoryInfo = await lstat(categoryPath);
      if (categoryInfo.isSymbolicLink())
        throw new Error(
          `Disallowed symbolic link at category "${categoryPath}".`,
        );
      if (!categoryInfo.isDirectory())
        throw new Error(`Pack category is not a directory: ${categoryPath}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    if (type === 'core') {
      const manifestPath = join(categoryPath, 'pack.json');
      try {
        const manifest = await readManifest(manifestPath);
        if (manifest.id !== 'core/base' || manifest.type !== 'core') {
          throw new Error(
            `Directory identity mismatch for "${manifestPath}": expected core/base.`,
          );
        }
        manifests.push(manifest);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new Error(
            `Missing manifest for core category "${categoryPath}".`,
          );
        }
        throw error;
      }
      continue;
    }
    const entries = (await readdir(categoryPath, { withFileTypes: true })).sort(
      (a, b) => a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (entry.isSymbolicLink()) {
        throw new Error(
          `Disallowed symbolic link at pack directory: ${join(categoryPath, entry.name)}`,
        );
      }
      if (!entry.isDirectory()) continue;
      const packPath = join(categoryPath, entry.name);
      await assertNotSymlink(packPath, 'pack directory');
      const manifestPath = join(packPath, 'pack.json');
      let manifest: PackManifest;
      try {
        manifest = await readManifest(manifestPath);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          throw new Error(`Missing manifest for pack directory "${packPath}".`);
        }
        throw error;
      }
      const expectedId = `${type}/${entry.name}`;
      if (manifest.id !== expectedId || manifest.type !== type) {
        throw new Error(
          `Directory identity mismatch for "${manifestPath}": expected ${expectedId}.`,
        );
      }
      manifests.push(manifest);
    }
  }
  if (
    root === bundledPackRoot() &&
    !manifests.some((manifest) => manifest.id === 'core/base')
  ) {
    throw new Error(`Bundled registry missing required pack "core/base".`);
  }
  return new InMemoryPackRegistry(manifests);
}
