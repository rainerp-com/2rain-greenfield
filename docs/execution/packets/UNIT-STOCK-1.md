# UNIT-STOCK-1 — handing over a unit that is also stock moves its stock, in one step (gap G12, slice 1)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/UNIT-STOCK-1` from `origin/packet/BATCH-249L` 8a690eff1, under ruling K1 (`claude/lane-briefs`). Critical: the posting kernel and one migration, `0215_unit_stock_custody.sql` (provisional: batch 250 also takes 0215-0217; it had to be contiguous here). Reader rung 141 (provisional). No table, role, permission, table grant or EXECUTE grant added.

## What exists, what was missing, what this slice builds
- Existed: a tracked booking's Hand over / Return (`booking_apply`) and the stock kernel's transfer (`#post`), each in its own transaction. A rented unit was a record, not stock.
- Built: a unit's record type may declare a stock operation (`documentStock/v6`, effect `transfer`): its item, where it sits, where it is when out, and the one tracked role whose Hand over and Return move it. The kernel applies the booking on its own connection and writes the pair of movements; both commit or neither does.
- Built: a deferred check in the database, so no other door (linked step, import, direct call) can commit a hand-over without its stock, or the stock without its hand-over.
- Not built (ruling: later slices): the Customize form and drafter, the signed-in owner journey, and retiring `G12-rental-not-stock`. **G12 stays open.** Today only an authored release can declare the link.

