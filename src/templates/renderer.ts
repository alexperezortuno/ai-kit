import { TemplateError } from './template-errors.js';
import type { TemplateErrorCode } from './template-errors.js';

export type TemplateContextValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly TemplateContextValue[]
  | { readonly [key: string]: TemplateContextValue };

export type TemplateContext = Readonly<Record<string, TemplateContextValue>>;

const variablePattern =
  /^[ \t]*([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)[ \t]*$/;
const dangerousSegments = new Set(['__proto__', 'prototype', 'constructor']);

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function renderTemplate(
  source: string,
  context: TemplateContext,
): string {
  if (typeof source !== 'string') {
    throw new TemplateError(
      'INVALID_TEMPLATE',
      'Template source must be a string.',
    );
  }
  if (!isObjectRecord(context)) {
    throw new TemplateError(
      'INVALID_TEMPLATE',
      'Template context must be a record object.',
    );
  }

  const output: string[] = [];
  let cursor = 0;

  while (cursor < source.length) {
    const openIndex = source.indexOf('{{', cursor);
    if (openIndex === -1) {
      output.push(source.slice(cursor));
      break;
    }

    output.push(source.slice(cursor, openIndex));
    const closeIndex = source.indexOf('}}', openIndex + 2);
    if (closeIndex === -1) {
      throw new TemplateError(
        'INVALID_TEMPLATE',
        'Unclosed template expression.',
      );
    }

    const expression = source.slice(openIndex + 2, closeIndex);
    const match = variablePattern.exec(expression);
    if (!match) {
      throw new TemplateError(
        'INVALID_TEMPLATE',
        `Invalid template expression "{{${expression}}}".`,
      );
    }

    const variable = match[1]!;
    const segments = variable.split('.');
    for (const segment of segments) {
      if (dangerousSegments.has(segment)) {
        throw new TemplateError(
          'INVALID_TEMPLATE',
          `Dangerous template property segment "${segment}" is not allowed.`,
          { variable },
        );
      }
    }

    let current: unknown = context;
    for (const segment of segments) {
      if (Array.isArray(current)) {
        throw new TemplateError(
          'INVALID_TEMPLATE_VALUE',
          `Template path "${variable}" traverses an array.`,
          { variable },
        );
      }
      if (!isObjectRecord(current)) {
        throw new TemplateError(
          'MISSING_TEMPLATE_VARIABLE',
          `Template variable "${variable}" is missing.`,
          { variable },
        );
      }
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        throw new TemplateError(
          'MISSING_TEMPLATE_VARIABLE',
          `Template variable "${variable}" is missing.`,
          { variable },
        );
      }
      current = current[segment];
    }

    const value = current;
    if (typeof value === 'string') {
      output.push(value);
    } else if (typeof value === 'boolean') {
      output.push(String(value));
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value)) {
        throw new TemplateError(
          'INVALID_TEMPLATE_VALUE',
          `Template variable "${variable}" has a non-finite number value.`,
          { variable },
        );
      }
      output.push(String(value));
    } else {
      const kind =
        value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
      throw new TemplateError(
        'INVALID_TEMPLATE_VALUE',
        `Template variable "${variable}" has unsupported ${kind} value.`,
        { variable },
      );
    }

    cursor = closeIndex + 2;
  }

  return output.join('');
}

export type { TemplateErrorCode };
