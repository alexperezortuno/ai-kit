import type {
  InstallationErrorCode,
  InstallationErrorDetails,
  RollbackStatus,
  RollbackFailure,
} from './types.js';
import type { PackId } from '../packs/schema.js';

export class InstallationError
  extends Error
  implements InstallationErrorDetails
{
  readonly name = 'InstallationError';
  readonly code: InstallationErrorCode;
  readonly destination?: string;
  readonly packId?: PackId;
  readonly packIds?: readonly PackId[];
  readonly source?: string;
  readonly variable?: string;
  readonly rollbackStatus?: RollbackStatus;
  readonly remainingResources?: readonly string[];
  readonly rollbackErrors?: readonly RollbackFailure[];
  readonly cause?: unknown;

  constructor(
    code: InstallationErrorCode,
    message: string,
    details: InstallationErrorDetails = {},
  ) {
    super(message);
    this.code = code;
    this.destination = details.destination;
    this.packId = details.packId;
    this.packIds = details.packIds
      ? Object.freeze([...details.packIds])
      : undefined;
    this.source = details.source;
    this.variable = details.variable;
    this.rollbackStatus = details.rollbackStatus;
    this.remainingResources = details.remainingResources
      ? Object.freeze([...details.remainingResources])
      : undefined;
    this.rollbackErrors = details.rollbackErrors
      ? Object.freeze([...details.rollbackErrors])
      : undefined;
    this.cause = details.cause;
  }
}
