# QUANTITY-1 — One account of a line: asked, booked, taken, put back, billed, credited, still to take, bill and order

Status: IN PROGRESS (round 2 code pushed; the last lane gates are running)
CI tier: pending full
Branch `packet/QUANTITY-1` from `packet/RETURN-CREDIT-1` 10ebcf0f2, `packet/BATCH-261` merged up to 98a3b7ed4 (all five pieces). Critical by subject (money). It READS: no migration, reader, grant, permission, change kind, AI exception or dependency.

## Start
- **Exists:** Take's rule (`lineStockPosition`), the claims of bills and credits in the database (0262), one rule for credits without a quantity (`loweredCredits`), one for what is still to order (`stillToOrder`). **Missing:** one place that puts them together; the order's page added up bills by itself.
- **Slice:** the account (`line-account.ts`, pure), the read that fills it (`line-account-read.ts`), a comparison with today's figures, and one reader switched: the order's page, which now also says what is **still to bill by button**. `readLineAccounts` and `readAccountStock` have no caller but tests yet: they wait for the switch of the press.
- **Pairs with this cause** (`block-pairs.ts`, `quantity`): rule+count, booking+count, stock+price, count+raise, count+price, count+time, due+stock, due+count. **None changes its answer:** each needs a connection that reads the account. FACTS-1 can take "quantity open" from it.

## Claims
1. Each figure has one meaning, a unit and a source. What is not known says why (not shown, billed whole, another unit) and is never 0.
2. out = billed − credited − over-billed + kept + to bill, over 3,000 generated histories. "To bill" is counted slip by slip: 7 billed with 2 back and 3 more out is 3 to bill and 2 to credit, not 1.
3. A credit without a quantity is money and settles no goods.
4. The page's figures equal a plain model that knows no code (this is the proof; against the account it now proves only the wiring, because the page reads it), at 83 states of generated histories, 16 of the turns two steps at once. What the billing button drafts anew is what was "to bill".
5. The credit button proposes exactly what the account calls over-billed (3,000 histories; 20,000 once by hand). "Ordered for this record" gives the same need, holds and still to order at every step of `part-for-record-pages`. The three-in-one order page agrees at four moments.
6. Who may not read bills sees neither bill column.
7. Every way the page names, followed to its end, bills exactly what is out of the item before, never more: 4,000 generated pages (draft, void, credit, credit voided first), and by hand figures on PostgreSQL.

## Reviews
- **Round 1 (383ae7ace), closed:** the advice about credits is kept apart for the bills of the item now and of the item before; billed whole is "not known", never 0; a line in another unit than its goods shows words and no figure.
- **Round 2 (266bead20), B2, money, closed:** "After a press or a void, bill what is still out by hand" stood also where only a CREDIT NOTE was to be voided: 50.00 for 25.00 of goods. Now it is said for a draft the press empties, and for an issued bill only where the note offers to void that bill, by its number ("If you void INV-1 itself, bill the 5 of it still out by hand"). Beside a credit as the way out nothing is said of it. Its two tests were red with the old words.

## Findings
1. **The page was wrong, and is switched.** 7 pumps are out and billed 35.00; the line is then changed to name a filter. The page said "7 EA billed, but only 0 still out, because goods came back; an issued one must be voided". Nothing came back, and the bill is right. Now those 7 stand apart. When they do come back the page still says so.
2. **Two units.** 6 EA are taken, then the line is changed to 10 BOX. "Still to bill" is switched: words, no figure. "Still owed", Take's rule and "ordered for" still say 4, where the account says "not known"; Take refuses such a line already. That switch needs words in those forms.

## Not switched, and why
- `line-stock-owed.ts`: it asks Take's rule already, and runs as the module role, which may not read movements. In finding 2 a switch would change the stored "not sent again": stopped, as the brief says.
- `docgen-invoiced-guard.ts`: it answers yes or no and holds no quantity.
- `received-quantity-projection.ts`: the built-in orders (not in this slice), and an independent check on purpose.
- `progress-remaining.ts`: it only calls the database's count of matched lines. The account does not read that source yet.
- `ordered-for-facts.ts`: no arithmetic of its own; only finding 2 would differ. So `accountsToOrder` has no caller but the comparison.
- The billing press: left out, as the last step of its own review.

## Decisions
- After CN-1 is voided the note offers to void INV-1 itself, so it names INV-1 and the 5 to bill by hand: the ruling's "only where the note offers to void the BILL" decides, not "no by hand at all".
- "By hand" counts all goods of the item before on that bill or draft, because a void or a press takes all of them off.
- The read is a fixed number of set reads, not one statement: the module role may not call the core's readers, the login may not read module tables, and no grant was added.
- It takes no lock: callers that write hold the record's lock.
- The column "Billed by button" keeps its figure (credits are off it). The new one is "Still to bill **by button**", because a bill typed by hand names no line. That gap of BILL-TAKEN-1 stays open: **a typed line can still bill the same goods again.** So the brief's "never more, through Bill lines, a typed line and a supplied line together" holds for the buttons only.
- The warning about typed bills before a press now appears when something is to bill, not when out is above billed.
- RETURN-CREDIT-1's numbers are the ones the notes give: 0262, readers 181 to 183.
- `bill-taken-credits-walk` runs its walk from a helper now, unchanged, so that both tests use one.

## Not in this slice
A stored table of quantities; the built-in orders; "bill it one way" becoming "never more than taken"; the counted (matched) quantity as a source; converting units.

