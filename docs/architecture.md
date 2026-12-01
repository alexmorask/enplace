# Architecture

Enplace is a meal planner for households that meal prep. This document describes how it's built and why. The [data model](data-model.md), [API](api.md) and [scaling plan](scaling-plan.md) have their own documents.

## Overview

```mermaid
flowchart LR
    Browser["Browser (PWA)"]
    CF[CloudFront]
    S3["S3 (static app)"]
    Cognito["Cognito (sign-in)"]
    PreToken[Pre-token Lambda]
    AppSync[AppSync GraphQL]
    JSR[JS resolvers]
    LR[Lambda resolvers]
    DDB[("DynamoDB (one table)")]
    Bedrock[Bedrock]
    RecurlyAPI[Recurly API]
    Recurly[Recurly]
    APIGW[API Gateway]
    Recv[Receiver Lambda]
    Consumers["Stream consumers: rename fixer, import worker, webhook processor, usage sender"]

    Browser -->|HTTPS| CF --> S3
    Browser -->|sign-in| Cognito --> PreToken --> DDB
    Browser -->|"queries, mutations, subscriptions"| AppSync
    AppSync --> JSR --> DDB
    AppSync --> LR --> DDB
    LR --> Bedrock
    LR --> RecurlyAPI
    Recurly -->|webhook| APIGW --> Recv --> DDB
    DDB -->|Streams| Consumers
    Consumers --> DDB
    Consumers --> RecurlyAPI
```

## Components

