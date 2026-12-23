# QUANTITY-1 — One account of a line: asked, booked, taken, put back, billed, credited, still to take, bill and order

Status: IN PROGRESS (code pushed; the last lane gates are running)
CI tier: pending full
Branch `packet/QUANTITY-1` from `packet/RETURN-CREDIT-1` 10ebcf0f2, `packet/BATCH-261` 014ff4d43 merged. Critical by subject (money). It READS: no migration, reader, grant, permission, change kind, AI exception or dependency.

## Start
- **Exists:** Take's rule (`lineStockPosition`), the claims of bills and credits in the database (0262), one rule for credits without a quantity (`loweredCredits`), one for what is still to order (`stillToOrder`). **Missing:** one place that puts them together; the order's page added up bills by itself.
- **Slice:** the account (`line-account.ts`, pure), the read that fills it (`line-account-read.ts`), a comparison with today's figures, and one reader switched: the order's page, which now also says what is **still to bill by button**.
- **Pairs with this cause** (`block-pairs.ts`, `quantity`): rule+count, booking+count, stock+price, count+raise, count+price, count+time, due+stock, due+count. **None changes its answer:** each needs a connection that reads the account. FACTS-1 can take "quantity open" from it.

## Claims
1. Each figure has one meaning, a unit and a source. What is not known says why (not shown, billed whole, another unit) and is never 0.
2. out = billed − credited − over-billed + kept + to bill, over 3,000 generated histories. "To bill" is counted slip by slip: 7 billed with 2 back and 3 more out is 3 to bill and 2 to credit, not 1.
3. A credit without a quantity is money and settles no goods.
4. The page's figures equal the account and a plain model that knows no code, at 83 states of generated histories, 16 of the turns two steps at once. What the billing button drafts anew is what was "to bill".
5. The credit button proposes exactly what the account calls over-billed (3,000 histories; 20,000 once by hand). "Ordered for this record" gives the same need, holds and still to order at every step of `part-for-record-pages`. The three-in-one order page agrees at four moments.
6. Who may not read bills sees neither bill column.

## Findings
1. **The page was wrong, and is switched.** 7 pumps are out and billed 35.00; the line is then changed to name a filter. The page said "7 EA billed, but only 0 still out, because goods came back; an issued one must be voided". Nothing came back, and the bill is right. Now those 7 stand apart. When they do come back the page still says so.
2. **Two units, not switched.** 6 EA are taken, then the line is changed to 10 BOX: the page, Take's rule and "ordered for" say 4. The account says "not known". Take and the billing button refuse such a line already. A switch needs words in those forms.

## Not switched, and why
- `line-stock-owed.ts`: it asks Take's rule already, and runs as the module role, which may not read movements. In finding 2 a switch would change the stored "not sent again": stopped, as the brief says.
- `docgen-invoiced-guard.ts`: it answers yes or no and holds no quantity.
- `received-quantity-projection.ts`: the built-in orders (not in this slice), and an independent check on purpose.
- `progress-remaining.ts`: it only calls the database's count of matched lines. The account does not read that source yet.
- `ordered-for-facts.ts`: no arithmetic of its own; only finding 2 would differ. So `accountsToOrder` has no caller but the comparison.
- The billing press: left out, as the last step of its own review.

## Decisions
- The read is a fixed number of set reads, not one statement: the module role may not call the core's readers, the login may not read module tables, and no grant was added.
- It takes no lock: callers that write hold the record's lock.
- The column "Billed by button" keeps its figure (credits are off it). The new one is "Still to bill **by button**", because a bill typed by hand names no line. That gap of BILL-TAKEN-1 stays open: **a typed line can still bill the same goods again.** So the brief's "never more, through Bill lines, a typed line and a supplied line together" holds for the buttons only.
- The warning about typed bills before a press now appears when something is to bill, not when out is above billed.
- RETURN-CREDIT-1's numbers are the ones the notes give: 0262, readers 181 to 183.
- `bill-taken-credits-walk` runs its walk from a helper now, unchanged, so that both tests use one.

## Not in this slice
A stored table of quantities; the built-in orders; "bill it one way" becoming "never more than taken"; the counted (matched) quantity as a source; converting units.

## For the join
BATCH-261 555b1628e (all five joined) conflicts in shared lists and in `line-stock-position-read.ts`, one line of SQL: keep `s.quantity_line_id::text AS slip` AND `s.line_revision::text AS revision`. Not merged here. Shard 281 is provisional.

## Controls (`test/evidence/QUANTITY-1.expected-red.json`), 8 of 8 red and restored
`quantity-kept-not-billed-again`, `quantity-money-settles-no-goods`, `quantity-hidden-is-not-zero`, `quantity-whole-is-no-number`, `quantity-units-never-mixed`, `quantity-item-before-apart`, `quantity-out-by-movements`, `quantity-before-item-back-told`.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16 en_US.UTF-8, the machine's Chromium)
Still running; counts follow. `owner-clicks-distribution` failed once on an overloaded machine (a 20 s page wait on the arrivals form) and is to be run again alone.

## Test it yourself
1. `node --import tsx --test test/unit/line-account.test.ts` (seconds), then with the sandbox PostgreSQL `test/postgres/line-account-cases.test.ts` (one minute) and `line-account.test.ts` (two).
2. By hand: an order of 10 at 5.00 with "Bill what was taken". Take 7: the page says 7 still to bill by button. Press the button: 7 billed, 0 to bill. Take 3: 3 to bill.

