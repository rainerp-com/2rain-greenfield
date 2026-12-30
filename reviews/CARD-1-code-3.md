Verdict: ACCEPT
bf3faad341c17f136cbe1f200bfe843fe8e1effc

Read with git only: 275e04fff1..bf3faad341 without what BANK-RULES-1 brought at f77ef3ea0b, but with what was changed by hand while merging it. Nothing was run, so what is said of tests, controls and times is by their text and by the record. All examples are invented.

## Musts
None. I looked for a cost that is booked twice, never, or on another day or company by an asked paper, and found none while the request stands. What is left is a sentence, a limit, or work of the join.

## 1. The ruling and the six conditions
| | | |
|---|---|---|
| Ruling | One truth | **Kept.** What is asked stands in `row_makes` alone. `bank_papers` reads its live makes of a line that book nothing beside the papers tied by hand; the column `way` is gone from `bank_line_papers`. One undo: "Take it off its line" on an asked record says where to undo it, and the ledger refuses it too (`bank.paperAsked`) |
| 1 | The walls see an asked paper | **Kept, from both sides.** Asked, then booked by hand: refused. A receipt that is on a line booked by hand and then posts: refused, and the number of entries is the same before and after. A control for each side. The second case is made by writing the row of `row_makes` in the test, because the press refuses such a request by now; that is right, and the test says so |
| 2 | `asked` in `bank_paper_apply` | **Kept: out.** Past the pages it is `ledger.invalidOperation`, tested |
| 3 | A statement taken back | **Kept.** The review names both: papers put on by hand go along, a line that was asked about holds the statement. Tested with one of each, then undone, then taken back |
| 4 | An asked paper that posts is the line's booking | **Kept.** Its entry is ticked beforehand, also beside a twin of 31.50; the twin is refused, the own one is matched. A person says yes; posting matches nothing by itself. That this match can be undone alone is said under Decisions, and is right: who posts may have no right to the bank |
| 5 | A rule beside a paper that posts | **Kept.** The reason stands before the yes and there is no yes to press; after the undo the same rule goes through (22.00, one entry more) |
| 6 | Say whether the type posts; the done-when whole | **Kept,** see below |

**The done-when by hand.** 80.00 + 96.40 + 12.75 + 44.10 + 230.50 + 6.10 + 155.00 + 29.99 + 78.25 + 310.00 + 18.40 + 120.65 + 452.30 + 55.50 + 388.46 + 232.00 = **2,310.40**, sixteen lines.
- Each is booked once: cost 2,310.40, the card owes 2,310.40. One payment of 2,310.40 takes the card to 0.00 and the bank to -2,310.40. The cost stays 2,310.40, also by when it was paid.
- Papers: 14 are tied. 44.10 and 120.65 are missing, both are asked for, and 14 + 2 = 16 are there after the holder's two photos. Then no line is missing, no entry more was written, and the figures of the books are the same as before the asking.
- The payment itself needs no paper. The tab (55.00 + 12.35 = 67.35) and the costs still owed (7.00 + 13.00 = 20.00) come to 2,397.75 of cost together, as the test says.

## 2. The five shoulds of the last read
1. **A big match: taken.** The design is read once for each type, and `ledger_entries_of_record` finds the entries of a record by key. Told: 2.2 s for 500 lines with 500 posted papers, 0.3 s of it without the wall. The test holds the difference under 5 s and really has 500 papers with an entry each. 1.9 s under the lock of one account is fine for a press that is made once a month.
2. **One payment for two papers with a fee: taken** (at least what was left, not exactly). 605.00, and 180.00 with 6.40, go through; 200.00 of 300.00 beside another cost is still refused.
3. **The order of steps: taken,** under Limits.
4. **The kernel map: taken.** The line says what it asks, that it takes no lock, and that lines must be written in one statement.
5. **The comment: taken.**

## 3. The ways of one line
By reading, and tested where it says so or in section 1.

