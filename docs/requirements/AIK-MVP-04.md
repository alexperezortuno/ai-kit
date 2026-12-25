# AIK-MVP-04 — Distribution v0.1.0

## Objective

Prepare AI Kit v0.1.0 for distribution and global installation through pnpm from GitHub.

## Scope

- Package configuration reviewed; existing build system reused.
- Distributed package includes:
  - Compiled CLI (`dist/src/cli.js`).
  - Required runtime dependencies (`commander`, `zod`).
  - All bundled language packs (`go`, `typescript`, `java`, `python`).
  - All bundled framework packs (`angular`, `spring-boot`, `fastapi`).
  - Core agents, commands, and skills (`ponytail`, `testing`, `documentation`, convention skills).
  - OpenCode runtime pack.
  - Simple, audited, and multi-agent workflow packs.
  - LARM provider documentation.
  - Required package metadata (`package.json`, `README.md`, `LICENSE`).
- CLI resolves bundled resources independently of the current working directory.
- Package name `@alexperezortuno/ai-kit` and version `0.1.0` preserved.
- Package installation lifecycle supports installation directly from GitHub via pnpm:

```bash
pnpm add -g github:alexperezortuno/ai-kit
```

Compilation occurs on demand during pnpm installation when required.

## Supported installation

Global installation command:

```bash
pnpm add -g github:alexperezortuno/ai-kit
```

Prerequisites:

- Node.js `>=22.0.0`
- `pnpm` (configured in `packageManager` as `pnpm@10.6.5`)
- Python 3.11+ and `uv` (optional for local MkDocs documentation building)

## Documentation updates

README and MkDocs describe:

- Project purpose.
- Prerequisites.
- Global installation.
- Quick start.
- Supported languages and frameworks.
- Available workflows.
- Available agents, commands, and skills.
- LARM configuration instructions.
- Known limitations.

Stated requirements:

- OpenCode must be installed separately.
- AI Kit installs project-local configuration.
- AI Kit does not scaffold application source code.
- LARM provider configuration is owner-managed.
- Workflow coordination is instruction-based.
- Kit updates and removal are not implemented.

AIK-MVP-03 recorded as accepted by the owner.

Unperformed runtime validations explicitly marked as unverified or deferred.

## Acceptance criteria

- AC-01: Package contains all required runtime files and bundled packs.
- AC-02: Installed CLI runs outside the development repository.
- AC-03: Version and help commands work.
- AC-04: Representative language and framework installations succeed.
- AC-05: Workflow and provider packs resolve correctly.
- AC-06: GitHub installation prerequisites and lifecycle are documented.
- AC-07: README and MkDocs describe actual supported functionality.
- AC-08: Existing automated validation passes.

## Status

Implementation complete; automated validation passes.
