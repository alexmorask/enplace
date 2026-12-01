import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { extractFilePath } from './format-file.mjs';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

function runHook(event: unknown) {
  return spawnSync('node', ['.kiro/hooks/format-file.mjs'], {
    cwd: repoRoot,
    input: typeof event === 'string' ? event : JSON.stringify(event),
    encoding: 'utf8',
  });
}

describe('extractFilePath', () => {
  it.each(['file_path', 'filePath', 'path'])('reads %s at the top level', (field) => {
    expect(extractFilePath({ [field]: '/a/b.ts' })).toBe('/a/b.ts');
  });

  it.each(['file_path', 'filePath', 'path'])('reads %s inside tool_input', (field) => {
    expect(extractFilePath({ tool_input: { [field]: '/a/b.ts' } })).toBe('/a/b.ts');
  });

  it('returns undefined when there is no path', () => {
    expect(extractFilePath({})).toBeUndefined();
    expect(extractFilePath({ tool_input: {} })).toBeUndefined();
    expect(extractFilePath({ file_path: 3 })).toBeUndefined();
    expect(extractFilePath(null)).toBeUndefined();
  });
});

describe('format-file.mjs wrapper', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'enplace-format-hook-'));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('formats a misformatted .ts file', () => {
    const file = join(dir, 'ugly.ts');
    writeFileSync(file, 'const   a  =   1\n');
    const result = runHook({ tool_input: { file_path: file } });
    expect(result.status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('const a = 1;\n');
  });

  it('leaves an unsupported file type unchanged and exits 0', () => {
    const file = join(dir, 'data.bin');
    const content = 'not   formatted  \x00\x01';
    writeFileSync(file, content);
    const result = runHook({ path: file });
    expect(result.status).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe(content);
  });

  it("exits non-zero with Prettier's error for a syntax error", () => {
    const file = join(dir, 'broken.ts');
    writeFileSync(file, 'const = ;\n');
    const result = runHook({ filePath: file });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('SyntaxError');
  });

  it('exits non-zero when the event has no path', () => {
    const result = runHook({});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('format-file: no file path in hook event');
  });
});
