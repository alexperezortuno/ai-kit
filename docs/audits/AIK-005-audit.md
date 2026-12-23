# AIK-005 Independent Technical Audit

## 1. Verdict

**REMEDIATION_REQUIRED**

AIK-005 is not ready for owner acceptance. Core installation, manifest,
publication, rollback, package, and CLI paths pass current checks. Two HIGH
defects remain in forged managed-plan validation.

Owner acceptance remains pending. This audit does not mark AIK-005 accepted.

## 2. Executive summary

### Confirmed defects

- **AIK-005-DEF-002 — HIGH:** `executeManagedInstallation` accepts a forged
  `noOp` plan after a recorded managed file changes.
- **AIK-005-DEF-003 — HIGH:** First-install execution does not bind candidate
  pack metadata or candidate file coverage to the resolution and operations.
  A forged plan published version `9.9.9` and omitted an installed file.

### Validation result

- Required local gates passed.
- Full suite: **191/191**, 13 files.
- Failure injection: **12/12**, `TEST-M01` through `TEST-M12`.
- Installed package root, supported subpaths, TypeScript declarations,
  managed installation, registry loading, and CLI passed.
- Independent probes passed schema, deterministic serialization, raw-byte
  hashing, ownership, idempotency, and metadata safety checks.
- Forged-plan probes confirmed both defects above.

## 3. Architecture assessment

AIK-005 reuses `ResolutionPlan`, AIK-004 rendering, planning, path safety,
executor, and rollback. No second installation engine or unauthorized
dependency exists. Manifest persistence remains separate from pack metadata.
The public root exports named APIs and does not import CLI initialization.
No AIK-006 functionality was found.

The accepted AIK-004 executor contract remains compatible. Managed execution
adds coordination through `executeInstallationWithCommit`; rollback remains
inside the AIK-004 executor.

## 4. Manifest schema assessment

`src/manifest/schema.ts` uses strict Zod objects, literal schema version `1`,
canonical pack IDs, SemVer validation, duplicate detection, portable paths,
reserved metadata rejection, collisions, ownership enums, provenance checks,
unknown references, self-reference rejection, and cycle detection.

`validateInstallationManifest` clones input and freezes returned objects.
`serializeInstallationManifest` sorts packs, files, and provenance using
locale-independent code-unit comparison, emits two-space JSON and one newline.

Runtime probes confirmed unknown fields reject. Empty manifests, Unicode paths,
and reordered declarations serialize deterministically. Historical ownership
cannot be proven cryptographically; local metadata is trusted as documented.

## 5. Hashing assessment

`sha256File` hashes `readFile` bytes directly. Independent Node `crypto`
digests matched for BOM, invalid UTF-8, and newline-sensitive bytes.
Generated UTF-8 content uses the same bytes used for installation.
Digests are lowercase hexadecimal SHA-256.

## 6. Ownership assessment

First-created files receive `managed` ownership. Identical pre-existing files
receive `external` ownership. Existing ownership is retained on equivalent
reinstallation. Modified and missing managed or external files are rejected.
No automatic adoption, repair, overwrite, or ownership promotion was found.

The forged candidate defect can still falsify first-install metadata. It does
not authenticate local manifests.

## 7. Idempotency assessment

Normal first installation returns `INSTALLED` with `manifestWritten: true`.
Equivalent reinstallation returns `NO_OP` with `manifestWritten: false`.
Manifest and file bytes, ownership, and existing file identity remain stable
in tests and independent package probes.

**FAIL:** A forged no-op plan bypasses file inspection after planning. See
DEF-002.

## 8. Manifest publication assessment

Publication creates a unique temporary file inside `.ai-kit`, writes and
closes it, then uses same-directory hard-link no-replace publication.
Temporary cleanup is reported separately. Existing manifests and unrelated
metadata resources remain protected in tested paths.

Publication is not a full filesystem transaction. Crash recovery, locks, and
hostile concurrent replacement remain documented limitations.

