export {
  categoryDirectories,
  bundledPackRoot,
  loadPackRegistry,
} from './packs/loader.js';
export { InMemoryPackRegistry, type PackRegistry } from './packs/registry.js';
export {
  canonicalSlug,
  isPackId,
  isPortablePath,
  packIdSchemaForType,
  packManifestSchema,
  packTypeSchema,
  packTypes,
  portablePathSchema,
  type FileMapping,
  type PackId,
  type PackManifest,
  type PackType,
} from './packs/schema.js';
export {
  resolvePacks,
  type ResolutionPlan,
  type ResolvedPack,
} from './packs/resolver.js';
export {
  PackResolutionError,
  resolutionErrorCodes,
  type ResolutionErrorCode,
  type ResolutionErrorDetails,
} from './packs/resolution-errors.js';

export {
  renderTemplate,
  TemplateError,
  templateErrorCodes,
  type TemplateContext,
  type TemplateContextValue,
  type TemplateErrorCode,
  type TemplateErrorDetails,
} from './templates/index.js';

export {
  planInstallation,
  applyKitTemplateSelection,
  executeInstallation,
  planManagedInstallation,
  executeManagedInstallation,
  type ManagedInstallationOptions,
  type ManagedInstallationPlan,
  type ManagedInstallationResult,
  type InstallationAction,
  type InstallationErrorDetails,
  type InstallationOperation,
  type InstallationOptions,
  type InstallationPlan,
  type InstallationResult,
  type RollbackFailure,
  type RollbackStatus,
  installationErrorCodes,
  InstallationError,
} from './installation/index.js';

export {
  installationManifestSchema,
  validateInstallationManifest,
  serializeInstallationManifest,
  loadInstallationManifest,
  manifestPath,
  inspectManifestFiles,
  sha256Bytes,
  sha256File,
  sha256Text,
  ManifestError,
  type InstallationManifest,
  type InstalledFile,
  type InstalledPack,
  type ManifestFileInspection,
  type ManifestFileState,
} from './manifest/index.js';
