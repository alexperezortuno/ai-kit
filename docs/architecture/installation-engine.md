# Installation Engine

AIK-004 adds a safe, deterministic installation engine that consumes a ResolutionPlan and executes a sequence of file and directory creation operations.

## Component responsibilities

- `src/installation/source-locator.ts` — Pack source resolution with containment and symlink rejection.
- `src/installation/path-safety.ts` — Destination validation and collision detection.
- `src/installation/types.ts` — Installation operation and plan definitions.
- `src/installation/planner.ts` — Installation planning with collision detection and validation.
- `src/installation/executor.ts` — Safe execution with revalidation and rollback.
- `src/installation/installation-errors.ts` — Structured installation error hierarchy.

## Installation plan

The planner consumes a `ResolutionPlan` and produces an immutable `InstallationPlan`:

```typescript
interface InstallationOperation {
  readonly destination: string;
  readonly content: string;
  readonly packIds: readonly PackId[];
  readonly action: 'CREATE' | 'SKIP_IDENTICAL';
}

interface InstallationPlan {
  readonly targetRoot: string;
  readonly operations: readonly InstallationOperation[];
}
```

### Operation semantics

- **CREATE** — Create new file or directory if destination is missing.
- **SKIP_IDENTICAL** — Skip creation if destination exists with identical content.

### Pack provenance

Each operation contains a `packIds` array identifying all contributing packs. Provenance is preserved and sorted deterministically.

### Deterministic ordering

Operations are sorted by portable destination path and pack ID. Pack IDs are sorted to ensure consistent results.

## Destination path validation

The planner validates every destination against the actual filesystem:

- Absolute paths are rejected.
- Parent traversal (`../`, `..\\`, `/`, `C:/`) is rejected.
- Windows drive-relative paths are rejected.
- UNC paths are rejected.
- Invalid path separators are rejected.
- NUL and control characters are rejected.
- Symbolic links in existing destination path components are rejected.
- Symbolic-link destination files are rejected.
- Non-directory parent components are rejected.
- Destinations resolving outside the target root are rejected.
- Destinations resolving to directories where regular files are expected are rejected.
- Existing special files (sockets, FIFOs, devices) are rejected.
- File-versus-directory collisions are rejected.

Validation uses `inspectDestination` and `findFileDirectoryCollision`.

## Collision handling

### Multiple pack mappings

If multiple packs produce the same destination:

- Compare final rendered content.
- Deduplicate byte-identical content.
- Preserve all contributing canonical pack IDs.
- Sort provenance deterministically.
- Reject different rendered content.

### Existing identical files

If the destination is an existing regular file:

- Compare exact bytes against the rendered UTF-8 content.
- If identical, classify as `SKIP_IDENTICAL`.
- If different, fail planning with a structured error.

### Filesystem naming behavior

Case sensitivity and filename normalization are platform-dependent. Platform limitations are documented.

## Dry-run behavior

Planning is a dry-run operation. It performs the same source rendering, collision detection, and preflight validation as normal installation without creating any destination files or directories.

## Execution preconditions

- The target project directory must exist and be a directory.
- The target root must be validated (no symbolic links, safe path).
- The planner must revalidate containment and parent directory conditions immediately before execution.
- The executor must revalidate target root, destination containment, and parent directory conditions before relevant writes.

## Execution semantics

- **Exclusive creation** — Use `wx` flag to prevent overwriting existing files.
- **Revalidation** — Revalidate destination containment and parent directory conditions immediately before relevant writes.
- **Resource tracking invariant** — Every successful resource creation is accounted for until installation succeeds or rollback accurately reports its disposition. Identity remains unverified until post-creation inspection succeeds.
- **Rollback** — Maintain in-memory record of created files and directories. Remove only resources created by the current invocation in reverse creation order. Preserve resources whose identity cannot be established safely. Never remove pre-existing files, directories, or SKIP_IDENTICAL files.
- **Best-effort rollback** — Report incomplete rollback when removal fails (e.g., ENOTEMPTY).
- **Crash recovery** — Not implemented; rollback is in-memory only.

## Structured error model

Installation errors derive from `InstallationError`:

```typescript
class InstallationError extends Error {
  readonly code: string;
  readonly destination?: string;
  readonly packId?: string;
  readonly packIds?: readonly string[];
  readonly source?: string;
  readonly variable?: string;
  readonly rollbackStatus?: 'COMPLETE' | 'INCOMPLETE';
  readonly remainingResources?: readonly string[];
  readonly rollbackErrors?: readonly RollbackFailure[];
  readonly cause?: unknown;
}
```

Error codes include `INVALID_INSTALLATION_PLAN`, `INVALID_TARGET`, `UNSAFE_PATH`, `DESTINATION_COLLISION`, `DESTINATION_EXISTS`, `INSTALLATION_FAILED`, `DESTINATION_CHANGED`, and others.

## Testing

Installation tests cover all acceptance criteria AC-19 through AC-44:

- Empty resolution plan.
- Single file creation.
- Multiple files across packs.
- Nested destination directories.
- Deterministic operation ordering.
- Identical duplicate destination.
- Conflicting duplicate destination.
- File-versus-directory collision.
- Existing identical file preservation.
- Existing different file rejection.
- Invalid target directories.
- Unsafe destination paths.
- Symbolic link destination rejection.
- Symbolic link parent rejection.
- Non-directory parent rejection.
- Planning performs no filesystem writes.
- Installation plans protect internal state from mutation.
- Executor validates caller-provided plans.
- Successful file creation.
- Required nested directories are created.
- Existing identical files remain unchanged.
- Exclusive creation prevents overwriting existing files.
- Changed destination conditions are detected.
- Relevant filesystem safety conditions are revalidated during execution.
- Recoverable failures trigger best-effort rollback.
- Rollback preserves pre-existing files and directories.
- Rollback failures are reported accurately.
- Unverified resource identity is reported as incomplete rollback and is never removed unconditionally.
- Structured execution results identify created and skipped resources.
- Structured errors contain actionable diagnostics.

## Package validation

The distributable package contains compiled renderer, planner, and executor modules, required TypeScript declarations, and existing resolver/registry modules. Package validation executes the installed components using temporary synthetic pack resources in an isolated environment.

## Platform limitations

Node.js portable filesystem APIs do not guarantee race-free traversal of every ancestor component. The implementation assumes no adversarial concurrent filesystem mutation. Rollback limitations are documented.

## Out of scope

- Persistent installation manifests.
- File ownership tracking.
- Persistent content hashes.
- Update or removal operations.
- Force overwrite.
- Three-way merge.
- Automatic conflict resolution.
- Template conditionals or loops.
- Executable template expressions.
- Binary assets.
- Dynamic destination templates.
- Remote pack fetching.
- Custom installation hooks.
- Automatic project-root creation.
- CLI integration.
- OpenCode configuration generation.
- LARM integration.
- Production technology packs.
- Production agents or skills.
- Crash recovery.
- Durable installation journals.
- Full transactional filesystem guarantees.
- AIK-005 functionality.
