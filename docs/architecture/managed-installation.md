# Managed Installation

Managed planning loads current metadata, validates ownership state, checks
reserved destinations, then delegates rendering and destination planning to
AIK-004. Planning performs no writes.

First installation records resolved pack versions, explicit selection,
dependency provenance, generated file hashes, and ownership. New files are
managed. Identical pre-existing files are external. A nonempty resolution with
no mappings still records packs. Empty initial resolution is a no-op.

Equivalent reinstallation checks recorded metadata and exact file hashes. It
returns `NO_OP` and preserves project files and manifest bytes. Pack changes,
mapping changes, rendered-content changes, missing files, modified files, and
unsafe paths require a later update or removal operation.

Execution revalidates caller plans, target paths, manifest state, operation
accounting, and final file hashes. AIK-004's tracked resources remain active
until metadata publication. Before publication failure, its rollback preserves
pre-existing and external resources. Successful no-replace publication is the
commit point. Temporary cleanup after that point cannot roll back installation.

The implementation does not claim full transactional atomicity. Power loss,
crash recovery, hostile concurrent replacement, persistent locks, and durable
journals remain unsupported.
