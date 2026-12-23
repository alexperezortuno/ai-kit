import type {
  InstallationErrorCode,
  InstallationErrorDetails,
} from '../installation/types.js';
import { InstallationError } from '../installation/installation-errors.js';

type ManifestCode = Extract<
  InstallationErrorCode,
  | 'INVALID_MANIFEST'
  | 'UNSUPPORTED_MANIFEST_VERSION'
  | 'MANIFEST_READ_FAILED'
  | 'MANIFEST_CHANGED'
  | 'MANIFEST_WRITE_FAILED'
  | 'RESERVED_DESTINATION'
  | 'MANAGED_FILE_MODIFIED'
  | 'MANAGED_FILE_MISSING'
  | 'EXTERNAL_FILE_MODIFIED'
  | 'EXTERNAL_FILE_MISSING'
  | 'UPDATE_REQUIRED'
  | 'INVALID_MANAGED_INSTALLATION_PLAN'
>;
export class ManifestError extends InstallationError {
  constructor(
    code: ManifestCode,
    message: string,
    details: InstallationErrorDetails = {},
  ) {
    super(code, message, details);
  }
}
