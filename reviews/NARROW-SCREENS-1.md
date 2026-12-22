Verdict: REVISE
14fe65984f600a95d063f8aa3b7f5b321ad08259

Independent review, by reading only (nothing was run). Base `cacd284d7`, six commits. Product change: 29 lines at the end of `apps/web/src/ledger-styles.ts`, one staff stylesheet, two sign-in pages. The direction is right. No migration, grant, permission, posting or booking code is touched, and no existing test, control or limit is weakened (`package.json` only gains the two new shards).

## Blocking

**B1. On a phone the Confirm page that posts stock or journals puts its last columns, the money ones, out of view without the cue every other sideways table has.**
`ledger-styles.ts:1326` makes the table on the standalone Confirm page a box that scrolls inside itself. That page posts stock, manual journals and transfers (`surface-runtime.ts:7374-7410`).
- Scenario: a take or receipt that carries cost. `document-stock-executor.ts:318-329` gives it Item, Location, Quantity, Base unit, Cost object, then Unit cost (priced receipts), then Coverage, Frozen value and Uncovered quantity: 8 or 9 columns.
- The room at 390 px is 390 - 24 (page) - 2 (border) - 32 (card) = 332 px. My estimate from heading words plus 12 px each: the first five columns use about 300 px and all nine need about 550. Unit cost, Coverage, Frozen value and Uncovered quantity then start past the right edge.
- The person reads "Check the details, then confirm" and can press Confirm on a value they never saw. A heading clipped at the edge is the only hint. A journal with dimensions and a transfer (From, To, Quantity, Unit) have the same shape.
- The brief asks for wide tables to scroll inside themselves, so the scroll is not the fault: the missing cue is, on a page that posts. Other sideways tables carry `tabindex="0" role="region" aria-label="... scroll for all columns"` (`surface-composition.ts:2166`) and an edge shadow on `.data-table-wrap`. This one has none of these.
- The walk did not meet it: its fixture takes stock with `costing: 'quantityOnly'` (`line-stock-fixture.ts:158`), the narrowest form, with five columns and no money.
- Fix: on narrow screens show each row as label and value pairs, as the Task review rows already do. At the least, reuse the labelled, focusable, shaded wrapper. Pairs are better on a page that posts.
- Test: walk one `withCost` take at 390 px and assert that every cell of the review table lies inside the screen.

**B2. The measured walk cannot see content cut off inside a Task sheet, so claim 1 is not proved for "each confirmation".**
`measure-narrow.ts`, rule 2, skips an element when its nearest box with `overflow-x` other than `visible` can scroll. The open Task is `dialog:modal` with `overflow-y:auto` (`ledger-styles.ts:826`), and a browser then computes `overflow-x` as `auto` too. The sheet is therefore the "scroller" around everything in it, and `if (scrolls) continue` skips both the "outside" and the "cut off" test for all of it. The sheet itself is never tested, because `scope.querySelectorAll('*')` leaves out the scope. `root.scrollWidth` does not see it either.
- Scenario: a 600 px figure or refusal in the Receive, Clock in, Take, Hand over or Return sheet runs off the right edge. The test stays green.
- The same skip hides B1: every cell of a scrolling table is exempt wherever it sits.
- What does still work in a sheet: button words, target size, names, 16 px text and covered controls.
- Fix: report the scope when its `scrollWidth` exceeds its `clientWidth`. Accept as a scroller only a box that is meant to scroll sideways (the labelled table region), never a dialog. Report a Confirm table that hides a column.
- Test: an expected-red control that puts a too-wide figure in a sheet and expects a finding.

## Non-blocking
- Finish before joining: line 3 of the record says the gates are green, but the line for the existing browser specs still reads `@@BROWSER@@`. Those specs (`look`, `order-entry` and others) are the evidence that restyling every button, link and field broke nothing already checked. Give real counts, or say they did not run.
- Buttons can now break in the middle of a word. `ledger-styles.ts:1317` and `:1321` give every button `min-width:44px`, `white-space:normal` and `overflow-wrap:anywhere`, so in a sideways table or a row that cannot wrap it may shrink to 44 px. Example: "Open parts slip" beside a slip name of about 40 letters in the "Parts from stock" panel (`line-stock.ts:1216`) leaves about 24 px for the words. Before, the button kept its width. The walk reports only words that stick out, not broken words. Use `overflow-wrap:break-word`, and stop buttons shrinking in rows.
- No refusal, error or warning is met by either walk, and "Not walked" does not say so. Add one refused Confirm, for example taking more than is there.
- The part `form>table` in line 1326 can never match: it asks for a child of the card whose parent is a form. Harmless today, because the review table sits outside the form.
- `display:block` on a `<table>` can remove its table meaning for some screen readers, so figures lose their column headings. A wrapper avoids it.
- Text shortened with "..." is exempt from the cut-off rule, and nothing measures text cut at the bottom. Claim 1 should say both.
- Rule 3 exempts any inline link whose parent holds other text, not only a link in a sentence.
- Wide screens: the shared rules sit inside `max-width:900px`, so desktop pages keep their look. The staff pages do change at every width (16 px fields, 44 px links, a styled first page); the record says so. A page printed on A4 counts as narrow; the only effect I found is the print page's outer padding, 20 to 12 px.
- `/auth/staff.css` is a fixed text served before sign-in, GET only, allowed by the existing `style-src 'self'`. No concern.
- The record rightly reports the raw `{timeClock.myName}` on the clock-in Confirm button. It needs an owner before a customer sees it.

## Controls
Both are genuine: each removes the rule it names, and each `original` occurs once. They cover only button words and the first sign-in page. Nothing shows red for sideways scrolling, 16 px text, covered controls, or content cut off in a sheet (B2).

## Join notes
- Shards postgres-189 and postgres-190 are already used on `packet/BATCH-252` and at least ten other lanes. Renumber, then regenerate `package.json`, `ci.yml` and `run-matrix.sh`.
- `packet/BATCH-251L` has moved on from the base (`ci.yml` only). BATCH-252 does not change the stylesheet or the staff files.
- OWNER-PRINT-1 may meet the `.standalone` padding rule.

## Not verified
- No page was drawn. The widths in B1 and in the button note are worked out from the style rules and typical letter widths.
- The peak size of the two test databases (the record says it was not measured), and how a real phone, Safari or a screen reader behaves.
- Whether the existing browser specs pass on this tip.
