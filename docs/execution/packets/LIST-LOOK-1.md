# LIST-LOOK-1: lists and pages of a company's own, small faults of the look

Status: CODE FINAL, 31 December 2026
CI tier: pull request
Branch `packet/LIST-LOOK-1`, on `packet/BATCH-305` 1d898aa5ff. No migration, table, right, login, kind of change or package.

## For the owner
- The views above a list are as wide as their names, on every page. On a page of your own with several lists they ran into each other.
- A list wider than the page says so: "More columns →" stands above its rows, and "← First columns" at the end. It works by mouse, by key and by touch.
- The page itself no longer slides sideways into empty space beside such a list. That was a second fault, on every wide list.
- The button that makes one says so: "New item". Where the design has only a word for many, it says "New: Sales orders" and guesses nothing. A new record type can be given its word for one in Customize.
- A page with your own button to make a record does not show a second "New" beside the list of the same record.
- New companies from a starter get short view names: "Unpaid" above "Customer invoices". Companies that have the long names keep them.

**RULE ZERO. Which blocks make this, and can a company build the same?** The general list, the general page and the form "A new record type". No list, type or page is named in the program; the proof is a made-up type.

## What was wrong, and the cure
1. **Views.** The style of the tiles (`.launcher-tiles ul`) reached every list inside a part of a page, so the views were laid out as tiles. It takes only the tiles now. The answers of "Try it" had a way round it, which is gone. On a phone the strip slides, and the open view is brought into sight.
2. **Long names.** "Unpaid: Customer invoices" is written by our starters into the company's design, so the block shows it as it stands, and the starters write "Unpaid". The number on Today keeps the whole name. A standing view, under the long name or showing the same records, is used as it is. A company's own "Unpaid" that shows something else is never counted as ours: ours then gets the long name. Read aloud, the part of the page is named "Customer invoices, Unpaid".
3. **Wide lists.** They could be scrolled already and had a faint shadow; no word, and no key. Words kept for a screen reader stood outside the scrolling and widened the whole page (344 px at 1440). Leaving out columns that are empty or the same was not built: columns would come and go from page to page.
4. **The word for one** is the name of the type's form, as we ship it ("Item form" beside "Items"). Form and list called the same: no word for one. `addRecordType` has an optional `one`, which names the form and nothing else; the approver reads it. Older changes keep their bytes.
5. **Two buttons.** A list on a page leaves its "New" away where the page's own button for the same form shows. If that button is not this person's, or cannot be read, the list keeps its own.
6. **Publishing** is measured and not changed: board, `finding-publish-takes-minutes` and `finding-publish-check-leaves-records`.

## Proof
- PostgreSQL and a browser, `list-look-clicks` 3: a made-up type with twelve columns, a page with three lists, at 1440, 1024 and 390 px.
- Unit, `list-look` 2: the word for one; the names of the starters beside a view of the company's own.
- Looked at before and after at 1440, 1024 and 390 px, light and dark at 1440 and 390.
- Also green, for they name what changed: PostgreSQL `own-pages-clicks` 20 (one cured to the new words and run again alone), `first-page-clicks` 5, `menu-count-own-page` 4, `totals-shown` 1; `surface-data-binding` 181 (the recorded pages of SECTION-BLOCKS-s1 made again: they carry the shared script); `customization`, `first-page-customize`, `own-page`, all five `starter-*`, `ux-empty-wording`, the two `web-surface-*`, `surface-runtime-contract` 94, `general-blocks`, `one-copy`, `surface-grammar-conformance`.
- Types (both projects), eslint, prettier, `regen-shared --check`: clean.
- NOT run: the whole suites; the page budget (`page-budget`, asked of the desk). `starter-complete-trading` was not run: its words on Today are the same. One test of `repository-hygiene` needs a real Docker and is red in this sandbox for that alone. No control: nothing here can do a silent harm.

## Left
- A type that stands cannot be given its word for one: Customize renames no type today. The record types of our starters have none either, so they say "New: Sales orders".
- Two lists of the same type on one page, without a button of the page, each keep their "New".

## Test it yourself
1. Customize, "A new record type": "Kiln loads", one of them "Kiln load", with eleven fields. Approve and activate.
2. Make a page with the button to make one, that list and two others. One "New kiln load", and no second "New" beside the list.
3. Make the window narrow: "More columns →" stands above the rows; press it until the last column is there.
