import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import {
  InvalidKeyIdError,
  householdProfileKey,
  loginMembershipKey,
  memberKey,
  memberPrefix,
} from '../src/index';

/** Non-empty ID without "#". */
const validId = fc.string({ minLength: 1 }).filter((s) => !s.includes('#'));

describe('key builders: properties', () => {
  // Feature: enp-2-repo-scaffold-verify-gate, Property 1: Key builders return the documented shapes
  // **Validates: Requirements 6.2, 6.3, 6.4, 6.5**
  it('Property 1: Key builders return the documented shapes', () => {
    fc.assert(
      fc.property(validId, validId, validId, (loginId, householdId, memberId) => {
        expect(loginMembershipKey(loginId)).toEqual({
          PK: 'USER#' + loginId,
          SK: 'MEMBERSHIP',
        });
        expect(householdProfileKey(householdId)).toEqual({
          PK: 'HOUSEHOLD#' + householdId,
          SK: 'PROFILE',
        });
        expect(memberKey(householdId, memberId)).toEqual({
          PK: 'HOUSEHOLD#' + householdId,
          SK: 'MEMBER#' + memberId,
        });
        expect(memberPrefix(householdId)).toEqual({
          PK: 'HOUSEHOLD#' + householdId,
          skPrefix: 'MEMBER#',
        });
      }),
      { numRuns: 100 },
    );
  });

  // Feature: enp-2-repo-scaffold-verify-gate, Property 2: Key round trip
  // **Validates: Requirements 6.14**
  it('Property 2: Key round trip', () => {
    fc.assert(
      fc.property(validId, validId, validId, (loginId, householdId, memberId) => {
        const login = loginMembershipKey(loginId);
        const loginPk = login.PK.split('#');
        expect(loginPk).toHaveLength(2);
        expect(loginPk[1]).toBe(loginId);
        expect(login.SK.split('#')).toHaveLength(1);

        const profile = householdProfileKey(householdId);
        const profilePk = profile.PK.split('#');
        expect(profilePk).toHaveLength(2);
        expect(profilePk[1]).toBe(householdId);
        expect(profile.SK.split('#')).toHaveLength(1);

        const member = memberKey(householdId, memberId);
        const memberPk = member.PK.split('#');
        const memberSk = member.SK.split('#');
        expect(memberPk).toHaveLength(2);
        expect(memberPk[1]).toBe(householdId);
        expect(memberSk).toHaveLength(2);
        expect(memberSk[1]).toBe(memberId);
      }),
      { numRuns: 100 },
    );
  });
});

/** Empty string, or a string with "#" inserted at a random index. */
const invalidId = fc.oneof(
  fc.constant(''),
  fc
    .tuple(fc.string(), fc.nat())
    .map(([s, i]) => s.slice(0, i % (s.length + 1)) + '#' + s.slice(i % (s.length + 1))),
);

function expectNamed(fn: () => unknown, argument: string): void {
  let thrown: unknown;
  try {
    fn();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(InvalidKeyIdError);
  const err = thrown as InvalidKeyIdError;
  expect(err.argument).toBe(argument);
  expect(err.message).toContain(argument);
}

describe('key builders: invalid IDs', () => {
  // Feature: enp-2-repo-scaffold-verify-gate, Property 3: Invalid IDs are rejected and the argument is named
  // **Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12**
  it('Property 3: Invalid IDs are rejected and the argument is named', () => {
    fc.assert(
      fc.property(invalidId, validId, (bad, good) => {
        expectNamed(() => loginMembershipKey(bad), 'loginId');
        expectNamed(() => householdProfileKey(bad), 'householdId');
        expectNamed(() => memberPrefix(bad), 'householdId');
        expectNamed(() => memberKey(bad, good), 'householdId');
        expectNamed(() => memberKey(good, bad), 'memberId');
      }),
      { numRuns: 100 },
    );
  });
});
describe('key builders: cases', () => {
  // **Validates: Requirements 6.13**
  describe('loginMembershipKey', () => {
    it('returns the key for a valid ID', () => {
      expect(loginMembershipKey('abc')).toEqual({ PK: 'USER#abc', SK: 'MEMBERSHIP' });
    });
    it('rejects an empty ID', () => {
      expectNamed(() => loginMembershipKey(''), 'loginId');
    });
    it('rejects an ID containing "#"', () => {
      expectNamed(() => loginMembershipKey('a#b'), 'loginId');
    });
  });
  describe('householdProfileKey', () => {
    it('returns the key for a valid ID', () => {
      expect(householdProfileKey('h1')).toEqual({ PK: 'HOUSEHOLD#h1', SK: 'PROFILE' });
    });
    it('rejects an empty ID', () => {
      expectNamed(() => householdProfileKey(''), 'householdId');
    });
    it('rejects an ID containing "#"', () => {
      expectNamed(() => householdProfileKey('h#1'), 'householdId');
    });
  });
  describe('memberKey', () => {
    it('returns the key for valid IDs', () => {
      expect(memberKey('h1', 'm1')).toEqual({ PK: 'HOUSEHOLD#h1', SK: 'MEMBER#m1' });
    });
    it('rejects an empty householdId', () => {
      expectNamed(() => memberKey('', 'm1'), 'householdId');
    });
    it('rejects a householdId containing "#"', () => {
      expectNamed(() => memberKey('h#1', 'm1'), 'householdId');
    });
    it('rejects an empty memberId', () => {
      expectNamed(() => memberKey('h1', ''), 'memberId');
    });
    it('rejects a memberId containing "#"', () => {
      expectNamed(() => memberKey('h1', 'm#1'), 'memberId');
    });
  });
  describe('memberPrefix', () => {
    it('returns the key for a valid ID', () => {
      expect(memberPrefix('h1')).toEqual({ PK: 'HOUSEHOLD#h1', skPrefix: 'MEMBER#' });
    });
    it('rejects an empty ID', () => {
      expectNamed(() => memberPrefix(''), 'householdId');
    });
    it('rejects an ID containing "#"', () => {
      expectNamed(() => memberPrefix('h#1'), 'householdId');
    });
  });
});
