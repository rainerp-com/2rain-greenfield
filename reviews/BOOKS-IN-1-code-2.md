Verdict: REVISE
c9aab3bebf4b0fe5ee2854e75677b55a4814be87

Second code read, part 2 (accounts, open papers, balances of the day before the books start, old books by month). Read as the difference of the two trees e6c8505bd5..c9aab3bebf, with git only. Nothing was executed: what is said here about tests and controls comes from reading them, not from running them. "Day C" is the day before the books start.

One must. It is about old months only. Accounts, open papers and balances are right as they are.

## Must

**M1. Old months can be brought in, or taken back, so that later months no longer say what the file says, and nothing tells it.**

Where: `packages/postgres-provider/src/old-books-step.ts:85-258` (`turnedMonths` never looks at the months that stand already); `db/migrations/0413_moving_over.sql:206-209` (only the very same month is refused, `monthStands`); `0413:349` (the mark is compared at the month's own end only, not at later ones); `0413:254-277` (`ledger_opening_back_plan` lets any month go back).

How it goes wrong, by hand:
- Someone first brings June to December, each month as where the accounts stood. June has no month before it in the list, so June's journal carries all that stood on 30 June: bank 900.00. The books say 900.00 on 30 June. Right.
- Then the file of the whole year comes, January to December. Bank stood at 800.00 on 31 May. June to November stay as they are, because they are in already. January to May are new and good, and the button saves them. Each agrees with the list at its own month end, so the ledger lets it through.
- Now the books say on 30 June 800.00 + 900.00 = **1,700.00**, and the file says 900.00. The same 800.00 is too much at every month end from June to November. The result of the old year for June holds January to May a second time.
- Day C and every day after stay right, because each month has its opposite there. That is why nobody sees it from the present side.

The other way round: months stand on each other, so a month that is gone while a later one stands makes the later one wrong. The record says "The months among themselves go back in any order: each is a pair of its own" (`BOOKS-IN-1.md:153`). As pairs that is true, for the trial balances it is not. The job starts with the last month, but does several beside each other, and one that fails does not hold the ones before it. If November stays because somebody was in the way, and January to October go back, 30 November says only what moved in November.

This breaks the order's own measure: the trial balance of each month end equals the file's.

Cure:
1. In `ledger_opening_plan`: refuse a month while a later one of the same currency stands ("June to November are in already and were read without the months before them. Take them back first, then bring the whole list"). At the look and at the yes, under the lock.
2. In `ledger_opening_back_plan`, at the yes: refuse to take a month back while a later one stands.
3. The job takes such a list back one after another, last month first, and stops at the first that stays. While it is only looked at, each month is tried alone, so rule 2 must not count there the months of the same list.
4. `turnedMonths` says rule 1 for the whole list up front, so that no "New 5 records" is offered.
5. Change the sentence in the record.
6. Tests: half a year, then the whole year; taking back with one month in the middle that stays; both with figures at every month end. One control that takes rule 1 away.

## Shoulds

**S1. The balances may change between the look and the yes for old months.** The last month of the list is held against the balances at the look only. Neither `told` nor the digest names those balances. If they are taken back and corrected ones brought in before the yes, the months are still booked, though the list no longer meets them, and the result of the last month is off by the correction. Cure: the mark of day C goes along with each month and the ledger compares it at the yes.

**S2. "Go on with the rest" of a stopped job cannot work for part 2** (`file-import-jobs.ts:3889-3947`). It forgets `whole` (the mark and the text), so each remaining month is refused. And it makes the job with `!t.lines`, where the first look uses `!t.lines && !t.part.step` (line 1083), so accounts and open papers are done together and fail as "came out differently". Nothing wrong is booked, and bringing the file again works, but the button is there. Cure: carry `whole` along, use the same condition; a test that stops and goes on for papers, accounts and months.

**S3. The list "stands open before a month is closed" fills with old books.** `bank_source_not_matched` (`0402_books_gaps.sql:246-299`) has its own query and was left out of the table of readers. For a bank account without a finished statement it shows each old month's bank line and its opposite as not matched. No statement is offered them, so they can never be matched and never go away. It blocks nothing. Cure: the same phrase as in `bank_open_lines`, one line in the table and in `moving-over-read`.

**S4. The sum of an account that stands on several rows ignores the sides** (`file-rows.ts:932-940`). 500.00 debit and 200.00 credit read "together 700.00" instead of 300.00 debit. What is posted is right. Cure: add by side.

**S5. A list "where it stood" that begins in the middle of the year** puts everything since the beginning of the year into its first month. That is allowed, but not said. Say it, as it is said for a list of what moved.

**S6. The journal of the tests is the standard one.** The record says the proof is a type the test makes up. That holds for the papers (customer payments of the company's own) and for part 1, not for steps 3 and 4: `test/helpers/moving-over-world.ts` uses the ready journal for both. The code goes by the binding and knows no name, as far as reading shows. One case of balances and one month on a journal type that the test makes would prove it.

## 1. The musts of the design read and the eight conditions

Design read, those of part 2:
- 2 (balances and what hangs on them): cured. A matched bank line and standing months are named and hold them.
- 3 (stock): cured. The question about stock comes for accounts of the kind stock and for the account goods wait on, in both lists.
- 4 (credits, renamed accounts, more than 200): cured. Credits are open papers; "this account here" answers a word; up to 1,500 lines, 620 tested.
- 5 (old months against the balances): cured for one list. **Open for a second list and for taking back: M1.**
- 6 (machines): cured. The register refuses a line of the balances as a cost, in words.
- 7 (who reads old books): cured but for one reader: S3.
- The ruling on pairs: cured, by a check at commit.

The eight conditions of section 4 of my last read:
1. Steps with their own look and words: cured. 2. An act without a record, each its own key, and taken back: cured. 3. Order and taking back: cured between the four steps; **among the months open: M1.** 4. One account on several rows is asked by name: cured. 5. The amount a yes is about: cured; accounts move nothing and say so. 6. More lines than 1,200: cured. 7. The words that bind BOOKS-START-1: in the record and built. 8. The seven shoulds: all seven taken.

## 2. Balances by hand

- Customers owe 1,200.00 and 300.00, a supplier is owed 450.00. Bringing the papers leaves receivable 1,500.00 debit, payable 450.00 credit, "Opening balance equity" 1,050.00 credit.
- The list: bank 5,000.00, receivable 1,500.00, equipment 8,000.00 debit; payable 450.00 and the rest 14,050.00 credit. 14,500.00 on both sides.
- Receivable and payable are compared, not booked. The journal: 5,000.00 + 8,000.00 debit, 14,050.00 credit, and 1,050.00 debit on "Opening balance equity". 14,050.00 on both sides, and that account is at 0.00. Right.
- Stock is treated like the papers: it must hold on day C what the list says, and its amount goes the same way. If it holds something else, nothing is posted and the difference is named.
- A balance typed beside the list: only compared, the file wins, a difference is named. Never booked twice.
- The same account twice: asked by name. "One" gives a line for each row, "twice" counts it once, no answer keeps it out.
- More than 200 accounts: up to 1,500 lines in one journal.
- Something the file does not name but that holds an amount here: named with the amount, nothing is posted.
- Two lists at once: the second is refused under the lock. A paper that comes in between the look and the yes changes the digest, and the yes is refused.

## 3. Old months

- One list from the first month on: every month end equals the list, and the ledger itself compares it at the yes. Day C and each day after are the same with and without: each month has its exact opposite on day C. A second, longer list: no, M1.
- One half of a pair alone: cannot be. `ledger_history_paired` compares line by line at commit, so a stop, two presses or a taking back leave both halves or none. Taking back makes a second pair in the same way.

## 4. The live functions changed by phrases

- `ledger_write_entry` can now write: an entry on the last day of a month before the books start, but only of the kind opening, with the reasons of old books, from the first of the year of day C, and with its exact opposite; lines on accounts that only papers or stock write, for old books alone; and the opposite of balances and months. By whom: only through `ledger_apply_opening`, with the journal's own Post, the right to post and the right to read the books. No login may call the writer itself.
- An ordinary entry cannot get there. The ordinary Post does not carry these reasons, and an opening entry of any other reason must stand on day C as before. Closed and sealed months are refused as before.
- The phrases stop loudly: when the text is absent, when it is there more than once, and when a function has two forms. In each case the whole migration fails.

## 5. Rights and companies

All new functions take tenant, environment and company from the trusted context, have a fixed search path and are taken from PUBLIC. Another company's account reads as "no such account". Who may not read the books gets no amounts and no list. `ledger_account_rests` answers only who may put accounts, with yes or no for each account. Looking makes no grant.

## 6. Taking back, step by step

Months (two opposites each), then balances (one opposite), then papers (voided), then accounts (switched off when nothing rests on them). Each step says what holds it: standing months hold the balances, balances hold the papers, a matched bank line or a closed month holds its entry. Each is done once, with the rights of that moment. Open: the order of the months among themselves (M1).

## 7. For the owner: what is new, held against the migration

The record's list is complete and true. No new login, role, right or table.
- `ledger_moving_in`: tells who may post and read the books what is still missing before balances and old books can come in.
- `ledger_opening_review`: shows what a list would post, what it is only compared with, and what does not agree.
- `ledger_apply_opening`: posts the balances or one old month, or its opposite, after a yes.
- `ledger_account_rests`: says whether anything rests on an account, so that it can be switched off.
- `ledger_history_paired`: a check that no old month ever stands without its opposite.
- **`ledger_write_entry`: the ledger takes entries dated before the books start, for old books by month alone.** This is the one that really widens what the ledger accepts.
- Changed in one phrase, no wider right: `opening_bills_read`, `fixed_asset_entry_stands`, `ledger_report_page`, `ledger_result_entries`, `ledger_file_lines`, `bank_open_lines`, `ledger_cash_parts`, `ledger_cash_steps`; `record_file_import` remembers 1,500 lines of one record instead of 1,200.
- To add after the cure: `bank_source_not_matched` (S3), and the two refusals of M1.

## 8. Tests and controls

The figures in the tests are worked out by hand and hold every month end in both ways of listing. The ten new controls each name the protection they take away, and the reason fits. Not covered: M1, S1, S2, S3, S6.

## 9. Can slice 3 of BOOKS-START-1 rest on this

Yes for three of the four steps now; the fourth after M1.
1. `putAccount`: a list of accounts, each put once, switched off again when nothing rests on it.
2. Open papers and credits: each once, voided when taken back.
3. `openBooks`: rows of account, debit, credit, and one row that takes the rest; typed amounts beside a file are only compared. One opening for each currency.
4. `oldBooks`: only with the balances in; day C and after never change. Do not promise month ends for two lists before M1 is cured.
"Take back the start" goes 4, 3, 2, 1.

## 10. For the joiner

- 0412 and 0413 need new numbers: main goes up to 0419, and BATCH-293 carries the file jobs as 0424. The phrases must run after 0411 and 0412 under their new numbers, because `record_file_import` is changed by phrase.
- **The branches that say the same functions whole again:** CURRENCY-1 says `ledger_write_entry` in its 0416, 0417 and 0419, the three report readers in 0418 and `bank_source_not_matched` in 0419. BANK-MATCH-1 and all that rest on it (BANK-LINK-1, BANK-RULES-1, CARD-1, PAY-ONLINE-1, CURRENCY-1) say `bank_open_lines` in 0413. If they come first, the phrases stop and must be fitted to the new text. If they come later, they silently lose the phrases: the eight of the writer, the names of old books and the bank's exclusion. Whoever comes second carries them, and compares the functions at the end.
- Join the tree as one commit. The history between holds thousands of compiled files.
- To be made anew at the join: the order in `package.json`, the shards 877 to 881, reader step 292, the database picture, the pins. The tests of other branches that the record names are taken whole.
- A journal of 1,500 lines holds the company's books while it is posted. That happens once, when moving in; not while others post.
