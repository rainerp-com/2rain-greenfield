Verdict: ACCEPT
f9dc48f27f124e3701942431125aa2d17f043496

Read with git only: each merge against what git alone would have made of it, the five later commits, the pictures of the database side by side by script (base 53d3851dea, every piece and its own base, this commit), the words of every test and control, and trial merges with 296, 298, 299, 301 and 302. Nothing was run. I found no way in which a tax return is filed or taken back by somebody who may not, a rate comes from anywhere but the typed setting, or a new right is open. The record still says `Status: BUILDING`: the lane is not done. The branch has moved on since; those commits I did not read.

## Musts
None.

## Shoulds
1. **A sale abroad without tax stands in no box.** `tax_return_plan` (0446). A company that keeps its books in dollars sells 1,000 at home and 500 in another money without tax. The box "total sales" says 1,000; the 500 are only named on the page before the yes. Nothing is told wrongly there, but a person who copies the boxes onto the real form leaves them out. Filing is closed, so nothing happens now. Cure: a sentence in the record under "To hear before a yes", and the accountant's answer (at which rate) before filing opens.
2. **The record does not say what is live from the first day.** It lists only what stays closed. The list is in answer 3; five or six lines of it belong in `docs/execution/packets/BATCH-300.md`, above all MUST-FILL-1 (saves are refused that went through before).
3. **The list of copies is not the list of this tree.** `test/architecture/one-copy.baseline.json` misses 31 entries that came with 295 and 299 (`match-steps.ts`, `bulk-jobs.ts`, `statement-steps.ts`, `person-asks.ts` and others) and still names two that are gone (`tick-actions.ts`). None comes from a piece of 300, and nothing turns red while `strict` is false. Whoever turns it on has to write the list anew first.

## Answers

**1. Tax: sound.**
- Who may: reading asks the right to the tax report. Looking at a return, filing and taking back ask that right AND the right to post journals, in that company, live, asked again under the lock (`tax_return_may`). "Looks at the books" has no right to post, so it can do none of the three. "Keeps the books" can file and take back; the record says so.
- Filing: the server's single-use yes is consumed, the company's row is locked, the plan is worked out again and compared. The box of what is owed has to be what the tax accounts say. A return's entry goes back only with its return: a guard on the ledger holds that for every other door.
- Currency: the last return that booked something decides; else the company's own money; only where the books know none does the form choose. The should of TAX-BOXES-1 is cured. Two currencies of tax can stand only in books that know no currency of their own, because 0439 refuses every tax line in a foreign entry, also a tax the company owes itself. The old cases of two currencies were moved to such a company, not dropped; two new ones stand beside them.
- Papers for rows of a report: a report of two sides is refused in Customize, for the assistant and at making, so no half of a form can become a paper. Fields with an address still work; the function of the base reads them too.
- Rates and treatments: only `tax_put_code` writes them, with the right to the tax catalog. The mark "the company owes this tax itself" is typed there too. The new classes of wear for tax are rows to read; nothing books or claims by them.
- RULE ZERO holds: no form, province, rate, year or company type is named in the joined code; a form is a saved report, the presses are buttons for any page.

**2. The three boxes: off for everybody, closed on both sides.**
- They stand in `staff_choice_grants`, in `staff_part_waits` (`roleBankRead`, `roleCompanyPage`, `roleMonthClose`), in `ROLE_TICK_PARTS` and in the list the installer may open. No list gives them to the owner of an installation, nor to anybody by "all rights".
- They are not in `staff_member_closed_part` and `onNoForm`, and need not be: those hold parts of single changes and of sets of the ready forms, and a role is neither. A set cannot bring a role; a test holds that for each box.
- `closes_month` works only for a real person, in the company the role is held in, for the one act that closes. A role that has the press by its name alone closes nothing.
- The other closed parts: the layout for rows of a report stands in all three lists now; `papers` on a report and `guess` belong to kinds that are no ready form, and stand in the list that counts for them.

**3. Live from the first day in the real sign-in, with no switch:**
- **MUST-FILL-1:** a save, a starting value or a button that would leave a text empty (or only blanks) that must be filled is refused, with the name of the field. Where a changed link has nothing to give, the old value stays and the page says so. A new record with "leave empty" ticked on such a field is refused.
- **ONE-COPY-1:** amounts below zero keep their minus in seven places where it could be lost. An agreed deposit nobody can read stops the press instead of counting as 0.00.
- **ONE-COPY-4:** "Save draft" on the approval form while a change goes live says "A change is still going live. Try again in a minute." instead of an error page. ONE-COPY-3 changes nothing a person sees.
- **FIRST-GUESS-1:** no guess; no server has a model. What comes: "chosen before" may take a date of the company's own to put old records in order, wherever "What a field starts as" is open; what is proposed on a line no longer goes by a field above it that this person is not shown; a screen reader says why a value was proposed.
- **LOOK-ONLY-1:** somebody without the right who presses on a record of another company hears "denied", whether the record exists or not. A form a person may not save says "You may read this record, but not change it". The two ready roles are offered on the role form only where `roleChoices` was opened, and without the closed boxes, by name.
- **TAX-BOXES-1:** five functions of bills and credits run with new text. For a code without the mark the entry is the same to the byte. The page of tax settings and the old tax report are given only to the local demo (`composition-root.ts`), so nobody can set the mark in the real sign-in.
- **YEAR-SLIPS-1:** nothing open.
- Closed: tax form, filing, papers for rows, the layout for them, the three boxes, the guess.

