# LARM Provider Configuration

LARM (Local AI Runtime Manager) can provide an OpenAI-compatible endpoint for local model inference. OpenCode supports OpenAI-compatible providers through native `opencode.json` configuration.

## Prerequisites

- A LARM endpoint ending in `/v1`.
- OpenCode installed separately and available in the project directory.

## Configuration Example

Merge this example into the project's `opencode.json`. The endpoint and model identifiers are owner-configurable examples only; they may not exist in your LARM deployment.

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

Adjust `baseURL`, the `larm` provider key, and model identifiers to match your LARM deployment. If an existing LARM provider is already configured, reuse it and do not add a duplicate. Do not commit credentials or generate API keys.

## Optional Per-Agent Model Assignments

Agents inherit the configured OpenCode model when no model is supplied. To assign specific models, add `model` to agent front matter in `.opencode/agents/<name>.md`:

```markdown
---
description: Review changed files without redesign.
mode: subagent
model: larm/code-agent
---
```

Example mapping (adjust identifiers to match your deployment):

- Architecture, development, review: `larm/code-agent`
- Testing, documentation: `larm/code-fast`

## Notes

- This pack installs this documentation only. It does not modify `opencode.json`, generate provider definitions, or overwrite existing provider configuration.
- Endpoint, provider ID, and model identifiers remain owner-configurable.
- OpenCode `opencode.json` uses the native `provider` object. Agent front matter uses `model: <provider>/<model>`.
- Lease management, model discovery, and runtime orchestration are out of scope.

## Verification

1. Confirm the LARM endpoint responds at the configured `/v1` URL.
2. Run `opencode` in the project directory.
3. Use `/feature`, `/review`, or `/test` and confirm the selected model is used.
