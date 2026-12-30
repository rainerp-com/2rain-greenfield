# FIRST-STOCK-1 — A new company gives its opening stock a cost on the first day

Status: BUILT (gates green in lane; read and accepted; the owner said yes on 29 December 2026, with batch 290; the full run is owed there)
CI tier: pull request
Branch `packet/FIRST-STOCK-1` from `packet/FINISH-COST-1` 725747fea4. Critical: stock, books, who sees costs. One migration, **0414** (0406 in the lane, renumbered at the join). **Grants: none.** No role, login, table grant or EXECUTE grant; three new inner functions, taken from PUBLIC; five functions stated again with the same callers. Nothing opens in the real sign-in. Not pushed to main, no pull request.

## For the owner's yes: what is true after this packet, whole
Once opening stock is switched on, whoever may set up stock accounting can put a company's stock in its books before any record type brings goods in at a cost; that choice and its two accounts are for good. Until such a type is live, only the owner (the owner's seat of that company, or every right to read there) types and reads what goods cost in counts, opening stock and corrections, and in moves between own companies once the design has a stock action; nobody, the owner included, is shown an average cost or a stock value. Once one is live, only who may read all such types sees costs. After a rollback of a type by which goods came in, in any of the own companies, also if that receipt was taken back, only who could also read that type sees them, until it is active again; a role made later cannot get that read, and cannot finish goods into stock. A type by which nothing ever came in takes nothing away when it is rolled back: averages show and goods are finished as before the trial, also for a role made later. Only while no such type is left at all, the owner who types and reads costs must be one who could read the type taken out, even if nothing came in by it.

## A trial that was rolled back (ruling 1 of the read, 29 December)
A figure that rests on nothing of that type gives nothing of it away, and a shop that cannot finish goods is the greater harm. "Came in" is asked of every company of the environment, not only this one: goods go from one own company to another with their cost (`stock_cost_brought`). So a receipt by the trial in one company keeps averages closed in the others too, as before this step. An arrival that was taken back still counts as one.

