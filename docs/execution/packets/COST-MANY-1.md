# COST-MANY-1 — Any number of record types collect cost, each cost on one record, and a record shows the figures of those linked to it

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51229724316
Branch `packet/COST-MANY-1` from `packet/BATCH-253`, then merged `claude/older-controls-254`, `packet/REPAIR-EDGES-1` (3e4c1a27d), `packet/THREE-IN-ONE-1` (2c352ce08, which holds RATE-CARD-1) and `packet/BATCH-254` (165de04eb), as ruled. By this packet no migration, permission, role, grant, reader rung, limit or dependency changed; no workflow dispatched. Shard numbers are provisional; the repository's packer placed them.

## Start: what exists, what was missing, the slice
- **Exists:** `costObjects` in the language is a list of up to 64 types (`schemas.ts`). The compiler, the ledger writer, stock postings, bill lines and posting rules all accept any type in it. A ledger line holds at most one cost object, and nothing rewrites it.
- **Why it was one per company:** Customize only. The single way into the list was `declareJournalCostObject`, which binds the one manual journal, and that journal names one type. Once Jobs had it, every other type was refused ("Only one record type can"). Neither the schema, the posting nor the page held the limit.
- **Exists (R4):** REPAIR-EDGES-1's reader of what was invoiced from a record.
- **Missing:** a way in without the journal; the difference between invoiced and cost; a record that shows the figures of the records linked to it.
- **Slice:** the same change kind, with its three journal choices left out; one reader over the person's own queries; one table on the page.

## What was built
1. **Any type collects cost.** `declareJournalCostObject` with `entityId` alone marks the type. The first type still takes the journal, byte for byte as before; the next ones join without it. Offered in "New record with lines", in the boxes for an existing type, on the Customize screen ("Costs on a record type") and to the AI drafter. The review says "No cost already posted to another record moves."
2. **Invoiced less cost**, per currency, under the invoiced table. A currency that only has a cost keeps its row. When the cost is not shown to the person, no difference is worked out.
3. **With linked records:** where other cost-collecting types link to this one, a table shows one line for this record, one per linked type with how many records, and a last line that adds them. A linked cost stays on its own record and is not in the margin; a record with two links here counts once.
4. **What may not be read** is "Not shown", and so is every sum it would be part of. A type the person may not open is said to be left out, the same whether or not any record links here.
5. A page of a type with fields only now shows the invoiced part too; before, only pages with lines or actions did.

## Review round 1 (REVISE b57007b49): what it found, what changed
- **B1, the total looked complete when it was not.** Beside the table the page now always says, per linked type, "counts only records whose <link name> names this record", and that a record that only books this one, names it on a line or links to a linked record is not counted. It names every type left out, with the reason, read from the release: does not collect cost; the record's own type; reached only through a linked record; books this record but has no link to it. While one is left out, the last line reads "Together, of the records counted here".
- **Bookings.** Where a linked type can book this record, its records that do not link here are asked for their bookings, by the person's own bookings read: "1 booking of this record names no such link", also when the record names another unit. No number, and no plain "Together", when the person may not read bookings or more than 50 records of the type do not link here.
- "Rented unit" is required in the test company, so its ordinary case reads a plain "Together". `cost-many-left-out` keeps it optional and empty.
- **F1** split in two files: 165 s and 200 s alone in the sandbox then (now: Gates). The rental half waits for a booked minute on a real clock, so it can take about 15 s more. To fit, its configuration leaves out the quote's approval (`three-in-one-rental` proves it) and its job is not billed. **F2** put backs waiting to post are said for linked records. **F3** the Customize form says that this change alone cannot be sent for review and with what it can; R5 says "set up by us". **F4, F5, N2** worded. **N3** a line table cannot collect costs. **T1** 50 and 51 linked records are tested.
- **N1** measured: 50 linked records, with nothing posted on them, take about 1.1 s to read.

