You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/UNIT-STOCK-1 (git switch packet/UNIT-STOCK-1; it holds the STOP record 900fbd2ba on top of batch 249). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: UNIT-STOCK-1. TOPIC: gap G12 — a bookable unit that is also stock. Stock and bookings: Critical.
Today a rented unit is a record, not stock: handing it over and taking it back moves no inventory, so the fleet never shows in stock on hand or the inventory value. Build the generic block: an owner-built bookable record type may be linked to a stocked item (a serial-like unit or a quantity of an item), so that the confirmed hand-over moves it out of an available location into an "out with customer" location, and the confirmed return moves it back, through the existing stock engine (no new posting path; stock value moves only if the owner turned on stock accounting, and then through the existing accounts). Booking policy stays per business (a quote never touches stock; see memory "Booking policy is per business"). A unit already out cannot be handed over again; a return of a unit not out is refused in words. Controls: a hand-over that moves no stock; a second hand-over of a unit already out; a return that lands in the wrong location; the inventory value missing the fleet. Extend BOOKING-SLOT and the document stock executor; reuse the linked-record hand-over block if it exists (grep linked record, hand-over, confirmed move). Other gap lanes: BILLING-MANY-1 (G10), OWNER-APPROVER-1 (G11).
Read test/helpers/combined-business-gaps.ts (the frozen gap list; your gap line must be retired there only when your test proves it, following that file's own rules) and the shards that seed it (grep test/ for combined-business). Other lanes in flight, stay out of their files: BATCH-250C (module storage, staff review worker settle, customization-service go-live), LABOUR-COST-2 (labour rates, cost object, ledger_record_pl, time entries), and the other two gap lanes named below. Migrations: next free number after your base's newest; provisional (batch 250 also takes 0215-0217). The proof must be an owner, signed in, by clicking or through the same Customize draft-review-publish path the AI drafter uses: no demo actor, fixture actor, operator or direct service call in the journey.

ROUND 2 (2026-12-21): the fork you would hit is RULED. The ruling below is binding and overrides the TOPIC paragraph where they differ: build its slice 1 only, and rewrite the STOP record to match what you built. No other lane may edit inventory-posting-service.ts while you run.

===== RULING =====
RULING: K1
(with four amendments the lane must follow; read at origin/packet/BATCH-249L 8a690eff1, read-only, nothing run)

## Reasoning

1. K2 (stock written in SQL inside the booking engine) stays rejected: it is a second posting path (kernel note row 1).
   K3 (two confirmations) stays rejected: between the two presses the unit is "out" but still counted on the shelf,
   which is the exact harm G12 names.
2. K1 is sound, and it is not a new idea in the kernel. `#post` already runs a non-stock step for owner-built
   documents in its own transaction (`transitionDocumentStock`, inventory-posting-service.ts ~2236: it flips the
   source record). For a bookable record the "flip" is the booking engine's Hand over / Return. So: no new kernel
   entry and no new family. Widen the existing `document_stock` family with a `transfer` effect whose transition
   is a booking apply instead of a state flip. That is the "better option" asked about, and it is K1 in a smaller shape.
3. Amendment A, order (deadlock). The lane proposed "write the transfer, then call booking_apply". Reverse it:
   stock locks -> request-key lock -> release check -> receipt replay -> `platform.booking_apply` -> re-read the unit
   under the row locks booking_apply now holds -> movements -> verify -> commit. Reason: booking_apply locks
   diary rows, then the owner and resource module rows FOR UPDATE (0056, 0141). A plain Hold on the same unit takes
   diary -> unit row. If the kernel touched the unit row (or the item master row, when the resource IS the item)
   before the diary, the two could wait on each other. Booking-first keeps the booking engine's own order intact.
   Stock locks first stays true everywhere: the only other takers (line holds via `lineStockHoldIdentities`,
   fulfilment F2) also take them before any row lock, and no booking function takes one. Not proven by a run here:
   the lane must prove it with real concurrent tests (item 7 of the brief).
4. Amendment B, every door. K1 as written only covers the Task button. `runLinkedSteps`, kit, exact-set, class and
   import (`recordExisting`) all reach booking_apply without the kernel, so a hand-over with no stock would still
   commit. Close it in SQL, order-free, on the existing precedent (`stock_movement_complete`, a deferred constraint
   trigger, 0104/0169): a hand-over or return on a stock-linked slot may not commit unless its transfer fact was
   written in the same transaction, and a custody transfer fact may not commit without its booking event.
5. Amendment C, grants and permission. One reviewed confirmation; two existing attestations written by the existing
   issuer login (`attest_booking_approval`, `inventory_attest_document`), the stock grant id derived from the
   verified one as `linkedStepKeys` already does. Each engine consumes its own grant in the one transaction, so any
   refusal rolls back both. No new grant kind, no new permission. Hand over must NOT silently start meaning "may move
   stock": the transfer is its own declared stock operation with its own permission, and the person needs both
   (same rule as LINKED-STEP R4 / `authorizeLinkedMove`).
6. Amendment D, the return. It is a fresh opposite transfer (the unit really was out in between), not an X9
   reversal. Its from/to and quantity come from the stored hand-over facts, never from the unit's current fields.
7. Checked in code: the booking functions write no module rows (only platform.booking_*), so the kernel's observed
   write set is unchanged; booking_apply has its own receipt replay keyed by request key, and both receipts commit
   together, so a retry returns the first result once; transfer facts (`transferIn`/`transferOut`,
   `neutralTransfer`) already exist (0104:56, 0169), so no new fact effect. The lane's "pinned to issue" was stale.
   A transfer inside one company moves no value, so no journal; the fleet stays in the inventory value by staying
   on hand at the "out" location.
8. Reusing the linked-step runner to carry the transfer: no. It runs inside record A's press after A's UPDATE holds
   a row, and LINKED-STEP §"Stock slips" says it never touches the kernel. Slice 1 refuses that combination at
   compile; amendment B refuses it at commit regardless. Carrying it later needs its own design read.
9. Not verified here (lane must check, STOP if false): `#post` runs READ COMMITTED (booking_apply raises otherwise);
   the kernel's trusted-identity settings include `north_star.request_id` and the call sits outside the module role;
   the kernel's `lock_timeout` now bounds booking locks (a timeout must surface as "try again", both rolled back);
   where the kernel and booking each take the policy-epoch lock.
10. No one-way door: no serial stock dimension (a unit is quantity 1 of its item at a location). Kernel-entering:
    run this lane alone in `inventory-posting-service.ts` (AGENTS.md §3).

## Brief for the build lane

1. Branch `packet/UNIT-STOCK-1` (continue it). Slice 1 only: the kernel path, the transfer effect, the compiled
   slot link, the SQL pairing. No Customize form, no drafter, no owner journey, no G12 retirement yet.
2. Schema (`packages/canonical-model/src/document-posting-schema.ts`): add `documentStock/v6`, `effect: 'transfer'`,
   `costing: 'quantityOnly'`, no `lines`, no `state`; header = the resource (unit) type; roles exactly `item`,
   `location` (where it sits when available), `outLocation`; `custody: { slotId, out: <Hand over op>, back: <Return op> }`.
   The booking operation's compiled binding gains `stock: { operationId }` naming that transfer operation.
3. Compile (`packages/compiler/src/document-posting-admission.ts`, `storage.ts`, `projections.ts`, the booking-slot
   compile): admit only a tracked slot of kind `unit` (quantity 1 base unit), same company, not a kit/exact-set/class
   member; refuse in words: a linked step whose target operation is stock-linked, and the slot's swap,
   changeQuantity, correctActuals and recordExisting operations (each would leave stock wrong).
4. Executor (`booking-capability-executor.ts`): for a stock-linked start/return, after the existing refusals and
   token verify, make the person's decision for the transfer operation too, attest both grants (stock grant id =
   uuidV5 of the verified id), then call the kernel instead of `withIdempotentTransaction`. Hand over reads item
   and both locations from the unit before BEGIN (for the lock identities); Return reads them from the stored facts.
