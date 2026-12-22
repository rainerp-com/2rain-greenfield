# OWNER-COUNT-1 — An owner counts stock and corrects it by clicking

Status: STOP (posting a counted difference in a company that keeps stock in its books needs an account the owner has not ratified; everything else is built)
CI tier: pending full
Base `packet/OWNER-DISTRIBUTION-1` `6eb7d0592`, merged once at `d522dc22f` (its review round 1; its two later commits change only its record). No migration of its own, no permission or grant, no workflow dispatched. One new entry in the built-in release. Shards 181 and 182 are provisional.

**Exists (each step tried by clicking first).** Stock counts are a built-in document on main: Start, Review, Post, Return to counting, Cancel, Correct, Reverse, blind mode (`stock-count-route.ts`, `inventory-count-read-model.ts`, STOCK-COUNTS-2). They count owner-built stock as they are, because owner-built receipts and shipments write the same movements. `packet/STOCK-COUNTS` is the older design; nothing was taken from it.
**Missing.** (a) Stock that moved after it was counted was absorbed at Review: count 6 of 7, ship 1, and Review read "expected 6, counted 6", so the missing one vanished. (b) A difference had no value. (c) Every refusal in the count's dialog gave a code, not a reason. (d) A company with stock accounting cannot post any count.
**Slice.** (a), (b) and (c) are fixed for every count; the dialog part of (c) for every task. (d) is refused in words and written below as the owner's question.

## Question for the owner (ADR-0093 lines 431-451; the step stops here)

When a count finds less or more than the books say, which account takes the difference?
- X22's design note (line 24) proposes: short 8 of cost, debit a "variance" expense and credit Inventory; found with a known cost, the reverse; found with no known cost, held until someone gives it one. The role is not ratified, so nothing posts to it.
- Not chosen for you: booking a shortage to Cost of sales. The product could do it, but it would hide losses inside the cost of what was sold.
Once answered, the block needed is a valued count effect in the stock books (a migration and a Critical read), which also covers Correct and Reverse.

## Claims

1. `owner-clicks-count` (stock accounting on): an owner alone, by clicking, from a blank company receives two items at two costs in two places, ships some, counts the north depot blind, sees no expected quantity until Review, is refused for the unit that shipped meanwhile, counts again, and reads the differences: -1 worth CAD -2.67, and +2 with no value. Post is refused in words. Stock by location, Inventory value (CAD 26.72 and 19.50) and account 1200 (46.22) are unchanged and equal.
2. `owner-clicks-count-posted` (stock accounting not turned on): the same count posts once. Stock by location shows the counted quantities, Inventory value falls by exactly the 2.67 shown, the two found units read as unvalued, and the next shipment works.
3. Both follow OWNER-JOURNEYS-5's rules: request log one for one, debts exactly the two hosting steps.
4. Review refuses when stock of a counted product moved at that place after its quantity was last entered, and names the lines. The order comes from database transaction ids, not clocks.
5. The value of a shortage is derived as Inventory value derives it, from the same reads under the same permissions; without them, or with any cost withheld, no value shows.

## Gaps (none built)

1. The account for differences (above). Until then an enrolled company's count is a report only; even a count with no difference cannot be posted.
2. A new count opens with one empty line that must be removed (×) before saving, although Start counting fills the lines.
3. A Narrative is required at Review, but the form does not mark it.
4. The same number entered again is not an entry. After a movement, the person empties the box, saves, and types it again. Block: "still correct" on a line.
5. A movement is noticed by when it was entered, not by when the shelf was looked at: goods moved between looking and typing are not seen. A database restored from a dump orders old entries wrongly, so counts open across a restore should be counted again.
6. A posted count no longer shows the value of its differences: the average has moved on and a count stores no cost.
7. A count lists its products in the order of their stored ids, which means nothing to the person walking the shelves. "Back to order" is the dialog's wording on a count. Reasons are a fixed list.
8. Correct and Reverse were not clicked in the journeys (existing tests cover them). Counting by a second staff person is covered by the existing blind-counter test, not by clicking.

## Controls (`OWNER-COUNT-1.expected-red.json`)

`count-movement-lost`, `count-posted-twice`, `shortage-at-the-wrong-cost`, `found-stock-given-a-cost`, `blind-count-shows-the-book`. `count-posted-twice` shows the second Post is no longer recognised; the posted state still refuses it, so no single edit makes it post twice.

## Gates

