# MVP OpenCode Kit

`ai-kit -l go` resolves `core/base`, `runtime/opencode`, and `language/go`.
The managed installer renders their files into an existing project.

OpenCode discovers project-local agents from `.opencode/agents/`, skills from
`.opencode/skills/<name>/SKILL.md`, and commands from `.opencode/commands/`.
`opencode.json` loads `AGENTS.md` and leaves provider and model selection to
OpenCode defaults.
