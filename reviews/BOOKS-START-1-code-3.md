Verdict: REVISE
e58c8275094981b24576050cf3931bd6975f14cc

Read with git only: slice 3, `9172ed9a81..e58c827509`, without what the merge `d960b1494c` brought from BOOKS-IN-1B. Nothing was run. RULE ZERO holds: the runner, the lists and the page know no set, type or page by name; the words about books stand in the starters.

What comes in is sound but for one gap about the day. The way back is not: it begins although it cannot end.

## Musts

### 1. "Take it back" takes the opening balances out from under books that are in use, and can lose an open bill
**Place.** `packages/postgres-provider/src/ready-set-run.ts`, `backOverLists` (1202): behind a list, the first day goes into the plan untried, with an empty mark and "The lists go first, and this is read again when its turn comes." `packages/postgres-provider/src/file-import-jobs.ts`, `standsNow` (4122): it counts, and asks only the engine's `holds`; `openBooks` has none, and that of `carryIn` tells of balances, not of payments. The ledger's own way back of balances refuses only `already`, `closed`, `matched` and `months` (0413, 282 to 284). So nothing asks whether the company has entries of its own.

**Case A.** The set brought in bank 5,000.00 against owner 5,000.00 on 31 December. On 10 January the company issues its first invoice, 99.99, and books 4.50 of bank costs. Somebody presses "Take it back". The page says that balances, first day and accounts go. After the yes the 5,000.00 is reversed; then the first day is refused, because the invoice stands. The bank in the books is 5,000.00 short from then on. "Put back what was taken back" can mend this one, if somebody presses it.

**Case B.** Opening bills INV-71 of 1,200.00 and INV-82 of 300.00; INV-71 was paid on 10 January. After the yes the balances go, INV-82 is voided, INV-71 stays ("A payment or credit is applied to this"). "Put back" does not bring INV-82 again: `ready_set_list_done` (0415) counts the papers as done, since their job did something and was not taken back whole. The balances come back without it: 300.00 that a customer owes is gone. With typed balances the rest on "opening balances" is worked out anew without a word; with a list of balances it is refused and the set is stuck.

**Against the order.** The brief: "A yes can be undone as a whole until the first entry of the company itself." The record says the same (lines 238 and 240: possible until the first entry the start did not make, then it says which one). Without lists, slice 2 keeps to it: it is told before the yes and nothing goes.

**Cure.** Before the yes, and once more before the first thing goes:
- ask what `ledger_set_books_start` asks: does an entry stand that is no opening? One inside function, used by both, so that they cannot part;
- ask of each list whether every record can go: a paper with a payment, a matched bank line, a closed month.

If anything has to stay, nothing goes, and the page names what and why. A single list can still be taken back on its own page. A list that was taken back in part counts as that, so that "Put back" brings what is missing.

**Tests, each with a control.** An own invoice of 99.99 after the start: refused before the yes, all figures as before. A payment on one of two opening bills: the same. An own entry between the yes and the first step: nothing went. `ready-set-lists-edges`, "back: the first that has to stay stops it", asserts today's behaviour at its end (lists gone, first day stays; there with an opening paper brought in by hand); it changes with this.

### 2. The first day may move between the yes and the balances, and they are booked on a day nobody agreed to
**Place.** `packages/postgres-provider/src/file-import-lists.ts`: the mark in `foresee` (458) holds the kind, the file, headers, choices, currencies, way and rows, not the day. `bring` (673 and after) compares that mark, the count and the sums. The review of the list does not say the day either.

**Case.** The yes says first day 1 April and bank 5,000.00, so 31 March. First day and accounts are done, then the browser is closed. Somebody moves the first day to 1 May with "Set the day the books start": allowed, since nothing is booked. "Go on" books the 5,000.00 on 30 April. Nobody is told, and the set still says "First day 1 April", done. Papers go the same way. Old months refuse.

**Cure.** Put the day before the books start into the mark and into what the list says, and compare it at its turn: "The books start on another day than was agreed. Read what is left again." One test, one control.

It is rare and it can be taken back, but it is silent and it is the date of all opening money.

