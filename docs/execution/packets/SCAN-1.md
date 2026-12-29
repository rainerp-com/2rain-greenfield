# SCAN-1 — a code on any record, scanned on any page, and scans that fill forms

Status: BUILT (gates green in lane; full CI rides the orchestrator batch; taking out of stock at once by a scan waits for the owner)
CI tier: pull request
Branch `packet/SCAN-1` from `packet/BATCH-281` 4a582e075; main c846b14d4 (batch 283, the screens) is merged. Critical: one migration, grants, rights, company separation. The plan: `SCAN-1-charter.md`.

**The test of RULE ZERO.** The blocks are "Codes to scan" (`declareRecordCodes`), the part "Codes" of a record page, and four acts behind a company's own buttons, on any record type with a page and an edit. Yes: a company turns it on, words, places, moves and takes it off in Customize without us. A scan fills any form by what its boxes take. Nothing here names a part, a person, an asset or a page.

## Where this stands
Slice 1 ACCEPTED at 50d2786ef, slice 2 at 971e1c1b2. Slices 3 to 7: REVISE at 1a3a41007, ACCEPTED at 085250986 (`review-SCAN-1-slices-3-7-2`); what that read said to take along is cured, each red first (below). Taking out of stock at once by a scan is the owner's and not built. No right, grant or role beyond the eight EXECUTE grants; no package.

**The eight EXECUTE grants to `north_star_runtime`, for the owner's yes.** `record_code_add`: puts a code on a record, batch or unit, for who may edit that type in that company. `record_code_make`: makes a new random code and puts it on, under the same right. `record_code_remove`: takes a code off, under the same right; the history stays. `record_code_move`: takes a code off one record and puts it on another, with the edit right on both, never between two companies. `record_code_standing`: says before a yes whether a code is free, and where it was last, to who may edit. `record_code_did`: says what this person's own form did, and nothing of anybody else. `record_codes_of`: lists the codes of one record for who may read that type; those of batches and units only when the program says that this person sees them. `record_code_find`: says which record a code names in one company; the program reads that record as the person before it tells anything.

## The cures of the read of slices 3 to 7
1. A scan that opens a page keeps those after it in the tab, for this person and company, three minutes at most. The next page takes them in their order, or names them; it is left for none of them. Leaving a page otherwise names what was not taken. The camera window says "Read" only when a page answered, else "Not taken, scan again"; the pages of the tab follow each other on its channel.
2. The number of a unit or batch goes along (`scan:`, `count=`, the answer of a button). It fills the box an act of the design reads as the number; without one that is said. A unit is on a list once, also after it was saved and opened again; a batch is counted on. The units of a line without a box are remembered by the running server (the last 10,000 lines), not stored: a restart forgets them. To keep them for good needs a table and a ninth function grant: FOR THE ORCHESTRATOR, not built.
3. `record_codes_of` leaves out what is not for this person before its limit, gives the record's own codes first, and finds one by its ID or by what stands on it: the part "Codes" has a box to look (`RecordPartAnswer.look`, for any part). On the page of a shared item a press now has the page's company; before, no code of a unit came off there.
4. "Scan with the camera" is `openCamera` in `STEP_CATALOG`: `window`, an act that only opens one, on any page, list or part, or on every page (`everyPage`). Turning the camera on brings it once: moved or taken off, it does not come back with a second type. A second one for every page is refused in words. The list of hand-made pages did not grow.
5. A tag's address looks up codes first, in all companies: 50 ms where it took 3 to 6 s (21 companies, ten types of a company's own); an unknown one still takes 3 s, and says that numbers are looked for in 20 companies. "What came in" with 100,000 receipts: under 0.5 s, left as it is. A camera code with no place on the page is said, and a second one does not push the first out of a box. Two receipts of one batch, ticked: one code (test). Every answer of the server has a camera rule. Filed: two rows of a file whose codes differ only by a space both pass the check, and the second is refused, by its row, at the import.

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| Parts of a record page (RECORD-PARTS-1) | used | the codes a record has, and had, are two sources of `engine-sources.ts` (`record-code-source.ts`), each with its own `rests` |
| Buttons of a company (BUTTON-ACTS-1) | used | `addCode`, `makeCode`, `takeOffCode`, `moveCode` in `STEP_CATALOG`; an ask may say that it takes a code |
| Item aliases of kind barcode; the warehouse scan box | to be absorbed; replaced | items only; both ask the one lookup |
| Buttons of the catalogue | WIDENED | an act may open a window, and stand on every page |
| Link boxes, pickers, line tables | WIDENED | each says which type it takes (`data-takes`, `data-scan-lines`); nothing to set up |

