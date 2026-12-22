# AIK-000.REAUDIT.1 — Targeted Remediation Audit

## Verdict

**REAUDIT_FAIL**

DEF-001, DEF-002, and DEF-003 are independently resolved. Local regression
gates pass. The audit fails because the repository ignores all evidence under
`docs/evidence/`, so a fresh clone retains no structured acceptance evidence.
This is a new persistence defect, not a remediation defect.

Remote GitHub Actions execution was not performed. AC-16 and AC-20 remain
pending human validation.

## Defect verification

### DEF-001 — Resolved

Independent execution used installed Vitest 3.0.5.

| Metric           | Result | Meaning                               |
| ---------------- | -----: | ------------------------------------- |
| Test files       |      1 | Vitest-discovered test file           |
| Describe suites  |      1 | `AIK-000 foundation` suite            |
| JSON suite nodes |      2 | Vitest JSON reporter suite-node count |
| Test cases       |      1 | Individual test case                  |
| Passed           |      1 | Individual test case                  |
| Failed           |      0 | Individual test cases                 |
| Skipped          |      0 | Individual test cases                 |

The text reporter's `Test Files` count and JSON reporter's suite-node count
measure different objects. Historical evidence remains unchanged. Corrected
evidence matches fresh execution. The original foundation test remains present.
No test source was added or changed.

### DEF-002 — Resolved

The workflow uses `fetch-depth: 0`, quotes event-derived variables, and grants
only `contents: read`. Its actual shell block was executed in isolated Git
repositories.

| Fixture                                | Exit code | Observed behavior             |
| -------------------------------------- | --------: | ----------------------------- |
| Valid push range                       |         0 | Accepted                      |
| Invalid push range                     |         2 | Rejected trailing whitespace  |
| Invalid pull request range             |         2 | Rejected trailing whitespace  |
| Valid root commit                      |         0 | Accepted                      |
| Invalid root commit                    |         2 | Rejected trailing whitespace  |
| Unavailable PR base                    |       128 | Explicit Git error; no bypass |
| Shallow checkout with unavailable base |       128 | Explicit Git error; no bypass |

The three event paths are present: working-tree-independent push range,
pull-request base-to-head range, and root-commit handling. Remote execution
remains **NOT_VERIFIED**.

### DEF-003 — Resolved for existing pages

`mkdocs.yml` includes the historical audit, defect register, and remediation
task. `uv run mkdocs build --strict` exits 0 without diagnostics for those
pages before this new audit page exists.

This new page is intentionally not added to navigation because this audit must
not modify `mkdocs.yml`. A post-artifact strict build therefore reports this
page as unlisted. That diagnostic is introduced by this audit artifact and is
separate from resolved DEF-003.

## Documentation validation

The required strict build passed before this page was created. The new page
requires a future navigation addition:

```text
Audits:
  - AIK-000.REAUDIT.1 Targeted Remediation Audit:
      audits/AIK-000-reaudit-1.md
```

No navigation or acceptance criterion was changed during this audit.

## Remediation acceptance

| Criterion | Status | Independent result                                   |
| --------- | ------ | ---------------------------------------------------- |
| FIX-AC-01 | PASS   | DEF-001 terminology cause confirmed                  |
| FIX-AC-02 | PASS   | Fresh JSON and text counts agree by meaning          |
| FIX-AC-03 | PASS   | Existing foundation test passes                      |
| FIX-AC-04 | PASS   | Workflow checks introduced-change whitespace         |
| FIX-AC-05 | PASS   | Push, PR, and root fixtures produce expected results |
| FIX-AC-06 | PASS   | Required pages are navigated                         |
| FIX-AC-07 | PASS   | Strict build passes before new artifact              |
| FIX-AC-08 | PASS   | Regression commands pass                             |
| FIX-AC-09 | PASS   | Historical evidence files were not modified          |
| FIX-AC-10 | PASS   | AC-01 through AC-20 independently reconciled below   |
| FIX-AC-11 | PASS   | No implementation files changed during this audit    |
| FIX-AC-12 | PASS   | No commit or push performed                          |

