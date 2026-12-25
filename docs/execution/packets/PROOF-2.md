# PROOF-2 — every scenario of hiring, making and repairing, run on a database

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51752988199
Branch `packet/PROOF-2` from `origin/main` 28e63b0b0. Tests and lists only: no product file, migration, reader, permission or dependency changes.

## Start
- **Exists:** PROOF-1 ran a part of the three files; batches 264 to 268 cured many faults it named.
- **Missing:** the scenarios it did not run, and whether the cures hold.
- **Slice:** one row for each of the 126 scenarios in `docs/execution/packets/PROOF-2-list.md`: passes, fails (expected and got) or cannot be set up (the refusal word for word).

## Round 2 (reviews/PROOF-2.md, REVISE at dca89dc4b)
Tests and lists only again. No expected amount was changed. The head of the list counts each scenario once: 42 whole, 38 with a gap, 32 wrong today, 13 cannot be set up, and 1 that differs by design, the owner has not been asked yet (HIRE S10: 425.00, the scenario says 450.00).
**At the join of batch 270** the pieces that cure them moved eight rows up: 46 whole, 42 with a gap, 28 wrong today, 9 cannot be set up, 1 by design. What stands below is the state before the join; the list is the newer one.
1. Now wrong today, each with a TODAY WRONG test: REPAIR S13 (214.00 billed beside an agreed 150.00, 364.00 owed), MAKE 31 (a section billed again, 3,200.00, after its only work order is cancelled), REPAIR S33 (0.00 before the other shop has billed, expected 120.00; no note of 12.00 less). HIRE S29 says that a lost pump stays in stock, 2/1 for 2/0; a stock write-off of its own is refused too (`INVENTORY_STOCK_BOOKED`). MAKE 2's 551.00 in cost of goods sold has a test of its own.
2. Run now, with the bill buttons really pressed: REPAIR S12 passes with a mark the owner adds; REPAIR S7, a job without a customer is not billed and costs 37.50.
3. The rows say what a person types and the program does not work out (HIRE S32, S33, REPAIR S14, S33, MAKE 1), and which parts were not run.
4. Smaller: HIRE S21 reads that the second job is done, REPAIR S27 reads the whole refusal of 5, MAKE 29 looked for "Ready to bill" (404 for sections), MAKE 17 has the word of MAKE 10, REPAIR S5 and S30 are quoted right (64.13).

