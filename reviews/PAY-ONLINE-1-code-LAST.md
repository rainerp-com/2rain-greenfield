Verdict: ACCEPT
6f311941608d2213a26b6731eb64ee93f1ba726f

Last read before the join, of the difference `a24676ef2e..6f31194160`, by reading only (git; nothing was run).

## Musts
None.

## Is each point of the last order done?
**1. The must: done.** `pay_source_payouts` says `to_book` (a part not booked or not taken back) and `to_hear` (a part not confirmed), each over all lines and not by the first reason; while either is so `stuck` and `apart` are empty and the row says "First book the payments in it, and take back what went back ...". By hand: 500.00 + 200.00 + 800.00, fees 44.10, 50.00 held back, 1,405.90 arrives. Only 500.00 booked: no figure. 200.00 booked too: no figure. All booked: 1,405.90 to the bank account, 1,500.00 off the money that waits, 94.10 between them (44.10 + 50.00), 0.00 left. With 200.00 of 500.00 given back and 50.00 held: none until it is taken back; then 300.00 off, 250.00 to the bank, 50.00 between. A part from before has a reason of its own (`before`), so it is not waited for, and the company's own payments beside it are: 270.00 arrives, 70.00 its own.
**2. The money shoulds 1 to 6: done.** "If that was not done already" stands in each sentence. A payment this company confirmed is never "from before". Asking for payouts goes back to this company's first connection of the account. A draft goes by both ways and stops no page. `pay_payout_stand` asks for any part not confirmed. Another currency is named in its own (485.20 USD and 500.00 CAD). The half of should 2 that was left is said under Limits, truly.
**3. The door's shoulds that touch money, and the ruling on 4: done.** "Since" is the later of the first connection's day and the last asking less a week; where another company of the installation had the account, the day of this connection. A payout sent before a first connection is not heard; the same company again hears what went out in between.

## Did a cure bring a new fault?
- **The list that asks once:** every part of it (`conns`, `old`, `lines`, `stand`) holds tenant, environment and company, and `old` joins by the account too. It says the same as `pay_payout_before` does for one. It no longer asks first whether the account stood elsewhere; that only adds the right case (heard here, gone to another company, come back), since nothing else is ever marked `before`.
- **Money twice or left out, a wrong sum:** none found. `pay_payout_lines` has one new reason and no other amount; bringing, the match and its limit are untouched. Sums are by currency, each with its own places.
- **From before the start day:** no payout is. A payment from before inside a payout sent after a *first* connection is listed and waits for a person, as was ruled (should 1).
- **Rights:** no grant, login, function or table was added or widened. The new columns go only to the login that reads lists and become that one sentence.
- **Draft:** the check that account and currencies stand comes before the new line that lets a draft go; activation goes as before; a draft never had a page or a payment.

**Controls:** 28 of this packet and 21 of others point here; each text stands exactly once in its file. The new one makes the row say "500.00 CAD off the money" with two payments unbooked, which is its claim. `pay-known-by-the-account` now fails with 'closing' instead of 'ended', for its own reason: the old payment, told again, is counted as new money still to come. **The record is true** where I could hold it against the code: 28 and 49 controls, seven tables, three kinds of triggers, 13 and 9 cases, the limits, the owner's list. The runs are the builder's word.

## Shoulds (none holds the join)
1. The first payouts after a first connection hold money that was paid before it, which the company may have booked by hand already. The form of such a payment (paid before the first connection, on no page of ours) should say: "Paid before this account was connected here. Look first whether it is in your books already." If it is, it must not be booked again; the payout then waits and goes by a journal entry, which no sentence says today.
2. "Wait for that" can be said for good: a payment in a sent payout that the service calls failed (`none`), or a return whose amount is not the one in the payout. Say after some days "Ask the service", or treat these as reasons of their own.
3. A sum below zero in another currency reads "-500.00 USD off the money that waits". Say "back to".
4. `to_hear` has a test and no control. Leave it so; the test names its sentence.

