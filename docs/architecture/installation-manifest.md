# Installation Manifest

AIK-005 stores project metadata at `.ai-kit/manifest.json`. The metadata
directory and manifest must be regular filesystem objects. Missing metadata is
valid during read-only inspection; inspection and planning never create it.

Schema version `1` is strict and has no migration path. Packs are sorted by
canonical ID. Files are sorted by portable target-relative path. Provenance
arrays are sorted. JSON uses two-space indentation, UTF-8, no BOM, and one
final newline.

Hashes use SHA-256 over exact bytes. Generated content uses its exact UTF-8
encoding. Existing files are hashed without decoding, preserving BOM,
line-ending, Unicode, and invalid-byte differences.

Manifest entries distinguish files created by AI Kit (`managed`) from matching
pre-existing files (`external`). Matching bytes never promote external
ownership. Missing, modified, and unsafe recorded files are reported without
repair.

`.ai-kit` is reserved for internal metadata. Pack destinations inside that
namespace are rejected. Hard-link publication prevents overwriting an
unexpected manifest. Schema authentication, migration, replacement, locks,
and crash recovery are deferred.
