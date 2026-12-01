# Scaling plan

V1 is designed for about 10,000 households and built for what's needed now. This document records what would change at about 1,000,000 households, so the path is known before it's needed.

## What holds at 10,000 households

- Each household's data is one small partition. DynamoDB allows about 3,000 read units and 1,000 write units per second per partition, far above what one household generates.
- On-demand billing absorbs spikes (Sunday planning, Saturday shopping) without capacity planning.
- Recipe libraries are small enough to load whole and filter in the browser.

## What changes at 1,000,000 households

| Area | Change |
|---|---|
| Jobs across households (trial reminders, renewal checks) | Add sparse GSIs, e.g. `GSI1PK = TRIAL_ENDS#<date>` on trialing `PROFILE` items, instead of scanning. |
| Membership check on every request | Cache the result for about 30 seconds (AppSync caching or a Lambda in-memory cache), accepting up to 30 seconds of access after removal. |
| AppSync quotas | Request a higher request-rate quota and more concurrent subscription connections; measure connections per household. |
| Lambda | Raise account concurrency; give the hot paths (grocery list) reserved concurrency. |
| Recipe library | Split each recipe into a small card item (for the library) and a full item (for the recipe screen), so library loads read less. |
| Search | Add a search index (e.g. OpenSearch) fed from Streams, if search needs to go beyond names. |
| Bedrock | Request higher model throughput quotas; queue estimates with backoff during spikes. |
| Recurly | Respect API rate limits with a queue in front of the usage sender and the webhook processor. |
| Regions | Consider DynamoDB global tables and a second region for latency and resilience. |
