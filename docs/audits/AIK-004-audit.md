# AIK-004 Independent Installation Engine Audit

## 1. Verdict

**READY_FOR_HUMAN_ACCEPTANCE**

Independent source inspection, automated gate execution, isolated package
validation, and ad-hoc filesystem/behavior probes found no blocking defect.
All 158 automated tests pass. One low-severity content-fidelity finding
(AIK-004-DEF-001, UTF-8 BOM stripping) is recorded below. Human acceptance
remains pending.

## 2. Scope and method

Audit covered `AGENTS.md`, `package.json`, `pnpm-lock.yaml`, pack schema,
registry, loader, resolver, all AIK-004 source modules, all AIK-004 tests,
AIK-004 requirements/tasks, architecture docs, evidence policy, and local
AIK-004 evidence. The actual implementation was inspected, not only the
documentation.

No production code, tests, dependencies, or global configuration were modified.
No version control command was executed. Destructive and failure-injection
checks ran only in isolated temporary directories under the system temp root.

## 3. Architecture verification

Three separate responsibilities exist and remain decoupled:

| Responsibility             | Files                                                                | Side effects                                      |
| -------------------------- | -------------------------------------------------------------------- | ------------------------------------------------- |
| Template rendering         | `src/templates/renderer.ts`, `template-errors.ts`, `index.ts`        | None. No filesystem, env, or process access.      |
| Source location + planning | `src/installation/source-locator.ts`, `path-safety.ts`, `planner.ts` | Reads pack sources and destination metadata only. |
| Execution + rollback       | `src/installation/executor.ts`                                       | Writes destination root only; in-memory rollback. |

Shared contracts live in `src/installation/types.ts` and
`installation-errors.ts`. No CLI wiring was added. `planner.ts` consumes an
existing `ResolutionPlan`; it does not re-resolve dependencies, interpret
aliases, or infer technologies. `executor.ts` consumes an `InstallationPlan`
and does not re-render templates.

`src/index.ts` remains an empty foundation export; modules are exposed through
`src/templates/index.ts` and `src/installation/index.ts`.

## 4. Template renderer results

Independent source review and probes confirmed:

- Plain text without delimiters is preserved byte-for-character as a JS string.
- Single, repeated, and nested variables render correctly; whitespace variants
  `{{ name }}` and tab-padded forms match.
- `""`, `0`, and `false` render as valid values; `String(false)` -> `false`.
- Unicode and LF/CRLF are preserved; no trailing newline is appended.
- Missing own properties raise `MISSING_TEMPLATE_VARIABLE` with `variable`.
- `null`, `undefined`, arrays, objects, functions, `NaN`, and `Infinity` raise
  `INVALID_TEMPLATE_VALUE`.
- Malformed expressions and unclosed delimiters raise `INVALID_TEMPLATE`.
- Dangerous segments `__proto__`, `prototype`, `constructor` are rejected at
  any depth.
- Own-property access uses `Object.prototype.hasOwnProperty.call` at each
  segment; inherited root and nested properties are rejected.
- Replacement happens in one pass: a replacement containing `{{...}}` remains
  literal and is not re-evaluated.
- Context objects are never mutated.
- No `eval`, `Function`, dynamic import, `process.env`, or shell access exists.
- Error messages include the variable name and expression, never substitution
  values. Verified with a secret-like object value.

Accessor note: rendering reads own properties with normal property access, so a
caller-supplied object with an own getter will execute that getter. The approved
context contract is JSON-compatible records and scalars; getter-bearing objects
are outside that contract, so this is recorded as an unsupported non-JSON
context object, not a confirmed contract violation.

## 5. Source containment results

Synthetic pack fixtures under isolated temp roots were tested through
`locatePackSource` and `readSourceText`:

| Scenario                                     | Observed                                        | Result  |
| -------------------------------------------- | ----------------------------------------------- | ------- |
| Valid core / language / framework source     | Resolved under category directory; content read | PASS    |
| Missing pack directory                       | `SOURCE_NOT_FOUND`                              | PASS    |
| Missing source file                          | `SOURCE_NOT_FOUND`                              | PASS    |
| Directory used as source                     | `INVALID_SOURCE`                                | PASS    |
| Source symbolic link (file)                  | `UNSAFE_PATH`                                   | PASS    |
| Intermediate source directory symbolic link  | `UNSAFE_PATH`                                   | PASS    |
| Pack directory symbolic link                 | `UNSAFE_PATH`                                   | PASS    |
| Pack root symbolic link                      | `UNSAFE_PATH`                                   | PASS    |
| Source traversal (`../secret.md`)            | `UNSAFE_PATH`                                   | PASS    |
| Absolute source path `/etc/passwd`           | `UNSAFE_PATH`                                   | PASS    |
| Windows drive-relative `C:rel.md`            | `UNSAFE_PATH`                                   | PASS    |
| UNC path `\\server\share\x`                  | `UNSAFE_PATH`                                   | PASS    |
| NUL in source path                           | `UNSAFE_PATH`                                   | PASS    |
| Physical escape from pack dir / trusted root | `UNSAFE_PATH`                                   | PASS    |
| Invalid UTF-8 bytes                          | `INVALID_SOURCE`                                | PASS    |
| CWD independence                             | Absolute pack root resolution unaffected by cwd | PASS    |
| BOM-prefixed UTF-8 source                    | BOM stripped by default `TextDecoder`           | DEF-001 |

Every source path segment is `lstat`-checked for symlinks and type, then the
pack directory and final source are `realpath`-checked against the physical
pack root and physical pack directory. Sentinel files outside the owning pack
directory were not readable through locator/planner paths because rejected
mappings throw before returning a path. Pack-root ancestors that are themselves
symlinks are resolved through `realpath(root)` and containment is measured
against that physical root.

Line endings are preserved. UTF-8 BOM handling is the single finding: Node's
`TextDecoder` default strips the BOM (`first=U+68 len=2` for `EF BB BF 68 69`).