## Original acceptance reconciliation

| Criterion | Status                   | Independent observation                                                |
| --------- | ------------------------ | ---------------------------------------------------------------------- |
| AC-01     | PASS                     | Foundation structure remains present                                   |
| AC-02     | PASS                     | TypeScript strict configuration and typecheck pass                     |
| AC-03     | PASS                     | Frozen pnpm install succeeds                                           |
| AC-04     | PASS                     | Node.js `>=22.0.0` remains declared                                    |
| AC-05     | PASS                     | Build, typecheck, lint, format, and test pass                          |
| AC-06     | PASS                     | One foundation smoke test passes                                       |
| AC-07     | PASS                     | Strict MkDocs build passes before this unlisted artifact               |
| AC-08     | PASS                     | Vision and scope remain documented                                     |
| AC-09     | PASS                     | Architecture and pack strategy remain documented                       |
| AC-10     | PASS                     | Roadmap remains documented                                             |
| AC-11     | PASS                     | ADR-001 remains present                                                |
| AC-12     | PASS                     | AGENTS.md policies remain present                                      |
| AC-13     | PASS                     | Required templates remain present                                      |
| AC-14     | PASS                     | CI configuration satisfies approved configuration criterion            |
| AC-15     | PASS                     | No functional CLI or pack installer found                              |
| AC-16     | HUMAN_VALIDATION_PENDING | Global OpenCode configuration history unavailable                      |
| AC-17     | PASS                     | No secret or machine-specific path is committed                        |
| AC-18     | FAIL                     | Evidence exists locally but repository policy ignores all evidence     |
| AC-19     | PASS                     | Inspected documentation remains English-only                           |
| AC-20     | HUMAN_VALIDATION_PENDING | Local session made no commit or push; history needs human confirmation |

### AC-14 reconciliation

The original approved criterion requires GitHub Actions CI configuration. The
workflow exists, uses least privilege, and includes required validation steps.
Therefore AC-14 is **PASS**.

Local fixture execution validates workflow logic only. Remote GitHub Actions
execution is **NOT_VERIFIED**, not an AC-14 configuration failure.

## Evidence persistence inspection

`git check-ignore` reports all requested evidence names ignored by
`docs/evidence/`. `git ls-files docs/evidence` reports no tracked evidence
files. A fresh clone therefore retains none of the current structured
acceptance evidence.

Current local evidence includes machine-specific paths in historical
`docs/evidence/AIK-000/test-results.json`. No secret values were found in the
inspected evidence. Current evidence is ignored, not committed.

This violates the approved evidence-preservation intent and causes AC-18 to
FAIL. It is a new defect:

**NEW-001 — HIGH — Evidence persistence gap.** The broad ignore rule prevents
fresh clones from retaining acceptance evidence. The minimal recommendation is
to track sanitized structured evidence (`*.json`) required by AIK-000, while
ignoring transient command logs and environment captures by default. Remove
machine-specific absolute paths before tracking. This recommendation was not
implemented.

## Regression validation

| Command                        | Exit code |
| ------------------------------ | --------: |
| `pnpm build`                   |         0 |
| `pnpm typecheck`               |         0 |
| `pnpm lint`                    |         0 |
| `pnpm format:check`            |         0 |
| `pnpm test`                    |         0 |
| `uv run mkdocs build --strict` |         0 |
| `git diff --check`             |         0 |

No unrelated implementation changes were introduced by AIK-000.FIX.1. The
working tree was clean before this audit. No commit or push was performed.

## Limitations and required human validation

- Remote GitHub Actions execution is not verified.
- Global OpenCode configuration history is unavailable.
- Local Git state cannot prove historical remote push authorization.
- Human validation remains required for scope, architecture, documentation,
  repository safety, AC-16, and AC-20.
- Navigation for this new audit page requires a later approved documentation
  change.

## Files created

- `docs/audits/AIK-000-reaudit-1.md`
- `docs/evidence/AIK-000.REAUDIT.1/audit-results.json`
- `docs/evidence/AIK-000.REAUDIT.1/commands.log`

No AIK-001 work was performed.
