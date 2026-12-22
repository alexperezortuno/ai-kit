# AIK-000.FIX.1 Defect Register

This register records remediation of findings in
`docs/audits/AIK-000-audit.md` and `docs/audits/AIK-000-reaudit-1.md`.
Historical acceptance outcomes remain unchanged; durable evidence was sanitized
only where required by the evidence policy.

## DEF-001 — Test evidence inconsistency

- **Severity:** MEDIUM
- **Original finding:** Historical `test-results.json` reports two test suites,
  while current `pnpm test` reports one.
- **Confirmed root cause:** The historical JSON and current JSON reporter count
  two Vitest suite nodes, while the text reporter labels one discovered test
  file as `Test Files`. One test file contains one `describe` suite and one
  test case. No test file is missing, and no Vitest configuration excludes it.
- **Corrective action:** Re-run the installed Vitest 3.0.5 text and JSON
  reporters, then record file, suite-node, describe-suite, case, pass, fail,
  skip, and exit counts with their reporter meanings.
- **Modified files:** None in test sources. Added remediation evidence files.
- **Validation evidence:** `docs/evidence/AIK-000.FIX.1/test-results.json`,
  `docs/evidence/AIK-000.FIX.1/commands.log`.
- **Resolution status:** FIXED
- **Remaining limitations:** Historical reporter context cannot be reconstructed
  beyond preserved JSON and command logs.

## DEF-002 — Missing CI whitespace validation

- **Severity:** MEDIUM
- **Original finding:** `.github/workflows/ci.yml` omitted `git diff --check`.
- **Confirmed root cause:** The workflow had no whitespace-validation step.
- **Corrective action:** Added a fetch-depth-zero step that checks pull request
  base-to-head ranges, push before-to-head ranges, and root commits.
- **Modified files:** `.github/workflows/ci.yml`.
- **Validation evidence:** Positive and negative isolated Git fixture checks in
  `docs/evidence/AIK-000.FIX.1/commands.log`.
- **Resolution status:** FIXED
- **Remaining limitations:** Remote GitHub Actions execution was not performed.

## DEF-003 — MkDocs unlisted audit page

- **Severity:** LOW
- **Original finding:** `docs/audits/AIK-000-audit.md` was absent from MkDocs
  navigation.
- **Confirmed root cause:** `mkdocs.yml` had no Audits navigation section.
- **Corrective action:** Added Audits navigation for the historical audit and
  remediation defect register, plus the remediation task under Tasks.
- **Modified files:** `mkdocs.yml`; added this defect register and remediation
  task.
- **Validation evidence:** `uv run mkdocs build --strict` exited 0 without
  affected unlisted-page diagnostics.
- **Resolution status:** FIXED
- **Remaining limitations:** Human documentation acceptance remains pending.

## NEW-001 — Evidence persistence gap

- **Severity:** HIGH
- **Original finding:** `docs/evidence/` was ignored, so fresh clones retained no structured acceptance evidence.
- **Confirmed root cause:** A blanket `docs/evidence/` ignore rule blocked every evidence file, including approved structured JSON.
- **Corrective action:** Replaced the blanket rule with default-deny rules. Only five approved structured filenames are eligible for tracking. Transient logs, environment captures, raw output, arbitrary JSON, and local backups remain ignored.
- **Modified files:** `.gitignore`; `AGENTS.md`; `mkdocs.yml`; `docs/project/evidence-policy.md`; `docs/tasks/AIK-000.FIX.2.md`; this register; sanitized durable evidence files under `docs/evidence/`.
- **Validation evidence:** `docs/evidence/AIK-000.FIX.2/defect-results.json`; `docs/evidence/AIK-000.FIX.2/commands.log`; isolated fresh-clone fixture results.
- **Resolution status:** VERIFIED LOCALLY; actual project tracking remains pending authorized staging and commit.
- **Remaining limitations:** Local inspection cannot prove absence of all secrets. Remote CI execution, human acceptance, and actual repository persistence after commit remain unverified.
