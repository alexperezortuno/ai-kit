import { z } from 'zod';
import { findFileDirectoryCollision } from '../installation/path-safety.js';
import { isPackId, portablePathSchema, type PackId } from '../packs/schema.js';

const semver =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const pack = z
  .string()
  .refine(isPackId, 'must be a canonical pack ID') as z.ZodType<PackId>;

const installedPackSchema = z
  .object({
    id: pack,
    version: z
      .string()
      .regex(semver, 'must be a Semantic Version 2.0.0 version'),
    explicit: z.boolean(),
    requiredBy: z.array(pack),
  })
  .strict();
const installedFileSchema = z
  .object({
    path: portablePathSchema,
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    ownership: z.enum(['managed', 'external']),
    packIds: z.array(pack),
  })
  .strict();

export const installationManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    packs: z.array(installedPackSchema),
    files: z.array(installedFileSchema),
  })
  .strict()
  .superRefine((manifest, context) => {
    const packIds = new Set<string>();
    for (const [index, item] of manifest.packs.entries()) {
      if (packIds.has(item.id))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['packs', index, 'id'],
          message: 'pack IDs must be unique',
        });
      packIds.add(item.id);
    }
    const filePaths = new Set<string>();
    for (const [index, file] of manifest.files.entries()) {
      if (filePaths.has(file.path))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['files', index, 'path'],
          message: 'file paths must be unique',
        });
      filePaths.add(file.path);
      if (file.path === '.ai-kit' || file.path.startsWith('.ai-kit/'))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['files', index, 'path'],
          message: 'path targets reserved metadata',
        });
      if (file.packIds.length === 0)
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['files', index, 'packIds'],
          message: 'file provenance is required',
        });
      if (new Set(file.packIds).size !== file.packIds.length)
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['files', index, 'packIds'],
          message: 'file provenance must be unique',
        });
      for (const id of file.packIds)
        if (!packIds.has(id))
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['files', index, 'packIds'],
            message: `unknown pack "${id}"`,
          });
    }
    const collision = findFileDirectoryCollision([...filePaths]);
    if (collision)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['files'],
        message: `file-versus-directory collision between "${collision[0]}" and "${collision[1]}"`,
      });
    for (const [index, item] of manifest.packs.entries()) {
      if (new Set(item.requiredBy).size !== item.requiredBy.length)
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['packs', index, 'requiredBy'],
          message: 'requiredBy must be unique',
        });
      if (item.requiredBy.includes(item.id))
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['packs', index, 'requiredBy'],
          message: 'requiredBy must not contain self',
        });
      for (const id of item.requiredBy)
        if (!packIds.has(id))
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['packs', index, 'requiredBy'],
            message: `unknown pack "${id}"`,
          });
    }
    const graph = new Map(
      manifest.packs.map((item) => [item.id, item.requiredBy]),
    );
    const visiting = new Set<string>();
    const visited = new Set<string>();
    const visit = (id: string): void => {
      if (visiting.has(id)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['packs'],
          message: 'requiredBy relationships must not contain cycles',
        });
        return;
      }
      if (visited.has(id)) return;
      visiting.add(id);
      for (const child of graph.get(id) ?? []) visit(child);
      visiting.delete(id);
      visited.add(id);
    };
    for (const id of graph.keys()) visit(id);
  });

export type InstalledPack = z.infer<typeof installedPackSchema>;
export type InstalledFile = z.infer<typeof installedFileSchema>;
export type InstallationManifest = z.infer<typeof installationManifestSchema>;

function freezeManifest(value: InstallationManifest): InstallationManifest {
  for (const pack of value.packs) {
    Object.freeze(pack.requiredBy);
    Object.freeze(pack);
  }
  for (const file of value.files) {
    Object.freeze(file.packIds);
    Object.freeze(file);
  }
  Object.freeze(value.packs);
  Object.freeze(value.files);
  return Object.freeze(value);
}

export function validateInstallationManifest(
  value: unknown,
): InstallationManifest {
  return freezeManifest(
    installationManifestSchema.parse(structuredClone(value)),
  );
}

export function serializeInstallationManifest(
  manifest: InstallationManifest,
): string {
  const valid = validateInstallationManifest(manifest);
  const packs = [...valid.packs]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((item) => ({
      id: item.id,
      version: item.version,
      explicit: item.explicit,
      requiredBy: [...item.requiredBy].sort(),
    }));
  const files = [...valid.files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((item) => ({
      path: item.path,
      sha256: item.sha256,
      ownership: item.ownership,
      packIds: [...item.packIds].sort(),
    }));
  return `${JSON.stringify({ schemaVersion: 1, packs, files }, null, 2)}\n`;
}
