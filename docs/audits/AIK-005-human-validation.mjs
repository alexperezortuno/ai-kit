/* global URL, console, process */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  executeManagedInstallation,
  loadInstallationManifest,
  planManagedInstallation,
  sha256File,
  validateInstallationManifest,
} from '../../dist/src/index.js';

const execFileAsync = promisify(execFile);
const workspace = await mkdtemp(join(tmpdir(), 'aik005-owner-validation-'));
const packs = join(workspace, 'packs');
const target = join(workspace, 'project');
const results = [];

function resolution(
  destination = 'README.md',
  version = '1.0.0',
  files = true,
) {
  return {
    requested: ['core/base'],
    packs: [
      {
        id: 'core/base',
        explicit: true,
        requiredBy: [],
        manifest: {
          schemaVersion: 1,
          id: 'core/base',
          type: 'core',
          name: 'Base',
          version,
          description: 'Base',
          aliases: [],
          dependencies: [],
          conflicts: [],
          files: files ? [{ source: 'templates/base.md', destination }] : [],
        },
      },
    ],
  };
}

async function scenario(name, action) {
  try {
    await action();
    results.push(`${name}: PASS`);
  } catch (error) {
    results.push(`${name}: FAIL`);
    throw error;
  }
}

try {
  await mkdir(join(packs, 'core', 'templates'), { recursive: true });
  await mkdir(target);
  await writeFile(
    join(packs, 'core', 'templates', 'base.md'),
    'hello {{project.name}}',
  );

  const options = {
    target,
    packRoot: packs,
    context: { project: { name: 'AI Kit' } },
  };
  const firstPlan = await planManagedInstallation(resolution(), options);
  const first = await executeManagedInstallation(firstPlan);
  await scenario('first managed installation', () =>
    assert.equal(first.status, 'INSTALLED'),
  );
  await scenario('manifest loading', async () =>
    assert.ok(await loadInstallationManifest(target)),
  );
  await scenario('exact SHA-256', async () => {
    const bytes = await readFile(join(target, 'README.md'));
    assert.equal(
      await sha256File(join(target, 'README.md')),
      createHash('sha256').update(bytes).digest('hex'),
    );
  });
  await scenario('managed ownership', () =>
    assert.equal(first.manifest.files[0].ownership, 'managed'),
  );

  const externalTarget = join(workspace, 'external');
  await mkdir(externalTarget);
  await writeFile(join(externalTarget, 'README.md'), 'hello AI Kit');
  const external = await executeManagedInstallation(
    await planManagedInstallation(resolution(), {
      ...options,
      target: externalTarget,
    }),
  );
  await scenario('external ownership', () =>
    assert.equal(external.manifest.files[0].ownership, 'external'),
  );

  const manifestBytes = await readFile(
    join(target, '.ai-kit', 'manifest.json'),
  );
  const repeat = await executeManagedInstallation(
    await planManagedInstallation(resolution(), options),
  );
  await scenario('equivalent NO_OP', () =>
    assert.equal(repeat.status, 'NO_OP'),
  );
  await scenario('manifest byte preservation', async () =>
    assert.deepEqual(
      await readFile(join(target, '.ai-kit', 'manifest.json')),
      manifestBytes,
    ),
  );

  await writeFile(join(target, 'README.md'), 'modified');
  await scenario('modified managed file protection', () =>
    assert.rejects(() => planManagedInstallation(resolution(), options), {
      code: 'MANAGED_FILE_MODIFIED',
    }),
  );
  await rm(join(target, 'README.md'));
  await scenario('missing managed file protection', () =>
    assert.rejects(() => planManagedInstallation(resolution(), options), {
      code: 'MANAGED_FILE_MISSING',
    }),
  );
  await writeFile(join(target, 'README.md'), 'hello AI Kit');
  await writeFile(join(externalTarget, 'README.md'), 'modified');
  await scenario('modified external file protection', () =>
    assert.rejects(
      () =>
        planManagedInstallation(resolution(), {
          ...options,
          target: externalTarget,
        }),
      { code: 'EXTERNAL_FILE_MODIFIED' },
    ),
  );
  await rm(join(externalTarget, 'README.md'));
  await scenario('missing external file protection', () =>
    assert.rejects(
      () =>
        planManagedInstallation(resolution(), {
          ...options,
          target: externalTarget,
        }),
      { code: 'EXTERNAL_FILE_MISSING' },
    ),
  );

  await scenario('changed pack version rejection', () =>
    assert.rejects(
      () => planManagedInstallation(resolution('README.md', '2.0.0'), options),
      { code: 'UPDATE_REQUIRED' },
    ),
  );
  await scenario('changed rendered content rejection', () =>
    assert.rejects(
      () =>
        planManagedInstallation(resolution(), {
          ...options,
          context: { project: { name: 'Changed' } },
        }),
      { code: 'UPDATE_REQUIRED' },
    ),
  );
  await scenario('invalid manifest rejection', () =>
    assert.throws(() =>
      validateInstallationManifest({
        schemaVersion: 1,
        packs: [],
        files: [],
        extra: true,
      }),
    ),
  );
  await scenario('reserved metadata destination rejection', () =>
    (async () => {
      const reserved = join(workspace, 'reserved');
      await mkdir(reserved);
      await assert.rejects(
        () =>
          planManagedInstallation(resolution('.ai-kit/forbidden'), {
            ...options,
            target: reserved,
          }),
        { code: 'RESERVED_DESTINATION' },
      );
    })(),
  );

  const unsafe = join(workspace, 'unsafe');
  await mkdir(unsafe);
  await symlink(join(workspace, 'outside'), join(unsafe, '.ai-kit'));
  await scenario('unsafe metadata rejection', () =>
    assert.rejects(() => loadInstallationManifest(unsafe), {
      code: 'MANIFEST_READ_FAILED',
    }),
  );
  await scenario('empty initial resolution', async () => {
    const emptyTarget = join(workspace, 'empty');
    await mkdir(emptyTarget);
    const empty = await planManagedInstallation(
      { requested: [], packs: [] },
      { ...options, target: emptyTarget },
    );
    assert.equal((await executeManagedInstallation(empty)).status, 'NO_OP');
  });
  await scenario('nonempty resolution with no file mappings', async () => {
    const noFiles = join(workspace, 'no-files');
    await mkdir(noFiles);
    const result = await executeManagedInstallation(
      await planManagedInstallation(resolution('README.md', '1.0.0', false), {
        ...options,
        target: noFiles,
      }),
    );
    assert.equal(result.status, 'INSTALLED');
    assert.equal(result.manifest.packs.length, 1);
  });
  await scenario('public root API import', () =>
    assert.equal(typeof executeManagedInstallation, 'function'),
  );
  await scenario('existing CLI compatibility', async () => {
    const { stdout } = await execFileAsync(
      process.execPath,
      ['dist/src/cli.js', '--lang', 'go', '--json'],
      { cwd: join(new URL('../..', import.meta.url).pathname) },
    );
    const output = JSON.parse(stdout);
    assert.equal(output.status, 'parsed');
    assert.equal(output.installationImplemented, false);
  });
} finally {
  for (const result of results) console.log(result);
  await rm(workspace, { recursive: true, force: true });
}
