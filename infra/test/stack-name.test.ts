import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Stack } from 'aws-cdk-lib';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { stackName } from '../src/stack-name.js';
import { parseStage } from '../src/stage.js';

const NUM_RUNS = 100;
const alnumSegment = fc.stringMatching(/^[a-z0-9]+$/);
const acceptedStage = fc
  .oneof(
    fc.constantFrom('prod', 'dev'),
    fc.nat().map((n) => 'pr-' + n),
    fc
      .array(alnumSegment, { minLength: 1, maxLength: 5 })
      .map((segments) => 'dev-' + segments.join('-')),
  )
  .map((raw) => parseStage(raw));
const concern = fc.stringMatching(/^[A-Z][A-Za-z0-9]*$/);

describe('stack names', () => {
  // Feature: enp-2-repo-scaffold-verify-gate, Property 6: Stack names follow the naming form
  // **Validates: Requirements 7.2, 7.7**
  it('stackName starts with Enplace-<stage>- and ends with the concern', () => {
    fc.assert(
      fc.property(acceptedStage, concern, (stage, c) => {
        const name = stackName(stage, c);
        expect(name.startsWith(`Enplace-${stage}-`)).toBe(true);
        expect(name.endsWith(c)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: enp-2-repo-scaffold-verify-gate, Property 6: Stack names follow the naming form
  // **Validates: Requirements 7.2, 7.7**
  it('every stack in buildApp(stage) is named Enplace-<stage>-*', () => {
    const outdir = mkdtempSync(join(tmpdir(), 'enplace-stack-name-'));
    try {
      fc.assert(
        fc.property(acceptedStage, (stage) => {
          const app = buildApp(stage, outdir);
          const stacks = app.node.children.filter((c): c is Stack => Stack.isStack(c));
          expect(stacks.length).toBeGreaterThan(0);
          for (const stack of stacks) {
            expect(stack.stackName.startsWith(`Enplace-${stage}-`)).toBe(true);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    } finally {
      rmSync(outdir, { recursive: true, force: true });
    }
  });
});