Sandbox PostgreSQL 16, Chromium, Node 22.22.2, on the merged tree.
- PostgreSQL: `owner-clicks-count` 1/1 (504 s), `owner-clicks-count-posted` 1/1 (516 s), `inventory-stock-counts` 13/13, `inventory-stock-count` 15/15, and the three journeys that share the changed helpers: sale 1/1, purchase 1/1, distribution 1/1.
- Browser spec `inventory-stock-counts` 1/1, updated for the new column (run with the machine's own Chromium; the wrapper marks any filtered run as failed).
- Unit, whole suite in five parts: two reds. The change-history guard was this lane's, is fixed and green (29/29). `record-import-task` only wanted a committed tree and is green on one (5/5).
- Integration `surface-data-binding` 169/169. Contract `surface-runtime-contract` green. Agent 109/109. Compiler 242/242: the two compile-time budgets need an idle machine and passed once it was.
- Architecture 395 of 401: the same six reds OWNER-DISTRIBUTION-1 lists on untouched main (real docker, or a lease unwritable for root).
- Controls: all five run red and restored, before the last test-only commits; the lines they change have not moved since.
- `tsc --noEmit` 0 errors; eslint and prettier clean on touched files; `check:app-release` and `regen-shared --check` current.
- Not run: full CI, hosted runners, other PostgreSQL files (among them the composed application), other browser specs, the database volume peak in CI (the fixture uses `LINEAGE_INSTALL_VOLUME`).

## Test it yourself

1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/owner-clicks-count-posted.test.ts`: `ok 1` and the two hosting debts.
2. By hand: Stock counts, New, choose a location and "Blind", remove the empty line, write a Narrative, save, Start counting, Edit, type what is there, save.
3. Ship one of the counted items, then press Review: "Stock moved here after it was counted: line 1. Count again ...".
4. Count again and Review: each shortage shows its value. Post: stock changes, or the page says why it cannot.

## Decisions

- Review refuses after a movement rather than adjusting the count itself: only the counter knows whether the shelf was seen before or after.
- Found stock shows no value, because Inventory value states it as unvalued.
- In the shared task dialog (`surface-composition.ts`), a refusal with a plain sentence at the first step shows that sentence and no longer offers "Retry same request": nothing was done.
- Pins moved by the new release entry: two booking chain digests, the X9 release root, and the section-blocks golden (only the release hash differs).
- `g16-linked-reads-s2` lists every reader of the change history. The count's reader is added to it, held to one field ID and a transaction id: no recorded value.
- Edits outside the topic: `clickSupply` takes a product and a place, and `choose` the text a list shows.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "OWNER-COUNT-1", "base": "d522dc22f3da1fe919012513751c97b7c7d47b22", "head": "c1b1c507e99779ec8e01b0c208fa1f34a7428b36", "changedPaths": [".github/workflows/ci.yml", "apps/web/release/app.authored.json", "apps/web/release/app.compiled/ea3e3d9f1610051a40943694cfb8bb751936129712a82e65941490e9364d151f.json", "apps/web/release/app.compiled/index.json", "apps/web/src/plain-refusals.ts", "apps/web/src/surface-composition.ts", "apps/web/test/browser/inventory-stock-counts.spec.ts", "docs/architecture/posting-kernel-guarantees.md", "package.json", "packages/domain/src/inventory/valuation.ts", "packages/domain/src/inventory/workspace.ts", "packages/postgres-provider/src/inventory-count-read-model.ts", "packages/postgres-provider/src/inventory-posting-capability-executor.ts", "packages/postgres-provider/src/inventory-valuation-read-model.ts", "packages/postgres-provider/src/inventory-valuation.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/stock-count-route.ts", "scripts/run-matrix.sh", "test/evidence/OWNER-COUNT-1.expected-red.json", "test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json", "test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json", "test/fixtures/section-blocks-s1/golden-renders.json", "test/helpers/owner-clicks-count.ts", "test/helpers/owner-clicks-journey.ts", "test/helpers/owner-clicks.ts", "test/postgres/inventory-stock-counts.test.ts", "test/postgres/owner-clicks-count-posted.test.ts", "test/postgres/owner-clicks-count.test.ts", "test/unit/g16-linked-reads-s2.test.ts", "test/unit/inventory-definition.test.ts", "test/unit/inventory-valuation.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/stock-count-route.ts", "name": "assertNothingMovedSinceCounted"}, {"path": "packages/postgres-provider/src/stock-count-route.ts", "name": "stockCountPostRefusal"}, {"path": "packages/postgres-provider/src/inventory-valuation.ts", "name": "varianceValue"}, {"path": "packages/postgres-provider/src/inventory-valuation-read-model.ts", "name": "inventoryValueByItem"}]}
```
