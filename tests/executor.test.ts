import { afterEach, describe, expect, it } from 'vitest';
import {
  mkdtemp,
  mkdir,
  writeFile,
  rm,
  stat,
  symlink,
  readFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { executeInstallation } from '../src/installation/executor.js';
import { InstallationError } from '../src/installation/installation-errors.js';
import type {
  InstallationOperation,
  InstallationPlan,
} from '../src/installation/types.js';
import type { PackId } from '../src/packs/schema.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ai-kit-exec-'));
  tempDirs.push(dir);
  return dir;
}

function makePlan(
  targetRoot: string,
  operations: InstallationOperation[],
): InstallationPlan {
  return {
    targetRoot: resolve(targetRoot),
    operations: Object.freeze(
      operations.map((operation) =>
        Object.freeze({
          ...operation,
          packIds: Object.freeze([...operation.packIds]),
        }),
      ),
    ),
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

const longFailureDestination = `${'x'.repeat(300)}.txt`;

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('Installation executor', () => {
  it('creates a new file successfully', async () => {
    const target = await tempDir();
    const plan = makePlan(target, [
      {
        destination: 'file.md',
        content: 'content',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const result = await executeInstallation(plan);
    expect(result).toEqual({
      created: ['file.md'],
      skipped: [],
      createdDirectories: [],
    });
    expect(await readFile(join(target, 'file.md'), 'utf8')).toBe('content');
  });

  it('creates required nested directories', async () => {
    const target = await tempDir();
    const plan = makePlan(target, [
      {
        destination: '.opencode/agents/reviewer.md',
        content: 'Reviewer',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const result = await executeInstallation(plan);
    expect(result.created).toEqual(['.opencode/agents/reviewer.md']);
    expect(result.createdDirectories).toEqual([
      '.opencode',
      '.opencode/agents',
    ]);
    expect(
      await readFile(join(target, '.opencode/agents/reviewer.md'), 'utf8'),
    ).toBe('Reviewer');
  });

  it('preserves existing identical files as skipped', async () => {
    const target = await tempDir();
    await writeFile(join(target, 'existing.md'), 'same');
    const before = await stat(join(target, 'existing.md'));
    const plan = makePlan(target, [
      {
        destination: 'existing.md',
        content: 'same',
        packIds: ['core/base'],
        action: 'SKIP_IDENTICAL',
      },
    ]);
    const result = await executeInstallation(plan);
    expect(result.created).toEqual([]);
    expect(result.skipped).toEqual(['existing.md']);
    const after = await stat(join(target, 'existing.md'));
    expect(after.ino).toBe(before.ino);
    expect(await readFile(join(target, 'existing.md'), 'utf8')).toBe('same');
  });

  it('protects existing different files from CREATE overwrite', async () => {
    const target = await tempDir();
    await writeFile(join(target, 'existing.md'), 'original');
    const plan = makePlan(target, [
      {
        destination: 'existing.md',
        content: 'new',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const error = await executionError(executeInstallation(plan));
    expect(error.code).toBe('DESTINATION_CHANGED');
    expect(error.destination).toBe('existing.md');
    expect(await readFile(join(target, 'existing.md'), 'utf8')).toBe(
      'original',
    );
  });

  it('executes an empty plan without errors', async () => {
    const target = await tempDir();
    const plan = makePlan(target, []);
    const result = await executeInstallation(plan);
    expect(result).toEqual({
      created: [],
      skipped: [],
      createdDirectories: [],
    });
  });

  it('uses exclusive creation semantics', async () => {
    const target = await tempDir();
    const plan = makePlan(target, [
      {
        destination: 'race.md',
        content: 'planned',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    // Simulate a destination appearing after planning validation.
    await writeFile(join(target, 'race.md'), 'original');
    const error = await executionError(executeInstallation(plan));
    expect(error.code).toBe('DESTINATION_CHANGED');
    expect(await readFile(join(target, 'race.md'), 'utf8')).toBe('original');
  });

  it('detects a destination changing after planning for SKIP_IDENTICAL', async () => {
    const target = await tempDir();
    await writeFile(join(target, 'same.md'), 'planned');
    const plan = makePlan(target, [
      {
        destination: 'same.md',
        content: 'planned',
        packIds: ['core/base'],
        action: 'SKIP_IDENTICAL',
      },
    ]);
    await writeFile(join(target, 'same.md'), 'changed');
    const error = await executionError(executeInstallation(plan));
    expect(error.code).toBe('DESTINATION_CHANGED');
  });

  it('detects a symbolic link introduced after planning', async () => {
    const target = await tempDir();
    const plan = makePlan(target, [
      {
        destination: 'link.md',
        content: 'content',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    await symlink('/etc/passwd', join(target, 'link.md'));
    const error = await executionError(executeInstallation(plan));
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('detects a non-directory parent introduced after planning', async () => {
    const target = await tempDir();
    const plan = makePlan(target, [
      {
        destination: 'parent/file.md',
        content: 'content',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    await writeFile(join(target, 'parent'), 'file not directory');
    const error = await executionError(executeInstallation(plan));
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('rejects invalid, malformed, or forged installation plans', async () => {
    const target = await tempDir();
    const cases: unknown[] = [
      null,
      {},
      { targetRoot: target, operations: 'nope' },
      {
        targetRoot: target,
        operations: [
          {
            destination: '../escape.md',
            content: 'x',
            packIds: ['core/base'],
            action: 'CREATE',
          },
        ],
      },
      {
        targetRoot: target,
        operations: [
          {
            destination: 'ok.md',
            content: 1,
            packIds: ['core/base'],
            action: 'CREATE',
          },
        ],
      },
      {
        targetRoot: target,
        operations: [
          {
            destination: 'ok.md',
            content: 'x',
            packIds: ['not-a-pack'],
            action: 'CREATE',
          },
        ],
      },
      {
        targetRoot: target,
        operations: [
          { destination: 'ok.md', content: 'x', packIds: [], action: 'CREATE' },
        ],
      },
      {
        targetRoot: target,
        operations: [
          {
            destination: 'ok.md',
            content: 'x',
            packIds: ['core/base'],
            action: 'OVERWRITE',
          },
        ],
      },
      {
        targetRoot: target,
        operations: [
          {
            destination: 'dup.md',
            content: 'a',
            packIds: ['core/base'],
            action: 'CREATE',
          },
          {
            destination: 'dup.md',
            content: 'b',
            packIds: ['language/go'],
            action: 'CREATE',
          },
        ],
      },
      makePlan(target, [
        {
          destination: 'a',
          content: 'a',
          packIds: ['core/base'],
          action: 'CREATE',
        },
        {
          destination: 'a/b.md',
          content: 'b',
          packIds: ['core/base'],
          action: 'CREATE',
        },
      ]),
    ];

    for (const candidate of cases) {
      const error = await executionError(
        executeInstallation(candidate as InstallationPlan),
      );
      expect(error.code).toBe('INVALID_INSTALLATION_PLAN');
    }
  });

  it('rolls back newly created files and directories after a recoverable failure', async () => {
    const target = await tempDir();
    const plan = makePlan(target, [
      {
        destination: 'nested/created.txt',
        content: 'first',
        packIds: ['core/base'],
        action: 'CREATE',
      },
      {
        destination: longFailureDestination,
        content: 'fail',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const error = await executionError(executeInstallation(plan));
    expect(error.code).toBe('INSTALLATION_FAILED');
    expect(error.rollbackStatus).toBe('COMPLETE');
    await expect(stat(join(target, 'nested/created.txt'))).rejects.toThrow();
    await expect(stat(join(target, 'nested'))).rejects.toThrow();
  });

  it('preserves pre-existing files and directories during rollback', async () => {
    const target = await tempDir();
    await mkdir(join(target, 'pre-existing'));
    await writeFile(join(target, 'pre-existing/keep.txt'), 'keep');
    const plan = makePlan(target, [
      {
        destination: 'new-dir/new.txt',
        content: 'new',
        packIds: ['core/base'],
        action: 'CREATE',
      },
      {
        destination: longFailureDestination,
        content: 'fail',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const error = await executionError(executeInstallation(plan));
    expect(error.rollbackStatus).toBe('COMPLETE');
    expect(error.remainingResources).toBeUndefined();
    expect(await readFile(join(target, 'pre-existing/keep.txt'), 'utf8')).toBe(
      'keep',
    );
    expect((await stat(join(target, 'pre-existing'))).isDirectory()).toBe(true);
    await expect(stat(join(target, 'new-dir/new.txt'))).rejects.toThrow();
    await expect(stat(join(target, 'new-dir'))).rejects.toThrow();
  });

  it('preserves skipped files during rollback', async () => {
    const target = await tempDir();
    await writeFile(join(target, 'skipped.md'), 'keep');
    const plan = makePlan(target, [
      {
        destination: 'skipped.md',
        content: 'keep',
        packIds: ['core/base'],
        action: 'SKIP_IDENTICAL',
      },
      {
        destination: longFailureDestination,
        content: 'fail',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const error = await executionError(executeInstallation(plan));
    expect(error.rollbackStatus).toBe('NOT_NEEDED');
    expect(await readFile(join(target, 'skipped.md'), 'utf8')).toBe('keep');
  });

  it('keeps independent invocation state and does not delete earlier files', async () => {
    const target1 = await tempDir();
    const target2 = await tempDir();
    const plan1 = makePlan(target1, [
      {
        destination: 'a.txt',
        content: 'A',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const plan2 = makePlan(target2, [
      {
        destination: 'b.txt',
        content: 'B',
        packIds: ['core/base'],
        action: 'CREATE',
      },
    ]);
    const first = await executeInstallation(plan1);
    const second = await executeInstallation(plan2);
    expect(first.created).toEqual(['a.txt']);
    expect(second.created).toEqual(['b.txt']);
    expect(await readFile(join(target1, 'a.txt'), 'utf8')).toBe('A');

    const error = await executionError(executeInstallation(plan1));
    expect(error.code).toBe('DESTINATION_CHANGED');
    expect(await readFile(join(target1, 'a.txt'), 'utf8')).toBe('A');
  });

  it('keeps pack provenance validation on plans', async () => {
    const target = await tempDir();
    const valid: InstallationOperation = {
      destination: 'ok.md',
      content: 'ok',
      packIds: ['core/base', 'language/go'] as readonly PackId[],
      action: 'CREATE',
    };
    const result = await executeInstallation(makePlan(target, [valid]));
    expect(result.created).toEqual(['ok.md']);
  });
});
