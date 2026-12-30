# PAPERS-GAPS-1: a company's own papers — an empty field, an address, a code, an order

Status: BUILT (gates green in lane; one unit check is red on the base, named under Gates)
CI tier: pull request
Branch `packet/PAPERS-GAPS-1` from `packet/BATCH-286`, with `packet/PROVE-1` 0acb1b16d (tests only; it carries BATCH-286 at 540246786) merged. No migration, no grant, no new change kind, no page.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The paper template (field, line table, code, label), widened. Yes: on any record type, by the template form or the assistant's `templateEdit`.

## Looked first
- SCAN-1 already brought the label: a company's own type prints its code on a label size. Nothing built; proved.
- The name of a paper is already the company's own: template name (the file's name) and heading. No new kind.
- Missing: empty fields, address fields, an order of lines. A paper's own lines came in no fixed order (asked with no sort).

## Done when
`test/postgres/prove-1-four-papers.test.ts`, on made-up types (crate shipments, haulers, bins): pick list sorted by shelf, packing slip, bill of lading with an address and an empty carrier phone, a label on 100 x 50 mm with its code, all made from own templates by clicks; also a walk list sorted by the aisle of each line's linked bin; a second company gets none of them. Twelve lines written in another order than their numbers print by number, also where a chosen sort ties (red without the cure).

## What a company sets up, and what a person reads
- Without a chosen sort, lines print by their line number, as the screen shows them; after a chosen sort the number settles ties. So do the tables of linked records. Lists without line numbers are asked as before.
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
- After the words of a choice: `paper-choice-words` (new, made-up types, each place, a second company) 5/5, its three print tests red on the old code; `prove-1-four-papers` 9, `paper-names` 18, `linked-paper` 12, `label-paper-clicks` 7, `document-templates` 9 and 1 skipped, `customer-statements` 11: pass. The page's function: `surface-data-binding`, `surface-runtime-contract`, `paper-gaps`, `label-paper`: 284 pass. Types, eslint, prettier, regen --check, expected-red check: green. Of seven architecture files only "matrix lock and legacy-process waits" is red here, named below. The removed option is proved in the unit test, not on PostgreSQL.
- Types (both projects), eslint, prettier on touched files, `regen-shared --check`, `check-expected-red.sh`: green. Control run red.
- PostgreSQL: `prove-1-four-papers` 9/9 on the final program; paper-names 18, paper-names-issued 3, paper-names-clicks 1, linked-paper 12, linked-paper-clicks 1, label-paper-clicks 7, document-templates 9, customer-statements 11, lot-expiry-paper 3: all pass, rerun after the merge. link-later-papers 6, role-papers 9, paper-source 5, batch-278-paper-later 2: pass before the line-order cure.
- compiler 241, integration 503, web contracts 94: pass (compiler and integration before the last merge).
- unit core 1-11, upgrade, walkthroughs ran before the last merge; each red was cured and its file rerun green, except `unit-parts` "almost every unit file has a time": 12 files of the base have none at 540246786 (limit 10). `packet/BATCH-286`'s newer head has times for them. Not mine to measure.
- Architecture: 469/471 without `dependency-boundaries`; that file 15/15 without its Docker cases; tenant-completeness 8/8 with the stand-in Docker. Left for a real Docker: its kill and matrix pre-lock cases, and "matrix lock and legacy-process waits".
- Older expectations changed, each named: the rung list (`line-host`, +292), the assistant's two schema digests (`company-rule-pins.json`), `paper-names-issued` (a linked address now on two lines), `link-later` (also `order.`), `staff-kind-fields.json` (`empty`: open for staff approval).
- PROVE-1's shards were repacked (853 to 858).

## Filed
- Cured after the read: a choice, a stage and a yes/no print the word of the record's page in every place of a paper, by the page's own function (`packages/runtime/src/value-words.ts`); a choice the design no longer has reads "Unknown choice", on the page now too, which showed its ID there. On a French paper yes/no stays Oui/Non.
- The same fault beside it, looked for and not found: the names in an email are numbers, amounts, a day and the customer's name; a paper's file is named by its template; the customer's own page gives the stored PDF; the printed page uses the page's function. `record-changes-read.ts` (history) has words of its own for a lost choice, no ID: left.
- A table of records that link here sorts by its own fields only, and has no "Needed".
- A number with decimals of a linked record can be neither printed nor sorted by (as before).
- A typed one-line address is broken at each comma, which is a guess where a comma does not mean a new line.
- Not checked: a label of an address with parts by eye on a printer; the assistant with a real model (none called).

## Test it yourself
Customize → a record type → Document templates: new template, a line table, "Sort lines by", "Needed", "If empty". Make the paper on a record with an empty field.
