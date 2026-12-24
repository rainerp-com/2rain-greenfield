Verdict: REVISE
b37e3bf138c93a4dc12a7693e37dcfc5e500f5b6
# NUMBER-OWN-1: independent review (reading only; tip b37e3bf13 against 28e63b0b0; nothing was run)

The core is sound: one lock for each series, held to commit; the highest number is read after the lock, archived records too, in the record's own company; no input can carry a number; "Give numbers" goes through the type's own Edit, one transaction for each record, with a history line. Three defects stand in the way. Each needs a small fix.

## Blocking

**B1. A type with more than 10,000 records cannot go live with numbering, and nobody is told before the approval.**
`packages/compiler/src/storage.ts:1128-1142` adds a `reportAccess` index for the number. On a type that is live already, that index is `deferredOnlineFamily`, and `module-storage-materializer.ts:1574-1603` refuses it above 10,000 rows (`report-index-build.ts:8`; the environment variable can only lower the limit). The count covers every tenant, because the table name is a digest of the type's ID (`module_table_exceeds`, migration 0061).
The check that says this early, `previewReportIndexes`, is asked only about `publishedReports` (`customization-service.ts:3560, 4932, 6194`), so never about numbering.
- Example 1: a customer has 12,000 jobs. The draft is accepted, the approver reads "the next record gets J-0101" and approves. Go-live then stops with "... exceeds the locking index ceiling of 10000 rows and requires an online build", after the attempt has begun. By migration 0219's own account, an attempt that fails for good holds back the company's later storage reviews until it is settled.
- Example 2: customer A has 5 jobs and customer B 10,001, both in `custom_jobs`. A cannot number its 5.
- Ruling D6 speaks of 50,000 records of one company. The measuring script does not see this: `test/performance/own-number-next.ts` installs the type with numbering already on and only then inserts the 50,000 rows.
- Fix: numbering must work on a type of any size. Either build the index without holding writes, or leave it out where the table is too large (the query is correct without it) and measure that case. If a limit remains, refuse in words at the draft and again at the approval.
- Test: 10,001 rows first, then draft, approve, go live, create, "Give numbers".

**B2. A typed number with a space at its end is not seen, so a second record gets the same number.**
`typedNumberPattern` (`module-runtime-interpreter.ts`) is `^[Jj]-([0-9]+)$`. The same pattern decides the next number and whether a start is free (`highestNumbers`). Nothing trims a typed text: not the form (`surface-runtime.ts:11418-11419`), not the file import (`record-import-csv.ts`, `finishCell`).
- Example: old jobs come in from a spreadsheet as `J-0101 ` to `J-0150 `. The approver's text itself says to bring old records in from a file first. Start 0101 is accepted, because no number is seen, and the next job gets `J-0101`. Two jobs then read J-0101 on every page. The unique key does not help: the folded texts differ by the space.
- This breaks "no two records get the same one", in silence.
- Fix: let the pattern take white space before and after (`^[[:space:]]*...[[:space:]]*$`), in this one place for both uses.
- Test and control: `J-0150 ` and ` j-0150` stored; start 0101 is refused and names 0151; after start 0151 the next is J-0151. The control takes the white space out of the pattern.
- `J0150` and `J 0150` (no dash) are not seen either. They are different texts, so I do not block on them, but see N1.

**B3. "Get one in order" does nothing on a company-owned type whose number field is unique across all companies.**
`apply/declare-numbering.ts:129-132` gives such a field scope `tenant`. The list of a company-owned type always passes its company (`surface-runtime.ts:1866, 2597-2606`), and `give-numbers.ts:125` answers null when a `tenant` series comes with a company.
- Example: Jobs belong to a company; "Job number" is optional and "unique everywhere"; 40 jobs have none. The owner picks "Get one by a press on their list". The approver reads that somebody presses "Give numbers" on the list. The link never appears, and the page's address with the company says "Every record has its number", which is false. Nobody can type a number either, because the field has left every input. The 40 jobs stay without one.
- Fix: tell apart the company whose records are listed and the series that is counted. A company-owned type always takes a company, for the records and for the right; the series alone is counted over all of them.
- Test: two companies, such a field, two blanks in each; the press in company A numbers A's two only, after the highest of both.

