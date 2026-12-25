# BUY-FROM-LIST-1 — From the list of what must be bought to one draft purchase order for each supplier

Status: BUILT, round 3 (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/BUY-FROM-LIST-1` from `origin/main` 28e63b0b0. Critical by content: money and orders. No migration, permission, grant, role, ledger role or account kind. Reader rung **220** here, **222 at the join**. No STOP.

## The review: what it found, and what changed
B1, B2, N1, N2, the company's day and the supplier with only zeros were seen red first. N3 was right already and got its tests; N5, N6 and N9 are wording.
- **B1, a cancelled draft that can be reopened covered the need.** A stage a cancelling move enters is no draft; reopened, it counts again. The stage new orders start in stays a draft whatever leads back to it. An order sent back from Open to Draft counts once.
- **B2 (round 3), what arrived of an order sent back counted twice.** It is taken off in every stage that counts: minimum 14, 4 of 10 arrived: 4 to order before and after "Send back"; the page says "6 of 10 EA". A press compares it under its key. Under it lay a second fault: arrivals read as 0 everywhere, for the shared sum has an alias `l` of its own.
- **N1, 1 BOX was read as 1 EA.** A draft or open line in another unit counts by the business's Unit conversion (the item's own before one for any item): 1 BOX of 12 = 12 EA. Without one, or where it is not exact, the item is under "Not proposed" with the line named, as is an item the worklist leaves out for this reason.
- **N2, the price of an order cancelled with the form's own Cancel was offered.** Price and supplier come only from an order that was on order and was not taken back.
- **N3:** a test and a control each for a price kept from a person, of a box, and of a draft or cancelled order.
- **N4 to N10, sentences and small rules:** others come up once these are on order; an item past the 200 rows is not called "not short"; "no price yet" only when it is so; the company's day beside the price; a supplier with only zeros does not stop the others; drafts of another kind of order are not seen, and the page says so; a negative line counts as 0.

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
- One kind of order at a time: the change refuses a second.
- **Speed:** the check of other items took 115 to 205 ms with 5,000 open lines and 5,000 arrival lines of one company, the whole page 680 to 780 ms, of which the list itself 470 to 520.

## Rights
Every order and line goes through its record type's own create, asked of the person's own rights. Who may not create sees the list without boxes; who may not read the orders and their lines sees no proposal. The price is read as that person's own read of the order line. Who may not read the Unit lists gets no conversion, so no proposal beside such a line. Closed in the real sign-in: the kind is on the list "after its own review"; in the local demo it is on the Customize page.

## Customer B (`company-rule-pins.json` moved; both texts printed and compared)
Customer B's release bytes, prompt and approver's text are the same. New, additions only: `targets` has `buyingOrdersOffers: []`; `schema` has `declareBuyingOrders`; `words` has its description and its name in the two lists of kinds. No line went or changed.

## Controls (`test/evidence/BUY-FROM-LIST-1.expected-red.json`, 21)
All 21 went red and were restored here. On the code of round 3: the seven whose code it touched (`bfl-arrived-counted-twice`, `bfl-other-company`, `bfl-second-press-not-told`, `bfl-sent-back-not-counted`, `bfl-box-as-one`, `bfl-box-price`, `bfl-kept-price-told`); the other 14 on the code of round 2.
- Round 1: `bfl-drafts-ordered-again`, `bfl-on-order-ordered-again`, `bfl-amount-cut-off`, `bfl-second-kind-of-order`, `bfl-second-press-not-told`, `bfl-no-key-taken`, `bfl-part-of-a-press`, `bfl-shown-without-right`, `bfl-other-currency`, `bfl-other-company`, `bfl-old-quantity-kept`.
- Round 2: `bfl-cancelled-covers`, `bfl-sent-back-not-counted`, `bfl-box-as-one`, `bfl-box-on-order-as-one`, `bfl-proposed-beside-unknown`, `bfl-cancelled-price`, `bfl-draft-price`, `bfl-box-price`, `bfl-kept-price-told`. Round 3: `bfl-arrived-counted-twice`.
- `bfl-kept-price-told`: no right hides an order line's price from a reader of the line today, so the test answers that one read as the gateway does for a withheld field.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- Typecheck, ESLint and Prettier on the touched files, boundaries, `regen-shared --check`, language-coverage preflight, expected-red validate (6,831 entries), production build, `check:app-release` (the shipped release did not move): green.
- PostgreSQL on the final code: `buying-orders` 7/0, `buying-orders-safety` 10/0, `buying-orders-counting` 12/0 (new), `buying-orders-clicks` 1/0 (Chromium). Neighbours, on the code of round 2: `item-flow` 7/0, `replenishment` 1/0.
- Unit, architecture, compiler, agent and `apps/web/test` files, all of them on the final code: 6 tests fail, and the same 6 fail on an untouched `origin/main` here, for lack of Docker or because this machine runs as root (`dependency-boundaries` 3, `test-lock-observability` 2, `repository-hygiene` 1). Run again by themselves: `language-conformance-ledger` 24/0 (killed once for lack of memory), the compile budget 12/0 on an idle machine.

## Not verified
Hosted CI; the real sign-in (the kind is closed there); a real model call (case BL01 is scored by a scripted model); a phone; `check:reachability` (needs a full run); a list of hundreds of items (the page looks at 200 rows of each list and says so, and a press takes 50).

## Decisions, one line each
- **Owner-built orders only,** not the built-in purchase order: built-in orders are being rebuilt from blocks, and a blank company has its own.
- **"Agreed price":** no place holds one for a supplier. The last price of that supplier is offered; a first purchase asks for it. In another currency it is shown and not taken over.
- The place and the currency come from the last order of that supplier; otherwise the person chooses. They are never guessed.
- Expected = today plus the longest lead time, only when it is known of every line. An item with neither a minimum nor a level is ordered up to zero: what open orders lack, no stock beside it.

## Limits
- An order typed on its own form at the same second does not take the item's key. A press sees it once it is saved.
- **Follow-up BUY-LIST-UNITS-1:** the Buying worklist's own "On order" still reads 1 BOX as 1, a sum in the general list engine; this page corrects it and says so. **"Promised" reads 1 BOX on a job as 1 EA too, and that is not corrected here:** 12 promised, 1 counted, 11 too few.
- A Cancel an owner made with another name counts as cancelling only when marked so ("Cancels").
- Drafts of any other kind of order, the built-in purchase order or an owner's second one, are not seen; the page says so.
- Were the view "to buy" taken off the worklist, the page would say that nothing has to be ordered (N11); no change removes it today. Who may not read the Unit lists is told that nobody said how many a box is; it fails safe.
- Suppliers are offered from the first page of names; another one is set as the item's preferred supplier.

## For the join
`pack-postgres-shards` made shards 355, 356 and 357 (`ci.yml`, `run-matrix.sh`, `package.json` are generated). **Reader 222** (220 and 221 are taken): `BUYING_ORDER_SURFACE_READER` in `buying-orders.ts`, `line-host.test.ts` and this record. `staff-review-kinds.ts` and `staff-kind-fields.json` have one line each. `part-pairs.json` and `scripts/new-change-kind.mjs` move with any other new kind: generate and re-anchor after the merge.

## Test it yourself
1. Local demo, Customize: "New record with lines" for orders: Supplier (Party), Unit, Unit rate, Amount, Item, "Plan incoming stock". Then "Orders from the buying list": supplier, price, amount. Approve.
2. Give an item minimum 10 with 3 on hand, and open an order for 4 of it. Buying worklist, **Order from this list**: it proposes 3.
3. Tick it in two browser tabs up to "Read the orders". Confirm both: the second makes nothing and says why.
4. Put 1 BOX of an item on a draft: it stands under "Not proposed" until Unit conversion says a box is 12; then it counts as 12.
5. Or: `node --import tsx --test test/postgres/buying-orders-counting.test.ts` (about two minutes, PostgreSQL as in the lane brief).
