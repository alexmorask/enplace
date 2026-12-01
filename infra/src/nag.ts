import { Aspects, type App, Stack } from 'aws-cdk-lib';
import { Annotations, Match } from 'aws-cdk-lib/assertions';
import { AwsSolutionsChecks } from 'cdk-nag';

// cdk-nag is pinned to the 2.x line on purpose. cdk-nag 3.x no longer is an
// aspect: it is a policy validation plugin (`Validations.of(app).addPlugins`)
// and reports through the synth validation report, not annotations. Adding it
// with `Aspects.of(app).add` fails with "aspect.visit is not a function".
// 2.x works with aws-cdk-lib 2.x and reports findings as error annotations,
// which is what checkWithNag reads.

export interface NagFinding {
  stack: string;
  path: string;
  message: string;
}

export function checkWithNag(app: App): NagFinding[] {
  // Must be added before the first synth: aspects run during synthesis, and
  // Annotations.fromStack synthesizes the app.
  Aspects.of(app).add(new AwsSolutionsChecks({ verbose: true }));

  const findings: NagFinding[] = [];
  for (const child of app.node.children) {
    if (!Stack.isStack(child)) continue;
    const matches = Annotations.fromStack(child).findError(
      '*',
      Match.stringLikeRegexp('AwsSolutions-.*'),
    );
    for (const match of matches) {
      findings.push({
        stack: child.stackName,
        path: match.id,
        message: String(match.entry.data),
      });
    }
  }
  return findings;
}
