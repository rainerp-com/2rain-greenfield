Verdict: REVISE
07742d68665bdb8551b7862ae65590f7eefd2ae1

Read: the design, its brief, the order, BOOKS-CHECK-0 (bank and card), BANK-MATCH-1, EXCEL-IN-1's record, and today's code (0071, 0145, 0199, 0204, 0378, 0401, 0402, start of 0404, `bank-statement.ts`, `money-move-step.ts`, the step catalogue, the form reader). Nothing was run. Names and numbers are invented.
Rule zero holds: no bank, card, maker or page has a name, and "has statement lines" is a property of any account. The tables are the right ones. The faults are in "the same line" and "frozen days": real lines get lost there or come in twice.

## Musts
**1. The SHA-256 may not answer "Nothing is new" (sections 2, 7).** It is false in three cases.
- File A shows 1 to 10 May, file B 5 to 15 May. B brings only 11 to 15. A is taken back: 5 to 10 May are gone, and B is refused as known.
- A line was "not brought in" (section 3). The same file can never bring it later, not even after the reconciliation is discarded.
- If typed statements carry today's `statement_digest`, two months without activity have the same one (it is made from the lines alone, 0199). The unique index would then stop the migration.
Cure: the same file is always compared line by line; its name and day are only said beside the result. Drop the unique index: the lock on the account's row with the digest asked again already stops two people with one file. Taking back A names the later files that also showed its lines and says: bring them in again.

**2. The bank's number is trusted too far (section 2).**
- A CSV column "Reference" says LEASE-12 every month. June's 850.00 reads as May's line changed, and the one yes withdraws the real May line. If May is finished, June's line is refused for good.
- A company goes from CSV with a reference to OFX with its own numbers, or its bank numbers each download anew. "Two numbers, two lines, however alike" then brings 40 lines a second time without a word. One side with a number and the other without is not decided at all.
Cure: a number proves "the same" only together with the same day and amount. The same number with another day or amount is asked: changed, or another line? Another number, or a number on one side only, with the same day and amount as a line here that the file does not show under its own number: this is asked too, never doubled in silence.

**3. A reconciliation must freeze its lines, not its days (section 3).** May is finished through 31 May on a file made at noon. That evening 60.00 goes out, dated 31 May. The line never comes in. June must open with May's closing (0199 `bank.openingMismatch`) and start after 31 May, so June is 60.00 off for good. The way out is closed as well: discarding May needs every fee posted from its lines undone (`bank.postedLinesBound`), and the writer refuses that once May's books are closed. Card lines are often dated days before they are posted.
Cure: the line comes in, stands on no reconciliation, and the review says so. The next Start shows such late lines (dated on or before the last finished end, held by none, come in after it was finished) and the person ticks which belong to this statement. Today's check that a line lies inside the period lets only these through. They keep their true day.

**4. A line that is here but no longer in the file is never told, and nothing can withdraw it (sections 2, 6).** "FUEL 80.00" of 4 May was pending and is posted on 5 May: both stand. Start is 80.00 off without saying why. "One that went is withdrawn" has no press, for "Take this back" is all or none.
Cure: on days the file shows whole, the review names the lines here that it does not show, and asks for each: moved to this one, gone, or it stays. Only lines that nothing holds.

**5. What cannot be told is still dropped in two places (section 2).**
- "The only shared day is an edge of both" looks at the whole file. Here are 1 to 4 May and 6 to 10 May; a new file shows 4 to 6 May. Two days are shared, so nothing is asked. A second real 12.00 on the afternoon of 4 May counts as "here already".
- One answer covers the whole file. Of 40 lines "in other words", 39 are the same and one is a second real 45.00. "The same" drops it, "others" doubles 39.
Cure: decide it per day: a day is asked when no import here and not this file shows it whole. One answer for all stays, with a tick per line for the exceptions. Even with "the same", they are counted per day and amount: 3 in the file and 2 here is 1 new.

