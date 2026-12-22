# AI Kit Agent Rules

## Mandatory rules

- Work only within explicitly approved requirement scope.
- Do not implement speculative or future functionality.
- Make minimal, local changes.
- Use project-local skills when available. If Ponytail is already available locally, use it; never install skills globally.
- Validate with actual commands and preserve command output as evidence.
- Add regression tests for changed behavior.
- Update relevant documentation.
- State uncertainty explicitly. Do not infer missing requirements.
- Stop at human approval gates. Automated validation is not human acceptance.
- Do not commit or push without explicit human approval.
- Do not run destructive operations.
- Do not modify global OpenCode configuration.
- Never disclose secrets or commit machine-specific paths.
- Follow [docs/project/evidence-policy.md](docs/project/evidence-policy.md) for evidence persistence and sanitization.

## Project guidance

Read [project scope](docs/project/scope.md), [architecture](docs/architecture/overview.md), and the applicable [requirement](docs/requirements/AIK-000.md) before work.

Use the requirement workflow: definition, scope review, human approval, implementation, automated validation, independent audit, documentation, and human acceptance. Never change approved acceptance criteria to make work pass.
