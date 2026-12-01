import { buildApp } from '../src/app';
import { parseStage, StageError, STAGE_ENV_VAR } from '../src/stage';

try {
  const stage = parseStage(process.env[STAGE_ENV_VAR]);
  buildApp(stage).synth();
} catch (error) {
  if (error instanceof StageError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
