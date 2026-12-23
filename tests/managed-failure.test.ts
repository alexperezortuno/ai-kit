import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  executeManagedInstallation,
  planManagedInstallation,
} from '../src/installation/index.js';
import { loadInstallationManifest } from '../src/manifest/index.js';
import { InstallationError } from '../src/installation/installation-errors.js';

const failure = vi.hoisted(() => ({
  open: undefined as 'create' | undefined,
  write: undefined as 'destination' | 'metadata' | undefined,
  close: undefined as 'destination' | 'metadata' | undefined,
  link: false,
  unlink: undefined as 'destination' | 'metadata' | undefined,
  rmdir: false,
  reached: new Set<string>(),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    open: async (...args: Parameters<typeof actual.open>) => {
      const handle = await actual.open(...args);
      const path = String(args[0]);
      const metadata = path.includes(`${pathSeparator}.ai-kit${pathSeparator}`);
      if (failure.open === 'create' && metadata) {
        await handle.close();
        const error = new Error('injected metadata create failure');
        (error as NodeJS.ErrnoException).code = 'EIO';
        throw error;
      }
      return new Proxy(handle, {
        get(target, property, receiver) {
          if (
            property === 'writeFile' &&
            ((failure.write === 'destination' && !metadata) ||
              (failure.write === 'metadata' && metadata))
          ) {
            return async () => {
              failure.reached.add(`write:${path}`);
              const error = new Error('injected write failure');
              (error as NodeJS.ErrnoException).code = 'EIO';
              throw error;
            };
          }
          if (
            property === 'close' &&
            ((failure.close === 'destination' && !metadata) ||
              (failure.close === 'metadata' && metadata))
          ) {
            return async () => {
              failure.reached.add(`close:${path}`);
              await target.close();
              throw new Error('injected close failure');
            };
          }
          return Reflect.get(target, property, receiver);
        },
      });
    },
    link: async (...args: Parameters<typeof actual.link>) => {
      if (failure.link) {
        failure.reached.add('link');
        const error = new Error('injected publication failure');
        (error as NodeJS.ErrnoException).code = 'EIO';
        throw error;
      }
      return actual.link(...args);
    },
    unlink: async (path: Parameters<typeof actual.unlink>[0]) => {
      const value = String(path);
      const metadata = value.includes(
        `${pathSeparator}.ai-kit${pathSeparator}`,
      );
      if (
        (failure.unlink === 'destination' && !metadata) ||
        (failure.unlink === 'metadata' && metadata)
      ) {
        failure.reached.add(`unlink:${value}`);
        throw new Error('injected unlink failure');
      }
      return actual.unlink(path);
    },
    rmdir: async (path: Parameters<typeof actual.rmdir>[0]) => {
      if (failure.rmdir) {
        failure.reached.add(`rmdir:${String(path)}`);
        throw new Error('injected rmdir failure');
      }
      return actual.rmdir(path);
    },
  };
});

const pathSeparator = '/';
const roots: string[] = [];

function resolution(destination = 'README.md') {
  return {
    requested: ['core/base'] as const,
    packs: [
      {
        id: 'core/base' as const,
        explicit: true,
        requiredBy: [] as const,
        manifest: {
          schemaVersion: 1 as const,
          id: 'core/base' as const,
          type: 'core' as const,
          name: 'Base',
          version: '1.0.0',
          description: 'Base',
          aliases: [],
          dependencies: [],
          conflicts: [],
          files: [{ source: 'templates/base.md', destination }],
        },
      },
    ],
  };
}

async function prepared(destination = 'README.md') {
  const root = await mkdtemp(join(tmpdir(), 'ai-kit-managed-failure-'));
  roots.push(root);
  const packs = join(root, 'packs');
  const target = join(root, 'project');
  await mkdir(join(packs, 'core', 'templates'), { recursive: true });
  await mkdir(target);
  await writeFile(join(packs, 'core', 'templates', 'base.md'), 'content');
  const options = { target, packRoot: packs, context: {} };
  const plan = await planManagedInstallation(resolution(destination), options);
  return { target, plan };
}

async function failed(action: Promise<unknown>): Promise<InstallationError> {
  try {
    await action;
  } catch (error) {
    expect(error).toBeInstanceOf(InstallationError);
    return error as InstallationError;
  }
  throw new Error('Expected failure.');
}

