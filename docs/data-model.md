# Data model

One DynamoDB table holds everything. Each item has a partition key `PK` and a sort key `SK`; within a partition, items are kept sorted by `SK`. Keys are built only by `packages/core/src/keys.ts`.

## Logical model

What exists and how it relates, before deciding keys. Physically, all of these live in the one table (see **Items** below); the relationships come from shared keys, not separate tables or joins.

```mermaid
erDiagram
    HOUSEHOLD ||--|{ MEMBER : has
    LOGIN |o--o| MEMBER : "signs in as"
    HOUSEHOLD ||--o{ INVITE : issues
    HOUSEHOLD ||--o{ RECIPE : owns
    RECIPE ||--o| RECIPE_URL : "imported from"
    HOUSEHOLD ||--o{ IMPORT_JOB : runs
    HOUSEHOLD ||--o{ BATCH : "plans (per week)"
    RECIPE ||--o{ BATCH : "cooked as"
    BATCH |o--o{ MEAL : "eaten as"
    MEMBER ||--o{ MEAL : eats
    HOUSEHOLD ||--o{ GROCERY_ITEM : "adds (per week)"
    HOUSEHOLD ||--o{ PURCHASE : "checks off (per week)"
    HOUSEHOLD ||--o{ STAPLE : "usually has"
    HOUSEHOLD ||--o{ SECTION : "sorts ingredients into"
    MEMBER ||--o{ NOTIFICATION : receives
    HOUSEHOLD ||--o{ CREDIT_COUNTER : "has (per billing period)"
    HOUSEHOLD ||--o{ CREDIT_ENTRY : spends
    RECIPE ||--o{ CREDIT_ENTRY : "estimated by"
    HOUSEHOLD ||--o{ WEBHOOK_EVENT : "billing events for"
```

Notes: a member may have no login (managed members). A skipped meal has no batch.

## Table settings

- Name: `Enplace-<stage>-Data`
- Keys: `PK` (string), `SK` (string)
- Billing: on-demand
- Streams: new and old images
- TTL attribute: `expiresAt` (epoch seconds)
- Point-in-time recovery: on
- Secondary indexes: none in V1

## Items

| Item | PK | SK | Main fields | TTL |
|---|---|---|---|---|
| Login membership | `USER#<loginId>` | `MEMBERSHIP` | householdId, memberId, role | |
| Household profile | `HOUSEHOLD#<h>` | `PROFILE` | name, timezone, memberCount, plan, status, currentPeriod, trialUsed, checkoutStartedAt?, overrides? | |
| Member | `HOUSEHOLD#<h>` | `MEMBER#<m>` | name, role, color, loginId?, plansOwnMeals | |
| Invite | `INVITE#<code>` | `INVITE` | householdId, householdName, invitedBy, memberId?, expiresAt, used | 7 days |
| Recipe | `HOUSEHOLD#<h>` | `RECIPE#<r>` | name, kind (`batch` / `quick`), servings, photoUrl?, sourceUrl?, ingredients[], steps[], nutrition?, version | |
| Recipe URL | `HOUSEHOLD#<h>` | `URL#<hash>` | recipeId | |
| Import job | `HOUSEHOLD#<h>` | `IMPORT#<j>` | urls[], status, requestedBy, results[] | 30 days |
| Batch | `HOUSEHOLD#<h>` | `WEEK#<yyyy-mm-dd>#BATCH#<b>` | recipeId, recipeName, servings, quick?, madeAt? | |
| Meal | `HOUSEHOLD#<h>` | `WEEK#<yyyy-mm-dd>#MEAL#<a>` | date, slot, memberId, then either batchId + recipeId + recipeName, or skipped: true | |
| Hand-added grocery item | `HOUSEHOLD#<h>` | `WEEK#<yyyy-mm-dd>#ITEM#<i>` | name, amount? | |
| Purchase | `HOUSEHOLD#<h>` | `WEEK#<yyyy-mm-dd>#BOUGHT#<line>` | at, by | |
| Usually have | `HOUSEHOLD#<h>` | `STAPLE#<ingredient>` | (none; the item existing is the flag) | |
| Grocery section | `HOUSEHOLD#<h>` | `SECTION#<ingredient>` | section | |
| Notification | `HOUSEHOLD#<h>` | `INBOX#<m>#<iso time>#<n>` | text, read | 90 days |
| Credit counter | `HOUSEHOLD#<h>` | `CREDITS#<period start>` | allowance, cap, used | |
| Credit entry | `HOUSEHOLD#<h>` | `CREDIT#<key>` | recipeId, status (`reserved` / `confirmed` / `released`), overage, reservedAt, recurlyUsageId? | |
| Webhook event | `WEBHOOK#<eventId>` | `EVENT` | type, accountCode, status, receivedAt | 30 days |

Notes:

- `<week>` is the Monday of the week, `yyyy-mm-dd`, in the household's timezone.
- `<line>` for purchases is the normalized ingredient name (lowercased, trimmed), or `item-<i>` for a hand-added item. Two people checking the same line write the same item.
- `<ingredient>` in `STAPLE#` and `SECTION#` is the normalized ingredient name, the same as `<line>`.
- **Grocery sections:** the starting mapping from ingredient to store section (`onion → Produce`) lives in code, `packages/core/src/sections.ts`. A `SECTION#` item is a household's own move and wins over the starting mapping. Anything neither places goes under **Other**.
- **Member color:** one of the member colors from the design tokens. A new member gets the first color not already used in the household. Stored so colors don't shift when someone leaves.
- **Invite for an existing member:** when `memberId` is set, accepting the invite attaches the login to that managed member instead of creating a new one.
- **Made:** `madeAt` is set when someone marks a batch as cooked and removed when they unmark it. It only drives the checkmark.
- `<hash>` is a hash of the normalized source URL (lowercase host, tracking parameters removed).
- IDs (`h`, `m`, `r`, `b`, `a`, `i`, `j`, `n`) are random, time-sortable IDs. They never contain `#`.
- Items looked up before the household is known (logins, invites, webhook events) have their own partitions. Everything else lives in the household's partition.

