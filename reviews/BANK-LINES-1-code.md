Verdict: REVISE
dc5236b17222d7e6ac6170f4fa7f7e05c1ba4c2e

Read: the difference from 62ba8f04b6, migration 0412 whole, the step engine, the CSV, OFX and paper readers, the way a file goes in, both lists, the tests and controls of the new parts (the page tests partly, by name for the rest). Not read: the schema snapshot. Nothing was run; the faults below follow from the text of the code. Names and amounts are invented.

Rule zero holds: four buttons and two lists of the catalogue, no bank, card or page by name, proven on "Harbour logs". The six musts of the design are built, not only written down; the sixth has a hole (must 1).

## Musts
**1. Taking a file back can put a line there twice (0412, `bank_withdraw`, line 458).** What a file had withdrawn or replaced stands up again without a look at what came since.
- The account has FUEL 80.00 of 4 May. Somebody brings in the wrong file for 1 to 10 May; it does not show FUEL, and they say "gone". Then they bring in the right file: FUEL is not standing, so it comes in as new. Now they take the wrong file back: the old FUEL stands up beside the new one. The review says "1 lines … stand again as they were", and nothing says that it is there twice.
- The same after "it changed": 100.00 became 110.00, an older file brings 100.00 again as "another line", and the change is taken back.
Cure: before it stands up, each such line is compared with what came in after the file that withdrew it, by day and amount and counted. If one matches, refuse with the name of that later file ("take that one back first"), as `bank.importReplacedSince` does, or ask. Test: both examples. A control on it: this is money, twice.

**2. OFX: three things in a file are read wrongly without a word (`ofx.ts`, `lines.ts` line 434).**
- A line may carry its own currency (`<CURRENCY><CURSYM>USD`): its amount is then not in the currency of the file. It is passed over, so 100.00 US dollars comes in as 100.00 Canadian.
- A line may correct or delete an earlier one (`<CORRECTFITID>` with `<CORRECTACTION>`). It is passed over too: the correction, or even the deletion, comes in as one more real line.
- `plainMinor` reads "-1,200" as -1.20, because a comma without a point counts as the decimal sign and the last zeros are dropped. The same with a balance that a person types: "1,200" is kept as 1.20. With one balance alone nothing is added up, so nothing refuses it.
Cure: refuse the file by its line for a `<CURRENCY>` other than the file's; for a correction use the number it names as "it changed" or "gone" and ask, or simply refuse in words. An amount with one separator and exactly three digits after it is read two ways: refuse it (OFX, paper) or ask (a typed balance). `<ORIGCURRENCY>` is only a note and may be passed over.

**3. One small file can stop the server for every company (`ofx.ts` line 138; `lines.ts` line 102).** Reading into cells runs in the closed worker, but `readOfx` and `proposeLayout` run on the server's own thread at every press.
- The search for `<LEDGERBAL>` runs to the end of the text from each place where the word stands. The checks before it ask for `</BANKTRANLIST>` and `</OFX>`, never for `</STMTRS>`. A 4 MB file that repeats `<LEDGERBAL>` some 380,000 times and closes none makes that about 10^12 steps: the thread stands still, very likely for an hour or longer.
- In a table, the pattern that takes the time off a day does the same inside one long cell with a line break (32,767 characters, repeated " 1:11"), for every such cell and each way to write a day.
Cure: find the first `<LEDGERBAL>` and its end with `indexOf`, once. Refuse a second one and a missing `</STMTRS>` or `</CCSTMTRS>`. A day longer than 40 characters is no day, asked before any pattern. Test: such a file of 4 MB is refused within a second.

## Shoulds
- **More than 200 asked lines.** The table says "the first 200 of 1,500", only those have a tick, and the one answer still decides the other 1,300. This is the usual case when a company changes from CSV to OFX with a year in one file. Above 200: "Bring in a shorter time", or pages. Above all for "withdraw them", where lines go that nobody saw.
- **Discarding a reconciliation** withdraws typed lines that a later file counted as "here already", and does not say so. Taking back names those files; discarding should too. The next start then does not add up, so nothing is wrong in silence, only hard to understand.
- **Start from the lines:** if the balances agree at once, the late lines are never shown. Say in the review "3 lines of finished days wait; none of them is on this statement."
- **An account that takes no more lines** cannot start a last reconciliation on the lines that came. Its sentence says only that nothing new comes in. Let the start pass when nothing is typed.
- **Finishing:** the number of lines "not on it" is told but is not part of what the yes is bound to. A file that comes in between is not told. The next start asks, so no harm.
- **A held line that a file of the same days does not show** is passed over; one sentence in the review would help.
- **"1 lines"** on the pages.

## What "every line has an answer" means at the end
Finishing needs every held line matched and no difference. A line of those days that came later is counted in the review of finishing, stands under "not matched", and the next start refuses until somebody says which belong to it. That is right.

## What holds
- The same file twice; an overlap; two equal lines; two people at once: found again under the account's lock, with the text of what was read. The database reads anew after the lock, so the second one is refused.
- An edge day is asked, also with a file that lies between two others. Counting is by day, amount and words. Numbers never replace anything alone.
- Signs: plus is a debit everywhere, balances turned only on the form; a card payment is one journal and no cost.
- Companies: every table, function and list asks in the company; the file is held for its own person and company only.
- A paper: both balances, the difference said, a line that cannot be read refuses all of it. It needs a scan, and nothing deployed reads one.
- The migration keeps figures, numbers and matches (completed, reopened, discarded, two empty ones). The copies of `bank_apply_discard` and `bank_completion_review` lost no line of the older text.
- The controls named in its own evidence file fit their reasons. One is missing: must 1.

## The owner's list
Complete against the migration: three new functions with a login, 17 inner ones, six said anew, three tables, no new right, role, login or table grant. Two sentences are missing:
- Four acts go through "Start bank reconciliation", and one of them says of any account of what the company has or owes that money may be moved to and from it with "Move money".
- A PDF or picture goes whole, with name and account number, to the AI service, once a reader is switched on. Until then nothing leaves.

## At the join
Main is at b4d5630f7b with migrations up to 0407: this one needs 0408 to 0411 (AI-BASE-1, BULK-1, EXCEL-IN-1) before it. BANK-MATCH-1 rewrites `bank_apply_discard` and `bank_line_bound`: on this text, not on 0199's. The reds the record names as others' (four lists for EXCEL-IN-1, the shard times) stay open until those lanes answer; they guard who may read what, so not to be waved through.
