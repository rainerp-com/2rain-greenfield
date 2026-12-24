# BUY-FROM-LIST-1 — From the list of what must be bought to one draft purchase order for each supplier

Status: BUILT (gates below green in the lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BUY-FROM-LIST-1` from `origin/main` 28e63b0b0. Critical by content: money and orders. No migration, permission, grant, role, ledger role or account kind. Reader rung **220** (provisional). No STOP.

## Start (exists / missing / slice)
- **Exists:** the Buying worklist (reorder point, level, projected), "Lines count as on order" for a record type built in Customize, the item's preferred supplier and lead time, one transaction for several gateway writes (GREEN-TAG-1).
- **Missing:** nothing led from that list to an order; no branch had it.
- **Slice:** one change, "Orders from the buying list" (`declareBuyingOrders`), writes one key on that List, `ordersInto`; three plain pages read by it. Without the key no byte of a release moves and there is no such page.

## What a person sees
1. Buying worklist, **Order from this list**: every item at or below its minimum, and every item short for open orders whatever its minimum. Each row says how "will be there" is made up (usable, on order, promised), what stands on drafts already (a link), and how much to order. A tick and a supplier: the preferred one, else the last one.
2. **Read the orders:** one draft for each supplier: name, currency, place, expected day, quantity, price of one, where the price comes from ("Last CAD 2.50 on 2026-12-24, Order 2"), amount, total. Everything but the item can be changed; 0 leaves a line out.
3. **Confirm: make the drafts.** All of them or none, in one transaction. Nothing is sent, received or posted. The result links each draft.

## The figures (own arithmetic, in the tests)
| Minimum 10 | On hand | On order | On drafts | To order |
|---|---|---|---|---|
| without the open order | 3 | 0 | 0 | 7 |
| with it | 3 | 4 | 0 | 3 |
| after the press | 3 | 4 | 3 | 0 |
| the draft opened | 3 | 7 | 0 | 0 |
- To order = level (or minimum without one, or 0) − (usable + on order − promised) − on drafts. No minimum and 5 promised: 5. Level 20 and a person who orders 12: 8 are left.
- Amount = quantity × price, once to cents, half to even: 5 × 0.335 = 1.68.

## What holds "never twice"
- A press takes one key for each item, in one order, then reads that item's open order lines again. Are they not the ones the person read, nothing is made and the page names the item, the new figure and the draft. Two people at one moment: the second waits, then is told.
- After "something changed" the boxes hold what is still missing (0 when nothing is), so a second Confirm does not order the old need.
- The same form sent twice makes nothing new and says which drafts it made.
- One kind of order at a time: two kinds would not see each other's drafts. The change refuses a second.

## Rights
Every order and line goes through its record type's own create, asked of the person's own rights. Who may not create sees the list without boxes. Who may not read the orders and their lines sees no proposal. The price is read as that person's own read of the order line, so one kept from them stays kept.

## Closed in the real sign-in
The kind is on the list "after its own review", like `declareItemFlow`; nothing opens it. In the local demo it is on the Customize page.

## Customer B (`company-rule-pins.json` moved; both texts printed and compared)
Customer B's release bytes, prompt and approver's text are the same. New, additions only: `targets` has `buyingOrdersOffers: []`; `schema` has `declareBuyingOrders`; `words` has its description and its name in the two lists of kinds. No line went or changed.

## Controls (`test/evidence/BUY-FROM-LIST-1.expected-red.json`, 11)
All 11 run red and restored here, on the final product code: `bfl-drafts-ordered-again`, `bfl-on-order-ordered-again`, `bfl-amount-cut-off`, `bfl-second-kind-of-order`, `bfl-second-press-not-told`, `bfl-no-key-taken`, `bfl-part-of-a-press`, `bfl-shown-without-right`, `bfl-other-currency`, `bfl-other-company`, `bfl-old-quantity-kept`. `bfl-shown-without-right` first survived, for the list itself refuses such a person; it now has a case of its own.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Typecheck, production build, ESLint, Prettier, boundaries, `regen-shared --check`, language-coverage preflight, expected-red validate (6,821 entries): green. `check:app-release`: the shipped release did not move.
- PostgreSQL on the final product code: `buying-orders` 7/0, `buying-orders-safety` 9/0, `buying-orders-clicks` 1/0 (Chromium, from the list to the draft). Neighbours, before the last rename: `item-flow` 7/0, `replenishment` 1/0.
- Unit, architecture, compiler and agent files, all 510: 6,508 passed, 16 failed. Ten were mine or the busy machine's and are green now: markup outside the runtime file (2), a first-party name, a word used with two shapes by the assistant (`order`, now `ordering`), four closed lists that now name this packet with its reason (readers of change documents, buttons, the scaffold's anchors, the pair table), the compile budget (2, 7/0 on an idle machine). **Six fail the same on an untouched `origin/main`,** for lack of Docker or because this machine runs as root: `dependency-boundaries` 17 to 19, `test-lock-observability` 8 and 20, `repository-hygiene` 9.
- `surface-runtime-contract` 92/0, `surface-data-binding` 172/0. The pair table (`part-pairs.json`): the new part goes with every other in both orders, no refusal; `part-pairs` 105/0, `part-pairs-1..6` 726/0.

## Not verified
Hosted CI; the real sign-in (the kind is closed there); a real model call (case BL01 is scored by a scripted model); a phone; `check:reachability` (needs a full run); a list of hundreds of items (the page looks at 200 rows of each list and says so, and a press takes 50).

## Decisions, one line each
- **Owner-built orders only,** not the built-in purchase order: built-in orders are being rebuilt from blocks, and a blank company has its own.
- **"Agreed price":** no place holds one for a supplier. The last price of that supplier is offered; a first purchase asks for it. In another currency it is shown and not taken over.
- The place and the currency come from the last order of that supplier; otherwise the person chooses. They are never guessed.
- Expected = today plus the longest lead time, only when it is known of every line.
- An item with neither a minimum nor a level is ordered up to zero: what open orders lack, no stock beside it.

## Limits
- An order typed on its own form at the same second does not take the item's key. A press sees it once it is saved.
- "Last price" can come from an order cancelled later, unless its cancelling move is marked as one ("Cancels").
- Drafts of the built-in purchase order are not counted; released ones are.
- Suppliers are offered from the first page of names; another one is set as the item's preferred supplier.

## For the join
`pack-postgres-shards` made shards 355 and 356 (`ci.yml`, `run-matrix.sh`, `package.json` are generated). Rung 220 stands in `line-host.test.ts`. `staff-review-kinds.ts` and `staff-kind-fields.json` have one line each. `part-pairs.json` and `scripts/new-change-kind.mjs` move with any other new kind: generate and re-anchor after the merge.

## Test it yourself
1. Local demo, Customize: "New record with lines" for orders: Supplier (Party), Unit, Unit rate, Amount, Item, "Plan incoming stock". Then "Orders from the buying list": supplier, price, amount. Approve.
2. Give an item minimum 10 with 3 on hand, and open an order for 4 of it. Buying worklist, **Order from this list**: it proposes 3.
3. Tick it in two browser tabs up to "Read the orders". Confirm both: the second makes nothing and says why.
4. Or: `node --import tsx --test test/postgres/buying-orders.test.ts` (about two minutes, PostgreSQL as in the lane brief).
