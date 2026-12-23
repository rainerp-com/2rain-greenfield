# BATCH-256 — four finished pieces joined onto batch 255

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51229724316
Branch `packet/BATCH-256` from `origin/packet/BATCH-255`, merged up to `1a9a3ae04`. Integrator lane: no new feature. Critical: migrations 0240 (what a role opens), 0241 (credits of an invoice), 0242 (stock a booking holds). Nobody is given a permission, role or grant; the owner may tick one new box on a role. Stops: none.

## Merges, each its own commit
1. SHARED-NAMES-1 `9dcd3c311`. 2. COST-MANY-1 `db9ef6dcc`. 3. CREDIT-PART-1 `6e8c72aab`. 4. BOOKED-STOCK-1 `075a15b5a`. The orchestrator closed the list there.

## Numbers
- **Migrations.** SHARED-NAMES-1 0240 (its 0231 and 0232 are 0235 and 0236, same bytes, dropped), CREDIT-PART-1 0241, BOOKED-STOCK-1 0242. Every number is used once.
- **Bodies compared with the last live one; only the packets' own lines differ.** 0240: `staff_role_catalog` (0192), `staff_role_holder_losses` (0207), `staff_review_refusal` (0223), `staff_release_terms` (0235). 0242: `stock_movement_complete` (0224), `platform.booking_availability` (0091). 0241 renames and wraps `open_item_post_facts` and `open_item_post_plan` (0198). **A later migration must wrap those two, never replace them.** `db/schema.snapshot.json` regenerated on 242 migrations.
- **Readers, each used once.** SHARED_NAMES_OPERATION_READER 151, CREDIT_LINES_OPERATION_READER 152. The other two pieces have none.
- **Shards.** 243 owner-clicks-shared-names; 244 shared-names, -owner-built, -role; 245 cost-many, -left-out; 246 cost-many-fleet, three-in-one-profit; 247 three-in-one-profit-rental; 248 credit-invoice-after, -lines, -typed; 249 held-money-one-step, -refused; 250 booked-stock, billing-exchange; 251 booked-stock-orders (add nothing to it). The longest shard of all is estimated at 946 s.

## Binding notes, answered
- **SHARED-NAMES-1.** Beside the box: "Record types you built stay hidden, unless this role may read them." (test); the sentences that name such types keep their words. `learn-tour` counted again: 31 plain submit buttons.
- **COST-MANY-1.** (1) Labour cost is worked out beside the books and never posted to a job, so both places say that the COST of recorded time is left out and that invoiced time is in (unit tests, the clicked job of 165.00 with 120.00 of time, two controls). (2) `composed.set` is kept, over CREDIT-PART-1's `composeSteps`. (3), (4) Regenerated; shards moved. (5) `three-in-one-profit-rental` took 297 s, so its configuration leaves out billed time and credit notes, which it never presses: 262 s with two journeys beside it. (6) "or to a line of one" is said, with a test.
- **CREDIT-PART-1.** The review's catch gives the credit's own refusal first, then the choice of a cash account. `straightToBank` and `credited` are two arguments; `matchesLinkedDocument` rebuilds both and both rebuild tests are green. A typed credit dated before the invoice is named while some of it is left to use (test, control); an older one with nothing left is not. The clicked line credit moved to `three-in-one-goods-back`, where the return is; `-rental` uses its deposit in one press; `-together` keeps the older separate presses.
- **BOOKED-STOCK-1.** Its new part 2 of `three-in-one-one-unit` won, on shard 235; row N9 of THREE-IN-ONE-1 is closed. The production build was run.

## Found at the join
- **"Bill lines" names neither the invoice nor its lines** unless the design copies a text, and the pickers of a credit show only names, so such an invoice reads "—" there and cannot be told from another. A name can be typed on the draft; a line's text cannot: after that Issue answers only "Save unavailable. The semantic operation could not be completed safely." The same clicks give the same answer on batch 255 alone, so it is older than this batch (by reading, the rule that a drafted line may not change, without its words). The goods-back journey therefore types its invoice. Needed: the order line's words on the drafted line, and a plain sentence.
- The time billing tests dated documents by the UTC day and were red between midnight UTC and midnight in Edmonton; batch 255 cured them (`1a9a3ae04`). The tests of the four pieces were searched: every document they date takes the company's day.

