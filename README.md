# AI Kit

AI Kit is a composable, local-first CLI for scaffolding AI-assisted software development environments.

AIK-000 establishes project foundation only. Functional CLI behavior, pack resolution, and installation remain planned work.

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
