# AI Kit

AI Kit is a composable, local-first CLI for scaffolding AI-assisted software development environments.

AIK-MVP-01 connects the CLI to the existing resolver, template engine, safe
installer, and manifest. It installs a project-local OpenCode kit for Go.

AIK-MVP-02 extends MVP-01 with TypeScript, Angular, Java, Spring Boot, Python,
and FastAPI packs using the existing installation pipeline.

AIK-MVP-03 adds selectable development workflows, an optional LARM provider
documentation pack, and minimal project knowledge sections. AIK-MVP-03 is
accepted by the owner.

AI Kit installs project-local OpenCode configuration only. OpenCode must be
installed separately.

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

Prerequisites:

- Node.js `>=22.0.0`
- `pnpm`

Install from GitHub:

```bash
pnpm add -g github:alexperezortuno/ai-kit
```

Remote installation from the GitHub repository is the intended installation
path and uses the package `prepare` lifecycle to compile TypeScript. It has not
been verified against the remote repository in local validation; local
validation used an isolated `pnpm pack` archive. OpenCode must be installed
separately.

Quick start:

```bash
mkdir my-go-project
cd my-go-project
ai-kit -l go
```

Supported technology selectors include `--lang`, `--framework`, `--db`,
`--runtime`, `--provider`, `--workflow`, and `--skills`. Use `--target`,
`--dry-run`, `--json`, `--help`, and `--version` for execution and output
controls. For `--target`, the target project directory must already exist.

Supported language, framework, workflow, and provider installations:

```bash
ai-kit -l go --workflow simple
ai-kit -l angular --workflow audited
ai-kit -l java -f spring-boot --workflow multi-agent
ai-kit -l python -f fastapi --workflow audited --provider larm
```

`simple` is the default workflow. Workflows install instructions in
`.opencode/workflows/<workflow>.md`. The shared `/feature`, `/review`, and
`/test` commands reference the active workflow instructions. Workflow
coordination is instruction-based.

Available workflows:

- `simple` — load relevant skills including Ponytail, implement directly, run tests, document meaningful changes, delegate only when useful.
- `audited` — keep a concise plan, delegate to developer, independent reviewer, and tester, correct confirmed defects, avoid repeated review cycles.
- `multi-agent` — use native OpenCode delegation sequentially: architect, developer, reviewer, developer corrections, tester, documenter. Do not delegate recursively.

`-l angular` is shorthand for `-l typescript -f angular`. Framework packs resolve
their language dependency automatically: Angular requires TypeScript, Spring
Boot requires Java, and FastAPI requires Python.

`-l go` installs core agents, OpenCode configuration, Go conventions, skills,
commands, `AGENTS.md`, and a minimal MkDocs structure. The other languages and
frameworks install the same shared core plus only the relevant
technology-specific skill. Each pack provides one convention skill.

Shared core agents, commands, and skills are installed once and are not
duplicated per language or framework. Existing files are never overwritten.
Repeat installation is idempotent.

Use `--target path` to install into another existing project. Use `--dry-run` to
parse arguments without writing. Use `--json` for machine-readable output.
Exit codes are 0 for success, 1 for internal errors, and 2 for invalid
arguments.

## Optional LARM Provider

`--provider larm` installs `docs/providers/larm.md` with a native OpenCode
OpenAI-compatible configuration example. It does not modify `opencode.json`,
generate provider definitions, or manage credentials. LARM endpoint, provider
ID, and model identifiers remain owner-configurable:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "instructions": ["AGENTS.md"],
  "provider": {
    "larm": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "LARM",
      "options": {
        "baseURL": "http://localhost:8080/v1"
      },
      "models": {
        "code-agent": {},
        "code-fast": {}
      }
    }
  },
  "model": "larm/code-agent"
}
```

`code-agent` and `code-fast` are examples only. If an existing LARM provider is
configured, reuse it. Optional per-agent model assignments use agent front
matter `model: <provider>/<model>`, for example `model: larm/code-agent` for
architecture, development, and review, and `model: larm/code-fast` for testing
and documentation. Without model assignments, agents inherit the configured
OpenCode model.

## Project Knowledge

Installed MkDocs sections under `docs/` hold concise reusable knowledge:

- `docs/architecture/` — system design and component boundaries.
- `docs/features/` — user-facing behavior and usage examples.
- `docs/decisions/` — significant decisions with context and consequences.
- `docs/troubleshooting/` — verified solutions for known issues.

Agents consult relevant project documentation before changing behavior and do
not read all documentation automatically. Document only meaningful changes,
decisions, usage examples, and verified fixes.

## Known Limitations

- AI Kit installs project-local configuration only; it does not scaffold application source code.
- Database and skill selectors still parse without installing. Bundled providers and workflows include `larm`, `simple`, `audited`, and `multi-agent`.
- LARM integration installs documentation only; lease management, model discovery clients, and runtime orchestration are not implemented. Provider configuration remains owner-managed.
- Interactive delegation behavior, live LARM inference, and global installation from GitHub require owner validation.
- Framework version, database engine, and model selection remain project-owned.
- Kit updates and removal are not implemented.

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
All agents discover and load installed skills from `.opencode/skills/` before
technology-specific work.

Skills (shared core): `ponytail`, `testing`, and `documentation`.
Language/framework specific skills installed per selector:

- Go: `go-conventions`
- TypeScript: `typescript-conventions`
- Angular: `angular-conventions` (requires `typescript-conventions`)
- Java: `java-conventions`
- Spring Boot: `spring-boot-conventions` (requires `java-conventions`)
- Python: `python-conventions`
- FastAPI: `fastapi-conventions` (requires `python-conventions`)

Workflows: `simple` (default), `audited`, and `multi-agent`, installed under
`.opencode/workflows/`.

Commands: `/feature`, `/review`, and `/test`.

The local Ponytail asset was available under an MIT license and is redistributed
in concise OpenCode skill form. Provider and model remain OpenCode defaults.
