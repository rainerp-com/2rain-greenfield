# ACCRUE-1: expected and not here

Status: CODE FINAL
CI tier: pull request

Base: `packet/BOOKS-ASK-1` at 3c77403a71 (accepted). Critical: money, rights, company separation, one migration. Read at e5ab68382a (six musts) and at dc600cd252 (`claude/review-ACCRUE-1-code-2`: one must, four shoulds). All are taken; how stands below.

**To rule on: the order says two things that do not meet.** What stood is taken off, and the example (620.00 taken back, 650.00 entered) has no row for December. 650.00 less 620.00 is 30.00. I kept the rule: the row says "Not here 30.00". Posted, December holds 650.00 and January 0.00; not posted, 620.00 and 30.00. With the rule's own "Only from this amount on" at 50.00 there is no row. Both are tested. Leaving the rest out always would also hide 588.00 where 62.00 was typed for 650.00.

**A company adds this by** placing the list "Expected and not here" in Customize and saying what counts as regular. **It sees then** what is missing, why it is expected and how much, with one press that drafts the entry. **Without it** nothing is expected, nothing is asked, and there is no list or button.

**RULE ZERO.** Which blocks make this, and can a company build the same? One more source of the shared catalogue, shown by the general list, report or part, and three entries of the step catalogue on its rows. A company places, changes and takes them off itself, by hand or by the assistant's draft (`declareNoBillYet`). No code names a trade, type, supplier or account.

## For the owner: everything new, before anything lands
| What | In plain words |
|---|---|
| Table `platform.no_bill_yet_words` (0414) | What a company said: months, regularity, smallest amount, accounts, an average cost, what does not come, which entry by hand was it, and that two things are both owed; why and by whom. Only added to. No login reads it directly. |
| Table `platform.no_bill_yet_takes` (0414) | Which draft was made for which missing thing, by whom, on which form, and since which month anything was still owed then. Same protection. |
| `no_bill_yet_read`, `no_bill_yet_say`, `no_bill_yet_take` | Read, say and take, for the pages' login only. Each asks who it is, the company, and the right to read journals (`ledger_repeat_access`, 0310); the last two also the right to make a journal draft. The first tells two things more since the read: which entries by hand were turned back and when, and the currency the books are mostly kept in. |
| `no_bill_yet_draft` | **Asked at every Post of a journal:** was this draft made for something missing? It asks no right, and tells the pages' login the rule's name, the month and whether it is the newest; no party, account or amount. |
| Inside only: `no_bill_yet_lock`, `no_bill_yet_journal`, `no_bill_yet_entry`, `no_bill_yet_gone`, `no_bill_yet_immutable` | One lock for a company; the type of a journal; the entry a draft became, with the job and marks of its lines; whether a draft is archived; the guard. No login may call them. |
| New logins, roles, rights of a person | None. A robot never stands in these tables as the person. |

- **What is closed in the real sign-in** is the change `declareNoBillYet` (`staff-review-kinds.ts`), so no company can add it. The three buttons themselves are handed over (`composition-root.ts`) and **would work** in a design an installer had put there with such a rule. Income that is missing is shown, and never drafted.
- **Hours:** whoever may see that list reads the average cost of an hour. With one person employed that is their pay. The page says so.

## What it does
- **Three providers of one shape** (`no-bill-yet-work.ts`, exact, no database): what repeats in the books or in any record type; what was done and not billed (finished work, or a list of hours at one average); what a paper says of its period.
- **Regular** is 6 months looked at, in at least 5 of them, no longer after 2 without it, from 0.00 on: my starting values, which a company changes.
- **What is owed at a month-end** is all that is owed at its last day, less what stands in the books **on that day**. What stays away is carried, a draft for each month-end, each turned back on the day after (0154).
- **Twice is refused:** one lock and one take for a thing at a month-end; the Post asks again inside its own transaction. Who may not read all of it always reads the same neutral words.
- **Rights:** each rule rests on all lists and links it is worked out from and on the journal, whole.

## The second read
- **The must.** At a month-end, a bill of the same party, account and currency for the same days that stood there and was taken back since is taken off what the new one owes, never below 0.00; the row names it. Two old ones, two new ones, or days that overlap in part: "Look first", each named with its amount, nothing drafted. Where the old one did not stand, nothing changes. Tests: `no-bill-yet-taken-back` (five), `no-bill-yet-done`, unit. Control `ac1-entered-again`: 1,270.00.
- **Has another rule the same hole?** (Read in the code, not run.) *Finished work:* not while both bills name the same record. Yes where the first bill did not name the work, or the work itself was archived and entered again: the month then holds the old bill and is offered the work once more. *Hours:* yes where the record that says "paid up to" is archived or called off later and entered again: its hours count as unpaid at the month-end before. A person can say "Paid up to" for that month-end. **Neither is cured here; both need an order.**
- **Shoulds.** 1 "It does not come any more" counts from the month-end it was said at, for finished work too, and "does not come for" is that month-end alone; the review says so. 2 A bill booked before the months that are read and taken back since is no credit, and stood until then, in all three ways. 3 The drafts of every rule are known as ours, whichever rules are asked. 4 Control `ac1-lost-row`.