## 9. Publication commit-point assessment

The successful hard link is the commit point. Pre-commit publication failures
trigger executor compensation. Post-publication temporary cleanup failure
returns `INSTALLED` with a diagnostic and does not remove installed files.
Primary errors survive secondary cleanup failures.

`TEST-M01` through `TEST-M12` use real temporary filesystem resources and
assert actual residual state. Source and test review found no recursive
production rollback deletion.

## 10. Compensation and rollback assessment

Created files are tracked before stat completion. Created directories are
tracked after creation. Rollback uses reverse order, identity checks, content
checks for complete files, and preserves uncertain or changed resources.
`INCOMPLETE`, `remainingResources`, and `rollbackErrors` are reported.
Independent invocation state is isolated.

The existing AIK-004 executor failure suite also passed 9/9 focused cases.

## 11. TEST-M01 through TEST-M12

| Test     | Result | Runtime finding                                                   |
| -------- | ------ | ----------------------------------------------------------------- |
| TEST-M01 | PASS   | Destination write failure leaves no manifest and compensates file |
| TEST-M02 | PASS   | Temporary metadata creation failure compensates file              |
| TEST-M03 | PASS   | Temporary metadata write failure compensates file                 |
| TEST-M04 | PASS   | Temporary metadata close failure compensates file                 |
| TEST-M05 | PASS   | Publication failure compensates file                              |
| TEST-M06 | PASS   | Unexpected manifest returns `MANIFEST_CHANGED`                    |
| TEST-M07 | PASS   | File compensation failure reports incomplete rollback             |
| TEST-M08 | PASS   | Directory compensation failure reports incomplete rollback        |
| TEST-M09 | PASS   | Metadata cleanup failure preserves primary error                  |
| TEST-M10 | PASS   | Post-publication cleanup failure preserves committed install      |
| TEST-M11 | PASS   | Primary installation failure survives cleanup failure             |
| TEST-M12 | PASS   | Later independent installation succeeds                           |

Focused command collected 12 passed tests. Mocks delegate to real filesystem
operations outside selected failures and reset after each test.

## 12. Public API assessment

`src/index.ts` exposes explicit named exports for pack, resolver, renderer,
installation, manifest, hashing, and structured error APIs. It does not expose
CLI initialization, rollback internals, resource identities, or test helpers.
Root import has no output, registry load, filesystem write, or installation
side effect.

`package.json` declares root ESM, declarations, explicit exports, CLI binary,
and the three historical compiled subpaths. No CommonJS export was added.
Documentation matches observed exports.

## 13. DEF-001 disposition

**AIK-005-DEF-001 remains corrected.** Installed root import, named exports,
error identity, TypeScript resolution, side-effect-free import, and historical
subpaths passed. Historical pre-correction evidence remains unchanged.

## 14. Installed-package verification

An archive was built with `pnpm pack` and installed offline into
`/tmp/opencode/aik005-consumer`, outside this repository. Validation used only
installed package files.

Passed:

- Root package import.
- `dist/src/index.js`.
- `dist/src/installation/managed-executor.js`.
- `dist/src/packs/loader.js`.
- TypeScript consumer typecheck using installed declarations.
- First installation, manifest, external registry loading, and equivalent
  `NO_OP`.
- Modified managed file rejection.
- Bundled-style registry loading from an independent fixture.
- Installed CLI JSON compatibility.

The first typecheck attempt failed because the temporary consumer had no local
TypeScript binary and was CommonJS by default. The corrected `.mts` consumer
passed using the project compiler against installed declarations.

## 15. CLI compatibility

Compiled CLI tests passed 37/37. Installed CLI output included:

```json
{
  "status": "parsed",
  "installationImplemented": false,
  "languages": ["go"],
  "frameworks": [],
  "databases": [],
  "runtime": "opencode",
  "provider": null,
  "workflow": "simple",
  "skills": [],
  "target": ".",
  "dryRun": false
}
```

