import { randomUUID } from 'node:crypto';
import {
  CreateTableCommand,
  DeleteTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  ListTablesCommand,
  ResourceNotFoundException,
} from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const DEFAULT_ENDPOINT = 'http://localhost:8000';

export function dynamoEndpoint(): string {
  const value = process.env.DYNAMODB_ENDPOINT;
  return value === undefined || value === '' ? DEFAULT_ENDPOINT : value;
}

export function uniqueTableName(): string {
  return `enplace-test-${randomUUID()}`;
}

function newClient(endpoint: string): DynamoDBClient {
  return new DynamoDBClient({
    endpoint,
    region: 'local',
    credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    maxAttempts: 1,
  });
}

export async function assertDynamoReachable(endpoint: string = dynamoEndpoint()): Promise<void> {
  const client = newClient(endpoint);
  try {
    await client.send(new ListTablesCommand({ Limit: 1 }), {
      abortSignal: AbortSignal.timeout(2000),
    });
  } catch {
    throw new Error(
      `DynamoDB Local is not reachable at ${endpoint}. Start it with: docker compose up -d`,
    );
  } finally {
    client.destroy();
  }
}

export interface TestTable {
  tableName: string;
  client: DynamoDBClient;
  doc: DynamoDBDocumentClient;
  destroy(): Promise<void>;
}

export async function createTestTable(): Promise<TestTable> {
  const endpoint = dynamoEndpoint();
  await assertDynamoReachable(endpoint);

  const tableName = uniqueTableName();
  const client = newClient(endpoint);
  const doc = DynamoDBDocumentClient.from(client);

  await client.send(
    new CreateTableCommand({
      TableName: tableName,
      AttributeDefinitions: [
        { AttributeName: 'PK', AttributeType: 'S' },
        { AttributeName: 'SK', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'PK', KeyType: 'HASH' },
        { AttributeName: 'SK', KeyType: 'RANGE' },
      ],
      BillingMode: 'PAY_PER_REQUEST',
    }),
  );

  for (let i = 0; i < 50; i++) {
    const { Table } = await client.send(new DescribeTableCommand({ TableName: tableName }));
    if (Table?.TableStatus === 'ACTIVE') break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  return {
    tableName,
    client,
    doc,
    async destroy() {
      try {
        await client.send(new DeleteTableCommand({ TableName: tableName }));
      } catch (error) {
        if (!(error instanceof ResourceNotFoundException)) throw error;
      } finally {
        doc.destroy();
        client.destroy();
      }
    },
  };
}
