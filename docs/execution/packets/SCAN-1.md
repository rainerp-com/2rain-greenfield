# SCAN-1 — a code on any record, and scanning it opens the record

Status: BUILDING (slice 1 of 7)
CI tier: pending full
Branch `packet/SCAN-1` from `packet/BATCH-281` 4a582e075. Critical: one migration, grants, rights, company separation. The plan: `SCAN-1-charter.md`.

**The test of RULE ZERO.** The block is "Codes to scan" (`declareRecordCodes`), on any record type with a page and an edit, built in or made up; yes, a company turns it on, changes it and takes it off in Customize without us. Nothing here names a part, a person, an asset or a page.

## Blocks that exist near this one
| Block | Answer | Why |
|---|---|---|
| Item aliases of kind barcode (`catalogExtras`) | to be absorbed | items only, one fixed kind of record; a code of any record does the same |
| Warehouse scan box (`surface.launcher.scan`) | replaced | `resolveLauncherScan` is gone; the box asks the one lookup, which knows every type with a page. Its list of targets leaves the language in slice 2 |
| Unique text field (`addField`, `unique`) | left | one code a record, no history, on the type's own form; cannot hold a batch or a unit |
| `addPopupActionRevision` | widened in slice 4 | "when scanned" is a place of a button, not a block of its own |

## Built in slice 1
1. The part of a design (`recordCodes`): which types have codes, and whether codes are also made here. Without it a design compiles to the bytes it had. Reader 272, provisional.
2. Migration 0378 (provisional), `platform.record_codes`, five functions, five EXECUTE grants to `north_star_runtime`; no role, permission or table grant. A row is only added and once taken off, never changed or deleted. A live code names one thing; two companies may use one code on records of their own, a shared record is compared with shared ones only, so a scan may ask which. A batch or unit has its column; nothing writes it yet.
3. `RecordCodesGateway`: find, list, add, make, take off. Every record is read as the person; codes are changed under the type's own edit, asked of the policy and again by the database.
4. One lookup, `recordsNamed`: codes, own numbers, other names (an item's barcode). The search at the top of every page asks it: one record opens, several are asked. A record the person may not open and an unknown code are one answer.

## Not in slice 1
- The Codes part of the record page, with its buttons: it is drawn by RECORD-PARTS-1 and BUTTON-ACTS-1 (batch 283) from their catalogues. A panel written by hand here would break RULE ZERO. Until then codes are put on through the gateway only: **a person cannot add a code on a page yet.**
- A page whose company has no landing search has no place to scan (slice 2 listens on the page itself).
- Everything in slices 2 to 7 of the charter.

## Decisions
- Codes are compared without case, spaces and invisible signs; signs that are seen count (1.5 is not 15). A 12-digit UPC is its 13-digit form.
- Merging: a code stays on the record it was put on, whose page says where a merged one leads. The charter wants it moved; owed with slice 2.
- `added_by` and `removed_by` say who did it, as a history does; they are no person's yes to anything.

## Gates
- `test/postgres/record-codes.test.ts`, 6 parts, made-up types only (kettle, shelf, broom): any spelling, taken, made here, taken off and free again, two companies, no right given, scanned from another type's list. Green here and on GitHub: https://github.com/rainerp-com/2rain-greenfield/actions/runs/52072625071 (with the unit test of the block and all pairs of parts: 0 refused).
- Neighbours green on GitHub: file-import, standing-authority (run 52070480329); customization-upgrade, ai-builder-parity, ai-draft-gates, link-start, staff-review-kinds, line-host, change-kind-descriptors (run 52068171962).
- Three controls, all caught: https://github.com/rainerp-com/2rain-greenfield/actions/runs/52072620216.
- Typecheck of `apps` and `packages`: 0 errors. Lint and format of the touched files: clean.
- Not run: the full CI (rides a batch), a browser, a real scanner, an independent review.
