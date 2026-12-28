# SCAN-1 (charter, plan only): a code on any record, and what a scan does

Status: PROPOSED, 26 December 2026; batch and unit codes, and "any page, one page, no page", added on the 27th. Slices 1 and 2 are accepted and the first half of slice 3 built on packet/SCAN-1, on batch 283 (`SCAN-1.md` says what is still owed).

**Rule Zero.** Works on any record type a company makes, with nothing here naming a part, person, asset or work order. A company switches it on, sets it up and takes it off in Customize without us.

## Shape: one engine, one new block, three blocks widened
1. **Engine "record codes" (new).** Says what a code belongs to: a record, or one batch or unit of it (record plus its tracking number, LOT-SERIAL-1 and 2; a batch is not a record of its own). One table: code, how it is compared, record type, record, tracking number or none, kind (barcode, QR, tag), made here or came with the item, who and when, taken off when. A record, batch or unit has many codes; a live code names one of them.
2. **Block "Codes on a record type" (new, `declareRecordCodes`).** Switches it on for a type: may people add codes that came with the item, does the system make one for each new record, who may add and take off. Brings a Codes part to the record page (RECORD-PARTS-1): Scan to add, Make a code, Print, Take off, Move to another record.
3. **Button block widened (`addPopupActionRevision`, BUTTON-ACTS-1).** A new way to start a button: "when scanned". The company says three things. WHAT is scanned: any record of a type, records that meet a condition, or one code. WHERE: on one page, on any page, or with no page open (a tag tapped, a QR read by the phone). WHAT HAPPENS: any action, or open a page; at once or after one press. A code may also stand for the button itself, with no record: a sticker "Clock out" on a wall. The scanned record answers the button's `record` question. Everything it can do is an entry of `STEP_CATALOG`; scanning has no actions of its own.
4. **Document templates widened.** A QR or barcode element and label sizes. Today a template prints a logo, never a code. Many labels at once: TICK-ACT-1.
5. **Forms, link boxes and line tables widened.** Each takes a scan with no set-up.

Reading is a shared page part, not a block: handheld scanner (types and presses Enter), phone camera, NFC tag or QR opened as a link. All three give the engine the same thing: a code.

## What a scan does, in this order
1. A box is selected and takes that type: fill it.
2. The company's own rule, the narrowest first: one code before a condition before a whole type; this page before any page. Two that are equally narrow cannot be saved.
3. No rule, and one place on the page takes that type (a link box, or lines that link to it): fill it, or add a line. Several places: ask which.
4. No rule and no place: open the record. With no page open: the company's rule for "no page", else open the record. Unknown code: "Not on any record yet", with Add it to a record if the person may.
The page itself is the context. There is no hidden scan mode: a scanned person opens their job, and from then on scans land on that job.

## New catalogue entries (usable by any button, not only scans)
- `countLine`: one more on the open line for that record, else a new line with 1. A record that is a single unit is refused the second time, never counted to 2.
- `goTo`: open the record found by conditions (the one condition language of SMART-LIST-1), for example the open job this person is on. None: say so. Several: ask.
Already there: add a line, make a record (a visit), move a stage, hand over and return a booked unit, clock in and out for oneself.

## Rules
- A code is a name, never a right or a proof. The signed-in person's rights decide; a code of a record they cannot see answers as unknown. Codes and plain tags can be copied.
- A link only opens a page. It never changes anything by being opened (a forwarded link or a preview would act). The page shows one button.
- Nothing posts to stock or books without a yes. As it starts, scans gather lines and one Take press, which shows the figures, takes them out. A company may choose that each scan takes its part out at once (Q1).
- One scan, one result: each has its own key, so a retry after a lost answer adds nothing. The camera counts a code once until it leaves the picture. Every scan shows what it did, with Undo.
- No connection: the scan says it failed. No silent queue (north-star plan, mobile contract).
- Compare without case and spaces; a 12-digit UPC equals the 13-digit form with a leading 0. A handheld that reads our QR types the whole link: take the code out of it.
- Three levels, all live at once on one part: the kind (the maker's barcode), a batch (ours or the supplier's), one unit (its serial). The code scanned decides: kind = that part, and if the part is followed by batch or unit the free numbers are offered (the only one is taken by itself); batch = part and batch filled, one more per scan; unit = exactly that one, once. An asset that is a record of its own has its code on that record.
- A serial number is unique within its part, not across parts: a bare serial that fits several parts asks which. A batch code needs the part followed by batch: a one-way owner switch, and Tracking is fixed once the part has stock.
- Taken off stays in the history. Merge moves the codes to the record that is kept. An archived record keeps its codes until they are taken off.

## Absorbed
Item aliases of kind barcode, and the Warehouse scan box (fixed list of targets in code): both become this engine. A record's own number still works as a code.

