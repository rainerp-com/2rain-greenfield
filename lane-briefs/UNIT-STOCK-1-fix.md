You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/UNIT-STOCK-1 (git switch packet/UNIT-STOCK-1; tip 678ffe035 or later), and FIRST merge origin/packet/BATCH-250 into it (it holds main with batch 249, 250A, 250B, FIELD-ID-CHOICE-1, TIME-ZONE-DATA-1), following the joining section of the review below; push that join as its own commit. If packet/BATCH-250 moves later, merge it again once before your final gates. Never push to packet/BATCH-250. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: UNIT-STOCK-1, slice 1, fix round 1. Stock and posting: Critical. The review below (REVISE) is binding and written for you. The original brief with the design ruling (K1, amendments A to D) is lane-briefs/UNIT-STOCK-1.md on this branch; it still binds.
DO, in this order: the join; item 1 exactly as "Fix expected" says (a transfer with neither a legacy grant nor a custody grant must still answer NULL), with its PostgreSQL test in a company NOT enrolled in stock accounting, its control, and the three older controls re-pointed and run red then restored; item 2 with one compile test per verb; from section 3 fix the cheap ones now: the 40001 retry mapping, the sub-millisecond time, the location check in currentUnit, the out-line comparison in inventory_custody_movements, and refusing at publish the removal of a stock link while a linked unit is out (if that needs more than about 60 lines, give the true sentence instead and list the refusal as a follow-up). Answer every other line of section 3 in the record in one line each, naming the slice 2 traps as slice 2 requirements.
Section 4: make the "transfer without its booking event" test genuine and add its control; split unit-stock-company so each equality is proven.
A deadlock (40P01) in any run is a STOP. Add a concurrency test for the item-is-bookable Hold case the review names; if it can deadlock, order the item with the endpoints.
Replace the leftover CONTROLS_PENDING and GATES_PENDING lines with what really ran.
Migration: one file only, the next free number after the join (0219), provisional. No new or wider grant. Record: a short "Fix round 1" section, within 80 lines.

===== REVIEW UNIT-STOCK-1 =====
VERDICT: REVISE 678ffe0358af6c03b587e9beb74c3c6fcaf0a67a

Independent Critical read of UNIT-STOCK-1 slice 1 (base 8a690eff1; code read at cb95d45f1; the later commit 678ffe035 only gives the test file its own shard, and no suite is dropped).
Method: reading only. No test, build or database was run, so the defect below is proven from the code, not reproduced.
Two things to fix: one serious defect (1) and one narrow silent one (2). The core (one transaction, once per booking and phase, return from the stored hand-over) read sound.
On the framing: it points at stock and booking disagreeing, and the only silent path found there is item 2, which needs an unusual definition. The serious defect is in the clause "change how any EXISTING path behaves", in a SQL function the ruling and the record never name.

## 1. MUST FIX: the first hand-over in a company permanently blocks every valued stock document in that company

Where
- `north_star_internal.inventory_book_history(op,c,r)`, latest body `db/migrations/0166_document_stock_receive.sql:182`. Migration 0215 does not replace it.
- 0215 lines 266-280 (`inventory_finish_document`) writes the new facts that break it.
- Reader: `packages/postgres-provider/src/document-stock-cost-inputs.ts:115-125` (`WHERE book IS NOT NULL`, then `if (!snapshot) return unavailable()`). Called at review (`document-stock-executor.ts`) and inside `#post` (`inventory-posting-service.ts`).

Why
- The function aggregates EVERY movement fact of the company. Effects `receive`, `issue` and `return` are checked against the document grant. Everything else falls to `ELSE legacy.grant_id IS NULL OR ...`.
- Until now `transferOut`/`transferIn` facts came only from `stock_finish_legacy`, which writes `inventory_legacy_posts`. The kernel's unit transfer calls `inventory_finish_document` instead, so its facts have a document grant and no legacy row.
- `legacy.grant_id IS NULL` is true, `bool_or` is true, the answer is NULL, the reader says "unavailable".
- It affects every item and every later release. Facts are immutable, so it never clears.
- Only companies NOT enrolled in stock accounting are exposed: an enrolled company refuses the hand-over. The new test must use a non-enrolled company.
- Same-class sweep: every SQL function that reads `inventory_legacy_posts` or `inventory_legacy_grants` was listed. The others are `stock_finish_legacy`, `stock_attest_legacy`, `stock_legacy_receipt` (they serve the legacy route itself) and `stock_books_receive`, `stock_movement_complete` (they need the company enrolled). Only this one breaks.

Scenario
1. A company uses Customize "Take from stock" / "Put back" with cost (`documentStock/v3`, `movingAverage`; `packages/customization/src/apply/line-stock.ts:857`), or receives at actual cost (`documentStock/v5`).
2. Someone hands over one stock-linked unit. It succeeds with no warning.
3. From then on every costed take, put back or actual-cost receive in that company is refused as unavailable, for all items, including put-backs of takes made before the hand-over.

