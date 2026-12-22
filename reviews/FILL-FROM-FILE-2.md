Verdict: REVISE
b15c865f4a0a3a335ee1f34e71d375dbbece1402

Scope: the nine own commits f0836ff22..a42aba65b, the merge e7f31ab3a and the record, against base b242149d0. Read only; nothing was run.
The safety core is sound (see "Checked and holding"). Two defects let a wrong value reach the form as certain. Both fixes are small.

## Blocking

1. A date, a choice or a yes/no the reader only guessed is shown as "From file", with no "Check this".
   - Where: packages/runtime/src/file-read.ts:332-337 (`quotes`) and the guard after line 374 in `admitProposal`; `isCheckedKind` covers
     numbers and identifiers only; the page's words are at apps/web/src/surface-client.ts:1754.
   - A date passes when its quote holds ANY digit. A choice or yes/no skips the quote check altogether, so even an empty quote passes.
     None of the three carries `check: 'readByAi'`, so the page marks them as certain.
   - Scenario A: a PDF says "Visit date 03/04/2026". The reader answers 2026-03-04, "sure", quoting those words. The file means 3 April.
     The field shows 2026-03-04, "From file". Nobody is told that a day/month order was chosen for them.
   - Scenario B: the reader answers Due 2027-01-04, "sure", quoting "Invoice INV-204". It passes, because "204" holds a digit.
   - Scenario C: Kind = "Survey", "sure", empty quote. The mark is "From file" and its source text is an empty pair of quotation marks.
     test/unit/form-fill.test.ts fixes this behaviour in place: 'large job' with the quote 'size L' is expected to be filled.
   - Why it blocks: record claim 3 says a value "its quote does not hold" stays empty, and that is untrue for 5 of the 10 field kinds (date,
     date-time, time, choice, yes/no). The design (FILL-FROM-FILE.md section 6) asks for the check on every value. The older slice S2A
     sent a date not found in its quote to "unsure"; this packet loosened that and the record does not say so. S1's review already named
     the choice and yes/no half.
   - Fix: refuse an empty quote for every kind. Mark dates, times, choices and yes/no from a PDF or picture `readByAi`, unless code can
     prove them: the ISO date itself or an unambiguous written date in the quote; the option's own label in the quote. A numeric date with day
     and month both 12 or less is never proven. Correct claim 3.
   - Tests: the three scenarios above; each must be unsure or "Check this". Add one expected-red control.

2. "1.200" in a European CSV is filled as 1.2 instead of 1200, marked "From file".
   - Where: packages/runtime/src/file-table.mjs:410-417 and `csvCell` (449). A column counts as ambiguous only when a value holds a comma.
     A column whose only mark is a dot is never ambiguous and is read as a plain decimal.
   - Scenario: a semicolon export `Artikel;Gewicht;Preis` / `Stahl;1.200;3,50`. Preis is proven European (3.50). Gewicht has no comma, so
     the cell becomes the number 1.200. A quantity field in kg with 3 decimals takes 1.200, where the file says 1200 kg: wrong by 1000.
     Spreadsheet values never carry "Check this", so the page shows it as certain. Fields with 0 to 2 decimals are protected: they stay empty as "more decimals than the field".
   - This is the mirror of S2A review item 2, which ruled "ambiguous stays text". The lane's own test says "1.200" beside "1,200" proves nothing,
     but only covers it when a comma is in the same column. The control fill-thousands-separator claims more than the code does.
   - Fix: in a file not separated by commas, a column whose numbers are all one to three digits plus groups of exactly three after a dot
     ("1.200", "12.500") stays text unless that column proves its own style. In a file where another column is proven European, the same.
   - Test: the file above, expecting text for Gewicht; plus a column "1.200 / 1.25", which proves dot decimals. Add a control.

## Not blocking (one line each)
- The quote check for amounts is "contains": 250.00 passes on "1,250.00", 500 on "-500", and "2 50.00" joins into 250.00. These always say
  "Check this", so they are not silent; ask for whole-number and sign boundaries.
