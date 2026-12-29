# BUY-ENOUGH-1 — Buy or make enough and not too little: smallest order, pack size, use until delivery, spare

Status: CODE FINAL (round 3: the two cures and the small point of the second read of 29 December; gates below)
CI tier: pull request
Branch `packet/BUY-ENOUGH-1` from `packet/BATCH-286` d138775116. Critical by content: quantities on orders.
**GRANTS: none. No migration (0465 stays free), no new right or role, no new kind of change.** Page reader 291, provisional.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? Fields a company adds to its items or to a record type of its own ("Add a field", "Add a link"), the change "Orders from the buying list" (widened, no second one), the lists over "What must be ordered" and "What open orders need", their buttons. Yes, on any record type. Proof on a type no code names: "Kiln terms".
**Done when**: `test/postgres/buy-enough.test.ts`, first and third step: 7 days, 3 a day, 5 spare, packs of 10, 8 there, 10 on day 9: 20, with its sum in words, for a bought and for a made thing.

## What a company sets up
In "Orders from the buying list", all optional, by hand or through the assistant: the number with the smallest order, with the pack size, with the spare amount (on the item, or on a record type of its own that links to one item); the first two also on a record type that links to a supplier and an item; over how many past days use is counted (1 to 730); the day an order needs its goods. One key, `ordersInto.enough` (`canonical-model/src/enough.ts`). Taken off, the design is as it was.

## How it counts (one engine, `made-plan.ts`, for bought and made)
- **Its own day (B1)**: an order the list makes gives each item its own expected day: on its line, or, where the day stands on the order, one draft for each supplier, currency and day, said in the review before the yes. A day a person types counts for all.
- **What is made (B2)**: where the design plans what is made and says what is enough, "What to order" is read off that same plan: open and draft jobs are on the way (named in the sum, taken off a minimum too), and parts count as needed. One sum, so the two lists say one number of one item.
- **The day**: today plus the item's delivery days. Missing = the larger of what is used until then and what is promised and needed for made parts by then, plus the spare, less in stock, less on the way by then, less on drafts. Use and promises are never added (the orchestrator's correction of 28 December): with 12 promised it stays 20, with 30 promised it is 30. The sum says which one counted.
- **Without a day (R1)**: a promise without a day is wanted now. A job for more than one of these days is due on the first day it can be ready where a part of what is missing has no day, or on the first day given if that is earlier; the button says so and why. So it counts for all of it once opened: 26 there, 30 without a day, 40 on day 40: 49 made, not 58. Bought goods came on their own first day already: tested with the same numbers.
- **The minimum (R2)** is one more part of the same sum, on both lists, for bought and made: at or below it by what will really be there (open lines in another unit counted right, jobs counted), the item is brought up to its level by the Buying worklist's own rule. Where nobody said what the other unit is, the item stays on the list and is named.
- **After that day** it looks at each day something is promised, with what has come by then: a late delivery still covers a later promise.
- **Used**: taken or shipped, less put back, in the last N whole days of the company. Counts, corrections, moves between places and returns to a supplier are not use. Nothing moved before the period: "too little history", with what did leave since, and use counts nothing. No delivery days: said, and use counts nothing.
- **Rounded** up to the smallest order, then to whole packs; asked for the supplier and item first, else for the item. Rows that say different numbers are named and round nothing. Parts are taken for the rounded number.
- **Less by hand** is said by the button and shown by the list "Order lines below what is sold" (also on the page of an order), never refused. A company that wants a refusal makes a rule over the number on the item: proven.
- Without the key every figure is as before.

## For the orchestrator to overrule, one line each
- After the first day goods can be here, use does not go on counting. "Use a day times the days until then" taken for every later day would order 180 today for one piece promised in 60 days; the list asks again each day, so nothing comes late.
- A promise without a day counts as wanted now, where use or a spare counts. What is on the way without a day counts as there.
- A spare amount given twice for one item: the larger one is kept.
- Use of an item is of the whole company. Places are kept apart as today: only stock at usable places counts, and a move between places is no use. A spare for each place is not built.

## Rights
Use rests on the list of stock movements, sizes on their lists and fields, "What to order" now also on the jobs and parts lists where they are planned. Any of it kept from a person, a hidden field too, or only their own: the list says it is withheld, never a smaller number, and the button tells no size either. Whoever had the list and may not read all of these loses it: the approver reads that before the yes.

## Place for expected need (DEMAND)
`needs` of `planMade` takes any quantity with a day: one more source is one more entry there. A second set of numbers is a second call with other needs. Neither is built.

## 10,000 items, 5,000 of them used (`buy-enough-many`)
No wall at 2,000 any more. Items are read a hundred at a time, four portions at once; both lists come whole: 5,000 rows, sorted, 100 pages. Such a read may now take longer than the five seconds of a list (`ownTime`, for any engine that reads in portions): without that every large company was refused.
**The time: 40 to 50 seconds a page here.** This packet's own reads and arithmetic are under half a second of it. The rest is "Stock by item", about 1.2 s for each hundred items with four at once: that is LIST-SPEED-1. **For that lane:** PostgreSQL compiling these statements (`jit`) is about half: the plan took 30 s with it and 17 s without.

