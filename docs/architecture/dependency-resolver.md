# Dependency Resolver

AIK-003 adds pure in-memory dependency resolution between the pack registry and
future installation planning.

## Graph semantics

Each manifest is a graph node. A dependency edge points from dependent to
dependency. Resolver traversal starts only at requested canonical IDs, so
unreachable packs and cycles are ignored. Empty input returns an empty plan.
Shared dependencies are visited once.

The resolver sorts unique requested IDs and each dependency list with a
locale-independent comparison. It performs deterministic depth-first traversal
and appends a node after its dependencies. Therefore every dependency precedes
its dependents, without promising a globally smallest topological order.

## Provenance

`explicit` is true only for directly requested IDs. `requiredBy` lists unique
direct dependents that are also in the selected closure. A pack can be both
explicit and required by another pack.

Example synthetic manifests:

```text
framework/gin -> language/go -> core/base
```

The plan order is `core/base`, `language/go`, `framework/gin`.

For a diamond:

```text
framework/gin -> language/go -> core/base
framework/gin -> language/typescript -> core/base
```

`core/base.requiredBy` is `language/go`, `language/typescript`, and it appears
once.

## Diagnostics

Invalid requested IDs are rejected at the boundary. Missing explicit packs
use `PACK_NOT_FOUND`. Missing dependencies use `DEPENDENCY_NOT_FOUND` and
include a chain such as:

```text
framework/gin -> language/go -> core/base
```

Reachable cycles use `DEPENDENCY_CYCLE` and include a closed path:

```text
skill/a -> skill/b -> skill/c -> skill/a
```

Conflicts are checked after closure. A one-sided declaration is sufficient.
Symmetric declarations produce one deterministic `PACK_CONFLICT` diagnostic.
Conflicts outside the closure do not matter.

## Isolation

The resolver keeps traversal state inside each invocation. It does not access
filesystem or network resources. It does not mutate input arrays, registries,
or manifest arrays. Plans and returned manifest copies are frozen to prevent
external mutation.

## Examples

Go and Gin use synthetic fixture manifests:

```text
requested: framework/gin
dependencies: framework/gin -> language/go -> core/base
result: core/base, language/go, framework/gin
```

Missing transitive dependency:

```text
framework/gin -> language/go -> core/base
error: DEPENDENCY_NOT_FOUND, missing core/base
```

Incompatible packs:

```text
language/go conflicts with framework/angular
error: PACK_CONFLICT
```

These examples describe resolver fixtures, not bundled technology packs.