Fix expected
- Replace `inventory_book_history` whole in this packet's migration, copied from 0166, with one added branch before the `ELSE`: for `m.effect IN ('transferIn','transferOut') AND a.reviewed ? 'custody'`, the row is bad when `a.operation_id`, `source_entity_id`, `source_record_id` or `source_revision` differ from the fact, or `m.disposition<>'quantityOnly'`, or `inventory_cost_matches(a,m) IS DISTINCT FROM true` (read: it already accepts a quantity-only fact with no plan, no digest and no component).
- Leave the legacy branch exactly as it is. A transfer with neither a legacy grant nor a custody grant must still make the answer NULL.
- The fact value stays JSON null (`quantityOnly`). From reading, `replayInventoryValue` treats the two transfer lines as neutral; prove it with the test below.
- Keep SECURITY DEFINER, `search_path=pg_catalog,pg_temp`, and the existing grant to `north_star_module_runtime`.
- Regenerate `db/schema.snapshot.json`. Three existing controls mutate this function in the 0166 file and would stop working silently once it is replaced: `document-books-setup` (BUILDER-ISSUE-BOOKS-1), `stock-setup-release-key` (STOCK-ACCOUNT-SETUP-1), `receipt-books-route` (X9-RECEIVE-BOOKS-1). Re-point all three at the new copy, mutations unchanged.
- PostgreSQL test: in a company with a costed receipt, hand over a unit, then do a `movingAverage` issue and its return for (a) the unit's own item and (b) another item; repeat after the unit's return. Costs must equal those of the same sequence without the hand-over. Also return an issue made before the hand-over.
- Expected-red control: remove the new branch; that test must go red on the refusal.
- Add the function to the UNIT-STOCK-1 row in `docs/architecture/posting-kernel-guarantees.md`.

## 2. MUST FIX (narrow): a second role can put a stock unit "in use" without moving its stock

- Where: `packages/canonical-model/src/document-posting.ts:676-687`. "Every role that hands this unit over moves its stock" looks only at `start`. The refusals at 656-666 cover only the linked slot. In SQL, `booking_stock_paired` (0215:57) looks up the link by the event's slot, finds none for another role, and lets it commit.
- Scenario: the unit type has the linked role, and a second tracked role with `recordExisting` (import) and `return` but no `start`. Importing an existing booking as in use on the second role commits: the unit is out, its stock still shows at the yard, nothing is said. `correctActuals` (no-show to in use) and `swap` on such a role are the same hole.
- Fix: refuse, on any other role whose resource is this unit type, every operation that can put the unit in use without stock (`start`, `recordExisting`, `swap`, `correctActuals`), with a sentence. Add one compile test per verb.
- Found by reading; no first-party definition has this shape, and it alone would be low-likelihood.

## 3. Low issues (none silent at medium or above; fix cheap ones now, settle the rest before slice 2)

- Retry mapping: `40001 booking.endpointChanged` (raised by `booking_lock_endpoint_plans`) inside the kernel is not mapped to `booking.tryAgain`; `#moveUnitStock` (`booking-capability-executor.ts:877-882`) maps only the lock timeout and 40P01. Add 40001.
- Possible lock cycle: the transfer holds the owner row, then takes the item master (`assertPostingMasters`). A Hold with the same owner, where the item type is itself bookable, takes both in canonical height order. PostgreSQL would raise 40P01 and both roll back, so nothing is corrupted. No concurrency test covers it. Either order the item with the endpoints or record it as accepted.
- Release change between out and back that removes the stock link: the return takes the plain path, and the deferred check refuses it with "Use Hand over or Return on the booking", which is what the person did. The unit stays out until a release relinks it. Refuse the removal at publish while a linked unit is out, or give a true sentence.
- A stated time with sub-millisecond digits: `statedInstant` (`booking-capability-executor.ts:465`) truncates to milliseconds, the booking keeps microseconds, so the pairing refuses with a misleading message.
- `currentUnit` (`document-stock-custody.ts:202`) checks the item's company and archive state but not the locations'; `readDocumentStock` does check a company-owned location type. Shipped locations are tenant-wide, so this is defence in depth, but the block is generic: add the same check.
- `inventory_custody_movements` does not compare an out line's item and locations with the unit's own fields; only the TypeScript reader does.
- The confirmation does not show item, from or to, and the executor re-reads once if they changed after review. This follows the ruling (one confirmation, derived grant). Slice 2 must show from and to, and should bind them.
- Slice 2 trap: `stock_ship_relief` needs a `neutralTransfer` outcome for every transfer fact of an item. Unreachable today because enrolled companies refuse the hand-over; slice 2 must write that outcome or every later issue of the item is refused.
- Inherent to quantity-only custody: editing a unit's location without moving its stock makes the next hand-over draw from the new location, and a return goes to the old one. Say so in the record.
- `inventory_document_matches` now uses IS NOT DISTINCT FROM on the cost object; the table CHECK and `inventory_reviewed_movements` still cover the case it no longer refuses.
- Record: `CONTROLS_PENDING` and `GATES_PENDING` remain (lines 26, 29) while the status says "BUILT (gates green in lane)"; line 32 says no test covers an enrolled company, but one now does.

