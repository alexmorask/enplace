import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Stack, Token } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { parseStage } from '../src/stage';

const here = dirname(fileURLToPath(import.meta.url));
const infraDir = join(here, '..');

const outdirs: string[] = [];
function tempOutdir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'enplace-app-test-'));
  outdirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of outdirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function dataStack(stageName: string): Stack {
  const app = buildApp(parseStage(stageName), tempOutdir());
  const stack = app.node.children.find(
    (c): c is Stack => Stack.isStack(c) && c.stackName === `Enplace-${stageName}-Data`,
  );
  if (!stack) throw new Error('Data stack not found');
  return stack;
}

describe('buildApp', () => {
  // Validates: Requirements 7.8
  it('has the Data stack named Enplace-dev-Data', () => {
    const app = buildApp(parseStage('dev'), tempOutdir());
    const names = app.node.children.filter(Stack.isStack).map((s) => s.stackName);
    expect(names).toEqual(['Enplace-dev-Data']);
  });

  // Validates: Requirements 7.8
  it('defines the table settings', () => {
    const template = Template.fromStack(dataStack('dev'));
    template.resourceCountIs('AWS::DynamoDB::Table', 1);
    template.hasResourceProperties('AWS::DynamoDB::Table', {
      TableName: 'Enplace-dev-Data',
      KeySchema: [
        { AttributeName: 'PK', KeyType: 'HASH' },
        { AttributeName: 'SK', KeyType: 'RANGE' },
      ],
      AttributeDefinitions: [
        { AttributeName: 'PK', AttributeType: 'S' },
        { AttributeName: 'SK', AttributeType: 'S' },
      ],
      BillingMode: 'PAY_PER_REQUEST',
      StreamSpecification: { StreamViewType: 'NEW_AND_OLD_IMAGES' },
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
    });
  });

  it('deletes the table with the stack for dev and retains it for prod', () => {
    Template.fromStack(dataStack('dev')).hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Delete',
    });
    Template.fromStack(dataStack('prod')).hasResource('AWS::DynamoDB::Table', {
      DeletionPolicy: 'Retain',
    });
  });

  // Validates: Requirements 8.1
  it('leaves account and region unresolved so synth needs no AWS credentials', () => {
    const stack = dataStack('dev');
    expect(Token.isUnresolved(stack.account)).toBe(true);
    expect(Token.isUnresolved(stack.region)).toBe(true);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.ts'))
    .map((e) => join(e.parentPath, e.name));
}

describe('source scan', () => {
  // Validates: Requirements 7.6
  it('uses the Enplace- literal only in stack-name.ts', () => {
    const files = [...sourceFiles(join(infraDir, 'src')), ...sourceFiles(join(infraDir, 'bin'))];
    expect(files.length).toBeGreaterThan(0);
    const offenders = files
      .filter((f) => !f.endsWith(join('src', 'stack-name.ts')))
      .filter((f) => readFileSync(f, 'utf8').includes('Enplace-'));
    expect(offenders).toEqual([]);
    const own = readFileSync(join(infraDir, 'src', 'stack-name.ts'), 'utf8');
    expect(own).toContain('Enplace-');
  });

  // Validates: Requirements 8.1
  it('keeps cdk-nag out of the synth entrypoints', () => {
    for (const file of [join(infraDir, 'bin', 'app.ts'), join(infraDir, 'src', 'app.ts')]) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/cdk-nag/);
      expect(source, file).not.toMatch(/['"](\.\.?\/)+(src\/)?nag['"]/);
    }
  });
});
