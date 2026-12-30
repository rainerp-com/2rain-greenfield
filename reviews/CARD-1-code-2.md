Verdict: ACCEPT
275e04fff13d4fd8c0ef1fa01d6573e88cc00678

Read with git only: the difference from 8e4a81bbe7 (18 files), and what it touches. Nothing was run, so what is said of tests and controls is by their text. All examples are invented.

## Musts
None. The three musts of the first read are cured. What is left costs time, or refuses a rare right booking with a way out; it books nothing twice.

## 1. The three musts
**Must 1, turned back and posted again: cured.** `bank_paper_part` (0414) looks at the last entry of the record. If that is `postingRule.reverse`, nothing stands and the type still posts, the answer is `will`. A void stays "nothing".
- Of all reasons in the journal, this is the only one after which the same record is posted again: a void, a credit's void and a reversal between own companies are final.
- Whoever takes the paper off, matches by hand and puts it back is refused with `will`.
- A paper that was removed while its line was matched, and then brought back, is caught when it is posted.
- *Test* (`card-twice`): 69.40 posted and turned back beside 96.40 by hand, and the void bill of 55.00. *Control* `card-turned-back-still-counts` is red with the sentence "a receipt that will be posted again was forgotten": its own reason.

**Must 2, right bookings refused: all four cured, and the plain double stays refused from both sides.**
- *Two slips (60.00 and 36.40), a slip and a tip (90.00 and 6.40), a paid bill and a fee:* where an entry of the paper, or a payment of it, is among the entries of the line, nothing is twice. The parts of a match must come to the line, so what stands beside it cannot be the same purchase again. One of the two slips booked by hand as well is still refused, tested.
- *The whole match is looked at once.* The trigger now runs for each statement, and the parts of a match are written in one statement (0413:521), so no part is judged before the others are there. The same holds in BANK-MATCH-1 slice 2, BANK-RULES-1 and BANK-LINK-1.
- *A cost that was owed (300.00):* an entry that takes off what the paper left on an account settles. I tried to get a double through this door: a cost booked by hand on the card's own account goes the same way as the paper, not against it, so it does not pass.
- *An ended rule:* left out.
- *Control* `card-own-entry-is-right` is red in three tests for its own reason. The settling and the ended rule have a test and no control; that is enough.

**Must 3, numbers of the books told to a holder: cured.** The lookup gives `booked` only to who may match, and `no` in the place of the numbers; the act raises `bank.paperNotNow`; the page has the one sentence. The test asks all three places as a holder, and the same act as who matches, who reads both numbers. *Control* `card-no-number-for-a-holder` breaks one of the three places; the test covers the other two.

## 2. The shoulds
| | | |
|---|---|---|
| 1 | Words for the refusals | taken: all seven, and the two new ones; the record is right now |
| 2 | A type that begins to post later | taken: the posting asks (below) |
| 3 | Speed | half: `may` is one short question, the paper's part is worked out once for a page. For a big match see should 1 |
| 4 | Number before words | taken, with "came after it was gone"; tested with and without numbers, and for one that stood beside it |
| 5 | A holder ends | taken: "Nobody, from that day on"; older days stay; can be taken back |
| 6 | Still works in the company | taken in the ledger, by a live role in that company, with a control |
| 7 | The photo | taken: signing out empties it, and the record says the rest as it is |
| 8 | Missing tests | taken: all of them; the tick has its control |
| 9 | The sentence on `link-set-later` | taken |

**Should 2, the posting asks:** yes. It is a trigger, no login may call it, and no right, role or grant was added. Who posts reads that the record is on a line that something else booked, with no number, and whom to ask.

## 3. Does the cure bring something new that is wrong
- **A cost twice, or not at all:** none found. Two papers that both left 300.00 owed can stand on one line with one payment of 300.00 (the test has it so). Both were posted by a person, and the second 300.00 stays open among the costs still owed, where it is seen. It is the same as two bills on one payment. Say it under Limits.
- **Rights:** none wider. A holder without a role in the company now sees less. "Nobody" is said by `bank_reconcile` itself, like a holder; half a holder is refused.
- **Another person or company:** every new query has tenant, environment and company. The payments are read in the company of the paper, archived ones left out. At signing out the browser throws away everybody's waiting photos: right for a shared phone.
- **A posting without a yes:** none. The triggers only refuse.
- **RULE ZERO:** held. No type, card or page is known by name; "Nobody" is a choice in a button that was there.

**The trigger on every entry** (`bank_post_beside_line`):
- *Cost for an ordinary posting:* once per entry, one read of the entry by its key and one look in an index of papers. Then it ends. It takes no lock, so it brings no new order of locks and no new way to wait for each other. All lines of an entry are written in one statement, so it sees the entry whole.
- *Can it refuse something that has nothing to do with cards:* only the posting of a record that somebody put on a line with "Find its line", while that line is matched with something else that counts. That can be a line of any bank account, not only of a card; that is what was meant. An entry of a record on no line is never refused. An entry that turns back or voids is never refused.
- *How often:* rarely, because a type that posts already is refused at the tie.

