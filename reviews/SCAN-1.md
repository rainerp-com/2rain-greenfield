Verdict: REVISE
98e6fe605ef225e6ef74498f9555a56a7b6431df

Design read of SCAN-1 with slice 1's code. Charter read at 98e6fe605 (only that file changed since 0c230ea497). Read only: nothing was run. "Charter" = `docs/execution/packets/SCAN-1-charter.md`, "record" = `SCAN-1.md`, "0378" = `db/migrations/0378_record_codes.sql`.
The shape is right: one engine that names no type, page or trade; a row per code that is only added and once taken off; every record read as the person; the lock, the index and the rights in the database hold. Five points before it goes on. Points 1, 2 and 3 touch slice 1; points 4 and 5 are words in the charter now and code later.

## Blocking

**1. RULE ZERO: the search now has two finders side by side, wired by hand, and no slice takes the old one away.**
- Where: `apps/web/src/surface-runtime.ts:2605-2623` asks `gateways.recordCodes.find` and after it `resolveLauncherScan` (`surface-launcher.ts:762`), whose six targets stand in our own code (`packages/domain/src/app/today.ts:107`, `inventory/warehouse-workspace.ts:94`). Charter 39-40 says item barcodes and the Warehouse scan box "both become this engine"; slices 1 to 7 (43-49) never do it, and record line 13 says "left, asked second".
- Example: 5901234123457 is a barcode alias of item A, unique across the business (`catalog/definition.ts:480-489`), and pickers find A by it (`app/order-entry.ts:72-86`). Somebody puts the same bars as a code on item B. The top bar opens B, the link box of a line takes A. From slice 2 on that is the wrong part out of stock.
- And: a code beats a number by design. Somebody who may edit shelves puts the code BRG-6204 on a shelf; from then on everybody who scans item BRG-6204 gets the shelf. Nobody is told, neither when it is added nor when it is scanned.
- Cure: ONE lookup, "which records does this text name", used by the search, link boxes, lines, buttons and import. It gathers codes, own numbers, item aliases and lot or serial numbers, each read as the person. One record: use it. Several: ask which, never the first. Adding a code that is already another record's own number, alias or tracking number is refused or says so (which record, only if the person may open it). Name the slice, not later than 2, in which barcode aliases move over and `launcher.scan.targets` with `resolveLauncherScan` is deleted.

**2. RULE ZERO: a block a company can switch on and nobody can use; its acts and its list are in no catalogue.**
- Where: Customize offers "Codes to scan" (`declare-record-codes.ts:122`) and its approver reads "Whoever may edit the record may add a code and take it off" (`:74`), while record line 24 says "a person cannot add a code on a page yet". Charter 9 gives the Codes part five buttons, but charter 23-26 lists only `countLine` and `goTo` as new entries; charter 50 says "Slice 1 needs nothing open".
- Example: a repair shop switches it on for its made-up type and finds no place to add the first code.
- Cure: add, make, take off and move are entries of `STEP_CATALOG` on contract(ENGINE-ACTIONS) 2 (move = off and on in one transaction, after a yes that names both records); the codes of a record are a source in `engine-sources.ts`, narrowed by the record, with its own `rests`, so a role can be kept from it. The page then knows them by ID only. Slice 1 is not joined, or is not offered in Customize, before that part and those buttons exist: it waits for batch 283 (RECORD-PARTS-1, BUTTON-ACTS-1). Correct charter 50.

**3. Company separation: putting a code on a shared record tells what a sister company has, and leaves it stuck.**
- Where: 0378:69, `OR company IS NULL` compares with the codes of ALL companies; the test asserts it (`record-codes.test.ts:187`). The approver was told the opposite: "who may not open the record is told that the code is not known".
- Example: Anna works only in company A and may edit shared items. She types guesses, or the bars of a rare machine. "This code is already on another record" means that company B has it. Also: B put the maker's bars on a kettle of its own, so the shared item can never have them; Anna is told "Take it off there first" and can neither see nor do that.
- Cure: a code for a shared record is compared with shared records only. A company's own code stays compared with its own and the shared ones, which everybody there shares. If a company then has both, the one lookup of point 1 asks which. No refusal ever rests on another company's record.
- Within ONE company the answer "already used" may stay: see answer (a) below.

