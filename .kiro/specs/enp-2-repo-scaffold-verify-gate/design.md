# Design Document

## Overview

ENP-2 turns the empty repository into a pnpm workspace with one gate command, `pnpm verify`. The gate runs five steps in a fixed order: typecheck, lint, test, synth, cdk-nag. It also adds a DynamoDB Local test harness, the first key builders in `packages/core`, a CDK app with stage handling and one real stack, a Kiro format hook, and the README.

Main decisions:

| Decision | Choice | Reason |
|---|---|---|
| Gate composition | A `&&` chain of root scripts, each step announced with `echo` | Stops at the first failure with no custom runner code. |
| cdk-nag vs synth | Two entrypoints over one `buildApp()`. Only the nag entrypoint attaches `AwsSolutionsChecks`. | Plain synth never runs the rule pack, so it cannot fail on findings. See [Synth and nag separation](#synth-and-nag-separation). |
| Stage input | Environment variable `ENPLACE_STAGE` | One mechanism that works for the CDK CLI and for the plain Node nag entrypoint. |
| Test runner | Vitest, one root config, plus fast-check | Matches the Vite stack in `tech.md`. |
| Linter and formatter | ESLint 9 (flat config, typescript-eslint) and Prettier | Standard for a React and TypeScript repo. The linter has no style rules, so the two do not conflict. |
| Node 24 enforcement | `engines.node` plus `engine-strict=true` in `.npmrc` | pnpm 10 rejects an install on another Node version. Checked, see [Pinned toolchain](#pinned-toolchain). |

Research notes that shaped the design:

- The CDK CLI fails `cdk synth` when the cloud assembly holds error-level annotations. `App.synth()` called from code does not fail on them. cdk-nag reports every finding as an error-level annotation, so attaching the pack in the CLI path would fail the synth step.
- cdk-nag documents `Annotations.fromStack(stack).findError('*', Match.stringLikeRegexp('AwsSolutions-.*'))` as the way to read findings in code. The design uses that for both the Nag_Step and the Nag_Test.
- pnpm 10 was run against a root `package.json` with an `engines.node` range that excludes the running Node. The install exited 1 with `ERR_PNPM_UNSUPPORTED_ENGINE` and printed the expected range. Any Node outside the range fails the same way.
- Kiro hook files live in `.kiro/hooks/*.json` with `"version": "v1"`. File triggers (`PostFileSave`, `PostFileCreate`) take a regex `matcher` on the file path. A command action gets the event as JSON on stdin. The Kiro docs do not publish the stdin field names, so the hook wrapper reads the path tolerantly and an implementation check confirms it (see [Format hook](#format-hook)).

## Architecture

### Repository layout

```
.kiro/hooks/            format-on-save.json, format-file.mjs, format-file.test.ts, tsconfig.json
.nvmrc                  24
.npmrc                  engine-strict=true
.prettierrc.json, .prettierignore
docker-compose.yml
eslint.config.mjs
package.json            root scripts, engines, packageManager
pnpm-workspace.yaml
tsconfig.base.json
vitest.config.ts
apps/.gitkeep           placeholder, no code (ENP-6)
services/.gitkeep       placeholder, no code (ENP-8)
packages/core/          @enplace/core: src/keys.ts, src/index.ts, test/keys.test.ts
infra/                  @enplace/infra: bin/app.ts, bin/nag.ts, src/*, test/*, cdk.json
tests/                  @enplace/tests: src/dynamo.ts, test/*.test.ts
```

`.gitignore` gains `cdk.out/` (the CDK output directory is not listed today). Workspace packages are named `@enplace/core`, `@enplace/infra` and `@enplace/tests`. Packages are consumed as TypeScript source: `@enplace/core` exports `./src/index.ts` and no build step exists. Tools that run TypeScript (CDK app, nag script) use `tsx`.

### Gate flow

```mermaid
flowchart LR
    V["pnpm verify"] --> T[typecheck] --> L[lint] --> Te[test] --> S[synth] --> N[nag]
    T -. non-zero exit .-> X[stop, exit non-zero]
    L -. non-zero exit .-> X
    Te -. non-zero exit .-> X
    S -. non-zero exit .-> X
    N -. non-zero exit .-> X
    N --> OK[exit 0]
```

### Synth and nag separation

Both steps build the same stacks through `buildApp(stage, outdir?)` in `infra/src/app.ts`. `buildApp` never touches cdk-nag. The two entrypoints differ in what they do after building:

| | Synth_Step (`infra/bin/app.ts`) | Nag_Step (`infra/bin/nag.ts`) |
|---|---|---|
| Run by | `cdk synth` (CDK CLI, `app` in `cdk.json`) | `tsx bin/nag.ts` (plain Node) |
| Rule pack | Not attached | `checkWithNag(app)` attaches `AwsSolutionsChecks` |
| Output directory | `infra/cdk.out` | A temp directory (`os.tmpdir()`), so the nag run never overwrites `cdk.out` |
| Fails on | Construct errors, invalid stage, template validation errors | Any `AwsSolutions-*` error finding, plus everything the Synth_Step fails on |

How each requirement is met:

- **Plain synth never runs the pack.** `bin/app.ts` never imports `infra/src/nag.ts`. No flag exists that turns the pack on in the CDK CLI path, so an error finding cannot fail the Synth_Step. A source-scan test asserts `bin/app.ts` and `src/app.ts` do not import `cdk-nag`.
- **The Nag_Step fails with a non-zero exit and prints findings.** cdk-nag errors are annotations, and `app.synth()` called from code does not throw on them (only the CLI does). So `checkWithNag` reads them itself. `bin/nag.ts` prints each finding and sets `process.exitCode = 1` when the list is not empty. When the list is empty, it prints `cdk-nag: no findings` and exits 0.
- **Suppressions** use `NagSuppressions.addResourceSuppressions(resource, [{ id, reason }])` next to the resource. cdk-nag rejects a reason shorter than 10 characters, so a suppression without a written reason cannot be recorded. The V1 stack needs none.

The shared function in `infra/src/nag.ts`:

```ts
export interface NagFinding {
  stack: string;      // stack name, for example Enplace-dev-Data
  path: string;       // construct path of the resource
  message: string;    // "AwsSolutions-S1: ..." (verbose text from cdk-nag)
}

// Attaches the AwsSolutions pack to every construct under `app`, synthesizes,
// and returns every error-level AwsSolutions finding on every stack.
export function checkWithNag(app: App): NagFinding[];
```

Inside `checkWithNag`:

1. `Aspects.of(app).add(new AwsSolutionsChecks({ verbose: true }))`. The Aspect runs during synthesis, so it is added before the first `synth` call.
2. For each child of `app` that is a `Stack`: `Annotations.fromStack(stack).findError('*', Match.stringLikeRegexp('AwsSolutions-.*'))`, which triggers and reuses one synthesis of the app.
3. Map each match to a `NagFinding`.

The Nag_Test calls the same `checkWithNag` (R9.2). There is one place that defines the rule pack and its options, so the test and the step cannot drift apart. The pack is applied to the whole `app`, so every stack is covered (R8.3), including stacks added by later tickets.

### Verify gate scripts

Root `package.json` scripts:

```json
{
  "verify": "echo '==> typecheck' && pnpm typecheck && echo '==> lint' && pnpm lint && echo '==> test' && pnpm test && echo '==> synth' && pnpm synth && echo '==> nag' && pnpm nag",
  "typecheck": "pnpm -r run typecheck && tsc --noEmit -p .kiro/hooks",
  "lint": "eslint . --max-warnings 0",
  "test": "vitest run",
  "synth": "ENPLACE_STAGE=dev pnpm --filter @enplace/infra run synth",
  "nag": "ENPLACE_STAGE=dev pnpm --filter @enplace/infra run nag",
  "format": "prettier --write --ignore-unknown"
}
```

`infra/package.json` scripts: `"synth": "cdk synth --quiet --no-notices --no-version-reporting"`, `"nag": "tsx bin/nag.ts"`, `"typecheck": "tsc --noEmit"`. `&&` makes the shell stop at the first non-zero step and return that code (R2.3). All five steps passing returns 0 (R2.4). The inline `VAR=value command` form needs a POSIX shell. macOS and Linux are the supported development systems, and the README says so.

`pnpm format <files>` formats the given files; `pnpm format .` formats everything. `--ignore-unknown` makes Prettier skip file types it does not support and exit 0.

### Pinned toolchain

- `.nvmrc` contains `24`.
- Root `package.json`: `"engines": { "node": ">=24 <25" }` and `"packageManager": "pnpm@10.<minor>.<patch>"` (the exact version is the latest 10.x at implementation time).
- `.npmrc`: `engine-strict=true`, so dependencies that do not support Node 24 also fail the install.
- **R1.6 enforcement:** pnpm 10 checks the root project's `engines.node` on `pnpm install` and exits 1 with `ERR_PNPM_UNSUPPORTED_ENGINE`, printing `Expected version: >=24 <25` and the version found. Running this against a root package with an unsatisfiable range confirmed the failure and message. The implementation re-checks this against the real root manifest with a mismatched Node and records the result in the PR.
- The lockfile `pnpm-lock.yaml` is committed. Dependency versions are the latest stable releases at implementation time, pinned by the lockfile. Main dependencies: `typescript`, `tsx`, `vitest`, `fast-check`, `eslint`, `typescript-eslint`, `prettier`, `aws-cdk`, `aws-cdk-lib`, `constructs`, `cdk-nag`, `@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`.

### TypeScript, lint, tests

- `tsconfig.base.json`: `strict: true`, `noUncheckedIndexedAccess: true`, `target: ES2023`, `module: ESNext`, `moduleResolution: Bundler`, `verbatimModuleSyntax: true`, `isolatedModules: true`, `noEmit: true`, `skipLibCheck: true`. Each package `tsconfig.json` is `{ "extends": "../../tsconfig.base.json", "include": [...] }` and never sets `strict` itself.
- `.kiro/hooks/tsconfig.json` is not a workspace package. It extends `tsconfig.base.json`, sets `allowJs` so the test can import `format-file.mjs`, and includes `*.ts` and `*.mjs` in that directory. The root `typecheck` script runs it after the package typechecks, so the hook test is typechecked. It needs `@types/node` and `typescript` as root dev dependencies.
- `eslint.config.mjs` at the root: `typescript-eslint` `recommended` for `**/*.{ts,tsx,mjs}`, ignoring `node_modules`, `cdk.out`, `dist`, `coverage`. The pattern `**/*.{ts,tsx,mjs}` also matches `.kiro/hooks/`, which flat config does not ignore, so the hook script and its test are linted by `pnpm lint`. It is not type-aware, which keeps lint fast. The config applies to every package (R4.3).
- `vitest.config.ts` at the root: `include: ['{packages,infra,tests,apps,services}/**/*.test.ts', '.kiro/hooks/**/*.test.ts']`, `exclude: ['**/node_modules/**', '**/cdk.out/**']`, `testTimeout: 30000`. One run covers every package and the hook test, so the Nag_Test and DynamoDB test are in the Test_Step (R9.5, R12.2). Tests that need a DOM (ENP-6) add their own project later.

### DynamoDB Local harness

`docker-compose.yml`:

```yaml
services:
  dynamodb-local:
    image: amazon/dynamodb-local:<pinned tag>
    command: ["-jar", "DynamoDBLocal.jar", "-inMemory", "-sharedDb"]
    ports:
      - "127.0.0.1:8000:8000"
```

- **Port:** `8000`, the image default, bound to localhost. A developer can point tests elsewhere with `DYNAMODB_ENDPOINT` (default `http://localhost:8000`). The README documents both.
- **State:** in memory, so a container restart gives a clean slate. `-sharedDb` makes all clients see the same tables regardless of credentials or region.
- **Table naming:** each table is named `enplace-test-<uuid>` with a v4 UUID from `crypto.randomUUID()`. The name matches `^[A-Za-z0-9_.-]{3,255}$`. Concurrent runs share the container but cannot collide (R5.6).

`tests/src/dynamo.ts` exports:

```ts
export function dynamoEndpoint(): string;
export function uniqueTableName(): string;              // enplace-test-<uuid>
export async function assertDynamoReachable(endpoint?: string): Promise<void>;
export interface TestTable {
  tableName: string;
  client: DynamoDBClient;
  doc: DynamoDBDocumentClient;
  destroy(): Promise<void>;                              // DeleteTable, ignores "not found"
}
export async function createTestTable(): Promise<TestTable>;
```

- The client uses endpoint `dynamoEndpoint()`, region `local`, and fixed dummy credentials (`local` / `local`), so no AWS account is needed.
- `createTestTable` calls `assertDynamoReachable` first. That function sends `ListTables` with `Limit: 1`, one attempt, and a 2-second timeout. On failure it throws `DynamoDB Local is not reachable at <endpoint>. Start it with: docker compose up -d` (R5.5).
- The table has `PK` (string, HASH) and `SK` (string, RANGE), `PAY_PER_REQUEST`, matching `docs/data-model.md`.
- Callers register `afterAll(() => table.destroy())`, so the table is removed when the test file finishes (R5.3). `destroy` runs even when assertions failed because Vitest runs `afterAll` after failures.
- `tests/test/dynamodb-local.test.ts` writes one item with `PutCommand`, reads it with `GetCommand` and `ConsistentRead: true`, and asserts `toEqual` with the written item (R5.4).

### Key builders

`packages/core/src/keys.ts` (the only file that builds keys; `src/index.ts` re-exports it):

```ts
export interface Key { PK: string; SK: string }
export interface PrefixKey { PK: string; skPrefix: string }

export class InvalidKeyIdError extends Error {
  readonly argument: string;                // "loginId" | "householdId" | "memberId"
}

export function loginMembershipKey(loginId: string): Key;               // USER#<id> / MEMBERSHIP
export function householdProfileKey(householdId: string): Key;          // HOUSEHOLD#<h> / PROFILE
export function memberKey(householdId: string, memberId: string): Key; // HOUSEHOLD#<h> / MEMBER#<m>
export function memberPrefix(householdId: string): PrefixKey;           // HOUSEHOLD#<h>, skPrefix "MEMBER#"
```

- **Member_Prefix return shape:** `{ PK, skPrefix }`. It differs from `Key` on purpose. A prefix is not a full sort key, and the distinct field name stops a caller from passing it to `GetItem`. Callers use `skPrefix` in `begins_with(SK, :skPrefix)` (access pattern 4).
- **ID check:** a private `assertKeyId(name, value)` throws `InvalidKeyIdError` when `typeof value !== 'string'`, the value is empty, or it contains `#`. The message is `<name> must be a non-empty string without "#"`, so the argument name appears in the message and in the `argument` field. For `memberKey`, `householdId` is checked first, then `memberId`.
- A `#` check suffices because IDs are random time-sortable IDs that never contain `#` (see `docs/data-model.md`). The builders do not check ID format beyond that.

### Stage and stack naming

`infra/src/stage.ts`:

```ts
export type Stage = string & { readonly __brand: 'Stage' };
export class StageError extends Error {}
export const STAGE_ENV_VAR = 'ENPLACE_STAGE';
export const ACCEPTED_STAGE_FORMS = ['prod', 'dev', 'pr-<number>', 'dev-<name>'] as const;
export function parseStage(raw: string | undefined): Stage;
```

- **Input mechanism (R7.1):** the environment variable `ENPLACE_STAGE`, read once in `bin/app.ts` and `bin/nag.ts` (`parseStage(process.env.ENPLACE_STAGE)`). An environment variable works the same under the CDK CLI and the plain Node nag entrypoint, which a CDK context value would not (the nag entrypoint has no CLI to pass `-c`). CI sets it in later tickets.
- **Accepted forms:** the regex `^(prod|dev|pr-[0-9]+|dev-[a-z0-9]+(-[a-z0-9]+)*)$`. Everything else is rejected, including `Prod`, `pr-`, `pr-1a`, `dev-` and strings with spaces. V1 sets no length limit on `<name>`.
- **Missing or empty (R7.3, R7.4):** `undefined` and `''` throw the same `StageError`: `Stage is missing. Set ENPLACE_STAGE, for example: ENPLACE_STAGE=dev pnpm synth`.
- **Wrong form (R7.5):** any other value throws `Invalid stage "<value>". Accepted forms: prod, dev, pr-<number>, dev-<name>`.

`infra/src/stack-name.ts` is the only code that builds a Stack_Name:

```ts
export function stackName(stage: Stage, concern: string): string;   // `Enplace-${stage}-${concern}`
```

`concern` must match `^[A-Z][A-Za-z0-9]*$`, otherwise the helper throws. The pattern keeps the name valid for CloudFormation and unambiguous to split. `stackName(stage, 'Data')` returns `Enplace-dev-Data`. A source-scan test asserts the literal `Enplace-` appears in no other file in `infra/src` or `infra/bin` (R7.6).

### CDK app

`infra/src/app.ts`:

```ts
export function buildApp(stage: Stage, outdir?: string): App;
```

It creates `new App({ outdir })` and one stack, `DataStack`, named with `stackName(stage, 'Data')`. The stack has no `env`, so it is environment-agnostic: synthesis needs no AWS credentials and no account or region lookup, and the app uses no `fromLookup` calls (R7.8). The stack holds the table from `docs/data-model.md` (Table settings):

- table name `stackName(stage, 'Data')`
- `PK` and `SK` strings, on-demand billing
- stream with new and old images
- TTL attribute `expiresAt`
- point-in-time recovery on
- removal policy `RETAIN` for `prod`, `DESTROY` for every other stage (per-PR and personal stacks are destroyed when finished)

This is a definition only. ENP-2 deploys nothing (R12.4). The Nag_Step is expected to report no findings on this stack. If the pack reports a finding the implementation cannot resolve in code, it is suppressed beside the resource with a reason.

`infra/cdk.json` sets `"app": "tsx bin/app.ts"` and the standard feature flags from `cdk init`. No context values or lookups are stored.

### Format hook

Two files in `.kiro/hooks/`:

- `format-on-save.json`: two hook entries (`PostFileCreate` and `PostFileSave`), no `matcher`, each running `node .kiro/hooks/format-file.mjs`.
- `format-file.mjs`: reads the event JSON from stdin, takes the file path from the first present field of `file_path`, `filePath`, `path` (also looking one level into `tool_input`), then runs `pnpm exec prettier --write --ignore-unknown -- <path>`. It handles only that one path (R10.2).

Behavior:

- Unsupported file type: Prettier's `--ignore-unknown` leaves the file untouched and exits 0 (R10.4). No `matcher` is used, so the hook has no second list of file types to maintain.
- Prettier exits non-zero (for example a syntax error): the wrapper writes Prettier's stderr to its own stderr and exits 1 (R10.5).
- No path found in the event: the wrapper writes `format-file: no file path in hook event` to stderr and exits 1.
- Developers run the same formatter through `pnpm format`, with the same `.prettierrc.json` (R10.3). Prettier ignores `node_modules`, `cdk.out`, `pnpm-lock.yaml` and `.kiro/specs` through `.prettierignore`.
- Because Kiro does not publish the stdin field names, the implementation confirms the real event shape by logging one event during development and fixes the field list if needed. The wrapper's path extraction is a small exported function with unit tests.

### README

`README.md` keeps the existing intro and adds sections in this order: Prerequisites (Node 24, pnpm 10, Docker; macOS or Linux shell), Setup (clone, `docker compose up -d`, `pnpm install`), Commands (a table with one line per root command including `pnpm format`), The verify gate (order and stop-at-first-failure), Choosing a stage (`ENPLACE_STAGE`, the accepted forms, and the exact missing-stage error), DynamoDB Local (port 8000, `DYNAMODB_ENDPOINT`), and links to `.kiro/steering/` and `docs/`.

### Documentation changes in the same pull request (R12.3)

- `AGENTS.md` gets a short "Checks" section between Conventions and Hard rules. It says every change must pass `pnpm verify` before a PR is opened and lists the steps in order: typecheck, lint, test, synth, cdk-nag. The Hard rules section belongs to ENP-3 and stays untouched.
- `.kiro/steering/tech.md` gets a Tooling line after the Stack list: pnpm 10 workspace, Vitest and fast-check, ESLint 9, Prettier, and `ENPLACE_STAGE` for the CDK stage.
- `.kiro/steering/structure.md` is not changed: its map already lists the directories.
- `docs/` describes behavior this ticket does not change. If the implementation changes anything it states (for example a key shape), it updates the matching file in the same pull request.

## Components and Interfaces

| Component | Location | Responsibility |
|---|---|---|
| Root scripts | `package.json` | The verify gate and the per-step commands |
| Workspace config | `pnpm-workspace.yaml` | Includes `apps/*`, `services/*`, `packages/*`, `infra`, `tests` |
| Key builders | `packages/core/src/keys.ts` | The four key functions and `InvalidKeyIdError` |
| Stage parser | `infra/src/stage.ts` | `parseStage`, `StageError`, accepted forms |
| Stack-name helper | `infra/src/stack-name.ts` | `stackName` |
| App factory | `infra/src/app.ts` | `buildApp`, the Data stack |
| Nag checker | `infra/src/nag.ts` | `checkWithNag`, `NagFinding` |
| Synth entrypoint | `infra/bin/app.ts` | Reads the stage, builds the app, no cdk-nag |
| Nag entrypoint | `infra/bin/nag.ts` | Reads the stage, builds the app in a temp directory, runs `checkWithNag`, prints findings, sets the exit code |
| DynamoDB helper | `tests/src/dynamo.ts` | Endpoint, unique table names, reachability check, create and destroy |
| Format hook | `.kiro/hooks/format-on-save.json`, `format-file.mjs` | Format one edited file |
| Conformance tests | `tests/test/workspace.test.ts` | Checks repo configuration (see Testing Strategy) |

`bin/nag.ts` flow:

```mermaid
sequenceDiagram
    participant Script as bin/nag.ts
    participant Stage as parseStage
    participant App as buildApp
    participant Nag as checkWithNag
    Script->>Stage: process.env.ENPLACE_STAGE
    Stage-->>Script: Stage (or StageError: print message, exit 1)
    Script->>App: stage, temp outdir
    App-->>Script: App with Data stack
    Script->>Nag: app
    Note over Nag: add AwsSolutionsChecks, synth, read error annotations
    Nag-->>Script: NagFinding[]
    alt findings not empty
        Script->>Script: print each finding, exitCode = 1
    else none
        Script->>Script: print "cdk-nag: no findings", exit 0
    end
```

## Data Models

The only persisted shapes are the DynamoDB keys, taken from `docs/data-model.md`:

| Builder | Output |
|---|---|
| `loginMembershipKey(l)` | `{ PK: "USER#<l>", SK: "MEMBERSHIP" }` |
| `householdProfileKey(h)` | `{ PK: "HOUSEHOLD#<h>", SK: "PROFILE" }` |
| `memberKey(h, m)` | `{ PK: "HOUSEHOLD#<h>", SK: "MEMBER#<m>" }` |
| `memberPrefix(h)` | `{ PK: "HOUSEHOLD#<h>", skPrefix: "MEMBER#" }` |

`NagFinding` (above) is the only other data shape. The `Stage` type is a branded string, so `stackName` cannot receive an unvalidated string.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Key builders return the documented shapes

For any non-empty `loginId`, `householdId` and `memberId` that contain no `#`, `loginMembershipKey(loginId)` returns `{ PK: "USER#" + loginId, SK: "MEMBERSHIP" }`, `householdProfileKey(householdId)` returns `{ PK: "HOUSEHOLD#" + householdId, SK: "PROFILE" }`, `memberKey(householdId, memberId)` returns `{ PK: "HOUSEHOLD#" + householdId, SK: "MEMBER#" + memberId }`, and `memberPrefix(householdId)` returns `{ PK: "HOUSEHOLD#" + householdId, skPrefix: "MEMBER#" }`.

**Validates: Requirements 6.2, 6.3, 6.4, 6.5**

### Property 2: Key round trip

For any non-empty IDs without `#`, splitting each returned `PK` and `SK` on `#` yields exactly two parts, and the second part of the ID-bearing key equals the original ID: `PK.split('#')[1]` equals `loginId` or `householdId`, and for `memberKey`, `SK.split('#')[1]` equals `memberId`.

**Validates: Requirements 6.14**

### Property 3: Invalid IDs are rejected and the argument is named

For any string that is empty or contains `#`, passing it as any ID argument of any key builder throws an `InvalidKeyIdError` whose `argument` field and message equal the name of that argument (`loginId`, `householdId` or `memberId`), whatever the other argument is.

**Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12**

### Property 4: Accepted stages are returned unchanged

For any string of the form `prod`, `dev`, `pr-<digits>` or `dev-<name>` (name made of lowercase letters and digits, joined by single hyphens), `parseStage` returns that same string.

**Validates: Requirements 7.1, 7.5**

### Property 5: Other stages are rejected with the accepted forms listed

For any string that is not `undefined`, not empty, and not of an accepted form, `parseStage` throws a `StageError` whose message contains the rejected value and each of the four accepted forms.

**Validates: Requirements 7.5**

### Property 6: Stack names follow the naming form

For any accepted stage and any concern matching `^[A-Z][A-Za-z0-9]*$`, `stackName(stage, concern)` starts with `Enplace-<stage>-` and ends with the concern. For any accepted stage, every stack in `buildApp(stage)` has a name that starts with `Enplace-<stage>-`.

**Validates: Requirements 7.2, 7.7**

### Property 7: Test table names are unique and valid

For any number N of calls to `uniqueTableName()`, the N returned names are pairwise distinct and each matches `^[A-Za-z0-9_.-]{3,255}$`.

**Validates: Requirements 5.6**

## Error Handling

| Situation | Behavior |
|---|---|
| `ENPLACE_STAGE` unset or empty | `StageError` with `Stage is missing. Set ENPLACE_STAGE, for example: ENPLACE_STAGE=dev pnpm synth`. The CDK CLI and `bin/nag.ts` exit non-zero. |
| Stage of the wrong form | `StageError` listing the accepted forms. Non-zero exit. |
| Concern of the wrong form | `stackName` throws with the pattern it expects. |
| Empty ID, ID with `#`, or non-string ID in a key builder | `InvalidKeyIdError` naming the argument. |
| CDK construct or validation error | `cdk synth` exits non-zero. The Nag_Step also fails because `buildApp` or synthesis throws. |
| cdk-nag error finding | Only the Nag_Step reports it: each finding printed as `<stack> <path> <message>`, exit code 1. The Synth_Step is unaffected. |
| DynamoDB Local not running | `assertDynamoReachable` throws `DynamoDB Local is not reachable at <endpoint>. Start it with: docker compose up -d`. The test fails with that message. |
| Test table cleanup fails because the table is already gone | `destroy` ignores `ResourceNotFoundException`. Other errors propagate. |
| Node version is not 24 | `pnpm install` exits 1 with `ERR_PNPM_UNSUPPORTED_ENGINE` and the expected range. |
| Formatter fails or no path in the hook event | The wrapper writes the reason to stderr and exits 1. Unsupported file types exit 0 with no change. |

## Testing Strategy

Property-based testing applies to the pure logic in this ticket: key builders, stage parsing, the stack-name helper and the table-name generator. It does not apply to the CDK stack, the Docker setup, the scripts, the hook or the README. Those are infrastructure, configuration and side-effect code, so they use example, smoke and integration tests.

**Property selection**

Redundant criteria were merged: the four per-builder shape criteria (6.2 to 6.5) merge into one property. The seven rejection criteria (6.6 to 6.12) merge into one. The round trip (6.14) stays separate because it checks that the separators let IDs be read back, which the shape property does not state. Stage acceptance and stage rejection stay separate because they have different generators. Criteria about repository configuration, scripts, Docker, the hook and the README are configuration or integration checks, so they are covered by example tests in the Testing Strategy and not by properties.

**Property tests**

- Library: `fast-check`, run through Vitest. No custom property framework.
- Each property is one test with at least 100 runs (`fc.assert(..., { numRuns: 100 })` as the minimum).
- Each test carries a comment in the form `Feature: enp-2-repo-scaffold-verify-gate, Property <n>: <property text>`.
- Locations: `packages/core/test/keys.test.ts` (Properties 1 to 3), `infra/test/stage.test.ts` (4, 5), `infra/test/stack-name.test.ts` (6), `tests/test/dynamo-names.test.ts` (7).
- Generators: IDs from `fc.string({ minLength: 1 })` filtered to exclude `#`. Invalid IDs from a string with `#` inserted at a random index, plus the empty string. Accepted stages from `fc.constantFrom('prod','dev')`, `fc.nat().map(n => 'pr-' + n)`, and a `dev-` plus hyphen-joined `[a-z0-9]+` generator. Rejected stages from `fc.string()` filtered by the negation of the stage regex, excluding the empty string. Concerns from a PascalCase pattern.

**Example and unit tests**

- `packages/core/test/keys.test.ts`: for each builder, a separate `it` for the valid case, the empty-ID case and the `#`-in-ID case (R6.13), and one test that the builders are exported from the package entry (R6.1).
- `infra/test/stage.test.ts`: `undefined` and `''` give the same message, which names `ENPLACE_STAGE` and shows an example command (R7.3, R7.4). Near misses `Prod`, `pr-`, `pr-1a`, `dev-` are rejected.
- `infra/test/app.test.ts`: the app has the `Data` stack, `Template.fromStack` shows the table with the settings above, and the stack's account and region are unresolved tokens, so no environment is pinned (R7.8). A source scan asserts `Enplace-` is built only in `stack-name.ts` (R7.6) and that `bin/app.ts` and `src/app.ts` do not import `cdk-nag`.
- `infra/test/nag.test.ts` (the Nag_Test): builds a throwaway `App` with a temp `outdir` under `os.tmpdir()` (R9.6), adds a stack with `new Bucket(stack, 'Unencrypted', { encryption: BucketEncryption.UNENCRYPTED })`, calls `checkWithNag(app)`, and passes only when the result has at least one finding (R9.1 to R9.4). The Nag_Test does not run the rule pack on the real app. The Nag_Step is the only check of the real app, so a finding on it stops `pnpm verify` at `nag` and not at `test` (R2.2, R2.3).
- `tests/test/dynamodb-local.test.ts`: integration test with two or three representative items, written then read with `ConsistentRead: true` (R5.4). A second test calls `assertDynamoReachable` against a closed local port and expects the `docker compose up -d` message (R5.5).
- `tests/test/workspace.test.ts` (conformance, one execution each): root `package.json` has `engines.node`, `packageManager` starting with `pnpm@10`, `.nvmrc` is `24`, `.npmrc` has `engine-strict=true`; workspace globs cover the five directories; the `verify` script lists the five steps in order, each preceded by an `echo` of its name and joined by `&&`; the step scripts exist; every workspace package with TypeScript has a `typecheck` script and a `tsconfig.json` that extends the base, with no `strict: false`; the base sets `strict: true`; one `eslint.config.mjs` at the root; `docker-compose.yml` defines the service on port 8000; the README contains each command and the links; the root `typecheck` script covers `.kiro/hooks`, and the Vitest `include` globs match the hook test. It makes no assertion about `.github/workflows`, `apps/` or `services/`, because ENP-5, ENP-6 and ENP-8 change those.
- `.kiro/hooks/format-file.test.ts` (run by the Test_Step through the extra include glob, typechecked by `tsc -p .kiro/hooks`, linted by the root ESLint run): the path-extraction function handles each field shape; the wrapper formats a temp `.ts` file, leaves a temp `.bin` file unchanged with exit 0, and returns non-zero with Prettier's error for a file with a syntax error.

**Manual checks recorded in the pull request**

- Run `pnpm --version` inside the repo and confirm it prints 10.x. Do this before the R1.6 check, because the local global pnpm may be newer and skip the engine check; the `packageManager` field must be what selects pnpm.
- Have Kiro edit a deliberately misformatted `.ts` file and confirm the Format_Hook formats it (R10.2). If `PostFileSave` and `PostFileCreate` do not fire on agent edits, switch the hook to a post-tool-use trigger on the file-write tools, and update the hook file and `format-file.mjs` to read the path from that event.
- `.github/workflows` does not exist and `apps/` and `services/` contain only `.gitkeep` (R12.4). This is a manual check because ENP-5, ENP-6 and ENP-8 change those paths.
- `pnpm install && pnpm verify` in a clean clone with Docker running exits 0 (R1.4, R1.5).
- `pnpm install` on a Node version other than 24 fails with the engine message (R1.6).
- `ENPLACE_STAGE` unset makes `pnpm synth` and `pnpm nag` fail with the stage message.
- A deliberate type error, lint error, failing test, synth error and nag finding each stop `pnpm verify` at that step with a non-zero code (R2.3, R3.4, R4.2, R8.2, R8.4).
- Adding a deliberately unencrypted bucket to the Data stack fails `pnpm nag`, and `pnpm verify` stops at `nag`, not at `test`. `pnpm synth` still passes (the required separation).
- `pnpm synth` runs with `AWS_*` variables unset and no AWS config file (R8.1).