Selectors, unknown syntactically valid selectors, exit behavior, and no
installation side effects remain compatible.

## 16. Actual automated counts

| Command                                            | Result                    |
| -------------------------------------------------- | ------------------------- |
| `pnpm test`                                        | PASS, 191 tests, 13 files |
| `tests/managed-failure.test.ts --reporter=verbose` | PASS, 12 tests            |
| `tests/public-package.test.ts --reporter=verbose`  | PASS, 1 test              |
| Manifest/planner/executor focused suites           | PASS, 46 tests            |
| CLI integration focused suite                      | PASS, 37 tests            |
| `pnpm build`                                       | PASS                      |
| `pnpm typecheck`                                   | PASS                      |
| `pnpm lint`                                        | PASS                      |
| `pnpm format:check`                                | PASS                      |
| `uv sync --locked`                                 | PASS                      |
| `uv run mkdocs build --strict`                     | PASS                      |

Reported progression reconciles to 174 pre-AIK-005 tests, 16 initial AIK-005
tests, 12 failure tests included in those 16, one public-package test, and
191 current total. The historical 190 count excludes the FIX.1 test.

## 17. Behavioral coverage matrix summary

| Behavior                           | Implementation                   | Evidence                          | Status | Limitation                                |
| ---------------------------------- | -------------------------------- | --------------------------------- | ------ | ----------------------------------------- |
| Strict schema and ownership fields | `src/manifest/schema.ts`         | Manifest tests and probe          | PASS   | Historical ownership is not authenticated |
| Deterministic serialization        | `src/manifest/schema.ts`         | Manifest test and probe           | PASS   | Approved criterion text absent            |
| Exact-byte hashing                 | `src/manifest/hashing.ts`        | Independent crypto probe          | PASS   | No remote platform coverage               |
| Safe manifest loading              | `src/manifest/store.ts`          | Source, tests, package probe      | PASS   | Full special-file matrix not automated    |
| Ownership classification           | `managed-planner.ts`             | Manifest tests and package probe  | PASS   | Forged initial candidate metadata defect  |
| Dry-run planning                   | `managed-planner.ts` and planner | Planner suite and source          | PASS   | Hostile concurrency out of scope          |
| First installation                 | `managed-executor.ts`            | Manifest, failure, package suites | PASS   | Forged candidate binding defect           |
| Equivalent NO_OP                   | `managed-executor.ts`            | Manifest and package suites       | FAIL   | Forged no-op bypasses file reinspection   |
| Publication commit point           | `store.ts`, executor             | TEST-M01–M12                      | PASS   | No crash recovery                         |
| Compensation and rollback          | `executor.ts`                    | Executor failure suites           | PASS   | Identity failure remains best effort      |
| Public package API                 | `src/index.ts`, `package.json`   | Installed consumer                | PASS   | No remote CI proof                        |
| CLI compatibility                  | `src/cli/program.ts`             | 37 tests and installed CLI        | PASS   | Human acceptance pending                  |

## 18. AC-01 through AC-62 reconciliation

The repository does not contain approved definitions for AIK-005 AC-01 through
AC-62. `docs/requirements/AIK-005.md` contains contracts but no numbered
criteria. Existing task and JSON files provide claimed statuses, not approved
criterion text. Therefore each criterion remains **NOT_VERIFIED** in this
independent audit rather than being assigned an invented meaning.

| Criteria            | Status       | Verification                                                     |
| ------------------- | ------------ | ---------------------------------------------------------------- |
| AC-01 through AC-62 | NOT_VERIFIED | DOCUMENTARY_EVIDENCE; approved criterion definitions unavailable |

Known behavior covered by this audit is reported in the matrix above. DEF-002
and DEF-003 may affect the reported criteria for execution revalidation,
idempotency, and metadata integrity, but exact criterion numbers cannot be
assigned without the approved definitions.

