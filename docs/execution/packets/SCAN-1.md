# SCAN-1 — a code on any record, scanned on any page, and scans that fill forms

Status: BUILDING (slices 1 and 2 are accepted; the first half of slice 3 is built; the rest of 3, and 4 to 7, are not)
CI tier: pull request
Branch `packet/SCAN-1` from `packet/BATCH-281` 4a582e075; b3fdd18bc (batch 283) is merged. Critical: one migration, grants, rights, company separation. The plan: `SCAN-1-charter.md`.

**The test of RULE ZERO.** The blocks are "Codes to scan" (`declareRecordCodes`), the part "Codes" of a record page, and four acts behind a company's own buttons, on any record type with a page and an edit. Yes: a company turns it on, words, places, moves and takes it off in Customize without us. A scan fills any form by what its boxes take. Nothing here names a part, a person, an asset or a page.

## Where this stands
Slice 1 ACCEPTED at 50d2786ef, slice 2 at 971e1c1b2 (its last correction is in: a box the role lacks is not named).
Slice 3, first half, BUILT: a company makes a label, or puts the code on any paper, in Customize, and prints it from the page of a record.
Next, in this order: (a) labels of ticked rows: the address prints 50 labels of several records already (`/documents?mode=labels`), but no button of a company reaches it, for the runner of ticked rows always asks a yes and an act that only prints has none; (b) one label for each batch or unit when goods arrive; then slices 4 to 7. Of slice 5 nothing takes out of stock by a scan alone.

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| Parts of a record page (RECORD-PARTS-1) | used | the codes a record has, and had, are two sources of `engine-sources.ts` (`record-code-source.ts`), each with its own `rests` |
| Buttons of a company (BUTTON-ACTS-1) | used | `addCode`, `makeCode`, `takeOffCode`, `moveCode` in `STEP_CATALOG`; an ask may say that it takes a code |
| Item aliases of kind barcode (`catalogExtras`) | to be absorbed | items only; the one lookup finds them meanwhile |
| Warehouse scan box (`surface.launcher.scan`) | replaced | it asks the one lookup; its list of targets in the language is read by nobody |
| Unique text field (`addField`, `unique`) | left | one code a record, no history |
| Link boxes, pickers, line tables | WIDENED | each says which type it takes (`data-takes`, `data-scan-lines`); nothing to set up |

## Slice 1
1. The part of a design (`recordCodes`). Without it a design compiles to the bytes it had. Reader 277, provisional.
2. Migration 0394 (provisional), `platform.record_codes`, eight functions, eight EXECUTE grants to `north_star_runtime`; no role, permission or table grant. A row is only added and once taken off. A live code names one thing; a shared record is compared with shared ones only, so no answer tells what another company has. Each change keeps the key of the form that made it: a form does its work once, and a lost answer is told again, to that person only.
3. Turning it on writes the buttons into the change when it is drafted. Before a yes a person reads which code, which record, and where the code was before, if they may open that. A move is off and on in one transaction, asks the edit of both records, and never crosses companies.
4. One lookup, `recordsNamed`: codes, own numbers, other names. The search of every page and every scan ask it. A record the person may not open and an unknown code are one answer.

## Slice 2
1. The reader (`scan-client.ts`), on every page a signed-in person gets, also a bare confirm page: keys at most 50 ms apart that end in Enter or Tab. Such a burst sends no form, presses no button in focus, and leaves a number, a day or a choice as it was. Fewer than three quick signs in a number box and Enter: not sent.
2. Where it goes: the selected box if it takes that type; else the one place on the page; several places or records are asked. No place: the record opens, but never away from a form that is being filled. An unknown code stays in a box for words, and is said elsewhere.
3. Lines: one more on the line that has the record, else a new line with 1, in the draft; nothing is saved. Which box counts is said by an act of the design or is the only number of the line (`line-count.ts`); else a person is told to change it. A line that names a unit by its number is not counted twice.
4. Each scan says what it did, with Undo. Scans wait for one another; one without an answer says so and is never sent again.

