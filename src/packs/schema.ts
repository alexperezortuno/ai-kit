import { z } from 'zod';

export const packTypes = [
  'core',
  'language',
  'framework',
  'database',
  'runtime',
  'provider',
  'workflow',
  'skill',
  'kit',
] as const;

export const packTypeSchema = z.enum(packTypes);
export type PackType = z.infer<typeof packTypeSchema>;

const slugPattern = /^[a-z0-9][a-z0-9-]*$/;
const semverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|[0-9A-Za-z-]*[A-Za-z-][0-9A-Za-z]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const identifierPattern = new RegExp(
  `^(${packTypes.join('|')})/([a-z0-9][a-z0-9-]*)$`,
);
const pathPattern = /^(?!\/)(?![A-Za-z]:)(?!\/\/)(?!.*\\).+$/;

export function isPackId(value: string): boolean {
  const match = identifierPattern.exec(value);
  return match !== null && slugPattern.test(match[2]);
}

export function packIdSchemaForType(type: PackType) {
  return z
    .string()
    .refine((value) => isPackId(value), 'must be a canonical pack ID')
    .refine(
      (value) => value.startsWith(`${type}/`),
      `must use namespace "${type}"`,
    );
}

const packIdSchema = z
  .string()
  .refine((value) => isPackId(value), 'must be a canonical pack ID');

export const portablePathSchema = z
  .string()
  .regex(pathPattern, 'must be a portable relative path')
  .refine(
    (value) =>
      [...value].every(
        (character) =>
          character.charCodeAt(0) >= 0x20 && character.charCodeAt(0) !== 0x7f,
      ),
    'must not contain NUL or control characters',
  )
  .refine(
    (value) =>
      value
        .split('/')
        .every(
          (segment) => segment !== '' && segment !== '.' && segment !== '..',
        ),
    'must not contain empty, dot, or parent path segments',
  )
  .refine(
    (value) => !value.split('/').some((segment) => segment.includes(':')),
    'must not contain a colon',
  );

const fileMappingSchema = z
  .object({
    source: portablePathSchema,
    destination: portablePathSchema,
  })
  .strict();

export const packManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: packIdSchema,
    type: packTypeSchema,
    name: z.string().min(1),
    version: z
      .string()
      .regex(semverPattern, 'must be a Semantic Version 2.0.0 version'),
    description: z.string().min(1),
    aliases: z
      .array(z.string().regex(slugPattern, 'must be a valid alias'))
      .superRefine((aliases, context) => {
        if (new Set(aliases).size !== aliases.length) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'aliases must be unique',
          });
        }
      }),
    dependencies: z.array(packIdSchema).superRefine((ids, context) => {
      if (new Set(ids).size !== ids.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'dependencies must be unique',
        });
      }
    }),
    conflicts: z.array(packIdSchema).superRefine((ids, context) => {
      if (new Set(ids).size !== ids.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'conflicts must be unique',
        });
      }
    }),
    files: z.array(fileMappingSchema).superRefine((files, context) => {
      const destinations = files.map((file) => file.destination);
      if (new Set(destinations).size !== destinations.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'file destinations must be unique',
        });
      }
    }),
  })
  .strict()
  .superRefine((manifest, context) => {
    if (!manifest.id.startsWith(`${manifest.type}/`)) {
      context.addIssue({
        path: ['id'],
        code: z.ZodIssueCode.custom,
        message: `namespace must match type "${manifest.type}"`,
      });
    }
    if (manifest.dependencies.includes(manifest.id)) {
      context.addIssue({
        path: ['dependencies'],
        code: z.ZodIssueCode.custom,
        message: 'must not contain self-dependency',
      });
    }
    if (manifest.conflicts.includes(manifest.id)) {
      context.addIssue({
        path: ['conflicts'],
        code: z.ZodIssueCode.custom,
        message: 'must not contain self-conflict',
      });
    }
    const overlap = manifest.dependencies.filter((id) =>
      manifest.conflicts.includes(id),
    );
    if (overlap.length > 0) {
      context.addIssue({
        path: ['conflicts'],
        code: z.ZodIssueCode.custom,
        message: `overlaps dependencies: ${overlap.join(', ')}`,
      });
    }
  });

export type PackManifest = z.infer<typeof packManifestSchema>;
export type PackId = PackManifest['id'];
export type FileMapping = PackManifest['files'][number];

export function canonicalSlug(id: PackId): string {
  return id.slice(id.indexOf('/') + 1);
}

export function isPortablePath(value: string): boolean {
  return portablePathSchema.safeParse(value).success;
}
