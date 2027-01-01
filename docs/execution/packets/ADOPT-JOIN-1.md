# ADOPT-JOIN-1: older papers and old bills in one tree (handed over unfinished)

Status: STOPPED (handed over on 1 January 2027, 04:4xZ, by a message of the session "Team structure session recovery", on the owner's word)
CI tier: pull request
On `packet/BATCH-307` b8caa12979: `packet/ADOPT-4` 608b094260, then `packet/ADOPT-2` f74737314c. Not JOINED, not CODE FINAL.

## Done
- **Join.** ADOPT-4 is migration 0512, ADOPT-2 is 0513. The order said 0515 on; the loader refuses a gap, so the next free numbers of this tree stand until the join. Both change functions by phrases, so 0506 to 0511 stay. ADOPT-2's words in the comment of 0506 were left out (307 has that file); they stand in 0513.
- **Must 1 of ADOPT-2.** The patch was not pasted. A reader may say `whole` (it looked at everything) and answer `any` (is there one); "Start the books" asks `anyOf`.
- **Words.** `ledger.booksNotStarted` has its sentence again (`opening-bill-words.ts`).
- **Shoulds of ADOPT-4, written:** 1 the sentence of `carryInRequired` names the button; 2 the review of the first day and Issue before it say what waits; 3 `books_first_day` also answers `eve`, and "What is owed" asks it; 4 the line on the page of old bills.
- **Shoulds of ADOPT-2, written:** 2 balances typed after the yes stop it, and the list asks again; 3 a right gone in a press is named; 4 `open_item_older_any`, and "have the books begun" no longer reads every paper.
- **Reader B of ADOPT-4:** ACCEPT, no must, read late. Its should 2 (midnight, `today` asked first) is in 0512.
- Changed or new in the database: `open_item_older_any`, `open_item_typed` (no login); `ledger_start_stands(uuid, text)` (`north_star_module_runtime`, as before); `platform.books_first_day` and `_of` with `eve` (`north_star_runtime`, as before). No new right.

## Run (PostgreSQL 16, Node 22.22.2)
- On the merge 087d437b6, before the cures, green: `adopt-seen`, `-many`, `-savepoint`, `-beside`, `-papers`, `-yes`, `-at-once`, `old-bills-without-books`, `first-day-to-come`, `books-hands-walk`, `words-without-books`, `opening-bills`, `migrations`, `books-start-clicks`. `adopt-act` was red for the missing sentence alone.
- With must 1 and the sentence, before the shoulds: `adopt-act` and the twelve tests of both readers green, but for one figure of `adopt-in-the-middle`: with ADOPT-4 a void between two presses goes, so 48.00 and not 88.00. 5,000 papers beside somebody who issues: 103 s in 9 presses, the other waited 2.8 s at worst; list 2.6 s, plan 3.1 s.
- With the shoulds: `adopt-in-the-middle` (10, its figure put right), and `adopt-start-rights` and `old-bills-pages` as they were before their last edits: green. Type check of the program and of the tests outside `test/postgres`: green. The schema snapshot was written anew; 513 migrations go in.

## Not run, not done
- `adopt-whole-story.test.ts`: written, never run, never type-checked; its check of the comparison expects columns, and the page says "this total equals the ledger’s receivable account, 120.50".
- After their last edits never run: `adopt-start-rights` (three persons), `adopt-rights-read` (a right gone in a press), `adopt-through-pages` and its helper, `old-bills-pages`, `words-without-books`, `books-ease-jobs`. Cut off by the stop: `books-start-clicks`, `first-day-to-come` with the shoulds.
- Type check of `test/postgres` and `pnpm build` on this commit; eslint on the last edits; `regen-shared` after `adopt-whole-story` was added; `check-expected-red.sh`; every control; `test/architecture`; the unit files.
- `company-rule-pins.json` is that of 307 and was not taken anew; the catalogue and the words of an act changed.
- The time of the list and of "Today" in a company with no older paper.
- Reader B's `at-once`, `one-question`, `past-day` are not taken over, nor its shoulds 1 (`document-sends-carried.test.ts` turns red by itself from 6 January, on main too), 3, 4 and 5.
- `packet/BATCH-307-cure` is ahead of 307 and not merged. What people notice, and the worst it could do, is not written; nor the files of slice 3.
