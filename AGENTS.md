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

## Version Control Ownership

All version control operations are exclusively managed by the project owner.

Agents must not:

- Execute Git commands.
- Create, switch, rename or delete branches.
- Stage or unstage files.
- Create or amend commits.
- Push, pull or fetch changes.
- Merge, rebase or resolve Git conflicts.
- Inspect Git history, working tree status or tracking status.
- Audit Git operations.
- Require a clean working tree or previous commits as implementation prerequisites.
- Include Git-related checks in acceptance criteria.

Agents must focus exclusively on:

- Requirements analysis.
- Software architecture.
- Implementation.
- Functional and technical validation.
- Unit and integration testing.
- Security and quality audits.
- Technical documentation.
- Local execution evidence.

Agents must preserve existing files and unrelated user changes.

Task acceptance must be based on technical requirements, functional behavior, test results and explicit owner approval.

Uncommitted changes, branch names and commit history must not block task execution or acceptance.

The project owner independently manages all version control activities.
