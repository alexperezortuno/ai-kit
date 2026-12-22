import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');

describe('AIK-000 foundation', () => {
  it('declares the project identity and supported Node.js baseline', async () => {
    const packageJson = JSON.parse(
      await readFile(resolve(root, 'package.json'), 'utf8'),
    ) as {
      name?: string;
      version?: string;
      engines?: { node?: string };
    };

    expect(packageJson).toMatchObject({
      name: '@alexperezortuno/ai-kit',
      version: '0.1.0',
      engines: { node: '>=22.0.0' },
    });
  });
});
