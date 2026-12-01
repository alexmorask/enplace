export type Stage = string & { readonly __brand: 'Stage' };

export class StageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StageError';
  }
}

export const STAGE_ENV_VAR = 'ENPLACE_STAGE';

export const ACCEPTED_STAGE_FORMS = ['prod', 'dev', 'pr-<number>', 'dev-<name>'] as const;

const STAGE_PATTERN = /^(prod|dev|pr-[0-9]+|dev-[a-z0-9]+(-[a-z0-9]+)*)$/;

export function parseStage(raw: string | undefined): Stage {
  if (raw === undefined || raw === '') {
    throw new StageError(
      `Stage is missing. Set ${STAGE_ENV_VAR}, for example: ${STAGE_ENV_VAR}=dev pnpm synth`,
    );
  }
  if (!STAGE_PATTERN.test(raw)) {
    throw new StageError(
      `Invalid stage "${raw}". Accepted forms: ${ACCEPTED_STAGE_FORMS.join(', ')}`,
    );
  }
  return raw as Stage;
}