## Review round 2 (REVISE 9b3e9487d): what it found, what changed
- **B1, the rest.** A type reached only through a linked record is now named also when something in the release bills it (`billedTo`), not only when it collects cost. A type whose LINES name a linked record is named by its own name. A type that neither collects cost nor is billed holds no figure and is not named.
- **A plain "Together" in an ordinary rental company.** An ended booking no longer takes it away when its record names another unit: it is counted there, and the page says "Records that name another record of Fleet units are counted there." The stored link is read with the person's own read of that record, and only when such a booking exists. A live booking of this unit is still said; an empty link keeps the strict treatment. When a booking stays unknown, the page now says "some bookings could not be checked".
- **`tio-rental-billed-agreed-time`:** the journeys book with the very end the quote was given (`twoDays`), so the two ends cannot fall in different minutes.
- **Join:** a started hour is 25.00 and the fee 25.00, so the rental half reads 50.00 billed, 47.50 for the rental, together 50.00 less 10.00 = 40.00. The review said the new "Rental clerk" role stays in the costs configuration; it cannot: the role holds "Approve Agree", and that configuration has no approval. It is left out with the approver.
- **Two tests the join broke, repaired:** `tio-return-wrong-cost` lost its text to batch 254's part return and is re-pointed; the sale journey reads "10 EA left to take".
- **Listed, not changed:** N2 an archived order that does not link here leaves the answer uncertain; N3 the reasons say "they link" also when no such record exists; N4 a posting rule's type is called left out though its cost is in the first line. A link to a LINE of a linked record is covered by the standing sentence only.

## Proof
- `cost-many` (service and served pages): two types collect cost, 15.00 and 2.50; the unit shows both, together 70.00 invoiced, 17.50 cost, 52.50; looking adds no entry, movement or denied read. Then a put back waits, and a type without cost joins: both are said.
- `cost-many-left-out` (service): all four reasons, a billed type and one that names a let on its lines, a type without figures not named, bookings with an empty link, with another unit's link, cancelled, out, returned and unreadable; 50 and 51 records.
- `three-in-one-profit` (clicked): job 45.00 less 7.50 = 37.50, on the job and on its unit. `three-in-one-profit-rental` (clicked): rental 50.00 less 2.50 = 47.50; the unit shows it beside the cost of its repair (7.50, not billed there), a plain "Together" of 50.00 less 10.00 = 40.00; cost of sales is 10.00.
- `cost-many-fleet` (service, new): three rentals of unit A ended, unit B reads a plain "Together"; then a live, a returned and an empty-link booking of B.

## Controls (`test/evidence/COST-MANY-1.expected-red.json`, each run red and restored here)
Before: `cost-many-linked-twice`, `cost-many-journal-moved`, `cost-many-withheld-as-nothing`, `cost-many-unread-type-forgotten`, `cost-many-words-withheld-as-zero`. Round 1: `cost-many-left-out-in-silence`, `cost-many-together-reads-complete`, `cost-many-rule-not-said`, `cost-many-booking-not-counted`, `cost-many-ended-booking-called-none`, `cost-many-first-fifty-added-up`. Round 2: `cost-many-billed-chain-in-silence`, `cost-many-line-chain-in-silence`, `cost-many-live-booking-counted-there`; `cost-many-booking-not-counted` and `cost-many-ended-booking-called-none` re-pointed to the changed lines.

## Gates (round 2, on the joined tree; sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL, every file green: `cost-many` (199 s), `cost-many-left-out` (155 s), `cost-many-fleet` (132 s), `record-invoiced`, `staff-record-additions`, `rate-card` (18 tests), and ten of the eleven three-in-one journeys; the eleventh, `-goods-back`, ran green as the restored side of its control.
- **Slower than round 1 asked:** `three-in-one-profit-rental` takes 260 s and `three-in-one-profit` 219 s alone (limit 300; round 1 asked for 200). About 145 s of each is compiling and installing the application, which grew with the two joins; splitting again would not help. Database 126 MB.
- All fourteen controls red for the declared reason and restored; so are `tio-rental-billed-agreed-time` and `tio-return-wrong-cost`. expected-red validate OK (5206 entries).
- Unit core 1050 and 982 green; the third part 1157 of 1158, its one red (shards not packed after the join) fixed and that file run again, 14 of 14. Architecture 398 of 404: four reds need `docker ps`; two (`cannot record its lease`) fail the same on batch 254 alone, because this sandbox runs as root.
- `tsc` 0 errors; the production build 0 errors; eslint and prettier clean; `regen-shared --check` current.
- **Not verified:** full CI and hosted times; `owner-clicks-*`; the compiler, walkthrough and compile-perf suites; browser spec suites; the Customize form and the page at a narrow width in a browser; a booking taken from a class of units (said to be not known, by reading only); a second company; the reading time with 50 records that hold posted costs, or 50 that do not link here.

