# SMART-LIST-1 — a list that knows what is due or waiting

Status: BUILDING
CI tier: pending full

RULE ZERO, the test: the blocks are the List and its saved views, reading what engines declare in `engine-sources.ts`; yes, a
company builds the same in Customize without us: it makes the list, its columns, its views, its card and its CSV by clicking.
Base `8ff7509bbb`. Contract: commit 'contract(ENGINE-SOURCES)' (`bbedd49c96`), for BOOKS-REPORT-1 and TICK-ACT-1.

## Questions for the owner
None stops the work. 1. A record type all companies share (items) has no company, so no company's day: there a view may compare
fixed dates only, and "before today" is refused in words. 2. "This week" begins on Monday, as the weekly report already does.

## What exists and is reused
- One statement for page, tab count, card and CSV: `listSharedRecords` (`module-runtime-interpreter.ts:24211`); a condition put in
  its WHERE cannot make them differ. SMALL-GAPS-271 did that for a linked record's stage: `linked-view-filter.ts`, copied in shape.
- `saveListView` (`apply/list-view.ts:253`), its form (`customize-screen.ts:4636`), its draft (`ai-draft.ts:1331`), its words
  (`render.ts`). The company's day: `companyAccountHorizon` (`open-item-detail.ts:15`), zone and day boundary of its calendar.
- Rights: `previewWithheldFields`, `authorizeOwnOrWholeType`; a view that goes by a hidden field is not offered (`withheld-fields.ts`).
- Engines, unchanged in what they work out: `step-late-read.ts`, `due-again-read.ts`, `document-attachments.ts:364`,
  `unbilled-lines-read.ts`, `charge-so-far.ts`, `repeating-journals.ts`.
- The amounts of a type with their currency: `reportSource.amounts`. An amount without a stated currency is compared by no view.

## The contract
Two entries, FIGURE (beside each record of a type) and SOURCE (rows of an engine's own), each with typed values, unit or currency,
the queries and fields it rests on, order and limit. The reading half answers with a relation that the list puts into its own
statement: filter, sort, count and total are the database's, before the page is cut. The file's head holds the table of the four
catalogues (known, done, happened, listed) and the five promises a reader may rely on.

## Doors that change
| Door | Change |
|---|---|
| `schemas.ts` view | `conditions`: `match` all or any, one to eight tests; a List may have `source` in place of a record type |
| `list-behavior`, its cursor and gateway | `conditions` asked, authorised and echoed; ignored is refused |
| `listSharedRecords` | one predicate for page, count, card, CSV; figures joined |
| `saveListView`, form, assistant, approver's words | the same member; a new kind for a list on a source |
| Reader rung, `staff_member_closed_part` | an older reader refuses; closed in the real sign-in |
| Board, Calendar, Map | such a view opens on its List only, as linked views do |

## Slices
1. Conditions on a record's own fields (days, numbers, money, empty), all or any. 2. Figures of the catalogue: column, condition,
sort, total; `chargeSoFar` an entry, its private wire gone. 3. A list on a source, made in Customize; card, first page, CSV.
4. Made again from the block and deleted: Late; Due; Links to send again; Ready to bill; Journals that repeat (its list).

## Figures by hand
Repair shop, day 2026-06-30: due 06-29 with 80.00 left, 06-30 with 50.00, 05-31 with 0.00, 05-30 with 120.00: "late" shows 2 rows,
200.00, 1 and 31 days. Rental company, day two hours behind: at its midnight the row of 06-30 is not late. Who may not see amounts
gets neither the column nor a view that filters by it.

## Where the other branch meets this
packet/SCREENS-UPGRADE-1 (PR 379) adds to `surface-presentation-schema.ts` and `presentation-revision.ts` how a list LOOKS; this packet
adds which rows it HOLDS. They touch the same functions in `component-registry.ts` and `projections.ts`; neither needs the other.
