# Requirements: Kiro setup (ENP-1)

Source: Linear [ENP-1](https://linear.app/alex-morask/issue/ENP-1/kiro-setup-steering-agentsmd-and-technical-docs-in-the-repo), milestone M0 Walking skeleton. Blocks ENP-2 and ENP-4.

## Introduction

Every Kiro session, local or cloud, needs the same project context: what Enplace is, the stack, the repo layout, and the technical design. All of it lives in the repo, so cloud sessions see what a local session sees.

## Requirements

### 1. Product steering
**User story:** As a Kiro session, I want a product summary always in context, so that my work fits who Enplace is for.

Acceptance criteria:
1. WHEN a session starts THEN `.kiro/steering/product.md` SHALL be included always (no `inclusion` override).
2. The file SHALL summarize Enplace: who it is for, and the core plan, shop, cook loop.
3. The file SHALL link to the Product Brief and Features pages in Notion.

### 2. Tech steering
**User story:** As a Kiro session, I want the stack and key rules always in context, so that generated code follows the architecture.

Acceptance criteria:
1. `.kiro/steering/tech.md` SHALL be included always.
2. It SHALL name the stack: React PWA, AppSync GraphQL, Lambda, single-table DynamoDB, CDK, Recurly, Bedrock.
3. It SHALL state these rules from the architecture doc:
   - The household ID, member ID and role always come from the auth token, never from client input.
   - Every request runs the membership check: read `HOUSEHOLD#<h>` / `MEMBER#<m>` using IDs from the token, and reject if missing. The only exception is `invite(code)`.
   - Limits are enforced with conditional writes.
4. It SHALL link to each file in `docs/` (`architecture.md`, `data-model.md`, `api.md`, `scaling-plan.md`) with one line on what it covers, so Kiro knows where the full design lives.

### 3. Structure steering
**User story:** As a Kiro session, I want the planned directory map, so that I put files in the right place.

Acceptance criteria:
1. `.kiro/steering/structure.md` SHALL be included always.
2. It SHALL map the planned directories: `apps/`, `services/`, `packages/`, `infra/`, `tests/`, `docs/`, `design/`.

### 4. Technical docs in the repo
**User story:** As a contributor using any tool, I want the technical docs in the repo, so that they are versioned with the code.

Acceptance criteria:
1. `docs/architecture.md`, `docs/data-model.md`, `docs/api.md` and `docs/scaling-plan.md` SHALL match the Notion Technical Docs pages, including Mermaid diagrams.
2. Lines written for the old Factory setup ("droids", "enforced by a hook") SHALL be reworded so they don't depend on any particular tool. The deploy-target line SHALL read exactly: "Agents deploy only to pr-* and dev-* stages. Prod deploys run only in CI after Alex approves in the GitHub prod environment, and prod commands run locally require approval (see Hard rules in AGENTS.md)." It SHALL NOT be attributed to the `pnpm verify` gate, which doesn't control deploy targets.
3. Mermaid diagrams SHALL render on GitHub.
4. References between the docs SHALL be relative links within `docs/` (e.g. `[data model](data-model.md)`), not Notion page names (e.g. "See Data Model"). The Notion migration note on the Technical Docs parent page SHALL NOT be copied.
5. Inline formatting in the docs SHALL be Markdown (`**`, backticks, `_`). The docs SHALL NOT contain the HTML tags `<b>`, `</b>`, `<code>`, `</code>`, `<i>`, `</i>`, `<strong>` or `<em>`. Placeholders such as `<h>`, `<m>`, `<stage>` and `<number>` are legitimate and stay. So do `<b>`, `<code>` and `<i>` inside backticks, because they are key placeholders (`BATCH#<b>`, `INVITE#<code>`, `ITEM#<i>`). The check applies to text outside backticks and code fences.

### 5. AGENTS.md
**User story:** As any AI tool, I want a short root `AGENTS.md`, so that I find the docs and conventions quickly.

Acceptance criteria:
1. `AGENTS.md` at the root SHALL be short and point to `docs/` and the steering files.
2. It SHALL contain only conventions that apply to every tool.
3. It SHALL NOT repeat content from the steering files. It points to them instead, because Kiro loads both always and repeated content would load twice and can drift apart.
4. It SHALL contain a "Hard rules" section whose only content is "Added in ENP-3.", so the reference to "Hard rules in AGENTS.md" in `docs/architecture.md` points to a section that exists. The rules themselves are out of scope for this ticket.

### 6. README
Acceptance criteria:
1. `README.md` SHALL have a one-paragraph description.
2. It SHALL link to the Notion product docs and to `docs/`.

## Verification
- In Kiro, the steering panel shows all three steering files as always included.
- Asking "how is a household member stored?" returns an answer matching `docs/data-model.md` (`HOUSEHOLD#<h>` / `MEMBER#<m>`).
- On GitHub, each `docs/` file renders its Mermaid diagrams.

## Out of scope
- Tooling, the `pnpm verify` gate, and hooks (scaffold and hard-rules tickets).
- Design files (design system ticket).
- Replacing the Notion Technical Docs pages with a link to `docs/` (done outside this ticket).
