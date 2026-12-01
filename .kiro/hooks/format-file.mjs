import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PATH_FIELDS = ['file_path', 'filePath', 'path'];

/**
 * Returns the first present path field of a hook event, looking at the top
 * level first and then one level inside `tool_input`.
 * @param {unknown} event
 * @returns {string | undefined}
 */
export function extractFilePath(event) {
  if (typeof event !== 'object' || event === null) return undefined;
  const record = /** @type {Record<string, unknown>} */ (event);
  const nested = record['tool_input'];
  const scopes = [record];
  if (typeof nested === 'object' && nested !== null) {
    scopes.push(/** @type {Record<string, unknown>} */ (nested));
  }
  for (const scope of scopes) {
    for (const field of PATH_FIELDS) {
      const value = scope[field];
      if (typeof value === 'string' && value !== '') return value;
    }
  }
  return undefined;
}

function main() {
  let event;
  try {
    event = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    event = undefined;
  }
  const filePath = extractFilePath(event);
  if (filePath === undefined) {
    process.stderr.write('format-file: no file path in hook event\n');
    process.exit(1);
  }
  const result = spawnSync(
    'pnpm',
    ['exec', 'prettier', '--write', '--ignore-unknown', '--', filePath],
    { encoding: 'utf8' },
  );
  if (result.error || result.status !== 0) {
    process.stderr.write(result.stderr || String(result.error ?? ''));
    process.exit(1);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
