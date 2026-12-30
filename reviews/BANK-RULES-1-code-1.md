Verdict: REVISE
5703b1a67fa859b9b9de709518db1ca85af007bd

Read with git only; nothing was run. Both bases (7319b5eefe, 1f70cd21c3) are contained. Only what is new after them was read: 22 commits, 97 files.

The booking itself, the wall and the rights are right. The two musts are both in the undo, and both leave a bank line held: the first for good, the second until somebody makes a rule again. In the migration only `row_make_undo` and `row_make_whole` change for them.

## Musts

**1. The undo goes by the steps the rule named, not by what became of the record.** `packages/postgres-provider/src/row-make.ts:1248` (`backOf`) and `:1343-1373` (`undoing`). Only "archived" counts as gone. Two ways it goes wrong:

- *Turned back already.* Rent is booked in June and the June statement is finished. In July somebody presses "Turn it back" on the journal; the books allow that on a later day. The booking turns out to be wrong for that line, so the statement is reopened and "Undo the booking" is pressed. The undo asks for the opposite entry a second time, gets "was turned back ... That happens once", and all of it is rolled back. The match cannot be undone alone either (`bank_match_undo` says `bank.lineBooked`), nor can the file be taken back. Before this slice that match could be undone by hand.
- *Issued and voided later by a person.* A rule makes a draft bill of a line, which is also what "Ask for a paper" does. The bookkeeper issues the bill, finds it wrong and voids it. The undo now tries to remove it, but a bill is removed as a draft only (`packages/customization/src/open-item-role.ts:386-400`), so it is refused, for good. `row_make_whole` (0414:85-93) would refuse it too: it knows a removed record and an entry with `reverses_entry_id`, and a void writes an entry with the reason `openItem.void` instead. The line stays bound, its file cannot be taken back, and no second bill can be asked for on it (`row_makes_type_once`).

This is must 7 of the design read ("If what was made is gone already, the undo goes through and frees the row"). For the first case the database already agrees; for the second it does not.
*Cure:* one answer in the database to "is what was made taken back": it is archived, or its entry is turned back, or it is a bill or invoice that is voided (also one that wrote no entry). `row_make_undo` tells it and `row_make_whole` asks the same. Then: taken back already: only untie and let go, and say so before the yes. Issued and still standing: refuse with words, "Void it first". Else as now. A journal that names its own day of reversal (`reverseOn`, which a rule can fill in through its fields) is refused by the turn-back engine in the same way: refuse that field in a rule, or treat it here.
*Tests:* book, finish, turn back in the next month, reopen, undo; and a draft bill by a rule, issued and voided by a person, then undone.

**2. When the last rule is taken off, nothing it made can be undone.** `row-make.ts:1400-1405` (`undo.may`), `:1406-1422` (`did`) and `packages/canonical-model/src/step-catalog.ts:1581-1597` go by the rules that stand now. A company has one rule, "Rent", books ten lines with it and takes the rule off. The button "Undo the booking" is gone, because no rule is left to ask. The match says "undo the booking first", and the entry cannot be turned back while it is matched. The same happens to a person who may do the old rule's type but none of the rules that are left. Yet the sentence the approver says yes to promises: "What it made stays, and can still be undone" (`packages/customization/src/row-rule-words.ts:208`), and the record says the same.
*Cure:* offer the entry wherever the list "What was made from rows" is offered, not only while a rule stands. `may` asks for the right to read that list, and the undo itself asks the rights for the record of the make, as it does already. `did` takes its operations from the make, not from the rules.
*Test:* take off the only rule, then undo.

## Shoulds

1. **A step after which the record cannot be removed.** `packages/canonical-model/src/row-rule.ts:345-349` calls every move undoable if the type has a Remove. But Remove can be allowed in Draft only, as for a type whose lines are counted (`packages/customization/src/apply/progress.ts:211-225`) and for stock papers. A rule that makes such a record and moves it on has an undo that is refused until somebody moves it back by hand; without a way back it stays held. Ask, when the rule is made, whether Remove is allowed in the stage after the last step, and refuse by name otherwise.
2. **A posted record that books nothing on the line's account.** `packages/postgres-provider/src/row-hosts.ts:195` returns "not booked" and goes on. A rule whose own fields name another currency (`apply/declare-row-rule.ts:189` lets a written field win over the row's) posts a journal, leaves the line open and says "stays open until what was made is in the books", though it is in the books. A person may then book it again. For a rule that posts, refuse: "What is made does not touch the account of the line."
3. **A fixed amount of a part has no currency** if the rule itself names none. 30.00 is then taken from a line in any currency. Ask for the currency as soon as a part has an amount.
4. **A later file and a line that only a paper hangs on.** The plan of 0413 counts held and matched lines, so it offers such a line as "changed" or "missing", and the import is then refused as a whole with `bank.lineBooked`. Let the plan say beforehand that the line is held.
5. **`row-asked-once` and `row-books-once`** accept very wide words ("match", "did not match"). Name the one sentence each must turn red with.
6. **Tests that are missing**, next to those under the musts: "once a month" over two accounts (the code does it, the tests use one); the very same press sent twice; a failure after the post, at the match; a line in another currency; a race with a match by hand and with a file taken back; undo on a finished statement and with the month closed; a person who only has the tick for preparing the month.
7. The owner's table should also name the table `row_makes` and the four functions said anew in one sentence each (below).

## Checked and right

