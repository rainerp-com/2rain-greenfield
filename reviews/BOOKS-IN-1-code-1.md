Verdict: REVISE
64ceaf644efe2d439a7ca8bae7c67a3c95dfe1a7

Code read of BOOKS-IN-1 part 1, by git only; nothing was run. The clashes named for the joiner come from a trial of the join (git merge-tree); no branch and no file was changed. Read: what is this packet's own (from the merge 46f06b7642 to this head, 72 files), what was made by hand in that merge outside the lists of tests, the record, the design read. Every figure below that is an example is worked out from the code, not from a run.

The core is good: a record, its lines, its entry, where it came from and the job's mark are one transaction, and the yes is held against what would be posted. The three musts are about what a person is told before the yes, and about one entry that stands twice in one file.

## Musts

**M1. The way back on a later day says something else than it does, never shows the day, and takes more than it says.**
Where: `packages/postgres-provider/src/file-import-jobs.ts:3078` (the words of the review), `:2352` (the day that is used), `:3036` and `:3128` (when the button is there), `db/migrations/0412_books_in.sql:119` (which records are taken), `packages/canonical-model/src/journal-row-step.ts:71`, `apps/web/src/file-job-page.ts:330`.
- *The words and the day.* The review of the second press says, as for the first: "The exact opposite of each is posted, on its own day, so that every month is as it was before." The opposites are posted on the day the person typed. That day stands nowhere on the page before the yes. Example: entries of March, 350.00, March closed since; the person means 1 June and types 1 November, which is open and past as well. The page says "on its own day"; the 350.00 goes back in November, and nobody could see it.
- *Which records.* The page says it is for "what stayed because its month was closed since". The function takes everything that is not done yet, and the button is there for a job that was stopped too. Example: 1,000 entries, one of a closed month met first, the job stopped after 400. The button comes. With "1 June" it takes the one, and the 600 that nobody tried as well, all of open months. They go back on 1 June, so each of their own months keeps an amount that should be gone. The ruling was: each on its own day, and only those of a closed month on the later day. The same happens to an entry that stayed for another reason than its month.
- Cure: the review and the standing of the job name the day ("posted on 1 June 2026"), and say that the months of the entries stay as they are. A later day takes only entries that stayed in this undo because their own day is closed; the rest is first tried on its own day. Keep that reason as a mark of its own, not as a sentence to be read again.
- Tests: the words and the day before the yes; a job stopped in the middle, then the later day: the untried ones go back on their own days; one that stayed for another reason.

**M2. One entry that stands twice in one file is posted once with double the amount, and nothing is said.**
Where: `packages/postgres-provider/src/file-rows.ts:393` (rows with one key are put together wherever they stand) and `:433` (rows that are the same are not asked about where there is a key).
- Example: two exports are pasted one under the other and both hold March. Entry 17 of 12 March stands as Dr 350.00, Cr 350.00, and forty rows further down once more. It becomes one entry of four lines, Dr 700.00, Cr 700.00. It balances, so nothing refuses it. The examples show five rows at most. A total nobody compares is all that is different. For a list without lines the same case is refused by its row ("One of the two is too many"), and without a key it is asked. Only here it is silent, and here it posts.
- The same way two different entries with one number and one day, from two books, become one.
- Cure: rows of one key that do not stand together, or a set of rows that is there twice within one key, are named before the yes with their row numbers, and the person says "one entry" or "written twice"; without an answer that entry stays out. Two equal lines that stand together in one entry can be right, so ask and do not refuse. General: for every type with lines, not for entries alone.
- Tests: the example above with its figures; rows that stand apart and do belong together, after the answer; two equal lines in one entry.

**M3. In the chat, the card for the yes does not say that the file posts to the books, and the limits a company set for the AI are not asked about it.**
Where: `packages/postgres-provider/src/record-file-import.ts:2436` (now also pages with a step are offered as jobs), so `packages/operations-agent/src/session.ts:4536` offers them in the chat; `packages/operations-agent/src/file-plan.ts:252` (the card), `session.ts:4672` and `:4686` (amounts and kinds). The chat's files are not changed here; this packet leads new work through them.
- *The card.* It says "adds 1,000 records with 2,400 lines from ...", and nothing of what the step does, of the sums that follow, or of accounts that are missing: `does`, `follows` and `missing` are in the review and not on the card. Taking back says "What the file made is archived: it no longer shows in lists". That is untrue: nothing is archived, and 1,000 opposite entries are posted. A person who says yes there did not read what is done.
- *The limits.* The file is sorted as "makes records" and "changes records", or as "archives". Post, Issue, turning back and voiding are of the kind that moves money (`risk.ts:238`) and are never counted. Example: a company set "never" for the AI on what moves money. A single Post is refused in the chat; a file with 1,000 entries is not. A limit with an amount on that kind is not asked either.
- That a person always presses for a file does hold, also with no limit set. That is good, and it is why the card must be right.
- Cure: the card says what the step does, the sums per currency and what is missing, and for taking back the words of the step (`undo.how`), with the day of M1. The kinds take in the step's own operation, for the way there and the way back, and its amount where one is known. Asked again when the job begins, as today. If the lane would rather not: offer no page with a step in the chat, and say so in words.
- Tests: with a scripted model, a posting page in the chat: the card's words both ways, "never" on what moves money refuses the plan, a limit set between plan and yes stops it. There is no test of the chat with a posting page today.