## 4. What slice 3 may rest on, with BANK-RULES-1 slice 1 (f77ef3ea0b) beside it
It may rest on `bank_papers`, `bank_paper_part`, `bank_counts_twice` and both triggers here, and there on `makeFromRow` with a rule without a condition, `undoMake`, `row_made_back`, `row_makes_type_once`, `bank_line_made` and `bank_line_told`. Conditions:
1. **An asked paper must be seen by the walls here.** `makeFromRow` writes it in `row_makes`; `bank_papers` reads only `bank_line_papers`. Without a bridge the line says "Missing", and an asked slip that posts next to a line booked by hand becomes a cost twice. Either the same press writes the paper with `asked`, or `bank_papers` reads the live makes that book nothing as well. One of the two, not both as separate truths, and one undo for both. Test: ask, book the line by hand, let the slip post: refused.
2. **`asked` in `bank_paper_apply`** still takes any record there is, and no page reaches it. Bind it to a record made in the same transaction, or take it out. It also refuses if any paper is on the line; what was agreed is one live make of each type.
3. **Taking a statement back differs.** A tied paper goes over to the new line; a line with something made of it holds its statement (`bank.lineBooked`). Say before the yes which one it is, and test both.
4. **A tied paper that posts on the line's own account is the line's booking** and is matched with it, as the record of BANK-RULES-1 leaves to this lane.
5. A rule that books a line with a paper that posts is refused by the trigger here. Let the rule say that as a reason before the yes, and not fail at the press.
6. As before: "Ask for a paper" says if the type posts; the done-when whole, 2,310.40 with two papers asked for from their holder.

## 5. Is the record true
Yes, but for one sentence. "What a match asks of the papers of its line is found by keys: 500 lines ... in 0.4 s" was measured on 500 lines that have **no** paper (`card-lines`: `assert.equal(asked.n, '0')`), and only the question whether there is one. What follows for a line with a paper is not by keys and was not measured. The table of functions, the logins, the 14 controls (each text stands exactly once in 0414) and the reds are told as they are.

## Shoulds, with slice 3, no new round
1. **A big match with papers.** For each paper on a line, `bank_paper_part` reads the design of the running release two or more times (`bank_type_posts`, `bank_paper_settled_by`, `bank_records`) and looks for the entries by type and record. No index of the journal serves that: those with the record in them hold only for some kinds of entries. So 500 lines with a paper each read the journal 500 times and the design more than a thousand times, under the lock of the account. At worst the press runs out of time and nothing is kept. Measure 500 lines with 500 posted papers; read the design once for a statement; and give the journal an index on company, type and record, or name the kinds of entries so that those there are serve.
2. **One payment for two papers, with a fee beside it.** Two insurances of 300.00 were owed. One entry pays 600.00, a fee of 5.00 is booked by hand, and the line is 605.00. The payment pays "exactly" neither, so the fee is refused as twice. The way out is one entry of 605.00. Better: an entry that takes off at least what the paper left is its payment. The same for one move of 180.00 to the passing account for two bills of 90.00.
3. **The order of steps.** A payment that is matched before the owed cost is posted, or a move by card before the bill is paid from the passing account, is refused until the other step is done. Right in the end; say it in the sentence or under Limits.
4. **The map of the kernel** (`docs/architecture/posting-kernel-guarantees.md`) does not know the trigger on every entry. One line: what it asks, that it takes no lock, and that it only refuses.
5. The comment "What the ledger refuses by name" in `statement-steps.ts` stands above `NOBODY` now and belongs to the function below it.

## For the joiner
- 0414 is one file for each of several lanes; here it goes after BANK-RULES-1's and before BANK-LINK-1's. The 14 controls name the path, so do those moved from BANK-LINES-1 and BANK-RECONCILIATION-1.
- `bank_apply_statement` is still written whole here and in BANK-LINK-1: both lists of keys and both pairs of acts by hand. This round did not change it. BANK-RULES-1 slice 1 writes none of the functions here.
- New names since the first read: `bank_paper_part` in the place of `bank_paper_booked`, `bank_paper_settled_by`, `bank_post_beside_line`; `bank_papers` takes four arguments and `bank_counts_twice` three. Who calls the old ones finds nothing.
- Two indexes on `bank_lines`: `bank_lines_that_replace` is the same as `bank_lines_replacing` of BANK-LINK-1, keep one; `bank_lines_taken_back` is new.
- The trigger is on `ledger_lines`, which every posting writes. Whoever later writes the lines of one entry, or the parts of one match, in several statements breaks its picture; keep it to one.
- `bank.countsTwice` keeps its sentence in `match-steps.ts` when BANK-MATCH-1 slice 2 comes in. `match-papers.ts` there is red by `PRESS013`, as the record says.
- Made anew: snapshot, `CLASSIFIED`, number of tables, shards, golden renders, the pins of `company-rule`.

## For the owner, what is new since the first list
- `bank_post_beside_line` (inside): when a record is posted that lies on a bank line something else booked already, it refuses, so that one purchase is not a cost twice.
- `bank_paper_part` (inside, was `bank_paper_booked`): says what a paper itself brings into the books.
- `bank_paper_settled_by` (inside): says which payments paid a paper.
- An account can be said to be nobody's from a day on; the older days stay whose they were.
- No new right, role, login or grant.
