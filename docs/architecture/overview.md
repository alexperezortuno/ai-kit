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

## Implemented layers (AIK-001 through AIK-004)

- **AIK-001:** CLI argument parsing, normalization, JSON output, package executable metadata.
- **AIK-002:** Strict pack manifests, bundled core metadata, filesystem discovery, immutable in-memory registry.
- **AIK-003:** Deterministic, cycle-checked, conflict-aware pack dependency resolution with immutable plans and structured diagnostics.
- **AIK-004:** Deterministic template renderer, installation planner, and safe filesystem executor with collision detection, exclusive creation, and best-effort rollback.
- **AIK-005:** Strict versioned installation manifest, exact-byte hashing, ownership inspection, and idempotent managed coordination. Owner acceptance pending.

## Pack categories

Packs are categorized as Core, Languages, Frameworks, Databases, Runtimes,
Providers, Workflows, and Skills. AIK-002 defines metadata discovery and
bundles only the core metadata pack. AIK-003 resolves canonical selections
against that registry without installing or rendering resources. AIK-004 consumes resolution plans and renders pack sources to target destinations.

Packs will be composable, versioned, independently testable, and bundled for offline use. AIK-000 does not implement pack schemas, resolution, or content.

## Runtime boundary

OpenCode is initial runtime. A future adapter boundary can map a runtime-neutral resource model to runtime-specific paths and formats. Adapter selection belongs at rendering and validation boundaries, not in pack definitions. Claude Code, Codex, and MinAgent remain future adapters.

Do not implement generic adapters prematurely. First prove OpenCode behavior, then extract only stable variation.

## Safety invariants

Planning precedes writes. Installation remains deterministic, idempotent, auditable, and non-destructive. Managed execution accepts planner-issued plans only, rechecks recorded files before `NO_OP`, and verifies exact resolution, operation, and manifest coverage. Manifest ownership and hashes support conflict detection and later inspection.

## Template engine (AIK-004)

Minimal variable substitution renderer (`{{variable}}`, `{{nested.property}}`). No expressions, conditionals, loops, or recursion. Own-property access only. Dangerous property segments (`__proto__`, `prototype`, `constructor`) rejected. Context immutability guaranteed. UTF-8 input required.

## Installation engine (AIK-004)

Planner consumes `ResolutionPlan` and produces immutable `InstallationPlan` with `CREATE` and `SKIP_IDENTICAL` operations. Destination validation includes lexical path checks, containment, symlink rejection, file-vs-directory collision detection, and existing-file byte comparison. Executor revalidates conditions, uses exclusive creation (`wx` flag), tracks created resources for rollback, and reports structured results with created, skipped, and created directories.
