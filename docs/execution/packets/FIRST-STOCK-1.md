# FIRST-STOCK-1 — A new company gives its opening stock a cost on the first day

Status: BUILT (gates green in lane; one independent read, the full run and the owner's yes are still owed)
CI tier: pull request
Branch `packet/FIRST-STOCK-1` from `packet/FINISH-COST-1` 725747fea4. Critical: stock, books, who sees costs. One migration, **0406** (the next free number here; provisional, 0408 or later at the join). **Grants: none.** No role, login, table grant or EXECUTE grant; two new inner functions, taken from PUBLIC; five functions stated again with the same callers. Nothing opens in the real sign-in. Not pushed to main, no pull request.

## For the owner's yes: what is true after this packet, whole
**On the first day**, once opening stock is switched on here, whoever may set up stock accounting may put a company's stock in its books before any record type brings goods in at a cost. While none does, only the owner (the owner's seat of that company, or every right to read there) may type and read what goods cost in counts, opening stock, corrections and moves between own companies. As soon as such a type is live, its readers may, and nobody else. **After a rollback** of such a type, costs are typed and read only by who could read the type taken out, whether or not goods ever came in by it, until it is activated again.

## One consequence to know (orchestrator: say if it is not wanted)
A company with one such type tries a second and rolls it back. A role that may read only the first saw averages before the trial, not during it, and does not see them after it either. It also cannot finish goods into stock then; taking and receiving go on, with the cost "not shown to you". The owner is not affected. The way out: activate the second type again and let the role read it. This is what "did not see it the day before" means; asking only where goods came in would open it again.

## Why the condition stood there
`stock_enrol_company` (0104, 0170) asked for a live action that brings goods in at a cost. Nothing posts by the choice itself. But from that moment every movement must have a booked cost, and then only an arrival could state one: a company without an arrival could have counted, moved and scrapped nothing. Since 0309 a count of opening stock states a cost too. So the condition is now: such an action is live, **or opening stock is open here** (`openingStock`, the installer's word). All checks of the two accounts, the locks and "nothing has moved yet" are unchanged.

## RULE ZERO
No page, block, button, permission or record type. The existing task "Set up stock accounting" offers one more choice, "Only the accounts, no stock action yet". No code names a type; the tests use made-up ones (Purchases, Deliveries, jobs, frames).

## What a person sees
1. Company page, "Books": "To keep stock in the books: books start, chart, stock accounts, then what you have. Choose the stock accounts before you enter what you have." The task says it again.
2. The choice is offered only while the company has no stock accounts, no stock has moved and opening stock is open here.
3. Before the yes, for either way in: "This cannot be undone. From now on every movement of stock in this company is booked. Neither of the two accounts can be changed later, and keeping stock in the books cannot be switched off." Then what comes next, and which postings by hand (counts, moves) are not open here yet and would be refused.
4. Stock has moved already: refused at the review, no longer only after the yes.

## By hand, to the cent (`first-stock.test.ts`)
10 at 4.00 and 3 at 12.50 = 77.50; two moved, 77.50; one less counted, 73.50; one scrapped at 12.50, 61.00; the first type live, 10 at 8.00, 141.00 (116.00 for 19, 25.00 for 2); rolled back, one less at 6.11, 134.89; active again, its action still enabled, 10 more at 8.00, 214.89. Stock and books agree after each step.

## A company that has moved stock already: not built, it is not small
1. A cutover document of its own: every item, place, lot and serial as it stands, with a cost for each, under the lock that stops all postings, whole or not at all.
2. Older movements have no cost facts; averages, the value page and `stock_books_reconcile` would have to start at the cutover and not at the first movement.
3. Reversals, returns and late dated documents that reach back before it need a refusal or a rule of their own.
4. An entry dated that day, not the day before the books start: against which account is an accountant's question (opening balance or equity), so it is the owner's.
5. Units held, booked, on the way or with a customer that day need an answer each. Until then such a company goes on without stock in its books, as today.

## From the read of FINISH-COST-1
- Averages after a rollback with another type live: closed (`stock_cost_before`); red without it.
- Finishing with the only arrival type rolled back: tested (`first-stock-finish`). Customize leads to no such design (a take at cost needs an arrival first, and no change removes a type), so the test switches the other arrival off by hand.
- The rollback sentence promises finishing only when the design that comes back finishes goods, and no longer says "if goods came in". The refusal of a count is true after a rollback too.
- The records of FINISH-COST-1 and BUILT-IN-OUT-1 are corrected.

## Controls
`test/evidence/FIRST-STOCK-1.expected-red.json`: `first-stock-already-moved`, `first-stock-day-before`. Both red and restored here. 22 older entries follow the text of the restated functions to 0406, their words unchanged; eight of them ran red and restored: `cost-home-gone-type-told`, `-freight`, `finish-cost-finish-told`, `late-cost-one-rule-of-costs`, `stock-setup-cost-not-used`, `-person-only`, `-permanence`, `x22-empty-company`. Not run, for the orchestrator: `owner-receipt-plan`, `owner-receipt-published`, `stock-setup-own-permission`, `-read-gate`, `-account-kind`, `-recode`, `-already-chosen`, `-grant-consumption`, `x22-stock-cutover`, `-live-entries`, `-company-snapshot`, `-retained-coverage`, `-enabled-coverage`, `-designated-balances`.

## Gates
Sandbox: Node 22.24.0 (not the pinned 22.22.2), PostgreSQL 16 through `fake-docker`.
- Types (both halves), ESLint and Prettier on touched files, boundaries, new document names, schema (406 migrations), shared files, shipped and demo release, lineage, expected-red manifests: clean.
- **PostgreSQL, 47 files green**: the four of this packet and 43 around them (setup, rails, opening, counts, costs, finishing, freight, rights, companies, clicks, `migrations`). `stock-account-setup` was red once: stock that moved is refused at the review now; its test asks both places.
- Unit, compiler and integration, the 202 files that name a changed subject: 2,618 green. Two compile time budgets were red while the machine was full and green alone (7 of 7).
- Architecture without the `matrix`, `lock` and `dependency-boundaries` files: green, but for `matrix lock and legacy-process waits fail busy at their bounded deadline` (needs real Docker, as before).
- **Not verified:** a full run; `scripts/check-records.sh`; the new words seen in a browser; 10,000 arrivals.

## Limits
- The standard cost typed on an item is decided by the page, not the database. Example: Arrivals and Deliveries are both live, Kim reads Arrivals only and sees no standard cost; Deliveries is rolled back; Kim now sees the 7.31 typed on an item, but no average. Closing it needs an EXECUTE grant.
- After a rollback the reads of every release a rollback ever left are asked for. With nine rollbacks the slowest of the three questions took about 0.1 s here; 10,000 arrivals were not measured.
- A company in the books whose `stockDifferences` or `stockTransfers` is closed cannot count or move until they are opened; the notice says so.
- The one shipped release is taken again (words of the company page only, ADR-0066). Batch 288 changes `refusal-words.ts` too: one new line and one longer sentence here; `stock-finish.ts` is not touched.

## Test it yourself
As the installer open `openingStock`, `stockDifferences`, `stockTransfers`. As owner of a new company: set books start, set up the chart, "Set up stock accounting" with "Only the accounts, no stock action yet", 1200, 2100, yes. Count 10 and 3 as "Opening inventory" at 4.00 and 12.50: 77.50 comes into Inventory. In a second company count first, then try the same: it is refused, and says why.
