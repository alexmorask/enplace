# Tasks: Kiro setup (ENP-1)

- [x] 1. Import technical docs from Notion (Req 4)
  - [x] 1.1 Fetch the Technical Docs pages and create `docs/architecture.md`, `docs/data-model.md`, `docs/api.md`, `docs/scaling-plan.md`, keeping Mermaid blocks intact. Do not copy the migration note at the top of the parent page
  - [x] 1.1a Convert Notion page-name references ("See Data Model") to relative links within `docs/` (e.g. `[data model](data-model.md)`); grep for leftover "See " and "notion" references
  - [x] 1.1b Convert inline HTML formatting to Markdown: `<b>` to `**`, `<code>` to backticks, `<i>` to `_`. Grep each doc only for `<b>`, `</b>`, `<code>`, `</code>`, `<i>`, `</i>`, `<strong>`, `<em>`. Do not grep for every `<`, because placeholders like `<h>`, `<m>`, `<stage>` and `<number>` are real content. `<b>`, `<code>` and `<i>` also appear as key placeholders inside backticks (`BATCH#<b>`, `INVITE#<code>`, `ITEM#<i>`), so check only text outside backticks and code fences
  - [x] 1.2 Reword Factory-specific lines to be tool-neutral. Replace "droids" with "agents" or "contributors". Reword the deploy-target line exactly as in Req 4.2, without mentioning `pnpm verify`. Grep for "droid", "hook", "Factory"
  - [ ] 1.3 Check Mermaid syntax and Markdown tables render correctly

- [x] 2. Write steering files (Req 1, 2, 3)
  - [x] 2.1 `.kiro/steering/product.md`: audience, plan/shop/cook loop, links to Product Brief and Features
  - [x] 2.2 `.kiro/steering/tech.md`: stack list and the three key rules (worded as in Req 2.3), plus a "Design docs" section linking each `docs/` file with a one-line description
  - [x] 2.3 `.kiro/steering/structure.md`: directory map for `apps/`, `services/`, `packages/`, `infra/`, `tests/`, `docs/`, `design/`

- [x] 3. Write `AGENTS.md` (Req 5)
  - Short, pointers to `docs/` and `.kiro/steering/`, tool-neutral conventions only
  - Repeat nothing from the steering files; point to them instead
  - Add a "Hard rules" section containing only: "Added in ENP-3."

- [x] 4. Update `README.md` (Req 6)
  - One-paragraph description, links to Notion product docs and `docs/`

- [ ] 5. Verify
  - [x] 5.1 Confirm no steering file sets a non-default `inclusion`
  - [x] 5.2 Confirm `docs/data-model.md` documents `HOUSEHOLD#<h>` / `MEMBER#<m>`
  - [x] 5.3 Confirm `tech.md` links all four `docs/` files, no doc references a Notion page by name, and `AGENTS.md` shares no content with the steering files
  - [x] 5.4 Grep `docs/` for `<b>`, `</b>`, `<code>`, `</code>`, `<i>`, `</i>`, `<strong>`, `<em>` in text outside backticks and code fences and confirm no matches. Confirm the deploy-target line matches Req 4.2 and doesn't mention `pnpm verify`
  - [x] 5.5 Confirm `AGENTS.md` has a "Hard rules" section containing only "Added in ENP-3."
  - [ ] 5.6 Push branch and confirm Mermaid renders on GitHub (pushed; rendering not yet confirmed)
  - [x] 5.7 Open a PR titled "ENP-1: Kiro setup: steering, AGENTS.md, and technical docs". In the description, list each acceptance criterion from the Linear ticket (AC1–AC6) with one line on how it was met or checked. Note that the "ask Kiro how a household member is stored" check is left for Alex to run after review
