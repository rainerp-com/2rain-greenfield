# RUNNING-CHARGE — the "charge so far" column on a list (S34)

Design only. Written 2026-12-10 from `origin/main` `506750fd`. Extends BILLING-BINDINGS §10. No product code.

## 1. Member shape (generic)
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

## 4. Refusal
A row whose quote refuses shows a blank cell with the refusal reason as tooltip (never a number). A missing
quote grant omits the column. A stale or unpublished-price plan refuses with the plan's own reason text.

## 5. Tests
Unit: parser/apply/refusal text, replay, preview, drafter coverage, discovery S34 flip. PG (shard 82):
"on-rent list shows charge to now; frozen after return equals the bill; hidden without quote grant; row
refusal blank with reason; 50-row page within budget". Red probe: read under a system role instead of the
viewer's grants -> "hidden without quote grant" fails.

## 6. Status of this packet run
Design written; the build was **not** started in this run. The list result envelope
(`SemanticQueryResultEnvelope`, `sharedListView`) has no per-row derived-cell channel, so the build needs
a new list-DTO field, a gateway executor that fans out quote gets, the schema key + reader rung, the web
lazy cell and the member/drafter/screen pieces together. That is a full vertical (est. L, not M), needs
an orchestrator charter and a Sonnet/Opus lane with a working PG, not a single light pass.