## 6. Destination containment results

Through planner and public executor with internally constructed invalid
mappings/plans:

| Destination input                       | Result                                      |
| --------------------------------------- | ------------------------------------------- |
| `../escape.md`                          | `UNSAFE_PATH` / `INVALID_INSTALLATION_PLAN` |
| `/absolute.md`                          | rejected                                    |
| `C:relative.md`                         | rejected                                    |
| `\\server\share`                        | rejected                                    |
| `dir\file.md`                           | rejected                                    |
| `dir//file.md`, `a/./b.md`, `a/../b.md` | rejected                                    |
| NUL `\u0000` and control `\u0001`       | rejected                                    |

Containment uses `path.relative` (`isWithinPath` / `isWithin`), not raw string
prefixes. A sibling directory named `<project>2` was created with a sentinel
file; every rejected destination attempt left the sibling sentinel unchanged.
The manifest schema was not weakened to build fixtures; invalid plans were
passed directly to the executor.

## 7. Symbolic-link and special-file results

- Symbolic-link target root: rejected `INVALID_TARGET`.
- Symbolic-link target ancestor: not rejected; OS-managed ancestor directories
  are an explicit documented trust boundary and physical containment is checked
  against `realpath(targetRoot)`.
- Symbolic-link destination file (including dangling link): rejected
  `UNSAFE_PATH`.
- Symbolic-link destination parent / intermediate parent: rejected `UNSAFE_PATH`.
- Existing regular file used as parent: rejected `UNSAFE_PATH`.
- Existing directory used as destination file: planner `DESTINATION_COLLISION`,
  executor `DESTINATION_CHANGED`.
- FIFO destination: planner `DESTINATION_COLLISION`; executor
  `DESTINATION_CHANGED` without opening or blocking on the FIFO
  (`lstat`-based inspection only). Bounded execution completed immediately.

## 8. Planning and dry-run results

- Empty resolution produces `{ targetRoot, operations: [] }`.
- Single, multiple, nested, and multi-pack mappings produce deterministic
  code-unit sorted operations.
- Pack provenance is sorted and complete (`['core/base', 'language/go']`).
- Rendered content matches renderer output.
- Returned plan, operations, and `packIds` arrays are frozen; caller push
  attempts throw. Resolution input JSON is unchanged after planning.
- Destination directory tree is empty before and after planning; no files,
  directories, temporary files, manifests, journals, or ownership metadata are
  written.
- Invalid operations (unsafe path, collision, existing different file) fail
  before any returned partial plan.

## 9. Collision handling results

- Identical destination mappings from two packs with equal rendered content
  deduplicate to one operation with both sorted pack IDs.
- Different rendered content produces `DESTINATION_COLLISION` with both pack
  IDs sorted.
- File-versus-directory collisions `.opencode/agents` +
  `.opencode/agents/reviewer.md` are rejected in both operation orders.
- Prefix-like but non-ancestor paths `.opencode/agent` and
  `.opencode/agents/r.md` are allowed as two operations.
- Existing-file comparison uses exact `Buffer.equals`, no line-ending
  normalization. LF vs CRLF is rejected as different.
- Case sensitivity and Unicode normalization are platform-dependent. On
  case-sensitive Linux, `File.txt` and `file.txt` are distinct. If two lexical
  paths resolved to the same physical file on a case-insensitive filesystem,
  the second operation would hit `DESTINATION_CHANGED` via revalidation and
  exclusive `wx` creation. This was not executed on a case-insensitive
  filesystem; recorded as platform limitation (`NOT_VERIFIED` on such hosts).

## 10. Existing-file protection results

- Identical existing regular file: `SKIP_IDENTICAL`; inode, mode, and mtime
  unchanged. Pre-existing permissions (tested `0444`) remain unchanged.
- Different existing file: planner `DESTINATION_EXISTS`; executor
  `DESTINATION_CHANGED`; original bytes remain.
- Empty file with empty rendered content: byte-identical skip semantics.
- Invalid UTF-8 existing file: planner `DESTINATION_EXISTS`; executor
  `DESTINATION_CHANGED` for forged `SKIP_IDENTICAL`. Existing invalid bytes are
  never decoded or rewritten.
- Matching content confers no persistent ownership; no manifest or ownership
  metadata is created.

## 11. Executor runtime validation results

`validatePlan` checks plan object, non-empty string `targetRoot`, operations
array, operation object shape, portable destination, string content, non-empty
valid `packIds`, allowed action, duplicate destinations, and file-vs-directory
collisions. `assertTargetRoot` validates target existence/type and rejects a
symlink root. Malformed plans threw `INVALID_INSTALLATION_PLAN` or
`INVALID_TARGET` and wrote nothing. Forged `SKIP_IDENTICAL` for a different
existing file and forged `CREATE` for an existing different file both fail
safely. Structural/filesystem safety is enforced at runtime, not only through
TypeScript types. No cryptographic plan signing is claimed or required.

## 12. Filesystem change handling

- `CREATE` destination appears with different or identical content:
  `DESTINATION_CHANGED`, existing file preserved.
- `SKIP_IDENTICAL` destination changes or disappears: `DESTINATION_CHANGED`.
- Parent becomes a regular file or symbolic link: `UNSAFE_PATH`.
- Destination symbolic link introduced: `UNSAFE_PATH`.
- Target root deleted: `INVALID_TARGET`.
- Full preflight runs before any write; each operation re-inspects destination
  and parents, and a fresh `lstat` runs immediately before exclusive open.
- Newly introduced files remain unchanged.

## 13. Exclusive creation verification

New files are created with `open(absolutePath, 'wx')`. No truncation open, no
overwrite-capable write, no rename replacement, no delete-to-make-room, and no
permission modification exist in the executor. `EEXIST` maps to
`UNSAFE_PATH` for a symlink or `DESTINATION_CHANGED` otherwise. After `open`,
`handle.stat()` records `dev`/`ino` and the resource is pushed to `createdFiles`
before `handle.writeFile` and `handle.close`. A direct race between validation
and `open` was not injected with a syscall interposer; the exclusive flag and
`EEXIST` handling were verified by source inspection and existing
"appears before exclusive creation" behavior.

