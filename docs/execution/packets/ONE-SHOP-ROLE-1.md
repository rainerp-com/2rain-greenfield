# ONE-SHOP-ROLE-1 — A role may read the result of its own shop only

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/ONE-SHOP-ROLE-1` from `packet/BATCH-277` 774fe8f18, with `packet/BATCH-278` 5201e4258 merged in (the review asked for it). Critical: permissions, company separation, money read; one migration (0356, provisional), reads only. "Shop" is only an example: the company names its own kind (shop, department, depot). Design read by `claude/review-ONE-SHOP-ROLE-1` (7094872ce, on 0ac578143): the approach stays, three points, all built. Code read at dbab1e0b0 (da09326f3): REVISE, one point, P1, cured below; ACCEPT at cd2cf04f3 (9247a7ff2), no code change since.

## P1, cured: a saved shop gets its manager, and another one after
- **The fault:** a link was taken only when a record is made, and my tests wrote it past the product. With 278's "May be changed later" it was offered and refused by the first bill of the shop, because a manager is a contact and bills are made out to contacts.
- **The cure (`link-later.ts`):** the link that says whose shop it is asks for what its OWN uses ask and for what it is copied into, no more for being a contact's. Used by a bill, a price, a paper or a signature, it asks as today. The compiler works it out of the whole design, so either choice may come first.
- **Found on the way, a fault of 278:** the page "Change …" knew the tables only where file storage is set up; elsewhere it offered a change and always refused it. One line in `serving-gateways.ts`.
- **Evidence:** `own-result-manager` 4, over the wire: North, billed 5,000.00, has nobody; Ana sets Ben on the shop's page, he reads 1,800.00; she sets Cara, his next press shows no figure. Without the cure the same page says "It is billed on Fee note". Unit: both orders, the same link used by a bill, copied into a bill's. Control `own-result-billed-by-still-asks`; 278's `link-later-asks-by-its-own-uses` follows its line; both red and restored.
- The approver reads that a saved shop needs "May be changed later" for this link.

## For the orchestrator to confirm
- **Wages.** The brief says such a person never sees pay accounts. The sum of the wages marked for their shop IS in its costs, or the result would be wrong; one journal is one sum (4,500.00, never 2,400.00 and 2,100.00). Booked in a journal for each person, or with one employee, a pay is seen. The words of the tick say so.
- **A business that sells goods.** The right to read what items cost needs the receipts, orders and bills of the whole company. Without it such a person sees income and other costs, not the 1,800.00. That follows "costs stay hidden"; the owner should hear it before trying it.

## The one new right (the owner's yes of 26 December)
`northstar.ledger:permission.own_result_read` on `northstar.ledger:capability.own_result`. One more tick on a role, `ownResult`, "May read the result of its own shop, department or place only", brings it: off until the company sets it, held in one company, given by an assignment, lost at the go-live that takes it off. It opens three new questions of the database and nothing that exists: no journal read, no "Read posted books", no list of shops, no name of the company.

## What a person gets
1. **Customize, "Result by..."** also asks which link of the list names the person each one belongs to ("Manager"). The approver reads that whoever may change the list decides who reads which one.
2. **Staff role:** the tick, on the form only where a list names its people. Its words tell the approver all of the above.
3. **"My result"**, in the menu of who holds it: North, 5,000.00 income, 3,200.00 cost, 1,800.00, a period, and the entries behind each amount. The browser prints it.

## Which shop: the shop names its person
- READ-SCOPE-1's own records (`personLinks`, `staff_linked_record_read`): nothing new is stored but the choice of the link. A link on the person's record could name only shared shops, and one for every company; a choice at the giving of the role needs a new column in memberships, proposals and history.
- Asked at every question, never taken from the address: who is moved reads the new one at the next press, its earlier months too.
- None, two, or one out of use: no figure, and a sentence. Who holds any right to change or add to the list in this company is shown none: they could name themselves everywhere.

## How
| Function (0356) | |
|---|---|
| `ledger_own_result` | right, release, policy, company; then the one record, or why none |
| `ledger_own_results`, `_page`, `_entries` | what a person may open; the one column; one row for each entry, their lines added up |
| `staff_choice_grants` (0301), `staff_part_waits` (0352) | stated again from their last text, one line each |

- **Never in an answer:** another one, what is not marked, the whole, how many there are, entry or line numbers (they count others), balance accounts, the dates of the books. An entry that names another one too says so, not which nor how much.
- **Costs:** goods are known by the door that booked them or by an account that holds nothing else. Without the right to read costs that account, the total cost and the result are not shown, never a part.
- **Real sign-in:** a yes of its own, `ownResult`, for the tick and for the link, alone or in a set, also where `roleChoices` and "Result by..." are open.
- **Company B:** release, prompt, offers and approver's text the same bytes. In the assistant's schemas: `person`, the eighth tick, and `sources` may be empty (both texts compared; two pins moved).
- Speed, 200,000 lines, two years: page 523 ms, entries 545 ms. The first text took 34 s; the speed test found it.

## Tests
`own-result` 14 (amounts, entries, database, moved, two companies, wages, renamed, archived, who may change the list, costs, tick off, sign-in), `-doors` 4 (the bookkeeper walks 130 addresses over the wire and meets every foreign figure; the same addresses with the person's session tell none; the assistant neither), `-goods` 3, unit `own-result-customize` 8, `result-report-speed` with the own page, and `own-result-manager` above.
**Changed:** `role-choices-role` (this box is absent there and is refused with `roleChoices` alone), `line-host` (reader 262), `result-report-speed` (entry IDs of a real shape: before, the page hid them and measured nothing). None weakened.

## Controls
`test/evidence/ONE-SHOP-ROLE-1.expected-red.json`, twelve, all red for their declared reason and restored (after the merge again: six of them). Twelve older ones follow the two functions to 0356 with their text unchanged. Run red and restored: `role-choices-all-rights-take-none`, `role-choices-wait-in-sql`, `kc1-open-in-sign-in`. NOT run red here, for the orchestrator: `aba-closed-database`, `batch-268-price-kind-open-in-sql`, `b272-income-months-open-in-sql`, `clock-fix-credit-waits-in-sql`, `link-days-closed-in-sql`, `prepaid-open-in-sql`, `rc-closed-in-sql`, `su-closed-in-sql`, `sg275-ready-list-open-in-sql`.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16; on the merged tree unless said.
- PostgreSQL, green: the five files above, `role-choices` 12, `link-later`, `-stands`, `-money`, `-clicks`, `-papers`, `goods-marks-same`, `result-report`, `application-grants` 4, `engine-grants-explicit` 6, `migrations` 10 (on a cluster that sorts by bytes, as GitHub's). Before the merge only: `role-choices-role`, `result-report-bill`, `-clicks`, `result-marks-*` (4), `goods-marks-taken`, `first-page`, `role-reads`, `batch-270-joined`.
- All unit parts, compiler and integration: green. Compile time 5: green, before the merge.
- Architecture: green but for what wants Docker or a user who is not root (three "matrix pre-lock guard" tests, "matrix lock and legacy-process waits", "refuses to run when it cannot record its lease"); `test-lock-observability` was cut off at my limit.
- Types, eslint and prettier of changed files, boundaries, app release, schema check, `regen-shared --check`, static check of all 8,117 controls: green.
**Not verified:** full CI; `check:language-coverage` and `check:reachability` (they need a CI run); the fresh-tenant picture; "Result by..." and the tick clicked in a browser.

## Filed
- A company whose kind is a list of jobs, with the job’s customer as its person, gets the lighter question for that link too. The approver reads that nothing billed goes by it.
- Who named themselves while they still could, and then lost that right, keeps that shop until somebody changes it.
- A cost of sales booked by hand is taken for goods. "Manager" can be changed for another link, not taken off.
- A manager's contact merged into another: the shop names nobody in use until somebody chooses again.
- A release with such a link pays one more read on each page.

## Join
- Migration 0356, reader 262 and the shards are provisional; the schema picture and the fresh-tenant picture again (the second was not made here).
- **ROLE-PDF-1** restates `staff_choice_grants` and `staff_part_waits` too, without a conflict: ONE last text with both ticks and both names; test a role with both and with each. Keep both lines in `ROLE_CHOICES`, its order and words, `roleTicks`, `staff-role-draft.ts`.
- **BATCH-278:** the two lines named under P1 are changes in its files. What `laterLinkOf` keeps of a design is not read again when a set of changes goes on; I read the person links afresh, its own part may tell the approver an older answer (the release is right). **SOLE-GIVER-1:** nothing shared.
- **READ-LINK-90-1** changes a line of `staff_part_waits` too.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/own-result.test.ts` (100 seconds), then `own-result-doors`.
2. In the local demo: link "Manager" from Shop to a contact, choose it in "Result by...", tick the box on a role, give it to somebody whose sign-in is linked to that contact, and open "My result".