**4. "Every scan takes out at once": the owner's yes covers that the part is not read first; it does not cover that nothing at all was shown.**
Points 14 and 24 want a person's own yes with its figures. A scan is a person's own act, but only if everything except which part is fixed and shown beforehand. Charter 57's limits (that button, own right, one posting a scan, approver reads it, Undo is a return) are right and not enough. Charter 10 still says "any action ... at once", on "any page" and with "no page open".
- Examples: a page left open by a colleague, or a scanner in a drawer that reads a label: stock is gone under his name. A label read twice within a second: two filters gone. The bars of a carton of 12: one taken out. A cable kept in metres: 1 metre taken out.
- Cure, written into the charter as the condition for slice 4:
  a. **Start.** One press "Take out by scanning" on the page of ONE record, which shows that record, the place, "each scan takes 1 <unit> out of stock at once", the day it is posted on and whose name it goes under. That press is the yes; the scans stand on it. It is bound to the person, session, company, record, place and version of the button, and ends on leaving the page, after a few minutes without a scan, at sign-out, and when the record, its stage or the button changes. A band stays visible with Stop. Never on "any page", with no page open, or from a link or tag (charter 30).
  b. **Quantity.** Exactly 1 of the stock unit. A part kept by length or weight, a code that stands for a pack, and a missing lot or serial number are asked, not posted. A serial goes once.
  c. **The same label again** within a few seconds: not posted; "Scanned twice. Take one more?" The key of charter 32 only protects a retry.
  d. **Shown after each scan:** part, quantity, unit, place, what is left, and Undo. Undo has its own key and asks the right to return; who lacks it reads who can.
  e. **Asked again under the locks at every scan:** right, stage, stock. Never below zero, also where the company allows negative stock on a form: then the scan asks. A closed period refuses and never picks another day. A slip that needs an approval cannot be set to "at once". Refused means nothing was written, said loudly.
  f. **Cost** is never on the scan screen for who may not read it: "not shown to you", never 0.00.
  g. The choice is not carried along by a copy or a starter: it starts as "gather" there and the company chooses again.
- **What may go at once is a closed list by a mark on the entry** (`atOnce`), absent = one press. `onlyByYes` and `posts` cannot say it: at 6c459ef95 `takeStock` and `issueBill` carry the same mark `posts`, and `handOver`, `return`, `endLost` and the clock carry none. With the mark: `goTo`, `countLine` (draft lines), and taking parts out under a to g.
- **Never at once, whatever a company chooses:** pay, make or issue a bill, credit, journal, sign, approve, send, report lost, take back or void, collect, hand over and return a booked unit, move stock between companies, count corrections, correct or remove time, merge, give rights. They get the ordinary review and one press. Stage moves with steps behind them too. Clocking oneself in waits for Q2.

**5. Stock and money: a scanner types into whatever box is selected and presses Enter.**
- Where: charter 14 and 17 say only what happens when the box "takes that type". Today only link boxes hold Enter (`surface-client.ts:759-773`); in any other box the browser sends the form.
- Example: Quantity (or Amount) is selected, a label is scanned: 5901234123457 stands in Quantity and Enter sends the form.
- Cure, before slice 2: the shared reader recognises a burst of keys ending in Enter or Tab, in every form. A scan never sends a form, never presses a button that has the focus, and never stays in a box that does not take it: the old value comes back and the scan goes the way of charter 16-20. A multi-line text box keeps the text without sending. If it cannot tell typing from a scan, Enter in a quantity or amount box does not send. Prove it with a quantity box and with the yes button in focus.