## 14. Rollback correctness

- Created directories are pushed right after `mkdir` succeeds using `lstat`
  identity.
- Created files are pushed after `open('wx')` + `stat`, before writing.
- Failures trigger best-effort rollback: files unlinked in reverse order after
  type, `dev`/`ino`, and (when complete) exact content verification; directories
  removed with `rmdir` in reverse order only when empty and identity matches.
- No recursive removal is used.
- Verified: failure before writes (`NOT_NEEDED`), failure after created
  directory and first file (long-name `ENAMETOOLONG` on later operation),
  pre-existing files/directories preserved, `SKIP_IDENTICAL` files preserved,
  independent invocation state isolated, original error code/message and cause
  preserved, and `rollbackStatus: COMPLETE`.

Not independently injected: failure during `writeFile` after `open`, and
failure during rollback removal itself. These paths were verified by source
inspection only; see coverage gaps.

## 15. Incomplete rollback handling

Rollback preserves a resource when `lstat` shows type change, `dev`/`ino`
change, content change (complete files), or when `unlink`/`rmdir` fails
(including `ENOTEMPTY` for directories receiving unrelated files). It records
`remainingResources` and `rollbackErrors`, returns `rollbackStatus: 'INCOMPLETE'`,
and rethrows with the original code, message, and cause. Practical ownership
checks are not a guarantee against hostile concurrent mutation. Independent
live injection of modified-file/replaced-file/rollback-removal-failure was not
performed without modifying production code; verified by source inspection.

Minor hardening observation: if `handle.stat()` fails after `open('wx')`, or
`lstat()` fails after `mkdir`, the resource exists but is not yet pushed to the
tracking arrays. This tiny window is not practically reproducible and is
recorded as a hardening recommendation, not a confirmed defect.

## 16. Structured error verification

All twelve required codes exist and are exported: `INVALID_TEMPLATE`,
`MISSING_TEMPLATE_VARIABLE`, `INVALID_TEMPLATE_VALUE`, `INVALID_SOURCE`,
`SOURCE_NOT_FOUND`, `INVALID_TARGET`, `UNSAFE_PATH`, `DESTINATION_COLLISION`,
`DESTINATION_EXISTS`, `INVALID_INSTALLATION_PLAN`, `DESTINATION_CHANGED`,
`INSTALLATION_FAILED`.

`InstallationError` carries `destination`, `packId`, `packIds`, `source`,
`variable`, `rollbackStatus`, `remainingResources`, `rollbackErrors`, and
`cause`; arrays are frozen copies. Errors do not include rendered content or
secret values. Success results contain sorted `created`, `skipped`, and
`createdDirectories` arrays. No success result is returned after failed or
incomplete installation.

## 17. Actual automated test counts

| Command                        | Exit | Observed                                    |
| ------------------------------ | ---- | ------------------------------------------- |
| `pnpm build`                   | 0    | Compiles cleanly                            |
| `pnpm typecheck`               | 0    | No type errors                              |
| `pnpm lint`                    | 0    | No lint errors                              |
| `pnpm format:check`            | 0    | Prettier clean                              |
| `pnpm test`                    | 0    | 9 files, 158 tests passed                   |
| `uv run mkdocs build --strict` | 0    | Strict docs build passed (after nav update) |

Test file reconciliation: `tests/foundation.test.ts` (1),
`tests/renderer.test.ts` (24), `tests/cli-options.test.ts` (18),
`tests/resolver.test.ts` (10), `tests/packs.test.ts` (25),
`tests/source-locator.test.ts` (12), `tests/executor.test.ts` (15),
`tests/planner.test.ts` (16), `tests/cli.integration.test.ts` (37).
Total 158 = 91 baseline regression + 67 new AIK-004 cases. Component counts match
the report: renderer 24, source locator 12, planner 16, executor 15.

Reporter-node note: parameterized `it.each` cases report one node per case, so
e.g. renderer has 16 `it` declarations but 24 reporter cases. Test files are 9
files, 9 describe suites plus nested `it.each` groups are not separate suite
nodes.

## 18. Behavioral coverage matrix

### 18.1 Template renderer

| Required behavior               | Existing test (assertion)                                                        | Independent result | Gap / AC                                       |
| ------------------------------- | -------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------- |
| Plain text preservation         | `preserves plain text` (`toBe('Hello world')`)                                   | PASS               | AC-04                                          |
| Single variable                 | `renders a single variable` (`toBe('Alice')`)                                    | PASS               | AC-05                                          |
| Repeated variables              | `renders repeated variables consistently` (`'Bob and Bob'`)                      | PASS               | AC-06                                          |
| Nested properties               | `renders nested properties` (`'P'`)                                              | PASS               | AC-05                                          |
| Optional spaces/tabs            | `handles optional delimiter whitespace` (`{{ name }}`, `{{\t...\t}}`)            | PASS               | AC-05                                          |
| Empty, zero, false              | `renders empty string, zero, and false as valid values` (`''`, `'0'`, `'false'`) | PASS               | AC-07                                          |
| Unicode                         | `renders Unicode content` (`'Hello 世界'`)                                       | PASS               | AC-13                                          |
| LF/CRLF and no trailing newline | `preserves line endings and does not append a newline`                           | PASS               | AC-13                                          |
| Missing variable                | `reports missing variables` (`MISSING_TEMPLATE_VARIABLE`, `variable`)            | PASS               | AC-08                                          |
| Unsupported values (7 cases)    | `rejects %s substitution values` (null/undefined/array/object/function/NaN/Inf)  | PASS               | AC-09                                          |
| Invalid expressions             | `rejects invalid expressions with structured errors` (6 forms)                   | PASS               | AC-10                                          |
| Unclosed delimiters             | `rejects unclosed delimiter` (`INVALID_TEMPLATE`)                                | PASS               | AC-10                                          |
| Dangerous segments (3 cases)    | `rejects dangerous property segment %s` (root + nested)                          | PASS               | AC-11                                          |
| Inherited root property         | `rejects inherited properties with own-property access only`                     | PASS (root)        | Nested inherited verified independently; AC-11 |
| Single-pass literal replacement | `keeps replacement values containing template syntax literal`                    | PASS               | AC-12                                          |
| Context immutability            | `does not mutate supplied context objects` (frozen context)                      | PASS               | AC-14                                          |