## Left
- HOLD-RELEASE-LOCK-1 (BOOKED-STOCK-1's review, G1): a hold somebody else releases in the same moment can be taken for one's own, so an order could reserve a booked unit. No stock moves and the unit cannot ship.
- CREDIT-USED-ELSEWHERE-1: a typed credit used on another invoice is not named. RETURN-PART-2, SUPPLIER-CREDIT-1, LOT-SERIAL-2 and MERGE-RECORDS-1: see the notes on `claude/lane-briefs`.

## Gates (sandbox PostgreSQL 16, Node 22.22.2, the machine's Chromium)
- **PostgreSQL, 96 files, 528 of 531 tests passed, 0 failed, 3 skipped** (`booking-serving`: they need older runtimes), three files at a time. Every PostgreSQL file of the four pieces, all three-in-one journeys, and the suites of stock, bookings, open items, held money, billed time and staff review. The fourteen staff review and role files ran on piece 1's tree and again, green, on the final one.
- Reds on the way, all in tests and all green since: the goods-back journey (three times, mine: see Found) and the two time billing files (the UTC day).
- **Unit, all files: 3,872 of 3,872**, and `compile-perf-combined` 5 of 5 alone. Integration 475 of 477, 2 skipped. Agent 109 of 109. Contract 92 of 92. Compiler 241 of 244, 1 skipped: two compile budgets could not be measured on a busy machine; that file alone, 7 of 7.
- **Architecture 403 of 409.** The six reds need a real docker or a non-root user, as in every lane: three container guards, one lock deadline, two leases.
- Typecheck and the production build (`tsconfig.build.json`) 0 errors; eslint and prettier clean on every file changed since batch 255; `regen-shared --check` current; expected-red `validate` OK (5,381 entries); boundaries, app release and release lineage OK; both schema snapshots generated again on 242 migrations (the first full run was red on the ORDER of two functions of one name: the sandbox sorts by another locale than the test image; written again with that image, same content); `git diff --check origin/main...HEAD` prints nothing.
- Close to 300 s with others beside them: `three-in-one-together` 339, `-goods-back` 328, `-distribution` 320, `-rental` 293 (about 145 s of each is compile and install).

## Controls: 79 for GitHub, 3 run here
- **Run here, red and restored:** `batch-256-billed-time-said-left-out`, `batch-256-unit-billed-time-said-left-out`, `batch-256-older-live-credit-not-named`.
- **SHARED-NAMES-1, 17:** every entry of its file. **Re-pointed to 0240 or new text, 18:** admit-off-needs-owner, admit-approver-needs-owner, builder-pending-competing, builder-review-direct-alias, builder-review-upgrade, lcr3-unmark-terms-author-holds, second-approver-replayed-patch-authored, role-usable-in-another-company, staff-review-without-storage-any-kind, role-submitted-after-author-lost-permission, role-draft-delegation-check-removed, role-reviewable-after-author-lost-permission, role-without-storage-not-reviewable, inserter-checks-author, lapsed-review-leaves-decisions, review-request-grant-lost, review-request-session-revoked, withdrawn-review-offered.
- **COST-MANY-1, 14:** every entry of its file; also `tio-rental-billed-agreed-time` and `tio-return-wrong-cost` (THREE-IN-ONE-1), whose journeys changed.
- **CREDIT-PART-1, 11:** every entry of its file, seven of them now on 0241.
- **CREDIT-PART-1's re-pointed older controls:** green at its own tip (run 51186704021); their files changed at the join, so the orchestrator runs them again on this tree. `cost-many-rule-not-said` also stops this batch's own words test and now declares it.
- **BOOKED-STOCK-1, 13:** every entry of its file, ten of them now on 0242. **Re-pointed to 0242, 4:** x22-movement-anchor, x22-movement-outcome, x22-transfer-fact-values, booking-eligibility-owner.

## Not verified
Full CI and hosted times. `check:language-coverage` (it needs a complete reachability run; batch 255 alone answers the same here). The browser spec suites (`apps/web/test/browser`): no piece changes one. The controls above that are not marked as run here. A drafter run with a real model. Phone width of the new tables.

## For the owner, two sentences each
- **Names for one-company roles.** You can let a role see the names of items, customers and places that all your companies share. Costs, credit limits, addresses and the like stay hidden, except on two item lists the role could already open; the form names them.
- **Costs of rentals and units.** Rentals, units and any other record type can collect their own cost, not only jobs. A unit's page adds its repairs and rentals together and says what it leaves out.
- **Credit part of an invoice.** Choose the invoice line and the amount, never more than was billed, and pay it back or use it. A held deposit is released and used on an invoice in one press.
- **Booked units are not free stock.** A unit that is booked or out cannot be sold, moved or promised to somebody else. The stock pages show how many are booked and how many are free to take.

## Test it yourself
1. Book a unit, then try to ship it on a sales order: the page refuses and says it is booked.
2. Issue an invoice of 100, then a credit note for 40 of one line: the invoice owes 60, and a second credit above 60 is refused.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/booked-stock.test.ts` (3 minutes).
