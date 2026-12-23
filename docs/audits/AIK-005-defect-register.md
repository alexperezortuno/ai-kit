# AIK-005 Defect Register

## AIK-005-DEF-001 — Missing package entry point

| Field           | Value                                                            |
| --------------- | ---------------------------------------------------------------- |
| Severity        | LOW                                                              |
| Status          | Corrected                                                        |
| Cause           | Package metadata declared no `main`, `types`, or `exports` entry |
| Correction      | Added explicit root metadata and named public re-exports         |
| Verification    | Isolated installed-package import and TypeScript consumer passed |
| Remaining stage | Independent audit and owner acceptance                           |

The original `AIK-005.PKG.1` result remains historical. It records the
pre-correction package-name import failure and is not rewritten.

## AIK-005-DEF-002 — Forged no-op plan bypasses file-state revalidation

| Field                | Value                                                                                                            |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Severity             | HIGH                                                                                                             |
| Status               | Corrected; owner acceptance pending                                                                              |
| Component            | `src/installation/managed-executor.ts:54-77`                                                                     |
| Violated requirement | Managed execution must revalidate recorded file state before returning `NO_OP`.                                  |
| Reproduction         | Install a managed file, modify it, then execute a forged plan with the original manifest and `noOp: true`.       |
| Observed             | Executor returns `NO_OP` and performs no `inspectManifestFiles` call.                                            |
| Impact               | A caller can obtain a false idempotency result after managed content changed.                                    |
| Correction           | Reinspect current manifest files before accepting any no-op plan, and reject modified, missing, or unsafe state. |
| Verification         | Focused regression and human validation pass.                                                                    |

## AIK-005-DEF-003 — Forged initial candidate manifest is not bound to resolution

| Field                | Value                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity             | HIGH                                                                                                                                            |
| Status               | Corrected; owner acceptance pending                                                                                                             |
| Component            | `src/installation/managed-executor.ts:84-137`                                                                                                   |
| Violated requirement | Candidate manifest pack metadata and file mappings must match actual resolution and installation operations.                                    |
| Reproduction         | Before first publication, forge candidate pack version to `9.9.9`, or remove generated file records while retaining the installation operation. |
| Observed             | Publication succeeds with false pack version, or installs `README.md` while publishing a manifest with zero file records.                       |
| Impact               | Persisted metadata can misstate installed pack identity and omit installed resources, breaking ownership and future safety decisions.           |
| Correction           | Bind execution to planner-issued plans, compare candidate packs with resolution, and require exact operation/file coverage.                     |
| Verification         | Focused coordinated-forgery regression and human validation pass.                                                                               |