## Slice 3, first half
1. A paper has one more element, `code`, as a QR code or as bars, and one more kind, `label`, on five sizes with a short form of its own. Only where the type has codes; codes cannot be turned off while a paper prints them. Reader 278, provisional. Closed for the staff sign-in until its own review, in `staff-review-kinds.ts` and in `staff_member_closed_part`, stated again in 0394 with two rows more.
2. Drawn by us (`code-drawing.ts`), no new dependency. Printed: the newest code made here, else the newest one it came with, never one of a batch. What does not fit, or no scanner could read (under 0.25 mm), is refused in words.
3. Right: that of a preview, or the tick "May make and open papers", as the owner allowed it for records a role reads whole. No new right or grant. A label is not kept, sent, signed or linked.

## Not here (follow-ups)
- The record box of a company's own button form takes a scan only through its search. A scanner slower than 50 ms a key is not known as one.
- A QR code says the code alone, not a link: a phone that reads it opens nothing until slice 6.
- A code moved to a shared record does not move back by that button: take it off, then add it again.
- An own record first and a shared one after may both have a code; a scan then asks which. The other way round is refused.
- `countLine` as an act on the lines of a SAVED record, and `goTo` (slice 5). Codes of a batch or a unit: the column is there, nothing writes it. "Add it to a record" beside an unknown code.
- Merging: a code stays on the record it was put on, until somebody moves it. Aliases of kind barcode still live beside the codes; `launcher.scan.targets` still stands in the language.
- Who added or took off a code is stored and not shown. A role of one company opens no shared record without its mark, so it finds no code of one (the platform's rule).

## Decisions
- Codes are compared without case, spaces and invisible signs; a 12-digit UPC is its 13-digit form.
- On a page nobody arranged the part "Codes" stands by itself once its type has codes, as "Changes" does; an arranged page gets it when the company places it.
- The page has one script, whose hash it pins; the reader is a part of it, and a page without a script gets that one.

## Controls (`test/evidence/SCAN-1.expected-red.json`, 14)
`scan-hidden-record`, `-right-in-database`, `-other-company`, `-sister-company`, `-move-right-there`, `-move-company`, `-form-of-another`, `-was-elsewhere`, `-make-right`, `-remove-right`, `-standing-right`, `-list-right`, `-hidden-number`, `-label-right`. All 14 red and restored in the sandbox. Three older ones follow text that moved, claims unchanged, red again: `contract-number-only-optional-there`, `documents-renderer-page-bound`, `role-papers-never-in-part`.

## Gates
In the sandbox: types 0 errors; eslint and prettier clean; `regen-shared --check` current; both schema snapshots as committed.
- PostgreSQL: `scan-lines-kept-clicks` 8 (all red on the code before), `scan-forms-clicks` 10, `record-codes-clicks` 13, `record-codes` 9, `record-codes-merged` 1, `label-paper-clicks` 4, `staff-open-kinds` 1; neighbours `role-papers`, `linked-paper`, `document-templates`, `paper-names`.
- Contracts 93, saved pages (they differ by the reader's script alone), the units and lists touched.
- Red by the machine (no Docker, root): four tests of the matrix guard and its lock. The browser sets ran before the cures of slice 2, not again.

NOT VERIFIED: the full CI; a real scanner or phone, also on a printed label (our own reader in the tests reads each QR code and bar back); `staff-signin` in the browser; what a search costs on a full design. `message-catalog` "the slot renderer resolves the same catalog" was red here on d11d42a25 too.

## Test it yourself
1. Customize, "Codes to scan": a type of your own, "also ones made here", publish. Open one of its records: "Add a code", hold a label before the scanner, Review, yes.
2. Open any other page and scan the label: the record opens. "Move to another record" beside the code; scan again.
3. Open a form whose lines link to that type. Scan it three times: one line, 3. Put the cursor in the quantity and scan: the number stays. Press Undo.
4. Customize, Document templates, your type, "New label with its code", publish. Open a record that has a code, Files, "Print label": print it, then scan it.
