# AIK-MVP-03 — Local AI Workflows and LARM Integration

## Scope

Adds selectable development workflows and an optional LARM provider documentation pack.

## Delivered functionality

- Workflow packs:
  - `workflow/simple` (default) — single-agent implementation with direct testing.
  - `workflow/audited` — separate implementation, independent review, and validation phases.
  - `workflow/multi-agent` — sequential delegation through architect, developer, reviewer, tester, and documenter agents.
- Provider pack:
  - `provider/larm` — installs `docs/providers/larm.md` with a native OpenCode OpenAI-compatible configuration example. Does not modify `opencode.json`, generate provider definitions, or manage credentials.
- CLI options:
  - `--workflow <workflow>` selector (`simple`, `audited`, `multi-agent`).
  - `--provider larm` selector.
- Project knowledge sections under `docs/` for architecture, features, decisions, and troubleshooting.

## Status

Accepted by the owner.