### 18.2 Source locator

| Required behavior                         | Existing test (assertion)                                    | Independent result  | Gap / AC                                             |
| ----------------------------------------- | ------------------------------------------------------------ | ------------------- | ---------------------------------------------------- |
| Valid core source                         | `locates a valid core source` (path + content)               | PASS                | AC-15                                                |
| Valid language source                     | `locates a valid language source` (`languages/go/...`)       | PASS                | AC-15                                                |
| Valid framework source                    | `locates a valid framework source` (`frameworks/gin/...`)    | PASS                | AC-15                                                |
| Missing source file                       | `rejects missing source file` (`SOURCE_NOT_FOUND`)           | PASS                | AC-16                                                |
| Directory used as source                  | `rejects source that is a directory` (`INVALID_SOURCE`)      | PASS                | AC-16                                                |
| Source symlink                            | `rejects symbolic links in source path` (`UNSAFE_PATH`)      | PASS                | AC-17                                                |
| Ancestor symlink                          | `rejects source with ancestor symbolic link` (`UNSAFE_PATH`) | PASS                | AC-17                                                |
| Source traversal                          | `rejects source traversal escaping pack directory`           | PASS                | AC-17                                                |
| Invalid UTF-8                             | `rejects invalid UTF-8 source files` (`INVALID_SOURCE`)      | PASS                | AC-18                                                |
| Pack root symlink                         | `rejects pack root that is a symbolic link` (`UNSAFE_PATH`)  | PASS                | AC-17                                                |
| Physical pack-root escape                 | `rejects source physically escaping the trusted pack root`   | PASS                | AC-17                                                |
| CWD independence                          | `is independent of the current working directory`            | PASS (abs path)     | Bundled default verified by source inspection; AC-15 |
| Missing pack directory / pack dir symlink | No dedicated existing test                                   | PASS independently  | Gap; AC-16/17                                        |
| BOM preservation                          | No existing test                                             | FAIL (BOM stripped) | DEF-001; AC-13                                       |

### 18.3 Installation planner

| Required behavior                      | Existing test (assertion)                                                         | Independent result                            | Gap / AC   |
| -------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------- | ---------- |
| Empty resolution                       | `produces an empty plan for an empty resolution`                                  | PASS                                          | AC-20      |
| Single file + nested context           | `renders a single file with nested template properties`                           | PASS                                          | AC-19/21   |
| Multiple files / packs / sorting       | `renders multiple files across packs with deterministic sorted ordering`          | PASS                                          | AC-21/22   |
| Nested destinations, no writes         | `keeps nested destination paths and does not create them during planning`         | PASS                                          | AC-32      |
| Identical duplicate dedup + provenance | `deduplicates identical destinations and preserves sorted pack provenance`        | PASS                                          | AC-22/23   |
| Conflicting duplicates                 | `rejects conflicting duplicate destinations`                                      | PASS                                          | AC-24      |
| File-vs-directory collision            | `rejects file-versus-directory collisions regardless of ordering`                 | PASS (order both ways verified independently) | AC-25      |
| Existing identical/different           | `skips existing identical destination and rejects existing different destination` | PASS                                          | AC-26/27   |
| Invalid target kinds (3 cases)         | `rejects invalid target directory kind: %s`                                       | PASS                                          | AC-28      |
| Destination symlink + parent symlink   | `rejects symbolic-link destinations and parents`                                  | PASS                                          | AC-30      |
| Non-directory parent                   | `rejects existing non-directory parent components`                                | PASS                                          | AC-31      |
| Unsafe lexical destinations            | `rejects destination containment violations and unsafe lexical paths`             | PASS                                          | AC-29      |
| Existing directory/special file        | `rejects destination directory and special file where a file is expected`         | PASS (FIFO verified independently)            | AC-25/31   |
| Input preservation + frozen plan       | `preserves resolution input and returns deeply frozen plans`                      | PASS                                          | AC-33      |
| Prefix-like non-ancestor paths         | No existing test                                                                  | PASS independently                            | Gap; AC-25 |
| Invalid UTF-8 existing destination     | No existing test                                                                  | PASS independently (`DESTINATION_EXISTS`)     | Gap; AC-27 |

### 18.4 Installation executor

