# AI Kit

AI Kit is a composable, local-first CLI for scaffolding AI-assisted software development environments.

AIK-001 provides an installable `ai-kit` CLI for syntactic argument parsing and
normalization. AIK-002 adds bundled pack metadata validation and discovery.
AIK-003 adds deterministic dependency resolution. AIK-004 adds template rendering
and safe installation planning and execution. AIK-005 adds manifest, ownership,
hashing, and idempotent managed-installation APIs through a side-effect-free ESM
package entry point. CLI installation remains disabled.

## Programmatic API

```typescript
import {
  InMemoryPackRegistry,
  executeManagedInstallation,
  planManagedInstallation,
  resolvePacks,
} from '@alexperezortuno/ai-kit';
```

The root package exports existing pack, resolver, renderer, installation, and
manifest contracts. It does not initialize the CLI or load the bundled
registry automatically. See [Public Package API](docs/architecture/public-package-api.md).

## CLI

```bash
pnpm build
node dist/src/cli.js --lang go --dry-run
node dist/src/cli.js --lang go,angular --json
```

Supported selectors are `--lang`, `--framework`, `--db`, `--runtime`,
`--provider`, `--workflow`, and `--skills`. Use `--target`, `--dry-run`,
`--json`, `--help`, and `--version` for execution and output controls.
Selectors accept repeated and comma-separated values. Technology identifiers
are trimmed, lowercased, validated, and deduplicated in first-occurrence
order. A language, framework, or database selector is required for normal
execution.

AIK-001 only parses arguments. It does not inspect or modify target projects,
resolve dependencies through CLI selectors, install files, invoke models, or
read global configuration. AIK-003 exposes resolver behavior through internal
TypeScript modules, and AIK-004 exposes the template renderer, installation
planner, and safe executor through internal TypeScript modules; the CLI response
remains unchanged (`installationImplemented: false`).
Exit codes are 0 for success, 1 for internal errors, and 2 for invalid
arguments.

## Development

Requirements: Node.js 22+, pnpm, Python 3.11+, and uv.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
uv sync --locked
uv run mkdocs build --strict
```

The provisional npm package name is `@alexperezortuno/ai-kit`. npm availability has not been verified.

See [project scope](docs/project/scope.md), [architecture](docs/architecture/overview.md), and [roadmap](docs/project/roadmap.md).
