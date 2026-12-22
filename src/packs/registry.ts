import type { PackId, PackManifest, PackType } from './schema.js';
import { canonicalSlug } from './schema.js';

export interface PackRegistry {
  get(id: PackId): PackManifest | undefined;
  has(id: PackId): boolean;
  list(type?: PackType): readonly PackManifest[];
  findByAlias(type: PackType, alias: string): PackManifest | undefined;
}

function freezeManifest(manifest: PackManifest): PackManifest {
  for (const file of manifest.files) Object.freeze(file);
  Object.freeze(manifest.aliases);
  Object.freeze(manifest.dependencies);
  Object.freeze(manifest.conflicts);
  Object.freeze(manifest.files);
  return Object.freeze(manifest);
}

export class InMemoryPackRegistry implements PackRegistry {
  private readonly byId = new Map<string, PackManifest>();
  private readonly byTypeAndName = new Map<string, PackManifest>();
  private readonly manifests: readonly PackManifest[];

  constructor(manifests: readonly PackManifest[]) {
    const sorted = [...manifests].sort((a, b) => a.id.localeCompare(b.id));
    for (const manifest of sorted) {
      if (this.byId.has(manifest.id))
        throw new Error(`Duplicate pack ID "${manifest.id}".`);
      const frozen = freezeManifest(structuredClone(manifest));
      const typeKey = `${frozen.type}/${canonicalSlug(frozen.id)}`;
      if (this.byTypeAndName.has(typeKey))
        throw new Error(`Duplicate pack slug "${typeKey}".`);
      this.byId.set(frozen.id, frozen);
      this.byTypeAndName.set(typeKey, frozen);
    }
    for (const manifest of this.byId.values()) {
      for (const alias of manifest.aliases) {
        const key = `${manifest.type}/${alias}`;
        const existing = this.byTypeAndName.get(key);
        if (existing && existing.id !== manifest.id) {
          throw new Error(
            `Alias "${alias}" collides with pack "${existing.id}".`,
          );
        }
        this.byTypeAndName.set(key, manifest);
      }
    }
    this.manifests = Object.freeze([...this.byId.values()]);
  }

  get(id: PackId): PackManifest | undefined {
    return this.byId.get(id);
  }

  has(id: PackId): boolean {
    return this.byId.has(id);
  }

  list(type?: PackType): readonly PackManifest[] {
    return type
      ? this.manifests.filter((manifest) => manifest.type === type)
      : this.manifests;
  }

  findByAlias(type: PackType, alias: string): PackManifest | undefined {
    return this.byTypeAndName.get(`${type}/${alias}`);
  }
}
