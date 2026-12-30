# ACCRUE-1: expected and not here

Status: CODE FINAL
CI tier: pull request

Base: `packet/BOOKS-ASK-1` at 3c77403a71 (accepted). Critical: money, rights, company separation, one migration. The code was read at e5ab68382a: REVISE, six musts (`claude/review-ACCRUE-1-code`). All six and shoulds 1 to 14 are taken; the table below says how.

**A company adds this by** placing the list "Expected and not here" in Customize and saying what counts as regular. **It sees then** what is missing, why it is expected and how much, with one press that drafts the entry. **Without it** nothing is expected, nothing is asked, and there is no list or button.

**RULE ZERO.** Which blocks make this, and can a company build the same? One more source of the shared catalogue, shown by the general list, report or part, and three entries of the step catalogue on its rows. A company places, changes and takes them off itself, by hand or by the assistant's draft (`declareExpected`). No code names a trade, type, supplier or account.

## For the owner: everything new, before anything lands
| What | In plain words |
|---|---|
| Table `platform.expected_words` (0414) | What a company said: months, regularity, smallest amount, accounts, an average cost, what does not come, which entry by hand was it, and that two things are both owed; why and by whom. Only added to. No login reads it directly. |
| Table `platform.expected_takes` (0414) | Which draft was made for which missing thing, by whom, on which form, and since which month anything was still owed then. Same protection. |
| `expected_read`, `expected_say`, `expected_take` | Read, say and take, for the pages' login only. Each asks who it is, the company, and the right to read journals (`ledger_repeat_access`, 0310); the last two also the right to make a journal draft. The first tells two things more since the read: which entries by hand were turned back and when, and the currency the books are mostly kept in. |
| `expected_draft` | **Asked at every Post of a journal:** was this draft made for something missing? It asks no right, and tells the pages' login the rule's name, the month and whether it is the newest; no party, account or amount. |
| Inside only: `expected_lock`, `expected_journal`, `expected_entry`, `expected_gone`, `expected_immutable` | One lock for a company; the type of a journal; the entry a draft became, with the job and marks of its lines; whether a draft is archived; the guard. No login may call them. |
| New logins, roles, rights of a person | None. A robot never stands in these tables as the person. |

- **What is closed in the real sign-in** is the change `declareExpected` (`staff-review-kinds.ts`), so no company can add it. The three buttons themselves are handed over (`composition-root.ts`) and **would work** in a design an installer had put there with such a rule. Income that is missing is shown, and never drafted.
- **Hours:** whoever may see that list reads the average cost of an hour. With one person employed that is their pay. The page says so.

## What it does
- **Three providers of one shape** (`expected-work.ts`, exact, no database): what repeats in the books or in any record type; what was done and not billed (finished work, or a list of hours at one average); what a paper says of its period.
- **Regular** is 6 months looked at, in at least 5 of them, no longer after 2 without it, from 0.00 on: my starting values, which a company changes.
- **What is owed at a month-end** is all that is owed at its last day, less what stands in the books **on that day**. What stays away is carried, a draft for each month-end, each turned back on the day after (0154).
- **Twice is refused:** one lock and one take for a thing at a month-end; the Post asks again inside its own transaction. Who may not read all of it always reads the same neutral words.
- **Rights:** each rule rests on all lists and links it is worked out from and on the journal, whole.

## The six musts, each with its test (PostgreSQL) and a control
| Must | Cure | Test |
|---|---|---|
| 1 A bill taken back later | The books are read day by day: December keeps 432.00 and offers nothing, also at the Post; from the next month-end on it is owed again. The same for finished work | `expected-taken-back`, unit |
| 2 Work changed after its entry | An entry is known by its record alone. Moved earlier or another supplier: one row, no second draft. Moved later, called off, archived: "Twice in this month", why, and the opposite: 0.00 | `expected-corrected` |
| 3 A bill in another currency | No amount without a quantity on both sides: "Look first", no draft, a person says that it was the whole | `expected-corrected`, unit |
| 4 Two counted lists | The list is in the key: 1,200.00 and 900.00, two drafts, 2,100.00 | `expected-lists` |
| 5 An entry by hand | Asked for in all three ways, on a chosen account before the review. "Was it" counts while that entry stands: January 0.00 | `expected-corrected`, `expected-taken-back`, unit |
| 6 A merged supplier | Its bills, words and entries count for the one that stayed; the three lines in `merge-points-at` | `expected-merged` |

