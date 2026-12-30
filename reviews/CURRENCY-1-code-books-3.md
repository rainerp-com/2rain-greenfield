Verdict: ACCEPT
f8d94a7a68101fa23848188918173cb03ebe3c61

Third read, the books only: the difference from 00b762e792. Read with git; no test was run by this reader. What is said of a test or a control below is what its text does, not a run.

## Musts

None.

One should (S1) goes live for every company with the merge, also one with a single currency. It books nothing wrong, so it is not a must, but it should be taken in at the join and not left for later.

## The must of the second read: a rate typed during the press was booked unread

Cured at its cause. Every way in now compares what the person read with what was booked, inside the transaction that books and after the entry is written. By then the company's row is held: whoever writes an entry shares it, whoever types a rate needs it alone. So no rate can come between the comparison and the end. A difference takes the whole press back.

| Way in | Where it compares |
|---|---|
| Bank line with papers, with a fee; difference beside an entry alone | `match-steps.ts` `book`, `requireWorthRead` |
| Own money from a bank line, and moved with a button | `own-money-journal.ts` `write`, against `ledger_manual_review` |
| Fee, interest, deposit | `company-act-step.ts`, `pressAtWorth` |
| Old bill, by hand and from a file | the row's `agreed` holds the worth, then `pressAtWorth` |
| Posting rule: page, board, ticked rows, task, button | `moveEngine`, and `requireRuleWorthRead` in `record-move-after.ts` |
| The assistant | the same `requireRuleWorthRead`; the worth stands in the confirmed input, so the yes is bound to it |
| Many at once | a record whose worth has to be read is left out, with the words |
| Issued papers, ticked papers, journals | by their digest, as before |

Tests type the rate between the last look and the press, for each of these ways. Six new controls each take away the comparison they name: `currency-line-compares-behind-the-locks`, `currency-own-money-compares-behind-the-locks`, `currency-act-compares-behind-the-locks`, `currency-opening-bill-binds-its-rate`, `currency-rule-binds-its-worth`, `currency-worth-asks-the-operation`. By their text each reddens because an entry was booked, or a figure was told, that should not have been: their own reason.

Not compared, because nobody reads: a workflow, and a match the program makes by itself (closed). See "Before it opens".

## The shoulds of the second read

1. The difference says its rate and is bound: done.
2. Tests: USD payment with a fee and its undo, a difference alone, own money from a line: done. Several papers at once and a supplier's bill from a USD line: still not walked; the record says so.
3. `currencyNeedsReview` came up in home money: cured, with a test.
4. The extra look for lines in home money: cured, with a test.
5. A posting rule on the page of one record: bound.

## Rounding and the difference of exchange

This difference changes nothing in how an amount is rounded or booked. Worked by hand:
- USD 400.00 booked at 1.35 = 540.00. It comes at 1.28 = 512.00, of which a fee of 2.00 = 2.56. Bank 509.44 + fee 2.56 + loss 28.00 = 540.00. Sum nought.
- The same undone after the rate became 1.40: the stored home amounts are turned round, not worked out again; every account is at nought.
- 12.50 at 1.35 = 16.875, booked 16.88 on both sides. 1.50 at 1.20 = 1.80. 2,500.00 at 1.31 = 3,275.00.

## A company with one currency

The ledger lets through and refuses the same postings as before. The input, its digest, the yes and the rights asked are the same; no `ruleWorthSeen` is sent. One thing does change, outside the ledger: S1.

## Shoulds

**S1. A job over many records leaves out records in home money that went before. Take in at the join.**
Place: `packages/operations-agent/src/catalog.ts` `warnsBeforeMove`, whose first line is now `postsByRule(operation) ||`; used by `bulk-jobs.ts` and twice in `session.ts`.
What happens: every step with a posting rule now counts as one that warns, also in home money. The job then asks `previewMoveWarnings` and leaves out each record for which any sentence comes back. A credit limit that refuses says its figures also when the customer is well within it (`creditFiguresOf` is silent only when it is over and stops). Example: 200 records in home money, a step that posts by rule and has a refusing limit of 10,000.00, each customer owing 1,000.00. Before: 200 done. Now: 0 done, 200 times "A person has to read a warning first". The words on work not yet billed do the same. For the same reason the assistant asks a person where it did not.
Nothing wrong is booked, and record by record it still goes.
Cure: take `postsByRule` out of `warnsBeforeMove`. In the job and in the assistant ask `previewRuleWorth` by itself for a step that posts by rule, and stop or add its sentence only when it is not null.
Test: a job over records in home money whose posting step has a refusing limit, all within it: all done. And one foreign record among them: only that one left out.

