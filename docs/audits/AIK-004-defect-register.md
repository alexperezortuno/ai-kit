# AIK-004 Defect Register

## AIK-004-DEF-001

| Field                 | Record                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Severity              | LOW                                                                                                                                      |
| Status                | CLOSED by AIK-004.FIX.1; remediation pass confirmed                                                                                      |
| Affected criteria     | AC-13, AC-15, AC-18                                                                                                                      |
| Original behavior     | `TextDecoder` default stripped UTF-8 BOM (`EF BB BF`), leading to BOM-less decoded strings and misclassification of BOM-prefixed files.  |
| Expected behavior     | Preserve UTF-8 BOM in source content and handle byte comparisons correctly.                                                              |
| Root cause            | `TextDecoder('utf-8', { fatal: true })` defaults to stripping BOM (`ignoreBOM: false`).                                                  |
| Correction            | Added `ignoreBOM: true` to `TextDecoder` options in `src/installation/source-locator.ts`.                                                |
| Modified files        | `src/installation/source-locator.ts`; `tests/source-locator.test.ts`; `tests/planner.test.ts`; remediation documentation and evidence.   |
| Regression tests      | New unit and integration tests covering BOM-prefixed source decoding, template rendering, installation, and `SKIP_IDENTICAL` comparison. |
| Historical validation | 165/165 automated tests passed; build, typecheck, lint, format, and strict MkDocs build passed cleanly.                                  |
| Historical evidence   | Original independent audit findings preserved; AIK-004 audit report unchanged.                                                           |
| Final reconciliation  | All acceptance criteria reconciled; FIX-AC-01 through FIX-AC-16 PASS.                                                                    |
| Remaining limitations | Host platform limitations and concurrent filesystem assumptions remain as documented.                                                    |

## AIK-004-DEF-002

| Field             | Record                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| Severity          | MEDIUM                                                                                                              |
| Status            | CLOSED by AIK-004.FIX.2; automated remediation pass                                                                 |
| Original behavior | A file created by exclusive `open(..., 'wx')` was not tracked when `FileHandle.stat()` failed.                      |
| Correction        | Track file immediately after successful creation with unverified identity. Verify identity before any safe cleanup. |
| Regression tests  | `TEST-01`, `TEST-08`, and `TEST-09` in `tests/executor-failure.test.ts`.                                            |
| Result            | Unresolved file remains on disk, appears in `remainingResources`, and produces `INCOMPLETE` rollback.               |

## AIK-004-DEF-003

| Field             | Record                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Severity          | MEDIUM                                                                                                                        |
| Status            | CLOSED by AIK-004.FIX.2; automated remediation pass                                                                           |
| Original behavior | A directory created by `mkdir` was not tracked when the following `lstat()` failed.                                           |
| Correction        | Track directory immediately after successful creation with unverified identity. Preserve it when identity verification fails. |
| Regression tests  | `TEST-02` and `TEST-08` in `tests/executor-failure.test.ts`.                                                                  |
| Result            | Unresolved directory appears in `remainingResources`; pre-existing directories remain unchanged.                              |

## AIK-004-DEF-004

| Field             | Record                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| Severity          | MEDIUM                                                                                                            |
| Status            | CLOSED by AIK-004.FIX.2; automated remediation pass                                                               |
| Original behavior | File-handle close failures were suppressed, allowing false installation success and replacing write failures.     |
| Correction        | Propagate close failure after successful write. Preserve write failure as primary when write and close both fail. |
| Regression tests  | `TEST-03`, `TEST-04`, and `TEST-05` in `tests/executor-failure.test.ts`.                                          |
| Result            | Installation fails, rollback runs, and primary and secondary diagnostics remain actionable.                       |

## AIK-004.FIX.1 verification discrepancy

The historical FIX.1 report remains unchanged. Its source-inspection claims for failure injection are superseded by this remediation record and are not runtime verification. FIX.2 adds executable failure-injection coverage for stat, lstat, write, close, unlink, and rmdir failures.
