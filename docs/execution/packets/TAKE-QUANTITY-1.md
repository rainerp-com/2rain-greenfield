# TAKE-QUANTITY-1 — A person takes a chosen quantity from stock and reads what each line is still owed

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Base `packet/BATCH-251L` `cacd284d7` with `packet/OWNER-DISTRIBUTION-1` `6eb7d0592` merged. Slices 2 and 3 of design BILL-SHIPPED-1. No migration, no reader rung, no permission, role or grant, no Critical-list file. Shards 189 and 190 are provisional (the clicked distribution journey moved off 180, which the merge had doubled).

**Exists (file evidence).** Take prepares a slip of the whole remainder, or up to a limit typed on the order line; its input was the record alone (`line-stock-draft.ts`). `lineStockPosition` (`canonical-model/src/line-stock.ts`) works out what is owed; no page showed it. The per-slip limit is already an optional field name in the order form.
**Missing.** A quantity on the Take step; ordered, taken, put back and owed on the record.
**Slice.** Any record whose lines take stock, already published ones too: one box per owed line on the Take page, and a table on the record page. No new Customize setting, so person and AI drafter still draft the same change.
**Left.** Return part of a slip and credit part of a bill (design slices 4 and 5).

## Claims

1. A person types how much to take per line and exactly that is on the slip. Above what is owed, above the line's own limit, zero, too many decimals, an unknown or repeated line, or a line that takes no stock is refused in words, writes no slip, and is never shortened. One wrong line refuses the whole slip.
2. An emptied box leaves its line out and it stays owed; all boxes empty is refused, never read as everything. Without quantities Take does what it did. Put back still takes no quantity.
3. A retry repeats the first answer; the same request key with another quantity is refused; two at once make one slip. The check runs again under the record's lock.
4. A refusal at Confirm returns to the boxes, keeps what was typed and says why.
5. The record page shows Ordered, Taken, Put back and Still owed per stock line, by the Take step's own arithmetic. A slip that waits is named and not counted.
6. The figures are read with the signed-in person's own rights. One refused, withheld or incomplete read shows "Not shown to you", never 0. Take then says it prepares everything still to take (as before).
7. "Billed by button" shows only where a released button bills what was taken and the person may read that bill type; a line billed whole reads "Whole line". **No design on this base has such a button, so the column does not appear here.** Checked in a scratch merge with `packet/BILL-TAKEN-1` `a8789ba46` (not committed): 10 billed after 7 and 3, no column once the bill read was revoked, "Whole line" for an order billed whole.

## Owner may change

Never shorten a typed quantity silently: it is refused with what is left. O1 (tax on a credit) and O2 (who may credit) are not in this lane.

## Controls (`TAKE-QUANTITY-1.expected-red.json`; each run red and restored in the lane on the final code)

`take-over-owed` (more taken than owed), `take-never-shortened` (a quantity cut without telling), `take-past-the-limit` (the line's own limit passed by typing), `owed-hidden-not-zero` (a refused read shown as nothing taken).

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)

- PostgreSQL at the final code: `take-quantity` 1/1 (8 scenarios), `owner-clicks-distribution` 1/1 (691 s; a run on an overloaded sandbox before it timed out opening a design page). On this branch before the last markup move: `owner-clicks-sale` 1/1, `line-stock` 1/1 (13 scenarios), `entered-units-posting` 2/2, `hold-edit-customer-decide` 1/1, `approval-composes` 1/1.
- Unit `take-quantity` 3/3. Integration `surface-data-binding` with contract `surface-runtime-contract` 256/256.
- Every one of the 261 unit files, in two parts (the first was cut at 40 minutes, the rest run after). Two reds, both green on the final code: `compile-perf-combined` passed its 90 s compile limit only once run without other suites; the shard packing check needed journey shard 190.
- Architecture, whole suite 391 of 401: four of the ten reds were this branch's (module name in a query, markup outside the registry twice, two journeys on shard 180), fixed and green since; six need a real docker or an unwritable lease as non-root, as OWNER-DISTRIBUTION-1 also found.
- `tsc --noEmit` 0 errors; eslint and prettier clean on touched files; `expected-red validate` OK; `regen-shared --check` current.
- Database at the end of `take-quantity`: 163 MB, log not measured; it uses `LINEAGE_INSTALL_VOLUME`.
- Not run: full CI, hosted runners, the other PostgreSQL files, `apps/web` Playwright specs, `owner-clicks-purchase`.

## Test it yourself

1. Open an order you built whose lines take stock, for 10 of an item. The page shows Ordered 10, Taken 0, Put back 0, Still owed 10.
2. Press Take: a box says "10 left to take", filled in. Type 11, Review: "Only 10 is left to take, not 11."
3. Type 7, Review, Confirm, then open the slip and confirm it. The order reads Taken 7, Still owed 3.
4. Put the slip back: Taken 7, Put back 7, Still owed 10.
5. Automated: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/take-quantity.test.ts` (about 2 minutes).

## Decisions

- Taken counts what came back later; Put back is its own column; Still owed is Ordered less what is out.
- The operation gateway admits `quantities` only on an operation carrying the Take binding, at run time: no published design changes. An older server refuses the key.
- With typed quantities a blank per-slip limit means no limit; without them Take still refuses a blank one, as before.
- More than 100 confirmed slips, or 1000 rows of one list, reads "Not shown to you" instead of a partial sum.
- The clicked distribution journey types 7 against a limit of 8 and reads the table after each step. BILL-TAKEN-1 edits the same two journey files; keep both sides.
- Shared files touched, a few lines each: `surface-composition.ts`, `surface-runtime.ts`, `component-registry.ts`, both composition roots, `semantic-operation-gateway.ts`.

## Follow-ups

- `billKeyPrefix` (BILL-TAKEN-1) and the reader both write the claim key; share one function once joined, and move the scratch check into `bill-taken.test.ts`.
- "Whole line" does not check who may read the earlier bill's type; it shows no number or amount.
- "Not shown to you" is also what an incomplete read says; a second sentence would tell them apart.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "TAKE-QUANTITY-1", "base": "81709a027b8aa69485f2d14344f9bc6459fee85d", "head": "72bcca3da02565bd705805839848b4ffa2294cce", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/web/src/component-registry.ts", "apps/web/src/line-position.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/take-quantities.ts", "package.json", "packages/canonical-model/src/line-stock.ts", "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-position-read.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/TAKE-QUANTITY-1.expected-red.json", "test/helpers/owner-clicks-distribution.ts", "test/helpers/reachability-producers.ts", "test/postgres/owner-clicks-distribution.test.ts", "test/postgres/take-quantity.test.ts", "test/unit/take-quantity.test.ts"], "symbols": [{"path": "packages/canonical-model/src/line-stock.ts", "name": "chosenSlipQuantity"}, {"path": "packages/postgres-provider/src/line-stock-position-read.ts", "name": "lineStockPositionRead"}, {"path": "apps/web/src/take-quantities.ts", "name": "offerTakeQuantities"}]}
```