**S2. A posting step that asks for its date or amount cannot be pressed in another currency. Before opening.**
`previewRuleWorth` gets no answers of the step, so it reads the worth from the stored record; the comparison after the press sees the record with the answers in it. Example: stored day 1 March at 1.30, the person answers 5 March at 1.35, USD 100.00: read 130.00, booked 135.00, refused as changed, and again at each "Look again". Nothing is booked. Way round: change the record first, then press.
Cure: hand the answers to the reading, also in `prepareMoveReview` and for ticked rows. Test: a step that asks for its day.

**S3. Ask first whether it is home money.**
`currency_worth_read` turns the amount into cents before it asks whether the currency is the home one. An old bill in home money with 10.123 is now refused with "Something changed since you read it" instead of the words on too many decimals. Cure: answer null first when the currency is the home one. In the same way `posting_rule_worth_read` is read after each posting step of a person also in a company with one currency; ask first whether the company has a second one.

**S4. A dead end, no harm.** A posting step in another currency pressed from inside another act (an exchange of a unit, a deed of an opened record) sends no `ruleWorthSeen` and is refused (`postingRule.worthUnread`). Pressed by itself it goes.

## What must be true before it opens

1. S1 (at the join already) and S2.
2. A decision, written down: may a workflow, or a match the program makes by itself, book at a rate nobody has read? Today both may, while the assistant always asks a person.
3. Tests for several papers at once from a USD line, and for a supplier's bill from a USD line, each with its undo.
4. The gain or loss when part of a payment is used by itself is not bound to what was read. It depends on no rate of the day, only on which share is left; the record says so. Bind it or accept it by name.
5. The accountant's word on tax in another currency; until then `ledger.currencyTax` stays closed.
6. Someone walks it once in a browser; that was not done by hand.
7. The controls of the five migrations run again once, on their new numbers and the joined text.
8. Old figures of a company that already moved in: see "opening balances" below.

## For the joiner

**Base.** BATCH-295 661580339f1e80aab8452fa72217293fe5f1fb73, which holds BATCH-294 e57bcda86d26153d6b6c2c4112a3a487e7ee41b6. 294 takes 0426 to 0433, 295 takes 0434 to 0437. The common ancestor with this branch is 56c0e1d31f.

**Numbers.**

| Here | At the join |
|---|---|
| 0410, 0411 (jobs) | drop; they are 0424, 0425 |
| 0412 to 0415 (bank) | drop; they are 0426 to 0429 |
| 0416 home_currency | 0438 |
| 0417 currency_accounts | 0439 |
| 0418 home_readers | 0440 |
| 0419 currency_month_end | 0441 |
| 0420 currency_uses | 0442 |

Keep this order. The numbers also stand in comments, in the paths of the controls and in the test lists.

**Bank files.** Take those of the base whole. Besides numbers they hold what this branch does not: the formula lines in `staff_member_closed_part` (0428 and 0429), the answer `'none'` and the `staff_part_waits` block in 0429.

**`ledger_source_lines` must be written by hand.** The base's `0417_report_two` gives it the column `marks`; this branch's 0418 drops it and makes it anew without. Taken as it stands it takes `marks` back without a word. In 0440 state it once: the columns of the base to `marks`, its `shown` with the reading of the kinds, then `home_debit`, `home_credit`, `home_net`, `home_currency`, `booked_with`; the reason `currency.exchangeVoid`; the REVOKE and the grant again. In TypeScript the readers of its columns want both halves (`source-report-sql.ts`, `books-source-read.ts`, `source-report.ts`).

**Functions of the base that stand whole here again.** Keep the text of this branch. The base's bank text of each is the one it was written over, apart from numbers in comments:
- 0438: `bank_match_undo`, `bank_apply_deposit_void`
- 0439: `bank_receipt_void_guard` with its trigger, `bank_undone_pairs`, `ledger_entry_planned`
- 0441: `bank_source_not_matched`

**Functions that stand whole in several files of this branch; only the last counts.** `ledger_write_entry` (last in 0441), `currency_entry_checked`, `currency_ordered`, `currency_entry_planned`, `currency_setup_read`. A cure in an earlier file is lost without a word. `ledger_report_page`, `ledger_result_entries`, `ledger_file_lines` have their last text in 0440.

0434 to 0437 write none of this branch's functions anew, and this branch none of theirs.

