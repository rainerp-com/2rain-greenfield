Verdict: ACCEPT
5366296945d5a1694173b94fee63fa67646b55f6

Round 5, a check of the fix only. Read: the ruling "FILL-FROM-FILE-2, ROUND 4" and the five commits after a331d07f7 (no merge among them). By reading only: nothing was run; every result is traced through the code by hand.

## The three holes of round 4
1. **Left column of a two-column sheet: closed at the cause.** A value in the column of names is now a cell of a table like any other (`at !== names`, file-proof.ts), so its rows are counted: Beta Ltd under `Customer name,Phone` and Repair under `Kind,Crew` say "one of 2 rows with values", in CSV and Excel. A value of the right column is read by its row's name only while every row below the first is a name (it shares a word with a field the form draws, or ends in ":"); otherwise the odd row is named.
2. **The heading above a list's values: closed at the cause.** A text above is named unless the fill really took that very cell as the value of the field beside it (`aboveNotes`, asked once all values are known). `Description,Weekly` / `Rental fee,100` and `Item,Grams` / `Weight,500` say "“Weekly” / “Grams” stands above it", whatever stands on the left. `Item,Steel` / `Weight (kg),100` stays "From file".
3. **Fields the fill leaves out: closed at the cause.** The page passes label, currency and unit of every field and record picker the form or pop-up draws, named by the same label function as the page. They are used for judging headings only: the prompt, the answer schema and the admission still get the fillable fields alone, so nothing more can be filled and the reader learns nothing new. `Customer` no longer proves Customer reference, nor `Amount` Discount amount; the PDF side uses the same names.

## The other questions
- **Does a plain, correct one-row sheet still read "From file"?** Yes. The table branch is unchanged for it, and a column that is any drawn field of the form no longer marks the numbers beside it, so the mark is now seen more often on real forms (`Customer,Fee` / `Acme,100` with a Customer picker is certain).
- **Tests:** genuine. Each hole has its test with the files of the review and their correct counterparts; the PostgreSQL test proves the page half with a bank field, a location picker and a pop-up. No older expectation was changed.
- **Controls:** 50 entries, each `original` occurs exactly once at the tip. The five new ones remove what they name and their tests would fail with the message declared. Two older ones (fill-route-uses-the-form-set, fill-form-currency-told) follow moved lines with the same mutation.
- **Anything else changed?** No. The currency and unit lookup moved into one helper with the same content; the record was shortened. No other file, grant, migration or limit was touched.

## Left, rare, and not worth another round
- In a list whose first line belongs to a field no file fills (`Customer;Acme` with a Customer picker), "Acme stands above it" marks what follows. Only strict.
- A reader that takes the heading "Weekly" itself as the Description would hide it; the person then sees "Weekly" on the page as the description. Listed in the record, with notes 1b, 1c and 2 to 7 of round 4.

## Join notes
- Surface reader 120 (`LAYOUT_FILL_SURFACE_READER`) is also MENU-VISIBILITY-1's (`MENU_VISIBILITY_SURFACE_READER`): renumber one, or a release that only hides a menu entry is refused.
- PostgreSQL shard 154 is provisional.
- app-server.ts: keep this packet's block AND pass `options.pageFailed` to `handleRequest`; git drops the "being updated" page silently.
- surface-composition.ts: keep both `taskLabel` and `renderPopupFillButton`.
- Both uploads (this one and the import) keep their own form-token check.
- package.json, repository-hygiene.test.ts and reachability-producers.ts each list `form-fill-proof.test.ts`; keep the producer order.
- AI-IMPORT-S1 merges this packet for `file-words.mjs`; "1,00,000" now reads as 100000 there.
- Two controls hold exact lines of surface-composition.ts: check that their `original` text still occurs once after the join.

## Not verified
- No test, control, type check or browser run was repeated; the lane's counts ("50 red and restored", 17 of 17, 3562 of 3562) are its own.
- No real model has read a file.
