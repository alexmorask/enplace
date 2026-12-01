import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertDynamoReachable, createTestTable, type TestTable } from '../src/dynamo.js';

describe('DynamoDB Local', () => {
  let table: TestTable;

  beforeAll(async () => {
    table = await createTestTable();
  });

  afterAll(async () => {
    await table?.destroy();
  });

  it('reads back each written item unchanged with a consistent read', async () => {
    const items = [
      { PK: 'HOUSEHOLD#h1', SK: 'PROFILE', name: 'Morask', createdAt: 1700000000 },
      { PK: 'HOUSEHOLD#h1', SK: 'MEMBER#m1', displayName: 'Alex', role: 'owner' },
      { PK: 'USER#l1', SK: 'MEMBERSHIP', householdId: 'h1', tags: ['a', 'b'], active: true },
    ];

    for (const item of items) {
      await table.doc.send(new PutCommand({ TableName: table.tableName, Item: item }));
    }

    for (const item of items) {
      const { Item } = await table.doc.send(
        new GetCommand({
          TableName: table.tableName,
          Key: { PK: item.PK, SK: item.SK },
          ConsistentRead: true,
        }),
      );
      expect(Item).toEqual(item);
    }
  });
});

describe('assertDynamoReachable', () => {
  it('tells the developer to run docker compose up -d when the port is closed', async () => {
    await expect(assertDynamoReachable('http://127.0.0.1:1')).rejects.toThrow(
      'docker compose up -d',
    );
  });
});
