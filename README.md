# AI Kit

AI Kit is a composable, local-first CLI for scaffolding AI-assisted software development environments.

AIK-MVP-01 connects the CLI to the existing resolver, template engine, safe
installer, and manifest. It installs a project-local OpenCode kit for Go.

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

Install from a packed CLI outside this repository:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm pack --pack-destination /tmp/opencode-kit-pack
mkdir my-go-project
cd my-go-project
pnpm init
pnpm add /tmp/opencode-kit-pack/alexperezortuno-ai-kit-0.1.0.tgz
pnpm exec ai-kit -l go
```

Or run the built CLI directly:

```bash
pnpm build
node dist/src/cli.js -l go --dry-run
node dist/src/cli.js -l go
```

Supported selectors are `--lang`, `--framework`, `--db`, `--runtime`,
`--provider`, `--workflow`, and `--skills`. Use `--target`, `--dry-run`,
`--json`, `--help`, and `--version` for execution and output controls.
`-l go` installs core agents, OpenCode configuration, Go conventions, skills,
commands, `AGENTS.md`, and a minimal MkDocs structure. Existing files are never
overwritten. Repeat installation is idempotent.

Use `--target path` to install into another existing project. Use `--dry-run` to
parse arguments without writing. Use `--json` for machine-readable output.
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

## Generated OpenCode kit

Agents: `architect`, `developer`, `reviewer`, `tester`, and `documenter`.
Skills: `ponytail`, `go-conventions`, `testing`, and `documentation`.
Commands: `/feature`, `/review`, and `/test`.

The local Ponytail asset was available under an MIT license and is redistributed
in concise OpenCode skill form. Provider and model remain OpenCode defaults.
