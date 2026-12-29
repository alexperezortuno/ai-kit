# MVP OpenCode Kit

The MVP resolves bundled packs through the existing CLI selector, pack registry,
dependency resolver, template renderer, and managed installer. The installer
renders files into an existing project without overwriting existing files and
records ownership in `.ai-kit/manifest.json`.

AI Kit installs project-local OpenCode configuration only. OpenCode must be
installed separately. AI Kit does not scaffold application source code.

## Prerequisites and installation

Prerequisites:

- Node.js `>=22.0.0`
- `pnpm`

Global installation from GitHub:

```bash
pnpm add -g github:alexperezortuno/ai-kit
```

Remote GitHub installation uses the package `prepare` lifecycle to compile
TypeScript and has not been verified against the remote repository in local
validation. Local validation used an isolated `pnpm pack` archive.

## Supported languages and frameworks

Supported bundled packs:

- Languages: `go`, `typescript`, `java`, `python`
- Frameworks: `angular`, `spring-boot`, `fastapi`

Angular remains classified as a framework in the pack registry. `-l angular` is
a convenience selector equivalent to `-l typescript -f angular`.

## Installation examples

```bash
ai-kit -l go
ai-kit -l typescript
ai-kit -l angular
ai-kit -l typescript -f angular
ai-kit -l java
ai-kit -l java -f spring-boot
ai-kit -l python
ai-kit -l python -f fastapi
```

Each command installs the shared `core/base` and `runtime/opencode` components
plus the selected language and framework packs. Shared agents, commands, and
skills are installed once and are not duplicated per stack.

## Available skills

Shared core skills: `ponytail`, `testing`, `documentation`.

Technology-specific skills, installed only for the selected stack:

- `go-conventions` for `-l go`
- `typescript-conventions` for `-l typescript`
- `angular-conventions` for Angular (also installs `typescript-conventions`)
- `java-conventions` for `-l java`
- `spring-boot-conventions` for Spring Boot (also installs `java-conventions`)
- `python-conventions` for `-l python`
- `fastapi-conventions` for FastAPI (also installs `python-conventions`)

## Agent integration

The five shared agents (`architect`, `developer`, `reviewer`, `tester`,
`documenter`) are defined once in `core/base`. Each agent is instructed to
discover and load relevant installed skills in `.opencode/skills/` before
technology-specific work. Generic agent instructions are not duplicated across
language or framework packs.

## Framework dependency behavior

Framework packs declare their language dependency:

- Angular requires TypeScript.
- Spring Boot requires Java.
- FastAPI requires Python.

The existing dependency resolver includes those language packs automatically.
Selecting `-l angular` resolves the same pack set as `-l typescript -f angular`.

## OpenCode discovery

OpenCode discovers project-local agents from `.opencode/agents/`, skills from
`.opencode/skills/<name>/SKILL.md`, and commands from `.opencode/commands/`.
`opencode.json` loads `AGENTS.md` and leaves provider and model selection to
OpenCode defaults.

## Available workflows

- `simple` (default) — load relevant skills including Ponytail, implement directly, run tests, document meaningful changes, delegate only when useful. Instructions installed at `.opencode/workflows/simple.md`.
- `audited` — keep a concise plan, delegate to developer, independent reviewer, and tester, correct confirmed defects, avoid repeated review cycles. Instructions installed at `.opencode/workflows/audited.md`.
- `multi-agent` — use native OpenCode delegation sequentially: architect, developer, reviewer, developer corrections, tester, documenter. Do not delegate recursively. Instructions installed at `.opencode/workflows/multi-agent.md`.

Workflow coordination is instruction-based. The shared `/feature`, `/review`, and `/test` commands reference the active workflow instructions.

## Available commands

- `/feature` — workflow-coordinated feature implementation.
- `/review` — delegates to reviewer agent.
- `/test` — delegates to tester agent.

## Optional LARM Provider

`--provider larm` installs `docs/providers/larm.md` with a native OpenCode
OpenAI-compatible configuration example. It does not modify `opencode.json`,
generate provider definitions, or manage credentials. LARM endpoint, provider
ID, and model identifiers remain owner-configurable.

Example configuration:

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

## Known limitations

- AI Kit installs project-local configuration only; it does not scaffold application source code.
- OpenCode must be installed separately.
- Only the bundled language and framework packs are installable. Database, provider, workflow, and skill selectors still parse without installing.
- LARM provider configuration is owner-managed. Workflow coordination is instruction-based.
- Kit updates and removal are not implemented.
- No package update or removal functionality exists. Framework versions, database engines, and model selection remain project-owned.