**Shoulds.** 1 "Reverse on" must be the day after. 2 "Does not come" stops its draft. 3 The opposite carries job and marks. 4 The row names what it hides, and a person keeps both. 5 A row "Came, look for which month". 6 The average of that month-end or before. 7 "CAD 90.00 more than the entry says". 8, 9 Said in the row. 10 Below. 11 True words at the Post. 12 The links to the order and its supplier are asked. 13 The currency the books are mostly kept in. 14 Above.

## Checks
- **PostgreSQL, on this code:** `expected` 5, `-carry` 6, `-twice` 8, `-done` 6, `-hours` 5, `-customize` 1, and the new `-taken-back` 9, `-corrected` 11, `-lists` 3, `-merged` 4 (each with its frame); `ledger-document-post` 24, `repeating-journals` 15, `books-gaps-journals` 6, `source-rights-everywhere` 2.
- **No database:** both type projects, exit 0. 136 unit and compiler files the change can reach: all green but `link-set-later` (below).
- **Architecture:** all 56 files. Red here and not by this piece: three "matrix pre-lock" and one "matrix lock" need real Docker; "cannot record its lease" is red at e5ab68382a too. Cured on the way: ten parts of a rule that slices 2 and 3 had added stood in no list of what the language covers (`preflight`). `record-names` admits one more read in `expected-read.ts`: the name of the supplier others were merged into, whose list is asked whole.
- **Controls:** 21, each red as declared and restored: one for each must, and the 15 of before.
- **Speed, 10,000 finished jobs,** 9,000 of them billed and posted, 970 rows: 1.0 to 1.1 s for a page. With 10,000 that wait for a bill the list says "too much" in 0.4 to 0.7 s. The books are read back to the oldest month still owed and no longer to the first draft ever made. **10,000 bills, 100,000 posted lines, 400 suppliers, 400 rows: 1.3 to 1.5 s,** slower than the 0.96 to 1.10 s of before, for the books are read day by day now. About 1.0 s of it is the one statement that reads the books, so the design's aim of under 1 second is missed.
- **Not tested:** clicks in a browser; a merge through its own page (the test archives as the merge does, without its questions). Node 22.24.0 here, not 22.22.2.

## Known limits
- Each row has its own buttons; none over ticked rows. No test clicks in a browser: the presses go through the gateway the pages use. Income has no database test.
- One average for all hours. Only monthly rhythms, one company a list, no part of a running month. When a part of a monthly bill is missing it is not seen. A paper of a period that is not posted gives no row.
- Finished work billed whole at a lower price without a quantity leaves a rest at every month-end until a person says "It does not come any more". What is left after a bill in another currency is written by hand.
- An entry by hand for a paper's period or for hours that is never turned back is looked at again at each later month-end; it is not taken off the amount.
- Once a newer draft was made, a bill that settled an old month long before the months that are read, and is taken back then, does not bring that month back.
- A bill posted in the same second as our entry is caught afterwards ("both are in this month"); the Post takes no lock for it.

## For the joiner
0414 is taken on `main`; it only adds, so a new number is enough (its base brings `0412_books_marks`). Reader 297 has to go above `main`'s highest. The check at the Post fills `review` of the one document post. `main` was not merged in: the brief names the base. Red, not ours: `link-set-later` "only the listed doors" (`agent-trail-action.ts` of BOOKS-PROOF-1).

## Test it yourself
Customize, "What is expected": add "Monthly bills" and save the list "Expected and not here". Post a bill of one supplier in six months and none in the last one. Open the list, press "Draft the entry", and post the draft. Post the bill dated this month, and look at the account in both months.