## Taken from the design read (REVISE, origin/claude/review-SCAN-1 0f8d8d13f): all five points
1. **One lookup, `recordsNamed`** (runtime/src/named-records.ts): codes, own numbers, and the other names a list declares for its records. One record is used, several are asked. The search, link boxes, lines, buttons and import ask it and nothing else. A code that is another record's number, as far as the person may see, is refused. Lot and serial numbers join it in slice 2.
2. **Not joined, so offered nowhere, before a person can use it.** Add, make, take off and move are entries of `STEP_CATALOG` on contract(ENGINE-ACTIONS) 2; move is off and on in one transaction after a yes that names both records. The codes of a record are a source of contract(ENGINE-SOURCES) with its own `rests`. The page knows them by ID. Slice 1 lands after batch 283.
3. **Company separation.** A shared record is compared with shared records only; no refusal rests on what another company has.
4. **A scan that takes out at once (slice 5), only like this.** The owner is asked about the Start press by the orchestrator first.
   - Start: one press on the page of ONE record shows the record, the place, "each scan takes 1 <unit> out of stock at once", the day and the person. That press is the yes. It is bound to person, session, company, record, place and version of the button, and ends on leaving, when idle, at sign-out, and when record, stage or button changes. A band with Stop stays visible. Never on "any page", with no page open, or from a link or tag.
   - Exactly 1 of the stock unit. Length, weight, a pack, a missing batch or serial are asked. A unit goes once.
   - The same label within a few seconds is not posted: "Scanned twice. Take one more?"
   - Each scan shows part, quantity, unit, place, what is left, and Undo (a return, its own key, the right to return).
   - Asked again under the locks at every scan: right, stage, stock. Never below zero. A closed period refuses and picks no other day. A slip that needs approval cannot be set so. Refused means nothing written, said loudly.
   - Cost is "not shown to you" for who may not read it, never 0.00.
   - The choice is not carried by a copy or a starter.
   - A mark of its own on the entry, `atOnce`; absent means one press. With it: `goTo`, `countLine`, taking parts out. Never, whatever a company chooses: pay, make or issue a bill, credit, journal, sign, approve, send, report lost, void, collect, hand over or return a booked unit, move stock between companies, correct a count or time, merge, give rights, stage moves with steps behind them.
5. **A scanner in the wrong box (before slice 2).** The shared reader knows a burst of keys ending in Enter or Tab, in every form. A scan never sends a form, never presses the button that has the focus, and never stays in a box that does not take it: the old value comes back and the scan goes its way. If it cannot tell typing from a scan, Enter in a quantity or amount box does not send.
Also: a customer's link can do nothing with a code; an address is only read as a code when it starts with our own; a code put on again says where it was before; codes for a button itself use the same table, one live meaning a code, decided before the migration is on main.

## Slices, by capability
1. Engine, block, the one lookup, scan opens the record (handheld or typed). Then, on batch 283's contracts, the Codes part and its buttons.
2. The reader of point 5; then scans fill boxes and lines of every form, one line or one more of it, with Undo. Still owed of it: `countLine` as an act on the lines of a saved record, batch and unit codes, item aliases of kind barcode into the codes, and `launcher.scan.targets` out of the language (the search no longer reads it).
3. Labels, many at once; when goods arrive, one per batch or per unit.
4. Phone camera. Security read: camera permission and a reader script under the page's strict script rule; iPhones lack the built-in reader.
5. "When scanned" on the button block; `goTo`; taking out at once under point 4 above.
6. Links for NFC tags and QR: tap opens the page with one button. No app needed on Android or iPhone.
7. Codes from a file, in the import.
Labels now come before the camera, so "when scanned" is slice 5 (it was 4). Later, not here: shared tablet with badge and PIN, tags that cannot be copied, barcodes that carry lot and expiry.

## Proof
A made-up type named nowhere in code, all by clicking: switch on, add a code, print one, scan it into a link box, scan it three times into lines (one line, 3), open by condition, take the code off, scan again: unknown. One part, 10 in batch A and 5 in batch B, a code on each: two scans of A and one of B leave 8 and 4 after Take; a unit code scanned twice counts 1. Company B, without the block, unchanged.
Critical: storage, rights, company separation, stock.

## Questions for the owner
- **Q1 Parts out: ANSWERED.** The words, in the SCAN-1 session on 27 December 2026 (UTC). 06:06, owner: "note let me point codes and what codes do when on a certain page do anything or even when on any page or no page etc, build the plan and start work". Then asked: "May a company let a scan take parts out of stock by itself?", with the answers "Company chooses" and "Always one press". 07:20, owner: "Company chooses". The orchestrator confirms it once more with the owner before slice 5 (then called step 4) is queued. What follows is our reading, not the owner's words. Each company sets it on its own button: gather, then one Take (what a new button starts with), or every scan takes out at once. With the second the scan itself is the person's yes. It holds only where the company chose it, for that button, under the scanning person's own right to take parts out, one posting per scan; the approver of the design reads in words that a scan posts. Undo is a return, never an erased posting.
- **Q2 NFC clock-in.** Recommend: tap, then one press. Other: clocks in the moment it is tapped.
- **Q3 Shared tablet.** Recommend: later, badge plus PIN. TIME-CLOCK door 10 says each person signs in as themselves; until changed, a badge may put a person on a job or open their job, never clock them.
