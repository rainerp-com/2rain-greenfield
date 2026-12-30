Verdict: ACCEPT
e6c8505bd5743bd5cd74c4b8ef72baf2576dc33b

Second read of BOOKS-IN-1 part 1, by git only; nothing was run. Read: the whole difference 64ceaf644e..e6c8505bd5 (one straight line of commits, no merge), its tests and controls, the record. What the tests and controls gave is taken from the record.

## Musts
None.

## 1. The three musts
**M1, the later day: cured.**
- The words: the review and the standing of the job name the day that was typed, apart from those that go on their own day. The chat's card has the same two parts.
- Which entries: `closed` is now a mark of its own, written with what became of the entry and never read out of a sentence. Only an entry with that mark from the last time it was tried goes on the later day (`0412_books_in.sql:208`). Not tried yet, no right, tied to a day it named itself: on its own day.
- Ways looked at: a stopped job; a second later day after the first was refused (the mark stays); "the rest" of a stopped job (takes the same day along); the button (only there while something is marked); the chat. A job stopped after some entries is tested with 40, one of a closed month and one that stays for another reason, with the balance at the end of each month.
- Control `books-in-later-day-for-closed-only` breaks exactly that line. Its reasons are its own.

**M2, one entry twice in a file: cured.**
- Rows of one key that stand apart, or of which some are the same, are named with their row numbers. One answer for all, or one for each: one record, written twice, leave it out. Without an answer it stays out, by name.
- "Written twice" takes a part of the list that repeats once and leaves two equal lines inside it two (`onceOf`). Where nothing is there twice, that answer is refused and not guessed. A total that a person typed counts such rows once as well.
- For every type with lines: proved on a type the test makes up, too. Entry 17 with 350.00 twice, 18 in three rows apart, 20 with two equal halves: 597.00 in the books and not 947.00.
- Two lists that meet exactly at one entry with different lines cannot be told from one entry. Nobody could; no fault.
- Control `books-in-twice-is-asked`: right reason.

**M3, the chat: cured.**
- The card says what the step does, its sums, what nobody has here, and for the way back the step's own words with the sum. "Archived" stands only where something is archived.
- The step's own operation counts as a kind both ways; one that is not in the catalogue counts as the riskiest. The amount counts once and not once for each kind; in several currencies, or where one amount is not known, a limit with an amount takes it as not known and holds.
- Tested through the real plan and press: "never" refuses, one cent under the sum refuses, a limit set between card and yes stops it, and the way back is held as well.
- Control `books-in-chat-money-limit`: right reason. That a person always presses for a file is unchanged.

## 2. The shoulds of the first read
1 to 5 taken, each with a test, but for the changed application in the middle of taking back; the record says that this is not tested. 6: two controls added (second press; right to take back), for the other two the record names the test. 7: all taken; what a list cannot do (no column for a mark of a line, three currencies) stands under Limits.

The two faults that this found are real by the code: with marks on the lines nothing could be posted from a list, and no such entry turned back, also not by its own button on main.

## 3. Does the cure bring anything new that is wrong?
- **A posting or a turning back without a yes: no.** `issueTurnBackGrant` gives a grant only for the release's own operation, one record, a digest and a day, and for nothing with more in it. The input with a day goes to `ledger_apply_turn_back` alone. That function asks the right again, works the digest out anew under its locks from every line and the day, and compares. A made-up digest, a draft, or an entry already turned back is refused there. Nobody present: no grant, as before.
- **Is every door on the list?** The three ways to mint a grant are on it, and every file that uses one: `issueOrdinaryGrant`, `issueConfirmationGrant`, and now `issueTurnBackGrant` with its one caller. A fourth way is not on it, and was not before: `prepareIssueConfirmation` hands out a grant too. Every file outside the runtime that calls it for a press stands on one of the lists for another call, so nothing is hidden today. See should 2.
- **Twice or half after a lost answer: no.** The opposite, the word that the record went, and the mark are still one transaction. What stayed can now be tried again; one that is done is never taken again, and the ledger holds an entry to one opposite.
- **Another company's data: no.** Each new question holds tenant, environment and company. Tax words are told only for accounts that the lines name.
- **A right too wide: no.** Grants of all functions are what they were.
- **RULE ZERO: holds.** The new words come from the step of the catalogue, the question of the block, the marks of the type's binding. No page or type is known by name.