## Shoulds
1. **A corrected day makes a second entry, without a word.** An entry is known by number and day together. Entry 17 came in on 12 March; the corrected list has 13 March: it comes in as new, and 17 stands twice. The page warns only where it has no key (`file-row-records.ts:140`). Say it in the review: "Entry 17 is in with another day."
2. **The approver reads something untrue** (`packages/customization/src/change-kinds/declare-file-import.ts:396`): for a page with a step "up to 100 at once, after reading every row". With lines there is no such limit, and five rows are shown as examples. Close to a must: it is what the design is approved by.
3. **A change of the design or a lost right in the middle of taking back** (`file-import-jobs.ts:2426`): the entry is put down as "something stands on it, or its books are closed" when that is not why, and it is not taken again on its own day later (`0412:119` leaves out what stayed). Say the true reason, and leave open what can be tried again.
4. **Refusals of the books that are not about an account** (an entry on a tax account, for one) say "The books refused it" without the line. Name the row where it is known.
5. **An entry that turned itself back on its own planned day** counts as gone. For lists that tell entries apart by day and memo, it would be brought in again. Tell the two apart, or say it before the yes.
6. **Controls.** The record names nine things that must turn a test red. Two controls came with part 1. Without one of its own: a second press posts again, a closed month passed, another company's account, taking back without the right. Add at least the second press and the right to take back; for the others say which test stands for it.
7. **Not tested, though the code reads right:** comma decimals through to the posted entry; a currency without decimals; an account switched off, and one that only stock writes, by name; an account switched off between the look and the yes; a posting job stopped and taken up again; an entry with marks (jobs, shops) on its lines.

## The design read, point by point
| Point | Standing |
|---|---|
| Must 1, turned back counts as gone, and comes in again under an ID of its own | Cured in code. By whatever door it was undone. Tests: in, back, in again; turned back by hand. Control `books-in-undone-is-gone` breaks the reading itself |
| Ruling, each entry back on its own day; closed ones named, one press for a later day | First half right and tested. Second half: M1 |
| Second person's yes | No Issue from a list where one is needed; unit test |
| The yes holds company, day, currency and lines, also without marks | Right: the step's own words of the look and the writer's mark of the lines. Control `books-in-not-as-read` |
| Musts 2 to 7, and the ruling that history stays as a pair that is gone on day C | Part 2: OPEN. Nothing of it is in this commit |

## Conditions for part 2
1. Musts 2 to 7 and the ruling on history, as they stand in the design read, in the order it gives.
2. A balance typed by hand and standing in the file counts once, and the file wins. This is asked for and not in the design yet.
3. What M1 to M3 cure must hold for the four saved pages too, from their first commit.
4. A trial balance has one entry with more than 200 lines soon. The way through is part of the design read, not of this limit.
5. Each function that is new or wider is listed before it is built, with one plain sentence.

## Checked and found right
1. **What was looked at is what is posted.** The look tries the record, its lines and the step and undoes them; the yes holds the mark of it. What is different at the press stays out and is named. A month closed after the check, and a right taken away, are tested.
2. **Once.** Record, entry, origin and mark in one transaction; the source is unique. Two presses, two jobs, a stop at any point: one entry. The way back is held to one opposite by the database.
3. **Money.** Debit and credit in two columns or one with a sign; below nothing under Debit or Credit refused by its row; both sides on a row are two lines; two currencies in an entry stop it. An entry that does not balance is named with the difference and not repaired. Amounts are counted in whole ten-thousandths, never as floating numbers. Rows of one entry with different days: a day is part of the key, so they are two entries, and each must balance by itself or stay out.
4. **Accounts.** Unknown, switched off, written by papers or stock only, too many decimals: by line, before the yes. Another company's account is unknown, no more.
5. **Taking back** asks the right again for each, does the last one first, and finds what was turned back by hand done already.
6. **The migration**, line by line against 0411:
   - `ledger_entry_doubts`, new: runs with the owner's rights, fixed search path, tenant, environment and company in every query, live release, the journal's own Post and the ledger's right to post. Taken from everybody, given to north_star_runtime only. It tells of an account only what the lines name.
   - `record_file_import`: one difference. An import with a step is no longer refused; it is held against the step the file was checked with. Its grants stand.
   - `bulk_job_undo`: one argument more. The old signature is dropped, so none stays behind; both rights are given again exactly. Its new rule for what is taken: M1.
   - No table, column, constraint, role, right or login is new. The record's list is complete.
