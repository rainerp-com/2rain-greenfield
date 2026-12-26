# COST-HOME-1 — What goods cost comes from the movement that brought them in, whoever's record it is

Status: CODE FINAL (slices 1 to 3; the price difference is BILL-PRICE-1's)
CI tier: pending full
Branch `packet/COST-HOME-1` from `packet/BATCH-274` 610cd3762. Critical: stock figures and who sees a cost. One migration, **0327 provisional**. No new right, role, account, change kind or AI exception; nothing new opens in the real sign-in.

## For the owner
- **Q1, settled by the orchestrator's third note (7565bee51):** the difference of a bill at another price follows the goods (still here: stock value; gone: cost of sales or the job). It is built by BILL-PRICE-1 on top of this branch. Here such a bill is refused as today.
- **What will change when the built-in orders go:** seeing a cost then asks for the right to read the company's own arrivals instead of its built-in bills and orders. A clerk who receives and may read no bill will then see average costs, freight and finish costs.
- A new shop sees no cost, not even an item's standard cost, until it has its first record that brings goods in at one.

## What existed, what was missing, what is built
- **Exists:** each movement of an owner's arrival, take and return stores its own cost; the average is replayed from those. **Missing:** a fixed list of seven built-in types was demanded of every costed action, so nothing at cost compiled without them.
- **1. The cut** (`ownCostSources`): with any of the six built-in types in the release all are asked for, as ever. With none, every costed action and the released item cost query ask for ALL the owner's types that bring goods in at a cost, header and lines. The page, standard costs, freight, finish cost, plan, counts, opening stock and reports all follow that one query.
- With no such type a take at cost is refused in words ("First add a record that brings goods in at a cost ..."), and nobody is told a cost.
- A type taken out by a rollback: its cost still counts, a take is booked to the cent, and nobody is told a cost of this company until it is back.
- A new type at cost: the approver reads which roles can then no longer press or see costs, and until when.
- **2. Sales pages without purchasing:** a shipment, its order and its invoice read the stored costs; what is withheld shows no cost and no margin.
- **3. Freight:** no code needed, proven without both modules.
- **0327:** restates `stock_read_held` (0311), `stock_cost_right` (0261), `stock_difference_costs_read` (0299); wraps `inventory_valued_route`; one partial index. The mark `costSource` stands in the plan, so no read unpacks the design.
- The exit list lost its 20 steps and three pages; all steps also work with purchasing alone taken out.

## Proof (PostgreSQL)
- `cost-home-rights` 13: 10 at 8.00 and 10 at 12.00 = 200.00; without the read of either type or its lines no page, no standard cost, no press; with the tick -50.00 to the cent and no amount shown; one back; one type rolled back (7 of 14 = 71.00, not shown) and published again.
- `cost-home-first-arrival` 4: a shop with no arrival type, its first one, and that one taken out.
- `cost-home-shipment` 3: 5 of 20 cost 50.00, margin 75.00; hidden from who may not read the arrivals.
- `cost-home-freight` 5: 150.00 after 5 out; a bill at 13.00 refused; 20.00 of freight = 165.00 on 15 and 5.00 to cost of sales; one of the 12.00 back = 153.00 on 14; stock and books agree.
- **Unchanged where the built-in types are there:** the compiled shipped app, three-in-one company and job designs have the same SHA-256 as on the base.

## Design read (`claude/review-COST-HOME-1`, REVISE, seven points)
1, 2, 5 and 6 are in slice 1, 3 in slice 2, 4 in 0327, 7 above. Point 5: the review would refuse the press; the orchestrator's note hides the cost, which is what is built.

## Controls (`test/evidence/COST-HOME-1.expected-red.json`, 9)
`cost-home-` press-without-arrivals, value-page-open, opening-cost-open, gone-type-told, gone-type-freight, half-read-as-none, take-before-arrival, lost-role-unsaid, margin-of-withheld-cost. All nine red and restored on PostgreSQL or in unit tests.
Three older ones follow their text to 0327: `late-cost-one-rule-of-costs`, `role-choices-take-needs-its-tick`, `role-choices-take-own-company`; red and restored too.

## Gates
Sandbox: Node 22.24.0 (not the pinned 22.22.2), PostgreSQL 16.
- Typecheck, ESLint and Prettier on touched files, `regen-shared --check`, app release, boundaries, expected-red manifests (7,764 entries), `migrations` 10 of 10 on the new snapshot: clean.
- **PostgreSQL, 28 files, all green:** the four new ones; `role-choices-stock`, `document-stock-` valued, issue; `document-send-back`, `item-cost-hidden`, `-clicks`, `holds-` without-shipment, ordered-for-removed; `inventory-valuation`, `stock-cost-back`, `opening-stock`, `stock-finish`, `-people`, `count-books-costs`, `cost-plan`, `staff-fresh-inflow`, `supplier-return`, `supplier-credit`, `stock-accounting-rails`, `merge-stock`, `migrations`, `three-in-one-` distribution, together; `owner-clicks-role-technician`, `returned-unit-repair`, `composed-application-verification`.
- **Integration** 480 pass, none failed. **Compiler** 243 of 247: one wants Node 22.22.2, two timings want an idle machine.
- **Architecture** 447 of 456: two were this packet's (a language coverage decision, a unit test that pulled in the database) and are repaired. **Seven the orchestrator must run** (Docker, or a user who is not root): `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `... does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`; and @@SEVENTH@@
- **Unit** @@UNIT@@

## For the integrator
- **0327 must come after BATCH-275's 0331** (`renumber-migrations`; the stream must be contiguous, so 0332 cannot be used on this base). 0331 restates `inventory_valued_route`; the wrapper here renames that body to `inventory_valued_route_reads`. In the other order 0331 would drop the wrapper; `cost-home-rights` then fails.

## Filed
- With the built-in types there, who reads them all but not an owner's arrival still learns its cost at a take (as today).
- Freight on goods in a company without stock in its books: only the built-in estimate has it.
- The value page asks the item right in every company, not in one (as today).
- A test that an owner's arrival cannot have its unit cost hidden from a role (the rule exists in `role-reads.ts`).
- The remark "name the missing list" for half a set of built-in records.

## Test it yourself
1. Nothing looks different today: the built-in orders are there. Costs, takes and Inventory value are as before.
2. `node --import tsx --test test/architecture/built-in-orders-exit.test.ts` shows what still leans on them: the customer's credit page, six parts of the holds and the price finder.