## Access patterns

| # | Operation | Call |
|---|---|---|
| 1 | Sign-in: find the login's household | `GetItem USER#<login> / MEMBERSHIP` |
| 2 | Create household | Transaction: put `PROFILE` (memberCount 1), put `MEMBER#<m>` (owner, first color), put `USER#<login> / MEMBERSHIP` if not exists |
| 3 | Add a person without a login | Transaction: put `MEMBER#<m>` (next unused color); update `PROFILE` memberCount + 1 if memberCount < limit |
| 4 | List members | `Query HOUSEHOLD#<h>, SK begins_with MEMBER#` |
| 5 | Create invite | `Put INVITE#<code> / INVITE` if not exists. For an existing member: transaction of that put + condition check `MEMBER#<m>` exists with no loginId |
| 6 | Open invite | `GetItem INVITE#<code> / INVITE`; code checks used and expiresAt |
| 7 | Accept invite | New member: transaction of update invite used = true if used = false and not expired; put `USER#<login> / MEMBERSHIP` if not exists; put `MEMBER#<m>` (next unused color); update `PROFILE` memberCount + 1 if < limit. Existing member (`memberId` set): transaction of the same invite update; put `USER#<login> / MEMBERSHIP` if not exists; update `MEMBER#<m>` set loginId if it exists and has no loginId. memberCount doesn't change |
| 8 | Remove member or leave | Transaction: delete `MEMBER#<m>` if exists; delete `USER#<login> / MEMBERSHIP`; update `PROFILE` memberCount − 1 |
| 9 | Load a week's plan | `Query HOUSEHOLD#<h>, SK begins_with WEEK#<week>#MEAL#` |
| 10 | Add a batch and its meals | Transaction: condition check `RECIPE#<r>` exists; put `BATCH#<b>`; put each `MEAL#<a>`; if beyond the plan's weeks-ahead limit, condition check `PROFILE` plan allows it |
| 11 | Edit, skip or move a meal; add a quick meal | Update `MEAL#<a>` if exists. Moving to another week: transaction delete old + put new key. Quick meal: transaction of a one-serving `BATCH` (quick: true) and its `MEAL`. Mark made: update `BATCH#<b>` set or remove madeAt, if exists |
| 12 | Recipe library | `Query HOUSEHOLD#<h>, SK begins_with RECIPE#` |
| 13 | Open a recipe | `GetItem RECIPE#<r>` |
| 14 | Save a recipe | `Put RECIPE#<r>` if version = expected (optimistic locking); set nutrition.outOfDate when ingredients change |
| 15 | Import from URL | Put `IMPORT#<j>`; the import worker puts `URL#<hash>` if not exists together with `RECIPE#<r>` |
| 16 | Estimate nutrition | Reserve: transaction of condition check `PROFILE` plan is Pro or trial, update `CREDITS#<period>` used + 1 if used < allowance, put `CREDIT#<key>` if not exists. If the allowance is used up, retry with used < cap and overage = true. Then call Bedrock. Confirm: update `CREDIT` status = confirmed + update `RECIPE` nutrition. Failure: update `CREDIT` status = released + `CREDITS` used − 1 |
| 17 | Grocery list for a week | `Query HOUSEHOLD#<h>, SK begins_with WEEK#<week>#`, then `BatchGetItem` the batches' recipes, then `Query begins_with STAPLE#` and `Query begins_with SECTION#`. Lambda adds it up and groups by section |
| 18 | Change the grocery list | Put or delete `BOUGHT#<line>`; put `ITEM#<i>`; put or delete `STAPLE#<ingredient>`; put `SECTION#<ingredient>` (move to a section) |
| 19 | Inbox | `Query HOUSEHOLD#<h>, SK begins_with INBOX#<m>#`, newest first, limit 20; update `read` |
| 20 | Plan and usage | `GetItem PROFILE`, then `GetItem CREDITS#<currentPeriod>` |
| 21 | Start the trial | Update `PROFILE` set checkoutStartedAt if plan = free, trialUsed = false and no checkout in the last 5 minutes; call Recurly; transaction update `PROFILE` (plan, status, trialUsed, currentPeriod) + put `CREDITS#<period>` |
| 22 | Recurly webhook | Receiver: put `WEBHOOK#<id> / EVENT` if not exists. Processor (Streams): re-fetch the subscription from Recurly, then transaction update `PROFILE`, put the new `CREDITS#<period>` if not exists, mark the event processed |
| 23 | Report overage usage | Streams on `CREDIT` confirmed with overage: send to Recurly tagged with the credit key, then update `CREDIT` set recurlyUsageId if not set |

Every request also runs the membership check: `GetItem HOUSEHOLD#<h> / MEMBER#<m>` with IDs from the token.

All user-facing reads use `ConsistentRead: true`.

## Streams consumers

| Consumer | Triggered by | Does |
|---|---|---|
| Rename fixer | `RECIPE#` item whose name changed | Updates recipeName on batches and meals from the current week onward |
| Import worker | New `IMPORT#` item | Fetches each URL, saves recipes (skipping duplicates), writes a notification |
| Webhook processor | New `WEBHOOK#` item | Re-fetches the subscription from Recurly and updates the household |
| Usage sender | `CREDIT#` confirmed with overage = true | Reports usage to Recurly once |

Plus a scheduled sweeper that releases `CREDIT#` reservations older than 5 minutes.
