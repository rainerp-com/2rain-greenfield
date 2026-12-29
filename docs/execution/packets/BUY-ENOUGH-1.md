# BUY-ENOUGH-1 — Buy or make enough and not too little: smallest order, pack size, use until delivery, spare

Status: BUILT (gates green in lane but for what is named below; one independent reader follows)
CI tier: pull request
Branch `packet/BUY-ENOUGH-1` from `packet/BATCH-286` d138775116. Critical by content: quantities on orders.
**GRANTS: none. No migration (0465 stays free), no new right or role, no new kind of change.** Page reader 291, provisional.

**RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? Fields a company adds to its items or to a record type of its own ("Add a field", "Add a link"), the change "Orders from the buying list" (widened, no second one), the lists over "What must be ordered" and "What open orders need", their buttons. Yes, on any record type. Proof on a type no code names: "Kiln terms".
**Done when**: `test/postgres/buy-enough.test.ts`, first and third step: 7 days, 3 a day, 5 spare, packs of 10, 8 there, 10 on day 9: 20, with its sum in words, for a bought and for a made thing.

## What a company sets up
In "Orders from the buying list", all optional, by hand or through the assistant: the number with the smallest order, with the pack size, with the spare amount (on the item, or on a record type of its own that links to one item); the first two also on a record type that links to a supplier and an item; over how many past days use is counted (1 to 730); the day an order needs its goods. One key, `ordersInto.enough` (`canonical-model/src/enough.ts`). Taken off, the design is as it was.

## How it counts (one engine, `made-plan.ts`, for bought and made)
- **The day**: today plus the item's delivery days. Missing = the larger of what is used until then and what is promised and needed for made parts by then, plus the spare, less in stock, less on the way by then, less on drafts. Use and promises are never added (the orchestrator's correction of 28 December): with 12 promised it stays 20, with 30 promised it is 30. The sum says which one counted.
- **After that day** it looks at each day something is promised, with what has come by then: a late delivery still covers a later promise.
- **Used**: taken or shipped, less put back, in the last N whole days of the company. Counts, corrections, moves between places and returns to a supplier are not use. Nothing moved before the period: "too little history", and use counts nothing. No delivery days: said, and use counts nothing.
- **Rounded** up to the smallest order, then to whole packs; asked for the supplier and item first, else for the item. Rows that say different numbers are named and round nothing. Parts are taken for the rounded number.
- **Less by hand** is said by the button and shown by the list "Order lines below what is sold" (also on the page of an order), never refused. A company that wants a refusal makes a rule over the number on the item: proven.
- Without the key every figure is as before.

## For the orchestrator to overrule, one line each
- After the first day goods can be here, use does not go on counting. "Use a day times the days until then" taken for every later day would order 180 today for one piece promised in 60 days; the list asks again each day, so nothing comes late.
- A promise without a day counts as wanted now, where use or a spare counts. What is on the way without a day counts as there.
- A spare amount given twice for one item: the larger one is kept.
- Use of an item is of the whole company. Places are kept apart as today: only stock at usable places counts, and a move between places is no use. A spare for each place is not built.

## Rights
Use rests on the list of stock movements, sizes on their lists and fields. Kept from a person, or only their own of it: the list says it is withheld, never a smaller number.

## Place for expected need (DEMAND)
`needs` of `planMade` takes any quantity with a day: one more source is one more entry there. A second set of numbers is a second call with other needs. Neither is built.

## Cost on 10,000 items, 1,500 used, 15,000 movements
This part adds about 2 seconds: 45 ms for use and sizes, 16 reads of about 115 ms for the figures. **Found, older:** the two stock lists under "What to order" take 18 to 20 seconds EACH there, 38 of the 40 seconds of the page, with or without this packet. More than 2,000 items used or short is refused in words, as before; the plan for made parts refuses over 2,000 items of any kind.

## Gates (sandbox, on d138775116; BATCH-286 moved on since and says STOP, so it is not merged again)
- PostgreSQL, each file whole and green: `buy-enough` (new, 9 steps), `buying-orders`, `-clicks`, `-counting`, `-safety`, `line-prices-buying`, `made-plan`, `-clicks`, `-edges`, `-yard`, `cost-plan`, `batch-273-direct`, `direct-delivery-freight`.
- Unit: `enough` 10, `enough-customize` 7 (new). 312 unit, compiler and architecture files were run one by one. `line-host` was red (the list of readers wanted 291), cured and green alone.
- Still red, not from here: `link-set-later` 7 is red on the base too (two file names in the wrong order). `dependency-boundaries` 17 to 19, `repository-hygiene` 10, `test-lock-observability` 8 and 20 are in files that ask a real Docker or a user who is not root: the orchestrator runs these.
- Types: the first half clean; the second has 2 errors in `workflow-record-created-approval.test.ts` (665, 666), a file this packet does not touch; not run on the base by itself.
- eslint, prettier, `regen-shared --check`, language coverage, list of controls: clean.
- Controls run red and restored: `be-late-counts`, `be-late-never-comes`, `be-use-and-promises-added`, `be-parts-of-the-missing`, `be-use-of-another-company` (new); `mp-drafts-forgotten`, `mp-shelf-forgotten`, `mp-on-the-way-forgotten`, `bfl-old-quantity-kept` (text changed, re-pointed).
- `company-rule-pins.json`: the four digests of the assistant's words and offers taken again, for this change says more; the approver's text of an unchanged design is the same.

## Limits, filed
- "Movements of stock" names no "What for" for goods taken by a company's own records (`MOVED_FOR` has no such words). Older, not touched.
- A smallest order for a supplier cannot be made a refusal, only the one on the item: a rule follows one link.
- In "What to order" the parts of open work have no day and count as wanted now; the plan for made parts knows their day.
- Sizes are in the item's own unit.
- Not checked: Customize clicked in a browser; the full run.

## Test it yourself
1. Customize: add "Pack size" and "Spare" to the item; in "Orders from the buying list" choose both and type 30 days; make the list "What to order"; Approve, Activate now.
2. Give an item 7 delivery days, pack 10, spare 5. "What to order" shows how the number came about. Order fewer: it says so and still makes the draft.
3. Or: `node --import tsx --test test/postgres/buy-enough.test.ts` (about two minutes).
