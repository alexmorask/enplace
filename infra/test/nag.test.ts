import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App, Stack } from 'aws-cdk-lib';
import { Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { describe, expect, it } from 'vitest';
import { checkWithNag } from '../src/nag';

describe('checkWithNag', () => {
  // Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6
  it('reports a finding for an unencrypted bucket in a throwaway app', () => {
    const outdir = mkdtempSync(join(tmpdir(), 'enplace-nag-test-'));
    try {
      // Own App and outdir: nothing here touches the real CDK app output.
      const app = new App({ outdir });
      const stack = new Stack(app, 'NagTestStack');
      new Bucket(stack, 'Unencrypted', { encryption: BucketEncryption.UNENCRYPTED });

      const findings = checkWithNag(app);

      expect(findings.some((f) => f.path.includes('Unencrypted'))).toBe(true);
    } finally {
      rmSync(outdir, { recursive: true, force: true });
    }
  });
});
