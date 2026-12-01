/** A full DynamoDB primary key. */
export interface Key {
  PK: string;
  SK: string;
}

/** A partition key plus a sort-key prefix, for `begins_with(SK, :skPrefix)` queries. */
export interface PrefixKey {
  PK: string;
  skPrefix: string;
}

/** Thrown when a key builder gets an ID that cannot be part of a key. */
export class InvalidKeyIdError extends Error {
  readonly argument: string;

  constructor(argument: string) {
    super(`${argument} must be a non-empty string without "#"`);
    this.name = 'InvalidKeyIdError';
    this.argument = argument;
  }
}

function assertKeyId(name: string, value: unknown): asserts value is string {
  if (typeof value !== 'string' || value === '' || value.includes('#')) {
    throw new InvalidKeyIdError(name);
  }
}

/** `USER#<loginId>` / `MEMBERSHIP` */
export function loginMembershipKey(loginId: string): Key {
  assertKeyId('loginId', loginId);
  return { PK: `USER#${loginId}`, SK: 'MEMBERSHIP' };
}

/** `HOUSEHOLD#<householdId>` / `PROFILE` */
export function householdProfileKey(householdId: string): Key {
  assertKeyId('householdId', householdId);
  return { PK: `HOUSEHOLD#${householdId}`, SK: 'PROFILE' };
}

/** `HOUSEHOLD#<householdId>` / `MEMBER#<memberId>` */
export function memberKey(householdId: string, memberId: string): Key {
  assertKeyId('householdId', householdId);
  assertKeyId('memberId', memberId);
  return { PK: `HOUSEHOLD#${householdId}`, SK: `MEMBER#${memberId}` };
}

/** `HOUSEHOLD#<householdId>` with sort-key prefix `MEMBER#` (list members). */
export function memberPrefix(householdId: string): PrefixKey {
  assertKeyId('householdId', householdId);
  return { PK: `HOUSEHOLD#${householdId}`, skPrefix: 'MEMBER#' };
}