## Smaller points (not blocking)
- N1. Values in the chosen field that hold digits but do not count (`J0150`, `J 0150`, `J-0150A`) are not mentioned. One sentence to the approver, "12 values do not have the form J-0000 and are not counted", would show a wrong start in time.
- N2. The start is compared with the highest number of ALL companies (`startProblem`, `highestNumbers` grouped by company). If company B stands at J-0900 and A at J-0150, the owner must start at 0901, so A jumps from 0150 to 0901, and the refusal shows B's number to somebody who may only know A. The sentence should at least say that it is another company's.
- N3. Numbered in "Job number" and called by it, then taken off, then numbered in another field with name "yes": the name key and the selection are written a second time under the same IDs (`callByNumber`), so the package check refuses with `CANON_ID_DUPLICATE`, not in words a person can use. Replace the old key.
- N4. `writerOf` does not look at the values a move asks for (`argumentFields` of a transition or its approval). If "Accept" asks for "Job number", numbering is accepted and the move goes on naming a field its input no longer has. Refuse it in words as for buttons.
- N5. Changing only the number of digits (start `101` in place of `0101`) gets no sentence for the approver.
- N6. After the change a list of visits shows "Gate" for a job without a number, but searching that list for "Gate" no longer finds the visit: `searchPredicate` reads only the number for a linked record.
- N7. `?numbers=...&company=<any ID>` reads the count before it asks for the right. A person without the right in that company learns from 403 or "Every record has its number" whether it has blank records. Ask the right first.
- N8. An error with no known reason (for example two deadlocks in a row) ends the press with an error page, without saying how many were given. Nothing is lost; the next press goes on.
- N9. The design's point 3 ("no storage changes" on an existing field) and point 4 (numbered at the next create) are no longer true; the final record must say what is built.

## Claims without a test or control that proves them
- D1: no control for "a number that is there is never written over" (the condition in `numberEarlierRecord`), and none for the right to press. Both have tests.
- D3: tested are the page, the assistant's channel, a button, a move that presses it, a move that opens a record, and a repeated request. Not tested: a repeating draft, a copy, a file import that really runs, a customer's link, an automation. By reading, all creates of a header record pass `assignDocumentNumbers`; the record should list each way or say that it does not exist for these types.
- D4: the words are tested on a hand-made import state, not by a file after go-live. A header other than the field's label ("Job No.") is not told; the column is shown for a choice.
- D6: the script exists; the plan and the times are not in the record yet. See B1.
- D7: a good test (the old release's save is waited for, a late page is refused). No control: say which older one holds it.
- "Give numbers" on a type every company shares is never pressed in a test.

## Controls
Each `original` occurs once, and the nine mutations remove what they name. The three older numbering controls (SALES-PARITY) keep the same mutation at the moved place.

## Checked and found right
- Two at once: the transaction is read committed and the maximum is read after the lock; twelve at once are tested without a unique key. A rolled-back or repeated create uses nothing up.
- Taken off and added again: the start is checked against the table, also after a rollback.
- Built-in types and invoices: `nextNumberNow` without a scope sends the same text and pattern as before; the number at Issue is untouched. The index and the name rule touch only an owner's numbering.
- Reader 210 is asked for only by a release with an own scope; an older server also refuses the unknown key.
- The key `declareNumbering` is on the closed list of the real sign-in; the database admits only named kinds.
- The old name: types an owner built have no "names only" readers, so the stand-in name opens nothing new.
- Lines and platform-made types are refused; layouts, pop-ups, steps, rules and buttons added later leave out or refuse a numbered field.

## For the join
Reader 210; `company-rule-pins.json` (targets, schema, words); `kept-records.test.ts` moved to shard 357; `ci.yml` and `package.json` are derived files; the list of doors that mint a grant has one more.

## Not verified
No test was run. Company B's bytes: only that the pins moved, not the two texts. Whether a saved form layout that places the number field still compiles after numbering.
