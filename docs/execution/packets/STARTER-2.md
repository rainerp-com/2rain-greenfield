# STARTER-2: the ready-made company does what the built-in orders do

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/STARTER-2` from `packet/BATCH-276` `cbb12a54e`. Data and one generic reader of it; no migration, permission, role, account, tax rule, change kind or AI exception. Nothing built in is taken out.

**Missing blocks, named and not built around** (M1, M2, M4: PRICE-LIST-ANY-1; M3: PAPER-NAMES-1)
- **M1.** Price lists (customers of a list, dates, quantity breaks) price only a record type made new for them. The step takes the item's own list price.
- **M2.** Nothing holds a price for one item and one supplier. The buying list gives the preferred supplier and the last price paid; a purchase line typed by hand gets none.
- **M3.** A paper prints no name of a linked record and a slip's lines hold no words: the packing slip prints the order's lines as typed, not what one slip took.
- **M4.** A line's Amount that must be typed cannot become quantity × price. A person types 60.00.

| On the built-in orders and the customer's page | The block for own types on this base | Starter |
|---|---|---|
| Order, receive, bill, pay; sell, ship, invoice, collect; average cost | linked documents, settlements, takes at cost (COST-HOME-1) | was there |
| Goods held at Confirm, oldest first, let go | "What its lines are short of" with "How ... holds stock" | `hold-stock` |
| Price on a sales line | "What a field starts as" (M1) | `list-price` |
| Order from the Buying worklist, supplier and price | "Makes orders from the buying list" (M2) | `buying-list` |
| Amend an agreed sales order with an approval | an action back to the draft, with an approval; purchase orders have none | `approve-changes` |
| Credit limit that stops, or lets through | "Rule on an action"; a second action with a reason | `over-limit`, `credit-limit` |
| Invoiced and open per order | "Total of its lines", "Total of what its button made" | `billed-and-open` |
| Return and credit of a customer | part returns, credit note by line, "Draft a credit", refund | `customer-returns`, `credit-notes`, `return-credit`, `customer-refunds` |
| Return and credit of a supplier | "Goods can go back", supplier credit | `goods-back`, `supplier-credits` |
| Print an order, a slip, an invoice, a purchase order | document templates (M3) | `papers` |
| Today | saved view with a card on Today; "To reorder" counts own orders already | `today` |

## How
- **Steps as data** (`domain/src/starters/trade-steps.ts`), written once for the names a starter gives its records. `customization/src/starter-parts.ts` looks the names up, leaves out what the design has, and hands each part to the function behind its form.
- **The panel** stands on the ordinary Customize page, one for each starter of the file: what is ticked is one change, each step in words above one approval. The credit limit is reviewed by itself, as every rule on an action is.
- **Progress** is read from the live design and the recorded changes. The six older steps are recognised as before.
- **Real sign-in: closed.** The Builder names the fifteen steps as not open and refuses a post; the full page there has no panel. Worker and database are untouched.
- **A change after opening is an action.** An approval of edits does not go with held stock (Filed 1). "Change" takes the order back to a draft with an approval and lets the stock go; opened again it holds and asks for the limit as a new one. An order whose invoice is issued stays; the platform refuses it.
- `blank`, a third seed of the local server: a company nothing is entered in. `starters`, an option of the local server, lets a test stand a second starter beside the first.

## Review, round 1 (`a7fc7b6fd`: REVISE, one blocking point), all built in
- **B1.** Where the recorded changes cannot be read, the panel says so and the page opens with the refusal and Roll back; a step posted then is refused in words. Tested in both states the review names; without the guard the page answers 409 again.
- **1.** A step is known by what its change says of its own record types; eight mixtures of steps in one change prove it.
- **2.** Stages chosen for taking goods stay exactly as chosen, and so does the stage lines wait from. Where none was chosen it is every stage but Draft, Closed and Cancelled, and the step says so. A company's own action that ends the record lets the stock go, as the platform asks.
- **3.** An approval on Open stays; nothing is held or taken before it. "Open over the limit" would go round it, so that step says in words what to add yourself.
- **4.** Every starter has its panel. The packing slip and the records of goods sent back have names of the starter's own. Two documents with one number prefix are refused in words. Proof: a second small starter, a repair counter, only in `test/helpers/starter-counter.ts`. The signed-in Builder still shows the first alone.
- **5.** What a step would add is worked out once per page, also where it cannot be drafted: 2.4 s with 1 waiting draft, 2.5 s with 20; a test counts the reads.
- **6.** A refund of 10.00 (0.00 left, a second one refused, cash 60.00, 110.00 on both sides); "Open over the limit" refused to who lost the right; one step rolled back, the others live. An undone step reads "Not live: its change stands under Changes", not "Ready": it is approved already and is switched on there.
- **7.** `starter2-change-asks` now fails on the missing approval itself; `starter2-second-way-holds` declares the platform's own refusal ("with nothing held").

## Review, round 2: ACCEPT at `c3370c9b9` (`claude/review-STARTER-2`), three small build-ins
1. A live workflow whose stored body is damaged or no longer parses keeps the page open too: same panel, same refusal, Roll back there, and the workflow stays listed with the words that its code cannot be read (`own-numbering-automation`).
2. The test of point 5 counts reads, not seconds; it goes red when a step that cannot be drafted is worked out again for each draft.
3. A company that never chose where goods are taken and has a stage before Open is told in one sentence what to choose and under which form; chosen there, the step goes.

## Proof, all figures by hand
- **`starter-complete`, clicked from a blank company:** 21 steps in five approvals; 20 at 2.50 in 12 and 8, billed 50.00 and paid; 6 at 10.00 hold 6, 16 hold 14 and 2 are still to order; 60.00 invoiced and collected; one back, credit 10.00; stock 15 at 37.50; 100.00 limit and 160.00 on order: stopped, 60.00 over; trial balance 110.00 and 110.00.
- **`starter-complete-trades`:** a repair shop with a counter, own names, the same figures; also a change with another person's yes, one let through with a reason, two back to the supplier with a credit of 5.00 (13 on hand, 32.50), the refund, an order from the buying list, two papers.
- **`starter-complete-rights`:** a step sent twice is one change; without the right to customize no panel, and a post is refused; two starters and the undone step.
- The one step not clicked: the accounts stock posts to. The local server has no owner seat, so a test fixture sets them.
- **SPEED: 609 s from opening the starter to the last step live** with nothing beside it (five approvals of 48 to 126 s; the six older steps alone took 569 s), 920 s with three other suites beside it. **Size** after all 21 steps: 3,030,037 of 7,667,712 bytes.

## Controls (`test/evidence/STARTER-2.expected-red.json`), all five red and restored
`starter2-builder-closed`, `starter2-author-only` (permissions), `starter2-change-asks` (signing), `starter2-second-way-holds` (stock), `starter2-credit-not-payment` (money). No older control lost its text (7,900 entries in 642 files).

## Gates in the lane
On the last tree: types, ESLint, Prettier, `check:boundaries`, `check:app-release`, `regen-shared --check` clean; starter and workflow unit and integration files 113/113; five controls red and restored; PostgreSQL files all green: `starter-complete` (1 test), `starter-complete-trades` (1, nine parts), `starter-complete-rights` (2), `starter-install-guard`, `customization-boot-and-record-upgrade`, `own-numbering-automation`, `workflow-consumer`. After round 1, before the three small points: `starter-install`, `customization-label-upgrade`, `staff-customize-page`, `owner-clicks-return-credit`, `supplier-credit-design-clicks`; the starter and Customize unit files 98/98. Before round 1: every unit, compiler and agent file, in parts (two files killed for lack of memory and two compile budgets missed under load, all green alone); integration 480/480; `staff-field-preview`, `move-in-clicks`, `owner-clicks-customize`, `three-in-one-distribution`. Architecture 449 pass, 8 fail: six need a real Docker or a user who is not root; the other two are **red on the base too**: `each derived container-bearing entry point takes the exclusive lease` and `the matrix downgrades only after its last container-bearing suite` (`test/unit/billing-rhythm-forms.test.ts` reaches PostgreSQL). Not run: `check:language-coverage` (needs a full run).
**At the join (277):** on GitHub the one journey passed its time: "Approve" of round four took more than 240 s. It is four files now with every check kept: `starter-complete` clicks rounds one to three from a blank company, `starter-complete-fourth` and `starter-complete-last` click the next round where the earlier ones are live as published changes, `starter-complete-trading` trades with all 21 steps installed. No single test clicks all five rounds in one go any more.

## Filed
1. An edit refused with `LINE_STOCK_HOLD_REFUSED` has no plain sentence (older).
2. A spent credit is still listed when a refund is issued; choosing it is refused (older).
3. The steps and papers speak of the starter's names also after a type was renamed; a renamed paper is offered again; "Change" and "Open over the limit" count as there by their label.
4. A refusal thrown by a schema inside a part reaches the person as raw text.

## Test it yourself
Start `corepack pnpm dev` (its company has example records; the empty one, seed `blank`, is what the tests use), open Customize, and take what is ticked under "Starter app": read, Approve, Activate now, five times. Then buy, receive, sell and take back as above; Today counts your own orders.
