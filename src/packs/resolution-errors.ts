import type { PackId } from './schema.js';

export const resolutionErrorCodes = [
  'INVALID_PACK_ID',
  'PACK_NOT_FOUND',
  'DEPENDENCY_NOT_FOUND',
  'DEPENDENCY_CYCLE',
  'PACK_CONFLICT',
] as const;

export type ResolutionErrorCode = (typeof resolutionErrorCodes)[number];

export interface ResolutionErrorDetails {
  readonly packId?: string;
  readonly dependencyChain?: readonly string[];
  readonly cycle?: readonly string[];
  readonly conflictingIds?: readonly [PackId, PackId];
}

export class PackResolutionError
  extends Error
  implements ResolutionErrorDetails
{
  readonly name = 'PackResolutionError';
  readonly code: ResolutionErrorCode;
  readonly packId?: string;
  readonly dependencyChain?: readonly string[];
  readonly cycle?: readonly string[];
  readonly conflictingIds?: readonly [PackId, PackId];

  constructor(
    code: ResolutionErrorCode,
    message: string,
    details: ResolutionErrorDetails = {},
  ) {
    super(message);
    this.code = code;
    this.packId = details.packId;
    this.dependencyChain = details.dependencyChain
      ? Object.freeze([...details.dependencyChain])
      : undefined;
    this.cycle = details.cycle ? Object.freeze([...details.cycle]) : undefined;
    this.conflictingIds = details.conflictingIds
      ? (Object.freeze([...details.conflictingIds]) as unknown as readonly [
          PackId,
          PackId,
        ])
      : undefined;
    Object.freeze(this);
  }
}