## Slice 1
1. The part of a design (`recordCodes`). Without it a design compiles to the bytes it had. Reader 283 of actions (277 on its own branch). Migration 0403 (0394 on its own branch), `platform.record_codes`, eight functions, eight EXECUTE grants to `north_star_runtime`; no role, permission or table grant. A row is only added and once taken off. A live code names one thing; a shared record is compared with shared ones only, so no answer tells what another company has. Each change keeps the key of the form that made it: a form does its work once, and a lost answer is told again, to that person only.
2. Turning it on writes the buttons into the change when it is drafted. Before a yes a person reads which code, which record, and where the code was before, if they may open that. A move is off and on in one transaction, asks the edit of both records, and never crosses companies.
3. One lookup, `recordsNamed`: codes, own numbers, other names. The search of every page and every scan ask it. A record the person may not open and an unknown code are one answer.

## Slice 2
1. The reader (`scan-client.ts`), on every page a signed-in person gets, also a bare confirm page: keys at most 50 ms apart that end in Enter or Tab. Such a burst sends no form, presses no button in focus, and leaves a number, a day or a choice as it was. Fewer than three quick signs in a number box and Enter: not sent.
2. Where it goes: the selected box if it takes that type; else the one place on the page; several places or records are asked. No place: the record opens, but never away from a form that is being filled. An unknown code stays in a box for words, and is said elsewhere.
3. Lines: one more on the line that has the record, else a new line with 1, in the draft; nothing is saved. Which box counts is said by an act of the design or is the only number of the line (`line-count.ts`); else a person is told to change it. A line that names a unit by its number is not counted twice. Each scan says what it did, with Undo. Scans wait for one another; one without an answer says so and is never sent again.

## Slice 3
1. A paper has one more element, `code` (QR, bars, or a QR with our address), and one more kind, `label`, on five sizes. Only where the type has codes. Reader 291 of pages (283 on its own branch). Drawn by us (`code-drawing.ts`). What does not fit, or no scanner could read (under 0.25 mm), is refused in words. A label is not kept, sent, signed or linked; the right is that of a preview, or "May make and open papers".
2. Ticked rows: an entry of the catalogue may say `opens`. The runner then says how many, names the rows left out and why, and opens the paper, with no yes; an act that writes keeps its yes. "Print labels", "Make a code" and "Put its code on it" stand on any list.
3. Goods that arrive: a new list source, "What came in, by lot or number", with both buttons. A code of a batch or unit is of the company whose stock it is, and told only to who may see what came and went there; to others it is an unknown code.

