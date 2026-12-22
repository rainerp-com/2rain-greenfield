Verdict: REVISE
3490a5ea0e2a186df424bb03e85c4b06c80d4d49

Round 2. Read: the first review (REVISE at 7cd37563d) and the six commits after the merge, baa690e07..3490a5ea0. The merge baa690e07 has exactly the tree git makes by itself; nothing was changed by hand in it. By reading only; three small expressions were copied by hand, run for their answers and timed. `plan.ts` is `packages/runtime/src/import-profile/plan.ts`; `provider` is `packages/postgres-provider/src/record-file-import.ts`.

## The two blocking defects of round 1

- **B2, the pattern that held the server: closed at the cause.** The slow pattern is gone, a number is at most 64 characters, a cell 8 KB, and parsing, profiling and planning run in a worker ended after 5 s. See "The worker".
- **B1, US dollars stored as Canadian dollars: closed for a column headed Currency, not closed for the harm.** The two files of round 1 are refused now. Three other ordinary spellings still get through without a word. Below.

## Blocking

1. **An amount the file says is in US dollars is still stored as Canadian dollars, and the page shows matching totals in CAD.** Record claim 4 says a differing code in the column, the amount or its heading refuses the row. In every case below the field is Monthly fee, fixed CAD, and nothing is refused, asked or marked.
   - a. **A currency column with another heading, once it is matched to a field** (`plan.ts`, `currencyColumnsOf`). Without the word currency, ccy or cur in the heading, a matched column counts only when more than half of its cells are codes in CAPITALS.
     Scenario, the same journey as round 1: `Code,Site name,Monthly fee,Devise` with `D-1,A,100.00,usd` and `D-2,B,200.00,cad`. Unmatched, D-1 is refused, correctly. Press "Preview new field Devise", approve it, import the same file: the column finds its field, no row is refused, the page says 300.00 CAD and 300.00 CAD, and 100 USD is stored as 100 CAD. The same happens in capitals when half the cells are unreadable (`USD`, `?`), matched or not.
   - b. **The amount's own heading** (`headingCurrency`). Only capitals count, and in an all-capitals heading only the last word. `Monthly fee (USD)` is refused, but `monthly_fee_usd`, `Fee (usd)`, `USD FEE` and `FEE (USD) PER MONTH` name nothing. `monthly_fee_usd` is how most systems write such a heading in an export. The person matches it to Monthly fee and 100 USD is added as 100.00 CAD.
     `Fee (US$)` and `Fee (USD $)` are read as a bare "$". The person is asked, so it is not silent, but the page then says the file "does not say which dollar", which is untrue.
   - c. **The file's own total row** (`readRows`; the profiler's `isSumOf`). `Code,Monthly fee` with `D-1,100.00`, `D-2,200.00`, `Total USD,300.00`: the row is recognised as the total, agrees, is listed as "row 4, total row", and its USD is never looked at. Nothing needs matching by hand here. `Total,$300.00` over unmarked rows also asks no "$" question. (`Total,300.00 USD` in the amount cell is refused, correctly.)
   - Fix: one reader for "what currency does this text name", used for cells, headings and total-row labels, that ignores case and splits at `_`. Decide that a column names currencies from all codes it can read, in either case, matched or not, and also when only some cells can be read. Compare a left-out total row like any row. Where a code is also a word (ALL, TOP, TRY), ask once for the file as "$" does; do not drop it in silence.
   - Test: the files above in `test/unit/file-import-plan.test.ts`, each refused or asked about, and one expected-red control each for a, b and c. No test or control today has a lower-case code, a matched column with another heading, an all-capitals heading or a total row that names a currency.

## The questions asked

- **Every amount path compared?** Cell code: yes. Column headed Currency, matched or not, blank or unreadable or mixed cells: yes, row by row, refused. "$" in a cell, heading or currency column: asked once, and Confirm is refused without the answer. Per-record currency: compared with the column matched to that field and summed per currency. A file that names no currency: the check page shows the currency the records were given. Not compared: the three in defect 1. A plain number field compares nothing; the record lists that for the owner.
- **The worker.** It is ended in every case (`finally`, awaited), so its memory goes back. A crash, running out of memory (128 MB) or ending without an answer becomes an error on that one request, not a server crash. It gets the file and the field names only: no database, no environment. A slow start is a refusal, never a wrong result.
- **The same file twice?** Nothing is added twice. Rows alike inside one file are asked about and nothing can be confirmed before the answer. The answer is part of the confirmed terms. Sending the file again asks again only for rows not yet added.
- **The company?** Named on each step, on Confirm and on the result, and tied to the confirmation (gap in note 1).
- **A new way to store something not confirmed?** None found. The "$" columns, the repeat answer, the rows left out as copies, IDs, totals and matching are all in the terms; a changed file, answer or company rolls back. The "Already added" answer writes nothing and needs every row to have its record.

