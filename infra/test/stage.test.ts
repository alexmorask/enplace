import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ACCEPTED_STAGE_FORMS, parseStage, StageError } from '../src/stage.js';

const NUM_RUNS = 100;

const STAGE_PATTERN = /^(prod|dev|pr-[0-9]+|dev-[a-z0-9]+(-[a-z0-9]+)*)$/;

const alnumSegment = fc.stringMatching(/^[a-z0-9]+$/);

const acceptedStage = fc.oneof(
  fc.constantFrom('prod', 'dev'),
  fc.nat().map((n) => 'pr-' + n),
  fc
    .array(alnumSegment, { minLength: 1, maxLength: 5 })
    .map((segments) => 'dev-' + segments.join('-')),
);

describe('parseStage', () => {
  // Feature: enp-2-repo-scaffold-verify-gate, Property 4: Accepted stages are returned unchanged
  // **Validates: Requirements 7.1, 7.5**
  it('returns every accepted stage unchanged', () => {
    fc.assert(
      fc.property(acceptedStage, (stage) => {
        expect(parseStage(stage)).toBe(stage);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: enp-2-repo-scaffold-verify-gate, Property 5: Other stages are rejected with the accepted forms listed
  // **Validates: Requirements 7.5**
  it('rejects every other stage and lists the accepted forms', () => {
    const rejectedStage = fc.string({ minLength: 1 }).filter((s) => !STAGE_PATTERN.test(s));
    fc.assert(
      fc.property(rejectedStage, (stage) => {
        let error: unknown;
        try {
          parseStage(stage);
        } catch (e) {
          error = e;
        }
        expect(error).toBeInstanceOf(StageError);
        const message = (error as StageError).message;
        expect(message).toContain(stage);
        for (const form of ACCEPTED_STAGE_FORMS) {
          expect(message).toContain(form);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('parseStage edge cases', () => {
  function messageFor(stage: string | undefined): string {
    try {
      parseStage(stage);
    } catch (e) {
      expect(e).toBeInstanceOf(StageError);
      return (e as StageError).message;
    }
    throw new Error('expected parseStage to throw');
  }

  it('gives the same message for undefined and an empty string', () => {
    expect(messageFor('')).toBe(messageFor(undefined));
  });

  it('names ENPLACE_STAGE and shows an example command when the stage is missing', () => {
    const message = messageFor(undefined);
    expect(message).toContain('ENPLACE_STAGE');
    expect(message).toContain('ENPLACE_STAGE=dev pnpm synth');
  });

  it.each(['Prod', 'pr-', 'pr-1a', 'dev-'])('rejects %s and lists the accepted forms', (stage) => {
    const message = messageFor(stage);
    for (const form of ACCEPTED_STAGE_FORMS) {
      expect(message).toContain(form);
    }
  });

  it.each(['prod', 'dev', 'pr-42', 'dev-alex', 'dev-my-branch'])('accepts %s', (stage) => {
    expect(parseStage(stage)).toBe(stage);
  });
});