## Shoulds
1. **Old months are agreed to without their notes.** They are read before the yes without being turned into months, so "The list begins with June: all that stood at its end goes into that month", quiet months and a month that is not booked are heard only afterwards. Say them before the yes.
2. **A list that came in only in part** (7 of 12 months) as the last step says so once. After loading the page again it says that all is done. Keep the note.
3. **"Change what is left" while a list is under way** begins a second job. Nothing comes in twice, but "Take it back" then covers only the second job; what the first brought stays, and only the first day's refusal shows it.
4. **Tests that are missing:** putting back a set with lists; a second person who takes back another's list (it stays: "Only the person who brought this list in").
5. The job to take back is looked for among a person's last 100 jobs. After 100 more it is not found. Ask by its key.

## Answers

**1. To the cent what was read?** Yes, but for the day (must 2).
- Typed 5,000.00 is the list when no file is given; if there is one, the file wins and each difference is shown before the yes. An account no list names is shown as a row.
- At its turn the list is read again and held against the mark, the count and the sums; the ledger compares once more under its lock. The test: bank 5,000.00, papers 1,500.00 and 450.00, 5,730.00 on "opening balances", as told.
- A changed list stops. An account that was switched off is refused; a new name changes nothing in the booking.
- Two presses, or a stop in the middle: one job under one key, begun in the transaction that lets the step through. Tested.

**2. Taking back.** Order and opposites are right: old months, balances, papers, first day, accounts. A closed month or a matched bank line stops it at the balances, before anything went. A payment on an opening bill or an own entry does not: must 1. Begun again over accounts that stayed: an account is passed over only with the same number, name, kind and in use; otherwise the refusal of its own act stands, so none is renamed. Balances cannot stand twice: the ledger refuses a second opening in a currency. Papers that were voided come in anew.

**3. Who may.** The right of each step, and of the page of each list, is asked before anything is told; whoever lacks one hears which page, no figure. Whoever is kept to their own journals gets none of it (`wholeQueryIds`). Another company gets "not found". A second person sees the name of a list, not its rows, and gives it again. The database asks the rights of the version itself. All tested but the last list of should 4.

**4. Closed?** Yes. `declareReadySet` and `declareFileImport` wait for their own review (`STAFF_KINDS_AFTER_OWN_REVIEW`); the page of sets is wired only in the demo, not in the real sign-in; a step on a row is closed in the program and, from batch 294 on, in the database. Live from the first day by slice 3 is only one read, `opening_bills_read`. Two inside functions of the sets are new or said anew (`ready_set_list_done`, `ready_set_step_done`); nobody reaches them without a set. No new right, role, login or table. The four points: under "For the owner".

**5. Tests and controls.** The tests stand on a made-up set over a made-up business with its own pages and types. The five controls name reasons that fit, by reading; cases that fall only as a consequence are listed as such. None covers must 1 or must 2.

**The two merges lost nothing.** `9172ed9a81`: git joins both sides, 0408 became 0414 without a changed letter, and the act on rows is called `putAccounts` everywhere, because `putAccount` is the button. `d960b1494c`: 0412, 0413, `old-books-step.ts` and `file-rows.ts` are those of 2022dd7b20; in `file-import-jobs.ts` the order of the months (`inOrder`, `wave`, `goTogether`) was carried over; the old sentence for `ledger.booksStartLocked` was rightly dropped for `FIRST_DAY_STAYS`.

## For the joiner
Looked at with `git merge-tree`: 299 at cf8c30fab1, 301 at 86b755dc32. **301 does not hold the end of 299 yet; that goes in first.** The cures of this review will move the lines.

**Conflicts.** Against 299 there are 27. Against 301 the same, without `books-start-source.ts`, `ready-set.ts`, `ready-set-run.ts`, `ready-set-screen.ts` and `placed-things.test.ts`; these come once 299's end is in.

