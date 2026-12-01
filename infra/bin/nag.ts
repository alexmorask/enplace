import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app';
import { checkWithNag } from '../src/nag';
import { parseStage, StageError, STAGE_ENV_VAR } from '../src/stage';

let outdir: string | undefined;
try {
  const stage = parseStage(process.env[STAGE_ENV_VAR]);
  outdir = mkdtempSync(join(tmpdir(), 'enplace-nag-'));
  const findings = checkWithNag(buildApp(stage, outdir));
  if (findings.length === 0) {
    console.log('cdk-nag: no findings');
  } else {
    for (const finding of findings) {
      console.log(`${finding.stack} ${finding.path} ${finding.message}`);
    }
    process.exitCode = 1;
  }
} catch (error) {
  if (error instanceof StageError) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  if (outdir) rmSync(outdir, { recursive: true, force: true });
}
