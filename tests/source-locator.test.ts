import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  locatePackSource,
  readSourceText,
} from '../src/installation/source-locator.js';
import { InstallationError } from '../src/installation/installation-errors.js';

const tempDirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ai-kit-src-'));
  tempDirs.push(dir);
  return dir;
}

async function createPackStructure(
  packRoot: string,
  pack: { id: string; type: string; source: string; content: string | Buffer },
): Promise<void> {
  const [type, slug] = pack.id.split('/');
  const category = type === 'core' ? 'core' : `${type}s`;
  const packDir =
    type === 'core' ? join(packRoot, category) : join(packRoot, category, slug);
  await mkdir(packDir, { recursive: true });
  const sourcePath = join(packDir, pack.source);
  await mkdir(join(sourcePath, '..'), { recursive: true });
  await writeFile(sourcePath, pack.content);
}

function sourceError(action: Promise<unknown>): Promise<InstallationError> {
  return action.then(
    () => {
      throw new Error('Expected source operation to fail.');
    },
    (error) => {
      expect(error).toBeInstanceOf(InstallationError);
      return error as InstallationError;
    },
  );
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe('Source locator', () => {
  it('locates a valid core source', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'core/base',
      type: 'core',
      source: 'templates/base.md',
      content: 'Core content',
    });
    const path = await locatePackSource(
      packRoot,
      { id: 'core/base', type: 'core' },
      'templates/base.md',
    );
    expect(path).toContain('core/templates/base.md');
    const text = await readSourceText(
      path,
      { id: 'core/base', type: 'core' },
      'templates/base.md',
    );
    expect(text).toBe('Core content');
  });

  it('locates a valid language source', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/AGENTS.md',
      content: 'Go content',
    });
    const path = await locatePackSource(
      packRoot,
      { id: 'language/go', type: 'language' },
      'templates/AGENTS.md',
    );
    expect(path).toContain('languages/go/templates/AGENTS.md');
  });

  it('locates a valid framework source', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'framework/gin',
      type: 'framework',
      source: 'templates/gin.md',
      content: 'Framework content',
    });
    const path = await locatePackSource(
      packRoot,
      { id: 'framework/gin', type: 'framework' },
      'templates/gin.md',
    );
    expect(path).toContain('frameworks/gin/templates/gin.md');
  });

  it('rejects missing source file', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/exists.md',
      content: 'OK',
    });
    const error = await sourceError(
      locatePackSource(
        packRoot,
        { id: 'language/go', type: 'language' },
        'templates/missing.md',
      ),
    );
    expect(error.code).toBe('SOURCE_NOT_FOUND');
  });

  it('rejects source that is a directory', async () => {
    const packRoot = await tempDir();
    const packDir = join(packRoot, 'languages', 'go');
    await mkdir(join(packDir, 'templates', 'isadir'), { recursive: true });
    const error = await sourceError(
      locatePackSource(
        packRoot,
        { id: 'language/go', type: 'language' },
        'templates/isadir',
      ),
    );
    expect(error.code).toBe('INVALID_SOURCE');
  });

  it('rejects symbolic links in source path', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/real.md',
      content: 'Real',
    });
    const realPath = join(packRoot, 'languages', 'go', 'templates', 'real.md');
    const linkPath = join(packRoot, 'languages', 'go', 'templates', 'link.md');
    await symlink(realPath, linkPath);
    const error = await sourceError(
      locatePackSource(
        packRoot,
        { id: 'language/go', type: 'language' },
        'templates/link.md',
      ),
    );
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('rejects source with ancestor symbolic link', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/inner/real.md',
      content: 'Inner',
    });
    const templatesDir = join(packRoot, 'languages', 'go', 'templates');
    const linkDir = join(packRoot, 'languages', 'go', 'templates_link');
    await symlink(templatesDir, linkDir);
    // Use path through the symlink directory
    const error = await sourceError(
      locatePackSource(
        packRoot,
        { id: 'language/go', type: 'language' },
        'templates_link/inner/real.md',
      ),
    );
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('rejects source traversal escaping pack directory', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/safe.md',
      content: 'Safe',
    });
    const error = await sourceError(
      locatePackSource(
        packRoot,
        { id: 'language/go', type: 'language' },
        '../secret.md',
      ),
    );
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('rejects invalid UTF-8 source files', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/bad.md',
      content: '',
    });
    const badPath = join(packRoot, 'languages', 'go', 'templates', 'bad.md');
    await writeFile(badPath, Buffer.from([0xff, 0xfe, 0x80]));
    const error = await sourceError(
      readSourceText(
        badPath,
        { id: 'language/go', type: 'language' },
        'templates/bad.md',
      ),
    );
    expect(error.code).toBe('INVALID_SOURCE');
  });

  it('rejects pack root that is a symbolic link', async () => {
    const realRoot = await tempDir();
    const linkRoot = await tempDir();
    await rm(linkRoot, { recursive: true, force: true });
    await symlink(realRoot, linkRoot);
    await createPackStructure(realRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/base.md',
      content: 'OK',
    });
    const error = await sourceError(
      locatePackSource(
        linkRoot,
        { id: 'language/go', type: 'language' },
        'templates/base.md',
      ),
    );
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('rejects source physically escaping the trusted pack root', async () => {
    const packRoot = await tempDir();
    const outside = await tempDir();
    await writeFile(join(outside, 'evil.md'), 'evil');
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/ok.md',
      content: 'OK',
    });
    // Replace a pack ancestor directory with a symlink to outside
    const templatesDir = join(packRoot, 'languages', 'go', 'templates');
    await rm(templatesDir, { recursive: true, force: true });
    await symlink(outside, templatesDir);
    const error = await sourceError(
      locatePackSource(
        packRoot,
        { id: 'language/go', type: 'language' },
        'templates/evil.md',
      ),
    );
    expect(error.code).toBe('UNSAFE_PATH');
  });

  it('is independent of the current working directory', async () => {
    const packRoot = await tempDir();
    await createPackStructure(packRoot, {
      id: 'language/go',
      type: 'language',
      source: 'templates/base.md',
      content: 'CWD independent',
    });
    // Use an absolute pack root; the resolved path should not depend on process.cwd()
    const path = await locatePackSource(
      resolve(packRoot),
      { id: 'language/go', type: 'language' },
      'templates/base.md',
    );
    expect(resolve(path)).toBe(path);
  });

  describe('UTF-8 BOM preservation', () => {
    it('preserves UTF-8 BOM when decoding source', async () => {
      const packRoot = await tempDir();
      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      await createPackStructure(packRoot, {
        id: 'core/bom-test',
        type: 'core',
        source: 'templates/bom.md',
        content: bom.toString('utf-8') + 'BOM content',
      });
      const path = await locatePackSource(
        packRoot,
        { id: 'core/bom-test', type: 'core' },
        'templates/bom.md',
      );
      const text = await readSourceText(
        path,
        { id: 'core/bom-test', type: 'core' },
        'templates/bom.md',
      );
      // Verify BOM is preserved (should start with BOM characters)
      expect(text.startsWith('\ufeff')).toBe(true);
      expect(text).toContain('BOM content');
    });

    it('preserves UTF-8 BOM through installation', async () => {
      const packRoot = await tempDir();
      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      await createPackStructure(packRoot, {
        id: 'core/bom-install',
        type: 'core',
        source: 'templates/bom.md',
        content: bom.toString('utf-8') + 'Installation BOM content',
      });
      const path = await locatePackSource(
        packRoot,
        { id: 'core/bom-install', type: 'core' },
        'templates/bom.md',
      );
      const text = await readSourceText(
        path,
        { id: 'core/bom-install', type: 'core' },
        'templates/bom.md',
      );
      expect(text.startsWith('\ufeff')).toBe(true);
      expect(text).toContain('Installation BOM content');
    });

    it('rejects invalid UTF-8 with BOM prefix', async () => {
      const packRoot = await tempDir();
      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      const badBytes = Buffer.concat([bom, Buffer.from([0xff, 0xfe, 0x80])]);
      await createPackStructure(packRoot, {
        id: 'core/invalid-bom',
        type: 'core',
        source: 'templates/invalid.md',
        content: badBytes,
      });
      const path = await locatePackSource(
        packRoot,
        { id: 'core/invalid-bom', type: 'core' },
        'templates/invalid.md',
      );
      const error = await sourceError(
        readSourceText(
          path,
          { id: 'core/invalid-bom', type: 'core' },
          'templates/invalid.md',
        ),
      );
      expect(error.code).toBe('INVALID_SOURCE');
    });

    it('verifies exact bytes for BOM-preserved source using Buffer comparison', async () => {
      const packRoot = await tempDir();
      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      const content = 'BOM content';
      const expected = Buffer.concat([bom, Buffer.from(content, 'utf-8')]);
      await createPackStructure(packRoot, {
        id: 'core/buffer-bom',
        type: 'core',
        source: 'templates/buffer.md',
        content: expected,
      });
      const path = await locatePackSource(
        packRoot,
        { id: 'core/buffer-bom', type: 'core' },
        'templates/buffer.md',
      );
      const text = await readSourceText(
        path,
        { id: 'core/buffer-bom', type: 'core' },
        'templates/buffer.md',
      );
      const actualBytes = Buffer.from(text, 'utf-8');
      expect(actualBytes.equals(expected)).toBe(true);
    });

    it('handles UTF-8 source without BOM correctly', async () => {
      const packRoot = await tempDir();
      const content = 'No BOM content';
      const expected = Buffer.from(content, 'utf-8');
      await createPackStructure(packRoot, {
        id: 'core/no-bom',
        type: 'core',
        source: 'templates/no-bom.md',
        content,
      });
      const path = await locatePackSource(
        packRoot,
        { id: 'core/no-bom', type: 'core' },
        'templates/no-bom.md',
      );
      const text = await readSourceText(
        path,
        { id: 'core/no-bom', type: 'core' },
        'templates/no-bom.md',
      );
      const actualBytes = Buffer.from(text, 'utf-8');
      expect(actualBytes.equals(expected)).toBe(true);
      // Verify no BOM at start
      expect(text.startsWith('\ufeff')).toBe(false);
    });
  });
});
