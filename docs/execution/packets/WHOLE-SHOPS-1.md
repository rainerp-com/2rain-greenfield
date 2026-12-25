# WHOLE-SHOPS-1 — Two whole businesses, set up by their owner alone from a blank company, and run to balanced books

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51684533364
Branch `packet/WHOLE-SHOPS-1` from `origin/main` 28e63b0b0. Tests and set-up only: no product file, migration, reader, permission, grant, role, ledger account or dependency. Every step with its amounts, its result and the words the person reads: `WHOLE-SHOPS-1-list.md`.

## Start
- **Exists:** every part alone, clicked: a hire billed by time, a signed contract, stock out and back, an exchange, a repair, a purchase. The one test with a hire, a repair and a sale together (`three-in-one`) is installed by us, not set up by an owner.
- **Missing:** one company, set up only by its owner's clicks, that goes the whole way; and a trade nobody built for.
- **Slice:** two journeys on the deployed sign-in, identity and worker processes, from a blank company, in Chromium.

## Answer
1. **Both businesses work from a blank company to balanced books, by clicking.** The hire: 1,000.00 is ready to bill the moment 28 days is the cheapest price, while the machine is out, and a person presses; then 400.00; stock 24,037.00. The appliance job: 300.00 billed, 60.00 of parts.
2. **What a hire shop would miss most:** a machine in check or repair can be hired out, and nothing says so. For an owner who signs in there is no way to set that up. It works today only when we install it (GREEN-TAG-1).
3. **What a repair shop would miss most:** a warranty line at 0.00 does not reach the invoice by itself; a visit cannot name its job; a job has no field for a diagnosis; its quote cannot be signed.
4. **A trap for an owner who works alone:** "Opening a record needs an approval" locks their own jobs. The way out exists and neither the refusal nor the form for a new record names it: in "Approval of a move", choose the role Admin, which nobody holds.
5. **The price signed and the price charged are typed apart, and nothing compares them.** The three prices on the paper are typed on the quote; those that are billed are published apart. A slip bills something else than what was signed. The journey checks that the paper is a PDF; it does not read the prices on it.
6. **An owner who sets up fast is stopped** by the sign-in service's 30 requests in 15 minutes: signing in, six approvals and one customer's access are 36. The journey waits, as a person must.

**Set-up, counted at the browser:** rental 165 clicks, 101 fields and 14 minutes of waiting; appliance repair 156, 88 and 12 minutes. A person adds their own reading and typing. Nearly all of the wait is the staff worker preparing each design (70 to 150 s).

## Files
- `test/postgres/whole-shop-rental.test.ts`, `whole-shop-appliance.test.ts`: the journeys. `test/helpers/whole-shops.ts`: what each owner clicks on Customize. `whole-shops-run.ts`: the run, the count, stock and books as shown.
- `test/helpers/owner-clicks-contract.ts`: `visitCompany` takes any other form, and tells the count of each finished step. What its other journeys do is unchanged.
- Regenerated: `package.json`, `scripts/run-matrix.sh`, `ci.yml` (shards 454 and 455, given at the join).

## Not done by a person
The hosting company's two steps (install, invitation); passkeys (a virtual device); the virus scanner's stand-in; home and saved addresses are opened by address. The Staff page is opened by address too, and two ids, the owner's Staff ID and their contact's record ID, are copied by hand into two fields. **The clock of the hire** (`hireClock`): the database's clock is set ahead to days 14, 15, 20 and 32 for bookings and charges, and with them "today" in 16 ledger functions, among them the guard that refuses a document dated ahead and the trial balance. So the invoices are issued, and the balanced books are read, with the books' day 32 days ahead. Stock is recorded on the real day: stock dates over a 33-day hire are not proven, nor is the default date of an invoice (the test types it). The appliance shop moves no clock.

## Decisions
- The check of a machine is a clocked note on its repair. A record type of the owner's own, "Unit checks" with a yes or no for each question, was made and used in an earlier run of this journey (18 clicks, 6 entries, 129 s more); it is left out because the file would pass the time limit of one shard. The limit is untouched.
- Supplier bills are not in either journey: what was bought stays owed under "Accrued liabilities".
- Two sentences say TODAY MISSING in the tests: the machine in repair that is offered, and the warranty line left out. Each turns red with its cure.
- A missing part is written down, not built.

## Controls (`test/evidence/WHOLE-SHOPS-1.expected-red.json`)
`ws1-hire-billed-too-soon` and `ws1-job-billed-wrong-amount` (money), `ws1-exchange-stock-one-way` (stock: the database refuses such an exchange whole; it does not show that a wrong stock figure turns the journey red), `ws1-unagreed-quote-billed` (who may be billed), and `ws1-billed-amount-not-taken-off`, added at the join (the 1,000.00 taken off the last invoice; its run is in BATCH-269's record). The first four were each run by hand in a worktree of its own: the entry applied, its journey run, the declared text read, the file put back and compared with git. All four are red for the declared reason. The restored half is the plain green run of the same two files; the runner itself (`expected-red run`) was not used, because it runs each journey twice.

## Gates
- PostgreSQL 16 (en_US.UTF-8), Chromium, Node 22.22.2: `whole-shop-rental` 1 of 1 (1,141 s), `whole-shop-appliance` 1 of 1 (1,008 s), each with another journey beside it; `returned-unit-repair` 1 of 1; `owner-clicks-contract-stock` 1 of 1 (it uses the changed `visitCompany`).
- `tsc` 0 errors; eslint and prettier on touched files; `regen-shared --check` current; `pack-postgres-shards --check`; `expected-red validate` OK; unit `pack-postgres-shards` 15 of 15; architecture `ci-tiers`, `expected-red-live-target`, `repository-hygiene`, `test-reachability` 66 of 67: "matrix lock and legacy-process waits" needs a real Docker, red in earlier lanes too.
- **Time, for the integrator:** the hire journey cannot end sooner than about 15 minutes after its owner signs in, because it waits for the sign-in service. This machine needs twice the recorded seconds (`returned-unit-repair` 428 s, recorded 205 s), so its tag says 1,040 s, reckoned and not measured on GitHub; the limit for one file is 1,068 s.
- Not verified: hosted CI, the full matrix, a narrow screen, ordinary staff in either shop (the owner does everything), any sending.

## Test it yourself
1. In a blank company, Customize, "New record with a booked period": stages, "Admin" as approver, stock, a document to sign, the exchange box. Then "Price rule" with a day, a week and a 28-day price.
2. Hire a machine out at 100.00, 400.00 and 1,000.00. On day 15 "Ready to bill" is empty; once the 16th day begins it says 1,000.00.
3. Open a repair for a machine and press "Hold" on a contract: the machine is offered, without a word. That is the gap.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/whole-shop-appliance.test.ts` (about 17 minutes).
