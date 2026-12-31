Verdict: ACCEPT
8b599ef55b703461c714b4f62e6d9d304e071933

Last read: only f8d94a7a68..8b599ef55b. By git only. **Nothing was run by this reader**; that a test or control is green or red is the record's word, and what is said of them here is what their text does.

## Musts
None.

## The points of the last round
| Point | Cured in code | Test | Control, and its own reason |
|---|---|---|---|
| **People must 1.** Who holds the bank's right but may post no journal could book no fee, deposit or small difference, in any currency | yes. `currency_worth_read` asks the pair of `capability_engine_grants` for a line, a deposit and a match, the same that `bank_apply_head` asks; for a match also the tick; for an old bill the right on its type. Right first, home money second, cents last | `currency-said`: a role with that one right, through the page, a fee and a deposit, in a company of one currency and in USD; without the right and with it in the other company only: refused. `bank-match-papers`: a difference of 1.50 in CAD and in USD | `currency-worth-asks-what-the-act-asks` puts the old pair back: "who may do this cannot". `currency-worth-asks-the-operation`: "opens the figure of another" |
| People 1. What a workflow proposes on a USD record never got its yes | yes, shown and bound; read again in the transaction that books, and once more by the writer | `currency-said`; only the stored proposal is made up | `currency-proposal-binds-its-worth`: "booked at a rate nobody read" |
| People 2. A fee whose line could not be read was offered without a rate | yes | `currency-said` | `currency-unread-line-has-no-yes` |
| People 3. Amounts without their currency on the page of a match | yes, only where the line is not home money | `bank-match-papers` | none; none needed |
| Books S1. A job over records in home money left them out | yes: a posting step is no warning any more, only its rate is asked | 200 in CAD go through a limit that is not reached, the one in USD stays | `currency-job-at-home-goes-on`: "a job in home money stops" |
| Books S2. A step that asks for its day or amount could not be pressed in USD | yes, with the stored formulas that follow from the answer | the page: 40.00 at 1.4 = 56.00; ticked rows: five hours at 10.00 at 1.4 = 70.00 | `currency-answers-go-along`: "two rates are said" |
| Books S3. Home money first | yes, in both functions | `opening-bills`: 10.123 | none; none needed |

**Money.** Only two reading functions changed in the database; nothing that writes, rounds or takes back. By hand: 7.00 at 1.35 = 9.45; 80.00 at 1.35 = 108.00; 1.50 at 1.3 = 1.95: as the tests say. Taking back still turns the stored home amounts round.
**Two currencies in one bank.** A line takes the currency of its statement, a deposit that of its payments; payments in two currencies are still refused as one deposit.
**Companies apart.** Every way into the figure asks the right in the company that is named. The tick opens a match and neither a line nor a deposit (tested).
**New by the cure:** no function, login, right, table or grant. Two functions a login may call changed, and the record tells both truly, also that what the owner was told before was wrong. What a step fills in is given by the page, so somebody may read what another day or amount would come to; only who may take that very step, and who may not see the amount still reads the rate alone. Nothing in it knows a page, a bank, a type or one currency.
**Tests:** none was made weaker. That the tick alone books no difference is as it was decided for the bank; I had it wrong in my last read.

## Shoulds (before it is opened; none books anything wrong)
1. **A Task over ticked rows whose step takes its day or amount from the row itself** reads it from the page, not from that row (`surface-composition.ts`: the review uses `current.data`, the press uses `withRow`). In USD the sentence is missing or of another day, and the press is refused each time. *Cure:* the same `withRow` in the review. *Test:* two rows with different days.
2. **The card of an approval** for a step that asks for its day still says the rate of the stored day: `approval-card.ts` gives no answers along. Who presses afterwards reads the right one.
3. **Told by the record and still open:** a step whose answer changes a value of its lines; the gain or loss of a single use if somebody pays a part in between; a posting step taken from inside another act (it is refused); several USD papers on one line and a supplier's USD bill from a line, not walked; the browser by hand.

## For the joiner of BATCH-299 (state 53d3851dea, which holds f8d94a7a68)
Merge 8b599ef55b on top. Tried with `git merge-tree`: three files conflict, the rest goes in by itself, also into 0438 and 0442.
1. **`session.ts`, three places.** *(a)* `#moveWarnings`: `given` and `answers` are the same thing, what the plan fills in. Keep one, and give it both to `readyBefore.standing` and to `previewMoveWarnings`. *(b)* At the plan and *(c)* at the run, take the new text and keep what a press waits for: `warnsBeforeMove(catalog.operations, step.operation) || readyBeforePress(view, step.operation.operationId)` (at the run `now.operations`). Take the old side and the assistant asks a person for every posting step in home money again; take the new side as it stands and it no longer says what a press waits for.
2. **`CURRENCY-1.expected-red.json`, one conflict and one trap without a conflict.** `currency-worth-asks-the-operation`: the new text, on `0438_home_currency.sql`. **`currency-worth-asks-what-the-act-asks` comes in without a conflict and names `0416_home_currency.sql`, which is not there: make it 0438 too.**
3. **`expected-red-live-target.test.ts`:** `CLASSIFIED` is 2977, one more than the 2976 there.
4. **Keep from 299:** in `company-act-step.ts` the review of the line, of the deposit and of giving up a statement together, and what a close waits for with the comparison of the rate in one press; in `match-steps.ts` `tickedIn` and `ProofOfMatch`; in `bulk-jobs.ts` `steps`, `stepTypes`, `withoutCode` and the later day; `ledger_source_lines` with `marks` and the home columns; the numbers 0438 to 0442. This merge touches none of them, so look only that they still stand.
5. **`posting_rule_worth_read` has four arguments now, `warnsBeforeMove` takes the operations and not the whole catalogue.** 299 holds no other caller of either; a lane that comes after it might.
6. **Make anew, though git joins it:** the picture of the database. 0443 to 0445 write neither of the two changed functions.
7. **Run:** `currency-said`, `bank-match-papers`, `opening-bills`, `bulk-jobs`, `bank-match-pages`, the assistant with a press that waits for a list, `workflow-proposals`; the ten controls the record names. `currency-said` now makes 200 customers and 200 records in one file: look at its time before the queue.