## 4. Controls and tests that do not prove what they name

- Not genuine: the "other half alone" part of `unit-stock-custody.test.ts:480` (a transfer without its booking event). The forged grant uses a random `invocation_id`, so `inventory_document_receipt` already refuses for a missing receipt. The custody and booking-event branch is not proven by any test or control. Keep a valid receipt and transaction, drop only the booking event, and add a control that removes that branch.
- `unit-stock-company` removes both company equalities at once, so it does not show that each matters.
- Genuine reds, but other layers still stop the harm, so they prove only the wording or the first refusal: `unit-stock-refused-booking`, `unit-stock-return-destination`, `unit-stock-replay`, `unit-stock-one-connection`. The record says so honestly.
- Genuine: `unit-stock-pairing`, `unit-stock-permission`, and `unit-stock-company` as a pair.
- Re-pointed older controls keep the same mutations. No weakened limit was found. The language-coverage decision (one obligation: `booking.stock` present on no first-party sample) is accurate and points at real tests.

## 5. Checked, no defect found

- Replaced functions against their latest previous bodies: `booking_apply` adds only the refusal of swap, changeQuantity, correctActuals and recordExisting on a linked slot; `inventory_reviewed_movements`, `inventory_finish_document` and `inventory_document_receipt` change as designed. Nothing dropped. DEFINER, search_path and TimeZone unchanged. New functions have a pinned search_path and are revoked from PUBLIC.
- READ COMMITTED, the trusted request id, and `booking_apply` running outside the module role. Lock timeout surfaces as try again. Policy epoch is taken after the booking locks.
- Doors: Task button; linked step, kit, exact set and class (refused at compile); import in the linked slot (refused); any writer of `booking_history` (deferred trigger).
- Undo and correction: the pairing check keys on entering or leaving `inUse`, not on the action's name, so any move (including no-show to in use) on the linked slot needs its stock half. `correctActuals` is refused there. A handed-over booking cannot be cancelled; it leaves only by Return.
- Worker: the timers move hold or confirmed bookings only, never into or out of `inUse`. AI: no separate caller of `booking_apply` exists; the callers are the booking executor, the kernel and the linked-step runner.
- Same-key retry, a changed item or location, a return after the unit's fields changed, and period close or a count in between.
- A company cannot enrol in stock accounting while a unit is out: `stock_enrol_company` refuses any company that already has movements.
- The block is generic; no industry words in runtime code.

## 6. Joining onto packet/BATCH-250 (read at eab3c87c6)

- SQL: none of 250's migrations (0215 `ledger_record_pl`; 0216 `staff_selected_grants`; 0217 `staff_narrow_role_holders`, `staff_release_terms`; 0218 `module_storage_read_*`, `staff_review_generation_released`) nor 250C (`staff_settle_failed_go_live`) redefines a function this packet redefines, nor `inventory_book_history`. TIME-ZONE-DATA-1 adds no migration there. Re-check 250C when it lands.
- Migration number: 0215 is taken. Take the next free number after 0218 and 250C. Then re-point this packet's own two SQL controls and the 12 older controls it moved (BOOKING-1 x3, BOOKING-SLOT-UI-3 x2, G19, RESOURCE-ALLOCATION-1, X20, X9-RECEIVE-1 x3, X9-S1B-KERNEL), the 0215 mentions in `inventory-posting-service.ts` and the guarantees page, and regenerate the snapshot.
- RESOURCE-ALLOCATION-1.expected-red.json is edited by both, for different controls (250 points one at 0216). Keep both edits.
- Reader rung: `STOCK_TRANSFER_OPERATION_READER = 141` collides with 250A's `PERMISSION_BY_NAME_OPERATION_READER = 141`, and 250's rung table throws on duplicates. Take the next free rung. In `document-posting-engines.ts` keep both floor pushes.
- Test shard: 678ffe035 took 171, which 250 already uses (170-179). Take 180 or later in `package.json`, `scripts/run-matrix.sh` and `ci.yml`; a silent merge would drop one suite.
- `CLASSIFIED` in the live-target test: base 1491, 250 has 1502, this packet 1493. Recount; the fix adds more.
- `inventory-posting-service.ts`: 250 changes only `translateInventoryPostingError` (a `costRecordUnavailable` reason). `storage.ts`: one exported constant. `semantic-operation-gateway.ts`: read-back authorization for non-capability operations. Keep both sides.
- Also shared: `repository-hygiene.test.ts`, `reader-rungs.ts`, `reachability-producers.ts`, `package.json`.
