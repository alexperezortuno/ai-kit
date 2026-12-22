# Pack System

AIK-002 adds metadata discovery without dependency resolution or installation.

## Manifest

`pack.json` is a strict Zod schema with `schemaVersion: 1`, canonical `id`,
one of eight pack types, nonempty metadata, unique aliases, canonical
dependencies and conflicts, and portable source/destination file mappings.
`PackManifest` is inferred from this runtime schema.

Valid identifier: `language/go`. Invalid identifiers include `Language/go`,
`language/go/extra`, and `framework/go` when `type` is `language`.

Valid version: `1.2.3-beta.1+build.4`. Semantic Versioning 2.0.0 validation
uses a local regular expression. Version ranges and resolution are deferred.

Valid mapping:

```json
{
  "source": "templates/example.md",
  "destination": ".opencode/skills/example/SKILL.md"
}
```

Absolute paths, backslashes, dot segments, traversal, control characters,
duplicate destinations, and template or glob syntax are not interpreted.

## Layout and discovery

Bundled resources use explicit category mapping:

```text
packs/core/base/pack.json
packs/languages/go/pack.json
packs/frameworks/angular/pack.json
```

Only supported category directories are scanned. Discovery sorts entries,
rejects malformed or invalid manifests, identity mismatches, duplicate IDs,
and symbolic links. Missing optional categories are valid. Bundled discovery
requires `core/base`; an explicit test root may be empty.

## Registry

`InMemoryPackRegistry` provides canonical `get`, `has`, sorted `list`, and
typed `findByAlias` lookup. Canonical slugs are available through typed lookup.
Aliases may repeat across categories, but collide within one type when they
match another alias or canonical slug. Returned manifests are deeply frozen.

## Boundaries

Lexical path validation does not prove safe filesystem containment during
installation. Source existence, destination containment, copying, rendering,
dependency resolution, conflict evaluation, and project modification belong
to later requirements.