## For the joiner
**Order and numbers**
- 0416 is taken. Main has 0416 to 0419, batches 292 to 295 go to 0425; BANK-MATCH-1's four files stand here as 0412 to 0415 and have to be numbered anew before this one. This branch also carries older copies of what main now has under other numbers: 0408 to 0411 here (runs, limits, bulk jobs, file jobs) are 0421, 0422, 0424 and 0425 in batch 295. Take the numbers and texts of main; bring over only BANK-MATCH-1's files and this one.
- With the number change: the path in `write-fence-placement.test.ts`, the 28 controls here, the 21 in ACCOUNTING-WIRING-2 (4), BANK-MATCH-1 (2), BANK-RECONCILIATION-1 (3), BATCH-271, BOOKS-MONTH-1, INT-1a, LEDGER-ENTRIES-1 (5), MONEY-TO-BANK-1 (3) and POSTING-RULES-2; then the snapshot, made new and not merged.
- `CLASSIFIED` is 2699 here and 2843 in batch 295: count anew. The test shards postgres-864 to 879 are taken there; `online-account-again` (868), `online-payout-odd` (869) and the others of this packet need free ones, and their estimates raised by what was added. `payment-service.test.ts` and `bank-matched-customize.test.ts` go into the unit list of `package.json` and `reachability-producers.ts` in the same order.

**Functions that stand whole in 0416** (nine). In batches 289 to 295 nobody changed one of them after 0407, so they join there as they are. Two waiting packets do:
- **CURRENCY-1** (its 0417) has `ledger_entry_planned` and `bank_receipt_void_guard` whole, without this packet's lines. Whoever joins second carries both: `OR north_star_internal.pay_rest_planned(s, kind, lines, provenance, original)` in the first; the exception for a confirmed return (`y.returned > y.gone`) in the second, beside its line for `currency.exchangeVoid`. Without the first a part given back cannot be booked; without the second nothing brought can be taken back.
- **CURRENCY-1** (its 0420) puts a trigger `card_home_money` on `card_collections`. If this packet is there first that table is gone and its migration stops: take trigger and function out. If this one comes second it removes them itself. What that trigger kept out (money in another currency than the company's) then needs a look for `pay_links`: in the same join test a paper in another currency asked, booked, brought.
- **BANK-LINK-1** (its 0414) renames `connection_staff_terms` to `connection_staff_terms_general` and puts a function of the old name around it. If this packet comes second, its text must replace `..._general`; under the old name it would wipe out the other's signed words. If this one comes first the rename carries it along.
- **BANK-LINK-1** has `connection_secret_read` whole too. Both conditions have to stand: its `connection_key_login(...) = session_user`, and `NOT (oc.takes_payments_in IS NOT NULL AND o.slot = 'signing')`. Without ours the worker reads the signing keys again. Control `pay-signing-key-apart` tells.
- Both put a trigger on `connections`; they do not touch each other.

**0117 goes.** Ten files are deleted here (`hosted-card*`, `fake-hosted-*`, its tests and its controls). Main still names them in `pilot-composition-root.ts`, `surface-runtime.ts`, `message-catalog.spec.ts`, `block-pairs.ts`, the architecture tests and two of their lists (`frozen-design-users.json`, `general-blocks.baseline.json`): take this side, then search for `hosted-card`, `card_collect` and `card_merchant` once more. Anything new whose function name in the database begins with `card_` would be dropped by this migration, with what hangs on it.
**Text conflicts to expect with batch 295:** `ci.yml`, `package.json`, `composition-root.ts`, `staff-identity.ts`, `refusal-words.ts`, `step-button.ts`, `surface-runtime.ts`, `step-catalog.ts`, `workflow-trigger-events.ts`, `serving-gateways.ts`, `run-matrix.sh`, the customization lists. In `match-steps.ts` and `match-papers.ts` keep both the own-money match of BANK-MATCH-1 and the payout and `cameOnline` lines.
**Known red from elsewhere:** the control `happened-older-runtime-refuses` has a text BANK-MATCH-1 changed; cure it before a full run of controls. `role-shared-tables`, `staff-review-kinds` and `unit-parts` were not run again in this round.
**Run after the join:** the seven `online-*` files, every `bank-*` file, `money-to-bank`, `ledger-entry-plans`, `connection-core`, `staff-decision-registry`, `migrations`, the 49 controls, and the one full run that money asks for.
**For the owner:** everything stays closed; the thirteen points of the record's list are to be put to him as they stand.
