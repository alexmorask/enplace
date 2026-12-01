import { App, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import { AttributeType, BillingMode, StreamViewType, Table } from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';
import type { Stage } from './stage';
import { stackName } from './stack-name';

interface DataStackProps extends StackProps {
  stage: Stage;
}

export class DataStack extends Stack {
  readonly table: Table;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    const { stage, ...stackProps } = props;
    super(scope, id, stackProps);

    this.table = new Table(this, 'Table', {
      tableName: stackName(stage, 'Data'),
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      stream: StreamViewType.NEW_AND_OLD_IMAGES,
      timeToLiveAttribute: 'expiresAt',
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: stage === 'prod' ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });
  }
}

export function buildApp(stage: Stage, outdir?: string): App {
  const app = new App({ outdir });
  const name = stackName(stage, 'Data');
  new DataStack(app, name, { stackName: name, stage });
  return app;
}
