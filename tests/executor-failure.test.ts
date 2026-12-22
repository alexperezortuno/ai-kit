import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { InstallationError } from '../src/installation/installation-errors.js';
import { executeInstallation } from '../src/installation/executor.js';
import type {
  InstallationOperation,
  InstallationPlan,
} from '../src/installation/types.js';

const mockState = vi.hoisted(() => ({
  statFailurePath: undefined as string | undefined,
  lstatFailureAfterCreationPath: undefined as string | undefined,
  writeFailurePath: undefined as string | undefined,
  closeFailurePath: undefined as string | undefined,
  unlinkFailurePath: undefined as string | undefined,
  rmdirFailurePath: undefined as string | undefined,
  reached: new Set<string>(),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return {
    ...actual,
    lstat: async (path: Parameters<typeof actual.lstat>[0]) => {
      const info = await actual.lstat(path);
      const normalized = String(path);
      if (
        mockState.lstatFailureAfterCreationPath === normalized &&
        !mockState.reached.has(`lstat:${normalized}`)
      ) {
        mockState.reached.add(`lstat:${normalized}`);
        const error = new Error('injected lstat failure');
        (error as NodeJS.ErrnoException).code = 'EIO';
        throw error;
      }
      return info;
    },
    open: async (...args: Parameters<typeof actual.open>) => {
      const handle = await actual.open(...args);
      const path = String(args[0]);
      return new Proxy(handle, {
        get(target, property, receiver) {
          if (property === 'stat' && mockState.statFailurePath === path) {
            return async () => {
              mockState.reached.add(`stat:${path}`);
              throw new Error('injected stat failure');
            };
          }
          if (property === 'writeFile' && mockState.writeFailurePath === path) {
            return async () => {
              mockState.reached.add(`write:${path}`);
              await target.writeFile('partial', 'utf8');
              throw new Error('injected write failure');
            };
          }
          if (property === 'close' && mockState.closeFailurePath === path) {
            return async () => {
              mockState.reached.add(`close:${path}`);
              await target.close();
              throw new Error('injected close failure');
            };
          }
          return Reflect.get(target, property, receiver);
        },
      });
    },
    unlink: async (path: Parameters<typeof actual.unlink>[0]) => {
      const normalized = String(path);
      if (mockState.unlinkFailurePath === normalized) {
        mockState.reached.add(`unlink:${normalized}`);
        throw new Error('injected unlink failure');
      }
      return actual.unlink(path);
    },
    rmdir: async (path: Parameters<typeof actual.rmdir>[0]) => {
      const normalized = String(path);
      if (mockState.rmdirFailurePath === normalized) {
        mockState.reached.add(`rmdir:${normalized}`);
        throw new Error('injected rmdir failure');
      }
      return actual.rmdir(path);
    },
  };
});

const tempDirs: string[] = [];
const longFailureDestination = `${'x'.repeat(300)}.txt`;

async function tempDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'ai-kit-exec-failure-'));
  tempDirs.push(directory);
  return directory;
}

function makePlan(
  targetRoot: string,
  operations: InstallationOperation[],
): InstallationPlan {
  return {
    targetRoot: resolve(targetRoot),
    operations,
  };
}

async function executionError(
  action: Promise<unknown>,
): Promise<InstallationError> {
  try {
    await action;
  } catch (error) {
    expect(error).toBeInstanceOf(InstallationError);
    return error as InstallationError;
  }
  throw new Error('Expected execution to fail.');
}

function operation(
  destination: string,
  content: string,
): InstallationOperation {
  return {
    destination,
    content,
    packIds: ['core/base'],
    action: 'CREATE',
  };
}

