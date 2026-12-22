Verdict: REVISE
1a70ec4eb56ae61824c2fb8564b9e7c74b90706a

Round 2. Read: the first review (REVISE at b15c865f4), the rulings in FIX-252.md and the seven commits b15c865f4..1a70ec4eb (no merge among them). No repository test was run. The three pure files of the reader (`file-quote.ts`, `file-read.ts`, `file-table.mjs`) were copied to a private folder and called with small samples; every result below marked (tried) comes from that.

## The two blocking defects of round 1
- **B1, a guessed date, choice or yes/no shown as certain: closed for PDFs and pictures.** 03/04/2026 says "Check this: 3 April 2026 or 4 March 2026", INV-204 and an empty quote fill nothing (tried). Its new tests fail without the fix. Small leftovers in notes 1 and 2.
- **B2, "1.200" read as 1.2: closed for the two files of round 1, not closed for the ruling.** Below, defect 2.

## Blocking
1. **A value from a spreadsheet says "From file" even when the file itself shows it is another currency, another unit or another row.** `admitCell` in `file-read.ts` marks nothing except a percent cell. Each case is filled as certain (tried; the field is "Monthly fee", CAD, so the page shows `100.00 CAD`, "From file"):
   - a. `Site,Monthly fee (USD)` with `A,100.00`. Also `Site,Fee,Currency` with `A,100.00,USD`: the USD beside it is never looked at.
   - b. An Excel cell formatted `[$USD] #,##0.00`, `"US$"#,##0.00` or `$#,##0.00`, the usual way Excel shows a currency. `formatKind` in `file-table.mjs` drops the format, so neither the reader nor the person who opens the mark sees USD: the source text says only `100`.
   - c. `Weight (lb)` 100.5 into a kg field, and `Fee ('000)` 100.50.
   - d. `Site,Fee` with A 100, B 200, Total 300. Whichever cell the reader names (B's fee, or the total) is "From file". Code copies the cell exactly, but WHICH cell is the reader's guess. The same table in a PDF says "Check this".
   - Why it blocks: it is the class of B1, and the harm ruled blocking twice in AI-IMPORT-S1. Round 1 had the currency half as a note and the lane listed it; it did not say that Excel currency formats are thrown away.
   - Fix, marks only, no currency rule needed: give `FillField` the field's currency and unit (the surface has both, `logicalSuffix` draws them) and tell the reader; keep the currency and unit text of a number format on the cell; say "Check this" and name the difference when the cell's format, its heading or a currency cell in its row names another currency or unit, or one the code cannot compare; say "Check this" when the table has several rows under its heading, and name the row. Also name the currency in the PDF advice.
   - Test: a to d in `form-fill-sheet.test.ts`; one expected-red control for the currency and one for the row.
2. **"1.200" is still filled as 1.2, "From file", in two ordinary files** (`readCsv`, `file-table.mjs`). The ruling: never without "Check this" when the file has decimal commas elsewhere or a semicolon.
   - a. Decimal commas with a sign or unit are not seen, because `EURO_PROOF` wants a bare number. `Artikel,Gewicht,Preis` with `Stahl,1.200,"3,50 €"` gives 1.200 (tried; the same for `"3,50 EUR"`, `"+3,50"`, `"1,5 kg"`, `"1.234,56 EUR"`). Programs that export shown values separated by commas write such files.
   - b. In a list of names and values, one other number "proves" the column. `Feld;Wert`, `Revision;2.1`, `Gewicht;1.200`, `Preis;3,50 €` gives 1.200 (tried; a time `9.30` does the same). That is the natural layout of a file for ONE form.
   - Fix: look for a decimal comma inside any cell, ignoring signs, currency and units. Let a dot prove a column only when the column holds one kind of thing (not a name/value list) and the file has no decimal comma anywhere; otherwise text or "Check this" with both readings.
   - Test: the two files, and a second kill on `fill-dotted-thousand`. Today's tests use only bare numbers.

## Every kind of value: is an uncertain reading marked before saving?
| Kind | PDF or picture | Spreadsheet |
| --- | --- | --- |
| Date, day/month order | Yes, both readings named | Yes: text dates stay empty and are named; real date cells are certain |
| Two-digit year, time without am/pm | Yes | Empty and named |
| Number, other separators | Yes, always "Check this" | **No, defect 2**; "1,200" and "1 200" stay empty |
| Percent | "Check this" in general words | Yes for an Excel percent; "15%" as text stays empty |
| Negative, bracketed, "500-" | Yes; (500) names 500 and -500; "500-" as 500 in general words | Typed negatives right; bracketed text stays empty |
| Another currency | "Check this", currency not named | In the cell's text: empty. **Heading, next column, number format: no, defect 1** |
| Another unit, thousands | "Check this", unit not named | **No, defect 1** |
| Choice, yes/no | Mostly; notes 1 and 2 | Exact label only, else empty and named |
| Link to a record | Never offered, on forms and pop-ups | The same |
| Blank cell | Empty, "Not found in the file" | The same; also for a formula without a stored value |
| Hidden sheet, row, column | Not applicable | Not read; one general sentence says so |
| Several rows, totals | "Check this" for numbers; names, dates, choices certain | **No, defect 1d**; only two answers from the reader are "disagree" |

## Currency beside AI-IMPORT-S1
The same harm exists, wider in one way: there a heading `Fee (USD)` or a column headed Currency is refused and only other spellings got through; here nothing is compared, so the plain spellings pass too. Narrower in another: it is one form, the person sees the value and saves it. `$100.00` or `100 USD` inside a CSV cell is refused and named, correctly. The "what currency does this text name" reader asked for in that review should be one shared function used by both packets.

## The questions asked
- **Saved without the person?** No. The route invokes nothing, the page never submits, putting marks back does not even send a change event. The browser test counts posts and stored rows.
- **A hostile file?** Cannot hold the server. Spreadsheets run in a process with 1 GB, 4 s of processor and a 5 s clock; eight cells of 32 KB of digits took 4.9 s here, so such a file ends in the "took too long" refusal. The new quote rules run on the server's thread but on at most 200 characters: worst of 77 hostile tries 9 ms. Two readings at a time, so one person can make others wait (listed).
- **File text as an instruction?** No. It reaches the reader only as labelled data; the reader has no tools; the new words on the page are set as text, never as page code. A file can still talk the reader into a wrong value: the marks are the only defence, hence defect 1.
- **Marks after a refused save:** they hold, for a form and a pop-up, and nothing stays in the browser.

## Not blocking
1. `proveYesNo`: "Paid: Yes | No", a form nobody filled in, proves No, because `|` counts as a start (tried). Remove `|`. Do this one now; it is one character.
2. `proveChoice` is certain for the opposite: "Not urgent" for Urgent, "No repair needed" for Repair, an unticked "[ ] Survey" for Survey (tried). An empty tick box or a word of denial in the quote should say "Check this".
3. Plain text is still "contains": "Ann" from "Annette Smith", "Room 1" from "Room 12", "CAD" from "Cadillac" are "From file" (tried). Ask for whole words.
4. After an edit is SAVED, the answer is the same edit form with the same key, so by reading the page says "Not saved yet. The marked fields came from your file" under "complete". The test covers a create and a pop-up only. Restore marks only on a page that carries a refusal.
5. In a column that writes decimal commas, a text field gets the converted number: article "12.345" becomes "12345" (tried). Text fields should take the cell as written.
6. "3 to 4 April 2026" proves 4 April (tried). `2026-03` from a CSV passes `isCalendarDate`; the date box then refuses it, so it announces itself.
7. The mark "File says: ..." beside a person's own value does not show that the reading is doubtful until it is pressed.
8. The round 1 notes the lane lists as follow-ups stand (second upload, bank words, shared reading places).

## Controls
All 23 `original` texts occur exactly once, here and on the joined tree, and each removes what it names. Not covered: defect 1 (none), defect 2 (bare numbers only), a yes/no without its own words, whole numbers and signs in quotes.

## Join notes for packet/BATCH-253 (tried without a checkout against 6c350416c)
- Six files conflict. `ci.yml`, `package.json`, `reachability-producers.ts`: regenerate with `node scripts/regen-shared.mjs`. `staff-browser-fixture.ts`: keep both options.
- `app-server.ts`: keep the packet's block AND add `options.pageFailed` as the last argument of `handleRequest` inside `page()`. Taking the packet's side alone compiles and silently loses the "being updated" page.
- `surface-composition.ts`, the pop-up line: keep 253's `taskLabel(session.action, renderData)` and the packet's `renderPopupFillButton(...)`.
- The fill route has its own error path: during a go-live a person reads "The file could not be read. Try again." Nothing is lost, but use the same words.
- Surface reader number 120 is free on 253 (highest is 119) but MENU-VISIBILITY-1 uses it too: renumber one, or a release that only hides a menu entry is refused.
- With AI-IMPORT-S1: seven shared files; only `package.json` and `reachability-producers.ts` conflict. Both rewrite the POST part of `app-server.ts`, where its multipart upload and this JSON upload must each keep their own form-token check. The rule "only two places read CSV" still holds. Both decide for themselves what "1.200" means; use one answer.

## Not verified
- No test, control, type check, build or browser run was repeated; the lane's counts are its own. The joined tree was compared as text only.
- Note 4 was traced by reading. No real reader exists, so how often it picks a wrong row or an unticked box is unknown.
- The sheet process's limits were read, not exercised; the timing was taken outside it.
