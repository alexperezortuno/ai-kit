# AIK-003 Independent Dependency Resolver Audit

## Verdict

**AUDIT_INCONCLUSIVE**

Independent checks found no confirmed functional defect. The implementation
passes required local gates and synthetic resolver checks. AIK-003 cannot be
fully reconciled because the repository contains AC-01 through AC-44 status
claims, but no approved text defining those criteria. Human acceptance remains
pending.

The recursive DFS resolves a 1,000-node chain and fails with `RangeError:
Maximum call stack size exceeded` at 8,000 nodes. No scalability threshold is
approved, so this is a documented limitation, not a confirmed acceptance
failure.

## Scope and architecture

`resolvePacks(registry, requested)` reuses `PackRegistry`, `PackManifest`,
`PackId`, and `isPackId` from existing pack modules. It performs no filesystem,
network, CLI, alias, selector, rendering, installation, or implicit
`core/base` work. It keeps traversal state local to each invocation.

`InMemoryPackRegistry` already clones and freezes manifests. The resolver
clones and deterministically sorts returned manifest arrays before freezing
them. No production technology packs or runtime dependencies were introduced.

## Automated validation

| Command                                                          | Result                  |
| ---------------------------------------------------------------- | ----------------------- |
| `pnpm build`                                                     | PASS                    |
| `pnpm typecheck`                                                 | PASS                    |
| `pnpm lint`                                                      | PASS                    |
| `pnpm format:check`                                              | PASS                    |
| `pnpm test -- --reporter=verbose`                                | PASS, 5 files, 91 tests |
| `pnpm exec vitest run tests/resolver.test.ts --reporter=verbose` | PASS, 10 tests          |
| `uv run mkdocs build --strict`                                   | PASS                    |

Observed test reconciliation: 5 test files, 6 describe suites, 91 individual
test cases, 81 regression cases, and 10 resolver cases. Parameterized resolver
cases are counted as individual reporter tests, not suites or assertions.

## Behavioral coverage matrix