afterEach(async () => {
  mockState.statFailurePath = undefined;
  mockState.lstatFailureAfterCreationPath = undefined;
  mockState.writeFailurePath = undefined;
  mockState.closeFailurePath = undefined;
  mockState.unlinkFailurePath = undefined;
  mockState.rmdirFailurePath = undefined;
  mockState.reached.clear();
  while (tempDirs.length > 0) {
    await rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Installation executor failure injection', () => {
  it('TEST-01 tracks a file before stat failure and reports its unresolved state', async () => {
    const target = await tempDir();
    const path = join(target, 'created.txt');
    mockState.statFailurePath = path;

    const error = await executionError(
      executeInstallation(makePlan(target, [operation('created.txt', 'x')])),
    );

    expect(mockState.reached).toContain(`stat:${path}`);
    expect(error.cause).toBeInstanceOf(InstallationError);
    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toEqual(['created.txt']);
    expect(await readFile(path, 'utf8')).toBe('');
    expect(error.rollbackErrors?.[0]?.error).toContain(
      'could not be established safely',
    );
  });

  it('TEST-02 tracks a directory before lstat failure and preserves existing directories', async () => {
    const target = await tempDir();
    const existing = join(target, 'existing');
    await mkdir(existing);
    const parent = join(target, 'new-parent');
    mockState.lstatFailureAfterCreationPath = parent;

    const error = await executionError(
      executeInstallation(
        makePlan(target, [operation('new-parent/file.txt', 'x')]),
      ),
    );

    expect(mockState.reached).toContain(`lstat:${parent}`);
    expect((await stat(parent)).isDirectory()).toBe(true);
    expect((await stat(existing)).isDirectory()).toBe(true);
    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toEqual(['new-parent']);
    expect(error.cause).toBeInstanceOf(InstallationError);
  });

  it('TEST-03 removes partial content after write failure', async () => {
    const target = await tempDir();
    const path = join(target, 'partial.txt');
    mockState.writeFailurePath = path;

    const error = await executionError(
      executeInstallation(makePlan(target, [operation('partial.txt', 'full')])),
    );

    expect(mockState.reached).toContain(`write:${path}`);
    expect(error.cause).toBeInstanceOf(InstallationError);
    expect((error.cause as InstallationError).cause).toBeInstanceOf(Error);
    expect(error.rollbackStatus).toBe('COMPLETE');
    await expect(stat(path)).rejects.toThrow();
  });

  it('TEST-04 rejects close failure after successful write and rolls back', async () => {
    const target = await tempDir();
    const path = join(target, 'close.txt');
    mockState.closeFailurePath = path;

    const error = await executionError(
      executeInstallation(makePlan(target, [operation('close.txt', 'full')])),
    );

    expect(mockState.reached).toContain(`close:${path}`);
    expect(error.message).toContain('injected close failure');
    expect(error.cause).toBeInstanceOf(InstallationError);
    expect((error.cause as InstallationError).cause).toBeInstanceOf(Error);
    expect(error.rollbackStatus).toBe('COMPLETE');
    await expect(stat(path)).rejects.toThrow();
  });

  it('TEST-05 preserves write failure when close also fails', async () => {
    const target = await tempDir();
    const path = join(target, 'write-close.txt');
    mockState.writeFailurePath = path;
    mockState.closeFailurePath = path;

    const error = await executionError(
      executeInstallation(
        makePlan(target, [operation('write-close.txt', 'full')]),
      ),
    );

    expect(mockState.reached).toEqual(
      new Set([`write:${path}`, `close:${path}`]),
    );
    expect(error.message).toContain('injected write failure');
    expect(error.message).toContain('Close also failed');
    expect(error.message).not.toMatch(/^Unable to close/);
    expect((error.cause as InstallationError).cause).toBeInstanceOf(Error);
    expect((error.cause as InstallationError).cause).toMatchObject({
      message: 'injected write failure',
    });
    expect(error.rollbackStatus).toBe('COMPLETE');
    await expect(stat(path)).rejects.toThrow();
  });

  it('TEST-06 reports incomplete rollback after unlink failure', async () => {
    const target = await tempDir();
    const path = join(target, 'created.txt');
    mockState.unlinkFailurePath = path;

    const error = await executionError(
      executeInstallation(
        makePlan(target, [
          operation('created.txt', 'created'),
          operation(longFailureDestination, 'fail'),
        ]),
      ),
    );

    expect(mockState.reached).toContain(`unlink:${path}`);
    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toEqual(['created.txt']);
    expect(error.rollbackErrors).toEqual([
      { resource: 'created.txt', error: 'injected unlink failure' },
    ]);
    expect(await readFile(path, 'utf8')).toBe('created');
    expect(error.cause).toBeInstanceOf(InstallationError);
  });

  it('TEST-07 reports incomplete rollback after rmdir failure without recursive deletion', async () => {
    const target = await tempDir();
    const directory = join(target, 'created-dir');
    mockState.rmdirFailurePath = directory;

    const error = await executionError(
      executeInstallation(
        makePlan(target, [
          operation('created-dir/file.txt', 'created'),
          operation(longFailureDestination, 'fail'),
        ]),
      ),
    );

    expect(mockState.reached).toContain(`rmdir:${directory}`);
    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toEqual(['created-dir']);
    expect(error.rollbackErrors).toEqual([
      { resource: 'created-dir', error: 'injected rmdir failure' },
    ]);
    expect((await stat(directory)).isDirectory()).toBe(true);
    await expect(stat(join(directory, 'file.txt'))).rejects.toThrow();
  });

  it('TEST-08 never removes a resource with unverified identity', async () => {
    const target = await tempDir();
    const path = join(target, 'uncertain.txt');
    mockState.statFailurePath = path;

    const error = await executionError(
      executeInstallation(makePlan(target, [operation('uncertain.txt', 'x')])),
    );

    expect(error.rollbackStatus).toBe('INCOMPLETE');
    expect(error.remainingResources).toEqual(['uncertain.txt']);
    expect(await stat(path)).toMatchObject({ isFile: expect.any(Function) });
  });

  it('TEST-09 restores normal behavior after injected failure', async () => {
    const failingTarget = await tempDir();
    const failingPath = join(failingTarget, 'failed.txt');
    mockState.statFailurePath = failingPath;
    await executionError(
      executeInstallation(
        makePlan(failingTarget, [operation('failed.txt', 'x')]),
      ),
    );

    mockState.statFailurePath = undefined;
    const validTarget = await tempDir();
    const result = await executeInstallation(
      makePlan(validTarget, [operation('valid.txt', 'valid')]),
    );

    expect(result.created).toEqual(['valid.txt']);
    expect(await readFile(join(validTarget, 'valid.txt'), 'utf8')).toBe(
      'valid',
    );
  });
});