**6. Taking back a file must put back what it replaced (section 6).** File B replaced a line of 100.00 by 110.00 under the same number. B is taken back: 110.00 is withdrawn, 100.00 stays withdrawn, and a real line is lost.
Cure: taking back stands the replaced line up again in the same press, and the review says so. If a third line replaced it since, refuse and name it.

## Shoulds
- **The file does not fit the way it is carried.** A form of a page takes 256 KB (`readFormSubmission`), and more is read as an empty form. A yes that keeps what was reviewed holds 64 KB (0213). 4 MB and 20,000 lines cannot go "packed from step to step", and an upload is taken today only at two doors. Decide first: hold the file's cells for a day as EXCEL-IN-1's job does (best, one way for all), or name limits that fit. 5,000 lines must pass on the real page, not only in SQL.
- **EXCEL-IN-1 first.** It is accepted. Build on it instead of copying three files: its reader needs more than those three, and a copy becomes a second reader.
- **Discard against BANK-MATCH-1.** "Lines that came with it are withdrawn" meets "a line with live parts is not withdrawn". Write one order now: discard frees the parts of its lines, then withdraws. It still refuses while a fee is posted from one. `bank_line_posts` should also point at `line_id`, since a match will need no reconciliation; say which of the two pieces does it.
- **The pointer.** After the migration fills it, `line_id` is NOT NULL, or the foreign key checks nothing. `held` changes on a table that refuses every change today (`bank_rows_frozen`): its guard changes too, for that one column only.
- **An account opened after the migration.** "Cash accounts have it from the start" must be worked out from the account, and the row (the lock) made at first use, per currency. Else a new bank account has no lines.
- **The books' side of an account that owes.** `bank_source_not_matched` looks only at cash accounts there. Widen it to the named ones, or a card's purchases never show as "not matched".
- **OFX "nothing asked but the account".** It gives only a closing balance, and makers differ in the sign of what is owed. The review says "money out 41 lines, 3,210.00; money in 2 lines, 500.00; owed at the end 2,710.00" and offers to turn the signs. The same sentence helps for every file.
- **`moveMoney`** then also takes whatever was named; stock, sales tax and fixed assets may be named too, for a journal can post there. The right stays the journal's, so nothing opens, but naming such an account should say plainly what follows.
- **2,000 lines.** Start takes at most 2,000 typed lines today. Say what happens when it holds 5,000 that came by file, and page the review of a reconciliation, which returns every line with five proposals each.

## The owner's list is not complete
Rights: right as told, nothing new opens. Missing:
- New inside functions: `bank_line_bound`, the finder that both the review and the write use, the guards of the new tables.
- Functions said anew: `bank_account`, `bank_apply_statement`, `bank_apply_discard`, `bank_source_not_matched`, `ledger_own_money` (which accounts `moveMoney` offers) and the guard of `bank_statement_lines`.
- One sentence: upload becomes possible at every button that asks for a file, with its limit.

## What holds
- Two equal lines on one day; a second company; one sign inside; no entry written by any of it.
- Paying a card is debit card, credit bank: no cost counts twice, and "when paid" counts the purchase when it is written.
- A PDF: both balances, refused with the difference.
- The migration keeps figures, as long as pointers keep number, day, cents and words. Test it with a discarded, a reopened and an empty one.
- BANK-MATCH-1 stands on `line_id` as it asked, but for the discard above.

## Too big? Two slices
First: tables, migration, sameness, CSV and Excel, Start on lines, the two lists, taking back. Then: OFX, and the words of an account that owes.
Can wait: PDF and picture ("Fill from file" is not switched on), and `holder_type` and `holder_record`, which stand empty until CARD-1 adds them itself.

## Answers
1. **Yes**, one operation, no new right. The history, the yes and the approval of an AI's draft must say which of the three acts it was.
2. **No, not only.** One answer for all, with exceptions per line (must 5).
3. **No.** It comes in, is held by nothing, and is said (must 3). Finishing that reconciliation names lines in its days that it does not hold. To take them, discard it and start again.
