# Changelog

## Unreleased

- Added explicit side-effect-free ESM package entry point with typed named
  exports.
- Preserved previously verified compiled package subpaths.

## 0.1.0 - 2026-12-22

- Added AIK-005 internal manifest validation, exact-byte hashing, ownership
  inspection, safe initial publication, and idempotent managed installation.

- Added AIK-004 deterministic template renderer, installation planner, and safe
  filesystem executor with collision detection, exclusive creation, and
  best-effort rollback.
- Added AIK-003 deterministic, cycle-checked, conflict-aware pack dependency
  resolution with immutable plans and structured diagnostics.
- Added AIK-002 strict pack manifests, bundled core metadata, filesystem
  discovery, and immutable in-memory registry.
- Added AIK-001 CLI argument parsing, normalization, JSON output, and package
  executable metadata.
- Established AIK-000 project foundation.
- Added development, documentation, and CI tooling.
- Documented planned architecture, scope, and requirements.