| Required behavior                   | Existing test (assertion)                                                    | Independent result       | Gap / AC   |
| ----------------------------------- | ---------------------------------------------------------------------------- | ------------------------ | ---------- |
| New file creation                   | `creates a new file successfully`                                            | PASS                     | AC-35      |
| Nested directory creation           | `creates required nested directories`                                        | PASS                     | AC-36      |
| Existing identical skip             | `preserves existing identical files as skipped` (inode/content)              | PASS                     | AC-37      |
| Existing different protection       | `protects existing different files from CREATE overwrite`                    | PASS                     | AC-38      |
| Empty plan                          | `executes an empty plan without errors`                                      | PASS                     | AC-44      |
| Exclusive creation                  | `uses exclusive creation semantics` (existing file untouched)                | PASS (source + behavior) | AC-38      |
| SKIP changed after planning         | `detects a destination changing after planning for SKIP_IDENTICAL`           | PASS                     | AC-39/40   |
| Symlink introduced after planning   | `detects a symbolic link introduced after planning`                          | PASS                     | AC-30/39   |
| Non-directory parent after planning | `detects a non-directory parent introduced after planning`                   | PASS                     | AC-31/40   |
| Forged/malformed plans              | `rejects invalid, malformed, or forged installation plans`                   | PASS                     | AC-34      |
| Recoverable failure rollback        | `rolls back newly created files and directories after a recoverable failure` | PASS                     | AC-41      |
| Preserve pre-existing on rollback   | `preserves pre-existing files and directories during rollback`               | PASS                     | AC-42      |
| Preserve skipped on rollback        | `preserves skipped files during rollback`                                    | PASS                     | AC-42      |
| Independent invocations             | `keeps independent invocation state and does not delete earlier files`       | PASS                     | AC-41      |
| Pack provenance validation          | `keeps pack provenance validation on plans`                                  | PASS                     | AC-34/44   |
| Write failure after file creation   | No existing test                                                             | Source inspection        | Gap; AC-41 |
| Incomplete rollback reporting       | No direct existing test (source implements INCOMPLETE)                       | Source inspection        | Gap; AC-43 |

## 19. Package validation

`pnpm pack` produced `alexperezortuno-ai-kit-0.1.0.tgz` containing compiled
`dist/src` modules for renderer, template errors/index, source locator, planner,
executor, path safety, installation types/errors/index, packs loader/registry/
resolver/schema/errors, and CLI, plus `.d.ts` declarations, `packs/core/pack.json`,
`README.md`, and `LICENSE`.

Offline install into `/tmp/aik004-test` succeeded. Because the package has no
`main`/`exports` field, installed API execution used the compiled subpath
imports (`dist/src/templates/index.js`, etc.). Installed renderer rendered
correctly; installed loader/resolver/planner/executor created
`.opencode/base.md` with content `Hello Pkg` and reported
`created: [".opencode/base.md"]`, `createdDirectories: [".opencode"]`. Invalid
source/plan and collision paths threw the documented structured errors. No
global package was modified and nothing was published.

## 20. CLI regression and scope

`node dist/src/cli.js` with `--lang go --dry-run --json`, `--lang go,angular
--json`, `--framework gin --json`, `--db postgresql --json`, and unknown
selector `--lang unknownlang123 --json` all exited 0 with `status: "parsed"` and
`installationImplemented: false`, preserving all existing JSON fields. No
installation was triggered.

Confirmed absent in production source: ownership tracking, persistent
installation manifests, update/removal operations, force overwrite, production
technology packs, production agents/skills, remote fetching, CLI installation
integration, and new runtime dependencies (`package.json` still only
`commander` and `zod`; AIK-004 implementation uses Node standard library only).

## 21. Confirmed defects

- **AIK-004-DEF-001 — LOW.** Affected criteria: AC-13 (source content fidelity)
  and AC-18/AC-15 (UTF-8 source handling). Locator: `src/installation/source-locator.ts:235`.
  Scenario: pack source UTF-8 file starts with BOM bytes `EF BB BF`. Actual:
  `new TextDecoder('utf-8', { fatal: true })` strips the BOM; decoded text
  begins without U+FEFF. Expected: preserve source content/treat UTF-8 text
  faithfully; an explicit BOM policy should be documented or preserved. Impact:
  destinations created from BOM-prefixed templates silently lose the BOM;
  existing BOM-prefixed destinations are misclassified as different content.
  Minimal correction: use `new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })`
  or document the BOM-stripping policy explicitly in the template/installation
  contract. Non-blocking; no overwrite, escape, or deletion involved.

No CRITICAL, HIGH, or MEDIUM defects were found.

### Separate non-defect items

- **Hardening:** executor records files after `open` + `stat` and directories
  after `mkdir` + `lstat`; a failure in that stat/lstat step would leave a
  created resource untracked. Rare and not practically injectable.
- **Coverage gaps:** no existing tests for missing pack root, pack-dir symlink,
  BOM handling, prefix-like non-ancestor paths, invalid UTF-8 existing
  destination, write failure after file creation, or incomplete-rollback
  reporting. Independent probes covered all except the two failure-injection
  paths, which were verified by inspection.
- **Documented concurrency limitation:** TOCTOU on ancestor components and
  target root `realpath`/`lstat` races are outside the trusted-project-filesystem
  model; no claim of race-free traversal or crash recovery.
- **Platform limitation:** case-insensitive filesystems and Unicode filename
  normalization were not testable on this Linux host; recorded as
  `NOT_VERIFIED` for those platforms.
- **Deferred:** AIK-005 ownership manifests, crash recovery, CLI integration.

## 22. AC-01 through AC-55 reconciliation

All criteria were checked against requirements, source, tests, and independent
probes. No criterion was changed.

