Verdict: ACCEPT
1f70cd21c34eea4f2e47f158ece96733bc18649e

Read: the difference from c865fb1efd in 0413 whole, the match buttons, the review of a month, the refusal words, the tests and controls of this packet, and the join with BANK-LINES-1 at 7319b5eefe (its own lines left out). Not read: the schema snapshot. Git only; nothing was run, so "green" and "red" below are what the texts say. No musts.

## My three musts
1. **A matched line can no longer be replaced or withdrawn: cured.** `bank_lines_plan` counts a line with a live match as held, and stands in 0413 as 0412 has it at 7319b5eefe, with that change alone (compared line by line). So such a line is `bound` when a file changes it, and never asked for as missing. The table refuses as well (`bank_lines_matched_stay`), whatever the way. The test has the changed file, the file without the line, the direct update, and that the line may change again once the match is undone. Control: `match-keeps-its-line`.
2. **An undone step between own companies: cured.** `intercompany.reversal` is in `bank_undone_pairs`, in the guard and in its trigger, by `intercompany_reversed_entry` of 0212. Tested in both companies. A test lists the reasons an entry is written for; see the first should.
3. **An ordinary month end: cured, in the better way.** An entry dated after the month that a line of the month tells is out with the opposite sign. My example is the test: April closes with -100.00 out, May with nothing left. The person reads "on this statement already, booked after it ends". It is not offered as a candidate again. It also holds when only part of the entry was told, and when its day is two months later. Control: `match-later-entry-is-out`.

## The place joined by hand
**`bank_apply_discard` is right.** `again jsonb`, the SELECT with `bank_counted_since` before the lines are let go, and `bringInAgain` in the event and in the answer are all there. The order is kept: undo the matches, let the lines go, withdraw. Compared with 0412, only the part about matches differs. The other four functions that 0413 writes again from 0412 lose nothing either.

## The shoulds of the first read
All in: a role that books no difference is told before the yes; an amount the currency cannot have allows nothing and does not stop the form; the journal is read once a press, behind the same locks; two sentences after a finished month; `typed` tells what is left; two lines of one match go in one press. The owner's list has the three tables and the sentence on what can no longer be undone from its own page.

## Shoulds, no new round
1. **The test of reasons does not see a new family.** `entry-take-back-reasons.test.ts` looks only for names that begin with `bank`, `credit`, `fixedAsset`, `intercompany`, `openItem`, `postingRule`, `recognition`, `settlement` or `stock`. CURRENCY-1 already writes `currency.exchangeVoid`, and the test would stay green. Cure: at least add `currency`; better, take every name beside `reasonCode` and leave out the refusals (`ledger.`).

## What CURRENCY-1 must watch
1. **Differences in another currency:** `bank_match_make` writes `bank.difference`, which `currency_may_enter` (its 0408) does not let in, and `bank_match_undo` has to name its entry (`currency_takes_back`) so that the same home cents go back. `bank_apply_deposit_void` is written whole in its 0408 and in 0413: take 0413's text and add `currency_takes_back`, or one of the two is lost without a conflict.
2. **Changed money taken back:** `currency.exchangeVoid` has to go into `bank_undone_pairs`, into `bank_receipt_void_guard` and into its trigger. Without that both halves stay open on the two bank accounts, and somebody can match the entry in the moment it is taken back; the test does not tell (should 1).

## At the join
- Whoever changes `bank_lines_plan`, `bank_line_bound`, `bank_apply_discard`, `bank_source_lines` or `bank_source_not_matched` in 0412 changes it in 0413 too. The record says so for the first.
- The number 293 is taken by CLOSE-LIST-1 too; one must move.
- `CLASSIFIED` is 2698: 2695 of both, and the three new controls. Right.
