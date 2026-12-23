Verdict: ACCEPT
9caf7c93f5afd18d20ae993b56a5d9f375ba8fdb

First round. Own commits only (`git diff fa2fb21e9 9caf7c93f`). By reading, plus three small scripts on the pure
compiler and customization functions. No database, no test run.

## Blocking defects
None found.

## 1. Ways out that I followed (closed unless said)
- Get, list, search, sort, filter, before/viewer filter, view counts, list figures, sums, match keys: checked against the
  definition after the cost is taken out, or refused because an argument names it (`semantic-query-gateway.ts` #answer).
- Labels through a link, related filters, child search, totals and totals of totals: withheld (`authorizeRollups`, `dependentQueryWithoutFields`).
- Calculated display fields on the item, also one built on another: withheld with the cost.
- Stored calculation or derived total on the item from the cost: I tried to author each. Customize or the compiler refuses all of them.
- Reports: refused whole. CSV: written from the page already stripped. Dashboard figure naming the cost: "Unavailable".
- Operation results and retries: every result goes through `readBackWithoutItemCosts`; if that question fails, the cost is withheld.
- Assistant, workflows, scheduled work, document templates: same two gateways, no path beside them found. Read only; no test.
- Change history and events: change documents do store the figure. The SQL readers I found take the trigger, a stock document or an open item, not an item's fields. No page shows an item's history.
- Import: compares its own two read-backs; same answer for the same person. A right changed in between gives a refusal.

Open, and stated in the record:
- A field on an owner's own record type that copies the linked item's cost shows it to every reader of that record.
- Purchase lines show their stored price. Who may add a purchase line learns any item's cost by picking the item.
- A rule or move condition on the cost can be narrowed down by repeated tries.
Open, not in the record:
- An assistant conversation keeps an answer given while the person still had the right.

## 2. Who loses more than the cost
- Editing: the form leaves the field out of the patch, so the stored cost stays (the clicked test checks 7.31 at the end). A right lost between opening and saving gives a refused form, never an emptied cost.
- Costed take, posting at cost and replenishment use movements, receipts and order prices, not the item's standard cost. Nothing changes there.
- A person who may change purchase lines but not add them loses the starting price when they change the product on a line.
- A release without the "Inventory value" query hides the cost from everybody, the owner too. Stated and fail-closed.

## 3. The rule
- One function, `mayReadItemCosts`, asked by both gateways and the page preview. Fail-closed on no query, no permission, a refusal without companies, an error after a write.
- `heldLegalEntityIds` is added only to a DENY, only for this input kind, only when no company was named. It is rejected on an ALLOW. No existing decision changes; I compared the branches one by one. Only `item-costs.ts` reads it.
- The workflow gateway rebuilds decisions and drops that list, so a workflow whose role is for ONE company never sees the cost, though a person in the same place would. Safe, but not "held in any one company".

## 4. Speed
Eight decisions, one after another. In a page they share its snapshot (measured about 1 ms). Outside a page each is a transaction of its own (+18 ms for a get), and an imported item row asks up to three times.
Easy gain, not blocking: one read of the principal's grants for the whole set, or keep the answer per request view. Asking the eight together also helps, but takes eight connections.

## Non-blocking notes
- `#authorizeMapGroup`, timeline facts and the booking window's resource label read the unstripped query. Only a design that uses the cost as a TITLE there would show it; no request can choose it. Worth the same strip.
- `previewWithheldFields` failing is swallowed on the page: columns stay with empty cells, the figure is still withheld.
- `namesField` turns every definition and argument into JSON on each query; small, but it runs for people who hold the right too.
- "Every read" is wider than the tests: document template, AI employee, workflow, scheduled work and import have none. The record admits the first and the AI/scheduled part, not workflow and import.
- "No installed role loses it" holds: Admin has every right, Mechanic/Driver reads only companies (`domain/src/app/builder.ts:450`).
- The record has NO "CI tier" line. Add `CI tier: pending full` at the join.
- `owner-clicks-shared-names` is reported red on BATCH-258 alone. Its later steps look for the cost and never ran with this packet, so they must run once green.

## Controls not genuine
None. I read all 10; each mutation removes the protection it names. `narrowed-list`, `saved-list` and `in-reports` rest on unit tests, not on PostgreSQL.

## Join notes for BATCH-259
Overlaps come from `git merge-tree` against each branch as it stood today; some conflicts come from older bases, not from this packet.
1. **FREIGHT-COST-1** adds no item query and no standard cost. `semantic-operation-gateway.ts` merges without a conflict; `surface-composition.ts` needs hands: keep the `itemCostFieldIds` cell rule. The right is taken from the queries that "Inventory value" names, so ANY read added there takes the standard cost away from people who lack it. It adds none today; check again in the joined release.
   Its page and "Add cost to stock" show average costs under their own reads. That is not this gate.
2. **A second get query with an `average_cost` result:** the first one found decides who has the right. Keep exactly one, or name it by ID.
3. **A new cost field on items** is hidden only if added to `ITEM_COST_FIELDS` (`canonical-model/src/item-costs.ts`). None of the eight adds one.
4. **MERGE-RECORDS-1:** its choices go through the query gateway and show only name, number and code fields. Its preview shows a stock value ("CAD 17.50") only to who holds every read of a costed stock action: another set than this one. Leave both. Merge `serving-gateways.ts` with both forwards.
5. **BOOKING-EDGES-1:** `serving-gateways.ts` needs both new forwards (`previewWithheldFields`, `previewMoveWarnings`); both are easy to lose in a merge by hand. Its move warnings are a new sentence driven by a condition: one on a linked item's cost tells yes or no to who may not see it.
   `surface-runtime.ts` and `surface-composition.ts` conflict; every new list or record page must start from `withoutWithheldFields`.
6. **GREEN-TAG-1:** conflicts in `semantic-operation-gateway.ts`; keep the wrapper around the whole of `invoke`, so that its new results pass through `readBackWithoutItemCosts`. Also `surface-runtime.ts`, `surface-composition.ts`.
7. **BILL-TAKEN-1:** `surface-composition.ts` by hand. **UNIT-EXCHANGE-1, EARLY-OUT-1, INVOICE-WORDS-1:** only shard, script and test lists against this packet's files.
8. Every branch: `ci.yml`, `package.json`, `reachability-producers.ts`, shard counts in `repository-hygiene.test.ts`. Shard 213 is moved by MERGE-RECORDS-1 too.
9. After the join run `item-cost-hidden`, `item-cost-hidden-clicks`, `shared-names-owner-built`, `replenishment`, and the 10 controls whose files moved. Re-pin the X9 digest once.

## Not verified
- No test, control or database run by me; the lane's counts and times are its own word.
- Full CI, browser spec suites, phone width.
- Whether a very large import still fits its time limit with the extra decisions.
- The sibling branches beyond their diffs in cost, gateway and page files.