## Slice 4, the camera
A small window of its own, `/scan-camera`, that a button of the catalogue opens; it hands on the code it read, inside the browser, and the page does what it does for any scan. A company turns it on ("Codes to scan", `camera`), off until then. Closed for the staff sign-in until its security review (`staff-review-kinds.ts`, `staff_member_closed_part`).
- Before: no page sent `permissions-policy`. After: every answer `camera=()`, their script rule unchanged; the window alone `camera=(self), microphone=(), geolocation=()`, `referrer-policy: no-referrer` and `default-src 'none'; script-src '<its own hash>'; style-src 'self'; font-src 'self'; connect-src 'none'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. So no picture can leave it.
- FOR THE OWNER: it uses the reader the browser has. iPhones have none, and the page says so. A reader of our own for QR and bars from a moving picture is more than a few hundred lines; the choice is that, a package, or handheld scanners and tapped links on iPhones.

## Slices 5 to 7
1. "When scanned" on a button of a company: on its own page, where the scanned record answers its question, or when a record of the type is scanned on any page or opened by a link, with a condition if wanted. It is an address that opens the button: whatever writes waits for its one press. Two alike are refused; a record that meets several conditions asks the person. Never away from a form that is being filled.
2. `goTo` looks through a saved view for the record that links to this one: one opens, several are asked, none is said. `countLine` opens the record's form with one more on its line; Save is the press.
3. NOT BUILT, `atOnce`: a mark on the entry; the Start press bound to person, session, record, place and version; a band with Stop; one posting per scan with its own key, right, stage and stock asked again under the locks; the pause for the same label; Undo as a return. The owner is asked first.
4. An address on a tag or QR (`/?code=...`) opens the one button of that record, or the record; several are asked; an unknown and a hidden one get the same words. Not signed in: the one fixed sign-in page, sent before anything is looked up. It does not keep the code: after signing in the person taps again.
5. The import that exists has one more step for each row, "Put its code on it", under the edit of the type. A code that is in use, or twice in the file, refuses its row.

## Not here (follow-ups)
- The record box of a company's own button form takes a scan only through its search. A scanner slower than 50 ms a key is not known as one. A bare confirm page takes no scan, and says so.
- A code for a button itself (a sticker "Clock out"). "Add it to a record" beside an unknown code. Who added or took off a code is stored and not shown. A code moved to a shared record does not move back by that button. An own record first and a shared one after may both have a code; a scan then asks which. Merging: a code stays on its record until somebody moves it. Aliases of kind barcode still live beside the codes; `launcher.scan.targets` still stands in the language. A role of one company opens no shared record without its mark (the platform's rule).

## Decisions
- Codes are compared without case, spaces and invisible signs; a 12-digit UPC is its 13-digit form. On a page nobody arranged the part "Codes" stands by itself once its type has codes, as "Changes" does; an arranged page gets it when the company places it.

## Controls (`test/evidence/SCAN-1.expected-red.json`, 19)
`scan-hidden-record`, `-right-in-database`, `-other-company`, `-sister-company`, `-move-right-there`, `-move-company`, `-form-of-another`, `-was-elsewhere`, `-make-right`, `-remove-right`, `-standing-right`, `-list-right`, `-hidden-number`, `-label-right`; `-part-told`, `-part-listed`, `-part-company`; new: `-more-told`, `-unit-once`. Run red and restored at db213eb61: the two new ones, `-part-listed` (its line moved) and `-list-right`; the other 15 at the head that was read. Of other packets, claims unchanged: `ta1-open-in-sign-in` follows its text (red again); 21 controls of `staff_member_closed_part` name 0403 (0394 on its own branch), which states that function now (validated, not run here).

## Gates
In the sandbox, on the tree with main merged: types 0 errors, eslint and prettier over everything clean, `regen-shared --check` current, schema check green, both schema snapshots current.
- PostgreSQL, own: `record-codes` 12, `-clicks` 13, `-merged` 1, `-import` 1, `scan-forms-clicks` 10, `scan-lines-kept-clicks` 8, `scan-kept-clicks` 6, `scan-units-clicks` 4, `label-paper-clicks` 6, `arrived-labels-clicks` 6, `scan-starts-clicks` 6, `scan-camera-clicks` 2, `scan-camera-placed-clicks` 4.
- PostgreSQL, neighbours on that tree: migrations, `step-buttons-clicks`, `ticked-rows`, `record-parts-rows`, `-made-up`, `staff-open-kinds`, `view-conditions`, `screens-keep-back`. Before main came in, 12 more: ticked rows by clicking, imports, sources and their rights, record parts, staff sets, blocks together, part pairs, ledger file.
- Units and integration 8,643 passed, a red one again alone after its cure: our line for the assistant's first step was shortened to keep its limit, the shard list was packed, two files were killed for memory. Architecture 507, contracts 93, compiler 248 (its timed tests, and those of the combined application, alone).
- NOT VERIFIED: the full CI; a real phone, camera, scanner or printed label (in the tests the browser's reader is a stand-in, and our own reader reads each QR code and bar back); `staff-signin` in the browser; the controls of other packets, but that each still names its line.

## Test it yourself
1. Customize, "Codes to scan": a type of your own, "also ones made here", publish. Open one of its records: "Add a code", hold a label before the scanner, Review, yes. On any other page scan it: the record opens.
2. Open a form whose lines link to that type. Scan it three times: one line, 3. Press Undo.
3. Customize, Document templates, your type, "New label with its code", publish. Then "Add a button", your list over the ticked rows, "Print labels". Tick three records, press it: one paper, with no yes.
4. Customize, Saved views, "New list: What came in, by lot or number". Receive goods in a batch, tick them there: "Make their codes", then "Print labels".
5. "Add a button" on a record page, "Go to a linked record"; under "A scan starts this button" choose any page. Scan that record's code: the linked record opens.
6. "Codes to scan", your type, "the camera of a phone may read codes": every page has "Scan with the camera". Rename it, or choose another place under "Where it stands". On an Android phone press it, tick "Several" and read three labels on a page with a form. Then import a file with a column "Code" on your type, with the step "Put its code on it".