**TypeScript where both sides changed the same place.**
- `session.ts`, both places that ask `warnsBeforeMove`: the base added `|| readyBeforePress(...)`. Keep it beside the cure of S1.
- `warnsBeforeMove` takes the whole pinned catalogue here and `.operations` in the base: every caller of the base changes (`session.ts` twice, `bulk-jobs.ts`). If `postsByRule` leaves it for S1, the old form can stay.
- `bulk-jobs.ts`: the base's `withoutCode`, `steps` and `stepTypes` stay.
- `match-steps.ts`: the base's `tickedIn` and `ProofOfMatch` stay, beside `says: looks | agreed`.
- `money-move-step.ts`: the base's choice of currencies and of the company on its own page stay, beside `differenceAtHome` and the agreed worth. The journal itself is written in `own-money-journal.ts` in both.
- `open-item-step-engines.ts`, `company-act-step.ts`: the base's words on buttons stay.
- `semantic-operation-gateway.ts`: `previewRuleWorth` and `ruleWorthSeen` beside what 295 added to the review of a move.

**Rules for new code that comes in beside it.**
- `currency_worth_read` has five arguments; the last is the operation whose right is asked.
- Whoever presses a posting step for a person sends `ruleWorthSeen` as `previewRuleWorth` gave it.
- Whoever posts a journal takes digest and worth from `ledger_manual_review` and gives both back.
- Whoever uses a payment asks `reviewUse`.

**After it: BOOKS-IN-1B 2022dd7b203dedfb8b44293994c4a9c4d4899f3a.** It has to come after, not before: its `0413_moving_over` changes the last text of functions by phrase and stops if a phrase is not there exactly once. Held against the text of this branch, all fit once except three, which must be written anew:
- `ledger_write_entry`: `  reverses uuid; planned boolean; BEGIN`. The line now reads `reverses uuid; planned boolean; foreign_money boolean; rate ...; moving platform.currency_exchanges; BEGIN`.
- `ledger_write_entry`: the phrase that ends `subledger.supplier'))) THEN`. Here a condition `AND NOT (coalesce(from_what, '') = 'homeOnly' AND ...)` stands before THEN. Keep that condition, or the month end is refused.
- `bank_open_lines`: `AND x.accounting_date <= r.period_end`. That is not this branch: the accepted bank text (0427 in the base) already reads otherwise.

These fit: `bank_source_not_matched` (its phrase is found once in 0441), `ledger_entry_planned`, `ledger_report_page`, `ledger_result_entries`, `ledger_file_lines`, `ledger_cash_parts`, `ledger_cash_steps`, `opening_bills_read`, `record_file_import`, `fixed_asset_entry_stands`. That a phrase fits does not say the meaning does; check there:
- **Opening balances.** `currency_may_enter` lets an entry of the kind 'opening' in another currency through only for `openItem.carryIn`. So `opening.balances` and `opening.history` in USD are refused with `ledger.currencyNotHere` in a company with a home currency. Safe, but either say it on the page or decide at which rate they enter.
- **Several entries in one act.** `opening.history` writes an entry and its opposite in one transaction. Both must be in the plan that `ledger_entry_planned` reads, as this branch leaves it.
- **Home amounts.** Whatever it adds to the readers of reports has to carry the five home columns too.
- Its `money-move-step.ts` is the older one, which it did not change itself: the merge must end with the form of the base and this branch (`own-money-journal.ts`), or the comparison of the worth is lost for moved money.

**Then BOOKS-START-1 9cc92316bba6555c1b723a52bf2eef5daa77bcff.** It carries an older copy of `0413_moving_over`: take the one of BOOKS-IN-1B (that has `laterStands`, `held`, `recordId` and the phrase for `bank_source_not_matched`). It writes `ledger_set_books_start`, `ledger_apply_books_start` and `ledger_apply_account_put` whole; this branch writes none of the three. Its 0415 changes `opening_bills_read` by phrase. Its own changes in `company-act-step.ts` meet `pressAtWorth`: keep the press inside it for the fee, the interest and the deposit. Both take numbers from 0443.

**Made anew, never merged by hand.** Schema snapshot, test lists in `package.json` in the order of their producers, the parts of `ci.yml`, the pinned release files, the count `CLASSIFIED` in `expected-red-live-target.test.ts`.

**To run after the join.** The currency and bank tests; the six controls above; the controls of `ledger_write_entry`; one report with `marks` and home amounts on the same page; the upgrade of a database at 0437 that has entries. The preflight for general blocks is red over this packet's own capability names, as its record says: settle that in `externalNames`, not by an exception.
