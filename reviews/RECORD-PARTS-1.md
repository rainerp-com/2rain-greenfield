Verdict: REVISE
d0838f955beb447df685a53226ed3a60f2b4d800

Design read of `docs/execution/packets/RECORD-PARTS-1.md`. The lane has pushed on since, so its contract and slice 1 were looked at too, up to e1df8d1aae949fb6c2d8ed2d5ffa0a3b5b3069a8; line references are to that commit. Reading only: nothing was run, timed or counted by a test.

Right, and to be kept: the page layout is widened (`addLayoutRevision`), no new change kind; a part is an ordinary member of `order`; no design changes a byte until somebody edits a part (`withDefaultParts`); a source that is gone leaves the part idle; the catalogue is asked once for a design and a test counts it (`knownForPages`, `sourcesByRecordType`), so the 90 s fault is not here; parts that are taken off or not shown at this stage are not read.

## Blocking

**1. The page still knows each engine by name, so a new engine's part stays blank.** `PART_READS` (`surface-runtime.ts`) is a hand-written table from source IDs to gateways, and `record-part-answers.ts` holds a function for each engine. That is the private wire of RULE ZERO.
Example: the lane's own made-up engine `test.tides` can be declared, offered, placed and approved, but nothing on the page ever asks it. The tests stop at the design and never draw it.
The other way round: no reader is registered for `northstar.due`, `.supply`, `.custody` or `.history`, so a list or report over "Due" ends in "has no reader" (`engineSourceReader`). All their columns are plain text too ("3 pcs", "2026-07-10"), so no list can compare "expected before today".
Cure: each engine registers its answer under its `provider`, in the shared reading half, asked for one record (the cure of SMART-LIST-1's review, point 1). The page loops over the sources that stand on it. Columns carry their real kind (date, quantity with unit, money with currency, record). `PART_READS` goes.

**2. Parts appear or move on a page the company has arranged.**
 a. A later engine: the design says its default "shows at the end until the company places it", and a test fixes that in place ("still speaks by its default"). Example: the company arranged its job page in May; in July it turns on "Due"; every job page gets a panel nobody chose.
 b. The first edit adds parts. `withDefaultParts` writes every default the type could have, but a page of fields alone shows only Due and Changes by default (`everyPage`). Example: on a plain "Trailer" page the owner renames "Changes", and "Who has it now" appears.
 c. The first edit moves parts. Defaults are written at the end of the layout, which is drawn before all panels that are still hand-made. Example: renaming "Due" makes "Changes" jump from the foot of the page to above "Profit and loss".
Cure: once a layout holds `parts` or `partsOff`, no default speaks. A new source is then only offered in Customize, and whoever approves the engine reads "not on these arranged pages: ...". The first edit writes exactly what the page showed. While hand-made panels remain, "the rest of the page" is one member of `order` that the parts keep their place around.

**3. Many of the pages cannot be arranged at all.** `isCustomizableRecordType` still allows only `custom_*` types and item, location, party, purchase order and sales order. Line pages have no layout either.
Example: "Tax code of each line", "Tax this customer is not charged", "Billed again" and "Held above the price" stand on built-in invoices and payments; "Journals still to be reversed" on the company page. As an entry they would still be fixed: no move, no rename, no taking off.
Cure: every record page may have a layout. Where the fields are closed, only `parts` and their place may differ from the base.

**4. An entry can name only an engine's source.** The brief says entries of the catalogues; note 19 says a company's own records and lines are rows too.
Examples: "Charge so far" is a FIGURE in SMART-LIST-1's contract and would have to be declared a second time as a source; "result -50.00" beside "hours 6.5" is two figures; "open jobs of this customer", or the lines of a made-up "Inspection" with only three columns, cannot be a part.
Cure: an entry is one of: a source, a figure of the catalogue, a fact of the record, or rows of a record type linked to this one (its lines included) through the same read a list uses. The condition stays "stage" until SMART-LIST-1's one language is there, then takes that and no other.

**5. The list of protective notices is missing** (brief, point 3), and one of them is said at no press. Read in the base:
| Notice | Said at the press? |
|---|---|
| 42, 43 reversal still to be posted | yes: closing the books is refused (`ledger.closeReversalDue`) |
| 47 returned, credit expected | yes: the review of the return says it (`document-stock-executor.ts:592`) |
| 58 tax not charged | yes: the review at Issue (`proofWords`) |
| 78 held above the price | yes: refused, or both figures before the yes (`held-worth.ts`) |
| 79 not to be billed | yes: the billing sentences (`bill-share.ts`, `charge-balance.ts`) |
| 89 lines without an item | yes at the bill (`chooseItemFirst`); say it for Take as well |
| 84 more is asked for than there is | while booking yes; when a unit is lost afterwards I found only this panel and the list |
| 45 due before this booking ends | **NO**: "a note on the page ... nothing is refused" (`surface-runtime.ts`, `dueBeforeBookingsEnd`) |
Not checked by me: 49, 50, 56, 61 (Signatures), 66 (Approval requests), 81.
Cure: this table in the record, completed. 45: the booking review says it. 84: the press that takes the unit away says it. Until then that part cannot be taken off, and Customize says why.

**6. A button cannot stand in a part yet.** cd72d29bb has the word `part` in `BUTTON_PLACES`, but `placeOf` never gives it, `checkEngineButton` refuses any other place, and no field says WHICH part. This record names no panel that waits for an action.
Example: "Use" on a row of Held money: the button may act on `{ row: source }`, but nothing ties it to the part "Deposits" rather than to another part over the same source.
Cure, one line in BUTTON-ACTS-1's member: `part: <part ID>`, required when `place` is `part`, and allowed for `on: 'record'` or a row of a source in that part; the button goes idle with its part. The engine's `ways` ("Order for this", "Let go: line 3") are a second kind of button whose words nobody can change: they become such buttons and `ways` goes.

**7. A missing right looks the same as "nothing".** For "Held for this record" and "Lines that have no item yet" a person without the right gets no rows (`held-in-part.ts`, `mayRead`: continue), and a failed read of these, of "Who has it now" or of "Ordered for" is caught and dropped. The part vanishes.
Example: a dispatcher whose read failed sees no "Who has it now" and takes the trailer to be in the yard.
Cure: an answer is rows, nothing, "not shown to you" or "could not be read". A part the company placed says the last two, in the same words whether there are rows or not. A column hidden by a right says "not shown to you" and is not silently left out.

**8. The proof and the numbers are not planned.** Owed: a made-up type AND a made-up engine named nowhere in the code, by clicking in the browser: add, rename, narrow, move, take off, one button in it; in two trades; with a person without the right, and Company B unchanged. The page budget test has no page with parts: add one with all of them placed, one read for each source, inside the page's one snapshot and at no more than today's ceilings. The record says how many panels are left after each slice.

## Can it replace the 43 of section B? (my sorting, from the count and the code)
- 28 by an entry, after points 1, 3 and 4: 41, 43 to 50, 53 to 60, 68, 69, 77 to 81, 84, 88, 89, 92.
- 14 wait for a button or an upload: 42, 51, 52, 61 to 66, 70, 71, 72, 76, 93. Pictures (61, 62) also need a way to show an image.
- 1 is on no record page: 67 (top bar). 43, 48, 84 and 88 ALSO stand on Today or in a list: a note or column there, SMART-LIST-1's.

## Filed
- "1 line has no item yet" became "Lines that have no item yet": wording only, but slice 1 changes what an existing page says.
- `without_item` offers only a finished sentence; give it line and words as columns.