| What happens | What comes of it |
|---|---|
| Asked, then booked by hand | A type that posts: refused, with the reason. A type that books nothing: goes through, one cost, the slip proves it |
| Asked, then the paper comes with another amount | Its own entry still counts as the line's, so nothing else is booked beside it but the rest (a tip). The match asks that the parts come to the line |
| Another currency | At the asking refused, where the field is always in one. Where the holder changes it on the slip, its entry cannot be matched with the line; the way out is turn back, put right |
| Another day | The entry stands on the day of the slip and the line is matched with it, as with any entry |
| Asked by two people at once | One record; the other is told. Lock of the row, and `row_makes_type_once` behind it. Tested |
| No holder, or a holder whose record names somebody else | The field stays empty, and that is said before the yes |
| A holder who left | See should 2. They see nothing and can do nothing; the request waits |
| Undone after it was posted | Refused while its entry stands, with the three steps in order. See should 1 for what is left after the last one |
| The record was removed | The line says "Missing"; asking again says "undo it first" |
| Two lines, one paper | An asked record stands on its one line. Put on a second one by hand, that second line takes no other booking, so nothing is booked twice |
| Two types asked for one line, both post | Each entry is its own person's yes. The line is matched with one of them only; the other is refused and stays open to be seen |
| Another company | The make, the line, the record and the lookup are all asked with the company. None crosses |
| Another card | See should 3 |

## 4. What the holder sees and may do
- Only who may match with the bank can ask: the host asks the operation and `bank_row_hold` asks the right again. A holder cannot.
- A holder's lookup answers no `entries`, no `posts`, no `twice` and no `asked`. The list is cut to their own account and days, as before. No balance, no other holder. The new column "Who holds it" is hidden from who may not read names there.
- They open the record they were asked for by the ordinary rights of its type, and add the photo by the ordinary door.
- **Nothing goes out by itself.** The holder is not told; the record says so under Limits, and that a company puts a view or a workflow on its type.

## 5. "The undo of a posted one still answers with an error page"
Cured in the next commit. A step that a posting rule refuses gets its sentence: what was made is in the books, undo its match, turn it back on its own page, then undo here. The test asks for the sentence, and that the make still stands.

## 6. Functions, rights, tables, and what is closed
- The snapshot and the record agree: 2 new tables, 11 indexes (one of them on the journal), 6 triggers, 19 new functions and 3 said anew. **Three grants to logins, the same as before:** `bank_source_papers` to `north_star_module_runtime`; `bank_paper_lookup` and `bank_paper_apply` to `north_star_runtime`. Nothing is granted on the two tables, and row security is forced on both. New in this slice: `bank_paper_design`, which no login may call, and the index.
- `bank_apply_statement`, `bank_came` and `bank_bring_in` did not change in this slice.
- **Closed in the real sign-in** by `kind=engineAction` (and `kind=tickedRows`, `scan`) of `addPopupActionRevision`, and by the kind `declareRowRule`, both in `STAFF_PARTS_CLOSED.untilOwnReview` and in the same list in SQL. This lane opens none.

## 7. RULE ZERO, tests, controls, record
- **RULE ZERO: held.** No button, kind, table or page was added for asking. It is a company's rule for the rows of a list and the button "Book" with that rule fixed; the words are the company's. Three things grew for every rule and every source: a link takes a column that names a record, an amount knows the one currency of its field, and an empty field is said. No card, slip or type is known by name in code.
- **Controls:** 18, each text stands exactly once in its file, and each named test is there. The 4 new ones are red for their own reason: a request is no paper for the match; an asked slip is posted beside a booked line; the other button takes it off; dollars go into another currency's field. The 4 moved to 0415 from the two older packets also stand once.
- **The record is true for all three slices.** It names what is red and since when, which 10 controls were not run again, that one file did not end in time, and what was not run at all. It says itself that two tests of BANK-RULES-1 changed with their words; both changes are right.
- **Merged by hand:** `role-reads`, `standing-open-read` (the number of the account and "checked" side by side), `serving-gateways`, `step-catalog`, the statement executor. Both sides are there in each.

