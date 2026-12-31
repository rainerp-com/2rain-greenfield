# FINISH-COST-1 — Costs before the first type that brings goods in at one, and after such a type is rolled back

Status: BUILT (gates green in lane; one independent read, the full run and the owner's yes are still owed)
CI tier: pull request
Branch `packet/FINISH-COST-1` from `packet/BUILT-IN-OUT-1` ba8a3d215, its BUILT head 2db8f127c (batch 287 in it) joined. Critical: who sees costs. One migration, **0413** (0405 in the lane, renumbered at the join). **Grants: none.** No role, login, table grant or EXECUTE grant; seven new inner functions, taken from PUBLIC. No new kind of change; nothing opens in the real sign-in. Not pushed to main, no pull request.

## For the owner's yes, in one sentence
**Once stock is in a company's books, and while no record type brings goods in at a cost, the owner (seat of that company, or every right to read there) may type and read what goods cost in counts, opening stock, corrections and moves between own companies; after a rollback only if they could read the type taken out.** Putting stock in the books before the first such type is FIRST-STOCK-1, whose record holds the whole sentence.

## RULE ZERO
No page, block, button or record type. The rule about who sees a cost, one engine rule for every page, is widened. A company sets up its types in Customize as before. The tests run on made-up types (Purchases, Deliveries, carts, frames) that no code names.

## Claims
1. **One answer.** Average costs, stock value, freight, the plan, a finish, its undo, a count and opening stock ask for the reads of today's design and, for goods that came in by a type that is gone, for the reads that type had (`stock_cost_gone_needs`). A rollback takes no right off a role, so who could see it the day before is known. Who could not is told nothing, also by a role given later.
2. **Finishing after a rollback.** Who sees the cost finishes goods and undoes a finish as before. Who does not is refused whole, before and at the press, and reads why.
3. **No source in the design.** The owner alone types and reads the amounts of counts and opening stock. The owner has one meaning, that of BUILT-IN-OUT-1 (`isOwner`). The seat of another company does not count, nor does an AI employee have one.
4. **No source because of a rollback.** Decided on purpose: the owner goes on only if they could read the type that is gone, whether or not goods ever came in by it (`stock_cost_rolled_back`). Holding every right of today is not enough.
5. **A type is live:** its readers alone, as today. Being the owner opens nothing.
6. **Closed tighter:** an average that a rolled back action is part of is shown only to who held every read of that action. Before, only the actions of today's design were asked.
7. **Words.** The sentence before a rollback, the refusal of a finish and the refusal of a count say what is true now. While nothing brings goods in at a cost: "No record type brings goods in at a cost yet, so only the owner can state one."

## Found on the way
- **Cured here, because claim 4 could not work without it.** In a design where no document posts stock any more, a company with stock in its books could count, bring in and move nothing ("incomplete stock accounting evidence"): the release then does not name the column of the quantity. Three functions find it by its field now (`stock_quantity_column`). It refused aloud; no figure was wrong.
- **NOT cured here; FIRST-STOCK-1 cures it.** Stock can be put in a company's books only while a type that brings goods in at a cost is live (`stock_enrol_company`, 0170). So a truly new company still cannot give opening stock a cost before its first type: its count posts pieces without one, and stock that has moved can no longer be put in the books. The brief's first case by hand is therefore proved with the type live for a moment, stock put in the books, and the type rolled back before anything came in. The record of BUILT-IN-OUT-1 tells the owner that this packet cures it: it cures the right, not this. To open it on the first day, the setup of stock accounts must work without a stock action. That choice is permanent for a company, so it is not decided here.

## By hand, to the cent
- `finish-cost-opening`: opening 10 at 4.00 = 40.00; a role is refused, told why and shown nothing; the type goes live; 10 at 8.00 = 120.00; no cost without the read of the type or of its lines, nor for an owner without them; rolled back: the owner enters 2 at 3.00 = 126.00 and moves one; live again, 120.00 for the first item.
- `batch-276-finish-rollback`: 10 at 4.00; rolled back; two frames of four parts = 16.00 in, out again; a cart at 60.00 undone and another made; live again, two more frames = 16.00. Stock and books agree after each step.
- `cost-home-rights`, `-first-arrival`, `-books-rollback`: their claims "told to nobody" are "told to who could read it, and to nobody else" now.

## Controls
`test/evidence/FINISH-COST-1.expected-red.json`: owner-only, seat-of-this-company, day-before, gone-action, gone-average, finish-told. Three of COST-HOME-1 name their cases as they are now. Thirteen older ones follow the text of the restated functions to 0413. All 22 ran red and restored on PostgreSQL.

## Gates
Sandbox: Node 22.24.0 (not the pinned 22.22.2), PostgreSQL 16 through `fake-docker`.
- Types (both halves), ESLint and Prettier on touched files, boundaries, new document names, shipped release, `check:schema` (405 migrations), `regen-shared --check`, expected-red manifests: clean. The shipped release did not move.
- **PostgreSQL, 42 files green**: the five of this packet; finishing (`stock-finish`, `-people`, `-refused`, `-rollback`, `made-unit-rights`, `-gone`, `numbers-many-finish`); counts and opening (`count-books`, `-costs`, `-units`, `-together`, `opening-stock`, `transfer-in-books`, `batch-271-waiting`); costs (`stock-cost-back`, `-additions`, `-for-record`, `cost-plan`, `cost-reason-own`, `cost-home-freight`, `item-cost-hidden`, `direct-delivery-freight`, `unit-stock-costs`); the guard of a movement (`stock-accounting-rails`, `document-stock-issue`, `-valued`, `stock-books-receive`, `booked-stock`, `merge-stock`, `supplier-credit`); rights and companies (`role-choices-stock`, `source-rights-everywhere`, `company-moves-step`, `-beside`, `staff-owner-seat-journey`); `migrations`, `composed-application-verification`.
- **On the joined tree again**, eight of these (the five of this packet, `opening-stock`, `count-books`, `migrations`) and `added-line-costs`, `when-paid-real` of batch 287; types, ESLint, shared files, schema and manifests. The rest above ran before the join, which touches none of the restated functions.
- Unit, compiler and integration: the 129 files that name a changed subject, green; seven first needed two old commits that the shallow clone lacked. `finish-cost-live-bodies` holds that the restated functions lose only the lines it names.
- Architecture, all but the `matrix` and `lock` files: green, but for these, which the orchestrator runs: in `ci-checkout`, `a job whose tests name an older commit fetches it before they run` and `no test names an older commit in short form` (shallow clone); in `dependency-boundaries`, the four `ephemeral PostgreSQL is removed after ...` (real Docker; the rest of that file did not finish here); in `repository-hygiene`, `matrix lock and legacy-process waits fail busy at their bounded deadline` (real Docker).
- **Not verified:** a full run; `scripts/check-records.sh` (it reads old commits that this shallow clone lacks); the new sentences seen in a browser; the time these questions take in a company with 10,000 arrivals after a rollback (one more look at the older design for each type that is gone).

## Limits
- **The standard cost typed on an item** is decided outside the database, by the types that are live. With none left, somebody who holds every right to read of today reads it. With another type live, any role that reads that one does, though the type taken out had hidden it. Example: Kim reads Arrivals, not Deliveries; both live, Kim sees no standard cost; Deliveries rolled back, Kim sees it. Closing that needs an EXECUTE grant.
- With another type still live, a rolled back type by which nothing came in was not asked for; FIRST-STOCK-1 closes it.
- A person given a role after the rollback, or whose role is given again, does not get the read of the type that is gone, so they see no cost its goods are part of until it is activated again. The owner's seat keeps it.
- Freight can still not be added to goods of a type that is gone, and no new freight figure of them is told.
- The company page of goods between companies and the check of holds still need the column named by the release.
- Migration number and the shard of the new test are provisional.

## Test it yourself
As owner: make a type that receives goods at a cost, put stock in the books, roll it back. Count opening stock with a cost: it books, and the count shows the amount to you and "not shown to you" to a colleague. Activate the type again, receive, make goods on a job, roll back and finish them: in stock at their cost.
