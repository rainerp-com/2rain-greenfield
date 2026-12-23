# QUANTITY-1 — One account of a line: asked, booked, taken, put back, billed, credited, still to take, bill and order

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/QUANTITY-1` from `packet/RETURN-CREDIT-1` 10ebcf0f2, `packet/BATCH-261` 014ff4d43 merged. Critical by subject (money). It READS: no migration, reader, grant, permission, change kind, AI exception or dependency.

## Start
- **Exists:** Take's rule (`lineStockPosition`), the claims of bills and credits in the database (0262), one rule for credits without a quantity (`loweredCredits`), one for what is still to order (`stillToOrder`). **Missing:** one place that puts them together; the order's page added up bills by itself.
- **Slice:** the account (`line-account.ts`, pure), the read that fills it (`line-account-read.ts`), a comparison with today's figures, and one reader switched: the order's page, which now also says what is **still to bill by button**.
- **Pairs with this cause** (`block-pairs.ts`, `quantity`): rule+count, booking+count, stock+price, count+raise, count+price, count+time, due+stock, due+count. **None changes its answer:** each needs a connection that reads the account. FACTS-1 can take "quantity open" from it.

## Claims
1. Each figure has one meaning, a unit and a source. What is not known says why (not shown, billed whole, another unit) and is never 0.
2. out = billed − credited − over-billed + kept + to bill, over 3,000 generated histories. "To bill" is counted slip by slip: 7 billed with 2 back and 3 more out is 3 to bill and 2 to credit, not 1.
3. A credit without a quantity is money and settles no goods.
4. The page's figures equal the account and a plain model that knows no code, at 83 states of generated histories, 16 of the turns two steps at once. What the billing button drafts anew is what was "to bill".
5. The credit button proposes exactly what the account calls over-billed (3,000 histories; 20,000 once by hand). "Ordered for this record" gives the same need, holds and still to order at every step of `part-for-record-pages`. The three-in-one order page agrees at four moments.
6. Who may not read bills sees neither bill column.

## Review round 1: REVISE, open
A new lane does it (`ROUND-254.md`). **B1, money:** the advice about credits is still kept once per line, so with goods of an item before it is said twice, once under an item that was never billed. Also: `readLineAccounts` and `readAccountStock` have no caller but tests; only wiring is proved now where the page itself reads the account.

## Findings
1. **The page was wrong, and is switched.** 7 pumps are out and billed 35.00; the line is then changed to name a filter. The page said "7 EA billed, but only 0 still out, because goods came back; an issued one must be voided". Nothing came back, and the bill is right. Now those 7 stand apart. When they do come back the page still says so.
2. **Two units, not switched.** 6 EA are taken, then the line is changed to 10 BOX: the page, Take's rule and "ordered for" say 4. The account says "not known". Take and the billing button refuse such a line already. A switch needs words in those forms.

## Not switched, and why
- `line-stock-owed.ts`: it asks Take's rule already, and runs as the module role, which may not read movements. In finding 2 a switch would change the stored "not sent again": stopped, as the brief says.
- `docgen-invoiced-guard.ts`: it answers yes or no and holds no quantity.
- `received-quantity-projection.ts`: the built-in orders (not in this slice), and an independent check on purpose.
- `progress-remaining.ts`: it only calls the database's count of matched lines. The account does not read that source yet.
- `ordered-for-facts.ts`: no arithmetic of its own; only finding 2 would differ. So `accountsToOrder` has no caller but the comparison.
- The billing press: left out, as the last step of its own review.

## Decisions
- The read is a fixed number of set reads, not one statement: the module role may not call the core's readers, the login may not read module tables, and no grant was added.
- It takes no lock: callers that write hold the record's lock.
- The column "Billed by button" keeps its figure (credits are off it). The new one is "Still to bill **by button**", because a bill typed by hand names no line. That gap of BILL-TAKEN-1 stays open: **a typed line can still bill the same goods again.** So the brief's "never more, through Bill lines, a typed line and a supplied line together" holds for the buttons only.
- The warning about typed bills before a press now appears when something is to bill, not when out is above billed.
- RETURN-CREDIT-1's numbers are the ones the notes give: 0262, readers 181 to 183.
- `bill-taken-credits-walk` runs its walk from a helper now, unchanged, so that both tests use one.

## Not in this slice
A stored table of quantities; the built-in orders; "bill it one way" becoming "never more than taken"; the counted (matched) quantity as a source; converting units.

## For the join
BATCH-261 555b1628e (all five joined) conflicts in shared lists and in `line-stock-position-read.ts`, one line of SQL: keep `s.quantity_line_id::text AS slip` AND `s.line_revision::text AS revision`. Not merged here. Shard 281 is provisional.

## Controls (`test/evidence/QUANTITY-1.expected-red.json`), 8 of 8 red and restored
`quantity-kept-not-billed-again`, `quantity-money-settles-no-goods`, `quantity-hidden-is-not-zero`, `quantity-whole-is-no-number`, `quantity-units-never-mixed`, `quantity-item-before-apart`, `quantity-out-by-movements`, `quantity-before-item-back-told`.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16 en_US.UTF-8, the machine's Chromium)
- Clean: typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (5989 entries). `migrations` 7 of 10: the 3 reds compare `db/schema.snapshot.json`, whose content is equal here except the ORDER of two overloads of the older `attest_booking_approval` (this machine sorts text differently). It was not written again.
- PostgreSQL, 27 files of this packet and around it, 153 tests, 0 failed. New: `line-account` 3, `line-account-cases` 5. Touched: `bill-taken-credits-walk` 2, `part-for-record-pages` 9, `three-in-one-distribution` 1, `owner-clicks-distribution` 1 (red once at load 11 on 4 processors, a page wait of 20 s on the arrivals form; green alone, 596 s). Around: `bill-taken` 23, `-credits` 10, `-drafts` 1, `taken-claims` 10, `taken-stages` 2, `take-quantity` 9, `line-stock` 14, `-hold` 8, `-part-return` 4, `put-back-owed` 6, `-part` 6, `-numbered` 1, `-upgrade` 4, `return-credit` 2, `-slips` 7, `-edges` 7, `entered-units-posting` 2, `part-for-record-booked` 1, `-sent-back` 10, `priced-supply` 4, `owner-clicks-put-back` 1.
- Unit: the 37 files that name these modules, 695 passed. Architecture: 414 passed, 7 failed: six need a real Docker or a user who is not root, as in BATCH-256; the seventh (shards too full after the base merge) is fixed and its file is green.
- **Not run:** full CI, the whole unit, integration, compiler and agent suites, the other `return-credit-*` and `part-for-record-*` files, a person without bill rights in a browser (tested through the page's reader).

## Test it yourself
1. `node --import tsx --test test/unit/line-account.test.ts` (seconds), then with the sandbox PostgreSQL `test/postgres/line-account-cases.test.ts` (one minute) and `line-account.test.ts` (two).
2. By hand: an order of 10 at 5.00 with "Bill what was taken". Take 7: the page says 7 still to bill by button. Press the button: 7 billed, 0 to bill. Take 3: 3 to bill.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "QUANTITY-1", "base": "a8a5228a1f79ae913f46baac1fe50a471050347f", "head": "7a2f37f14f051e6a7ad682e11e0da5ef894f591c", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/line-position.ts", "docs/design-notes/BLOCK-GAPS.md", "docs/execution/packets/QUANTITY-1.md", "package.json", "packages/canonical-model/src/line-account.ts", "packages/canonical-model/src/line-stock.ts", "packages/postgres-provider/src/line-account-read.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/line-stock-position-read.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/QUANTITY-1.expected-red.json", "test/helpers/line-account-beside.ts", "test/helpers/owner-clicks-distribution.ts", "test/helpers/reachability-producers.ts", "test/helpers/taken-billing-world.ts", "test/helpers/taken-credit-walk.ts", "test/postgres/bill-taken-credits-walk.test.ts", "test/postgres/bill-taken.test.ts", "test/postgres/due-again-joins.test.ts", "test/postgres/due-again.test.ts", "test/postgres/line-account-cases.test.ts", "test/postgres/line-account.test.ts", "test/postgres/merge-running-time.test.ts", "test/postgres/owner-clicks-carriage.test.ts", "test/postgres/owner-clicks-distribution.test.ts", "test/postgres/part-for-record-pages.test.ts", "test/postgres/part-for-record-sent-back.test.ts", "test/postgres/return-credit-discount.test.ts", "test/postgres/return-credit-rest.test.ts", "test/postgres/return-credit-slips.test.ts", "test/postgres/return-credit.test.ts", "test/postgres/supplier-credit-numbers.test.ts", "test/postgres/three-in-one-distribution.test.ts", "test/postgres/time-billing.test.ts", "test/unit/line-account.test.ts"], "symbols": [{"path": "packages/canonical-model/src/line-account.ts", "name": "lineAccounts"}, {"path": "packages/canonical-model/src/line-account.ts", "name": "accountsToOrder"}, {"path": "packages/postgres-provider/src/line-account-read.ts", "name": "readLineAccounts"}]}
```
