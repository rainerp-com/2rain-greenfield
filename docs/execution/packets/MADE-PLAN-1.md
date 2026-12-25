# MADE-PLAN-1 — What open orders still need to be made and bought, what a made order was planned to cost, and totals over what a button made

Status: IN PROGRESS (design)
CI tier: pending full
Branch `packet/MADE-PLAN-1` from `packet/BATCH-270` 50bda0f31. Critical by content: orders, cost, invoiced amounts, one migration (0304). No new role, permission, ledger role, account or tax rule. Two trades each: a metal shop (frames from tube and plate) and a repair or rental yard (kits it assembles for its own fleet).

## What exists (file:line on the base)
- Parts lists inside lists, "makes" and "default": `canonical-model/structure.ts:42`; read `postgres-provider/structure-read.ts`. Item lead time and preferred supplier (BOM-6a). Lines that count as on order or promised: `canonical-model/item-flow.ts:98`.
- "Order from this list" (BUY-FROM-LIST-1): ticks, one draft per supplier, one transaction, a key per item, so twice makes nothing twice: `postgres-provider/buying-orders.ts:660`, page `apps/web/surface-runtime.ts:7136`. It sees only an item's own demand, never a parts list, and no days.
- BOM-6b (planner), 7a, 7b (drafts) were designed (`packet/BOM-PLANNING-DESIGN` §6) and never built: no branch, no commit.
- What a record cost, by closed sources: `stock_finish_lines` (0288:91). Nothing keeps a plan of it.
- Totals (`canonical-model/line-totals.ts:3984`): over lines, links and clocked time (`source: timeEntries`). Invoices are refused as counted records; the page's "invoiced" panel is not a value a formula can read. The stored link from a record to what its button billed: `open_item_supplied_by_key_prefix` (0159); to what it raised: `docgen_raised_records` (0160).

## Smallest version
1. **Plan for made parts.** One change kind, `declareMadePlan`, beside "Orders from the buying list": it names the record type work orders are (item, how many, stages from its lifecycle) and the day an order needs its goods. The Buying worklist then has "Plan for made parts". It reads; a press makes drafts through each type's own create, with that person's rights, all or none, under one key for the company's plan and BUY-FROM-LIST-1's keys for the items.
2. **Planned against actual cost.** One change kind, `declareCostPlan`, on a record type whose lines take stock at cost: it names the stage that opens the order. That move stores items, quantities and unit costs once (0304, append-only). The page shows plan, actual and difference.
3. **Totals over made records.** A third `source` of the total that exists, `made`: the invoices this record's button drafted (issued, not voided) or the records it raised. A formula reads it, so "left" is an ordinary formula.

## Worked amounts
- Order for 4 frames, 3 of P in each; 5 of P on hand, 2 on the way: needed 12, missing **5**. A draft for 5: missing 0. Pressed again: nothing.
- Two levels: 4 frames, 1 on hand: make 3; 2 sub-frames each, 1 on hand: make 5; 3 tubes each: needed 15, not 24.
- Days: frame needed on the 30th, lead time 5: start by the 25th; tube with lead time 10: order by the 15th.
- Plan at opening 12 P at 2.00 = 24.00 and 4 Q at 5.00 = 20.00: **44.00**. Taken 13 P (26.00) and 4 Q (22.00), outside bill 10.00: actual **58.00**, 14.00 over. The standard cost changes to 3.00 afterwards: the plan still reads 44.00.
- Order 1,000.00; billed 600.00 and issued: billed so far 600.00, left 400.00. A second bill 150.00: 750.00 and 250.00; voided: 600.00 and 400.00 again. A draft counts nothing. A credit note of 100.00 on the first: 500.00 and 500.00; voided: 600.00 and 400.00.

## Who, undo, words
- Plan: whoever may read the worklist, the orders, the parts lists and the work orders; one of them missing: no plan, said. Drafts: the right to create each type. Cost: only who may see what items cost (`stock_cost_right`); others read "not shown to you". A made total: who may read the counted records and their lines; else withheld, never smaller.
- Undo: a draft is archived or cancelled as today and is missing again; taking a change off leaves drafts and stored plans; a voided invoice leaves the total by itself.
- An item with two default lists, a loop, or a unit nobody can count is named and not proposed.

## Stays out
Hours and overhead in a cost (the owner has not decided). Capacity, minimum stock (the worklist has it), lots, purchases without a declared order type, sending or releasing anything. The real sign-in: closed until its own review.
