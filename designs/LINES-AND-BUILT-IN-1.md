# LINES-AND-BUILT-IN-1 · A line can do what its record can; no built-in orders

Design only, 2026-12-23, from `packet/BATCH-261` `014ff4d43`. Adds to `docs/design-notes/BLOCK-GAPS.md` (cause 7, "Built-in
screens"). Paths: `CU/` `CM/` `CO/` `PG/` `DO/` = `packages/{customization,canonical-model,compiler,postgres-provider,domain}/src/`.
**[ran]** = tried in a throwaway copy of the code, not committed. Everything else was read. No PostgreSQL and no browser was run.

## 0. The answer

1. **A line is nearly a full record already.** It has its own company column, page, read and edit rights and one-record query
   (`CU/apply/line-table.ts`: entity, `addRecordOperations`, the three surfaces). For the clock, the work log, collecting
   costs and an approval on its own action, one guard is all that stops the design. [ran] Without the guard all four apply to
   the lines of Jobs in the three-in-one company and compile. **That is the design, not the whole truth:** the header's
   figures would not see the line's (section 1).
2. **"Header before line" is not the rule of this code.** ADR-0094 (contract 9, lines 139-147) says the opposite:
   existing line, company, header, then new lines. The brief and question 11 of the note should be corrected (section 2).
3. **The money engines need nothing from the built-in orders.** Four things that owners use do, and they sit in the
   sales or purchasing module by accident: stock held for a line, the price finder, the two stock planning lists, and the
   average cost reads. Move these four and the starter can stand alone (section 4).
4. Of what only the built-in orders do, **only the credit limit needs a new engine rule**. The rest is a setting, a fact
   or a step that is already on its way.
5. Start with **LINE-HOST-1** and **HOLDS-HOME-1**. They share no source file. Both wait for batch 262.

## 1. Question 1: what a block asks of its host

| Block | Asks for | For a line: who answers | State |
|---|---|---|---|
| Clocked time | company, page, one-record query, read and edit right, not archived (`CU/time-clock.ts:200-241`; SQL `0256` `time_apply`) | The line, all of it. The SQL reads only the table of the type it is given | One guard, `:236`. [ran] compiles |
| Work log | The same (`CU/work-log.ts:180-220`, `0134:222`) | The line | One guard, `:215`. [ran] compiles |
| Cost | A company-scoped read and a text field (`CU/apply/ledger-cost-object.ts:113-129`, `CM/ledger-cost-object.ts:29`) | The line | One guard, `:121`, and the offer `CU/targets.ts:626`. [ran] compiles. Work of its own: the header's profit |
| Approval of an action | A lifecycle, a read, a right to decide | The line's own lifecycle. Its stage is also checked against the header's (`CM/line-rows.ts:69`, `requireParentStates`) | **Not refused at all**: only the form hides it (`CU/move-approval-draft.ts:145`). [ran] compiles with no change. Work of its own: what the yes covers |
| Approval of edits | The header's stage | The header already (`CM/move-approval.ts:436-461`) | Works on lines today |
| Price rule | customer, currency, start, end, quantity | Customer and currency: the header. Dates and quantity: the line | **The engine can already do it**: a role may be read from the parent (`CM/engine-role-source.ts:58`, `PG/billing-quote.ts:100, 350`; compiled in `test/integration/engine-role-binding.test.ts:137`). Customize refuses it in three places and never writes the parent read |
| Booking | company, a right, stages | The line | Works; a line can book today |
| Stock | The record, and names its line table (`CM/line-stock.ts:1300`) | Both, on purpose | Works; "hold part of ONE line" is missing |
| Bills | A header to raise from; "Bill lines" already takes the lines (`PG/docgen-bill.ts:92`) | Lines are billed as part of their record | Right as it is |
| Signature, customer's yes | A paper of the record and a contact (`CO/documents.ts:352-371`; the yes is SQL of its own, `0203`) | The header | Stays |

**Which refusals fall away with one change.** The change: one function, `blockHost(definition, entityId)` in `CM/`, that
returns the subject and, for a line, its header (the parent link, the header's stages, its locked stages). Each block asks it
and no longer looks for `parentScopedChild` itself. `EngineRoleSource.parent` is the model to copy; do not invent a second one.

| | Refusals |
|---|---|
| **Fall away** (4) | clock, work log, collecting costs, the approval form |
| **Need work of their own** (6) | Price rule (`CU/apply/billing-binding.ts:140,147,159,230`, `CU/billing-binding-draft.ts:162,199`). Billing of clocked time (`CU/time-billing-draft.ts:185`). Due again (`CM/due-again.ts:114`, `CU/due-again-offers.ts:48`). A line's move as a linked step (`CO/linked-step-admission.ts:119-127`): the runner must check the header's stage first. A button from one line, and collecting (`CM/document-generation.ts:779, 1772`). A line's action that cancels (`CU/apply/lifecycle.ts:95`, `CM/line-stock.ts:298`): what it lets go is held by the record |
| **Stay** | No lines on lines (`CU/apply/line-table.ts:60`). Locking belongs to the record (`CU/locked-stages.ts:33`). "Choose the record, not its lines" in stock, copy lines, counts for planning and parts lists (`apply/line-stock.ts:185`, `line-fill.ts:58`, `item-flow.ts:129`, `structure.ts:81`): these blocks are given the record and find the lines. Picking a line as a link target (`linked-document-draft.ts:155`): a line has no name of its own. The customer's yes and the signature |

The note's gap "Lines + Linked steps" is half closed: a line's own action may already START a step (`CU/linked-step.ts:200-245`
does not ask). Only being the target is refused. By reading; I found no test of it.

**What goes silently wrong if only the guards go.** This is why it is a packet and not a deleted line:
- **Hours vanish from the job.** The time list, the labour cost (`labour_cost_for_record`, `0220`) and the billing of time
  ask for one record ID. Hours on a line are in none of the header's figures, and the bill is short.
- **"Close only when nobody is clocked in"** (FACTS-1) asks the record, not its lines. It would pass.
- **Profit is split.** `ledger_record_pl` answers one record. A cost on a line is missing from the header's profit; if a
  posting named both, it would be counted twice. One posting names one record; the header adds its lines when it is read.
- **A yes on a line does not cover its header.** The image binds the row and the rows below it (`PG/move-approval.ts:127-175`),
  never the row above. Change the customer after the yes and the yes still counts.
- **Not a problem:** a line under an archived record. A record with live lines cannot be archived
  (`assertNoActiveDependents`, `PG/module-runtime-interpreter.ts:10477`; the parent link is `restrict`).

## 2. The lock order

ADR-0094, contract 9: **existing line, company, header, new lines. No writer takes a header and then waits for an existing
line.** It is followed by edits of a line (`module-runtime-interpreter.ts:6470-6477`), approvals (`PG/move-approval.ts:12-24`)
and "Bill lines" (`PG/docgen-bill.ts:92`). Two known ways around it:
- An edit of the header that recalculates its lines takes them with `NOWAIT` and says "Try again" (`:6587`). Sound.
- **Counting takes parents, then source lines, then lines** (`0149_progress_chain.sql:162`). Against somebody editing one of
  those lines this can be a deadlock. PostgreSQL ends it; it is retried once (`PG/request-context.ts:90`) and then reads
  "Retry" (`module-runtime-interpreter.ts:19060`). Nothing is lost. By reading; I did not race it.

Rule for every slice below: a block on a line locks **the line, then its header `FOR SHARE`**, never the other way round. Today
the clock and the work log lock the line only. They need the header as soon as they look at its stage, in this order.

## 3. Question 2: what only the built-in documents do

| What | Built-in | Owner-built today | What gives it |
|---|---|---|---|
| Customer on hold stops the order | `PG/settlement-capability-executor.ts:1581` | A yes/no on the customer; the form for waiting knows two things only (`CU/guard-move.ts`) | Setting: "a yes/no of a linked record" as one more fact, after FACTS-1 |
| **Credit limit at confirm** | `:1583-1617`; one confirmation per customer at a time, `:1541` | Nothing | **New rule**: "owed by this customer" as a fact, and a check on an action under a lock per customer. A fact alone lets two people pass together |
| Credit still free, on the customer's page | `PG/credit-read-model.ts:48` | Nothing | The same fact |
| Hold part of one line, at a chosen place or number | `DO/sales/workspace.ts:1162`, `PG/fulfillment-lifecycle.ts:234` | An action holds every line in full or refuses (`PG/line-stock-hold.ts:931`) | "Hold for this line, this much", on the same hold rows |
| What is owed per order | `PG/commercial-read-model.ts:385` | "Invoiced from this record": totals, not what is still open (`CM/record-invoiced.ts`) | Add the open balance to that figure, then offer it as a fact |
| Ordered, received, billed | `:503, 703` | The match exists for own documents (`CM/document-match.ts`) | Show its answer on the order's page |
| Counter sale | `DO/sales/workspace.ts:389, 1672`; its steps commit one by one | Every piece, each its own press | Steps that post (STEPS-2). No block of its own |
| Change of an approved order | `DO/purchasing/approvals.ts:18` | **Exists**: edits in chosen stages ask for a yes, lines included (`CU/apply/approval.ts`) | A setting in the starter. The note is out of date here |
| Close the unshipped rest, with a reason | `PG/purchasing-order-lifecycle.ts:217` | A person lowers the line; the count stops them going too low (`0149:278`) | One action on a line; belongs to QUANTITY-1 |
| Close or cancel only when nothing is open | `:80`, `PG/fulfillment-lifecycle.ts:643` | FACTS-1 brings `countedInFull` and `linkedHereIn` | A setting, after batch 262 |
| Price lists by customer and quantity | `DO/sales/definition.ts:243` | **Borrowed from the sales order**: its price finder and the pickers of its form (`CU/apply/priced-record.ts:87-104`) | Move both to the catalog (PRICES-HOME-1) |
| Ship-to address as it was that day | `DO/sales/definition.ts:816` | An address field; I found no "copy it as it is now" | A copy when the customer is chosen, in line fill. Not sure |

**The owner-built side is ahead** in buying for a job, freight and duty on goods, cost per record, and one bill for several
sources. **Neither side has** receiving more than ordered (both refuse), FX between order and limit, or a manager's
override of a credit refusal. Imports, prints and the customer's pages were not compared one by one.

## 4. Question 3: who still needs the built-in types

**Experiment [ran].** From the shipped application I removed the sales and purchasing modules and everything that names them,
then played the steps of the three-in-one company. What is left is 20 record types and is a valid design. It does **not**
follow that it compiles as a release: I did not get that far. These broke, and each is a real knot:

| # | What broke, in the platform's words | Why | Cure |
|---|---|---|---|
| K1 | "Stock by item and the Buying worklist are not in this release" | Both lists read the sales module's reservations and purchase order lines (`DO/app/list-declarations.ts:587, 1068, 983, 1097`). Without them the starter's first step is refused, and so its orders, receipts and bills | HOLDS-HOME-1 |
| K2 | "Include the stock cost records in this release" | The average cost names goods receipts and vendor bills (`CM/stock-cost-inputs.json`, `CU/line-stock.ts:38`) | COST-HOME-1 |
| K3 | No price finder is left | The only one is declared by sales | PRICES-HOME-1 |
| K4 | No customer page, so nothing can link to a customer | The page of Party reads `party_credit_get`, which sales makes (`DO/app/builder.ts:295`, `DO/sales/workspace.ts:1851`). With the plain read the fleet, the bookings and their rules apply | CREDIT-LIMIT-1; a line in HOLDS-HOME-1 until then |

Read, not run:
- **K5, the largest at run time.** "Hold stock" on an owner's lines finds its hold only if the built-in **shipment** exists
  (`PG/fulfillment.ts:105-127`, `PG/line-stock-hold.ts:115`). The hold's link to a sales order line is already optional.
- **No dependency found:** settling, statements, card payments, bank, ledger, imports, billing, the assistant's tools, metric
  cards. A statement per Party is even refused WHILE the old receivables are there (`CO/document-templates.ts:285`).
- **Go away or are rebuilt:** Today (`DO/app/today.ts`), Warehouse tiles, order entry, the receipt-only start of automations
  (`PG/workflow-execution.ts:19`), the approval option of purchase orders (`apps/api/src/composition-root.ts:217`).
- **Item and Location** are asked for by the spelling of their ID in about twenty places (`CM/line-stock.ts:1319`,
  `CU/line-stock-draft.ts:291`, `CU/apply/item-flow.ts:148`, `PG/line-stock-draft.ts:452` and more). This does not stand in
  the way of removing orders. One function, "the stocked type and the place type of this release", replaces them later.

**What is deleted at the end:** `DO/sales` and `DO/purchasing` (8,889 lines) and 9,300 lines of engines in `PG/` (fulfilment,
receiving, payables, receivables, settlement, commercial and credit reads), less helpers that 28 files import from
`fulfillment*.ts`. 235 of 2,290 test files name one of these types; how many really need it is not known. The guard
`test/architecture/first-party-names.policy.json` requires six names, five of them documents that go (orders, shipment, invoice, bill), so it must
change in the commit that deletes them. That file is Critical.

## 5. Question 4: the way there

| # | Slice | Useful alone because | First red test | Risk | Main files |
|---|---|---|---|---|---|
| **L1** | **LINE-HOST-1**: `blockHost`; clock and work log on a line; the header shows its lines' hours | A crew clocks on the task, not on the whole job | Clock on a line: the header's hours stay 0 | Medium: hours missing from a bill | `CU/time-clock.ts`, `work-log.ts`, `PG/time-clock.ts`, new `CM/block-host.ts`, a migration |
| L2 | LINE-APPROVE-1: the form offers a line's action; the yes also binds the header's row | Approve one line of an order | Yes, change the customer, press: it still goes | Medium. Every change of the header then ends the yes: safe, sometimes tiresome | `CU/move-approval-draft.ts`, `PG/move-approval*.ts` |
| L3 | LINE-PRICE-1: customer and currency from the header | Each unit on an order has its own dates and price | Two lines, two periods, one invoice | High: money. The engine exists (`test/integration/engine-role-binding.test.ts`) | `CU/billing-binding*.ts`, `apply/billing-binding.ts`, the price form |
| L4 | LINE-COST-1: a line collects cost; the header adds its lines | Profit per task | A cost on a line: missing from the header, then counted twice | High: figures. After L1, for labour | `CU/apply/ledger-cost-object.ts`, ledger SQL |
| **B1** | **HOLDS-HOME-1**: holds live in the stock module and need no shipment (K1, K5) | Stock planning works for own orders alone | Hold on a release without a shipment: refused | High: stock figures | `DO/sales`, `DO/inventory`, `DO/app/list-declarations.ts`, `PG/fulfillment.ts`, `line-stock-hold.ts` |
| B2 | PRICES-HOME-1: the price finder and its pickers in the catalog (K3) | Price lists survive any change of the sales form | Own priced lines without the sales form: refused | Medium: a wrong price is silent. Same prices before and after | `DO/sales/definition.ts`, `DO/catalog`, `CU/apply/priced-record.ts` |
| B3 | COST-HOME-1: average cost from movements and own receipts (K2) | Cost without a built-in receipt | Take at cost on a release without vendor bills: refused | High: value of stock. Run old and new side by side | `CM/stock-cost-inputs.json`, `PG/document-stock-cost*.ts`, `inventory-valuation*.ts` |
| B4 | CREDIT-LIMIT-1: the fact and the check under a lock (K4) | Any record can respect a limit | Two confirmations at once pass together | High: money, and a leak: a refusal tells what a customer owes | new files; FACTS-1's `record-fact*.ts` |
| B5 | STARTER-2: hold, approval of changes, prices, credit, open balance per order, Today from own lists | A blank company starts complete | The starter lacks each one, by clicking | Low | `DO/starters`, `CU/starter.ts` |
| B6 | TESTS-MOVE-1, several lanes by folder | Tests stop needing the old types | The list of files that name them may only shrink | Low, long | `test/` |
| B7 | BUILT-IN-OUT-1: remove, re-baseline | About 18,000 lines less; `unknown` writers fall away | The application without the two modules installs and runs the starter by clicking | High: the size. Only after the owner says so | everything above |

**Order.** L1 to L4 in order: L2 can run beside L1, but L4 needs L1. B1 before B2 and B3, because all three touch `DO/sales`;
B4 beside any of them; then B5, B6, B7. **Together without a shared source file:** L1 with B1; L2 with B2; L3 with B3 or B4.
All share the generated lists, reader numbers and migration numbers, which the integrator renumbers, and each B slice
re-makes `apps/web/release/app.*`: **never two B slices that change the application at once.**

**Wait for batch 262.** STEPS-1, FACTS-1, BOOKING-EDGES-1 and GREEN-TAG-1 change `PG/line-stock-hold.ts`, `PG/time-clock.ts`,
`CM/linked-step.ts` and the interpreter. L1 and B1 start from it, not from 261.

A test to add with B1 and keep to the end: the experiment of section 4 as an architecture test. It removes the two modules,
applies the starter and compares what breaks with a list that **may only become shorter**. B7 starts when it is empty.

## 6. Brief 1: LINE-HOST-1

1. **What is it?** "People can clock in and keep a log on one line of a record." Nearest: Clocked time. Not a new kind:
   `addTimeEntries` and `addWorkLog` take a line as they take a record.
2. **Works on:** any own type of one company, and its lines. Fact that was missing: who the parent is. `blockHost` reads the
   stored parent link, never a name.
3. **Started by:** the line's own page, by a person. Their rights on the LINE's type, in the line's company. Not by an automation.
   The step catalogue of STEPS-1 offers it only after its own test; until then refuse in words.
4. **Changes:** no stage, no record. `CM/capability-inserts.ts` stays as it is.
5. **Says:** the clock's fact already names the entry's own type (`0256`). An automation on the header does not hear a line's
   clock: the form says so.
6. **Can be asked:** the header's Time list and total include its lines, each row naming its line, only for a person who may
   read the lines' time. Without that right: "some time is not shown", never a smaller total. FACTS-1's "nobody is clocked
   in" on the header asks the lines too.
7. **Holds:** an open clock. Clocking out always works, also on an archived line (as today).
8. **Before the yes:** nothing new. In Customize the preview says whether hours of the lines count into the header.
9. **Undone:** take the block off; entries stay readable, as on a record.
10. **Order:** block on the header first or on the line first, both; before and after lines exist. Pay rates and the billing
    of clocked time on a line: refused in words in this slice, by those blocks, also when they were added first.
11. **Locks:** the line, then its header `FOR SHARE`. Two connections: one clocks in on a line while the other closes the record.
12. **Assistant:** the same draft functions; both already share the form's list.
13. **Matrix:** `line+time` becomes together with a limit; correct the evidence of `record+time`. On the three-in-one: with
    lines that take stock, with the job's own clock, and with counting lines (which refuse a clock today; keep that).
14. **Owner:** section 8, question 4. The block makes its own rights for the line, as on a record. Named roles do not get them by
    themselves; a role that holds ALL permissions does, as with every new block today.

**Red tests.** (a) hours on a line are missing from the header's total; (b) a person without the line's right is told a
smaller total; (c) "nobody is clocked in" passes while a line's clock runs; (d) the same entry counted twice when header and
line both have a clock. **Controls** for all four.
**First check, before anything else:** open a line's page by clicking from its record. I did not. If there is no way there, the way
in is the first part of the packet. **Stop** if the time list of the header cannot name lines without a new read right.

## 7. Brief 2: HOLDS-HOME-1

1. **What is it?** "Goods can be held for any record, whatever orders the company uses." No new block and no new choice: Stock by
   lines keeps every word it has.
2. **Works on:** what `hold` works on today. It asks for the holds themselves, not for a shipment. Keep both IDs
   (`northstar.app:entity.reservation`, `..._balance`): SQL finds them by that ending (`0242`).
3. **Started by:** the same actions and the same rights. The six reservation operations move with the types; no permission is added or renamed.
4. **Changes:** the module that declares the two types: from sales to stock. Capabilities that write them say the same as before.
5. **Says:** nothing new.
6. **Can be asked:** Stock by item and Buying show the same figures; what comes from built-in orders is a part that may be absent.
   Absent is left out, not shown as 0.
7. **Holds:** the same rows. "Free" is on hand less held. One stock and one count, for both kinds of order while both exist.
8. **Before the yes:** unchanged.
9. **Undone:** a re-baseline (ADR-0066). Rolling back to a release from before is not promised; say so.
10. **Order:** with both modules, with sales only, with neither.
11. **Locks:** stock identities first, then the record, as `PG/line-stock-hold.ts:1036` does. Do not change an order here.
12. **Assistant:** unchanged.
13. **Matrix:** no answer changes. Run hold, stock and counting on the three-in-one as they are.
14. **Owner:** nothing new. No account, tax or right moves.

**How.** One new binding for the hold that does not ask for a shipment. Move to it what only needs the hold: `PG/line-stock-hold.ts:115`,
`release-verification-service.ts:2429`, `stock-numbers-read.ts:331`, `inventory-reconciliation-service.ts:574`, and look at
`inventory-posting-service.ts:3927` and `fulfillment-projections.ts:268`, which need both halves. The write fence of
`reservation_balance` (`module-storage-materializer.ts:7234`) stays.
**Red tests.** (a) hold on a release without a shipment; (b) reconciliation silently skips the holds when there is no shipment,
because `fulfillmentBinding` is null: **the silent harm of this packet**; (c) free stock equal, row for row, before and after,
with both kinds of order; (d) the exit list of section 5. **Controls** for (b) and (c).
**Stop** if a figure on Stock by item changes for a company that uses the built-in orders.

## 8. Question 5: for the owner

1. **Customers, items, places and the company itself:** does "nothing is built in" mean these too? I have kept them as supplied lists that
   an owner may extend. Making them owner-built is a separate and larger piece of work.
2. **Credit limit:** the old one counts what a customer owes in ALL your companies, in one currency, and refuses when a figure is not
   known. Keep each of the three? May somebody with a named right let an order through anyway?
3. **Who may learn what a customer owes** from a refusal? "Over the limit by 200" tells it to whoever confirms.
4. **Clocking on a line:** should everybody who may clock on the job also be able to clock on its lines, or do you give that right
   separately? The second is safer: the block makes rights of its own for the lines.
5. **Costs on a line:** may the people who see a job's profit see it per line?
6. **An approved line:** should any change to the order's head end the approval, or only customer, currency and dates?
7. **Freight and fees on an order:** which account and which tax code, once they are ordinary lines? Nothing is chosen for you.
8. **Lines priced one by one:** one currency for the whole invoice, as now?
9. **When do the old order screens go:** as soon as the list is empty, or after you have run a purchase and a sale on the new ones?

## 9. Where I am not sure

- Nothing here was run on PostgreSQL or clicked. The four blocks on a line compile; that they WORK on a line is by reading the SQL.
- Whether a line's page can be reached by clicking, and whether the request page for approvals shows a line well.
- Whether the application without the two modules compiles, installs and verifies. I got a valid design, not a release. My cut
  was rough: K1 to K4 are certain, a fifth or sixth knot behind them is likely.
- Whether owner-built receipts need any of the five old families in the average cost (K2). This decides the size of B3.
- Whether the re-check of a received quantity, when an approved change is applied, holds the same lock on owner-built orders.
- The line counts of section 4 are whole files; what must be kept from them was not separated.