| Criterion | Status               | Supporting evidence                                                                                                                       |
| --------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01     | PASS                 | Requirements §3 and AIK-003 evidence/roadmap document accepted baseline and NOT_VERIFIED independent audit.                               |
| AC-02     | PASS                 | Planner/executor reuse `ResolutionPlan`, `PackManifest`, `PackId`, `isPortablePath`, registry/loader; no schema changes.                  |
| AC-03     | PASS                 | `package.json` runtime dependencies unchanged (`commander`, `zod`); new code uses `node:*` stdlib.                                        |
| AC-04     | PASS                 | Renderer `preserves plain text` test + independent probe.                                                                                 |
| AC-05     | PASS                 | Single/nested/whitespace tests + independent probe.                                                                                       |
| AC-06     | PASS                 | Repeated variable test.                                                                                                                   |
| AC-07     | PASS                 | Empty/zero/false test.                                                                                                                    |
| AC-08     | PASS                 | Missing variable test; `MISSING_TEMPLATE_VARIABLE`.                                                                                       |
| AC-09     | PASS                 | 7 unsupported value cases.                                                                                                                |
| AC-10     | PASS                 | Invalid expression and unclosed delimiter tests.                                                                                          |
| AC-11     | PASS                 | Dangerous segment tests + inherited root/nested independent probes.                                                                       |
| AC-12     | PASS                 | Literal replacement test + independent probe.                                                                                             |
| AC-13     | PASS with limitation | Unicode/line-ending tests pass; BOM stripping recorded as AIK-004-DEF-001 (LOW). Rendered content preservation itself passes.             |
| AC-14     | PASS                 | Frozen context immutability test and source review.                                                                                       |
| AC-15     | PASS                 | Core/language/framework locator tests, category reuse, CWD independence.                                                                  |
| AC-16     | PASS                 | Missing source and directory-source tests; missing pack dir verified independently.                                                       |
| AC-17     | PASS                 | Source symlink, ancestor symlink, traversal, pack root symlink, physical escape tests + independent pack-dir symlink/lexical checks.      |
| AC-18     | PASS                 | Invalid UTF-8 source test; `TextDecoder(fatal:true)` rejects invalid bytes.                                                               |
| AC-19     | PASS                 | `planInstallation(resolution, options)` consumes `ResolutionPlan`; tests use `resolvePacks`.                                              |
| AC-20     | PASS                 | Empty resolution test.                                                                                                                    |
| AC-21     | PASS                 | Deterministic sorting tests + source code-unit comparator.                                                                                |
| AC-22     | PASS                 | Provenance dedup tests + independent verification.                                                                                        |
| AC-23     | PASS                 | Identical duplicate test.                                                                                                                 |
| AC-24     | PASS                 | Conflicting duplicate test.                                                                                                               |
| AC-25     | PASS                 | File-vs-directory tests both orders + independent prefix/non-ancestor check.                                                              |
| AC-26     | PASS                 | Existing identical skip test + independent permissions/inode check.                                                                       |
| AC-27     | PASS                 | Existing different rejection test + invalid UTF-8 independent check.                                                                      |
| AC-28     | PASS                 | Missing/file/symlink target tests; deleted target checked independently.                                                                  |
| AC-29     | PASS                 | Unsafe lexical destination matrix tests + independent executor matrix.                                                                    |
| AC-30     | PASS                 | Destination/parent symlink tests + dangling symlink independent check.                                                                    |
| AC-31     | PASS                 | Non-directory parent test + FIFO/parent probes.                                                                                           |
| AC-32     | PASS                 | Snapshot-before/after planning test + independent empty-dir check.                                                                        |
| AC-33     | PASS                 | Frozen plan/operations/packIds test; resolver input unchanged.                                                                            |
| AC-34     | PASS                 | Forged plan matrix test + independent forged SKIP/CREATE checks.                                                                          |
| AC-35     | PASS                 | New file creation test + package isolated execution.                                                                                      |
| AC-36     | PASS                 | Nested directory creation test.                                                                                                           |
| AC-37     | PASS                 | Existing identical skip test; inode/mode/mtime preserved.                                                                                 |
| AC-38     | PASS                 | Exclusive `wx` source inspection + existing-file protection tests.                                                                        |
| AC-39     | PASS                 | Destination change tests + independent CREATE/SKIP/target-deleted checks.                                                                 |
| AC-40     | PASS                 | Preflight/revalidation source review + parent symlink/non-dir probes.                                                                     |
| AC-41     | PASS                 | Rollback test + independent nested rollback check; write-after-open path inspected only.                                                  |
| AC-42     | PASS                 | Pre-existing files/directories and skipped file preservation tests.                                                                       |
| AC-43     | PASS (inspection)    | `INCOMPLETE` reporting and rollback error capture implemented; no direct test/live injection.                                             |
| AC-44     | PASS                 | Structured `created`/`skipped`/`createdDirectories` result tests + sorted output inspection.                                              |
| AC-45     | PASS                 | Error classes/codes/messages/details inspected; secret omission probe.                                                                    |
| AC-46     | PASS                 | Template/installation architecture docs document symlink policy, TOCTOU, rollback limits, platform limitations.                           |
| AC-47     | PASS                 | CLI integration suite (37 tests) + independent CLI selector runs; `installationImplemented: false`.                                       |
| AC-48     | PASS                 | 91 baseline regression tests pass (158 total minus 67 new).                                                                               |
| AC-49     | PASS                 | 67 new renderer/locator/planner/executor tests pass.                                                                                      |
| AC-50     | PASS                 | Tarball includes compiled renderer, locator, planner, executor, path safety, errors, declarations, resolver/registry, CLI, core manifest. |
| AC-51     | PASS                 | Offline isolated install + installed API render/plan/execute/collision/rejection checks.                                                  |
| AC-52     | PASS                 | build/typecheck/lint/format:check all exit 0.                                                                                             |
| AC-53     | PASS                 | `uv run mkdocs build --strict` exit 0 after adding audit nav entry.                                                                       |
| AC-54     | PASS                 | Requirements/tasks/architecture/README/CHANGELOG/roadmap docs and local evidence present; audit artifacts added.                          |
| AC-55     | PASS                 | No ownership tracking, persistent manifests, overwrite/update/remove, or CLI installation integration in source or package.               |

## 23. Evidence integrity

- `docs/evidence/AIK-004/environment.json`, `commands.log`, `test-results.json`,
  `acceptance-results.json` exist and are consistent with observed 158/91/67
  counts and component counts.
- Existing evidence files were not altered. Historical AIK-000 through AIK-003
  evidence preserved.
- Audit artifacts added:
  `docs/audits/AIK-004-audit.md`,
  `docs/evidence/AIK-004/audit-results.json`,
  `docs/evidence/AIK-004/audit-commands.log`.
- Audit-results JSON is durable, sanitized (repository-relative references, no
  absolute machine paths beyond generic `/tmp` commands in transient log).
- Transient audit command log is local-only per evidence policy.
- No `git` command was executed; repository tracking was not inspected.

## 24. Platform and verification limitations