## Follow-ups (from round 2, older than this packet)
- The press (`docgen-bill.ts`, `editedLines`) takes the claim of an item before off the new item: "3 EA of 10 EA is still to bill" where 10 are; and it names goods of the item before by the new item. Words only; for the packet that switches the press.
- An item not kept in stock has `toTake` 0, and a line without a quantity `asked` 0, as if known: before FACTS-1 reads them. A line changed to an item not kept in stock has no row in the page's table, so bills of the item before are told only by the press. Never compared on PostgreSQL: "not sent again" and fractions.
- The other-unit note still says "are not billed" after a person billed them by hand; the button's warning about typed bills is the only guard there.

## For the join
Batch 263 joins it with BATCH-262, which is not merged here: only shared lists conflict (`ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`). Shard 286 is taken there: pack again. STEPS-1 conflicts in `line-stock-hold.ts` and `block-pairs.ts`; BLOCK-GAPS.md with several of 262.

## Controls (`test/evidence/QUANTITY-1.expected-red.json`), red runs of round 2 still running
`quantity-kept-not-billed-again`, `quantity-money-settles-no-goods`, `quantity-hidden-is-not-zero`, `quantity-whole-is-no-number`, `quantity-units-never-mixed`, `quantity-item-before-apart`, `quantity-out-by-movements`, `quantity-before-item-back-told`, `quantity-credits-by-item`, `quantity-whole-hides-money`, `quantity-other-unit-no-figure`, and of round 2 `quantity-by-hand-only-off-its-bill`.

## Gates
Round 2: still running on the final code; the counts follow in the last commit.
- **Round 1's lane, on 266bead20** (batch 261 at 115c8607c joined; 1995b52a8 adds only one assertion's words and a declared kill; **before** round 2's code, so no proof of it): build, typecheck, eslint, `regen-shared --check`, shard check clean. PostgreSQL 35 files, 203 tests, 0 failed: every `return-credit*`, `bill-taken*`, `taken-*` and `line-account*` file, `line-stock`, `-hold`, `-part-return`, `put-back-owed`, `-part`, `-numbered`, `-upgrade` and the page's others; `line-stock` was once killed for lack of memory and is green on its rerun (14). `owner-clicks-distribution`, one of them, ran alone: green, 630 s. Not run: `put-back-rollback*`, `line-stock-offer`, `line-stock-hold-window`. Unit: the 37 files that name these modules, 697 passed. Architecture: 5 files, 67 of 68; the red one needs a real Docker.
- Round 1's controls: all 11 of this packet red and restored; `quantity-units-never-mixed` had not declared a second test it stops, and does now. Older ones on the code moved here, 6 of 6: `taken-page-says-overbilled`, `taken-typed-bill-before-confirm`, `taken-typed-amount-needs-lines`, `taken-amount-credit-settled-first`, `taken-credited-still-out`, `owed-hidden-not-zero`.

## Test it yourself
1. `node --import tsx --test test/unit/line-account.test.ts` (seconds), then with the sandbox PostgreSQL `test/postgres/line-account-cases.test.ts` (one minute) and `line-account.test.ts` (two).
2. `test/postgres/line-account-advice.test.ts` (two minutes) follows each way the page names.
3. By hand: an order of 10 at 5.00 with "Bill what was taken". Take 7: the page says 7 still to bill by button. Press the button: 7 billed, 0 to bill. Take 3: 3 to bill.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "QUANTITY-1", "base": "a8a5228a1f79ae913f46baac1fe50a471050347f", "head": "7a2f37f14f051e6a7ad682e11e0da5ef894f591c", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/line-position.ts", "docs/design-notes/BLOCK-GAPS.md", "docs/execution/packets/QUANTITY-1.md", "package.json", "packages/canonical-model/src/line-account.ts", "packages/canonical-model/src/line-stock.ts", "packages/postgres-provider/src/line-account-read.ts", "packages/postgres-provider/src/line-stock-hold.ts", "packages/postgres-provider/src/line-stock-position-read.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/QUANTITY-1.expected-red.json", "test/helpers/line-account-beside.ts", "test/helpers/owner-clicks-distribution.ts", "test/helpers/reachability-producers.ts", "test/helpers/taken-billing-world.ts", "test/helpers/taken-credit-walk.ts", "test/postgres/bill-taken-credits-walk.test.ts", "test/postgres/bill-taken.test.ts", "test/postgres/due-again-joins.test.ts", "test/postgres/due-again.test.ts", "test/postgres/line-account-cases.test.ts", "test/postgres/line-account.test.ts", "test/postgres/merge-running-time.test.ts", "test/postgres/owner-clicks-carriage.test.ts", "test/postgres/owner-clicks-distribution.test.ts", "test/postgres/part-for-record-pages.test.ts", "test/postgres/part-for-record-sent-back.test.ts", "test/postgres/return-credit-discount.test.ts", "test/postgres/return-credit-rest.test.ts", "test/postgres/return-credit-slips.test.ts", "test/postgres/return-credit.test.ts", "test/postgres/supplier-credit-numbers.test.ts", "test/postgres/three-in-one-distribution.test.ts", "test/postgres/time-billing.test.ts", "test/unit/line-account.test.ts"], "symbols": [{"path": "packages/canonical-model/src/line-account.ts", "name": "lineAccounts"}, {"path": "packages/canonical-model/src/line-account.ts", "name": "accountsToOrder"}, {"path": "packages/postgres-provider/src/line-account-read.ts", "name": "readLineAccounts"}]}
```
