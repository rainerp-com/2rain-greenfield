# TOTALS-SHOWN-1 — A total an owner adds is seen: on the record page and in the list

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/TOTALS-SHOWN-1` from `packet/TOTALS-KEPT-1` 41dcffd8d. No migration, permission, role, grant, change kind, dependency or AI exception. One surface reader rung, **175** (`SHOWN_TOTAL_SURFACE_READER`, provisional). No Critical path of AGENTS.md §4; `release-repository.ts` gains one floor check.

## Start
- **Existed:** each kind that adds a field pushed its own column onto the page and the list (`field.ts`, `link.ts` twice). `addDerivedValue` pushed none, and a formula over totals could not stand on an arranged page even by hand (the model refused its column).
- **Missing:** a placing step for totals; any way for a list to read one, since a total is worked out by the record's own read only.
- **Slice:** one placing function for all of them; two optional keys of the language; two boxes on the forms.
- **Follow-ups:** see the end. The first decides whether a signed-in owner can use this alone.

## Built
1. **`apply/place-field.ts`, `placeAddedField`.** The one function that puts an added value on the page, in the list, in a table of rows and in every adopted layout. Added fields, date-times, addresses, links, line fields, line links and totals call it. Only totals and formulas over totals had forgotten the page and the list; both are cured here. Not moved: a stage's status column (it takes a list's last place by its own rule) and calculated displays (the compiler adds their columns for the pages the owner named). The converted-unit columns stay unseen on purpose: they are for audit.
2. **On the page** a total stands under the table of the lines it adds up, right-aligned, in the record's currency; without such a table, among the details. On a phone it is under the lines too.
3. **In the list** the figure is read per row, after paging, through the record type's own read: the same figure and the same rights as the page. Such a list shows at most 25 rows a page and cannot be sorted by the total.
4. **Forms** (Customize): new "Total of its lines"; the boxes "Show it on the record page" and "Show it in the list", both on, there and on stage totals, time totals, divisions and new formula values. "Show a total that is live already" places one without making it again. Values that may be empty are not offered to add up.
5. **The approver reads** where each total stands, or that it is shown nowhere.
6. **The assistant:** the same change kind; a total it drafts without naming a place gets both, as the form does.

## Claims
1. The form and the assistant's tool input give the same change and the same design, byte for byte.
2. A change drafted before this packet names no place and replays to its old bytes. Placing that total later gives the same design as placing it at first.
3. A person who may not read the lines sees no figure and no zero: the list leaves the column out and says "Order total: not shown to you."; the page says "Unavailable", as before. It is asked for once a page, not once a row.
4. Money is never shown in a guessed currency. A count or a ratio has none.
5. An older runtime refuses a release that uses either new key.

## Proof by clicking (`test/postgres/totals-shown.test.ts`, a real Chromium)
In a company with no records: an order type with lines and a percent-off price rule is live, with a total made the old way. The owner opens Customize, asks for the total of Amount by form, reads the text, presses Approve and Activate, types an order (2 x 1,000.00 less 10 %) and reads 1,800.00 CAD; adds a line by Edit and reads 1,850.00 CAD on the page and in the list. The old total is not on the page (**the red of today**); its form places it. Then 27 orders in two currencies over two pages each read their own figure; the full list page took 0.4 s. Last, the right to read the lines is taken away.

**What was not clicked.** The order type itself was set up through the service. The clicks are on the full Customize screen (local sign-in). **The signed-in Builder cannot send a total for review:** a total changes no storage, and the database admits such a change only for roles and approvals (`staff_reviewable_without_storage`, migration 0235). That needs a migration, which this brief excludes. So "alone, from a blank company, signed in" is not proven.

## Controls (`test/evidence/TOTALS-SHOWN-1.expected-red.json`), all red and restored here
`totals-shown-old-change-keeps-bytes`, `-withheld-named`, `-hidden-column`, `-own-currency`, `-own-type-only`, `-reader-floor`, `-assistant-same-change`. The older `link-later-places-in-arranged-layouts` follows its lines into `place-field.ts`; red and restored.

## Gates (Node 22.22.2, PostgreSQL 16, own Chromium)
- PostgreSQL, each run here: `totals-shown` 3/0 (about 320 s, database 181 MB), `time-totals` 14/0, `filtered-aggregates` 6/0, `derived-chains-customize` 2/0, `totals-kept` 1/0, `customization-display` 1/0, `unit-link-later` 1/0.
- Unit, compiler and integration, every file: green in three parts, about 4,500 tests. The first parts ran on earlier commits of this branch; what changed after them was run again. `totals-shown` 10/0. `compile-perf-combined` gives the same bytes at all 63 steps. The two compile budget tests need an idle machine; run alone, 7/0.
- Architecture 403/6: the six need real Docker or a non-root user (four matrix locks, two leases), as earlier records say.
- Typecheck, declaration build, eslint, prettier, boundaries, `regen-shared --check`, `expected-red` (5,570 entries live): clean. Language coverage: the four new kinds are decided; the rest of that check needs CI's run token.
- Two recorded files follow: the golden pages (only the stylesheet's address changed) and the builder/assistant matrix (two forms added).
- `time-totals` went red once here: a plain total lost its trailing zero. Fixed in the product; the test is unchanged.

## Not verified
Full CI, the browser spec suites. COST-HIDDEN-1 (batch 259) is not in this base: its withheld fields travel in the same `withheldFieldIds` this packet reads, but the two were not run together.

## Decisions
- Rung 175 was reserved for TOTALS-KEPT-1, which did not take it.
- The list reads row by row (the pattern of "Charge so far") instead of a new list statement: one figure, one policy, no change to the query engine.
- An approval already prepared for a design with a total is read again: its text has one more sentence.
- Edited outside the named files, kept small: the list and record page rendering, `field-value-format.ts` (a total's currency), `targets.ts`, `render.ts`, `ai-draft.ts`.

## Follow-ups
- **Let a total be sent for review from the signed-in Builder** (migration; then its own form there).
- The CSV of a list and the previews on Today leave totals out, as they do charges.
- A list cannot be sorted or filtered by a total. A stored field filled by a formula over the lines can.
- A line table with no number field is not offered for "how many".
- `placeTotals` in the TOTALS-KEPT-1 test can now be a `showOn` in its changes.

## Test it yourself
1. Customize, "Total of its lines": choose Amount of an order's lines, name it, leave both boxes ticked. Read where it will stand; approve; activate.
2. Open an order: the total is under the lines. Add a line: it follows. Open the list: the same figure.
3. "Show a total that is live already" lists the totals nobody can see yet.
