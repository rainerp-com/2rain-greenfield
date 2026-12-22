Verdict: REVISE
6eb7d05921508590dcf3d8bba68315934e93eb82

Read: 817c849c7..6eb7d0592, by reading only; nothing was run. Posting is unchanged. Both blocking
defects are in what the Inventory value page shows, and to whom.

## Blocking defects

### 1. A person sees the cost of a receipt they may not read (medium)

Where: `packages/postgres-provider/src/frozen-cost-book.ts:50-60`. Claim 3 of the record and the comment
at lines 15-22 of that file say otherwise.

The page tries every valued stock action of the release and takes the first book the database gives.
`inventory_book_history` (last defined in 0166:182) checks the reads of that ONE action
(`inventory_valued_route`), then returns the frozen costs of EVERY movement of the company. The reads of
an action are its own record type, the issue it returns, its lines, item, location, cost object and the
seven built-in cost inputs (`packages/compiler/src/document-stock-dependencies.ts:171-223`). The slip
action does not list the arrival record type.

Scenario (the three actions of the packet's own journey, all enabled for stock accounting):
- An arrival of 4 is posted at CAD 2.50. The person holds the page's own reads and the slip's reads, but
  not `custom_arrival_read`.
- "Receive stock (Arrivals)" answers NULL. The loop goes on. "Take from stock" answers with the book.
- The page shows Known value CAD 10.00 and Average cost CAD 2.5: exactly the unit cost on the arrival.
  On main it showed 4 unvalued.

Limits: the person must still hold all seven built-in cost reads, and somebody who can review a slip
already sees an average there. But this page needs no slip, and it covers items that never shipped. The
stored costs shown on a record are gated on that record's own action (`inventory_document_cost_read`),
so this page is looser than the record page.

Why the tests miss it: `staff-fresh-inflow` has one valued action, so revoking its read empties the loop.

Fix expected: show a stored cost only when the reader may read the inputs of the action that posted that
movement; otherwise leave the book out. One readable action must not vouch for the others. The answer
carries no action id per movement, so this needs either a check of the reads of every valued action or a
new database read. Do not simply require every action to answer: one not enabled in the company also
answers NULL. If the wider rule is intended, that is the owner's choice, and claim 3 must say so.

Test: a release with a priced receipt and a valued slip; revoke only the arrival's read; expect
`['0.00', null, '4']`. Add an expected-red control on it; the record admits claim 3 has none.

### 2. Freight on a supplier bill drops out of the value while the page says it was allocated (medium)

Where: `packages/postgres-provider/src/inventory-valuation.ts:188-192` (a stored cost skips
`landedCharges`, line 235), reached from `inventory-valuation-read-model.ts:340-345`; the sentence is at
line 363 of the same file.

In a company with stock accounting, built-in receipts carry a stored cost too (0146,
`stock_books_receive`), and the book contains them. `landedReplay` still computes the charge and still
labels the item "Allocated by actual receipt value", but the replay uses the stored cost without it.

Scenario:
- Item A: built-in receipt of 10 at CAD 8; its live vendor bill carries CAD 10 of charges. The page shows
  CAD 90.00, average CAD 9, "Operational estimate · Allocated by actual receipt value".
- Somebody posts any owner-built stock document for a DIFFERENT item B.
- Item A now shows CAD 80.00, average CAD 8, with the same sentence. No charge is in the figure.
- A reader the database withholds the book from still sees CAD 90.00. Two people, two values, one label.

CAD 80.00 is what the ledger holds, so the figure can be defended. The sentence is false, and the change
is silent and caused by an unrelated item. ADR-0067 says the estimate includes landed cost.

Fix expected: decide which figure the page states and make the label follow it: either name the charges
as not included for items whose receipts have a stored cost, or add them on top of the stored cost.

Test: in `inventory-valuation.test.ts`, replay a `goodsReceipt` movement that has both a stored cost and
a landed charge; assert that value and coverage sentence agree. No test has this mix.

## Non-blocking notes

- Without stock accounting: 10 received at CAD 8 (built-in), an owner-built slip takes all 10 (stored
  CAD -80), then a bill adds CAD 10 of charges. The pool is 0 units worth CAD 10, so the item turns
  "Unstated: incomplete cost coverage" and stays so. The kernel's replay does the same.
- Once a book is read, built-in movements with no stored cost are rounded to cents, for every item. This
  matches the kernel, but the record only says that figures without owner-built stock are unchanged.
- `round` throws for a currency outside `ledger_currencies` (CAD, EUR, USD), while
  `goods_receipt_line.currency` is free text of 3 characters. One such receipt would fail the page. Loud.
- The date refusal says "its cost is fixed" also when the later movement is a built-in receipt with no
  cost (`document-stock-cost.ts:157`). The advice given is still right.
- `inventory-valuation-read-model.ts:370-376` says "the ones the ledger was posted with"; without stock
  accounting nothing was posted to a ledger.

## Checked and found sound

- `frozenCostBook` is moved unchanged: same stored map, poisoned set and rounding; `freezeStockCosts`
  still adds to the same two collections and passes `invalidAfter` separately.
- The date refusal is one fixed sentence with no name, id, date or amount. It is reached only after the
  book was returned to that person, so somebody without the cost reads is refused earlier.
- Company and tenant come from the trusted context and the page's company argument; the database filters
  on all three. No migration, grant, permission or Critical-list file changed.
- The movements are read before the costs, so a posting in between adds unused costs, not wrong ones.
- The new read joins the page's snapshot when there is one, like the other reads, and writes nothing.
- No existing assertion was weakened; purchase and sale now also assert the value. No industry word in
  runtime code. No ruling on tax, the variance role or currency was taken.

## Controls

- All five `original` texts occur exactly once. The 45 controls, new and old, that point at files this
  packet changed still match exactly once. No older control was edited.
- `slip-past-the-order` is real, but it guards code and a test this packet did not write.
- Missing: a control for claim 3 (defect 1).

## Join notes

- Shard `test:postgres:180` is also taken by BATCH-251L, OWNER-REPAIR-1, STORAGE-ON-1, RENTAL-FORMS-1,
  UNIT-STOCK-2 and GO-LIVE-WAIT-1. Renumber it in `package.json`, `ci.yml`, `run-matrix.sh` and line 1 of
  `owner-clicks-distribution.test.ts`.
- `serving-gateways.ts` and `owner-clicks-designs.ts`: also RENTAL-FORMS-1 and UNIT-STOCK-2;
  `owner-clicks-designs.ts` also OWNER-REPAIR-1.
- `owner-clicks-sale.test.ts`: also BATCH-251L, STORAGE-ON-1, RENTAL-FORMS-1, UNIT-STOCK-2;
  `owner-clicks-purchase.test.ts`: also STORAGE-ON-1; `surface-data-binding.test.ts`: also OWNER-REPAIR-1.
- `inventoryValuationReadModel` is now a function that returns the reader. A caller that still passes it
  uncalled must be changed to `inventoryValuationReadModel()`.

## Not verified

- No test, control, type check or CI run was made; the record's gate results are taken as claims.
- Both scenarios are traced through the code and SQL, not reproduced on a database.
- The record's ten listed gaps were not each confirmed in the browser.
