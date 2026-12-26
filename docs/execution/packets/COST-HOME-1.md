# COST-HOME-1 — What goods cost comes from the movement that brought them in, whoever's record it is

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/COST-HOME-1` from `packet/BATCH-274` 610cd3762. Critical: stock figures and who sees a cost. One migration, **0342** (0327 in the lane). No new right, role, account, change kind or AI exception; nothing new opens in the real sign-in.

## For the owner
- **Q1, settled by the orchestrator's third note (7565bee51):** the difference of a bill at another price follows the goods (still here: stock value; gone: cost of sales or the job). It is built by BILL-PRICE-1 on top of this branch. Here such a bill is refused as today.
- **What will change when the built-in orders go:** seeing a cost then asks for the right to read the company's own arrivals instead of its built-in bills and orders. A clerk who receives and may read no bill will then see average costs, freight and finish costs.
- A new shop sees no cost, not even an item's standard cost, until it has its first record that brings goods in at one.

## What existed, what was missing, what is built
- **Exists:** each movement of an owner's arrival, take and return stores its own cost; the average is replayed from those. **Missing:** a fixed list of seven built-in types was demanded of every costed action, so nothing at cost compiled without them.
- **1. The cut** (`ownCostSources`): with any of the six built-in types in the release all are asked for, as ever. With none, every costed action and the released item cost query ask for ALL the owner's types that bring goods in at a cost, header and lines. The page, standard costs, freight, finish cost, plan, counts, opening stock and reports all follow that one query.
- With no such type a take at cost is refused in words ("First add a record that brings goods in at a cost ..."), and nobody is told a cost.
- A type taken out by a rollback: its cost still counts, a take is booked to the cent, and nobody is told a cost of this company until it is back.
- Before a rollback that takes such a type out, Customize says that average costs and stock values will be shown to nobody.
- A new type at cost: the approver reads which roles can then no longer press or see costs, and until when.
- **2. Sales pages without purchasing:** a shipment, its order and its invoice read the stored costs; what is withheld shows no cost and no margin.
- **3. Freight:** no code needed, proven without both modules.
- **0342:** restates `stock_read_held` (0311), `stock_cost_right` (0261), `stock_difference_costs_read` (0299); `stock_book_document_v8` (0250); wraps `inventory_valued_route`; one partial index. The mark `costSource` stands in the plan, so no read unpacks the design.
- The exit list lost its 20 steps and three pages; all steps also work with purchasing alone taken out.

## Proof (PostgreSQL)
- `cost-home-rights` 13: 10 at 8.00 and 10 at 12.00 = 200.00; without the read of either type or its lines no page, no standard cost, no press; with the tick -50.00 to the cent and no amount shown; one back; one type rolled back (7 of 14 = 71.00, not shown) and published again.
- `cost-home-first-arrival` 4: a shop with no arrival type, its first one, and that one taken out.
- `cost-home-shipment` 3: 5 of 20 cost 50.00, margin 75.00; hidden from who may not read the arrivals.
- `cost-home-freight` 5: 150.00 after 5 out; a bill at 13.00 refused; 20.00 of freight = 165.00 on 15 and 5.00 to cost of sales; one of the 12.00 back = 153.00 on 14; stock and books agree.
- `cost-home-books-rollback` 5: stock in the books, 200.00, the 12.00 type rolled back; one of the 8.00 goes back = 192.00; a billed one goes back = 184.00 and comes in again = 192.00, all unseen; told again once the type is back.
- **Unchanged where the built-in types are there:** the compiled shipped app, three-in-one company and job designs have the same SHA-256 as on the base.

## Design read (`claude/review-COST-HOME-1`, REVISE, seven points)
1, 2, 5 and 6 are in slice 1, 3 in slice 2, 4 in 0342, 7 above. Point 5: the review would refuse the press; the orchestrator's note hides the cost, which is what is built.

## Code review (`claude/review-COST-HOME-1-code` at a17fc4750, REVISE: B1; the rest found right or filed)
B1, red first: after that rollback a company with stock in its books could not confirm goods sent back or taken in again, since the booking asked who may SEE the cost. It asks who may press now, as a take does. No cost is shown; the take-stock tick opens neither. Side effect: who sees items by the "Sees items" tick can now send back with books, as the role page promises.

## Controls (`test/evidence/COST-HOME-1.expected-red.json`, 10)
`cost-home-` press-without-arrivals, value-page-open, opening-cost-open, gone-type-told, gone-type-freight, half-read-as-none, take-before-arrival, lost-role-unsaid, margin-of-withheld-cost, send-back-after-rollback. All ten red and restored on PostgreSQL or in unit tests.
Three older ones follow their text to 0342: `late-cost-one-rule-of-costs`, `role-choices-take-needs-its-tick`, `role-choices-take-own-company`; red and restored too.

## Gates
Sandbox: Node 22.24.0 (not the pinned 22.22.2), PostgreSQL 16.
- Typecheck, ESLint and Prettier on touched files, `regen-shared --check`, app release, boundaries, expected-red manifests (7,765 entries), `migrations` 10 of 10 on the new snapshot: clean.
- **PostgreSQL, 28 files, all green:** four of the new ones; `role-choices-stock`, `document-stock-` valued, issue; `document-send-back`, `item-cost-hidden`, `-clicks`, `holds-` without-shipment, ordered-for-removed; `inventory-valuation`, `stock-cost-back`, `opening-stock`, `stock-finish`, `-people`, `count-books-costs`, `cost-plan`, `staff-fresh-inflow`, `supplier-return`, `supplier-credit`, `stock-accounting-rails`, `merge-stock`, `migrations`, `three-in-one-` distribution, together; `owner-clicks-role-technician`, `returned-unit-repair`, `composed-application-verification`.
- **After the code review's fix, on fbd2397f3:** 13 PostgreSQL files green (the five `cost-home-` files; `migrations`, `document-send-back`, `supplier-credit`, `stock-finish-rollback`, `part-for-record-sent-back`, `role-choices-stock`, `put-back-rollback-used`, `staff-supplier-settlement`); the 82 unit, integration and compiler files that name a changed file, 1,335 of 1,335; architecture again, only the six below red. What follows ran before that fix.
- **Integration** 480 pass, none failed. **Compiler** 243 of 247, three red: one wants Node 22.22.2, two timings want an idle machine.
- **Architecture** 447 of 456: three were this packet's (a language coverage decision; a unit test that pulled in the database) and pass now. **Six the orchestrator must run** (Docker, or a user who is not root): `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `... does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- **Unit** 7,104 of 7,109. Two passed when run again alone (out of memory; a tree not committed). Three in `zone-data-entries` want Node 22.22.2 and are red on the base here too.
- **Not verified:** hosted CI; a browser on a design without the built-in orders; the new sentences seen on a page.

## At the join (batch 276)
- **It comes after BATCH-275's 0331**, as 0342 (`renumber-migrations`; the stream must be contiguous, so 0332 cannot be used on this base). 0331 restates `inventory_valued_route`; the wrapper here renames that body to `inventory_valued_route_reads`. In the other order 0331 would drop the wrapper; `cost-home-rights` then fails.

## Second read: ACCEPT at `05d2c1759`
Nothing blocking; no code after it. This record's end was written by the integrator, for the lane had ended. The price difference is BILL-PRICE-1's.

## Filed
- From the second read: a test for a role that sees items but not costs; Customize reads two whole designs at each opening where the built-in types are gone.
- **BUILT-IN-OUT-1** must settle the built-in receipts still in the books when purchasing is taken out: `stock_cost_source_gone` looks at owner-built arrivals only, so freight and counts would not notice them, and the value, order, shipment and invoice pages would fail ("Posted receipt valuation source is missing").
- After a rollback finishing goods, merging items and "returned, credit expected" are refused or empty; their words should name the missing type. A shop without arrivals should read on those pages why standard and opening costs are hidden. Order pages say "unvalued" where only an opening stock's cost is withheld.
- Speed without built-in types: order, shipment and invoice pages read the whole cost book; measure on STOCK-SPEED-1's company.
- With the built-in types there, who reads them all but not an owner's arrival still learns its cost at a take (as today).
- Freight on goods in a company without stock in its books: only the built-in estimate has it.
- The value page asks the item right in every company, not in one (as today).
- A test that an owner's arrival cannot have its unit cost hidden from a role (the rule exists in `role-reads.ts`).
- The remark "name the missing list" for half a set of built-in records.

## Test it yourself
1. Nothing looks different today: the built-in orders are there. Costs, takes and Inventory value are as before.
2. `node --import tsx --test test/architecture/built-in-orders-exit.test.ts` shows what still leans on them: the customer's credit page, six parts of the holds and the price finder.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "COST-HOME-1", "base": "610cd3762a7c8c3c02a6820f54b25b3632347264", "head": "fbd2397f302e3bbe193804d00886f71928fdf87f", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0342_cost_home.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/COST-HOME-1.md", "package.json", "packages/canonical-model/src/item-costs.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/document-posting-admission.ts", "packages/compiler/src/document-stock-dependencies.ts", "packages/customization/src/apply/line-stock.ts", "packages/customization/src/cost-source-words.ts", "packages/customization/src/line-stock-draft.ts", "packages/customization/src/line-stock.ts", "packages/customization/src/render.ts", "packages/domain/src/inventory/valuation.ts", "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/document-stock-cost-inputs.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-valuation-read-model.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/staff-field-preview.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/built-in-orders-exit.test.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/COST-HOME-1.expected-red.json", "test/evidence/FREIGHT-COST-1.expected-red.json", "test/evidence/ROLE-CHOICES-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/COST-HOME-1.json", "test/helpers/cost-home-designs.ts", "test/helpers/cost-home-world.ts", "test/helpers/inventory-valuation-fixture.ts", "test/helpers/part-for-record-designs.ts", "test/helpers/reachability-producers.ts", "test/helpers/supplier-credit-design.ts", "test/helpers/supplier-credit-world.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/without-built-in-orders.ts", "test/postgres/cost-home-books-rollback.test.ts", "test/postgres/cost-home-first-arrival.test.ts", "test/postgres/cost-home-freight.test.ts", "test/postgres/cost-home-rights.test.ts", "test/postgres/cost-home-shipment.test.ts", "test/unit/cost-home-sources.test.ts"], "symbols": [{"path": "packages/compiler/src/document-stock-dependencies.ts", "name": "ownCostSources"}, {"path": "packages/compiler/src/document-stock-dependencies.ts", "name": "costQueryReads"}, {"path": "packages/customization/src/line-stock.ts", "name": "takesAtCost"}, {"path": "packages/customization/src/cost-source-words.ts", "name": "costSourceSentences"}]}
```
