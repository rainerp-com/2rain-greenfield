Verdict: ACCEPT
0c9877abaf215456004adbe7ce7da79427e599c0

LOT-EXPIRY-1, second read: only `git diff 24d2afe812 0c9877abaf` and the record. By reading; no test was run by the reviewer. Nothing blocking.

- **B1 is cured.** `lotValue` (`packages/postgres-provider/src/lot-expiry-screens.ts`) gives no value unless the item's `unvalued_quantity` is exactly `'0'`; a figure that is missing counts as unknown. The check comes before the "all of an item" branch, so a lot that is the whole item says "Not known" too. Every row of every place goes through this one function, and the page shows no total.
- **A failed value read leaves the list standing:** the days and quantities stay, the value column goes, and one sentence says why. Who may not see costs still gets no value and no such sentence.
- **The new tests are red without the cure (by reading):** the unit row expects null for 10, 90 and 100, where the old code gave 32.50, 292.50 and 32.50; the PostgreSQL row expects null for R-1 and R-2, where it gave 19.50 and 32.50.
- **Nothing else changed** but shard 594 in the generated `scripts/run-matrix.sh`. No migration, right, posting or control.

Filed: that the list stands after a failed read is tested on the page's words only, not with a read that really fails.

Owed before the join: the gates the record still calls STILL RUNNING (neighbouring PostgreSQL files, unit, compiler, integration, agent). "At the join" below stands unchanged.

---

# First read (REVISE at 24d2afe8124bb07396ec138d4f31e4fea8f84258; B1 answered above)

LOT-EXPIRY-1, independent code review. Base 610cd3762 (packet/BATCH-274). Read by diff only; no test was run by the reviewer. One blocking point, a small cure. Stock, rights, company separation and the migration hold. The next read covers only the change for B1.

## Blocking

**B1. The list states money for goods whose cost nobody knows.**
`packages/postgres-provider/src/lot-expiry-screens.ts:375-385` (`itemValues`) and `:226-237` (`lotValue`).
- Cause: the item's figures come from "Inventory value", but its `unvalued_quantity` is not read. `itemCostFigures` (`packages/postgres-provider/src/inventory-valuation.ts:437-461`) gives an average over the costed units only, also when other units of the item have no cost (`complete` stays true). `lotValue` multiplies that average by any lot.
- Scenario: lot A, 10 received at 3.25. Lot B, 90 found by a count, no cost. "Inventory value" says CAD 32.50, average CAD 3.25, unvalued 90. This list says A = CAD 32.50 and B = CAD 292.50, together ten times what the stock is worth. The other way round, 1 received at 500.00 beside 100 found shows CAD 50,000.00 for the found lot. If both are one lot, the same goods show CAD 32.50.
- The record (point 5) promises "Unknown cost: Not known". That holds only while the whole item has no cost, which is the only case the test has (Resin, R-1).
- Cure: carry `unvalued_quantity` in `ItemWorth`; `lotValue` answers null ("Not known") unless it is exactly `'0'`. Which lot the uncosted units lie in is not known, so this counts for every lot of the item, and for the whole of it too.
- Tests: one row in `test/unit/lot-expiry.test.ts`, and one in `lot-expiry-arrival`: receive some of the item that was found without a cost, both lots say "Not known". No control is needed (a display, nothing is posted).

## Read and found right
1. **Goods out.** The one place that asks is unchanged: `inventory-posting-service.ts:3023-3035`, inside the posting, under the item locks, on the day it is recorded. It covers every shipment and every document that issues, so also making, exchange, several steps in one press, assistant, workflow and an approval given earlier. 0327 refuses before it looks for a yes, so an old yes opens nothing. Count, adjustment (scrap) and return to the supplier ask nothing. A transfer inside the company asks nothing either, as SHOP-STOCK-1 decided; the goods stay the company's and are asked about when they leave.
2. **Goods in.** The days are kept in one transaction of their own before the posting; if one is refused, nothing is posted. If the posting then fails, the day stays on the lot and a retry with the same day writes nothing. Another day than the lot has is refused without a reason. Two people: the advisory lock, then a fresh read (READ COMMITTED), so the second one is refused. Good to the end of the day itself, in the business's own time zone.
3. **Whose choice.** The switch is per item and company, the rule per company; both only the owner seat. The day needs the right to post an arrival there. Another company reads the default. An item followed by lot is never merged. The value comes through the governed query and is left out for who may not read it.
4. **File.** One transaction, at most 500 rows, only 2027-01-31, only lots on hand, two items of one name refused.
5. **0327.** The restated texts start from 0306, which is still the last one at 2b9e9fda4 and in BATCH-275 (9fe0a6307). The two old signatures have no caller left. Grants, search_path, forced row security, append-only and "never a robot" as in 0306.
6. **Sums, designs, papers.** No posting, compiler or model file changes. A made paper is stored bytes.
7. **Closed.** Everything stands behind `lotExpiry`; no new design member, so `staff_member_closed_part` needs no row.
8. **Trade words.** None in rules or code paths.
9. **Tests.** The seven controls hit the protections they name; the six of SHOP-STOCK-1 follow their function.

## Filed (no round)
- A day typed wrong for a lot that then did not come in cannot be corrected until it does: the item's page lists only lots on hand (`page`, `held`), while the refusal sends the person there. Way out today: leave the box empty, post, then correct.
- `itemValues` reads page by page, and each page of 100 items replays the whole cost history: slow with thousands of items. A failure of that replay (not a missing right) also takes the whole list down, which it did not before; "Not known" would do.
- A receipt that a step of another record's move posts, and the assistant's, ask for no day (said under Limits). Where the company refuses expired lots, such a lot leaves freely until somebody dates it; the list counts it as undated.
- File: a lot that has another day is named by its lot, not its row; only the first wrong row is named.
- Two people at one moment is tested one after the other, not at the same time.
- The French words on a paper have no test.

## At the join
- BATCH-275 has its own 0327 to 0333. Give this one the next free number, and move the path in `LOT-EXPIRY-1.expected-red.json` (5 entries), `SHOP-STOCK-1.expected-red.json` (6 entries) and the texts that name it. Make the schema picture again.
- Conflicts seen against BATCH-275: `surface-runtime.ts`, `ci.yml`, `package.json`, `schema.snapshot.json`, `expected-red-live-target.test.ts`, `reachability-producers.ts`. In `surface-runtime.ts` keep both sides of `showIssue`: its `note` and `arrivalFields()` here, CREDIT-FREES-1's part there. `keepLotDays` stays before the first `invoke`.
- Run: `lot-expiry-arrival`, `-finish`, `-paper`, `shop-stock-expiry`, `-ship`, `-pick`, `owner-clicks-shop-stock`, `stock-tracking*`, `count-books`, `document-stock-issue`, `document-stock-valued`, `linked-paper`, `-signed`, `-clicks`, `migrations`, `application-grants`, `engine-grants-explicit`; unit `lot-expiry`, `merge-points-at`; architecture; the 7 and 6 controls at the new number.
- The gates the record calls STILL RUNNING are owed before the join.