- **Web app:** React + Vite + TypeScript PWA, built to static files and served from S3 through CloudFront. TanStack Router for routes, TanStack Query for server data, Tailwind v4 themed from the design tokens, Radix primitives for sheets, dialogs and menus. Amplify JS libraries for Cognito sign-in and the AppSync client (only the client libraries; the backend is CDK).
- **API:** GraphQL on AWS AppSync. JS resolvers for straight reads and writes; TypeScript Lambda resolvers for anything that checks a plan limit, calls an outside service, or computes. Subscriptions carry live updates. See the [API](api.md).
- **Data:** one DynamoDB table (single-table design), on-demand billing, point-in-time recovery, Streams on, TTL on `expiresAt`. See the [data model](data-model.md).
- **Sign-in:** Amazon Cognito user pool. Email one-time codes (6 digits; the app client's authentication flow session duration is set to 15 minutes, which is how long a code works), plus Google and Apple through OIDC federation. A pre-token-generation Lambda adds `household_id`, `member_id` and `role` claims.
- **Background work:** DynamoDB Streams consumers (with retries and a dead-letter queue each) and one scheduled sweeper.
- **Billing:** Recurly. Recurly.js hosted fields at checkout; webhooks into API Gateway; usage reported through a transactional outbox.
- **AI:** Amazon Bedrock, a Haiku-class Claude model, called only by the Estimate nutrition Lambda.

## Tenancy and authorization

- **The household is the tenant.** Every household's items live under `PK = HOUSEHOLD#<id>`.
- **The household always comes from the token.** Resolvers never accept a household ID, member ID or role from client input.
- **Membership is checked on every request.** Each resolver pipeline starts with a shared step that reads `HOUSEHOLD#<h> / MEMBER#<m>` (IDs from the token) and rejects the request if it's missing. Removing a member takes effect on their next request. No cache.
- **Tokens:** access tokens are short-lived. Joining or leaving forces a token refresh; removal also revokes the member's refresh token.
- **Roles:** `owner` and `member`. Only the owner manages members and billing.
- **Isolation is tested.** CI runs tests that try to read and write another household's data and expect them to fail.

## Environments

| Environment | AWS account | Stage name | Deployed by |
|---|---|---|---|
| Production | `enplace-prod` | `prod` | GitHub Actions, after Alex approves in the `prod` environment |
| Shared dev | `enplace-dev` | `dev` | GitHub Actions, on every merge to `main` |
| Per-PR | `enplace-dev` | `pr-<number>` | GitHub Actions, on PR open and push; destroyed when the PR closes |
| Personal | `enplace-dev` | `dev-<name>` | A developer, by hand |

- Every stack is named `Enplace-<stage>-<Concern>`.
- GitHub Actions reaches AWS through OIDC roles; there are no stored AWS keys. The prod role trusts only jobs in the GitHub `prod` environment.
- Agents deploy only to `pr-*` and `dev-*` stages. Prod deploys run only in CI after Alex approves in the GitHub `prod` environment, and prod commands run locally require approval (see Hard rules in [AGENTS.md](../AGENTS.md)).

## Reliability

- **Backups:** point-in-time recovery on the table. Data loss is limited to minutes.
- **Idempotency:** limits and one-time actions use conditional writes. Webhook events are stored once by event ID. Credit entries are keyed by a client-generated idempotency key.
- **Inbox and outbox:** Recurly webhooks are saved first and processed from Streams (re-fetching current state, so order doesn't matter). Overage usage leaves through the ledger entries themselves, via Streams.
- **Failures:** every Streams consumer retries, then sends to a dead-letter queue with an alarm.

## Key flows

Three flows where several writes have to succeed or fail together. Each one is a DynamoDB transaction: either every write happens, or none do.

### Accepting an invite (new member)

```mermaid
sequenceDiagram
    participant App
    participant L as acceptInvite Lambda
    participant DDB as DynamoDB
    participant Cognito
    App->>L: acceptInvite(code)
    L->>DDB: GetItem INVITE#code
    L->>DDB: Transaction: mark invite used (if unused and not expired)<br/>+ put USER#login MEMBERSHIP (if none)<br/>+ put MEMBER#m<br/>+ PROFILE memberCount + 1 (if under limit)
    alt any condition fails
        DDB-->>L: transaction cancelled, nothing written
        L-->>App: error (used, expired, household full, or already in a household)
    else all conditions pass
        DDB-->>L: ok
        L-->>App: household
        App->>Cognito: refresh tokens (picks up new household claims)
    end
```

### Recurly webhook

```mermaid
sequenceDiagram
    participant Recurly
    participant Recv as Receiver Lambda
    participant DDB as DynamoDB
    participant Proc as Webhook processor
    Recurly->>Recv: POST /webhooks/recurly
    Recv->>Recv: verify recurly-signature
    Recv->>DDB: Put WEBHOOK#id EVENT (if not exists)
    Note over Recv,DDB: A duplicate delivery fails the condition and is ignored
    Recv-->>Recurly: 200
    DDB-)Proc: Streams: new WEBHOOK# item
    Proc->>Recurly: re-fetch the subscription (current state, so order doesn't matter)
    Proc->>DDB: Transaction: update PROFILE<br/>+ put CREDITS#period (if not exists)<br/>+ mark event processed
```

### Estimating nutrition (credit reservation)

```mermaid
sequenceDiagram
    participant App
    participant L as Estimate nutrition Lambda
    participant DDB as DynamoDB
    participant Bedrock
    participant Sender as Usage sender
    participant Recurly
    App->>L: estimateNutrition(recipeId, idempotency key)
    L->>DDB: Reserve: PROFILE is Pro or trial<br/>+ CREDITS used + 1 (if used < allowance)<br/>+ put CREDIT#key reserved (if not exists)
    alt allowance used up
        L->>DDB: Retry with used < cap, overage = true
    end
    alt cap reached
        L-->>App: error: out of credits
    else reserved
        L->>Bedrock: estimate nutrition
        alt estimate succeeds
            L->>DDB: Transaction: CREDIT confirmed + RECIPE nutrition
            L-->>App: nutrition
            opt overage = true
                DDB-)Sender: Streams: CREDIT confirmed with overage
                Sender->>Recurly: report usage (tagged with credit key)
                Sender->>DDB: set recurlyUsageId (if not set)
            end
        else estimate fails
            L->>DDB: Transaction: CREDIT released + CREDITS used - 1
            L-->>App: error
        end
    end
    Note over L,DDB: A scheduled sweeper releases reservations older than 5 minutes
```

## Key decisions

| Decision | Why |
|---|---|
| DynamoDB single-table, no GSIs in V1 | Every access pattern starts from something the caller already knows (login, household, invite code, event ID). Learning single-table modeling is a goal. |
| Strongly consistent reads by default | Avoids "my save didn't show up" bugs; the cost difference is negligible at this size. |
| Membership checked on every request, no cache | Removal should take effect immediately, as it does in sharing products. One small read per request. |
| Limits enforced inside conditional writes | Read-then-write races can't break them. |
| Entitlements in code, with versioned plan IDs (`pro_v1`) | Reviewed and tested like code; old subscribers keep old terms. Per-household overrides live on `PROFILE`. |
| Copied names (recipe name on meals) fixed by a Streams consumer | Plan loads in one query; renames still converge, with retries. |
| Webhooks: store, then re-fetch from Recurly | Duplicate and out-of-order deliveries are harmless. |
| AppSync GraphQL | Subscriptions for live updates; JS resolvers keep simple reads off Lambda. |
| AWS CDK in TypeScript | Same language as the app; one app for infra and web hosting. |
| S3 + CloudFront for the web app | Static files only; same CDK app and AWS accounts. |
