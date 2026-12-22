import { describe, expect, it } from 'vitest';
import {
  renderTemplate,
  type TemplateContext,
} from '../src/templates/renderer.js';
import { TemplateError } from '../src/templates/template-errors.js';

function captureTemplateError(action: () => unknown): TemplateError {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(TemplateError);
    return error as TemplateError;
  }
  throw new Error('Expected template rendering to fail.');
}

describe('Template renderer', () => {
  it('preserves plain text', () => {
    expect(renderTemplate('Hello world', {})).toBe('Hello world');
  });

  it('renders a single variable', () => {
    expect(renderTemplate('{{name}}', { name: 'Alice' })).toBe('Alice');
  });

  it('renders repeated variables consistently', () => {
    expect(renderTemplate('{{name}} and {{name}}', { name: 'Bob' })).toBe(
      'Bob and Bob',
    );
  });

  it('renders nested properties', () => {
    expect(renderTemplate('{{project.name}}', { project: { name: 'P' } })).toBe(
      'P',
    );
  });

  it('handles optional delimiter whitespace', () => {
    expect(renderTemplate('{{ name }}', { name: 'Eve' })).toBe('Eve');
    expect(
      renderTemplate('{{\tproject.name\t}}', { project: { name: 'T' } }),
    ).toBe('T');
  });

  it('renders empty string, zero, and false as valid values', () => {
    expect(renderTemplate('{{empty}}', { empty: '' })).toBe('');
    expect(renderTemplate('{{zero}}', { zero: 0 })).toBe('0');
    expect(renderTemplate('{{flag}}', { flag: false })).toBe('false');
  });

  it('renders Unicode content', () => {
    expect(renderTemplate('{{greeting}}', { greeting: 'Hello 世界' })).toBe(
      'Hello 世界',
    );
  });

  it('preserves line endings and does not append a newline', () => {
    expect(renderTemplate('line1\nline2\r\nline3', {})).toBe(
      'line1\nline2\r\nline3',
    );
    expect(renderTemplate('{{name}}', { name: 'X' })).toBe('X');
  });

  it('reports missing variables', () => {
    const error = captureTemplateError(() => renderTemplate('{{missing}}', {}));
    expect(error.code).toBe('MISSING_TEMPLATE_VARIABLE');
    expect(error.variable).toBe('missing');
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['array', [1, 2]],
    ['object', { nested: true }],
    ['function', () => undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('rejects %s substitution values', (_label, value) => {
    const error = captureTemplateError(() =>
      renderTemplate('{{value}}', {
        value,
      } as unknown as TemplateContext),
    );
    expect(error.code).toBe('INVALID_TEMPLATE_VALUE');
    expect(error.variable).toBe('value');
  });

  it('rejects invalid expressions with structured errors', () => {
    for (const template of [
      '{{a b}}',
      '{{1abc}}',
      '{{a..b}}',
      '{{}}',
      '{{a + b}}',
      '{{a()}}',
    ]) {
      const error = captureTemplateError(() => renderTemplate(template, {}));
      expect(error.code).toBe('INVALID_TEMPLATE');
    }
  });

  it('rejects unclosed delimiter', () => {
    const error = captureTemplateError(() => renderTemplate('{{unclosed', {}));
    expect(error.code).toBe('INVALID_TEMPLATE');
  });

  it.each(['__proto__', 'prototype', 'constructor'])(
    'rejects dangerous property segment %s',
    (segment) => {
      for (const template of [`{{${segment}}}`, `{{project.${segment}}}`]) {
        const error = captureTemplateError(() => renderTemplate(template, {}));
        expect(error.code).toBe('INVALID_TEMPLATE');
      }
    },
  );

  it('rejects inherited properties with own-property access only', () => {
    const context = Object.create({ hidden: 'value' }) as TemplateContext;
    const error = captureTemplateError(() =>
      renderTemplate('{{hidden}}', context),
    );
    expect(error.code).toBe('MISSING_TEMPLATE_VARIABLE');
  });

  it('keeps replacement values containing template syntax literal', () => {
    expect(
      renderTemplate('{{outer}}', { outer: '{{inner}}', inner: 'no' }),
    ).toBe('{{inner}}');
  });

  it('does not mutate supplied context objects', () => {
    const context = Object.freeze({
      name: 'Alice',
      project: Object.freeze({ name: 'Demo' }),
    });
    expect(renderTemplate('{{name}} {{project.name}}', context)).toBe(
      'Alice Demo',
    );
    expect(context).toEqual({ name: 'Alice', project: { name: 'Demo' } });
  });
});