## The six musts of the first read, each with its test (PostgreSQL) and a control
| Must | Cure | Test |
|---|---|---|
| 1 A bill taken back later | The books are read day by day (for a paper that says its days: above). December keeps 432.00 and offers nothing, also at the Post; from the next month-end on it is owed again. The same for finished work | `no-bill-yet-taken-back`, unit |
| 2 Work changed after its entry | An entry is known by its record alone. Moved earlier or another supplier: one row, no second draft. Moved later, called off, archived: "Twice in this month", why, and the opposite: 0.00 | `no-bill-yet-corrected` |
| 3 A bill in another currency | No amount without a quantity on both sides: "Look first", no draft, a person says that it was the whole | `no-bill-yet-corrected`, unit |
| 4 Two counted lists | The list is in the key: 1,200.00 and 900.00, two drafts, 2,100.00 | `no-bill-yet-lists` |
| 5 An entry by hand | Asked for in all three ways, on a chosen account before the review. "Was it" counts while that entry stands: January 0.00 | `no-bill-yet-corrected`, `no-bill-yet-taken-back`, unit |
| 6 A merged supplier | Its bills, words and entries count for the one that stayed; the three lines in `merge-points-at` | `no-bill-yet-merged` |

**Shoulds.** 1 "Reverse on" must be the day after. 2 "Does not come" stops its draft. 3 The opposite carries job and marks. 4 The row names what it hides, and a person keeps both. 5 A row "Came, look for which month". 6 The average of that month-end or before. 7 "CAD 90.00 more than the entry says". 8, 9 Said in the row. 10 Below. 11 True words at the Post. 12 The links to the order and its supplier are asked. 13 The currency the books are mostly kept in. 14 Above.

## Checks
- **PostgreSQL, on this code:** `no-bill-yet` 5, `-carry` 6, `-twice` 8, `-done` 7, `-hours` 5, `-lists` 3, `-merged` 4, `-taken-back` 14, `-corrected` 13 (each with its frame), all green. Not run again, for nothing they read has changed: `-customize`, `ledger-document-post`, `repeating-journals`, `books-gaps-journals`, `source-rights-everywhere`.
- **No database:** both type projects, exit 0; lint and format of the files touched. The 34 unit files that name this engine, its rules or the catalogues it stands in: green but `link-set-later` (below).
- **Architecture:** all files, 548 tests. Red here and not by this piece: three "matrix pre-lock" and one "matrix lock" need real Docker, and two "cannot record its lease" (one was red at e5ab68382a). Six more asked for Docker; run again with the stand-in for it, they are green.
- **Controls:** 26. Red as declared and restored on this code: the five new ones and the 11 whose code or tests were touched. The other ten were red at dc600cd252; each still names its text once.
- **Speed, 10,000 finished jobs,** 9,000 of them billed and posted, 970 rows: 1.0 to 1.1 s for a page. With 10,000 that wait for a bill the list says "too much" in 0.4 to 0.7 s. The books are read back to the oldest month still owed and no longer to the first draft ever made. **10,000 bills, 100,000 posted lines, 400 suppliers, 400 rows: 1.3 to 1.5 s,** slower than the 0.96 to 1.10 s of before, for the books are read day by day now. About 1.0 s of it is the one statement that reads the books, so the design's aim of under 1 second is missed. Those two were measured at dc600cd252; the changed statement alone takes as long as the old one on 100,000 lines (0.4 to 0.6 s each).
- **Not tested:** clicks in a browser; a merge through its own page (the test archives as the merge does, without its questions). Node 22.24.0 here, not 22.22.2.

## Known limits
- A bill that was taken back and said no days, or another supplier, account or currency, is not seen beside the new one. An entry drafted for the old bill at an earlier month-end says "Twice in this month"; until its opposite is posted, the new bill is offered beside it.
- Each row has its own buttons; none over ticked rows. No test clicks in a browser: the presses go through the gateway the pages use. Income has no database test.
- One average for all hours. Only monthly rhythms, one company a list, no part of a running month. When a part of a monthly bill is missing it is not seen. A paper of a period that is not posted gives no row.
- Finished work billed whole at a lower price without a quantity leaves a rest at every month-end until a person says "It does not come any more". What is left after a bill in another currency is written by hand.
- An entry by hand for a paper's period or for hours that is never turned back is looked at again at each later month-end; it is not taken off the amount.
- Once a newer draft was made, a bill that settled an old month long before the months that are read, and is taken back then, does not bring that month back.
- A bill posted in the same second as our entry is caught afterwards ("both are in this month"); the Post takes no lock for it.

## For the joiner
The tests 867 to 870 are taken on `main`, and other open branches go to 879: new numbers in `package.json`, `scripts/run-matrix.sh`, `.github/workflows/ci.yml` and the first line of each file. 0414 is taken on `main`; it only adds, so a new number is enough (its base brings `0412_books_marks`). Reader 297 has to go above `main`'s highest. The check at the Post fills `review` of the one document post. `main` was not merged in: the brief names the base. Red, not ours: `link-set-later` "only the listed doors" (`agent-trail-action.ts` of BOOKS-PROOF-1).

## Test it yourself
Customize, "What is expected": add "Monthly bills" and save the list "Expected and not here". Post a bill of one supplier in six months and none in the last one. Open the list, press "Draft the entry", and post the draft. Post the bill dated this month, and look at the account in both months.