## Shoulds, no new round
1. **After the last step of an undo the record is still there** (`row-make.ts`, `isBack`: "Only the row is let go"). A receipt of 31.50 was asked for, posted, turned back, and its request undone; the line is then matched with 31.50 by hand, as the test does. The receipt stays, open, on no line. Whoever books it again makes 31.50 a cost twice, and no wall sees it, as with any paper that was taken off its line. Say it in that review: "The record stays, and can be booked again. Remove it, if it is not wanted." Or let the undo remove a request that was turned back, where it can be removed. Test: the sentence.
2. **A holder who left is still filled in.** The person is given as long as the record names them, whether or not they still work in the company. The slip is then asked of somebody who cannot open it, and nothing says so. Say it before the yes, or under Limits.
3. **A type that posts on one account, and two cards.** Receipts go to card A by their rule, and the line is on card B. The review says "Match the line with its entry then", but that entry is not on card B. The cost is there once, but A owes 96.40 too much until money is moved from B to A, which the line is then matched with. One sentence under Limits.
4. **An asked record reads "The booking is undone"** where nothing was booked. The words are those of BANK-RULES-1. "What was made is taken back" is right for both.

## For the joiner
- **BANK-RULES-1 is at 3c6934b4e1.** Its migrations are 0414 (BANK-MATCH-1 slice 2), 0415 (`row_makes`), 0416 and 0417 there, so this 0415 goes behind them; 18 controls here, 3 of BANK-LINES-1 and 1 of BANK-RECONCILIATION-1 name its path. In `row_makes` only one column was added, to the list `row_makes_source` (`said`); `row_made_back`, `row_makes_type_once`, `bank_row_hold` and all this lane rests on are the same. `row-make.ts` and `row-hosts.ts` join without a conflict; read them once all the same, for the checks of a row moved to `row-rule-judge.ts`.
- **By hand:** `match-steps.ts` (three places), `serving-gateways.ts`, the kernel map, `ci.yml`, the snapshot, `CLASSIFIED`.
  - **In `match-steps.ts` do not lose the paper's own entry.** The new form picks what is ticked beforehand by its own finder and knows no papers. The entry of a paper of this line goes first, before `likely`, and its sentence stays. Gate: `card-asked`, "an asked receipt that is posted is the booking of its line".
  - `bank.countsTwice` and `bank.asksAPerson` both stay.
- **"Make this a rule?" of BANK-RULES-1 slice 2 looks at every rule without a condition**, so also at "Ask for the slip". By reading: after two requests with words alike it says "You booked this the same way twice" and offers a second rule that makes a slip. Nothing happens without a yes, but nothing was booked, and that rule would then fit beside those that book the line. Leave makes that book nothing out of it (`learntRules`), with a test. It belongs to whoever joins the two, for neither lane has both.
- **BANK-LINK-1** (e1a612910e) says `platform.bank_apply_statement` anew in its 0414, as this one does. The later one must hold both: here `entityId, recordId, relationId, fromDay, personId, holderId, noBalances` and `sayHolder, unsayHolder`; there `answer, rows` and `answerRows`. `bank_lines_that_replace` here is `bank_lines_replacing` there; keep one.
- Shards: `card-asked` runs in 871 here, and BANK-RULES-1 added 872 and 873; hand them out anew by their estimates. `link-set-later` needs `match-steps`, `row-make` and `row-hosts` with their sentences, as ruled. `match-papers.ts` is red by `PRESS013`.
- Run once on the joined tree: `card-asked`, `card-twice`, `card-lines`, `row-make*`, `bank-match*`, the four moved controls and the 18 here. The 10 that were not run in this round get their run there.
- Made anew: snapshot, number of tables (405 here), shards, golden renders, the pins of `company-rule`.

## For the owner, what is new since the last list
- `bank_paper_design` (inside, no login may call it): reads once what the design says of the papers of a type.
- `bank_paper_lookup` tells who may match also whether a type goes into the books itself, and whether its paper was asked for already. A holder is told neither.
- `bank_paper_apply` can do less: it no longer says "asked for".
- One more key on the journal, so that the entries of a record are found at once.
- No new login, right, role, table or grant in this slice.