- Linux host, Node.js 22.x, pnpm 10.6.5. macOS/Windows and case-insensitive or
  normalization-sensitive filesystems were not executed.
- Local evidence cannot prove remote CI, npm publication, or human acceptance.
- Rollback failure injection after file creation and during rollback removal
  was verified by source inspection only.
- No claim of race-free ancestor traversal or crash recovery; the trust model
  assumes a trusted project directory without hostile concurrent mutation.

## 25. Executable human validation commands

Run from the repository root after `pnpm build`. Uses only isolated temp
directories and actual compiled signatures. Does not modify repository files.

```bash
node --input-type=module <<'EOF'
import { renderTemplate } from './dist/src/templates/index.js';
import { loadPackRegistry } from './dist/src/packs/loader.js';
import { resolvePacks } from './dist/src/packs/resolver.js';
import { planInstallation } from './dist/src/installation/planner.js';
import { executeInstallation } from './dist/src/installation/executor.js';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const show = (label, ok, detail = '') => console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ' :: ' + detail : ''}`);
const expectErr = async (label, fn, code) => {
  try { await fn(); show(label, false, 'no error'); }
  catch (e) { show(label, e instanceof Error && e.code === code, e.code); }
};

// 1. Template rendering
show('render', renderTemplate('Hello {{project.name}} v{{project.version}}', { project: { name: 'AI Kit', version: '0.1.0' } }) === 'Hello AI Kit v0.1.0');

// 2. Invalid expression + missing variable
await expectErr('missing variable', () => Promise.resolve(renderTemplate('{{missing}}', {})), 'MISSING_TEMPLATE_VARIABLE');
await expectErr('invalid expression', () => Promise.resolve(renderTemplate('{{a + b}}', {})), 'INVALID_TEMPLATE');

// Shared synthetic pack root + project
const packRoot = await mkdtemp(join(tmpdir(), 'aik-val-pack-'));
const project = await mkdtemp(join(tmpdir(), 'aik-val-proj-'));
const writePack = async (type, slug, files, dependencies = []) => {
  const category = type === 'core' ? 'core' : `${type}s`;
  const dir = type === 'core' ? join(packRoot, category) : join(packRoot, category, slug);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'pack.json'), JSON.stringify({
    schemaVersion: 1, id: `${type}/${slug}`, type, name: slug, version: '1.0.0',
    description: 'human validation', aliases: [], dependencies, conflicts: [],
    files: files.map(({ source, destination }) => ({ source, destination })),
  }));
  for (const { source, content } of files) {
    const p = join(dir, source);
    await mkdir(join(p, '..'), { recursive: true });
    await writeFile(p, content);
  }
};
const planOf = async (requested, target = project, context = { project: { name: 'Audit' } }) => {
  const registry = await loadPackRegistry(packRoot);
  return planInstallation(resolvePacks(registry, requested), { packRoot, target, context });
};

await writePack('core', 'base', [{ source: 'templates/base.md', destination: '.opencode/base.md', content: 'For {{project.name}}' }]);
await writePack('language', 'go', [{ source: 'templates/go.md', destination: '.opencode/go.md', content: 'Go' }], ['core/base']);

// 3. Source location + 4. Dry-run without writes
const plan = await planOf(['language/go']);
show('dry-run plan', plan.operations.length === 2 && plan.operations[0].packIds.includes('core/base'));
const { readdir } = await import('node:fs/promises');
show('dry-run no writes', (await readdir(project)).length === 0);

// 5. Successful nested installation
const result = await executeInstallation(plan);
show('execute nested', result.created.length === 2 && result.createdDirectories.includes('.opencode'));
show('rendered content', (await readFile(join(project, '.opencode/base.md'), 'utf8')) === 'For Audit');

// 6. Identical existing-file preservation (fresh project)
const p2 = await mkdtemp(join(tmpdir(), 'aik-val-p2-'));
await writeFile(join(p2, '.opencode-placeholder'), 'x');
const p2pack = await mkdtemp(join(tmpdir(), 'aik-val-pack2-'));
await mkdir(join(p2pack, 'core'), { recursive: true });
await writeFile(join(p2pack, 'core', 'pack.json'), JSON.stringify({
  schemaVersion: 1, id: 'core/base', type: 'core', name: 'Core', version: '1.0.0', description: 'v',
  aliases: [], dependencies: [], conflicts: [], files: [{ source: 'a.md', destination: 'a.md' }],
}));
await writeFile(join(p2pack, 'core', 'a.md'), 'same');
await writeFile(join(p2, 'a.md'), 'same');
const plan2 = await planInstallation(resolvePacks(await loadPackRegistry(p2pack), ['core/base']), { packRoot: p2pack, target: p2, context: {} });
show('skip identical', plan2.operations[0].action === 'SKIP_IDENTICAL');
const r2 = await executeInstallation(plan2);
show('skip result', r2.skipped.includes('a.md') && (await readFile(join(p2, 'a.md'), 'utf8')) === 'same');

// 7. Different existing-file rejection
const p3 = await mkdtemp(join(tmpdir(), 'aik-val-p3-'));
await writeFile(join(p3, 'a.md'), 'different');
await expectErr('reject existing different', async () => planInstallation(resolvePacks(await loadPackRegistry(p2pack), ['core/base']), { packRoot: p2pack, target: p3, context: {} }), 'DESTINATION_EXISTS');
show('different untouched', (await readFile(join(p3, 'a.md'), 'utf8')) === 'different');

