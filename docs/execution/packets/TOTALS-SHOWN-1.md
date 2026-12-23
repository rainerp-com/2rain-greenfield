# TOTALS-SHOWN-1 — A total an owner adds is seen: on the record page and in the list

Status: BUILT (joined by batch 260; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51396513331
Branch `packet/TOTALS-SHOWN-1` from `packet/TOTALS-KEPT-1` 41dcffd8d; `packet/BATCH-260` ac019821d is merged. No migration, permission, role, grant, change kind, dependency or AI exception. One surface reader rung, **175** (187 in the lane; batch 260 numbered it) (`SHOWN_TOTAL_SURFACE_READER`), above the highest of any family on 260 (173). No Critical path of AGENTS.md §4; `release-repository.ts` gains one floor check.

## Review round 1 (REVISE at 77d69a1bd): what was found and what changed
1. **B1, cured.** A total of totals lost its currency, and a percent over one read "50.00 CAD". `measuresOfTotals` now follows `aggregandTotal`. Tested on a compiled design (amounts in two currencies, a count of counts, a price each, a share, a percent, a sum), through `displayFieldValue`, which the page and the list both use. Red on the reviewed code: `12345.00` instead of `12,345.00 CAD`. Where one value's measure cannot be told, nothing worked out from it names a currency.
2. **The release repository's own reader check** has a test (page, list, and the rung without a total) and a control.
3. **Clocked time:** a list asks only for the totals it shows and those their formulas read (`onlyTotals`, `totalsRead`); any other is not worked out. The record page still reads all of its type's, once a page: left so.
4. **The approver reads** "It is no longer in the list." or "... on the page." when a change takes one place away.
5. **A figure over an item's cost** for a person without that right: page and list both say "not shown to you". The page now says so for every withheld total (it said "Unavailable"). Totals of clocked time keep "Hidden" on the page, as their own test requires.
6. **Joined with BATCH-260;** shared lists regenerated.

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
3. A person who may not read the lines sees no figure and no zero: the list leaves the column out and says "Order total: not shown to you."; the page says "not shown to you". It is asked for once a page, not once a row.
4. Money is never shown in a guessed currency, through a total of totals as well. A count or a ratio has none.
5. An older runtime refuses a release that uses either new key: the compiler sets the rung, and the release repository refuses a lower one.

## Proof by clicking (`test/postgres/totals-shown.test.ts`, a real Chromium)
In a company with no records: an order type with lines and a percent-off price rule is live, with a total made the old way. The owner opens Customize, asks for the total of Amount by form, reads the text, presses Approve and Activate, types an order (2 x 1,000.00 less 10 %) and reads 1,800.00 CAD; adds a line by Edit and reads 1,850.00 CAD on the page and in the list. The old total is not on the page (**the red of today**); its form places it. Then 27 orders in two currencies over two pages each read their own figure; the full list page took 0.4 s. Last, the right to read the lines is taken away.

**What was not clicked.** The order type itself was set up through the service. The clicks are on the full Customize screen (local sign-in). **The signed-in Builder cannot send a total for review:** a total changes no storage, and the database admits such a change only for roles and approvals (`staff_reviewable_without_storage`, migration 0235). That needs a migration, which this brief excludes. So "alone, from a blank company, signed in" is not proven.

## Controls (`test/evidence/TOTALS-SHOWN-1.expected-red.json`, 13), all red and restored on the tree joined with BATCH-260
`totals-shown-old-change-keeps-bytes`, `-withheld-named`, `-hidden-column`, `-own-currency`, `-own-type-only`, `-reader-floor`, `-assistant-same-change`; new this round: `-total-of-totals`, `-measure-unknown`, `-place-lost`, `-release-floor`, `-only-asked`, `-cost-total-named`. The older `link-later-places-in-arranged-layouts` follows its lines into `place-field.ts`: red and restored.

## Gates (Node 22.22.2, PostgreSQL 16 with en_US.utf8, the machine's own Chromium)
- PostgreSQL, on the tree joined with BATCH-260: `totals-shown` 3/0 (288 s), `totals-shown-cost` 1/0 (46 s, new), `time-totals` 15/0 (one test new), `report-admission` 2/0 (one new, no database), `filtered-aggregates` 6/0, `derived-chains-customize` 2/0, `derived-chains` 1/0, `rollups-nested` 2/0, `customization-display` 1/0, `unit-link-later` 1/0, `item-cost-hidden` 16/0, `item-cost-hidden-clicks` 1/0. These ran on BATCH-260 268e7498c; what came after it is one sentence of `charge-so-far.ts` and test repairs.
- `totals-kept` was red here and on BATCH-260 14418ac39 alone, for one reason: a step of that batch's own test. Its repair is merged: 1/0 on this tip.
- Unit, compiler, integration and agent, every file, in two halves: 2,581 green in the first, 2,173/0 in the second. The two compile budget tests need an idle machine: red under load, 7/0 alone. `compile-perf-combined` 5/0.
- Architecture 415/6: the six need real Docker or a non-root user (four matrix locks, two leases), as before.
- Typecheck, production build, eslint, prettier, boundaries, `regen-shared --check`, `expected-red validate` (5,757 entries live): clean.
- The golden pages differ from BATCH-260's only in the stylesheet's address.

## Not verified
Full CI and the browser spec suites. The other packets' controls were checked to be live, not run. A total of totals was not clicked: it is proven on a compiled design. How much time the smaller clocked read saves was not measured.

## Decisions
- Rung 187 as ruled for the lane; batch 260 gave it 175, the next free one, so that later pieces are not pushed above 187.
- The list reads row by row (the pattern of "Charge so far") instead of a new list statement: one figure, one policy, no change to the query engine.
- An approval already prepared for a design with a total is read again: its text has one more sentence.
- Edited outside the named files, kept small: the list and record page rendering, `field-value-format.ts` (a total's currency), `targets.ts`, `render.ts`, `ai-draft.ts`.

## Join notes
- **SERVICE-DUE-1**, at the call of `renderDeclaredList` in `component-registry.ts`: keep `totalled.list`, `totalled.records`, `totalled.missing` and `totalled.note`. Its side with `charged.*` compiles and is wrong without a word.
- A later packet that adds a value to a page or a list calls `placeAddedField`.
- `totals-shown` and `totals-shown-cost` carry shard 270, provisional.

## Follow-ups
- **Let a total be sent for review from the signed-in Builder** (migration; then its own form there).
- From the review, not done: a saved view that names its own columns keeps them; hiding a total leaves the list at 25 rows; a total cannot be taken off the record page; the list does not say that open clocks are not counted; a total put first with the title hidden is refused in a builder's sentence; the model admits one total in two columns, and `charge` beside `total`.
- The CSV of a list and the previews on Today leave totals out, as they do charges.
- A list cannot be sorted or filtered by a total. A stored field filled by a formula over the lines can.
- A line table with no number field is not offered for "how many".
- `placeTotals` in the TOTALS-KEPT-1 test can now be a `showOn` in its changes.

## Test it yourself
1. Customize, "Total of its lines": choose Amount of an order's lines, name it, leave both boxes ticked. Read where it will stand; approve; activate.
2. Open an order: the total is under the lines. Add a line: it follows. Open the list: the same figure.
3. "Show a total that is live already" lists the totals nobody can see yet.
