# Public Package API

`@alexperezortuno/ai-kit` exposes a side-effect-free ESM entry point at the
package root.

```typescript
import {
  InMemoryPackRegistry,
  executeManagedInstallation,
  loadInstallationManifest,
  planManagedInstallation,
  resolvePacks,
} from '@alexperezortuno/ai-kit';
```

## Supported contracts

The root entry point exposes existing pack, registry, loader, resolver,
renderer, installation, manifest, result, and structured error contracts.
It also exposes existing SHA-256 utilities.

The root does not expose CLI initialization, manifest publication, rollback
tracking, resource identity structures, or filesystem source helpers.

## Import behavior

Root import does not parse arguments, load the bundled registry, access the
network, write files, or execute installation. CLI behavior remains independent
at `dist/src/cli.js`.

These compiled paths remain supported for compatibility:

- `@alexperezortuno/ai-kit/dist/src/index.js`
- `@alexperezortuno/ai-kit/dist/src/installation/managed-executor.js`
- `@alexperezortuno/ai-kit/dist/src/packs/loader.js`

New consumers should use the root package entry point. Other compiled files
remain implementation details and are not exported through package exports.
