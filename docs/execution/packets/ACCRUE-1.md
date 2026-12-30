# ACCRUE-1: expected and not here

Status: CODE FINAL
CI tier: pull request

Base: `packet/BOOKS-ASK-1` at 157364665e, merged again at 3c77403a71 (accepted). Critical: money, rights, company separation, one migration. Design read: REVISE at d27c82fc0b (`claude/review-ACCRUE-1-design`); its five musts and its rulings are built.

**A company adds this by** placing the list "Expected and not here" in Customize and saying what counts as regular. **It sees then** what is missing, why it is expected and how much, with one press that drafts the entry. **Without it** nothing is expected, nothing is asked, and there is no list or button.

**RULE ZERO.** Which blocks make this, and can a company build the same? One more source of the shared catalogue, shown by the general list, report or part, and three entries of the step catalogue on its rows. A company places, changes and takes them off itself, by hand or by the assistant's draft (`declareExpected`). No code names a trade, type, supplier or account. No new page, no engine that knows a page.

## For the owner: everything new, before anything lands
| What | In plain words |
|---|---|
| Table `platform.expected_words` (0414) | What a company said: months, regularity, smallest amount, accounts, an average cost, and what does not come, why and by whom. Only added to. No login reads it directly. |
| Table `platform.expected_takes` (0414) | Which draft was made for which missing thing, by whom and on which form. Same protection. |
| `expected_read`, `expected_say`, `expected_take` | Read, say and take, for the pages' login only. Each asks who it is, the company, and the right to read journals (`ledger_repeat_access`, 0310); the last two also the right to make a journal draft. |
| `expected_draft` | **Asked at every Post of a journal:** was this draft made for something missing? It tells the month and no party, account or amount. It finds nothing where the part was not added. |
| Inside only: `expected_lock`, `expected_entry`, `expected_gone`, `expected_immutable` | One lock for a company; the entry a draft became; whether a draft is archived; the guard. No login may call them. |
| Guards that act by themselves | Nobody changes or removes a word or a take. A robot never stands in them as the person (`standing_never_a_person`). |
| New logins, roles, rights of a person | None. |

In the real sign-in the new change and the three buttons stay closed until each has a review of its own. Income that is missing is shown, and never drafted.

## What was built
- **Three providers of one shape**, `expected-work.ts` works all of them out (exact, no database):
  - *What repeats:* the books, by customer or supplier and account; or any record type by its day, also one without money.
  - *What was done:* finished work whose bill has not come, less what live papers that name it bill, in the stages the company chose; and what a list counts (hours), times one average that names nobody, from the day after "paid up to".
  - *What a paper says of its period:* its days by month, where the paper is dated later.
- **Regular** is 6 months looked at, in at least 5 of them, no longer after 2 without it, from 0.00 on. My starting values: a company changes them for all, one party, one account or one thing, with "What is regular here".
- **What is owed at a month-end** is all that is owed at its last day, less what stands in the books by then. What stays away is carried, a draft for each month-end, each turned back on the day after (0154).
- **The row** says why, with every paper behind the amount, lowest and highest. Three buttons: "Draft the entry", "Say what it is" (this month or for good, with name and reason, and back again), "What is regular here". No press takes an amount for the entry.
- **Twice is refused:** one lock and one take for a thing, month and month-end; the second person gets the first one's draft; a form sent again after a lost answer is told what it did. The Post asks again inside its own transaction: the paper came, or is here and not posted, or the draft was made again, or its days were changed: refused in words. Who may not read all of it always reads the same neutral words. The paper is posted after our entry in the same month: the row says so, and one press drafts the opposite.
- **Goods never count again:** a paper with a line on an account of goods, a type that moves stock, and lines spread over months are left out.
- **Rights:** each rule rests on all lists it is worked out from and on the journal, whole. Who misses one gets no row of it, and the list says that it is a part.

## Done when, and the test of each
| Point | Test (PostgreSQL unless said) |
|---|---|
| 410.00 from six bills; bill of 432.00 later leaves 22.00; two people at one moment, one draft | `expected` |
| Missing twice: 410.00 in each month; archived and made again; by hand and goods left out; a report without money; without one list, each in turn | `expected-carry` |
| Came before the Post, unposted, neutral words, opposite, by hand, once and for good, a form sent again, the company's numbers | `expected-twice` |
| 12 hours at 95.00: 1,140.00; billed in part: 665.00; planned or called off: nothing; a paper of three months; two providers, one row; another company | `expected-done` |
| Hours: 1,200.00 and not 2,400.00; who may not see the time; paid later | `expected-hours` |
| Added in Customize and taken off again in a running company | `expected-customize` |
| The arithmetic; the change and its refusals (no database) | `expected-work` (13), `declare-expected-customize` (6) |

## Checks
- **PostgreSQL, on the final code:** the six files above; `source-rights-everywhere` 2, `ledger-document-post`, `repeating-journals`, `books-gaps-journals`. `ledger-cost-objects` and `source-report-books` ran at slice 1.
- **No database:** both type projects, exit 0. `step-buttons`, `design-writes`, `engine-one-list-away`, `customization`, `customization-upgrade`, `company-rule`, `line-host`, `staff-review-kinds`, `change-kind-ids`, `engine-sources`, `customization-ai-draft-slice2`. Of 79 unit files the change can reach, the other green ones ran on slice 3 and not again.
- **Architecture:** ten files, 182 of 186. The four red ones start real Docker containers, which this machine has not (`repository-hygiene`, three "matrix" and one "matrix lock"). Fourteen other files ran at slice 1.
- **Controls:** 15, each red as declared and restored; `check-expected-red` OK. `check-records` names nothing of this packet.
- **Speed:** 10,000 papers, 100,012 posted lines, 400 parties: 0.96 to 1.10 s for a page. The design aimed at under 1 second: at the edge, not safely under. Nearly all of it is the one read of the books.
- Node 22.24.0 here, not 22.22.2.

## Found and cured while building
Unposted bills did not stop our entry (a supplier's charge is a debit). Work only planned or called off was owed (its stage was not read). A person without the journal got an error instead of "a part is kept back". Pay of January took December's cost away.

## Known limits
- Each row has its own buttons; there are none over ticked rows. No test clicks through the pages in a browser: the presses are tested through the same gateway the pages use.
- A job or another mark on the draft is left empty, and the review says so. One average for all hours. Only monthly rhythms, one company a list, no part of a running month. When a part of a monthly bill is missing it is not seen. A paper of a period that is not posted gives no row.
- A bill posted in the same second as our entry is caught afterwards ("both are in this month"); the Post takes no lock for it.
- Numbers to give at the join: migration 0414 (`main` has other files under 0414 and 0415 by now) and reader 297. The brief's 0443 is refused by the loader, which allows no gap.
- `main` was not merged in: the brief names the base.
- Red, not ours: `link-set-later` "only the listed doors": `agent-trail-action.ts` of BOOKS-PROOF-1 is not on its list.

## Test it yourself
Customize, "What is expected": add "Monthly bills" and save the list "Expected and not here". Post a bill of one supplier in six months and none in the last one. Open the list, press "Draft the entry", and post the draft. Post the bill dated this month, and look at the account in both months.