## Outcome
1. **HIRE, 44:** most pass, also those batches 264 to 268 were to cure (prices by kind, a discount for one hire, corrections, down time, a stop of the rent, the price reached with percentages, prepared drafts, the driver's jobs). Wrong today:
   - **new:** a hand-over that was taken back ("it never happened") cannot be recorded again once the agreed hours are over; the refusal names the button that was just pressed (S23). Nothing is moved.
   - a lost pump that is written off stays in stock, and its hire cannot be closed (S29); a monthly price for time gives 940.00 for a July of 930.00 (S11).
2. **MAKE, 41:** the prices, the plan, percent billing and stock at cost hold to the cent. Wrong today, first the money:
   - labour never enters the cost of a finished unit: 326.50, expected 450.00 (2); a unit in the fleet stays in stock (2);
   - a deposit larger than the job, and a second one, are held (32); a job over the customer's limit is agreed (35);
   - with 3,200.00 billed, the work order is cancelled and the job is a quote again (38, 39); a job closes with a section at 40 % once a person calls it billed (37);
   - a section is billed again after its only work order is cancelled (31);
   - three sections billed in shares stand on three drafts (33); one press makes three empty work orders (11); free stock goes to nobody who waits (24); and 21, 22, 23, 27, 28, 30, 41.
3. **REPAIR, 41:** a job opened again is still never billed twice. Wrong today:
   - the real work is billed beside an agreed price (S13); another shop's work costs 0.00 until it has billed (S33);
   - no press adds or corrects a clocked entry (S2 c, d, S24); a clock starts on a finished job (S21);
   - a job is cancelled while its invoice stands (S36); Void asks nothing and always bills again (S38);
   - a line with 5 parts out is removed without a word (S30); an added part is not held (S26); S20, S32, S35.
4. **Cannot be set up by an owner:** tax (no page takes a tax code or a registration), numbers of an own record, two pumps on one hire, a kind of pump beside pumps by name, a rhythm of each customer, a link of 21 days, two clocks at a time.

## Files
- `test/postgres/proof2-hire-{money,stock,rhythm,sold}`, `proof2-make-{contract,build,plan,paper,staff}`, `proof2-repair-{records,hours,stock,clicks}`, `test/unit/proof2-refusals`, their helpers `test/helpers/proof2-*`.
- PROOF-1: `proof-world.ts` puts one more reader of "now" (`billing_quote_terms_for`) on the test's clock, without which a price by kind is never due there; two test names that were out of date. No expectation changed.

## Decisions
- One company per file and one more set of records per scenario, as PROOF-1.
- Corrections run in the week just passed: stock is never corrected at a moment to come, nor recorded more than 7 days back.
- S38 of HIRE is no fault: after a whole credit the page says to bill 270.00 by hand and which code to write on the line.
- S10 of HIRE keeps 425.00, by the reasoning of HIRE-RIGHT-1; it differs by design, the owner has not been asked yet, and it counts apart.

## Set up by the test, not by an owner
The clocks of bookings and of time. In MAKE and REPAIR: the changes compiled as the installed application, two staff rows so that a person can clock, the stock set-up right of the demo's manager, and in REPAIR S15 the tax codes and the tax account, which have no page. The demo records stock for its first company only, so REPAIR S41 compares books, invoice, jobs and holds, not stock.

## Controls (`test/evidence/PROOF-2.expected-red.json`)
Each run red for its declared reason and restored here, none on GitHub:
- `proof2-deposit-of-another-customer` (money): the security of one customer never pays another's invoice.
- `proof2-finish-undone-while-out` (stock): a finished unit that is out on hire is not taken out of stock by undoing its finish; the next test reads what that one left, so two fail.
- `proof2-role-reaches-any-company-record` (rights): a person reaches only what a role of theirs gives them, also by address.
Not every scenario has a control of its own. The share of a bill and the share of a finished unit are held by the controls of EVERY-LINKED-1 and MAKE-STOCK-1; each TODAY WRONG test is itself red once its cure is in.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8, the machine's Chromium)
- **New PostgreSQL files, 0 failed** (scenarios or parts, seconds here with two or three others beside): `proof2-hire-money` 7 (788), `-stock` 11 (854), `-rhythm` 4 (917), `-sold` 1 clicked (568); `proof2-make-contract` 18 (343), `-build` 16 (760), `-plan` 10 (364), `-paper` 2 (176), `-staff` 1 signed in (227); `proof2-repair-hours` 19 (744), `-stock` 10 (300), `-records` 11 (209), `-clicks` 3 clicked (325). One test in `-hours` changed its name after its green run.
- **Round 2, every file whose test or steps changed, run on its last text, 0 failed** (tests as Node counts them, the outer one too; three side by side): `proof-hire-stock` 21 (459), `proof2-hire-stock` 12 (548), `proof2-make-contract` 25 (279), `-build` 19 (649), `proof2-repair-hours` 23 (664), `-stock` 13 (226), `-clicks` 4 (274), `-records` 19 (155).
- **PROOF-1's files run again, 0 failed:** `proof-hire-price` 8, `-plans` 9, `-rules` 4, `-staff` 1, `-stock` 20, `proof-make-price` 11, `proof-repair-bill` 10, `proof-repair-money` 9. `proof-hire-rules` first ran out of its 15 minutes with three others beside it; with less it took 856 s, so its limit is close on a slow machine.
- `contract-sign-browser` 1 (S42). Unit: `proof-refusals` 3, `proof2-refusals` 3.
- Typecheck, eslint and prettier on the touched files, `regen-shared --check`, expected-red `validate`: green. Shards 356 to 368, one for each new file; this changes the generated lists of `.github/workflows/ci.yml`.
- Round 2 again: typecheck, eslint, prettier, `regen-shared --check`, `validate` (6,813 entries) and the unit files green; the control `proof2-finish-undone-while-out` red as declared (its file changed) and restored. The other two controls were not run again: their files did not change.
- Architecture, the whole folder: 423 of 429, in both rounds. Red only what this sandbox cannot do: four need a real Docker (three of `dependency-boundaries`, one of `repository-hygiene`), two of `test-lock-observability` fail for user root.

## Not verified
- Hosted CI and the full matrix. Nothing was sent to a real model.
- Parts of scenarios, each named in its row: HIRE S28 photos, S31 a pump in a check or in repair, S37 at the scenario's own 240.00, S42 beyond `contract-sign-browser`; MAKE 15 an extra without a price, 17 signature lines, 25 a kit, 29 the warning, 40 a pay rate; REPAIR S7 a merged customer, S19 the reading of the link, S32 the return to the supplier.
- Refusals written in a row without a test of their own: MAKE 12 (parts by section) and 13 (the next section named on the section itself). HIRE S5's days to pay and S42's drawn signature: looked for, not found.

## Test it yourself
1. Hand a unit over for a hire whose agreed end has passed, with its real time. Press "It never happened", then hand it over again with the same time: it is refused (S23).
2. Make a job of 10,000.00 and hold a deposit of 10,000.01 for it, then a second one: both are taken (MAKE 32).
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/proof2-hire-stock.test.ts` (14 minutes here, with other tests beside it).
