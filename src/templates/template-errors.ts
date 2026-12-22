export const templateErrorCodes = [
  'INVALID_TEMPLATE',
  'MISSING_TEMPLATE_VARIABLE',
  'INVALID_TEMPLATE_VALUE',
] as const;

export type TemplateErrorCode = (typeof templateErrorCodes)[number];

export interface TemplateErrorDetails {
  readonly variable?: string;
  readonly packId?: string;
  readonly source?: string;
  readonly cause?: unknown;
}

export class TemplateError extends Error implements TemplateErrorDetails {
  readonly name = 'TemplateError';
  readonly code: TemplateErrorCode;
  readonly variable?: string;
  readonly packId?: string;
  readonly source?: string;
  readonly cause?: unknown;

  constructor(
    code: TemplateErrorCode,
    message: string,
    details: TemplateErrorDetails = {},
  ) {
    super(message);
    this.code = code;
    this.variable = details.variable;
    this.packId = details.packId;
    this.source = details.source;
    this.cause = details.cause;
  }
}