**4. The owner's table: complete, the counts are exact.** Functions: 29 new, none gone, 26 stated anew. Of the 29, 10 can be called by a login: 8 by the pages, 3 by the reading lists, one of them by both, so 11 rights. 19 are inner ones. 7 guards. 4 new tables, held to company and tenant, no login has a right on any. 2 new columns on tables that were there. No login, no policy, no column right, no schema right. Not named, harmless: the inner type `tax_row`. All 55 texts in the picture stand in 0446 to 0449, and all 29 new ones have a fixed search_path.
The five functions two pieces write whole (`open_item_post_account_plan`, `staff_member_closed_part`, `staff_part_waits`, `staff_choice_grants`, `bank_source_not_matched`) hold every line of the base and of the piece. The other 21 are the piece's text, and nobody else changed them.

**5. Tests and controls: not weakened.**
- By script: no test file and no test name of the base or of a piece is gone. All 9,358 controls are there; each quotes a text that stands exactly once in its file, and every test file it names exists.
- The number of controls that can be classified went from 2976 to 2997. Three names left the list of those read by hand, because their text now stands whole in 0448.
- Limits: none raised. `general-blocks.baseline.json` got six reasons, all of the report and document blocks. The gap "a forgotten choice after two records become one" is off the list of gaps, because the base answers it now.
- One change of the program in the join, and right: making papers when no page can be drawn answers with the refusal, not with "200 failed" (9685dcc13b).

## Traps for the next merges (git shows no conflict for the first five)
1. **The two lists of closed parts, with 296, 302 and 298.** Each states `staff_member_closed_part` and `staff_part_waits` whole, in a file of its own, so git says nothing. If 0448 and 0449 get higher numbers and keep their text, these parts OPEN: of 296 rules that go alone, several lists of lines, a customer of each line and what EXPLAIN-1 closes; of 302 also files that go along and "asked when"; of 298 a page that asks an engine and a role for an app. The other way round, papers for rows, the guess and the three boxes lose their line. The last number has to hold the rows of all, by script.
2. **298, `role_press_held` and `staff_choice_grants`.** 0441 of 298 exchanges words in the texts that stand; 0448 here states both functions whole, with the old words (`is_ai_employee`, no line for an app). If 298 comes after 300, both come out right by themselves. If 300 comes after 298, 0448 puts the old texts back: an app of a company with a role that has the box counts as a person and can close a month, and a role for an app loses its rights. Then 0448 has to be written from 298's texts: `is_not_a_person`, `app` and `appShared`, and `closeMonth` in both forms of `role_press_held`. The other way round only trap 1 bites: 0442 of 298 states `staff_member_closed_part` from 0432, so papers for rows and the guess would open.
3. **298, tables.** `program_guard_tables()` guards only the tables that are there. If 300 stands after it, call it at the end of the last migration, for `tax_returns`, `tax_return_entries`, `report_paper_sets` and `report_papers`.
4. **Later commits of 299.** 0438 and 0442 change under the same number (CURRENCY-1 cured). Nothing here states those functions again and nothing new here calls `posting_rule_worth_read` in its old form. Three files conflict, all tests. Take the picture and the pins of the company rules anew, do not merge them.
5. **Numbers.** 0446 to 0449 are also taken by 301 (0446 to 0452), 296 (0446) and 302 (0446 to 0448). Controls name the file: some arrive with an old name and no conflict, as in 299.
6. **Reader 316** is ROW_PAPER here and TRY_IT in 298. The program refuses to start, so it is loud. 296 and 302 also number the readers of pages (319 to 321); order them again.
7. **301:** no function in common after the base. `ledger-capability-executor.ts`, `document-editor.ts` and `step-catalog.ts` join by themselves; read those three. An online payment writes no tax line, so no box moves by it.
8. **296 and 302, reports:** `source-report-run.ts`, `source-report-body.ts`, `ready-source-reports.ts` conflict in earnest. Keep: papers and tax forms refuse a report of two sides, and "say what changed" adds no column to a paper. For the new lists of the bank in 296, "Reads the bank lists" opens none until `readBy` is written on each; which ones is the owner's.

## For the owner
- **Nothing of tax filing, papers for rows, the three boxes or guesses opens with this batch.** It may go in as a closed one.
- **Different from the first day:** a save that would leave a required text empty is refused now and names the field. Some saves that went through before will not.
- **Before filing opens:** whoever may read the books and post journals can file and take the last return back; sales in another currency are in no box yet; the accountant has to say at which rate they count.
- **Before papers for rows open:** a look at 800 suppliers holds the whole program up to 5.8 seconds. YEAR-SLIPS-2 has to cure that first.
- **Before "Looks at the books" is given to an outsider:** that person sees the customers and suppliers of all your companies whole, and every file on a record they may open.

## What I could not check
No test was run: green runs and red controls are the lane's word, and the whole suites are the full run's to answer. Speed of filing and of the papers is the word of the pieces' records. Trial merges show conflicts of text, not whether the joined program works. The part of 299 inside this tree was left to its own reader. The commits of the branch after this one were not read.