afterEach(async () => {
  failure.open = undefined;
  failure.write = undefined;
  failure.close = undefined;
  failure.link = false;
  failure.unlink = undefined;
  failure.rmdir = false;
  failure.reached.clear();
  while (roots.length) await rm(roots.pop()!, { recursive: true, force: true });
});

describe('managed installation failure compensation', () => {
  it('TEST-M01 fails installation before metadata publication', async () => {
    const { target, plan } = await prepared();
    failure.write = 'destination';
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('INSTALLATION_FAILED');
    expect(await loadInstallationManifest(target)).toBeNull();
  });

  it('TEST-M02 reports temporary metadata creation failure', async () => {
    const { target, plan } = await prepared();
    failure.open = 'create';
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('MANIFEST_WRITE_FAILED');
    expect(
      await readFile(join(target, 'README.md')).catch(() => null),
    ).toBeNull();
  });

  it('TEST-M03 reports temporary metadata write failure', async () => {
    const { target, plan } = await prepared();
    failure.write = 'metadata';
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('MANIFEST_WRITE_FAILED');
    expect(
      await readFile(join(target, 'README.md')).catch(() => null),
    ).toBeNull();
  });

  it('TEST-M04 reports temporary metadata close failure', async () => {
    const { target, plan } = await prepared();
    failure.close = 'metadata';
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('MANIFEST_WRITE_FAILED');
    expect(
      await readFile(join(target, 'README.md')).catch(() => null),
    ).toBeNull();
  });

  it('TEST-M05 rolls back after publication failure', async () => {
    const { target, plan } = await prepared();
    failure.link = true;
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('MANIFEST_WRITE_FAILED');
    expect(
      await readFile(join(target, 'README.md')).catch(() => null),
    ).toBeNull();
    expect(await loadInstallationManifest(target)).toBeNull();
  });

  it('TEST-M06 rejects an unexpected existing manifest', async () => {
    const { target, plan } = await prepared();
    await mkdir(join(target, '.ai-kit'));
    await writeFile(
      join(target, '.ai-kit', 'manifest.json'),
      JSON.stringify({ schemaVersion: 1, packs: [], files: [] }),
    );
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('MANIFEST_CHANGED');
  });

  it('TEST-M07 reports installed-file compensation failure', async () => {
    const { plan } = await prepared();
    failure.link = true;
    failure.unlink = 'destination';
    const error = await failed(executeManagedInstallation(plan));
    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toContain('README.md');
  });

  it('TEST-M08 reports created-directory compensation failure', async () => {
    const { plan } = await prepared('nested/README.md');
    failure.link = true;
    failure.rmdir = true;
    const error = await failed(executeManagedInstallation(plan));
    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toContain('nested');
  });

  it('TEST-M09 reports metadata cleanup failure without hiding publication failure', async () => {
    const { plan } = await prepared();
    failure.open = 'create';
    failure.rmdir = true;
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('MANIFEST_WRITE_FAILED');
    expect(error.message).toContain('Cleanup was incomplete');
  });

  it('TEST-M10 reports post-publication temporary cleanup failure', async () => {
    const { target, plan } = await prepared();
    failure.unlink = 'metadata';
    const result = await executeManagedInstallation(plan);
    expect(result.status).toBe('INSTALLED');
    expect(result.diagnostics).toContain(
      'Manifest published, but temporary metadata cleanup failed.',
    );
    expect(await loadInstallationManifest(target)).not.toBeNull();
  });

  it('TEST-M11 preserves the primary failure with secondary cleanup failure', async () => {
    const { plan } = await prepared();
    failure.write = 'destination';
    failure.unlink = 'destination';
    const error = await failed(executeManagedInstallation(plan));
    expect(error.code).toBe('INSTALLATION_FAILED');
    expect(error.rollbackStatus).toBe('INCOMPLETE');
  });

  it('TEST-M12 permits a later independent installation', async () => {
    const first = await prepared();
    failure.link = true;
    await failed(executeManagedInstallation(first.plan));
    failure.link = false;
    const second = await prepared();
    const result = await executeManagedInstallation(second.plan);
    expect(result.status).toBe('INSTALLED');
    expect(await stat(join(second.target, 'README.md'))).toBeTruthy();
  });
});