| Where | What to do |
|---|---|
| Migrations 0412, 0413, 0414 | They are 0443, 0444, 0445 in 299, with later cures. **299's text wins whole**; drop the three of this branch. git sees a double renaming of `ready_sets.sql`. |
| Migration 0415 | The only new one: next free number, after 0452 in 301. It must come after 0444 and 0445: it says `ready_set_step_done` last, and changes one phrase of `opening_bills_read`. The phrase stands there still; the comments name old numbers. |
| `ready-set-run.ts` | Both: `step.act as StepEngineKind` and 299's `{ filled: true, search: {}, settled: true }`, in both places. |
| `ready-set.ts` | Both: `pickablesOf` and `pickedIn`, and `LIST_SAID`. In `answersKept` both the pick by name and the loop over the lists. |
| `ready-set-screen.ts`, `serving-gateways.ts`, composition root | Both sides (`ASK_SEARCH` and `drop:`; `filesOfButtons` and `fileLists` in one `made`; `queryPolicyNarrowing` and `filePages`). |
| `file-import-jobs.ts` | This branch's `readThrough` and `plan`; put 299's line for `whose` into `descriptionOf` by hand. |
| `books-start-source.ts` | The same line on both; this branch's text, once. |
| `placed-things.ts` | No conflict, but look: git keeps the cure **twice**, once by the pages that stand ("does its act without a button") and once after it (`closingTypes`). They ask differently. BATCH-299 says this branch's text of it; keep 299's `known` and `askedSources` and drop the second. |
| `step-catalog.ts`, `composed-application-runtime.ts` | Imports only: both. |
| ci.yml, package.json, run-matrix.sh, snapshot, manifests, pins, reachability, part seconds | Make anew, do not merge. `act-savepoints.test.ts` of 299 counts each savepoint: look whether slice 3 adds one. |

No other function is said whole by both.

**What git joins silently wrong**
1. **Names.** The lists ask for unknown names with `nameNow`; 299 finds links with `linkNamed`, also by a partner's own codes (`whose`). A name known only by such a code is refused before the yes, or means another record. Use the same function, and put `whose` into the mark.
2. **Balances in another currency.** 299 refuses them (`notHome`); slice 3 does not know it. The set offers CAD, USD and EUR. A list of 5,000.00 USD for books in CAD is agreed to and refused only at its turn, after first day, accounts and papers are in. Ask `home` in `foresee` and in what is typed, and refuse before the yes.
3. **Papers in another currency.** 299 books an open bill of 1,000.00 USD at its worth at home, say 1,370.00 CAD. `heldAgainst` counts by currency and finds nothing in CAD to hold against. It must count the worth at home, or say before the yes that these papers are not in the comparison.
4. **The rate.** `carryIn` in 299 holds the yes to the rate, but marks its sentence not as a rate (`rate: true` stands only at the journal's Post), so a list does not show it; and `bring` begins the job without showing any rate. Money would be booked at a rate nobody read. Say the rate before the yes and put it into the mark, or refuse papers in another currency inside a set until then. Points 2 to 4 each want a test.

## For the owner
The four points of slice 3, one sentence each:
1. The ledger also takes entries dated before the books start, only for old months brought in from a list, and each stands with its exact opposite, so that no figure since the start moves; with the reads and checks listed in `BOOKS-IN-1.md` and the three changes of slice 2, that is all that changes in the live ledger.
2. One read that is live today, the page for old open bills, no longer fails for a company that has no books yet; for everybody else its answer is the same.
3. One yes covers whole lists: a person reads the rows and the sums, says yes once, and the lists come in one after another, with the rights and checks of their own pages and no new right.
4. "Books for a small shop" gets a new part, "Old books", with three pages for files (accounts, balances, old months); who does not take it has none, and in the real sign-in all of it stays closed.

The three changes of slice 2, to the same yes: the first day may still move once openings were brought in and wholly taken back; it can be taken off in that state; and an account can be switched off while there is no first day. One refusal is new, live as well: the first day no longer moves once a month is closed, a bank statement is begun or stock kept in the books has moved.

Until must 1 is cured, "Take it back" should not be tried on books in which something else was booked.

## What I could not check
- Nothing was run: no test, control or rehearsal. What the controls turn red for is read, not seen.
- Cases A, B and the moved day are followed through the code, not played.
- The joined text exists only as git's own trial merge; whether it compiles is not known.
- The trial merges left loose objects in `/home/rvham/2rain-fix242/.git`; no branch, reference or file changed.
