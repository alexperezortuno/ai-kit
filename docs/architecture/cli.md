# CLI Architecture

The executable boundary is `src/cli.ts`. It loads package metadata through
`import.meta.url`, so version lookup does not depend on the current directory.
The package exposes `dist/src/cli.js` as `ai-kit`.

`src/cli/program.ts` owns Commander.js option declarations, process-facing
error codes, and output contracts. `src/cli/normalize.ts` owns identifier,
list, scalar, and target normalization. `src/cli/options.ts` defines
`CliOptions`, defaults, and expected argument errors.

Parsing returns normalized values and never touches the target path. The
executable sets `process.exitCode`; unit tests call `runCli` without terminating
the test runner.

AIK-001 stops before semantic validation and installation. No pack registry,
resolver, installer, runtime adapter, model invocation, network call, or
global configuration access exists in this layer.

## Local execution

```bash
pnpm build
node dist/src/cli.js --help
node dist/src/cli.js --version
node dist/src/cli.js --lang go --dry-run
node dist/src/cli.js --lang go,angular --json
```

Package validation uses `pnpm pack`, an isolated temporary project, and the
installed package's local executable. It does not publish or install globally.
