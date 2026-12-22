# Architecture Overview

Future AI Kit architecture has these boundaries:

- **CLI command layer:** validates user intent and coordinates a run.
- **Pack registry:** discovers versioned packs and metadata.
- **Pack dependency resolver:** produces deterministic, cycle-checked composition order.
- **Template composition:** combines pack resources without requiring an AI model.
- **Installation planning:** computes intended changes before writing files.
- **Conflict detection:** identifies incompatible ownership, paths, and content.
- **File management:** applies approved non-destructive writes and preserves user files.
- **Installation manifest:** records installed packs, versions, ownership, and content hashes.
- **Runtime-specific rendering:** renders resources for OpenCode first, with future runtime boundaries.
- **Validation and diagnostics:** reports plan, conflicts, skipped actions, and verification results.

## Pack categories

Packs will be categorized as Core, Languages, Frameworks, Databases, Runtimes, Providers, and Workflows. Initial technology packs are Go, TypeScript, and Angular. Angular is a framework pack depending on TypeScript; the CLI may later expose Angular through a `--lang` convenience alias.

Packs will be composable, versioned, independently testable, and bundled for offline use. AIK-000 does not implement pack schemas, resolution, or content.

## Runtime boundary

OpenCode is initial runtime. A future adapter boundary can map a runtime-neutral resource model to runtime-specific paths and formats. Adapter selection belongs at rendering and validation boundaries, not in pack definitions. Claude Code, Codex, and MinAgent remain future adapters.

Do not implement generic adapters prematurely. First prove OpenCode behavior, then extract only stable variation.

## Safety invariants

Planning precedes writes. Installation remains deterministic, idempotent, auditable, and non-destructive. Manifest ownership and hashes support conflict detection and later inspection.