## Why the condition stood there
`stock_enrol_company` (0104, 0170) asked for a live action that brings goods in at a cost. Nothing posts by the choice itself. But from that moment every movement must have a booked cost, and then only an arrival could state one: a company without an arrival could have counted, moved and scrapped nothing. Since 0309 a count of opening stock states a cost too. So the condition is now: such an action is live, **or opening stock is open here** (`openingStock`, the installer's word). All checks of the two accounts, the locks and "nothing has moved yet" are unchanged.

## RULE ZERO
No page, block, button, permission or record type. The existing task "Set up stock accounting" offers one more choice, "Only the accounts, no stock action yet". No code names a type; the tests use made-up ones (Purchases, Deliveries, jobs, frames).

## What a person sees
1. Company page, "Books": "To keep stock in the books: books start, chart, stock accounts, then what you have. Choose the stock accounts before you enter what you have." The task says it again.
2. The choice is offered only while the company has no stock accounts, no stock has moved and opening stock is open here.
3. Before the yes, for either way in: "This cannot be undone. From now on every movement of stock in this company is booked. Neither of the two accounts can be changed later, and keeping stock in the books cannot be switched off." Then: a stock action that takes or receives pieces without a cost is refused from then on and cannot be switched to "with cost" later, its record type has to be made again; the day opening stock is booked on, that a closed month of that day has to be opened first, and that an ordinary count then books the goods as a stock difference, so as profit. Then what comes next, and which postings by hand (counts, moves) are not open here yet and would be refused.
4. Stock has moved already: refused at the review, no longer only after the yes.
5. The first count, or opening stock entered as an adjustment, in a company outside the books, before its yes: "Do you want this company's stock in the books? Choose the two accounts first; after the first count it is no longer possible." A notice, no block, and gone once stock has moved. Said also where opening stock is not open here yet: the task then says who can open it.
6. A move between own companies while no record type takes or brings in stock: pressing the button says what is missing, and no form is shown.

## By hand, to the cent (`first-stock.test.ts`)
10 at 4.00 and 3 at 12.50 = 77.50; two moved, 77.50; one less counted, 73.50; one scrapped at 12.50, 61.00; the first type live, 10 at 8.00, 141.00 (116.00 for 19, 25.00 for 2); rolled back, one less at 6.11, 134.89; active again, its action still enabled, 10 more at 8.00, 214.89. Stock and books agree after each step.

## A company that has moved stock already: not built, it is not small
1. A cutover document of its own: every item, place, lot and serial as it stands, with a cost for each, under the lock that stops all postings, whole or not at all.
2. Older movements have no cost facts; averages, the value page and `stock_books_reconcile` would have to start at the cutover and not at the first movement.
3. Reversals, returns and late dated documents that reach back before it need a refusal or a rule of their own.
4. An entry dated that day, not the day before the books start: against which account is an accountant's question (opening balance or equity), so it is the owner's.
5. Units held, booked, on the way or with a customer that day need an answer each. Until then such a company goes on without stock in its books, as today.

## From the read of FINISH-COST-1
- Averages after a rollback with another type live: closed where goods came in by the type taken out (`stock_cost_before`); red without it.
- Finishing with the only arrival type rolled back: tested (`first-stock-finish`). Customize leads to no such design (a take at cost needs an arrival first, and no change removes a type), so the test switches the other arrival off by hand.
- The rollback sentence promises finishing only when the design that comes back finishes goods, and says that nothing changes if nothing came in. The refusal of a count is true after a rollback too.
- The records of FINISH-COST-1 and BUILT-IN-OUT-1 are corrected.

## Controls
`test/evidence/FIRST-STOCK-1.expected-red.json`: `first-stock-already-moved`, `first-stock-brought-here`, `first-stock-brought-elsewhere` (the last two in place of `first-stock-day-before`, whose claim ruling 1 took back). All red and restored here. 22 older entries follow the text of the restated functions to 0414, their words unchanged; all of them ran red and restored, the first eight in the first step: `cost-home-gone-type-told`, `-freight`, `finish-cost-finish-told`, `late-cost-one-rule-of-costs`, `stock-setup-cost-not-used`, `-person-only`, `-permanence`, `x22-empty-company`. In this step `owner-receipt-plan`, `owner-receipt-published`, `stock-setup-own-permission`, `-read-gate`, `-account-kind`, `-recode`, `-already-chosen`, `-grant-consumption`, `x22-stock-cutover`, `-live-entries`, `-company-snapshot`, `-retained-coverage`, `-enabled-coverage`, `-designated-balances`. Two older ones quoted lines that moved, follow them and ran red: `b270-post-refusal-lost`, `waiting-count-says-nothing`.

## Gates
Sandbox: Node 22.24.0 (not the pinned 22.22.2), PostgreSQL 16 through `fake-docker`.
- Types (both halves), ESLint and Prettier on touched files, boundaries, new document names, schema (406 migrations), shared files, shipped and demo release, lineage, expected-red manifests: clean.
- **Step 2, on the files as they are now:** PostgreSQL, 39 files green: the four of this packet; counts, opening stock and holds in companies outside the books and in them; moves between own companies; costs, rights and rollbacks; finishing; the setup, the rails and the booked receipt (with their controls); clicks through the pages of counts and shop stock; `migrations`. The snapshot is taken again, the schema check passes. 102 unit tests around the changed words and functions. In step 1, 47 PostgreSQL files and 2,618 unit, compiler and integration tests were green; those that no change here can reach were not run again.
- Architecture without the `matrix`, `lock` and `dependency-boundaries` files: green, but for `matrix lock and legacy-process waits fail busy at their bounded deadline` (needs real Docker, as before). `scripts/check-records.sh` ran on the whole history and names nothing of this packet.
- **Not verified:** a full run; the notices looked at by eye in a browser (their review pages are clicked through by tests); 10,000 arrivals.

## Limits
- The refusal of opening stock on a closed day still ends with "or count again on an open day", which does not help for opening stock; the notice before the yes says what does.
- A figure in one company stays closed when the trial brought goods into another own company, though none of them may have come here. The safe side of ruling 1; narrower would ask for the moves between the two.
- The standard cost typed on an item is decided by the page, not the database. Example: Arrivals and Deliveries are both live, Kim reads Arrivals only and sees no standard cost; Deliveries is rolled back; Kim now sees the 7.31 typed on an item, but no average. Closing it needs an EXECUTE grant.
- After a rollback the reads of every release a rollback ever left are asked for. With nine rollbacks the slowest of the three questions took about 0.1 s here; 10,000 arrivals were not measured.
- A company in the books whose `stockDifferences` or `stockTransfers` is closed cannot count or move until they are opened; the notice says so.
- The one shipped release is taken again (words of the company page only, ADR-0066). Batch 288 changes `refusal-words.ts` too: one new line and one longer sentence here; `stock-finish.ts` is not touched.

## Test it yourself
As the installer open `openingStock`, `stockDifferences`, `stockTransfers`. As owner of a new company: set books start, set up the chart, "Set up stock accounting" with "Only the accounts, no stock action yet", 1200, 2100, yes. Count 10 and 3 as "Opening inventory" at 4.00 and 12.50: 77.50 comes into Inventory. In a second company count first, then try the same: it is refused, and says why.
