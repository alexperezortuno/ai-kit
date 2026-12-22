# Evidence Policy

## Durable evidence

Durable evidence is sanitized, structured JSON that supports reproducibility
after a fresh clone. Durable evidence must preserve requirement identifiers,
acceptance criteria, defect identifiers, verdicts, statuses, counts, exit
codes, observed results, limitations, tool versions, and relative references.

Only these basenames are approved for Git tracking:

- `acceptance-results.json`
- `acceptance-reconciliation.json`
- `defect-results.json`
- `audit-results.json`
- `test-results.json`

Approval applies by basename only when the file is outside local backup
directories. Actual tracking still requires authorized staging and commit.

## Transient evidence

Command logs, audit command logs, environment captures, raw reporter output,
coverage files, temporary files, and local backups are transient. Examples
include `commands.log`, `audit-commands.log`, `environment.json`, raw output,
and coverage artifacts. They remain ignored and may be retained locally.

## Sanitization and historical preservation

Inspect durable evidence before persistence. Remove machine-specific absolute
paths, private hostnames, credentials, tokens, and sensitive environment
values. Replace paths with repository-relative paths or explicit redaction
markers. Do not fabricate values or change historical outcomes.

Before sanitizing historical evidence, preserve original bytes in an ignored
local backup directory. Backup directories remain ignored even when contained
files use an approved durable basename. Record sanitized files and removed
categories without recording removed values.

## Generation and validation

Record actual commands, exit codes, observed results, and limitations in local
transient logs. Validate every durable file as JSON. Check references against
fresh-clone availability or identify them as local-only transient evidence.
Use isolated fixtures to validate ignore rules and fresh-clone persistence.
Do not use recursive or self-referential evidence hashes.

## Git tracking policy

Default deny applies under `docs/evidence/`. Only approved durable basenames
are eligible for tracking. Arbitrary JSON and all transient evidence remain
ignored. `git check-ignore` and `git ls-files` must distinguish eligibility
from current tracking.

## Limitations and human acceptance

Local evidence cannot prove remote CI execution, global configuration history,
absence of all secrets, or persistence in the actual project repository after
an authorized commit. Automated validation does not constitute human
acceptance. Human review must confirm scope, documentation, repository safety,
evidence interpretation, and the original acceptance criteria.
