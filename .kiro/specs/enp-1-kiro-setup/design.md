# Design: Kiro setup (ENP-1)

This ticket adds documentation and configuration files only. No runtime code.

## Files

| Path | Contents | Requirement |
|---|---|---|
| `.kiro/steering/product.md` | Who Enplace is for, the plan, shop, cook loop, and links to the Product Brief and Features pages in Notion. | 1 |
| `.kiro/steering/tech.md` | The stack (React PWA, AppSync GraphQL, Lambda, single-table DynamoDB, CDK, Recurly, Bedrock), the three key rules, and a "Design docs" section linking each `docs/` file with one line on what it covers. | 2 |
| `.kiro/steering/structure.md` | The planned directory map: `apps/`, `services/`, `packages/`, `infra/`, `tests/`, `docs/`, `design/`. | 3 |
| `docs/architecture.md` | System architecture and the rules it depends on (auth, membership check, limits, deploy targets), with Mermaid diagrams. | 4 |
| `docs/data-model.md` | The single-table DynamoDB model, including key patterns such as `HOUSEHOLD#<h>` / `MEMBER#<m>`, with Mermaid diagrams. | 4 |
| `docs/api.md` | The AppSync GraphQL API. | 4 |
| `docs/scaling-plan.md` | How the system is planned to scale. | 4 |
| `AGENTS.md` | Short, tool-neutral entry point: pointers to `docs/` and the steering files, plus conventions for every tool. Repeats nothing from steering. Includes a "Hard rules" section that says only "Added in ENP-3." | 5 |
| `README.md` | One-paragraph description, links to the Notion product docs and to `docs/`. | 6 |

## Decisions

- **Steering inclusion:** Kiro steering files default to always included, so no front matter is needed. Keep each file short to limit context cost.
- **Single source of truth:** Steering files summarize and link to `docs/`. They do not duplicate the docs. Use `#[[file:docs/architecture.md]]` references only if a full doc needs to be in context; avoid by default.
- **Docs source:** Copy content from the Notion Technical Docs pages (https://app.notion.com/p/4290626c6d1c81c9a280c1cebc4c6fc6) via the Notion tools, preserving Mermaid fences (```` ```mermaid ````).
- **Tool neutrality:** Replace "droids" with "agents" or "contributors" as fits the sentence. Reword the deploy-target line exactly as below. Do not attribute it to the `pnpm verify` gate, because verify doesn't control deploy targets.
  - Original: "Droids never deploy except to pr-* and dev-* stages (enforced by a hook)".
  - Replacement: "Agents deploy only to pr-* and dev-* stages. Prod deploys run only in CI after Alex approves in the GitHub prod environment, and prod commands run locally require approval (see Hard rules in AGENTS.md)."
  - The replacement refers to a "Hard rules" section in `AGENTS.md`. The hard rules are out of scope here, so `AGENTS.md` gets a "Hard rules" section containing only "Added in ENP-3." and the reference points to a section that exists.
- **Inline formatting:** The Notion tools return inline formatting as HTML tags. Convert `<b>`, `<code>` and `<i>` to Markdown (`**`, backticks, `_`) in every copied doc. Check text outside backticks and code fences only, and only for the specific tags `<b>`, `</b>`, `<code>`, `</code>`, `<i>`, `</i>`, `<strong>`, `<em>`, because the docs contain real placeholders (`<h>`, `<m>`, `<stage>`, `<number>`).
- **AGENTS.md:** Under about 40 lines. Contains pointers plus conventions true for every tool. It does not repeat anything in the steering files (including the three key rules, which live only in `tech.md`). No Kiro-specific or Factory-specific instructions.
- **Steering to docs:** `tech.md` has a "Design docs" section linking each `docs/` file with a one-line description. This is how Kiro finds `docs/data-model.md` for questions like "how is a household member stored?".
- **Cross-references:** When copying from Notion, convert Notion page-name references ("See Data Model") to relative links (`[data model](data-model.md)`). Map: Architecture to `architecture.md`, Data Model to `data-model.md`, API to `api.md`, Scaling Plan to `scaling-plan.md`.
- **Notion migration note:** The note at the top of the Technical Docs parent page about the move from Linear is not part of any doc. Do not copy it.

## Key rules (tech.md)

1. The household ID, member ID and role always come from the auth token, never from client input.
2. Every request runs the membership check: read `HOUSEHOLD#<h>` / `MEMBER#<m>` using IDs from the token, and reject if missing. The only exception is `invite(code)`.
3. Limits are enforced with DynamoDB conditional writes.

## Risks

- Notion content may include other tool-specific wording beyond the two examples. Search the copied docs for "droid", "hook", "Factory".
- Notion links to pages may appear as URLs or page mentions, not just plain names. Search for "See ", "notion" and page titles after copying.
- Notion-flavored Markdown may not translate cleanly (callouts, toggles). Check Mermaid and tables render on GitHub.
