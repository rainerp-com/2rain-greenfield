# MADE-PLAN-1 — What open orders still need to be made and bought, what a made order was planned to cost, and totals over what a button made

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/MADE-PLAN-1` from `packet/BATCH-270` 50bda0f31. Critical by content: orders, cost, invoiced amounts. Migrations 0304 (how many a record finished), 0305 (kept plans), 0306 (what a record was billed, read by the record; `staff_member_closed_part` from its last text, 0302, with one row). Readers 227, 228, 229. In the batch: migrations 0314 to 0316, readers 231, 232 and 228. No new role, permission, ledger role, account or tax rule; no STOP. Two trades each: a metal shop (frames from tube and plate) and a rental or repair yard (kits it assembles for its own fleet).

## What a person sees
1. **Buying worklist, "Plan for made parts"** (change `declareMadePlan`): one row per item with needed for made parts, on hand, promised, on the way, on drafts, missing, and the latest day to order or start. Ticks, then "Read the drafts" (everything but the item can be changed), then **Confirm: make the drafts**: one work order per made item, one purchase order per supplier, all or none. Reading only until then; nothing is started, sent or posted.
2. **On the record: what its parts were planned to cost, what they did cost, the difference** (change `declareCostPlan`, which names the stage that opens it). The cost is compared with the FIRST plan for good. Opened again, the page says beside it on which day the plan changed, by how much and why.
3. **A total of what a record's own button made** (Customize, "Total of what its button made"): the invoices it drafted that are issued, or the records it raised; with "left" as an ordinary formula.

## The figures (by hand, in the tests)
- 4 frames of 3 P, 5 on hand, 2 on the way: needed 12, missing **5**. Pressed: 5 on drafts, missing 0. Pressed again, or from a second tab: nothing.
- Two levels: 4 frames of 2 subs, 1 sub on hand: 7 subs; of 3 tubes each, 20 on hand: **1**. A set of bolts built inside, 6 for 3: 2 each. Of 4 being made 1 is finished: 1 on hand and 3 on the way, not 4.
- Needed in 60 days, lead times 5, 2 and 10: start the frame in 55, the sub in 53, order the tube in 43.
- Plan at opening 12 P at 2.00 and 4 Q at 5.00: **44.00**. Cost 24.00 + 22.25 + 10.00 billed from outside: **56.25**, 12.25 more. P is 3.00 now; opened again: "Plan changed on ...: CAD 14.25 more than the first", and still **12.25 more**.
- 6 hours of welding at 40.00 on that job: named "not in this comparison", beside the hours clocked; no saving of 240.00. A job that makes 5 from 400.00 of parts and sells 2 of them on itself: 400.00 and 400.00.
- 1,000.00 agreed, 600.00 billed and issued: 600.00, left 400.00. Drafts count nothing. A second of 400.00: 1,000.00 and 0.00; voided: 600.00 and 400.00.
- **Credit notes (the correction to the design):** 100.00 issued on the 600.00: 500.00 and 500.00 left; a draft one: nothing; voided: 600.00 and 400.00 again.

## The reviews (REVISE twice, then ACCEPT), and what changed
1. **Opened again hid the first plan:** the first one leads; later ones are kept and shown beside it with day, difference and reason, a change of the hours of work too. A first plan without any part says so.
2. **Work was planned and never used:** only items kept in stock are planned; the others are named with quantity and unit, beside the hours clocked where the page has such a total.
3. **What the job makes was in the plan only:** it is in neither side now, also when that item was merged into another. Found with it: a job that does not say what it makes showed no parts used at all; repaired.
4. **Billed so far was open in the real sign-in:** closed in the worker and in the database (`addDerivedValue`, `kind=made`).
5. **Many invoices:** the links are read by the record through an index, for the panel "invoiced" too; the test asks the database how it walks that function. A total without a value says why (more than 50,000 lines, another currency, no amount), and the record always opens. **Measured with 5,201 lines of one order and 50,000 of others, in a busy sandbox: its page 312 ms; 25 orders of a list page 5,103 ms, and 4,578 ms before those lines existed.** The list's time is the ordinary read of 25 records, one after the other.
6. **Rule J, stages:** a work order is on the way in the stage a new one starts in (written into the change from the lifecycle's own start) and in the stages whose lines are promised, in no other; the page says so. Before, that was worked out from the shape of the lifecycle. A raised record is left out only when a move into its stage is marked as cancelling, or is the form's own Cancel into a stage marked Blocked. "Order from this list" keeps its own reading.
7. **Rule J, units (round 2's B1):** only the unit the design names counts; without one a line is in the item's own unit, as Take has it: "ea" and "Unit 7" are 20.00 and 12.00, planned and taken. The plan for made parts reads it by the same rule (round 3): 2 on such a line are 2. Where a unit is named, 2 BOX have no known cost, Take refuses them and the plan names the line; capitals and spaces do not matter.
8. Smaller: a merged item is one row; who sees only their own parts lists gets no plan; a rental yard and a building repairer in the database tests.

## The correction, and one difference from what it says
It asks for the reading the panel "invoiced" already uses. On this base that panel takes no credits off, and says so ("credits given later are not taken off", `apps/web/src/record-invoiced.ts`). So the total uses the one reader of issued credits there is, `creditedOnLines` (`postgres-provider/billing-credited.ts`), which billing uses; no second one was written. The panel is unchanged. **Question for the owner:** shall it take credits off too? Today it can say 600.00 beside a total of 500.00.

## Who, undo, never twice
- Plan: who may read the worklist, the orders, the work orders and the parts lists; one missing: no plan, and it says so. Drafts go through each type's own create with the person's own rights; who may not make one kind gets no tick for it. Another company's records count nothing.
- Never twice: the keys BUY-FROM-LIST-1 takes for each item, now also over what is being made of it. If something changed since the page was read, nothing is made and the new figures are shown.
- Cost: only who may see what items cost (`stock_cost_right`); others read "not shown to you". A made total: who may read the invoices, their lines and the credit notes; else hidden, never smaller.
- Undo: archive or cancel a draft and it is missing again. Taking a change off hides plan and cost; kept plans stay stored.
- An item with two default lists, a loop, or a unit nobody can count is named and not proposed.
- All of it is closed in the real sign-in (on the list "after its own review", `staff-review-kinds.ts`).

## Company B (`company-rule-pins.json` moved; both texts printed and compared)
Its release bytes and the approver's text are the same; no line went or changed, except that two sentences name one more source of a total. New: `targets` has empty `madePlanOffers` and `costPlanOffers`, and `madeTotals` naming what its button makes; the prompt says that in one paragraph; `schema` and `words` have the two new kinds and the source `made`.

## Controls (`test/evidence/MADE-PLAN-1.expected-red.json`, 31)
One for each claim about money, stock and rights, and one for each repair of the reviews: `mp-` the plan (12), `cp-` the planned cost (10), `mt-` the totals (9). All 31 went red for the declared reason and were restored, with the repository's own runner in clean clones: 25 on the code of 86e0d6966, and on the code after it, whose only product change is `made-plan-read.ts`, the six that touch that file (`mp-unit-guessed`, `mp-own-records-planned`, `mp-finished-twice`, `mp-right-not-asked`, `mp-company-forgotten`, `mp-stage-forgotten`).

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Typecheck, ESLint and Prettier on the touched files, boundaries, `regen-shared --check`, `check:schema`, `check:app-release` (the shipped release did not move), release lineage, expected-red validate: green.
- PostgreSQL, own files: `made-plan` 6/0, `made-plan-edges` 9/0, `made-plan-yard` 5/0, `made-plan-clicks` 1/0, `cost-plan` 11/0, `made-totals` 3/0, `made-totals-credited` 1/0, `made-totals-many` 2/0, `made-totals-clicks` 1/0 (clicks in Chromium).
- PostgreSQL, neighbours: `buying-orders` 7/0, `-safety` 10/0, `-counting` 12/0, `-clicks` 1/0; `many-makers` 14/0, `-clicks` 5/0; `record-invoiced` 1/0, `billed-shares-money` 1/0, `time-totals` 15/0, `stock-finish` 3/0.
- Unit, architecture, compiler and agent: the 175 files that touch what changed, and `part-pairs-1` to `-6` (the two kinds are in the pair matrix, which was filled up for the base's own open pairs too). Red here and on the untouched base alike: `learn-tour`, `customization-ai-draft-slice2`, `fixed-asset-depreciation`, `steps-that-stay`, `merge-points-at` (`changeHistories`), one case each; `repository-hygiene` (one case); `part-pairs` (one case, "role.own, then step.agree").

## Not verified
Hosted CI; the real sign-in (closed there); a real model call (cases MP01 and CP01 are scored by a scripted model); a phone; `check:reachability` (needs a full run); the plan's speed with thousands of open lines.

## Decisions, one line each
- Missing = needed + promised − on hand − on the way − on drafts, at each level; only what is missing is opened into parts; rounded up once, at nine places.
- A part's planned cost is its standard cost in the currency its stock is held in, else its average in stock; unknown: said, and no total.
- What is finished keeps what it cost on the record; hours and overhead are in neither figure, and the page says so.
- A total of made records counts by the button's stored link, never by a link somebody typed.

## Limits
- One record type is planned, with one date for orders. Built-in sales orders have no day; goods on the way count whatever day they come; lead times are calendar days; a minimum is not looked at (that is "Order from this list"). Up to 2,000 items, else no plan and it says so.
- Found on the way, not touched: checking a release reads the shape of "ordered for" again at every write (`ordered-for-facts.ts`), most of the four minutes the largest test design takes to go live.
- A draft the plan makes fills a line's own field "Unit" with the item's unit, because such a field is usually required.
- "Fill lines" pressed on a draft the plan made adds the parts a second time.
- A record opened before the change has no plan. Clocked hours stand beside planned work only where the record has a total of them.
- A made total reads up to 50,000 lines, cannot be used in a rule or in a total of totals, and is offered only where a button bills.

## For the join
New shards 487 to 491. Three controls of BATCH-266 and BATCH-268 name 0306 now, one of LABOUR-COST-2 the wider schema (all four run red again): `staff_member_closed_part` must be restated from its last text, taking one row from here. SECTIONS-ONE-BILL-1 calls a raised record cancelled by a wider rule than `stagesOfType` here: use one. A supply key without the record in fourth place would not be read. Both the panel and the totals read `storedInvoiceLinesSql`. `db/schema.snapshot.json` was behind the base's own migrations up to 0303; it is made again here in full, so make it again after the merge. `new-change-kind.mjs`, `part-pairs.json`, the reader numbers and the migration numbers move with other lanes.

## Test it yourself
1. Local demo, Customize: orders with "Plan incoming stock", parts lists that say what they make, jobs that take parts; then "Orders from the buying list" and "Plan for made parts".
2. One frame takes 3 of P. Put 5 of P on the shelf, order 2, open an order for 4 frames. Buying worklist, **Plan for made parts**: P misses 5. Tick, read, confirm; do it again from a second tab: nothing is made.
3. "Planned and actual cost" on the job, then open it: the plan stands on its page. Change the standard cost, reopen and open it: the first plan stays, the change is named.
4. "Total of what its button made": issue an invoice of 600.00 of 1,000.00: 400.00 left; credit 100.00: 500.00 left.
5. Or: `node --import tsx --test test/postgres/made-plan.test.ts` (about four minutes).
