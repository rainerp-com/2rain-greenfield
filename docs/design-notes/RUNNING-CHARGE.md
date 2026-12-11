# RUNNING-CHARGE — the "charge so far" column on a list (S34)

Design only. Written 2026-12-10 from `origin/main` `506750fd`. Extends BILLING-BINDINGS §10. No product code.

## 1. Member shape (generic)
(As designed; as built see §6: the member key is `saveListView.runningCharge: { plan }`, the column key
`charge: { query }`.)
`saveListView` gains a column kind `{ kind: 'billingQuote', planId }` (patch kind stays `saveListView`; the
old probe name `addRunningChargeColumn` is retired in the discovery row, S34 flips to accepted). Valid on
any list whose source type is the billed type of a bound plan (`plan.bindings.quoteQueryId` set), else
`Choose a rate plan bound to this list's record type.` The list declaration gets one optional column key
(`quote: { planId }`, label "Running charge (before tax)", format `money`), one surface reader rung
(provisional top+1; `node scripts/renumber-rungs.mjs --base origin/main`). Screen form and drafter entry
follow `saveListView` (choice draft: listed plans of this list's type only; model never emits IDs).

## 2. Where the number comes from
Only `billingServiceReview` / `billingQuoteReadModel` (`postgres-provider/src/billing-quote.ts`) via the
semantic query gateway on the plan's quote query: the same code the Quote and Generate charges use
(`quoteBillingService` / arrears review). No second formula. As of the snapshot instant (`snapshot.as_of`),
company scope from the quote query's `legalEntityScope`, under the viewer's grants (quote grant); a viewer
without it gets no column (never zero). Cross-tenant impossible: the gateway request is the viewer's own.
A returned/invoiced rental freezes because its evidence interval is closed (the review reads the same
possession end the bill does); the number equals the bill's pre-tax amount.

## 3. Cost and cap
A quote is a `get` of one record: it opens a snapshot, reads evidence, roles, tables and assignments
(several queries per row). Not free. Rules: the column is computed only for the rows the page shows, page
size capped at 50 for lists carrying it, computed **lazily** (the list renders, then cells fill from a
bounded-concurrency fetch of 4, each row independent). Budget target: 50 rows < 3 s on the PG test shard.
If measured above that, STOP and ship nothing rather than raise the cap. Read-only: no lock, no write, no
new storage, no migration.

Amended 2026-12-10 (ruling: option A, constrained): measured 3695 ms in CI, the page is now read in one
read snapshot. Read once per page, because each is the same for every row under one viewer: the policy
epoch, the viewer's grant set, and the terms read's plan and grant check (one SQL function for the page's
customers, migration 0138: the one storage addition, a function, no table). Still per row: each row's
decision, its record reads in the page's company, and its refusal. Cap 50, concurrency 4, budget 3 s.

## 4. Refusal
A row whose quote refuses shows a blank cell with the refusal reason as tooltip (never a number). A missing
quote grant omits the column. A stale or unpublished-price plan refuses with the plan's own reason text.

## 5. Tests
(As designed; as built: PostgreSQL shard 96, the red probes and the possession 50-row case are in the
packet record.) Unit: parser/apply/refusal text, replay, preview, drafter coverage, discovery S34 flip. PG (shard 82):
"on-rent list shows charge to now; frozen after return equals the bill; hidden without quote grant; row
refusal blank with reason; 50-row page within budget". Red probe: read under a system role instead of the
viewer's grants -> "hidden without quote grant" fails.

## 6. Status
Built by RUNNING-CHARGE-1 under the orchestrator's ruling of 2026-12-10 (fork A). The column key is
`charge: { query }` on the list column and the member key is `saveListView.runningCharge: { plan }`;
the gateway method is `readRunningCharges`. The page renders with its charges in one round trip (no
lazy route). The cell is the charge to date before tax, including amounts already drafted; it equals a
Generate draft only for a row not yet billed. See `docs/execution/packets/RUNNING-CHARGE-1.md`.