| Required behavior                          | Existing test and assertion                                     | Independent result                 | Gap                                               |
| ------------------------------------------ | --------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------- |
| Empty request                              | `returns an empty immutable plan`; empty requested and packs    | PASS                               | None                                              |
| All eight categories                       | `resolves all pack categories and sorts explicit requests`; IDs | PASS                               | Existing test omits several provenance assertions |
| Single canonical ID                        | `resolves all pack categories...`; resolved IDs                 | PASS                               | No dedicated single-root case                     |
| Multiple canonical IDs                     | Same test; requested and ordered IDs                            | PASS                               | No unrelated-pack assertion                       |
| Duplicate requests                         | `deduplicates requests...`; unique IDs                          | PASS                               | None                                              |
| Frozen input                               | No existing assertion                                           | PASS                               | Existing tests use mutable input                  |
| Malformed ID                               | `reports invalid IDs...`; `INVALID_PACK_ID`                     | PASS                               | One malformed form only                           |
| Unknown requested ID                       | Same test; `PACK_NOT_FOUND`, `packId`                           | PASS                               | No precedence matrix                              |
| Alias input rejected                       | No existing assertion                                           | PASS                               | Independent only                                  |
| No category inference                      | No existing assertion                                           | PASS                               | Independent only                                  |
| No implicit core injection                 | No existing assertion                                           | PASS                               | Independent only                                  |
| Single dependency                          | No dedicated test                                               | PASS                               | No exact direct-edge assertion                    |
| Transitive chain                           | Missing-chain assertion; chain contents                         | PASS                               | Successful chain independently checked            |
| Diamond graph                              | `deduplicates requests...`; shared `requiredBy`                 | PASS                               | Independent graph uses requested root             |
| Independent roots                          | Category test; ordered IDs                                      | PASS                               | Independent exact closure checked                 |
| Explicit dependency duplicate              | `deduplicates requests...`; explicit flag                       | PASS                               | None                                              |
| Unrelated selected registry entry excluded | No existing assertion                                           | PASS                               | Independent only                                  |
| Dependency closure and order               | Graph tests; ID arrays                                          | PASS                               | Most tests assert order, not every edge           |
| Missing direct dependency                  | `reports invalid IDs...`; `DEPENDENCY_NOT_FOUND`                | PASS                               | None                                              |
| Missing transitive dependency              | Same test uses one missing level                                | PASS                               | Independent chain uses two levels                 |
| Missing shared dependency                  | No existing assertion                                           | PASS                               | Independent only                                  |
| Invalid error details                      | Existing code and `packId` assertions                           | PASS                               | Structured detail coverage incomplete             |
| Two-pack cycle                             | Parameterized `two-pack cycle`; closed cycle                    | PASS                               | None                                              |
| Three-pack cycle                           | Parameterized `three-pack cycle`; closed cycle                  | PASS                               | None                                              |
| Transitive cycle                           | No existing assertion                                           | PASS                               | Independent only                                  |
| Unreachable cycle                          | `ignores unreachable cycles...`; plan IDs                       | PASS                               | No explicit absence of error assertion            |
| Shared dependency is not cycle             | Same test; successful IDs                                       | PASS                               | Independent diamond also checked                  |
| One-sided conflict                         | `detects one-sided...`; pair IDs                                | PASS                               | None                                              |
| Symmetric conflict deduplication           | Same test; one pair assertion                                   | PASS                               | No error-count instrument                         |
| Transitive conflict                        | No existing assertion                                           | PASS                               | Independent only                                  |
| Multiple conflicts deterministic           | No existing assertion                                           | PASS                               | Independent only                                  |
| Out-of-closure conflicts ignored           | No existing assertion                                           | PASS                               | Independent only                                  |
| Requested ordering deterministic           | `is deterministic...`; serialized equality                      | PASS                               | None                                              |
| Registry/dependency ordering deterministic | Same test; serialized equality                                  | PASS                               | Conflict ordering independent only                |
| Manifest arrays deterministic              | No explicit existing assertion                                  | PASS                               | Independent file-array check                      |
| Source arrays not mutated                  | `protects inputs...`; source dependency check                   | PASS                               | Independent nested-array checks                   |
| Explicit provenance                        | Category and dedup tests; explicit flags                        | PASS                               | Independent multi-root check                      |
| Direct `requiredBy`                        | Dedup test; direct arrays                                       | PASS                               | Indirect exclusion independent only               |
| `requiredBy` sorted and unique             | Dedup test; shared array                                        | PASS                               | No multi-order assertion                          |
| Result immutability                        | `protects inputs...`; two mutation throws                       | PASS                               | Independent all listed fields                     |
| Registry isolation                         | Same test; subsequent resolution length                         | PASS                               | Independent failed invocation check               |
| No partial failed plan                     | No existing assertion                                           | PASS                               | Independent exceptions carry no plan              |
| Five structured error codes                | Error-code helper and cases                                     | PASS                               | No exhaustive enum assertion                      |
| Actionable messages and precedence         | Existing error messages/source review                           | PASS                               | No precedence parameterization                    |
| No resolver side effects                   | Source inspection                                               | PASS                               | No syscall interception                           |
| Recursive robustness                       | No existing stress test                                         | PASS to 4,000; limitation at 8,000 | No approved depth policy                          |

Independent synthetic fixtures covered all eight pack types, direct and
transitive graphs, diamond and unrelated nodes, all requested error classes,
all conflict categories, deterministic serialization, deep mutation attempts,
failed-invocation isolation, 1,000-node depth, 500-node width, and 500 shared
dependents.

## Graph, cycle, conflict, determinism, and provenance results

- Successful plans contain each reachable ID once.
- Dependencies precede dependents.
- Direct dependents populate unique sorted `requiredBy` arrays.
- Explicit roots remain explicit even when also required by another root.
- Cycle paths are closed and contain actual dependency edges.
- Unreachable cycles do not affect selected roots.
- One-sided and symmetric conflicts produce `PACK_CONFLICT`.
- Conflict pairs are canonicalized and deterministically ordered.
- Equivalent request, registry, dependency, conflict, and file ordering
  produces equivalent serialized plans.
- Returned manifest arrays are sorted without mutating source arrays.
- Comparison uses code-unit ordering, not locale-sensitive `localeCompare`.

## Structured errors

All five required codes exist: `INVALID_PACK_ID`, `PACK_NOT_FOUND`,
`DEPENDENCY_NOT_FOUND`, `DEPENDENCY_CYCLE`, and `PACK_CONFLICT`.
`PackResolutionError` exposes frozen structured details and does not write to
stdout or stderr. Failed resolution throws before returning a plan.

## Immutability and side effects

Independent mutation attempts against requested IDs, pack arrays, resolved
fields, required-by arrays, manifest properties, and nested file mappings all
threw. Subsequent registry resolutions remained unchanged. Source review found
no resolver filesystem or network access.

## CLI regression

