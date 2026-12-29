# AI Kit

AI Kit is a composable, local-first CLI for scaffolding AI-assisted software development environments.

AI Kit installs project-local OpenCode configuration for the selected language
or framework stack. OpenCode must be installed separately. Supported selectors
include Go, TypeScript, Angular, Java, Spring Boot, Python, and FastAPI, along
with workflows (`simple`, `audited`, `multi-agent`) and the optional `larm`
provider documentation pack.

## Prerequisites and Global Installation

Prerequisites:

- Node.js `>=22.0.0`
- `pnpm`

Install globally from GitHub:

```bash
pnpm add -g github:alexperezortuno/ai-kit
```

Remote GitHub installation relies on the package `prepare` lifecycle to compile
TypeScript and has not been verified against the remote repository in local
validation.

## Quick Start

```bash
mkdir my-go-project
cd my-go-project
ai-kit -l go
```

See [MVP OpenCode Kit](architecture/mvp-opencode-kit.md) for supported commands,
installation examples, available workflows, agents, skills, LARM configuration,
and known limitations.
