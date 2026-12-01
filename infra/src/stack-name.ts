import type { Stage } from './stage.ts';

const CONCERN_PATTERN = /^[A-Z][A-Za-z0-9]*$/;

export function stackName(stage: Stage, concern: string): string {
  if (!CONCERN_PATTERN.test(concern)) {
    throw new Error(`Invalid concern "${concern}". Expected pattern ${CONCERN_PATTERN.source}`);
  }
  return `Enplace-${stage}-${concern}`;
}
