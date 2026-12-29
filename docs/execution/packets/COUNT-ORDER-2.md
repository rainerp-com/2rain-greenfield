# COUNT-ORDER-2: a figure typed long ago, and a piece written off by hand, are not booked twice

Status: CODE FINAL, STEP 2, 29 December 2026. ACCEPTED at 22e295b746; step 2 waits for the same reader, on the difference alone (from 7c625f117)
CI tier: pull request
Branch `packet/COUNT-ORDER-2` from `packet/COUNT-ORDER-1` 0789f6b881 (accepted).

**Grants: none. Migration: none.** No new table, page, action, right, setting, refusal code or kind of change.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** It is a rule of the stock engine: it holds for every count and correction the engine posts, and for whatever moved the stock, also a slip of a type a company made (`count-again.test.ts` takes goods with one no code names). `moved-since-count.ts` names no type; the engine hands it where movements are kept.

## Step 2: one line leaves a reviewed count, the others keep their moment
- **In one press on the refusal's own form.** Post refuses line 2; under the sentence stands "Take out line 2, Sample SEAL". The line leaves, the count stays reviewed at the moment it was counted, and the same form shows the review of Post anew: twenty counted 19 on Monday, four sold since, post now: 15, and nobody counts again. Several refused lines leave together; the first three are named.
- **General:** a refused step may offer `ways` (`StepWayOut`): any executor states them, the one Task page draws them, no type is named. It is Return to counting with the lines named (`takeOut`), no new action. The count's revision moves, so a Post read before with that line in it is refused. Each line has the history of any removed line.
- **Rights as now:** Return to counting, remove a line and Review, all three, asked by the gateway at the press (`alsoNeeds`); without one there is no button. Not for a count that takes another back, not for all lines (Cancel count).
- **Words:** at Post "the others keep their figures and the moment they were counted" is said of taking out; of counting again it says that Review asks for every line whose goods moved. At Review: "unless its goods move before then". The line to take out is named with its product.
- **Merges of products do not hold Post** (what a merge writes is told by its source, not its role; Review says "merged in"). **A move between two own companies holds, and is called that**: "moved to another of your companies, 1 EA". Taking the line out is the way on.
- Seen red on 7c625f117: 10 parts of `count-again`, 1 of `merge-stock`. Control: `count-line-out-rights`, run red and restored.
- **2,000 lines** (this sandbox, outside the books, one run, other checks beside it): Review 1.0 s, the refused page of Post 0.13 s, taking a line out 0.10 s, **Post of 1,999 lines 23 s** (300 lines: 4 s; 12 ms a line, the kernel's own work: the two questions of this packet are in the 0.16 s of the page). It holds the locks of those products that long. Not cured here.

## The faults, seen red on the code before (outside the books)

| Where | Before | Now |
|---|---|---|
| 1. 20 expected, 19 typed, 4 taken, a later 15 posted; the first one returned to counting and reviewed | **reviewed: 19 stand for 15** | Review refuses line 1 and names the slip's 4 and the later count |
| 1. one taken while the count was open | **reviewed: the missing piece disappears** | refused, count that line again |
| 2. 19 typed and reviewed, one written off by an adjustment, the count posted | **18 stand for 19** | refused at Post, and before the yes; 19 |
| 2. one found, added by hand, the count posted | **22 for 21** | refused; 21 |
| 3. one line counted later | the other lines' differences lost, nobody told | told, with the way to post them |

In the books 1 and 2 were refused already; the refusal now says which paper moved the goods.

## What it does
- **Review, in every company:** a line whose stock moved here after its figure was typed is refused: "Stock moved here after it was counted: line 1. Line 1, Part 1 (PART-1): taken from stock, 4 EA; counted again (CNT-000002). Nothing was changed. Count again: press Edit, empty the physical count and save, then enter what is there now and save. Then review it again. The other line keeps its figure, unless its goods move before then." It is the check the books had, asked everywhere. Papers and quantities only to who may read stock movements; what a later count found is not told.
- **Post:** the check of 1 at Review cannot catch 2 (the adjustment comes after Review), and refusing every movement at Post would stop each shop that sells while it counts. So Post asks one narrower question under the stock locks: did a person write the same stock up or down **by hand**, the same way as this line's difference, after it was counted?
- **The later-count refusal** adds: "The difference on line 1 was not booked either. To book it, take line 2, Sample SEAL, out of this count", and who has the button.

## Decisions, one line each
- **2 refuses, though it cannot be known that it is the same piece** (a second one may be gone): nobody can tell from the ledger, a sentence would leave a guess, and a button of a workflow reads none. The refusal is no dead end: one look at the shelf and one line typed again is always right.
- A sale, slip, transfer or an adjustment the other way does not hold Post; a line without a difference passes.
- `documentsOf` (the trace of a lot number) could not name a company's own slip where stock is not in the books; it can now, there too.
- Older tests that had the fault in them: `count-order` reviewed old figures again without counting (now counts), and a kernel test posted a count behind an adjustment of the same kind (now of the other kind; its control quotes the new figures). `count-books-together`, "two counts at once", expected one of two right refusals; it takes both.
- `record-names.test.ts` was **red on COUNT-ORDER-1 too** (a lot number called `number`): cured by its name.

## Left, one line each
- A slip of a company's own type that writes off scrap is a take like a sale; the engine cannot tell them apart, so Post does not hold for it: 18 stand for 19, outside the books.
- The count posted first and the same piece written off by hand afterwards: both stand (18), outside the books, and nobody is told. An adjustment after a posted count is a statement of its own.
- Taking a count back after somebody put it right by hand is not asked.
- After a line was removed, Edit numbers the lines from 1 again while the count's page keeps their numbers; the refusals name the product beside the number (the first three lines).
- In the books Post also refuses a line that was only sold from since it was counted, without naming it or offering to take it out: Return to counting and Review name it, as before.
- After a restore from a dump PostgreSQL's transaction numbers start again, so for figures typed before it the order of typing and moving is not known. As in the books today.

## What it costs
Median, one item with 10,000 movements here: Review 5.2 ms, Post 1.2 ms; twenty items, one of them with 10,000: 9.3 and 1.4 ms.

## Tests of the first step, on PostgreSQL 16 through the released operations
- New: `count-again` 11 (both faults, nothing moved, two at once twice, lots, serials, another place and company, rights), `count-again-clicks` 1 (Chromium, the size of a phone). Added: one each in `count-books-scrap` (to the cent), `count-order-books`, `inventory-stock-count` (the kernel alone).
- Whole files green: `count-order`, `count-order-books`, `count-books` and its `-costs`, `-scrap`, `-together`, `-units`, `inventory-stock-count`, `-counts`, `-counts-posted`, `inventory-terminal-state`, `opening-stock`, `transfer-in-books`, `document-stock-valued`, `batch-271-waiting`, `stock-speed-answers`, `lot-expiry-arrival`, `lot-buttons`, `shop-stock-ship`, `merge-stock`, `change-history-postings`, `stock-tracking-trade`, `stock-tracking-clicks`, `waiting-stock-clicks`.
- Types of the whole project, eslint, prettier, `regen-shared --check`, `check-expected-red.sh` (validated).
- **Controls**, each run red and restored: `count-again-books-only`, `count-adjusted-unchecked`, `count-again-number-as-typed`, `count-again-other-company`, `count-again-unread-told`; repaired or near, run too: `count-books-review-moved`, `count-expected-current-balance`, `count-order-unchecked`, `count-order-unread-told`.
- **`inventory-backup-restore` is red without this change too**: run on 0789f6b881 with only the new tests beside it, same words ("the movement fact table must carry the calendar-reading business-period check"). Whether it is green on GitHub was not checked.
- **Red here, for want of a real Docker or older history:** in `dependency-boundaries` the three tests of the matrix guard; in `repository-hygiene` "matrix lock and legacy-process waits"; in `test-lock-observability` "the matrix refuses to run when it cannot record its lease" (the rest of that file was stopped at 130 s); `ci-checkout` 2 (shallow clone). Please run these four on GitHub. The other architecture files are green.
- **Not run:** the full suites, `check-records.sh` (needs older history), the Playwright specs of `apps/web`, the other controls on the files touched. The shard numbers 806 and 807 are provisional.

## Tests of step 2, on PostgreSQL 16
- Whole files green: `count-again` 18 parts (seven new), `count-again-clicks` (a phone, the button), `count-order`, `count-order-books` (to the cent), `count-books-scrap`, `count-books-together`, `inventory-stock-count`, `inventory-stock-counts` 6, `count-books` 16, `stock-tracking-trade`, `lot-buttons`, `waiting-stock-clicks`, `merge-stock` 13, `company-moves`, `company-moves-numbers`.
- Architecture: `dependency-boundaries` and `repository-hygiene` red in the same four tests as above and no other; `test-lock-observability` and `ci-checkout` not run again; all other files: 2 red at first, green now (a list of table writes to extend; `tenant-completeness` needs the stand-in for Docker). Unit and integration: the 37 files that touch this, 1 red at first (the list of buttons), green now. Types of the whole project, eslint on the files touched, prettier, `regen-shared --check`, `check-expected-red.sh`.
- Controls run red and restored: `count-line-out-rights`, and near the changed words `count-again-unread-told`, `count-order-unread-told`. The other four of this packet were not run again.
- **Not run:** the full suites, a workflow or the assistant pressing `takeOut`, 2,000 lines in the books, many lines taken out at once.

## Test it yourself
1. A company without stock accounting, 20 of an item. Count it: 19, Review. Write a stock adjustment of -1 and post it. Press Post on the count: refused, stock stays 19.
2. Press Return to counting, then Review: refused, the adjustment is named. Edit, empty the figure, save, enter 19, save, Review, Post: 19.

3. Step 2: two products of 20, counted 19 and 19, Review. Sell 4 of the first. Count the second again, 19, and post that. Post the first count: refused, press "Take out line 2", then Confirm: 15 and 19.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"COUNT-ORDER-2","base":"0789f6b881cd554ab180eeb55375038c3d7e6434","head":"be7777b10ecc3fde1d82072cc4e8ba6735e39be9","changedPaths":[".github/workflows/ci.yml","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","packages/canonical-model/src/stock-difference.ts","packages/postgres-provider/src/company-move-key.ts","packages/postgres-provider/src/company-moves.ts","packages/postgres-provider/src/inventory-posting-capability-executor.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/later-count.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/moved-since-count.ts","packages/postgres-provider/src/moved-since-words.ts","packages/postgres-provider/src/stock-count-route.ts","packages/postgres-provider/src/stock-number-trace.ts","packages/runtime/src/semantic-operation-gateway.ts","test/architecture/record-state-writers.test.ts","test/evidence/COUNT-BOOKS-1.expected-red.json","test/evidence/COUNT-ORDER-2.expected-red.json","test/evidence/STOCK-COUNTS-2.expected-red.json","test/helpers/count-books-world.ts","test/helpers/count-order-world.ts","test/helpers/part-for-record-clicks.ts","test/helpers/part-for-record-world.ts","test/helpers/waiting-stock-steps.ts","test/postgres/count-again-clicks.test.ts","test/postgres/count-again.test.ts","test/postgres/count-books-scrap.test.ts","test/postgres/count-books-together.test.ts","test/postgres/count-order-books.test.ts","test/postgres/count-order.test.ts","test/postgres/inventory-stock-count.test.ts","test/postgres/inventory-stock-counts.test.ts","test/postgres/merge-stock.test.ts","test/postgres/waiting-stock-clicks.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/moved-since-count.ts","name":"movedSinceEntered"},{"path":"packages/postgres-provider/src/moved-since-count.ts","name":"adjustedSinceCounted"},{"path":"packages/postgres-provider/src/moved-since-count.ts","name":"movedSinceError"},{"path":"packages/postgres-provider/src/moved-since-words.ts","name":"movedSinceRefusal"},{"path":"packages/postgres-provider/src/inventory-posting-service.ts","name":"stockMovesOf"},{"path":"packages/postgres-provider/src/later-count.ts","name":"linesWayOut"},{"path":"packages/postgres-provider/src/stock-count-route.ts","name":"takeLinesOut"},{"path":"packages/canonical-model/src/stock-difference.ts","name":"mayTakeLinesOut"}]}
```
