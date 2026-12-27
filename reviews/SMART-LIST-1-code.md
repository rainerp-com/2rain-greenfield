Verdict: REVISE
SHA read: c2f7ab6d565d7cd1a90e261d1f04d2008aab7827 (from merge base 8ff7509bbbaf417c9287dfcc8011651901f7ef05)
Read so far: see "Read" at the end. Not read yet: see "Not read" at the end. Done by reading only; nothing was run or measured.

## Blocking

### 1. Speed: the held limit is within 20% (blocking by the task's own rule)
test/postgres/due-again-pages.test.ts:343-346 holds the slowest of ten page loads under 1000 ms, on 10,000 records.
The lane measured 750 to 907 ms, and once 1.13 s beside other runs. The base had 238 to 404 ms (docs, SERVICE-DUE-1). It will go red by chance.

Where the time goes (from the code, not measured; the shares are not known):
- a. packages/postgres-provider/src/engine-source-list.ts:546: `row_number() OVER (ORDER BY ...)` in the page part sorts EVERY kept row, wide, to show 25. Cheapest cure: ORDER BY ... LIMIT/OFFSET first, number only the rows cut.
- b. Same file :537-539: all columns of all rows are held (MATERIALIZED) for the page, the tabs and the totals.
- c. The engine is asked a second time for the Notes of the page's rows, with its two large statements again.
- d. Rights: `allowed()` asks each list one after another (`for ... await ask`), and runs about three times for one page (menu closedLists, workspace entry, the read). Cure: ask side by side and keep the answer for this request, source and company. The read must still check policy version and authority afterwards.
Do a and d first, then measure. Do not raise the limit.

Beside it, not covered by any limit: apps/web/src/surface-runtime.ts:5554-5557 sends the tabs with the page only when page === 1. From page 2 on, each tab that compares a column runs the engine alone, so about 4 to 5 whole runs for Due. Cure: drop `listState.page === 1`.

### 2. A column kept back by a LIST right is told as empty, and can take the page down
apps/web/src/surface-runtime.ts:15547-15552 (withoutWithheldFields). `companies` stays [] unless the role hides fields, the person is kept to own records, or figuresInList finds something. figuresInList (packages/canonical-model/src/figure-columns.ts:74) gives nothing for a list over a source. So hiddenInList (engine-list.ts:105) never asks previewSourceColumns on the ordinary list page.
- Example A: Tom may read jobs, lines and invoices, not customers. On "Ready to bill", Job 12 for Birch Ltd shows Customer "—", as if there were none. The old page wrote "See the record" (base surface-runtime.ts:7626). It breaks the contract in engine-sources.ts ("not shown to you", never empty) and rulings 36 and 42.
- Example B: Ana may not open one list that "Links to send again" rests its state on. Its first view "To send" goes by that state, so the read is refused (LIST_FIELD_NOT_AUTHORIZED) and the page in her menu fails.
It fails closed: no value leaks. First-page cards pass the company and are right.
How sure: the skipped question is certain from the code; both screens are worked out from it, not run. It is not a leak, so if you hold strictly to the five blocking kinds, it is a must-cure before the join rather than a block.
Smallest cure: add `|| selected.list?.source` to that condition, and one test that reads the PAGE for such a person. test/helpers/one-list-away.ts asks the gateway only, so it cannot see this.

## What was weighed and found good
- Figures: Due, Late, Links, Repeating months and Ready to bill keep the old rules. Moved tests hold the same amounts (Job Click 1,250.00 CAD).
- Hidden values: sorting, filtering, counting and adding up by a withheld column is refused. Currency goes with its amount. Two currencies are never one sum.
- Other companies: every read is held to one company; authority is checked again after the read.
- Bounds: too many rows is refused in words, and "Not everything is shown to you" stands on list, card, preview, file and assistant.
- RULE ZERO: no source, stage, document type or page known by name in the list engine. One named wire outside it is filed below.
- Migration 0378: adds rows to the closed parts only; no SECURITY DEFINER, no grant. ledger_repeats and contact_links_ended keep their own checks.
- Moved tests and controls: FIRST-PAGE-1, SERVICE-DUE-1 and SMALL-GAPS-271 controls point at the new files. The protections of the deleted pages that I looked for are proven on the lists.

## Filed:
- Ready to bill now works out all open records, at most 1,000, within the report's 5 s (packages/runtime/src/declared-report.ts:87; the record says ten), or shows nothing. The old page went 25 at a time. A shop with several hundred open jobs may get only "too much". Not measured; measure before a real company has that many.
- Due: the 20,000 bound now counts records whose date is still to come, so it refuses earlier, in words.
- Repeating months: over 200 repeats is refused in words; the old page showed the newest 200.
- The menu asks the rights of every engine list on every page of the app (linked-records.ts, closedLists).
- Search on a source with no readable text column binds a parameter no text uses: PostgreSQL 42P18 (engine-source-list.ts, `searched`).
- "Is empty" on a linked record's field the person may not see counts hidden as empty. Same as before this lane.
- A person kept to own customers may read "—" for one other customer's name.
- lateCard (surface-runtime.ts:21234) turns an old stored part "late" into the new card: a named wire, only for stored designs.
- own-result-doors.test.ts lost the door '/?due' and names no list in its place.
- Doubled `conditions` line in list-behavior/index.ts, requireSharedListEcho.

## Read
Properly: engine-source-list, engine-relation-sql, engine-figures, engine-read-common, engine-source-reads, engine-rests, condition-sql, list-condition-sql, step-due-read, due-again-read, links-again-read, repeat-months-read, ready-to-bill-read, unbilled-lines-read, their sources, the gateway, list-behavior and interpreter changes, engine-list, launcher, menu, migration 0378, operations-agent, engine-written, list-conditions, charge-figure-source, charge-so-far (its end).
Changes of tests: first-page, first-page-clicks, step-late, customer-link-days, due-again-clicks, repeating-journals (both), read-link-clicks, rent-stops-stock, charge-so-far, small-gaps-clicks, controls. small-gaps-275 and step-deadline in part.

## Not read
The last 40% of customization apply/list-view.ts, render.ts, targets.ts, source-list-targets.ts, condition-draft.ts, customize-screen.ts, condition.ts, source-list.ts, surface-presentation.ts (colour by an engine's value), and tests not named above.