## Listed, not built
- **Finding rentals by their booking** needs a new SQL read, so a migration and an EXECUTE grant to the ERP's login; this brief allows neither. With it, ended bookings and more than 50 other rentals could be counted too. Until then a unit reads "of the records counted here" once more than 50 other rentals exist.
- **Manual journals** still name one record type only.
- **Sending it for review:** marking an existing type that already takes stock changes no storage, and a review of such a change alone is refused today (the box says "Tick it together with another choice"). A type without lines, such as the unit, is marked on the Customize screen or by its drafter, not by a box in the signed-in Builder.
- More than 50 linked records of one type are said to be too many and nothing is added up. A unit let every week reaches that in a year; adding them in SQL is the next step.
- The cost of recorded time is not in these figures (it is not posted); invoiced time is, since HOURS-TO-BILL-1 (worded by BATCH-256); the job's own Labour lines still show it. Credit notes are not taken off.

## For the owner: should the margin itself include what was invoiced?
- **A. As now:** the margin is what is posted to the record; invoiced and the difference stand beside it.
- **B.** Billed lines also post their revenue to the record they came from. The margin and the difference then agree, for invoices from that day on. This changes what the books store, so it was not done here.

## Test it yourself
1. `export PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`, PostgreSQL as in the lane brief.
2. `node --import tsx --test test/postgres/cost-many.test.ts` and `test/postgres/cost-many-left-out.test.ts` and `cost-many-fleet` (2 to 3 minutes each), then `three-in-one-profit` and `three-in-one-profit-rental` (4 to 5 minutes each).
3. In the ERP: make two record types with *Record the cost of taken stock on each record*. Take stock on one record of each: each page shows its own *Profit and loss*, and the other's does not change.

## Decisions
- The claim below covers round 2, from the join on; round 1's is in this file at 9b3e9487d.
- Widened the existing change kind instead of adding one. Its name still says "journal".
- Two unit tests that asserted the old limit now assert the new behaviour; `three-in-one-setup` test R5 likewise. The extra three-in-one configuration is opt-in (`costs: true`), so the five older journeys run as before.
- "Records that name another record of <type>", not "another <type>": type names are plural. Small edits in shared files: `surface-runtime.ts`, `component-registry.ts`, `customize-screen.ts`, both composition roots.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "COST-MANY-1", "base": "c79c522d21442c962e4306450afa1c6fe39fd8e9", "head": "6f5db6926811ae45d46d1e86fb5ea675dd862a26", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/record-invoiced.ts", "packages/canonical-model/src/record-linked-figures.ts", "packages/postgres-provider/src/record-invoiced-read.ts", "packages/postgres-provider/src/record-linked-figures-read.ts", "test/evidence/COST-MANY-1.expected-red.json", "test/evidence/THREE-IN-ONE-1.expected-red.json", "test/helpers/cost-many-world.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/cost-many-fleet.test.ts", "test/postgres/cost-many-left-out.test.ts", "test/postgres/cost-many.test.ts", "test/postgres/owner-clicks-rate-card.test.ts", "test/postgres/three-in-one-distribution.test.ts", "test/postgres/three-in-one-fleet.test.ts", "test/postgres/three-in-one-long-rates.test.ts", "test/postgres/three-in-one-one-unit.test.ts", "test/postgres/three-in-one-profit-rental.test.ts", "test/postgres/three-in-one-profit.test.ts", "test/postgres/three-in-one-rental.test.ts", "test/unit/record-invoiced-words.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/record-linked-figures-read.ts", "name": "linkingCostTypes"}, {"path": "packages/postgres-provider/src/record-invoiced-read.ts", "name": "billedTo"}, {"path": "apps/web/src/record-invoiced.ts", "name": "linkedFiguresWords"}]}
```