5. Kernel (`inventory-posting-service.ts`, `document-stock.ts`): `document_stock` posting with role `transfer`
   (reuse the paired-movement planning `postTransfer` uses); in `#post`, for this binding only, call
   `platform.booking_apply` on the kernel's client at the point in Reasoning 3; a returned `{refused}` or raised
   `booking.*` must throw so everything rolls back; then re-read the unit and compare with the reviewed image;
   register the step in the coverage ledger as `transitionDocumentStock` is. Closed union, not a callback.
   Update `docs/architecture/posting-kernel-guarantees.md` in the same commit (one row, file stays under 60 lines).
6. Migration: next free number (0218 provisional; batch 250 holds 0215-0217). Replace whole, signatures unchanged:
   `platform.inventory_document_matches` and `inventory_finish_document` (admit the transfer pair, terminal source
   = one consumed grant per booking and phase), `north_star_internal.booking_apply` (stamp stock-linked events,
   refuse the four commands in item 3), and add the deferred pairing check of Reasoning 4. No table grant, no role
   grant, no EXECUTE grant added.
7. Tests, new file `test/postgres/unit-stock-custody.test.ts` on a compiled fixture release: hand-over moves 1
   from `location` to `outLocation`; return moves it back; same key twice = one pair; unit already out refuses in
   words with no movement; return of a unit not out refuses in words; stock refusal (unit not at `location`)
   leaves the booking confirmed and both grants unspent; person without the transfer permission is refused;
   raw `booking_apply` and a linked step on the slot cannot commit a hand-over; two concurrency runs (hand-over vs
   a Hold on the same unit; hand-over vs a stock count on the same item and location), 20 rounds each, no 40P01.
   Run `node scripts/regen-shared.mjs`.
8. Expected-red controls, `test/evidence/UNIT-STOCK-1.expected-red.json` (commit first; mutations keep every `$n`):
   (a) pairing check removed -> hand-over with no stock commits; (b) kernel ignores `{refused}` -> stock moves on a
   refused booking; (c) return destination read from the unit's current field -> lands in the wrong location;
   (d) receipt replay skipped -> second pair of movements; (e) company equality dropped -> crossed company;
   (f) transfer-permission decision skipped -> wider grant; (g) booking applied on a second connection -> stock
   refusal leaves the unit handed over.
9. STOP and report (do not work around) if: any Reasoning 9 item is false, a concurrency run shows 40P01, the
   pairing check cannot see the slot's stock link from SQL, or any step needs a new permission or grant kind.
10. Follow-up slices, not now: (2) Customize field + drafter parity + signed-in owner journey retiring
    `G12-rental-not-stock`, with the "inventory value missing the fleet" control on the valuation read;
    (3) pool-kind quantities and partial returns; (4) linked step carrying a stock-linked hand-over (design read first).
