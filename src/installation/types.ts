import type { PackId } from '../packs/schema.js';
import type { TemplateContext } from '../templates/renderer.js';

export type InstallationAction = 'CREATE' | 'SKIP_IDENTICAL';

export interface InstallationOperation {
  readonly destination: string;
  readonly content: string;
  readonly packIds: readonly PackId[];
  readonly action: InstallationAction;
}

export interface InstallationPlan {
  readonly targetRoot: string;
  readonly operations: readonly InstallationOperation[];
}

export interface InstallationOptions {
  readonly packRoot?: string;
  readonly target: string;
  readonly context: TemplateContext;
}

export interface InstallationResult {
  readonly created: readonly string[];
  readonly skipped: readonly string[];
  readonly createdDirectories: readonly string[];
}

export type RollbackStatus = 'NOT_NEEDED' | 'COMPLETE' | 'INCOMPLETE';

export interface RollbackFailure {
  readonly resource: string;
  readonly error: string;
}

export interface InstallationErrorDetails {
  readonly destination?: string;
  readonly packId?: PackId;
  readonly packIds?: readonly PackId[];
  readonly source?: string;
  readonly variable?: string;
  readonly rollbackStatus?: RollbackStatus;
  readonly remainingResources?: readonly string[];
  readonly rollbackErrors?: readonly RollbackFailure[];
  readonly cause?: unknown;
}

export const installationErrorCodes = [
  'INVALID_TEMPLATE',
  'MISSING_TEMPLATE_VARIABLE',
  'INVALID_TEMPLATE_VALUE',
  'INVALID_SOURCE',
  'SOURCE_NOT_FOUND',
  'INVALID_TARGET',
  'UNSAFE_PATH',
  'DESTINATION_COLLISION',
  'DESTINATION_EXISTS',
  'INVALID_INSTALLATION_PLAN',
  'DESTINATION_CHANGED',
  'INSTALLATION_FAILED',
] as const;

export type InstallationErrorCode = (typeof installationErrorCodes)[number];