7. **Locks.** Each entry is a transaction of its own, checked at about 0.20 s and posted at 0.18 s, so others who post wait for one entry and never for the job. The packet adds no advisory lock. The two that are used on this path (the writer's keys, "one after another" of a job) run under north_star_runtime, which is given both by 0409 part 8 on main. The worker only asks which jobs run; the job itself runs as its person. `lock-rights.txt` needs no new line for this packet.
8. **Speed and memory.** Measured by the lane: 1,000 entries checked in 197 s, posted in 179 s, back in 45 s. For 10,000 that comes to about 33, 30 and 8 minutes. It is read in pieces and goes on when the page is closed. Not measured with 10,000; say the figure in the record as worked out. The guess of 0.1 s for the step in the record was too low, and the measured one should replace it.
9. **The real sign-in, decided: YES, the new fields may stand as answered in `staff-kind-fields`.** `declareFileImport`, `declareBudget` and `declareOpenItemCarryIn` each wait for a review of their own, so none is open. The one part that posts, `step`, is closed by itself as well, in the program and in the database (up to 0415 of batch 290). The new fields post nothing. When a kind is opened one day, look at two again: `fixed` sets a value a person never sees in the file, and `makeMissing` makes records of another type.
10. **RULE ZERO holds.** All goes by the binding of the type. No type, account or product is known by name. Issue is proved on a type the test makes up.
11. **The controls** turn red for the reason they name. The seven older ones that now point at 0412 name the same lines as before.
12. **Texts.** No name of a person, another product or a private project; no word on a present weak spot.

## For the joiner
1. **Number.** 0412 is taken on main (`0412_outside_customer`), batch 290 goes to 0415 and batch 291 to 0419. The migrations of BULK-1 and EXCEL-IN-1 (0409 to 0411 here) move as well, before this one. The controls and tests that name `0412_books_in.sql` go along, this packet's and the seven older ones; so does the picture of the database.
2. **Functions stated whole.** Neither batch 290, batch 291 nor BOOKS-START-1 says `record_file_import`, `bulk_job_undo` or `ledger_entry_doubts` anew. This packet's must come after the migration of BULK-1 and EXCEL-IN-1 that makes them. It does not touch `staff_member_closed_part`; the one of 0415 stays the last.
3. **The writer of records with lines is the place to read by hand.** This packet puts the step into its look and its commit; batch 291 changed the same file by some 440 lines, also what stands still of the rights during a press. Afterwards the step must run inside the transaction where the rights stand still, in both the look and the press, and the job's mark after it. A trial join also clashes in `record-file-import`, `file-import-return`, `record-writer-transaction`, `record-import-rehearsal`, `record-by-name`, `current-policy`, `line-totals`, `surface-runtime`, `file-import-page`, `assistant-panel`. Most of that comes from EXCEL-IN-1, not from this packet.
4. **Lists both sides add to:** `reader-rungs` (keep every reader; `FILE_IMPORT_ENTRIES_OPERATION_READER` is new here), `step-catalog`, `step-engines`, `serving-gateways`, `document-posting-engines`, `staff-kind-fields`, `company-rule-pins` (work the pins out again, never pick a side), `ci.yml`, `package.json`, `reachability-producers`. BOOKS-START-1 meets it in the same lists and in `ledger-capability-executor` and `open-item-step-engines`.
5. **Tests from other branches.** `bulk-agent` and `bulk-stock-days` from AI-JOIN-1, whole; `bulk-fixture` and `barrel-orders` are the same there and here. `record-with-lines-people` from batch 291, not 290: it is newer. The two cases left out here (two counts in two jobs, rights that stand still during a press) come back with them and must be seen green. The record calls them three tests and names four.
6. The first run after the join should hold: the four `books-in-*`, `file-jobs*`, `record-with-lines*`, `bulk-*`, and the two controls with the seven older ones.

## For the owner: what is new, in plain words
- **`ledger_entry_doubts` (new):** tells somebody who may post a journal in this company which of its lines cannot be posted and why, and what debit and credit come to. It changes nothing.
- **`bulk_job_undo` (wider):** somebody taking an import back may name a later day for entries whose month was closed since. Until M1 is cured it takes more than those.
- **`record_file_import` (wider):** an import whose records were posted is now remembered with the way they are undone.
- **No new right, role, login or table.** Whoever may post a journal today may post many from a file with one yes, and nobody else. **Wider in effect:** a person may have the AI in the chat bring in such a file; the person still says yes to each file.
- Everything stays closed in the real sign-in.
