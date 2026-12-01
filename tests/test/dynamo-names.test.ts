import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { uniqueTableName } from '../src/dynamo';

describe('uniqueTableName', () => {
  // Feature: enp-2-repo-scaffold-verify-gate, Property 7: Test table names are unique and valid
  // **Validates: Requirements 5.6**
  it('returns pairwise distinct names that are valid DynamoDB table names', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 200 }), (n) => {
        const names = Array.from({ length: n }, () => uniqueTableName());
        expect(new Set(names).size).toBe(n);
        for (const name of names) {
          expect(name).toMatch(/^[A-Za-z0-9_.-]{3,255}$/);
        }
      }),
      { numRuns: 100 },
    );
  });
});