## Claims
1. A confirmed Hand over moves one base unit from the unit's location to its out location; the confirmed Return moves it back to where it left from, whatever the unit's fields say by then.
2. The same request twice, at once or later, is one pair of movements and one answer.
3. A unit already out is not handed over again, a unit not out is not returned, and a stock refusal leaves the booking confirmed and both grants unspent.
4. The person needs the stock operation's own permission as well as the hand-over permission.
5. Neither half commits alone, and a transfer of another company, unit or person never satisfies a booking.
6. Hand over against a Hold on the same unit, and against a stock count of the same item and location: 20 rounds each, no deadlock (PostgreSQL's own counter, so a hidden retry would show).
7. The compiler refuses, in words: a pool, a kit, set or class member, a second Hand over or Return, an unlinked role that can hand the same unit over, exchange, quantity change, use correction, import, and a linked step onto such a role. The booking engine refuses the four commands again.

8. A company enrolled in stock accounting is refused the hand-over whole, in words (tested), until slice 2 gives it a neutral transfer. The operator reconciliation reads the unit's transfers as consistent (tested).

## Ruling items checked (Reasoning 9)
`#post` runs READ COMMITTED (`booking_apply` raises otherwise, and it ran). The kernel sets `north_star.request_id`, and the call is outside the module role. A lock timeout is "try again" with both halves rolled back (tested by holding the unit's diary for 15 s). The booking takes the policy epoch after its rows, and the kernel takes it (a share lock) after the booking.

## Controls (`test/evidence/UNIT-STOCK-1.expected-red.json`)
`unit-stock-pairing`, `-refused-booking`, `-return-destination`, `-replay`, `-company`, `-permission`, `-one-connection` (ruling items a to g): 7/7 red, each restored green. Read them with one caution: the database's own checks stand behind the kernel's, so for (b), (c) and (g) the mutant does not commit the harm; it is refused later, with a message that does not help the person. (a), (e) and (f) show the harm itself, and (d) shows the retry losing its answer. Older controls re-pointed with the same mutation and all run red: 12 to 0215 (`booking-*`, `steward`, `swap-target-company`, `allocation-other-company-resource`, `document-receive-*`, `x9-terminal-source`) and `document-post-posted-unreachable` to its helper.

## Gates (lane, Node 22.22.2)
Typecheck 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; every expected-red manifest valid; language coverage decided (`decisions/UNIT-STOCK-1.json`); schema snapshot regenerated, fresh-tenant replay snapshot regenerated unchanged.
Unit, compiler and architecture: all 311 files run. Six tests fail, the same six as on the base commit (they need a real Docker or a non-root user). Two compile-time budget files failed while the machine was overloaded and pass alone (12/12). `unit-stock-compile` 6/6.
PostgreSQL (sandbox, fake docker), 12 files, 169/169: `unit-stock-custody` 14/14 (285 to 447 s), `document-stock-issue` 13, `document-stock-return` 10, `document-stock-valued` 2, `booking-commitments` 41, `booking-class-reservation` 35, `booking-slot-tracked` 2, `booking-start-guard` 4, `linked-step` 14, `linked-step-return` 7, `inventory-stock-count` 15, `inventory-stock-counts` 12.

## Not verified
Full CI. Any screen: nothing in this slice is reachable by clicking. A lineage upgrade of a live release that adds or removes the link (only a fresh install of the linked release was run). The unit rule for an owner whose negative-stock setting allows negatives: the hand-over then follows that setting.

## Test it yourself
```
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/unit-stock-custody.test.ts
node --import tsx --test test/unit/unit-stock-compile.test.ts
```
In plain terms: the first test puts one unit in stock in a yard, books it, hands it over and reads the stock: yard 0, out 1. It moves the unit's record to another yard while it is out, takes it back, and reads yard 1, out 0. There is nothing to click yet; the form is slice 2.

## Decisions (one line each)
1. The link is found in SQL from the release that wrote the booking event, not from a stamp on the event: a stamp could be forgotten, this cannot. (The ruling said stamp.)
2. The booking step has no entry in the kernel's coverage ledger: that ledger only accepts module tables this posting wrote, and a booking writes none. The deferred check is its witness instead. (The ruling said register it.)
3. Four more objects changed than the ruling listed: `inventory_reviewed_movements` (where the comparison lives), `inventory_document_receipt` (it required a state change of the source record), `inventory_document_terminal_source` (now exempts transfers) and its new twin, one per booking and phase.
4. A hand-over with no stated time moves stock at the instant it is recorded, sampled under the locks; a stated time is used exactly.
5. A return carries the revision the unit had when it left, so it depends only on the stored hand-over; it works when the item or location was archived since.
6. A unit that went out before its role was linked returns normally and moves no stock.
7. A unit's own links are not "frozen" as a posted document's are: the unit is never a posted document. `documentPostingDeclarationProblem` had its state checks lifted into a helper, unchanged, because a transfer has no state; older controls follow the code they mutate.
8. `booking.tryAgain` had no sentence for people; it has one now, with four new ones for stock.

## Follow-ups
Slice 2: Customize field, drafter parity, owner journey, valuation control, G12 retired; it must also decide hand-overs in a company with stock accounting on (a neutral transfer, as an ordinary transfer is). Slice 3: pools and partial returns. Slice 4: a linked step that carries a stock hand-over (design read first).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "UNIT-STOCK-1", "base": "8a690eff148c7e27dee5ed241e3f23f01d728a65", "head": "8e80b3a67bbe2b9aef8c3fcbf365d4a315461635", "changedPaths": [".github/workflows/ci.yml", "db/migrations/0215_unit_stock_custody.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/execution/packets/UNIT-STOCK-1.md", "package.json", "packages/canonical-model/src/booking-binding-schema.ts", "packages/canonical-model/src/booking.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/document-posting-schema.ts", "packages/canonical-model/src/document-posting.ts", "packages/canonical-model/src/engine-transition-moves.ts", "packages/canonical-model/src/inventory-document-posting.ts", "packages/canonical-model/src/linked-step.ts", "packages/canonical-model/src/posted-amounts.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/document-posting-admission.ts", "packages/compiler/src/document-stock-dependencies.ts", "packages/compiler/src/storage.ts", "packages/compiler/src/workflows.ts", "packages/customization/src/published-stock-access.ts", "packages/postgres-provider/src/booking-capability-executor.ts", "packages/postgres-provider/src/document-stock-custody.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-reconciliation-service.ts", "packages/runtime/src/refusal-sentences.ts", "packages/runtime/src/semantic-operation-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-1.expected-red.json", "test/evidence/BOOKING-SLOT-UI-3.expected-red.json", "test/evidence/DOCUMENT-POSTING-s1.expected-red.json", "test/evidence/G19-CLASS-RESERVATION.expected-red.json", "test/evidence/RESOURCE-ALLOCATION-1.expected-red.json", "test/evidence/UNIT-STOCK-1.expected-red.json", "test/evidence/X20-RESOURCE-BLOCKED.expected-red.json", "test/evidence/X9-RECEIVE-1.expected-red.json", "test/evidence/X9-S1B-KERNEL.expected-red.json", "test/fixtures/g2/language-conformance/decisions/UNIT-STOCK-1.json", "test/helpers/reachability-producers.ts", "test/helpers/unit-stock-fixture.ts", "test/postgres/unit-stock-custody.test.ts", "test/unit/unit-stock-compile.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/inventory-posting-service.ts", "name": "postUnitTransfer"}, {"path": "packages/postgres-provider/src/inventory-posting-service.ts", "name": "applyUnitBooking"}, {"path": "packages/postgres-provider/src/document-stock-custody.ts", "name": "readCustodyImage"}, {"path": "packages/canonical-model/src/document-posting.ts", "name": "stockTransferProblem"}, {"path": "db/migrations/0215_unit_stock_custody.sql", "name": "booking_stock_paired"}, {"path": "db/migrations/0215_unit_stock_custody.sql", "name": "inventory_custody_movements"}]}
```