- "Not found in the file: Fee" is untrue when the file states the value but the field refused it (12.345 in a 2-decimal field from a PDF,
  "1,200" from a CSV, too long a text). Say "could not be used" for those.
- The page drops a value its control cannot hold (surface-client.ts:1725 and 1735, `none`): text of two lines in a one-line field, for example.
  The field stays empty but is not named, against claim 3.
- `fillableFieldIds` does not leave out fields declared in `surface.form.references` (item form: preferred location). The reader is told it is plain
  text. A name does not fit the list, but a record id printed in the file would select that record; when the list is unavailable, a name is
  typed into an id field. "Links to other records are not filled" needs this exclusion.
- A percent cell of 15% fills 0.15 as certain, also in a field called "Discount %". The source text says so, but only when opened. Mark it "Check this".
- The reader is not told a money field's currency or a quantity's unit, so EUR 100 can be proposed in a USD field ("Check this" only from a PDF).
- Nothing in the prompt asks for every file's value when files disagree, so that protection depends on the reader offering both.
- Hidden sheets, rows and columns are left out without telling the person; their fields read "Not found in the file".
- A second upload replaces an earlier filled value that the person left untouched, and "Not sure, not filled: X" can appear while X still holds the first file's value.
- Marks are lost after a refused save (listed by the lane). Close this before a real reader is switched on: the guessed values then look typed.
- Bank words are English only and miss "Remit to", "Beneficiary", "Payee account", "Wire", "Due date". The record should say it is a name guess.
- The two reading places are shared by every person in the process, and a slow upload may hold one for two minutes (others get a 429, so it announces itself).
- A date-time field without an owner-set zone is a text box needing a zone; the filled form has none, so Save refuses it, loudly.

## Controls
All 17 `original` texts occur exactly once and each names the message it must fail with.
- fill-hidden-form-closed proves only that the button is not drawn: that assertion fails first, so the route half of its claim is not shown red.
- fill-page-company-only uses an archived and an invented company, never an open company this person lacks (the record says so).
- fill-thousands-separator covers the comma only (defect 2). There is no control for the quote check at all (defect 1).

## Checked and holding
- Nothing saves by itself: the route invokes no write, the browser block never submits, and in a pop-up only the existing review read follows typing.
- Trust order: session, form token and same origin, then form, company through the person's own workspace entry, record read as the person, right to
  save; only then is the body read. Page and route share one field function. The system has no per-role field hiding to miss.
- File text goes only into labelled data parts. The reader gets short keys, no tools, no record data; a key outside the set is dropped by the server.
- Files live in memory for the request only; nothing is stored, and I found no logging of content, names or errors on this path. Nothing needs deleting.
- Sizes are checked before parsing; spreadsheets and PDFs are read in bounded workers; macros, encryption, DTDs and ZIP bombs are refused.
- No test or runtime code calls a live model: `FileReaderModel` has only scripted implementations and no deployment passes one.
- Hiding survives added fields, reseating and replay; the drafter has the same two actions. No migration, grant or permission. No existing test weakened.
- No industry word in runtime code; no owner-reserved ruling (tax, variance role, currency) was taken.

## Join notes
- Surface reader rung 120 is also taken by MENU-VISIBILITY-1. Renumber one: layout-admission.ts refuses any release at exactly this rung that hides no
  fill button, so a shared number would refuse a release that only hides a menu entry. (120 in line-stock.ts is the operation family, no clash.)
- Shard 179 already carries one test file on the base and more on several lanes; ci.yml, package.json, reachability-producers and
  repository-hygiene lists need regenerating.
- app-server.ts, surface-composition.ts, component-registry.ts, surface-client.ts, learn-tour's button list and both composition roots are shared files.

## Not verified
- No gate, test or control was run here; every count in the record is the lane's own.
- The compiled start, real browsers beyond the test as read, memory use with several large pictures, and how a real reader behaves.
