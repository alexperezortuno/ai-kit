import type { ResolutionPlan } from '../packs/resolver.js';
import type { TemplateContext } from '../templates/renderer.js';
import type { InstallationPlan, InstallationResult } from './types.js';
import type { InstallationManifest } from '../manifest/schema.js';

export interface ManagedInstallationOptions {
  readonly packRoot?: string;
  readonly target: string;
  readonly context: TemplateContext;
}

export interface ManagedInstallationPlan {
  readonly targetRoot: string;
  readonly resolution: ResolutionPlan;
  readonly installation: InstallationPlan;
  readonly currentManifest: InstallationManifest | null;
  readonly candidateManifest: InstallationManifest | null;
  readonly noOp: boolean;
}

export interface ManagedInstallationResult {
  readonly status: 'INSTALLED' | 'NO_OP';
  readonly manifest: InstallationManifest | null;
  readonly created: readonly string[];
  readonly skipped: readonly string[];
  readonly manifestWritten: boolean;
  readonly diagnostics?: readonly string[];
}

export type ManagedExecutorResult = InstallationResult;
