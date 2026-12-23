import { describe, expect, it } from 'vitest';
import * as publicApi from '../src/index.js';
import { InstallationError as directInstallationError } from '../src/installation/installation-errors.js';
import { ManifestError as directManifestError } from '../src/manifest/manifest-errors.js';
import { PackResolutionError as directPackResolutionError } from '../src/packs/resolution-errors.js';
import { TemplateError as directTemplateError } from '../src/templates/template-errors.js';

describe('public package entry point', () => {
  it('exports supported programmatic APIs and preserves error identity', () => {
    expect(publicApi.resolvePacks).toBeTypeOf('function');
    expect(publicApi.renderTemplate).toBeTypeOf('function');
    expect(publicApi.planInstallation).toBeTypeOf('function');
    expect(publicApi.executeInstallation).toBeTypeOf('function');
    expect(publicApi.loadInstallationManifest).toBeTypeOf('function');
    expect(publicApi.inspectManifestFiles).toBeTypeOf('function');
    expect(publicApi.planManagedInstallation).toBeTypeOf('function');
    expect(publicApi.executeManagedInstallation).toBeTypeOf('function');
    expect(publicApi.PackResolutionError).toBe(directPackResolutionError);
    expect(publicApi.TemplateError).toBe(directTemplateError);
    expect(publicApi.InstallationError).toBe(directInstallationError);
    expect(publicApi.ManifestError).toBe(directManifestError);
  });
});