## Gates (sandbox, round 3; BATCH-286 not merged again)
- PostgreSQL, each file whole and green on the final program: `buy-enough` 10, `buy-enough-again` 10 (two new steps: R1 made and bought, one minimum on both lists), `buy-enough-units` 3 (new: R2 with use, with a spare and with neither, without a plan and with one), `buy-enough-many` 3, `buying-orders` 7, `-clicks` 1, `-counting` 12, `-safety` 11, `line-prices-buying` 6, `made-plan` 6, `-clicks` 1, `-edges` 10, `-yard` 5, `cost-plan` 11, `batch-273-direct` 6, `direct-delivery-freight` 6, `-money` 1, `-doors` 11, `-clicks` 1. `buy-enough-units` takes about six minutes: putting a plan live in it is most of that.
- Red first, on the program as it was: "SPARE disappeared" on both halves of `buy-enough-units`; both new unit tests of `enough`. The new step of R1 was first red by a sentence that was missing; that the job is really made twice (9 EA more) is shown by its control.
- 73 unit, architecture, compiler and integration files that name what was touched: 71 green. Red as in round 2, in tests that ask a real Docker or a user who is not root, for the orchestrator: `dependency-boundaries` 17 to 19, `repository-hygiene` 10. `test-lock-observability`: its test 8 red as before, stopped at 560 seconds.
- Types: the first half clean; the second has the same 2 errors in `workflow-record-created-approval.test.ts` (665, 666), a file this packet does not touch. eslint and prettier on touched files, `regen-shared --check`, language coverage, `check-expected-red.sh`: clean.
- Controls run red and restored in round 3: `be-undated-made-twice`, `be-minimum-in-another-unit` (new); `be-minimum-forgets-jobs`, `be-jobs-not-seen` (re-pointed); `be-late-counts`, `be-late-never-comes`, `be-use-and-promises-added` (one more test named); `be-parts-of-the-missing`, `be-slowest-day-for-all`; `mp-drafts-forgotten`, `mp-shelf-forgotten`, `mp-on-the-way-forgotten`, `mp-lead-time-forgotten`, `mp-list-guessed`. Of round 2, on lines not touched since, not run again: `be-put-back-is-used`, `be-counted-is-used`, `be-kept-number-told`, `bfl-old-quantity-kept`, `bfl-proposed-beside-unknown`; of round 1 `be-use-of-another-company`.
- `company-rule-pins.json`: not changed in this round.

## Limits, filed
- A company that turns this on keeps the days on orders it sent before: an old order with its slowest item's day can still count as late once.
- A company that said what is enough now also sees items at their minimum in the plan for made parts, with their parts. An item the worklist lists only because it misread another unit, and which is above its minimum in truth, is shown with 0, not topped up.
- Without a plan for made parts, an open order of a customer in another unit still counts as the stock lists read it, for the minimum too. Older; with a plan it is counted right.
- An item that is made here can still be bought from "What to order". Its row and the review say that its parts count there too: order it or make it, not both. Bought, it is rounded to the supplier's pack; made, to its own.
- A parts list that names itself, or an archived item, now stops "What to order" too, with the sentence that says what to correct: its numbers would be wrong.
- A move, a count and a voided shipment stand in the test as rows like those the posting service writes: a company with stock in its books cannot do the first two by hand yet. The take and the put back are real.
- A press reads everything again, so on 10,000 items each step takes as long as the list until LIST-SPEED-1 is there.
- More than 20,000 open lines are still refused in words, as before.
- "Movements of stock" names no "What for" for goods taken by a company's own records (`MOVED_FOR` has no such words). Older, not touched.
- A smallest order for a supplier cannot be made a refusal, only the one on the item: a rule follows one link.
- Where no plan for made parts is set up, the parts of open work have no day in "What to order" and count as wanted now.
- Sizes are in the item's own unit.
- **For the join with LIST-SPEED-1**: `listRows` stays the only way whole lists are read, and the wider ask becomes its portion, 2,000 in place of 100, never a bound on the whole. `portion` is `min(PORTION, query.maximumResultCount)`, and `maximumResultCount` is the 100 a page may ask: so the server's own ask needs a number of its own beside it, given only by the server and never taken from a request; `listRows` then takes the smaller of `PORTION` and that number, for `recordIds` and `pageSize` alike. Without it the portion stays 100. Afterwards measure four portions at once again, and run `buy-enough-many`.
- Not checked: Customize clicked in a browser; the full run.

## Test it yourself
1. Customize: add "Pack size" and "Spare" to the item; in "Orders from the buying list" choose both and type 30 days; make the list "What to order"; Approve, Activate now.
2. Give an item 7 delivery days, pack 10, spare 5. "What to order" shows how the number came about. Order fewer: it says so and still makes the draft.
3. Or: `node --import tsx --test test/postgres/buy-enough.test.ts` (about two minutes).
