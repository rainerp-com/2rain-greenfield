Verdict: REVISE
25045e5bb9b9ceabec23636e552f657e6b76003f

Read: 3e98d7139e..25045e5bb9, with git only. Nothing was run; "green" and "red" below are the words of the record. One must, small, in one function and its test. Money between own accounts and companies, the list and the ticked lines are accepted as they are: nothing else has to be read again.

## Must

**1. An action that waits for the bank waits for ever after one ordinary correction.**
Place: `db/migrations/0415_bank_match_own_money.sql`, `bank_record_matched` with `bank_shown`; `packages/postgres-provider/src/record-facts.ts:419` counts what it answers.
What goes wrong: the function asks of EVERY entry the record ever posted that the bank showed it whole. An entry that was turned back, and its opposite, net to nothing and are kept from matching by 0413 itself (`bank_undone_pairs`, `bank_netted`), so the answer about them is "no" and stays "no".
- On the design of the lane's own test: takings of 312.50 are banked with a wrong day, "Take it back", the day is put right, "Bank it" again. The record now has three entries: 312.50, its opposite, 312.50. The bank's line is matched with the third. The answer is no AND no AND yes = no. The trip says "waits for the bank" and can never be closed.
- A payment of 500.00 on an order is issued on the wrong account, made void, and made again. The new one is matched. "1 of its 2 records are not matched with the bank yet", for ever: a void payment cannot be changed, archived or unlinked.
The books are right all the while, but the block gives a false answer, and the company's only ways out are to change its design or to let the action only warn. It also goes against section 2 of the record: a dead entry is no candidate and nets out everywhere.
Cure: `bank_record_matched` leaves out an entry that nets to nothing with its opposite while neither of the two is matched (the pairs of 0413, whatever their day; ask them for this record's entries, not for the whole company). If nothing is left, two cases differ. A record that can still post (taken back, not banked again) goes on waiting, as now. A paper that was made void does not count among the linked ones; if no other is linked, the sentence for "linked with none" applies. A pair of which one half is matched stays "no", as now.
Tests, in `bank-match-known`: (a) bank, take back, bank again, match the last: the trip closes; it is red today; (b) taken back and not banked again: still refused; (c) a void payment beside a matched one: the action goes through; (d) an entry on a finished statement and turned back afterwards: still refused. The event is right as it is: it goes by the single entry.

## Shoulds (no round of their own)

1. The control `match-own-companies-by-both-rights` takes both rights away at once, and the test has only a person who holds nothing in the other company. Add one who may book between the two but not match there, and one the other way round. The SQL asks both; no test would notice if one of the two fell out.
2. No test ticks both lines of one transfer, or two lines that fit the same bill from two accounts. By reading both go well (answer 3), but this is the case a person will meet first: the list shows both sides of a transfer.
3. When both sides of a transfer are ticked, the first is booked with both lines and the second is then reported as refused: "This line is matched already." True, but it reads like a failure. Better: say that it was matched with the other one.
4. An equal line in another own company, seen by somebody without the rights there, is not counted and not told, so a bill of that amount can still be called exact. This is the right choice between two evils (a hint would give the other statement away) and the record's limits say half of it. Add the other half: the answer may then be exact although the other company has a line that fits.

## The seven questions

**1. The conditions of the earlier reads.**
- one-place 1 (the undo of a use) and 3 (the home cents of a credit): CURRENCY-1's, untouched here. 2 (money not yet deposited), 4 (order of locks, asked again whether the entry is dead): kept. "A press that turns entries back writes no new ones": kept; the undo writes only the opposite.
- code-1r2, the test that takes every reason of `ledger_entry_planned`: kept from slice 2; this slice adds no reason and no class.
- code-2, by itself only through `matchItself`, in the person's own open run: kept, and nothing calls it.
- code-2r2, own money is a rival of entries and papers: kept, named or not. A proof of its own, not the amount alone: kept; both texts have to name the other side, no longer name, no other name or number, and the other line asked too has to answer with this one alone. Locks by ID: kept, company and then account.
- code-2r3, own money stands among the rivals before anything is called exact: kept, but for should 4.

**2. Five transfers by hand.**
- Leaves on the 31st, arrives on the 2nd, 400.00: one entry, dated the 31st, the first day a bank showed it; both lines matched with it. At the end of the month the second account has 400.00 on its way, which is right. If the books are closed through the 31st it is refused and nothing stays.
- The bank keeps 2.50 (400.00 out, 397.50 in): not found, because own money goes only to the cent. Nothing is booked. The person books the fee first; the record says so.
- Two equal ones on one day: two answers, so it asks. Ticked together, both are left out. After one was done by hand the other is alone and exact.
- One that also fits an open bill of 400.00: two answers, so it asks. The same where the person may not pay bills, or where a journal for the transfer is there already.
- Taken back: from either side both matches go and the entry is turned back once, today, in both companies or in none. On a finished statement, or without the right in the other company, it is refused in words and nothing is half done. The day is never before the entry's own.
- Twice, wrong month, wrong company: not found. Two people from both sides, and the same form twice, give one entry: both accounts are held in one order and everything is worked out again behind the lock. Between two companies the entry is the step that was there, with `intercompany_post` asked in both by the program and again by the books. Who has no right in the other company sees neither its line nor its name.

**3. "Match what fits exactly" over the ticked lines.** Each row is a transaction of its own. At the press each is read again, whole, and done only if it is exactly what was shown; then once more behind the locks. Two ticked for one bill: the first is matched, the second finds the bill gone and is named. One fails in the middle: it is named with its reason, the others stand. A changed line: named, not done. Pressed twice: the second finds what the first did under the same key. A broken connection: that row is told as unknown, not as failed, and the same form pressed again tells what was done. At most 20 at once; what takes too long waits for another press. Only "exact" passes: a small difference, or money between companies, is left out with its reason.

**4. Can it start itself?** No. An automation may only create a record by an operation that asks no confirmation; matching, undoing, issuing, a journal and the step between companies all ask it and are refused to it. So nothing that starts at a match can match, and no circle closes. Besides that a run never starts itself again and a chain ends after three. The event is written once for each change of an entry, with the act that caused it; half of the money gives none. "Booking by itself stays closed": by the part `byItself` of `declareMatching`, in the database and in the program alike; by nothing calling `matchItself` but the tests; and by the act itself, which takes "by itself" from the channel of the yes, and wants an open run of that very person, the company's rule and its limit. Between two companies it always asks a person. Every road found is shut.

**5. Functions, logins, rights, tables.** The snapshot and the record agree. The two bodies stated again (`bank_match_parts`, `staff_member_closed_part`) were compared line by line with 0414: only the finding of what the press made, and one closed part more, are different. Nothing is granted to PUBLIC.

**6. Thousands of lines.** What fits is worked out only for the rows of the page: one question a line, a second for the other line where it is own money, and rights, names and papers once for the page. After three seconds the rest says that there was no time, so the page always comes. The lane measured 52 lines in 1.4 s. The new index serves the search for an equal amount. The list cannot be sorted or filtered by what fits; the record says so.

**7. RULE ZERO, controls, record.** No bank, trade or type by name: the types are read from what the design lets them post, and the tests use types made for them. The list, its button and the condition are blocks a company places itself. The seven new controls each break one thing and name the sentence that stops them; the one repaired older control now names the right test. The record is true for the three slices but for the must above, which it does not name among its limits. No names of people, products or private projects in the new texts.

## For the owner's list, in plain sentences

- `bank_record_matched` (new, for the login that runs the actions of records): says yes, no or nothing about one record: whether the bank showed what it booked. No amount.
- `bank_match_lookup` (same login as before) tells more: equal amounts on the other accounts of the company, and on those of another own company only to who may match there and book between the two.
- A yes to a match can do more, with the person's own rights: write the entry between two own accounts or two own companies, and match the line on the other side too. Its undo takes all of it back.
- Inside only, no login reaches them: `bank_match_told` (the lookup of slice 2 under a new name), `bank_made_here`, `bank_match_mirror`, `bank_shown`, `bank_match_happened` with two triggers that write the event.
- No new table, login or right. One index on the lines of the bank, by amount.

## For the joiner

- **Numbers.** Main holds 0408 to 0415 and the batch after the next one goes up to 0420. All of BANK-LINES-1 and BANK-MATCH-1 (0412 to 0415 here) come after that, in their order. Readers 304 and 310 are provisional too.
- **`staff_member_closed_part` stands whole in 0414 and in 0415 here, both without the lines of FORMULAS-1 that main has in its 0415.** Joined as it is, the formulas would open again in the real sign-in. Main's lines go into the last one that stands, and `STAFF_PARTS_CLOSED` in the program has to hold the same.
- **`platform.bank_match_lookup`** is moved and wrapped in 0415. Whoever states it whole afterwards in 0414's words loses the lines of the other accounts; whoever changes what it told before changes `north_star_internal.bank_match_told`.
- **`bank_match_parts`**: 0413, 0414, 0415; 0415's is the one that counts. **`bank_match_make`** and **`ledger_entry_planned`** are stated again by PAY-ONLINE-1 (its own 0415, from 0414's text), and `ledger_entry_planned` by CURRENCY-1 as well: those two have to be put together by hand.
- BANK-RULES-1, CARD-1, PAY-ONLINE-1 and CURRENCY-1 each have a 0414 or 0415 of their own beside this one. Whoever books by a match goes on asking for a person's yes; own money counts as a rival for them too.
- The pinned texts of the company rule, the count of controls, the parts of the unit run and `ci.yml` are made again after the join, not merged.