## 4. What part 2 and slice 3 of BOOKS-START-1 may rest on
1. **The writer with a step:** record, lines, entry, origin and job mark in one transaction; the yes held against what would be posted. Condition: an Opening is a kind of its own and gets its own look, not this one with a flag.
2. **Once:** a list is known by its key; what was undone counts as gone and may come again. Condition: every new act (an account, the balances, a month with its opposite) has a key and says itself what "gone" means. An account put out of use is not gone.
3. **Taking back:** each on its own day; the mark `closed` and the later day. Condition: "Take back the start" goes last step first and stops at the first that stays. The later day may not be offered for the opposite on day C: that pair is only right on its day.
4. **The question about rows that stand twice.** Condition: a trial balance or a history is one record with many rows, and accounts that repeat there are common. Say in the design whether the same account twice is asked about, added up or refused. Do not let the answer "one record" for all of them do it silently.
5. **`moves`, the amount of each record, for limits and cards.** Condition: every new step says it; one that does not makes a limit with an amount ask or refuse always.
6. **The size:** 200 lines for one entry, 0.20 s to check and 0.18 s to post each. More than 200 accounts needs its own way, as the design read asks.
7. **Slice 3 of BOOKS-START-1** calls steps that do not exist yet: it still waits for part 2. Its rule that the file wins over a typed amount, and that without a file the rest is a row the person sees, must first stand in this packet's design word for word.
8. Musts 2 to 7 of the design read, and the ruling on history, are open.

## 5. Is the record true?
Yes. Its list against the picture of the database: one new function (`ledger_entry_doubts`), five said anew (`record_file_import`, `bulk_job_undo` with one argument more, `bulk_job_mark`, `bulk_job_rows`, `bulk_job_kept`), one new column with its two conditions, no table, role, right or login. The migration's own first lines say the same. Compared line by line with 0410 and 0411, the three for the column differ in the column alone. One line is missing for the owner: should 3.

## Shoulds
1. **The step takes a grant while it only looks** (`packages/postgres-provider/src/journal-post-step.ts:287`; the last word `false` was taken out). Where grants are kept as rows (`confirmationGrantRows: 'issue'`), `prepareIssueConfirmation` writes one over the login of the approvals, outside this transaction. So a check of 1,000 entries with marks leaves 1,000 rows that say "yes" to records that were undone at once, before any person said it, and the press 1,000 more. No one can use them, for their secret is dropped, and they are swept later. But the comment there ("leaves this step nowhere") is not so, and it costs a write for each. Look with `false`, and mint the grant only in `run`, by a door like the one for turning back. **Before the part `step` is opened in the real sign-in.**
2. **`issueTurnBackGrant`** (`semantic-operation-gateway.ts:2381`) says "for anything else no grant is given", and takes every operation that posts a document. Ask for the ledger's journal engine as well. Put the callers of `prepareIssueConfirmation` on the list of doors (`link-set-later.test.ts`).
3. **One plain sentence for the owner:** an entry whose lines carry a job or a shop can be turned back now, by its own button too; until now that was refused.
4. **The answer "one record" should be seen before the yes, above all in the chat** (`file-plan.ts:167`). There the AI passes the answer on. It is told to ask and not to guess, but where it says "one" by itself, entry 17 is 700.00 again and the card does not say why. One sentence in the review and on the card: "Rows 2, 3, 12 and 13 count as one record." **Before the chat is opened for files that post.**
5. The answers go along when the person then changes which column is which (`file-import-page.ts:305`). Where the records come out otherwise, ask anew.
6. A line on a tax account is tested only where the journal has no place for the tax. Test it once with that place set up: the other branch of the new question (`0412_books_in.sql:57`) runs in no test.
7. Where the closed month was opened again before the later day is pressed, the page still says "because the month of its own day is closed". Say it only where it is so, or offer its own day.

## For the joiner
1. **Number.** Main holds up to 0415 now (batch 290 is in), batch 291 up to 0419. BULK-1 and EXCEL-IN-1 come first, then this one. All controls that name `0412_books_in.sql` go along: one of this packet, the seven older ones.
2. **Functions stated whole here: one new, five said anew.** Neither main, batch 291 nor BOOKS-START-1 says one of them anew. Whoever changes `bulk_job_mark`, `bulk_job_rows` or `bulk_job_kept` on the way must be joined line by line, or the mark `stays` is lost. A sign of it: `books-in-back` turns red.
3. `CLASSIFIED` in `expected-red-live-target.test.ts` is 2683 here: count again. The pins and the picture of the database are worked out again, never picked.
4. `link-set-later.test.ts`: keep the callers of every side; `journal-turn-back.ts` moved from one list to the new one.
5. `run-rights.ts` and `session.ts`: a file is one deed with `also`, no longer one for each kind. A branch that still makes several would count the amount twice.
6. The writer of records with lines and the tests from other branches: as in the first read, points 3 and 5 there.
7. First after the join: the eight `books-in-*`, `file-jobs*`, `record-with-lines*`, `bulk-*`, `books-gaps-journals`, and the seven controls.
