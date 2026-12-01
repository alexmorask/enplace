# API

The app talks to one GraphQL API on AWS AppSync. The schema lives in `services/api/schema.graphql`; TypeScript types are generated from it with `pnpm codegen`.

## Resolvers

- **JS resolvers** (run inside AppSync) for straight reads and writes.
- **Lambda resolvers** (TypeScript) when an operation checks a plan limit, calls an outside service (Recurly, Bedrock, Cognito), or computes something.
- **Every resolver is a pipeline that starts with the membership check:** read `HOUSEHOLD#<h> / MEMBER#<m>` using the IDs from the token, and reject the request if it's missing. The only exception is `invite(code)`, which needs a signed-in user but no membership.

## Operations

The "Op" column refers to the access patterns in the [data model](data-model.md#access-patterns).

| Field | Kind | Resolver | Op |
|---|---|---|---|
| `me` | Query | JS | 1 |
| `household` (profile and members) | Query | JS | 4, 20 |
| `week(weekOf)` (meals and batches) | Query | JS | 9 |
| `groceryList(weekOf)` | Query | Lambda | 17 |
| `recipes` | Query | JS | 12 |
| `recipe(id)` | Query | JS | 13 |
| `invite(code)` | Query | JS, no membership check | 6 |
| `inbox(after)` | Query | JS | 19 |
| `usage` | Query | JS | 20 |
| `createHousehold` | Mutation | Lambda | 2 |
| `addPerson` | Mutation | Lambda | 3 |
| `createInvite(memberId?)` | Mutation | JS, owner only | 5 |
| `acceptInvite` | Mutation | Lambda | 7 |
| `removeMember`, `leaveHousehold` | Mutation | Lambda | 8 |
| `addBatch`, `addQuickMeal` | Mutation | Lambda | 10, 11 |
| `updateMeal`, `skipMeal`, `moveMeal`, `setBatchMade` | Mutation | JS | 11 |
| `saveRecipe`, `deleteRecipe` | Mutation | JS | 14 |
| `importRecipes` | Mutation | Lambda | 15 |
| `estimateNutrition` | Mutation | Lambda | 16 |
| `checkOff`, `uncheck`, `addGroceryItem`, `setUsuallyHave`, `moveToSection` | Mutation | JS | 18 |
| `markRead` | Mutation | JS | 19 |
| `startProTrial`, `cancelPro`, `updatePaymentMethod` | Mutation | Lambda, owner only | 21 |
| `deleteAccount` | Mutation | Lambda | 8 |
| `onWeekChanged(weekOf)` | Subscription | Filtered to the token's household | 9, 18 |
| `onNotification` | Subscription | Filtered to the token's member | 19 |

Subscription filters always use the household and member from the token, never from the client's arguments.

## Outside GraphQL

- **Recurly webhooks:** `POST /webhooks/recurly` on API Gateway, handled by the receiver Lambda. It verifies the `recurly-signature` header (HMAC-SHA256 over `<timestamp>.<raw body>`), stores the event once by ID, and returns 200.
