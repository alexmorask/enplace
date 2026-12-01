import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Feature: enp-2-repo-scaffold-verify-gate, workspace structure checks
// **Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.5, 2.6, 3.1, 3.2, 3.5, 4.3, 5.1, 5.2, 11.1, 11.3, 11.6, 12.2**
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');

interface Json {
  [key: string]: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const stripComments = (text: string): string =>
  text
    .replace(/"(?:[^"\\]|\\.)*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => (m.startsWith('"') ? m : ''))
    .replace(/,(\s*[}\]])/g, '$1');
const readJson = (path: string): Json => JSON.parse(stripComments(read(path))) as Json;

const rootPkg = readJson('package.json');
const scripts = rootPkg.scripts as Record<string, string>;

describe('workspace', () => {
  it('declares engines.node and a pnpm 10 packageManager', () => {
    expect(typeof rootPkg.engines?.node).toBe('string');
    expect(rootPkg.packageManager).toMatch(/^pnpm@10/);
  });

  it('pins Node 24 in .nvmrc', () => {
    expect(read('.nvmrc').trim()).toBe('24');
  });

  it('enables engine-strict in .npmrc', () => {
    expect(read('.npmrc')).toMatch(/^engine-strict=true$/m);
  });

  it('covers the five directories in pnpm-workspace.yaml', () => {
    const globs = [
      ...read('pnpm-workspace.yaml').matchAll(/^\s*-\s*['"]?([^'"\n]+?)['"]?\s*$/gm),
    ].map((m) => m[1]!);
    for (const dir of ['apps', 'services', 'packages', 'infra', 'tests']) {
      expect(
        globs.some((g) => g === dir || g.startsWith(`${dir}/`)),
        dir,
      ).toBe(true);
    }
  });

  it('lists the five verify steps in order, each echoed and joined by &&', () => {
    const steps = [
      ['typecheck', 'typecheck'],
      ['lint', 'lint'],
      ['test', 'test'],
      ['synth', 'synth'],
      ['nag', 'nag'],
    ] as const;
    const expected = steps
      .map(([name, script]) => `echo '==> ${name}' && pnpm ${script}`)
      .join(' && ');
    expect(scripts.verify).toBe(expected);
  });

  it('defines the step scripts', () => {
    for (const name of ['typecheck', 'lint', 'test', 'synth', 'nag', 'format']) {
      expect(typeof scripts[name], name).toBe('string');
    }
  });

  it('sets strict: true in the base tsconfig', () => {
    expect(readJson('tsconfig.base.json').compilerOptions.strict).toBe(true);
  });

  it.each(['packages/core', 'infra', 'tests'])(
    '%s has a typecheck script and a strict-inheriting tsconfig',
    (dir) => {
      const pkg = readJson(`${dir}/package.json`);
      expect(typeof pkg.scripts?.typecheck).toBe('string');
      const tsconfig = readJson(`${dir}/tsconfig.json`);
      expect(String(tsconfig.extends)).toMatch(/tsconfig\.base\.json$/);
      expect(tsconfig.compilerOptions?.strict).toBeUndefined();
    },
  );

  it('has one eslint.config.mjs, at the root', () => {
    expect(existsSync(join(root, 'eslint.config.mjs'))).toBe(true);
    const nested = ['packages/core', 'infra', 'tests'].filter((d) =>
      readdirSync(join(root, d)).some((f) => f.startsWith('eslint.config.')),
    );
    expect(nested).toEqual([]);
  });

  it('defines the DynamoDB Local service on port 8000', () => {
    const compose = read('docker-compose.yml');
    expect(compose).toMatch(/^services:/m);
    expect(compose).toMatch(/:8000:8000/);
  });

  it('documents each command and the docs links in the README', () => {
    const readme = read('README.md');
    for (const cmd of [
      'pnpm verify',
      'pnpm typecheck',
      'pnpm lint',
      'pnpm test',
      'pnpm synth',
      'pnpm nag',
      'pnpm format',
    ]) {
      expect(readme, cmd).toContain(cmd);
    }
    expect(readme).toContain('.kiro/steering/');
    expect(readme).toMatch(/\]\(docs\/?\)/);
  });

  it('typechecks .kiro/hooks from the root typecheck script', () => {
    expect(scripts.typecheck).toContain('.kiro/hooks');
  });

  it('includes the hook tests in the Vitest config', () => {
    expect(read('vitest.config.ts')).toContain('.kiro/hooks/**/*.test.ts');
  });
});
