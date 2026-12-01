# Tech

## Stack

- **Web app:** React PWA (Vite, TypeScript), served from S3 through CloudFront.
- **API:** GraphQL on AWS AppSync, with JS resolvers for simple reads and writes and TypeScript Lambda resolvers for limits, outside calls and computation.
- **Data:** single-table DynamoDB, on-demand, with Streams consumers for background work.
- **Infrastructure:** AWS CDK in TypeScript.
- **Billing:** Recurly (hosted fields, webhooks into API Gateway).
- **AI:** Amazon Bedrock, called only by the Estimate nutrition Lambda.
- **Tooling:** pnpm 10 workspace, Vitest and fast-check for tests, ESLint 9 and Prettier for lint and format. The CDK stage comes from the `ENPLACE_STAGE` environment variable.

## Key rules

- The household ID, member ID and role always come from the auth token, never from client input.
- Every request runs the membership check: read `HOUSEHOLD#<h>` / `MEMBER#<m>` using IDs from the token, and reject if missing. The only exception is `invite(code)`.
- Limits are enforced with conditional writes.

## Design docs

Read these before changing the matching area.

- [docs/architecture.md](../../docs/architecture.md): components, tenancy and authorization, environments, reliability, key flows and key decisions.
- [docs/data-model.md](../../docs/data-model.md): the single table, item keys (such as how a household member is stored), access patterns and Streams consumers.
- [docs/api.md](../../docs/api.md): the AppSync GraphQL operations, which resolver type each uses, and the Recurly webhook endpoint.
- [docs/scaling-plan.md](../../docs/scaling-plan.md): what holds at 10,000 households and what changes at 1,000,000.
