# PAPERS-GAPS-1: a company's own papers — an empty field, an address, a code, an order

Status: BUILDING
CI tier: pull request
Branch `packet/PAPERS-GAPS-1` from `packet/BATCH-286`, with `packet/PROVE-1` (tests only) merged. No migration, no grant, no new change kind, no page.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The paper template (field, line table, code, label), widened. Yes: on any record type, by the template form or the assistant's `templateEdit`.

## Looked first
- SCAN-1 already brought the label: a company's own type prints its code on a label size. Nothing built; proved.
- The name of a paper is already the company's own: template name (the file's name) and heading. No new kind.
- Missing: empty fields, address fields, an order of lines.

## Done when
`test/postgres/prove-1-four-papers.test.ts`, on made-up types (crate shipments, haulers, bins): pick list sorted by shelf, packing slip, bill of lading with an address and an empty carrier phone, a label on 100 x 50 mm with its code, all made from own templates by clicks; also a walk list sorted by the aisle of each line's linked bin; a second company gets none of them.

## What a company sets up, and what a person reads
- An empty field prints its name and nothing (empty cell in a table). Of a linked record: a dash, as before.
- A field under or over the tables may say "Leave the line out" or "Needed: make no paper". A column may be ticked "Needed".
- A needed field that is empty: "“Ship from” is needed on this paper and is empty. Nothing was made." A cell names its line and table. A paper without its number says so too.
- A field the record type itself requires still stops the paper when empty, as before. A customer statement is unchanged.
- An address prints on several lines. With street lines and a town kept apart: in the order of the country (US and others; postal code first; GB and IE), with the country's name. Else its typed text, a line at each break or comma.
- "Sort lines by": any field of the line or of a record it links to, up or down, shown or not. Numbers by size, choices in the company's order, words with their numbers, empty last, ties as they stood.
- Sorting by a linked field the maker may not see: the lines keep their own order, and the maker is told before the paper is made. By an own field they may not see: refused in words.
- Take off: the same selects back to their first choice; the assistant: `whenEmpty` blank, `needed: []`, `sortBy: null`.

## Stored, versions, cost
- Template design only: `empty` on a field or column, `order` on a line table. A release using one asks surface reader 292 (provisional).
- Papers already made are stored bytes and stay as they are. A template from before prints as before, except that an empty optional field no longer stops it.
- Sorting is in memory over the at most 300 lines a paper prints; a linked sort field is read as a linked column is. 10,000 records change nothing.

## Changed for the orchestrator
- An empty optional amount of money now prints blank instead of stopping its paper. Mark it needed to stop it.
- A linked address on a paper now stands on several lines too.
- Staff approval: an order by a linked field waits for the owner's review already (`via`); `empty` and an own-field order do not, they disclose nothing.

## Controls
`paper-sorted-by-unseen-field` (rights), run red. No other: nothing here touches money, stock, separation or signing.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)

## Filed
- A choice field of the record or its lines prints its option ID, not its word (older, not touched).
- A table of records that link here sorts by its own fields only, and has no "Needed".
- A number with decimals of a linked record can be neither printed nor sorted by (as before).

## Test it yourself
Customize → a record type → Document templates: new template, a line table, "Sort lines by", "Needed", "If empty". Make the paper on a record with an empty field.