All five requested commands exited 0 and preserved parsed JSON fields,
`installationImplemented: false`, flexible unknown selectors, and no resolver
integration. Existing CLI tests also verify no target modification.

## Package validation

`pnpm pack` included compiled resolver JavaScript, declarations, structured
error files, registry modules, CLI files, and `packs/core/pack.json`. Offline
installation into an isolated temporary project succeeded. Installed API
execution produced a successful plan and a structured `PACK_NOT_FOUND` error.

## Confirmed defects

None.

## Coverage gaps and risks

1. The ten resolver tests are focused and meaningful, but they do not
   independently assert every approved scenario listed in the audit request.
   Independent synthetic checks covered those scenarios without changing tests.
2. The approved AC-01 through AC-44 definitions are absent from repository
   documentation and evidence. Existing `PASS` values cannot be independently
   mapped to behaviors.
3. Recursive traversal has practical stack-depth limits. A depth of 8,000
   failed with `RangeError`; no approved performance threshold exists.
4. Local checks do not prove remote CI, publication, or human acceptance.

## AC-01 through AC-44 reconciliation

The repository provides status-only claims in
`docs/evidence/AIK-003/acceptance-results.json`, not criterion definitions.
Therefore every criterion is `NOT_VERIFIED`, rather than inferred from its
number or from implementation presence.

| Criterion           | Status       | Evidence                                                                                                     | Limitation                             |
| ------------------- | ------------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| AC-01 through AC-44 | NOT_VERIFIED | `docs/evidence/AIK-003/acceptance-results.json` claims PASS; source and independent checks are recorded here | Approved criterion text is unavailable |

The structured audit evidence expands this row into one object per criterion.
No criterion is marked `PASS` without its approved definition.

## Evidence integrity

Historical AIK-003 evidence exists with valid JSON and internally consistent
91/91 test counts. It lacks `audit-results.json`, and its command log does not
contain raw outputs or the independent audit checks. AIK-002 acceptance and
final reconciliation exist and report the accepted 81/81 baseline. Historical
evidence was not changed.

## Human validation commands

Run after `pnpm build`. Commands use actual compiled module signatures and
temporary in-memory manifests. They do not modify project files.

```bash
node --input-type=module <<'EOF'
import { InMemoryPackRegistry } from './dist/src/packs/registry.js';
import { resolvePacks } from './dist/src/packs/resolver.js';
import { PackResolutionError } from './dist/src/packs/resolution-errors.js';
const m=(type,slug,dependencies=[],conflicts=[])=>({schemaVersion:1,id:`${type}/${slug}`,type,name:slug,version:'1.0.0',description:'human audit',aliases:[],dependencies,conflicts,files:[{source:'a',destination:'b'}]});
const show=(label,fn)=>{try{console.log(label,JSON.stringify(fn()));}catch(e){console.log(label,JSON.stringify({name:e.name,code:e.code,packId:e.packId,dependencyChain:e.dependencyChain,cycle:e.cycle,conflictingIds:e.conflictingIds}));}};
show('direct-transitive',()=>resolvePacks(new InMemoryPackRegistry([m('core','base'),m('language','go',['core/base']),m('framework','gin',['language/go'])]),['framework/gin']));
show('diamond',()=>resolvePacks(new InMemoryPackRegistry([m('core','base'),m('skill','review',['core/base']),m('skill','testing',['core/base']),m('workflow','audited',['skill/review','skill/testing'])]),['workflow/audited']));
show('missing-request',()=>resolvePacks(new InMemoryPackRegistry([m('language','go')]),['language/nope']));
show('missing-transitive',()=>resolvePacks(new InMemoryPackRegistry([m('framework','gin',['language/go']),m('language','go',['core/base'])]),['framework/gin']));
show('cycle',()=>resolvePacks(new InMemoryPackRegistry([m('skill','a',['skill/b']),m('skill','b',['skill/a'])]),['skill/a']));
show('conflict',()=>resolvePacks(new InMemoryPackRegistry([m('language','go'),m('framework','gin',[],['language/go'])]),['language/go','framework/gin']));
const r=new InMemoryPackRegistry([m('language','go')]); const a=resolvePacks(r,['language/go']); const b=resolvePacks(r,['language/go']); console.log('determinism',JSON.stringify(a)===JSON.stringify(b));
console.log('immutability',Object.isFrozen(a),Object.isFrozen(a.packs),Object.isFrozen(a.packs[0].manifest));
EOF
```

## Limitations

Remote CI, publication, repository tracking state, and final human acceptance
were not verified. These limitations do not establish functional defects.