## Not blocking

1. If the company's name cannot be read, or the release has no company record type, the page and the button simply leave the company out (`companyOf`). Refuse Confirm, or say so. For a record type all companies share, "Into X" and "Add 3 records to X" is not true: the records are everybody's.
2. There is no cap on how many files are read at once. One signed-in person sending 40 together starts 40 workers, each allowed 128 MB. The other three workers in this package have no cap either, so it is not new in kind, but this one is reached by an ordinary upload. Two or four at a time would do.
3. `proposeColumns` still runs on the server's own thread and compares every heading with every heading. 64 headings of 3,900 characters (under 256 KB) took 0.3 to 0.7 s here. Run it in the worker, or cap a heading's length.
4. `numberedRows`: a last row without a label that continues 1, 2 is now a record. `Name,Bays` with `A,1`, `B,2`, `,3` adds a third record with 3 bays when Name is optional. The ruling asked for 1, 2, 3 to pass; a row whose other cells are all empty could still be refused.
5. For an amount whose currency is on each record, the "$" question says the field is "a number without one currency of its own" and "the currency shown here", and shows none beside it.
6. The worker's `exit` refuses at once. `logic-block-runtime.ts` notes that a clean exit can be seen before the answer. If it happens the person reads "permission denied"; nothing is stored.
7. The route still turns any error into a 403 "permission denied" page (`app-server.ts`). The commit itself is no longer affected (`uncounted`), but the sidebar's company is now read after it: if that read fails, the page says "permission denied" although the rows are in.
8. Notes 6, 11, 12, 13, 14 and 15 of round 1 stand and are listed in the record.

No permission, grant, migration, AI exception, dependency or model call was added. No industry word is in the added runtime code. No currency rule was decided for the owner beyond the "$" question the ruling asked for.

## Controls

- All 15 `original` texts occur exactly once, and each control removes or breaks what it names. `file-import-currency-matched` and `file-import-currency-unreadable` are genuine for a column headed Currency; nothing covers defect 1.
- `file-import-read-unbounded` ends the worker while it starts (1 ms limit). It proves the timer, not that a pattern already running is stopped; Node's own `terminate` is relied on for that.

## Join notes for packet/BATCH-253 (tried without a checkout against 64b706de5)

- Four files conflict: `pilot-composition-root.ts` and `component-registry.ts` (import lines only: keep both sides), `package.json` and `reachability-producers.ts` (regenerate with `node scripts/regen-shared.mjs`; the unit file follows the producer order).
- **Two places join without a conflict and would be wrong:**
  - `app-server.ts`: batch 253 sends every page failure through `failedPage` and `seen(view)` so a person reads "being updated" during a go-live. The import route arrives with its old plain 403. Wrap it the same way.
  - `staff-import-field.ts` catches only `CUSTOMIZE_ACTIVATION_UNVERIFIED`. Batch 253 also refuses a save with `CUSTOMIZE_RELEASE_BUSY` after a wait. Use its `staffSaveWaits(error)`, or that save shows a permission page.
- On the joined tree I counted the target text of the 161 controls that point at files this packet touches: each occurs once, except three on `package.json`, doubled only by the conflict markers. AIM-1b's controls on `exact-decimal.ts` and `profile.ts` are unharmed; run them again because the number reader changed.
- The worker file is found beside its parent. Anything that packs the server into one file must carry `record-file-read-worker.js`.
- The 5 s include the worker's start, and from source it loads tsx first. On a loaded runner `staff-file-import` (also its own "under 5 s" check) can fail for time alone; look at the load before the code.
- Both PostgreSQL files still name their suite provisionally (about 145 s and 160 s).

## Not verified

- No test, control, type check, build or browser run was repeated; the lane's counts are its own.
- Defect 1 was traced through the code. For b and the label in c, the heading and total-label expressions were copied by hand and run; the import itself was not.
- The worker's behaviour under many uploads at once, and its real memory use, were not measured.
- The joined tree was compared as text only; it was not type-checked.
