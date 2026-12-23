import {
  assertTargetRoot,
  inspectDestination,
} from '../installation/path-safety.js';
import type { InstallationManifest, InstalledFile } from './schema.js';
import { sha256File } from './hashing.js';

export type ManifestFileState = 'UNCHANGED' | 'MODIFIED' | 'MISSING' | 'UNSAFE';
export interface ManifestFileInspection {
  readonly path: string;
  readonly ownership: InstalledFile['ownership'];
  readonly expectedHash: string;
  readonly actualHash?: string;
  readonly state: ManifestFileState;
  readonly diagnostic?: string;
}

export async function inspectManifestFiles(
  targetRoot: string,
  manifest: InstallationManifest,
): Promise<readonly ManifestFileInspection[]> {
  const target = await assertTargetRoot(targetRoot);
  const results: ManifestFileInspection[] = [];
  for (const file of [...manifest.files].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )) {
    try {
      const destination = await inspectDestination(target, file.path);
      if (destination.destinationState === 'missing') {
        results.push({
          path: file.path,
          ownership: file.ownership,
          expectedHash: file.sha256,
          state: 'MISSING',
        });
        continue;
      }
      if (destination.destinationState !== 'regular-file') {
        results.push({
          path: file.path,
          ownership: file.ownership,
          expectedHash: file.sha256,
          state: 'UNSAFE',
          diagnostic: 'Recorded path is not a regular file.',
        });
        continue;
      }
      const actualHash = await sha256File(destination.absolutePath);
      results.push({
        path: file.path,
        ownership: file.ownership,
        expectedHash: file.sha256,
        actualHash,
        state: actualHash === file.sha256 ? 'UNCHANGED' : 'MODIFIED',
      });
    } catch (error) {
      results.push({
        path: file.path,
        ownership: file.ownership,
        expectedHash: file.sha256,
        state: 'UNSAFE',
        diagnostic: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return Object.freeze(results);
}
