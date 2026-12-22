# Template Engine

AIK-004 adds a deterministic, side-effect-free template renderer for transforming pack source files during installation.

## Component responsibilities

- `src/templates/renderer.ts` — Core rendering logic.
- `src/templates/template-errors.ts` — Structured error hierarchy.
- `src/templates/index.ts` — Public exports.

## Template syntax

The renderer supports a minimal variable substitution syntax:

```text
{{variable}}
{{variable.subproperty}}
{{ nested.property }}
```

### Supported identifiers

- ASCII letters, digits, underscores.
- Dot-separated property paths.
- Each segment must start with an ASCII letter or underscore.
- Optional spaces or tabs surrounding the identifier inside delimiters.

Both `{{project.name}}` and `{{ project.name }}` resolve the same value.

### Unsupported features

- JavaScript expressions, function calls.
- Conditionals, loops, filters, includes.
- Recursive template evaluation.
- Shell command execution, environment variable expansion.
- No `eval` or `Function` constructor usage.

Substitution is a single pass. Replacement values containing template syntax remain literal text.

## Template context

The renderer accepts a readonly context:

```typescript
type TemplateContext = Readonly<Record<string, TemplateContextValue>>;

type TemplateContextValue =
  | string
  | number
  | boolean
  | Readonly<Record<string, TemplateContextValue>>;
```

### Supported substitution values

- String.
- Finite number (converted via `String()`).
- Boolean (converted via `String()`).
- Nested records with supported scalar leaf values.

### Rejected values

- Missing variables (own-property access only; inherited properties are not traversed).
- `null`, `undefined`.
- Arrays, objects as leaf substitution values.
- Functions.
- Non-finite numbers (`NaN`, `Infinity`, `-Infinity`).

### Dangerous property segments

The following segments are rejected at any depth:

```
__proto__
prototype
constructor
```

Context is never mutated. No automatic escaping is performed; template authors are responsible for context-appropriate escaping.

## Rendering behavior

```typescript
renderTemplate(source: string, context: TemplateContext): string
```

- Plain text without expressions is preserved.
- Repeated variables resolve consistently.
- Nested variables resolve correctly.
- Unknown variables produce `MISSING_TEMPLATE_VARIABLE`.
- Invalid expressions produce `INVALID_TEMPLATE`.
- Unclosed delimiters produce `INVALID_TEMPLATE`.
- Line endings and whitespace are preserved exactly.
- Unicode content is preserved.
- No automatic newline is appended.
- Input is treated as UTF-8; invalid UTF-8 is rejected.
- Binary assets and delimiter escaping are deferred.

## Error hierarchy

All errors derive from `TemplateError`:

```typescript
abstract class TemplateError extends Error {
  readonly code: string;
  readonly variable?: string;
  readonly packId?: string;
  readonly source?: string;
  readonly destination?: string;
  readonly cause?: unknown;
}
```

Error codes:

- `INVALID_TEMPLATE` — Malformed expression, unclosed delimiter, dangerous segment.
- `MISSING_TEMPLATE_VARIABLE` — Variable not found via own-property access.
- `INVALID_TEMPLATE_VALUE` — Unsupported substitution value (null, array, object, non-finite number, function).

Errors include relevant pack ID, source path, destination path and variable name where applicable.

## Source location

Source files are resolved relative to the owning pack directory using `locatePackSource` and `readSourceText` from `src/installation/source-locator.ts`. The renderer itself performs no filesystem access.

## Testing

Renderer tests cover all acceptance criteria AC-04 through AC-14:

- Plain text preservation.
- Simple and nested variables.
- Repeated variables.
- Empty string, zero, false.
- Unicode and line-ending preservation.
- Missing variable rejection.
- Unsupported value rejection.
- Invalid expression rejection.
- Dangerous and inherited property rejection.
- Literal template syntax in replacement values.
- Context immutability.

## Deferred functionality

- Binary assets.
- Delimiter escaping.
- Conditional expressions, loops.
- Template includes and composition.
- Custom filters and functions.
- Recursive evaluation.
