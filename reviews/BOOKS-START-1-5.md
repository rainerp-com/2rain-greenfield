Verdict: REVISE
7f7b58599650b8bacac463b908718c236190f712

Read with git only, the difference since `dfbbec0069` in two parts: the merge `c05f752e56` against both parents, and the cures after it. Nothing was run. RULE ZERO holds: the runner still knows no set, type or page by name; what is new is asked of the engines (`staysUnder`).

The merge is clean. Must 2 and the four shoulds of the last read are cured, and must 1 is cured for the cases it named. But its cure holds too much in one kind of list, and the owner is told less than one function gives. Both are small.

## Musts

### 1. Entries that the set itself brought in count as the company's own
**Place.** `ledger_start_rests(company, going, false)` in 0466 passes NULL for `going`, and `ledger_start_held` then holds on any entry that is not an opening. Its first condition never looks at `going`. `staysUnder` hands `goes.records` over, and the function drops them.

**How it is reached.** Five acts may bring a list under a set (`declare-ready-set-customize.test.ts` names them). One is `postJournal`, "Post it with its lines", whose ready page is "Entries from a file". Those entries are `manual` in the ledger, not `opening` (`books-in-entries.test.ts` finds them so). "New set" offers the act to every company.

**Case.** First day set by hand. A made-up set with one list, "Entries from a file", brings in two entries. Nobody books anything else. "Take it back" is a 422: "In the books stands what does not go with this: journal entry 1 …, 2 …. This company has booked something of its own beside what was brought in here". Both entries are the set's own, so the sentence is untrue, and such a set can never go back. At `dfbbec0069` it could: nothing asked there. The last read asked for "what is not of this run".

**Cure.** Where the day stays, leave out the entries, and their exact opposites, of records that this run brought in. Two things to mind:
- `goes.records` holds only the lists that still stand. With entries and balances in one set, the entries go back first; at the next step they and their opposites are no longer in `going` and would hold the balances halfway. So go by every list of this run, also one that went back already.
- Where the set takes its own first day back, entries of such a list keep that day for good, as before. That is the ledger's own rule. Only the sentence should not call them the company's own.

**Tests, with a control.** A made-up set with a list of entries alone: it goes back whole. Entries and balances together: both go. The same with an own invoice of 99.99: 422, and only the invoice is named.

### 2. More people may ask than the owner is told
**Place.** `ledger_start_rests`, the second way in: a job of this person in this company with `start_key IS NOT NULL`, `undo_of IS NULL`, `done>0`. The record ("FOR THE OWNER") and the comment in 0466 say: "a person who brought a list of a set into that company".

**What it is.** `bulk_job_turn` (0424) writes `start_key` for every job that is begun: any file from its own page, any change to ticked rows. So whoever once changed a few records together there may ask the function whether the company has booked something of its own. It is one yes or no, without number or day, and the app asks it only from the page of sets, which is closed. But it is a right in the database, and the owner is asked to say yes to a narrower one.

**Cure.** Ask that the key is one of a step with a list in a version of a set of this company (`ready_set_versions.plan`), as `ready_set_list_waits` does. Then the record is true as it stands. The rule of must 1 needs the same join.

**Test, with a control.** A person without the right to set up the books, with a finished job of their own that belongs to no set: refused with `ledger.unavailable`.

## Shoulds
1. **A list of which all was there already.** It counts as done with `done = 0`. A person who may not set up the books and has only such a list gets `ledger.unavailable` from the new question, and `notNow` throws it on: a fault in place of a sentence. By reading, not played. With the join of must 2, `done>0` can go.
2. **The owner's point 3** still says that the guard lets "no new yes" in; it now also refuses "Put this away". And the robot guard it names stands in 0454 now, not in this branch, as the first section says. One sentence.

## 1. The cures
- **Must 1 of the last read.** Asked before the yes and again before each step, whether or not the first day is a step of the set; asked once only, because `asked` leaves out what `stays` asked already. With an own entry all lists stay, and the page names it. Openings brought in by hand hold nothing where the day stays; the record says so. The answers `ledger_set_books_start` gives are unchanged: it passes `'{}'`, never NULL.
- **Must 2.** Point 2 of the owner's list and the comment in 0466 now say both phrases, and that the currency of the books is told.
- **Should 1.** "Put this away" is refused by the page and by the trigger; tested on both.
- **Should 2.** The sentence stands above the button when all that is left stays. No test; the record says so.
- **Should 3.** The refusal names who can stop the list.
- **Should 4.** A begun statement under a set with lists: 422, nothing goes, tested and in a control.
- **Controls.** The four new ones name live text, and what they turn red fits their claims, by reading.

## 2. The merge
- Compared file by file. What only one side changed is that side's text, except the files that had to move: our migration, now 0466, and the suite numbers of six tests. Files that both changed without a conflict are exactly what git joins.
- Conflicts: the lists (ci, package.json, run-matrix, controls, words) hold both sides. The imports of `serving-gateways.ts` and `composed-application-runtime.ts` are both sides. The snapshot and the pins took 301's text in the merge and were made anew after it.
- 0452 to 0454 are 0443 to 0445 to the letter, but for the four robot guards that 301 added to 0454. Ours are gone from 0466, and that is all that differs there from the old 0446.
- Nothing from 0455 to 0465 restates `ledger_set_books_start`, `ready_set_step_done` or `opening_bills_read`.
- Suites 900 to 933 stand once each in ci.yml.

## For the owner
From the migration to the list: for a login one function, `ledger_start_rests`, which reads. Changed and live: `ledger_set_books_start` (same answers) and `opening_bills_read` (tells the currency too). Inside only: `ledger_start_held`, `ready_set_list_done`, `ready_set_list_waits`, `ready_set_step_done`. No table, role or login. All are in the record; it is complete once must 2 is cured, in the code or in the sentence.

## For the joiner
Not to be joined yet. 0466 has to stay behind whatever states the three functions named under the merge.

## What I could not check
Nothing was run. That tests are green and controls red is the record's word. The cases of both musts are followed through the code, not played.
