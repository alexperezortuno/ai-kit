# MVP OpenCode Kit

The MVP resolves bundled packs through the existing CLI selector, pack registry,
dependency resolver, template renderer, and managed installer. The installer
renders files into an existing project without overwriting existing files and
records ownership in `.ai-kit/manifest.json`.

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

## Known limitations

Only the bundled language and framework packs are installable. Database,
provider, workflow, and skill selectors still parse without installing. No
application source code is generated, no framework is installed, and no
package update or removal functionality exists. Framework versions, database
engines, and model selection remain project-owned.