- **RULE ZERO.** The engine names no bank, type or trade. The bank stands only in its host and its source. The second source without money ("Harbour logs" makes a "Berth check") runs through the same engine and is undone, tested.
- **The design musts of slice 1.** 1 (sign), 2 (lasting key; the mixed list carries no rule), 3 (once), 5 (balance, asked again behind the lock) and 8 (a make holds its line): done. 7: half done, see the musts. 4 and 6 are named in the record as slice 3; `alone` is kept and does nothing.
- **Said anew, compared line by line.** `bank_line_told` is the old `bank_line_bound` of 0413 word for word, and `bank_line_bound` is that or "something was made of it". `bank_completion_review` differs from 0412 in that one word. `bank_match_undo` and `bank_lines_matched_stay` are those of 0413 with one more refusal. Nothing they protected is lost.
- **The new functions.** Fixed search path, tenant and environment from the trusted settings, company in every key, nothing for PUBLIC, forced row security, no login reaches the table. `row_make_keep` takes only a record this person made in this very transaction, in this company. The table takes no change but "undone", and no delete.
- **One transaction.** Record, lines, steps, match and note go together, and the review rehearses exactly that. No savepoint can keep a half. The same press twice: keys derived from the form. Two people at one line: the key of the row, the lock of the account and the unique index; tested.
- **Lock order.** Rule, row, company, account, reconciliation, then record, entry and match, as in 0413. The undo does not take the rule's key; that does no harm.
- **Money.** Direction must be said as soon as there is an amount, sizes are compared without the sign, parts are whole cents, the last takes the rest. A closed month is refused with the first open day. The match goes through only if the entry's part on the account is exactly what is left of the line. What was paid too much is no interest. That no tax is worked out is said.
- **Once a month** counts every row the rule fits in that month, on all accounts of the source, booked by whatever; an undone one counts as an open one. Two different rules on one line: the person chooses.
- **`bank_reconcile` does not grow.** Making, posting and turning back ask for their own rights; the hold asks for the full right, not the tick. Who may only match can now do less: not undo the match of a booked line.
- **The change at the yes.** `prepareIssueConfirmation` gives a turn-back its yes only out of the server's own review, whose digest is compared with what was shown; its new last word is used by the turn-back alone. The door that asks for a review is unchanged. No yes gets through that needed a review before.
- **Advisory locks.** The slice's own code has one call, `pg_advisory_xact_lock(bigint)` in `row-make.ts:589`, for the keys `row.rule:` and `row.make:`, run by `north_star_runtime`. All others are taken inside the owner's functions (`bank_account_lock` from `bank_row_hold`, and what 0413 takes). The list on main names that lock for that login already, so `lock-rights.txt` needs no new line.
- **Closed.** `declareRowRule` stands among the kinds that wait for a review of their own; no clock, no worker; `byItself` is always false; only a person's yes books. The assistant's first call is within its limit; the three shortened sentences keep their meaning.
- **Controls.** Thirteen, each with one changed line that occurs exactly once, each for a protection of its own.
- **Texts.** Invented examples only; no names of people, other products or private projects, and no weak spot in protection described.

## "Move money"

The find is right: `packages/postgres-provider/src/money-move-step.ts:433` signs an ordinary yes, while a journal whose lines name what they cost takes only one from the server's review (`reviewed`, line 108, is known there but not used for the yes). It stops with an error and writes nothing. The cure in two sentences: where `reviewed` is true, let the step "journal post" call `prepareIssueConfirmation` for that journal inside the same request, and send its input and its yes, as `stepOf` in `row-make.ts:528-581` does. Add one test that moves money in a company whose journal lines name what they cost. It is not this lane's must; main has the same lines.

## For the joiner

- Main already has migrations up to 0412 (the outside customer). 0412, 0413 and 0414 of this chain all move up; with them the paths in the controls, the comments, the record, the kernel note, the snapshot, the count of tables and the two reader numbers (305, 306).
- `bank_line_bound`, `bank_completion_review`, `bank_match_undo` and `bank_lines_matched_stay` must stand last in the words of this slice. Whoever writes one of them later starts from here.
- The control `bank-completion-review-read-check` moved to this migration.

## For CARD-1

- "Ask for a paper" works without code: a rule without a condition, and a button with that rule fixed. It holds the line and leaves its booking free. Wait for must 1: a paper that is issued and then voided is exactly its second case.
- Still owed by CARD-1: a tied paper that posts is the line's booking.
- Start `bank_line_bound`, `bank_match_undo` and `bank_lines_matched_stay` from this text, and use `bank_line_told` where only "matched or on a statement" is meant.

## For the owner

Nothing opens. No new right, role or login.

- `row_makes` (table): one note for each record that was made from a row: which row, which rule, who, when, and whether it was undone. Nobody can change or delete a note.
- `row_make_keep`: writes such a note, only for a record this person made in this very step in this company.
- `row_make_undo`: reads one note or marks it undone, only for who may read what was made; at the end the record must be gone or its entry turned back.
- `bank_row_hold`: holds one bank line while it is being booked and reads what is left of it, only for who may match bank lines.
- `row_makes_source`: the list "What was made from rows"; it leaves out every type the person may not read.
- `bank_line_bound` (said anew): a line something was made of is held, like one that is matched.
- `bank_match_undo` (said anew): the match of a booked line is undone only together with its booking.
- `bank_lines_matched_stay` (said anew): a file cannot be taken back while something made of one of its lines stands.
- `bank_completion_review` (said anew): the review of a month still counts a line as open if only a paper hangs on it.