### The two points of the lane, judged
- **(a) "This code is already on another record", within one company: ACCEPTED.** Any unique field answers the same and also never says which record (`module-runtime-interpreter.ts:29353-29378`), a refusal without a reason would leave people stuck, and only who may edit a coded type can ask. Codes made here have 50 random bits: no guessing. Change the words: "This code is already in use here", with the record and Take off only for who may open it; and the approver's sentence (`declare-record-codes.ts:74`), which promises more than is true. Across companies: not accepted, point 3.
- **(b) `record_code_find` returns a record ID without asking the read right: ACCEPTED, it is the pattern here.** `docgen_raised_for`, `press_made`, `open_item_supplied_by_record` and `connection_links_for_record` do the same for the same login, and the caller reads each record as the person. EXECUTE is taken from PUBLIC and given to `north_star_runtime` only (0378:123-126); tenant and environment come from the trusted context. One caller exists (`postgres-provider/src/record-codes.ts:118`), the web gets only `find` after `mayOpen` (`:124-128`), and a company's sandbox code has no SQL. The control proves it. Keep it so: slices 2 and 4 go through the gateway, never to the function.

## Filed
- **A code for a button itself** (charter 10, "Clock out" on a wall) has no place: 0378:31 wants a record for every row. Kept in the design instead, it could be the same text as a record's code. Decide before the migration is on main: the same table, one live meaning a code.
- "Who may add and take off" (charter 9) is not a setting in slice 1: it is the edit right. That is the safe reading; see the questions.
- Not said in the charter: what a customer's link can do with a code. Write "nothing: a scan needs a signed-in person of the company". A tag's link carries the code only; after the sign-in one lands on our own path only, never on an address out of the link.
- A scanned address: the code is taken out only if it starts with this installation's own address and path; anything else is plain text, never opened, fetched or shown as a link. Text is already escaped and limited to 120.
- Case is ignored: two QR codes that differ only in case count as one, so the second is refused. A 12-digit number that is no UPC equals the one with a leading 0. Both are loud.
- An old label still sticks on the machine after its code is taken off and put on another record. When a code is put on that was on another record, say it: "was on Kettle 4 until 3 May". Same at "unknown": "taken off", if the person may open that record.
- `codesOf` does not say who added or took off, though the table knows; it stops at 200 rows silently; there is no limit of codes a record.
- Merged records: slice 1 leaves the code on the record merged away. Owed with slice 2: a scan must then name the kept one. Undoing a merge gives the codes back.
- Two equally narrow rules "cannot be saved": two CONDITIONS can both be true for one record and nobody can see that when saving. Then ask which.
- An unknown code and a hidden record: same words, status and page. The hidden one costs one read more; not worth a control.
- `editOf` (`record-codes.ts:50-62`) refuses a type whose edits ask two different rights with "nobody can edit its records": wrong words.
- Cost (point 8 of the notes): `recordCodeProblem`, `bindRecordCodes` and above all `recordCodesOffers` walk operations, queries, fields and relations again for each type, as change history does. Take one index. A company without the block pays no query: right.
- `goTo` changes nothing, so it fits "open a page" of the button better than an entry whose rule is to do something; BUTTON-ACTS-1 decides.
- `scan` stands in the address of the page, so codes reach logs and the browser's history. Fine for a name; do not put more there.
- **Order of the slices.** Before 283 is joined: the engine, the one lookup of point 1 and the reader of point 5. Slice 2 needs contract(ENGINE-ACTIONS) for `countLine`, not only PR 379. Labels (5) before the camera (3): without a label there is nothing to read in a yard.
- **Missing for the three trades.** Rental yard: scan units, then one yes for the hand-over of all of them; a unit booked elsewhere is named. Repair shop: an unknown code starts a new record with the code on it. Warehouse: a place scanned first and kept as "from" or "to", receiving, counting, and a quantity for each code (carton of 12). All as entries any type can use.
- Proof: today's test uses made-up types, but through the gateway; the proof by clicking (charter 53) is owed with the Codes part. Add: the same text as code and as number, Enter in Quantity, a double read, the page left open, a second company.

## Owner's questions
1. **Parts out at once.** The record gives the answer as "Company chooses". Please put the owner's own words and date there. We add one press at the start of scanning on a job ("each scan takes 1 out at once"). This keeps their choice; if they do not want that press, only they can say so.
2. **May somebody who may not edit a record put a code on it?** For example a yard worker who may not edit parts. That is a wider right: no until the owner says yes; then a tick a company sets on its own role, off by default.
3. **Clocking in by a tap** (Q2): one press, or the moment it is tapped. Until answered: one press.
