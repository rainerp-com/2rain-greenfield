by M-2, 2026-12-31T02:39Z

TWO-PRICED-RULES-1: a record with two price rules that BOTH price by something (its item or kind) cannot issue a bill that has a line of each; Issue answers `openItem.lineSourceChanged` every time. Nothing wrong is billed, but there is no way out for the person.
Why: `useFencesTogether` (packages/postgres-provider/src/service-use-fence.ts) keeps one cursor for each record, and the cursor of `northstar.billing:agreed-price` holds the digest of the rule: two rules, two cursors, so it answers null and all lines count as changed. Older than OUTSIDE-1-B3, seen while testing it (main f8fca1f721 has it).
Cure to look at: for that binding one entry for each record AND rule, the lock order by record kept. Test: hires with `kinds` and `fee` in test/helpers/hire-design.ts (its fee takes the same `pricedBy`), hand over, return, generate, issue.
