# Structure

Planned directory map. Directories appear as the scaffold and feature tickets land.

```
apps/        Applications. The React PWA lives here.
services/    Backend services. The GraphQL schema is services/api/schema.graphql; Lambda resolvers and Streams consumers live here too.
packages/    Shared TypeScript packages. packages/core holds key builders (src/keys.ts) and the grocery section mapping (src/sections.ts).
infra/       AWS CDK app. Stacks are named Enplace-<stage>-<Concern>.
tests/       Cross-package tests, including the household isolation tests.
docs/        Technical docs: architecture, data model, API, scaling plan.
design/      Design system files: tokens and screen boards.
```

DynamoDB keys are built only by `packages/core/src/keys.ts`.

Specs live in `.kiro/specs/enp-<number>-<short-slug>/` and record one ticket's plan. They are not updated after the ticket merges. Lasting knowledge goes in `docs/` and steering.
