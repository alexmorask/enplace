# enplace

Enplace is a meal planner for households that meal prep: plan a batch once, spread it across the week's meals, build the grocery list from what the batches need, and always know what to cook next. It is a React PWA on AWS (AppSync, Lambda, DynamoDB, CDK) with Recurly billing, built spec-first with Kiro from Linear tickets.

- Product docs (Notion): [Product Brief](https://app.notion.com/p/4230626c6d1c81aeb1e8f3f0183bd019), [Features](https://app.notion.com/p/4230626c6d1c818d867af40ee7dbdebe)
- Technical docs: [`docs/`](docs/) ([architecture](docs/architecture.md), [data model](docs/data-model.md), [API](docs/api.md), [scaling plan](docs/scaling-plan.md))

## Prerequisites

- Node 24
- pnpm 10
- Docker
- A macOS or Linux shell

## Setup

1. Clone the repo.
2. Start DynamoDB Local: `docker compose up -d`
3. Install dependencies: `pnpm install`

## Commands

Run these from the repo root.

| Command          | What it does                                                 |
| ---------------- | ------------------------------------------------------------ |
| `pnpm verify`    | Runs the full gate: typecheck, lint, test, synth, cdk-nag.   |
| `pnpm typecheck` | Type-checks every package with strict TypeScript.            |
| `pnpm lint`      | Lints the whole repo. Any warning fails.                     |
| `pnpm test`      | Runs all tests. Needs DynamoDB Local running.                |
| `pnpm synth`     | Synthesizes the CDK app with the `dev` stage.                |
| `pnpm nag`       | Runs the cdk-nag AwsSolutions checks on the CDK app (`dev`). |
| `pnpm format`    | Formats the files you give it, for example `pnpm format .`.  |

## The verify gate

`pnpm verify` runs five steps in this order:

1. typecheck
2. lint
3. test
4. synth
5. cdk-nag

It prints the name of each step as it starts. It stops at the first failure and exits with a non-zero code. Every pull request must pass it.

## Choosing a stage

The CDK app needs a stage. Set it with `ENPLACE_STAGE`. Stack names look like `Enplace-<stage>-<Concern>`.

Accepted stages:

- `prod`
- `dev`
- `pr-<number>`
- `dev-<name>`

If the stage is missing or empty, the app fails with:

```
Stage is missing. Set ENPLACE_STAGE, for example: ENPLACE_STAGE=dev pnpm synth
```

The root `pnpm synth` and `pnpm nag` always use `dev`. To use another stage, run:

```
ENPLACE_STAGE=<stage> pnpm --filter @enplace/infra run synth
```

## DynamoDB Local

`docker compose up -d` starts DynamoDB Local on port 8000, bound to localhost. Data is kept in memory, so restarting the container gives you a clean slate. Tests read the endpoint from `DYNAMODB_ENDPOINT` and default to `http://localhost:8000`. Set it to use a different one.

If tests cannot reach DynamoDB Local, they tell you to run `docker compose up -d`.

## More docs

- [`.kiro/steering/`](.kiro/steering/): product, tech and structure notes for people and tools working in the repo.
- [`docs/`](docs/): technical design.
