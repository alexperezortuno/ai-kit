import { CliArgumentError } from './options.js';

const identifierPattern = /^[a-z0-9][a-z0-9-]*$/;

export function normalizeIdentifier(value: string, option: string): string {
  const identifier = value.trim().toLowerCase();
  if (!identifier || !identifierPattern.test(identifier)) {
    throw new CliArgumentError(
      `Invalid ${option} value "${value}". Use lowercase letters, numbers, and hyphens.`,
    );
  }
  return identifier;
}

export function normalizeList(
  values: string[] | undefined,
  option: string,
): string[] {
  if (!values) return [];

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    for (const element of value.split(',')) {
      const identifier = normalizeIdentifier(element, option);
      if (!seen.has(identifier)) {
        seen.add(identifier);
        normalized.push(identifier);
      }
    }
  }
  return normalized;
}

export function normalizeScalar(
  value: string | undefined,
  option: string,
  fallback: string,
): string {
  return value === undefined ? fallback : normalizeIdentifier(value, option);
}

export function normalizeTarget(value: string | undefined): string {
  const target = value ?? '.';
  if (!target.trim()) {
    throw new CliArgumentError('Target must not be empty.');
  }
  return target;
}