// 8/9/10. Dedup, conflict, file-vs-dir collision
const buildPack = async (root, type, slug, files, deps = []) => {
  const category = type === 'core' ? 'core' : `${type}s`;
  const d = type === 'core' ? join(root, category) : join(root, category, slug);
  await mkdir(d, { recursive: true });
  await writeFile(join(d, 'pack.json'), JSON.stringify({
    schemaVersion: 1, id: `${type}/${slug}`, type, name: slug, version: '1.0.0', description: 'v',
    aliases: [], dependencies: deps, conflicts: [], files: files.map(({ source, destination }) => ({ source, destination })),
  }));
  for (const f of files) { const p = join(d, f.source); await mkdir(join(p, '..'), { recursive: true }); await writeFile(p, f.content); }
};
const proj4 = await mkdtemp(join(tmpdir(), 'aik-val-proj4-'));
const dupRoot = await mkdtemp(join(tmpdir(), 'aik-val-dup-'));
await buildPack(dupRoot, 'core', 'base', [{ source: 'a.md', destination: 'shared.md', content: 'Same' }]);
await buildPack(dupRoot, 'language', 'go', [{ source: 'b.md', destination: 'shared.md', content: 'Same' }], ['core/base']);
const dupPlan = await planInstallation(resolvePacks(await loadPackRegistry(dupRoot), ['language/go']), { packRoot: dupRoot, target: proj4, context: {} });
show('dedup identical', dupPlan.operations.length === 1 && dupPlan.operations[0].packIds.join(',') === 'core/base,language/go');

const confRoot = await mkdtemp(join(tmpdir(), 'aik-val-conf-'));
await buildPack(confRoot, 'core', 'base', [{ source: 'a.md', destination: 'shared.md', content: 'One' }]);
await buildPack(confRoot, 'language', 'go', [{ source: 'b.md', destination: 'shared.md', content: 'Two' }], ['core/base']);
await expectErr('conflict rejected', async () => planInstallation(resolvePacks(await loadPackRegistry(confRoot), ['language/go']), { packRoot: confRoot, target: proj4, context: {} }), 'DESTINATION_COLLISION');

const fvdRoot = await mkdtemp(join(tmpdir(), 'aik-val-fvd-'));
await buildPack(fvdRoot, 'core', 'base', [
  { source: 'b.md', destination: '.opencode/agents/reviewer.md', content: 'child' },
  { source: 'a.md', destination: '.opencode/agents', content: 'file' },
]);
await expectErr('file-vs-dir rejected', async () => planInstallation(resolvePacks(await loadPackRegistry(fvdRoot), ['core/base']), { packRoot: fvdRoot, target: proj4, context: {} }), 'DESTINATION_COLLISION');

// 11. Symbolic-link rejection
const proj11 = await mkdtemp(join(tmpdir(), 'aik-val-p11-'));
await symlink('/etc/hosts', join(proj11, 'link.md'));
await expectErr('symlink destination rejected', () => executeInstallation({ targetRoot: proj11, operations: [{ destination: 'link.md', content: 'x', packIds: ['core/base'], action: 'CREATE' }] }), 'UNSAFE_PATH');

// 12. Destination changes after planning
const proj12 = await mkdtemp(join(tmpdir(), 'aik-val-p12-'));
await writeFile(join(proj12, 'new.md'), 'appeared');
await expectErr('destination appeared', () => executeInstallation({ targetRoot: proj12, operations: [{ destination: 'new.md', content: 'planned', packIds: ['core/base'], action: 'CREATE' }] }), 'DESTINATION_CHANGED');
await expectErr('skip changed', async () => {
  await writeFile(join(proj12, 'skip.md'), 'changed');
  await executeInstallation({ targetRoot: proj12, operations: [{ destination: 'skip.md', content: 'planned', packIds: ['core/base'], action: 'SKIP_IDENTICAL' }] });
}, 'DESTINATION_CHANGED');

// 13. Forged plan rejection
await expectErr('forged plan', () => executeInstallation({ targetRoot: proj12, operations: [{ destination: '../escape.md', content: 'x', packIds: ['core/base'], action: 'CREATE' }] }), 'INVALID_INSTALLATION_PLAN');
await expectErr('forged action', () => executeInstallation({ targetRoot: proj12, operations: [{ destination: 'ok.md', content: 'x', packIds: ['core/base'], action: 'OVERWRITE' }] }), 'INVALID_INSTALLATION_PLAN');

// 14. Recoverable failure and rollback
const proj14 = await mkdtemp(join(tmpdir(), 'aik-val-p14-'));
const longFail = 'x'.repeat(300) + '.txt';
try {
  await executeInstallation({
    targetRoot: proj14,
    operations: [
      { destination: 'nested/created.txt', content: 'first', packIds: ['core/base'], action: 'CREATE' },
      { destination: longFail, content: 'fail', packIds: ['core/base'], action: 'CREATE' },
    ],
  });
  show('rollback', false);
} catch (e) {
  const { lstat } = await import('node:fs/promises');
  const gone = await lstat(join(proj14, 'nested')).then(() => false).catch(() => true);
  show('rollback', e.code === 'INSTALLATION_FAILED' && e.rollbackStatus === 'COMPLETE' && gone, `${e.code}/${e.rollbackStatus}`);
}

// 15. Preservation of pre-existing resources
const proj15 = await mkdtemp(join(tmpdir(), 'aik-val-p15-'));
await mkdir(join(proj15, 'pre-existing'));
await writeFile(join(proj15, 'pre-existing/keep.txt'), 'keep');
await writeFile(join(proj15, 'skipped.md'), 'keep-skip');
try {
  await executeInstallation({
    targetRoot: proj15,
    operations: [
      { destination: 'skipped.md', content: 'keep-skip', packIds: ['core/base'], action: 'SKIP_IDENTICAL' },
      { destination: 'new/x.txt', content: 'x', packIds: ['core/base'], action: 'CREATE' },
      { destination: longFail, content: 'fail', packIds: ['core/base'], action: 'CREATE' },
    ],
  });
} catch (e) {
  show('preserve pre-existing', e.rollbackStatus === 'COMPLETE'
    && (await readFile(join(proj15, 'pre-existing/keep.txt'), 'utf8')) === 'keep'
    && (await readFile(join(proj15, 'skipped.md'), 'utf8')) === 'keep-skip');
}
EOF
```
