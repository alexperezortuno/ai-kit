# AIK-001 Defect Register

## AIK-001-DEF-001

| Field                 | Record                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Severity              | MEDIUM                                                                                                                                    |
| Status                | CLOSED by AIK-001.FIX.1; project-owner acceptance confirmed                                                                               |
| Affected criteria     | AC-11, AC-18                                                                                                                              |
| Original behavior     | `-l go -t first --target second` was accepted, selected `second`, and returned exit `0`.                                                  |
| Expected behavior     | Reject duplicate target, write error to stderr, leave stdout empty, return exit `2`.                                                      |
| Root cause            | `--target` used Commander default last-value assignment in `src/cli/program.ts`; no custom occurrence validator existed.                  |
| Correction            | Apply existing `rejectRepeated` setter to `--target`; Commander supplies one canonical property for aliases and supported value syntaxes. |
| Modified files        | `src/cli/program.ts`; `tests/cli-options.test.ts`; `tests/cli.integration.test.ts`; remediation docs and evidence.                        |
| Regression tests      | Compiled CLI parameterized duplicate, valid scalar, list, output, and isolation tests.                                                    |
| Historical validation | 3 test files and 53 cases passed; isolated package valid, duplicate, and repeatable-list checks passed.                                   |
| Historical evidence   | Original audit remains `FAIL`; original `AIK-001` evidence remains unchanged.                                                             |
| Final reconciliation  | 56/56 automated tests, 17/17 human regression tests, 23/23 remediation criteria, and 30/30 original criteria passed or were confirmed.    |
| Remaining limitations | Remote CI, GitHub distribution, and npm publication remain unverified; documented verification limitations were accepted by the owner.    |

The independent audit reported no additional implementation defects. AIK-002
and selector redesign remain out of scope.