## 19. FIX-AC-01 through FIX-AC-10

| Criteria                    | Status | Verification                                               |
| --------------------------- | ------ | ---------------------------------------------------------- |
| FIX-AC-01 through FIX-AC-10 | PASS   | DOCUMENTARY_EVIDENCE, SOURCE_INSPECTION, INSTALLED_PACKAGE |

The correction is independently consistent with package metadata and observed
installed behavior. Owner acceptance remains pending.

## 20. PKG-01 through PKG-10

| Criteria              | Status | Verification      |
| --------------------- | ------ | ----------------- |
| PKG-01 through PKG-10 | PASS   | INSTALLED_PACKAGE |

The current package validation supersedes the historical package-name failure.
Historical `AIK-005.PKG.1` evidence remains preserved.

## 21. Confirmed defects

See `docs/audits/AIK-005-defect-register.md`.

| ID              | Severity | Summary                                                                            |
| --------------- | -------- | ---------------------------------------------------------------------------------- |
| AIK-005-DEF-002 | HIGH     | Forged no-op bypasses post-plan file-state validation                              |
| AIK-005-DEF-003 | HIGH     | Forged initial candidate metadata is not bound to resolution or operation coverage |

## 22. Coverage gaps

- Approved numbered AIK-005 criterion definitions are absent.
- No remote CI execution was performed.
- No crash-recovery or hostile-concurrency proof exists, consistent with scope.
- Full owner human validation remains pending.
- Some filesystem special-file and permission permutations rely on source
  inspection or inherited AIK-004 coverage.

## 23. Architectural risks

- Local manifests are trusted, not authenticated.
- Hard-link publication requires filesystem support.
- In-memory rollback cannot recover process crashes.
- Concurrent hostile mutation is outside the threat model.
- Public compiled subpaths remain compatibility surface despite root API guidance.

## 24. Documentation discrepancies

- `docs/tasks/AIK-005.md` claims numbered criteria and broad PASS ranges,
  but `docs/requirements/AIK-005.md` does not define AC-01 through AC-62.
- `docs/evidence/AIK-005/acceptance-results.json` claims AC-01 through AC-57
  PASS without criterion definitions and records package validation as
  unexecuted.
- This audit records current installed-package execution and does not rewrite
  historical evidence.

## 25. Verification limitations

Evidence uses repository-relative references and sanitized temporary paths.
Temporary probes and package consumers are local transient evidence.
Automated validation is not owner acceptance. No Git operation was executed.

## 26. Files created and modified

Created:

- `docs/audits/AIK-005-audit.md`
- `docs/evidence/AIK-005/audit-results.json`
- `docs/evidence/AIK-005/audit-commands.log`

Modified:

- `docs/audits/AIK-005-defect-register.md`
- `mkdocs.yml`

No production source, package configuration, or existing automated test was
modified.

## 27. Executable human validation

The reproducible owner script is `docs/audits/AIK-005-human-validation.mjs`.
Run it from the repository root after building:

```bash
pnpm build
node docs/audits/AIK-005-human-validation.mjs
```

The script uses one isolated temporary workspace, actual synthetic packs,
assertions, individual scenario output, nonzero failure exit, and cleanup
limited to its own workspace. It does not modify repository files or global
configuration. Owner execution is not claimed here.

For installed-package validation, run:

```bash
mkdir -p /tmp/opencode/aik005-owner-package /tmp/opencode/aik005-owner-consumer
pnpm pack --pack-destination /tmp/opencode/aik005-owner-package
cd /tmp/opencode/aik005-owner-consumer
pnpm init
pnpm add --offline /tmp/opencode/aik005-owner-package/*.tgz
node <owner-validation-script.mjs>
```

The installed-package script must use the same isolation and assertion rules.

## 28. Recommended next action

Remediate DEF-002 and DEF-003. Add focused regression tests without changing
approved scope. Re-run this audit, then request owner human validation.
