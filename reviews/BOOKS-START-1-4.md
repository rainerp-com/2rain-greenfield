Verdict: REVISE
dfbbec0069f810e38a67c0cd8116854fc543e2c3

Read with git only, the difference since `e58c827509` in its three parts: the cures to `06292362c1`, the merge `12e6945160` against both parents, and what came after it. Nothing was run. RULE ZERO holds: the runner, the lists and the page still know no set, type or page by name; what is new is asked of the engines (`stays`, `restsOn`, `notBeside`, `holdsAll`).

The cures hold, and the merge lost nothing that I found. Two things are left: one way round must 1, and one line of the owner's list.

## Musts

### 1. An entry of the company itself holds nothing back when the first day was not set by the set
**Place.** `packages/postgres-provider/src/ready-set-run.ts`, `backOverLists`: it goes only through `run.standing`. The question whether something of the company's own stands (`ledger_start_rests`) is asked by one engine alone, that of `setBooksStart`, and so only if that step was done by this run. The lists themselves do not ask it: `whole.stays` of the balances and old months hears `already`, `closed`, `matched`, `months` (`ledger_opening_back_plan`, 0444), and that of the papers a closed day and a payment on one of them.

**How it is reached.** "Set books start" is a live button. A company that pressed it and then opens "Start the books" is refused at "First day" and can untick it on that very page (`LEFT_OUT`); the rest goes on. A set of a company's own that has only lists ("New set", act "openBooks") has no such step from the beginning.

**Case.** First day by hand, 15 January. The set, with "First day" unticked, brings bank 5,000.00. The company issues its first invoice, 99.99. "Take it back": the review is 200, nothing is blocked, and after the yes the 5,000.00 is reversed under the invoice. That is case A of the last read. The order says: own entries are asked before the yes AND before the first step, and if anything must stay, nothing goes. The record says the same in its table.

**Cure.** Where a list that posts goes back, ask the books for what is not of this run, whether or not the first day is among its steps, at both places (before the yes, before each thing goes), by the same inside function. Two things to mind: `ledger_start_rests` wants the right to set up the books, which a set without that step does not ask, so its answer must not become a refusal nobody understands; and papers or balances that were brought in by hand before the set are openings, not entries of the company, so say in the record whether they hold it. A single list can still go back on its own page.

**Tests, each with a control.** The first day set by hand, "First day" unticked, 5,000.00, an own invoice of 99.99: 422 before the yes, all figures as before. The same invoice between the yes and the first step: nothing went. A made-up set that has lists only: the same.

### 2. The owner's list leaves out one change of a live read
**Place.** Record, "FOR THE OWNER, what needs your yes before the join", point 2: `opening_bills_read` "(one phrase)", "For a company with books the answer is the same". Since the merge, 0446 changes two phrases, and for a company with books the answer now also holds `home`, the currency its books are kept in. The section on the merge says so in passing; neither list for the owner does, and the comment in 0446 says "the answer is the same as before" just before it names the second phrase. This read is live from the day of the join.

**Cure.** Put it into the owner's list in a sentence, for example: "The page of old open bills is also told which currency the books are kept in; whoever may bring old bills in there can learn it." Correct point 2 and the comment. No code.

## Shoulds
1. **"Put this away" over a list that is still coming in.** `list_waits` looks at `agreed` and `back`, not at `away`; `putAway` does not ask `notNowFor`. A running list does not count as done, so in a set whose first step is a list the database lets the run be put away, and the page says "Nothing of it is done" while the worker books the rows. Take `away` into the trigger and ask in `putAway`. One test.
2. **"Yes, leave these as they are" halfway.** If the balances went and then an own entry holds the rest, this yes ends the run. After it "Put back what was taken back" is gone, and the 5,000.00 can only be brought in again by hand. The page does not say so. One sentence above that button.
3. **Somebody else's list under way.** The second person is told to press "Go on" or to stop it on its own page; they can do neither. An owner can stop it (`bulk_job_company_stop`). Say that.
4. The record says that a begun statement and stock that moved were not tried under a set with lists. By reading, the first day asks both; one case for the statement would go well with must 1.

## 1. The cures
- **Must 1 of the last read:** cured where the set did the first day. Before the yes and before each piece the runner asks every list and the first day; one that has to stay blocks all, with its reason. `ledger_start_held` holds the conditions of 0445 word for word and in their order; with nothing going (`'{}'`) it gives the act the answers it gave before, and it is asked after the row of the company is locked. A payment, a closed month, another person's list and an own invoice have tests; the invoice between the yes and the first step too.
- **"What is missing" is put back** by a step of its own. What is in already is taken off what comes, so papers and balances are compared rightly; both parts go back with the set.
- **Must 2:** cured. The day stands in the review and in what was agreed, and is compared before the list is read and again just before its job begins.
- **Shoulds 1 to 5:** cured, with tests; 1, 2, 4 and 5 without a control, which the record shows.

## 2. The merge
- 0443, 0444 and 0445 are those of 7d7ed48c22, unchanged; ours is only 0446, and it comes after them.
- `file-import-jobs.ts`: this branch's one reading of a file with the `whose` line of 299. `placed-things.ts`: the cure once, this branch's, beside `known` and `askedSources`. The other conflicts are both sides, or 299's text where this branch had none of its own.
- **Names.** Sets now look them up with the codes of partners, and `whose` is in the mark. The same was missing in 299 for every list whose rows have lines or a step; `byPartners` cures it with the same function, and again at the yes. A name that may be made is no question there: lists with lines or a step never make one.
- **USD.** Balances and old months, given or typed, are refused before the yes; papers too, with the way to go. On their own page the rate of each paper stands before the yes. Tested for typed and given balances, papers and the rate; old months go through the same code and have no case.

## 3. After the merge
- The four triggers of 0245 on the tables of the sets are right, and `ready_set_go` on the list of the robot test fits: it refuses a robot itself, tested in `ready-set-people`.
- `apart` in `staff-kind-fields.json`: it only says how a sum of a report is told. Fine.
- The two controls of joined batches follow the text; their claims are the same and what they turn red still fits them, by reading.
- `addAiLimit` and `liftAiLimit` go from a list of exceptions because 299 took those acts out. Nothing is weaker.

## For the owner
Complete once must 2 is in. New for a login is one function, `ledger_start_rests`, which reads; it stays closed with the page of sets. No table, right, role or login. The cure of must 1 may add to it: then it belongs in the list.

## For the joiner
Not to be joined yet. `ledger_set_books_start`, `ready_set_step_done` and two phrases of `opening_bills_read` are said last in 0446: whoever says one of them after it has to start from there. The reds that 299 brings are on the board (`finding-red-inside-299`); I did not look into them.

## What I could not check
Nothing was run. That the controls turn red, and that the tests are green, is the record's word. The case of must 1 is followed through the code, not played. Of the generated files (CI, snapshots, pins) I looked only at what differs from 7d7ed48c22: the functions, rights and triggers in the snapshot, and the three new shards in ci.yml, package.json and run-matrix.
