You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 2 of 2 (green full run 50924081973, batch 250). Next: rentals, repair and distribution from the same generic blocks.
BASE: git fetch origin --tags; create your branch packet/UNIT-STOCK-2 from origin/packet/BATCH-251 (258e77415 or newer: all five pieces are merged there, but its integrator lane is still finishing the join conditions, so a gate may be red for a reason that is not yours: say so, do not fix it). Merge origin/packet/BATCH-251 again when its record docs/execution/packets/BATCH-251.md reads BUILT, and once before your final gates. Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



CONTROLS: run red and restored in the sandbox only the controls you add; list all by name, the orchestrator runs them on GitHub in parallel. PostgreSQL files need ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu.

YOUR ID: UNIT-STOCK-2. TOPIC: the owner links a bookable record to stock by clicking in Customize, so handing it over and taking it back moves stock, in a company with or without stock accounting. Slice 1 (engine) is merged in your base: docs/execution/packets/UNIT-STOCK-1.md, its "Slice 2 REQUIREMENTS" are binding. Critical: posting kernel, stock value. The design ruling and the reviews are at the end; do not reopen the ruling. Any bookable owner-built record can use it; rental is only the example, no industry words in runtime code.
BUILD:
 1. The Customize form and the AI drafter's same settings (parity): which field is the item, where it sits, where it is when out, and which tracked slot's Hand over and Return move it. Refusals in plain words, the ones the compiler already makes included.
 2. Requirement (i): in a company with stock accounting the hand-over is allowed and writes a `neutralTransfer` outcome for every unit transfer, so a later issue of the same item still works and its cost is right. Prove with money: receive at two costs, hand over, issue others, return, issue again; the value of stock never changes because of a hand-over or return, and the ledger gains no line.
 3. Requirement (ii): the confirmation shows item, from and to, and binds them: a change after review refuses, not a silent re-read.
 4. Requirement (iii): removing the link, or changing its fields, is refused at publish while a linked unit is out, naming a way out.
 5. One instant for the booking and the stock movement also when no time is stated (review note N4).
 6. The stock on hand and inventory value pages show a unit that is out at its out location and count it once.
 7. One owner-by-clicking journey from a blank company: make the link, receive a unit, book, hand over, see it out on the stock page, take it back. Same honesty rules as test/postgres/owner-clicks-purchase.test.ts. Then retire G12-rental-not-stock only if it is truly closed.
STOP and say why if the neutral outcome needs a change to how existing costs are computed, or if any step needs a new permission or grant.
Every silent harm (stock moved without the booking, value changed by a hand-over, a later issue refused or mis-costed, crossed company) gets an expected-red control.

===== RULING UNIT-STOCK-1 =====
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


===== REVIEW UNIT-STOCK-1 round 2 =====
Verdict: REVISE

UNIT-STOCK-1 slice 1, review round 2. Commit 6aece1ce3 against origin/packet/BATCH-250 fd8e749ff (merge base for the packet's own diff).
Method: reading only. No test, build or database ran. The one thing executed was `node -e` on `new Date(...)`, to see what it accepts.
One blocking defect, narrow, introduced by this fix round. The core (one transaction, both-or-neither, once per booking and phase, return from the stored hand-over) read sound, and every round 1 finding is otherwise closed.

## Blocking defects

### B1. On a stock-linked role, a badly written hand-over or return time is no longer refused; it is reinterpreted, and stock and booking are both dated wrong

Where
- `packages/postgres-provider/src/booking-capability-executor.ts:465-471` (`statedInstant`): `new Date(value)` then `toISOString()`.
- Same file `:590-591` (new in this round): `command = { ...command, effectiveAt: unitStock.subject.effectiveAt }`. The rewritten value now replaces what the person stated, before the attest and `booking_apply`.
- The check it defeats: `north_star_internal.booking_effective_instant`, `db/migrations/0059_booking_fulfilment.sql:215-217`. It requires a full date, a time and `Z` or an offset, and PostgreSQL then refuses a day that does not exist.
- Nothing earlier checks the value. `prepareAuthorization` checks argument NAMES only (`:492-505`), and the gateway has no value check for booking arguments.

Why it is new
- At 678ffe035 `statedInstant` fed only the stock half; `booking_apply` still got the raw text and refused it, which rolled back both. This round normalises the raw text first, so the database only ever sees a well-formed value.

What `new Date` accepts (run here, server zone America/Edmonton)
- `2026-12-20T23:30` (no zone) becomes `2026-12-21T06:30:00.000Z`: the SERVER's zone, not the company calendar's. On a UTC server it is 23:30 UTC.
- `2026-12-20` (date only) becomes midnight UTC.
- `2026-02-30T10:00Z` becomes 2 March 10:00Z.

Scenario
1. A linked role allows backdating. Company calendar America/Edmonton, server zone UTC.
2. An API caller confirms Hand over with `effectiveAt: "2026-12-20T18:00"` and a reason, meaning 18:00 local.
3. Before, and still today on every unlinked role: refused, `booking.invalidEffectiveTime`, nothing changed.
4. Now: accepted. The booking and the two immutable stock movements are dated 18:00 UTC, which is 11:00 local. For a time near midnight the business day changes too (`2026-12-20T00:30` lands on 19 December local), and with it the stock-as-of-date and the period the movement falls in. Both halves agree, so no pairing check sees it, and `correctActuals` is refused on a linked role, so the booking cannot be corrected.

Broken promise: the record, decision 4 ("a stated time is used exactly"), and fix round 1 ("cut to the millisecond for both halves").
Reach, honestly: no screen sends `effectiveAt` today (`packages/customization/src/booking-slot.ts:1364-1365`), so it takes a direct API caller. It is still a removed refusal on a stock date, and the fix is a few lines.

Fix expected
- Refuse with `booking.invalidEffectiveTime` unless the text matches the engine's own pattern (0059:215), and do not let JavaScript roll a non-existent day forward. Simplest: leave the text alone and only cut the fraction to three digits (`.123456Z` to `.123Z`), so the database still parses and judges the rest.
- Test on a linked role: no zone, date only, 30 February: each refused with that code, booking still confirmed, stock unmoved. Keep the two existing cases.
- One expected-red control that puts `new Date(value).toISOString()` back.

## 1. Round 1 findings

- Item 1 (`inventory_book_history`): closed. 0219:93-126 equals 0166's body plus exactly the one branch asked for, before the untouched `ELSE`. DEFINER, search_path and the grant are kept (CREATE OR REPLACE). The costs test compares the whole cost list with and without a hand-over, for the unit's own item and another, including a take made before it. Two controls: branch removed, and an unproven transfer treated as neutral.
- Item 2 (second role): closed. `document-posting.ts` now refuses start, recordExisting, swap and correctActuals on any other role of the unit type; one compile test per verb, one control.
- Section 3:
  - 40001 is mapped to try again, and `details.sqlstate` really is set for it (`inventory-posting-service.ts:11671-11676`).
  - Locations are checked in `currentUnit`. The out line is compared with the unit in SQL (`inventory_custody_declared`), once, at consumption; a sound choice, because a retry may follow an edit.
  - Removed link: a true sentence (`booking.stockLinkRemoved`), tested over a real second release. The refusal at publish is listed as a slice 2 requirement, which the brief allowed.
  - Sub-millisecond time: the original complaint is fixed, but see B1.
  - Bookable-item lock cycle: fixed for the case named, see N1 for one it does not cover.
- Section 4: closed. The missing-event test keeps the genuine receipt, audit document and movements, and shows the same spend passing with the event kept. The two company equalities are proven separately.
- Leftover markers are gone. The ruling is followed: one transaction, booking first, deferred refusal of either half alone. The two departures (link read from the release instead of a stamp; no coverage-ledger entry) are declared, and I agree with both.

## 2. Wrong states tried, none found except B1

- Same unit twice: `booking_open_unit`, plus `inventory_custody_terminal_source` (one consumed grant per booking and phase), plus a transaction ID derived from booking and phase.
- Retry or lost answer: both receipts commit together. A retry after an edit or after the return reads back its own posted movements (`readCustodyImage`).
- Two people at once: stock locks, then the diary; the second gets a stale revision.
- Cancel or void while out: refused by the engine. No show, then hand over: goes through the stock path.
- Return after the stock at the out place was issued or counted away: refused as negative stock, both halves unchanged. The unit stays "out" until stock is put back there. Honest, not wrong; if a company allows negative stock, the movement follows that setting (the record says so).
- Return to another place: always goes to where it left from; moving on is a separate transfer. Per ruling D.
- Several units: each is its own booking. Two units of one item at one place are serialised by the stock locks.
- Closed period: `enforcePeriodLock` runs after `booking_apply` in the same transaction, so a refusal rolls back both.
- Cost: `quantityOnly`, no plan, no component, no journal; a stock-accounting company is refused whole.
- Two companies: the unit's company, the owner's company and the grant's company must all be equal.

## 3. Other doors

- `booking_apply` has three callers: the executor, the kernel and the linked-step runner. The deferred trigger on `booking_history` covers all of them and any later writer. Linked steps are also refused at compile.
- The stock operation cannot be pressed alone (`document-stock.ts` refuses `custody`), and a consumed custody grant needs its booking event.
- An ordinary transfer, issue or count of the same ITEM can still move the unit's quantity: stock has no serial number. Inherent and declared.

## 4. Permissions

- Both rights are needed. The stock operation gets the boundary decision and its own permission in the owner's company, at the same policy epoch, and the kernel compares that epoch again under lock. Read rights on unit, item and location are asked again inside the transaction.
- No new table, role or EXECUTE grant. New functions are revoked from PUBLIC with a pinned search_path; only the trigger function is DEFINER. Nothing widens.

## 5. Non-blocking notes

- N1. A deadlock remains that neither the record nor claim 6 covers. The transfer now locks the owner record, then the item (custom owners sort before the item). Posting a "Take from stock" slip whose record holds stock locks the item (`assertPostingMasters`), then the same record FOR UPDATE (`planLineStockHoldRelief`, `line-stock-hold.ts:1416-1422`; the put-back at `:1126-1130` is the same). Same record, same item, DIFFERENT locations (so the stock locks do not serialise them), at the same moment: 40P01. PostgreSQL rolls one back whole, so nothing is wrong or half written; the hand-over says try again, the slip shows a storage error. It existed at 678ffe035 too. Add a race test, and either lock the host before the item in the slip path or record it as accepted. A run that shows 40P01 is a STOP under the brief, so settle it knowingly.
- N2. An authored owner that sorts after the item (`sales_order`) now locks item then owner, while posting paths that lock such a record first go the other way. Customize offers no such owner. Say so beside the lock-order sentence in the guarantees page.
- N3. The guarantees page and the record claim "no deadlock" for the three races tested, not in general. Keep that wording exact.
- N4. With no stated time, stock uses the application's clock and the booking the database's. They can fall on different business days at midnight. Decision 4 says it; slice 2 should use one instant.
- N5. The control moved in DOCUMENT-POSTING-s1 (`postedReachable`) is not in the record's list of 16 re-run controls. Run it red or list it.
- N6. The drafter and form are honestly listed as slice 2, and G12 stays open. No industry words in the runtime code or the migration.
- N7. No test was weakened: the older controls keep their mutations and only change file.

## 6. Migration

- 0219 is additive for existing data: two indexes, one replaced index whose new condition is the same for every existing row, one trigger that checks only new events, no fact rewritten. A release with no transfer operation yields no link, so existing bookings pass untouched.
- Each replaced function was compared with its latest earlier body (0166, 0169, 0099, 0141, 0059/0091): only the declared additions. Snapshot against BATCH-250, compared entry by entry: 1 constraint, 3 indexes, 1 trigger, 5 new functions and 7 replaced ones, all of them this packet's, and no grant beyond the owner's own on the new functions. Its ORDER is wrong for CI, see the join notes.

## Join notes

- `git show --remerge-diff db20b27e2` is empty: a clean merge. The first join, fa73d968f, differs only in numbers and lists.
- packet/BATCH-250C (15ba5f3bc) also has a migration 0219 (`0219_staff_settle_failed_go_live.sql`). No function is defined by both, there or in BATCH-250. One must be renumbered; if it is this one, re-point its own SQL controls, the 16 older ones, the 0219 mentions in code and the guarantees page, and regenerate the snapshot. The file auto-merges, so do not trust the merge.
- Test shards 180 and 181 are taken by both (250C: `owner-clicks-sale`, `staff-closed-go-live-notice`). `package.json`, `run-matrix.sh` and `ci.yml` merge with NO conflict and leave both numbers twice in `ci.yml`, with two suites sharing one shard. Move this packet's two files to 182 and 183.
- `CLASSIFIED` is the only textual conflict: 1502 base, 1509 here, 1512 in 250C, so 1519 before the control B1 adds. Recount.
- `db/schema.snapshot.json` will very likely fail `check:schema` in CI as it stands. The check compares the text exactly, order included (`packages/postgres-provider/src/migrations.ts:981`). This commit lists the two `platform.attest_booking_approval` overloads as `human_id` then `human`; main and BATCH-250 list `human` then `human_id`. The writer's sandbox cluster is en_US (`scripts/dev/fake-docker.sh:21`), which sorts the two names the other way round from the C order main carries. BATCH-250C has the same swap. Regenerate from a C.UTF-8 cluster, as BATCH-249F did.
- Reader rung 142 is free in both branches.

## Not verified

- No test, control or gate was run; the counts in the record are the writer's.
- N1 is from lock order in the code, not reproduced.
- Whether PostgreSQL's definer can read the unit row under row-level security in every deployment; the tests imply it and older functions do the same.


===== REVIEW UNIT-STOCK-1 round 3 =====
Verdict: ACCEPT

Round 3, by reading only: the fix round 2 repairs, 6aece1ce3..7df0f75e6 (code 3f4e2db14). While I read, the branch moved to 39dfbc109, which changes only the packet record; I read that too. Line numbers are at 39dfbc109.

## Blocking defects

None.

## 1. B1 (stated time): closed

- `atMillisecond` (`booking-capability-executor.ts:472`) only drops digits 4 to 6 of a fraction that is followed directly by `Z` or `+HH:MM` at the very end. It changes no other character, so text the engine's pattern refuses is still refused after the cut: no zone, date only, seven or more digits, lower-case z, trailing newline. A valid time stays valid and loses less than a millisecond.
- The engine reads the same cut text. The command is cut before the approval is attested (`:592-595`), so the grant, the booking and the stock subject agree, and a retry cuts to the same bytes.
- Stock gets its instant from PostgreSQL's own `::timestamptz` (`:761-779`), as `booking_effective_instant` does (0059:211-222). Any text the engine accepts carries its zone, so the session's zone does not matter.
- Text PostgreSQL cannot read (SQLSTATE class 22), a number or a boolean takes the plain booking path. The engine refuses it there, and `booking_stock_paired` stands behind that.
- `now`, `epoch` and `infinity` do parse, so they reach the stock path (infinity as null, meaning no stated time). The booking text is unchanged and `booking_apply` refuses it by pattern. That call runs at `inventory-posting-service.ts:1732`, before any receipt, movement or cost row, and the transaction rolls back. An attested grant stays unconsumed; the unique index counts consumed grants only (0219:29-31), so it blocks no later try.

## 2. N1 (lock order): closed

- `lockLineStockHost` (`line-stock-hold.ts:1367`) runs before `assertPostingMasters` (`inventory-posting-service.ts:1994-2004`), so a slip or put-back now goes record, then item, like a hand-over.
- For a put-back it is given `image.original.record`, the slip, as the later `planLineStockPutBackHold` is.
- Other paths compared:
  - Hold, release and approved moves: stock identity locks, then record. Same order.
  - Line create, edit and archive: the record is locked first (`requireNothingWaiting`, `applyLineStockHold`), then the item. Same order.
  - Draft step: record, then slip, while a posting goes slip, then record. This opposition is older; the later relief lock already had it. The new lock only takes the record sooner.
  - Bill and Collect: source lines and header FOR SHARE; I found no item row lock before them.
  - Shipments, receipts and counts do not reach the new call (`isDocumentPosting` only).
- Disclosure: the query runs under the module role, in the slip's own company, after the read and grant checks. It returns nothing and ignores its row count. The record was already locked by the later plan, so nobody can lock a record they could not lock before.
- The race test is genuine. It holds the item row, waits until each side is queued in a set order, then requires both to finish, PostgreSQL's deadlock counter to be unchanged, and the right stock on both sides. With the lock removed, slip-first must deadlock.

## 3. Snapshot: closed

Compared entry by entry with BATCH-250 and main: every shared entry keeps its order, including the two `platform.attest_booking_approval` overloads (`human`, then `human_id`, as main). Against BATCH-250 only this packet's objects differ.

## 4. Controls and tests

- 15 controls; each `original` text occurs exactly once in its file. `unit-stock-stated-time` puts `new Date()` back, and `unit-stock-slip-lock-order` skips the new lock. Both target the defect they name.
- The record now lists 15/15 red and `document-post-posted-unreachable` red (N5).
- No test was weakened. `post` was split and still asserts `succeeded`. The stated-time test went from two forms to five. The fixture's item role became tracked so it can be compared with the linked role; the Hold race still locks the same item. The visit's new lines and lifecycle only add.

## Non-blocking notes

- R1. The record says "no other path was found that locks an item and then such a record". There is one: creating any record with two links locks the linked rows FOR SHARE in relation-id order (`module-runtime-interpreter.ts:9313-9331`), so a type linking to both an item and a holding record can lock the item first. The opposite naming clashed with the old slip order, so this round trades one rare case for another rather than adding a class. A deadlock rolls one side back whole: no wrong stock. `request-context.ts:72` describes this known case and retries it once for writes that use it. Correct the sentence in the record; the guarantees page already says "no wider claim".
- R2. The bad-time test does not include `infinity` or `epoch`. By reading both are refused; one more line in the list would prove it.
- R3. The 20 neighbour files and 16 older controls ran in fix round 1 and were not all rerun; the record says so. The slip suites were rerun. Full CI covers the rest.
- N2, N3 and N4 are now stated in the guarantees page as asked.

## Join notes

- Snapshot: this packet's order is now right. BATCH-250C (now 82566b3d5) still lists the two overloads swapped. The file auto-merges, so regenerate it on a C.UTF-8 cluster after the join.
- Migration number 0219 is still taken by both this packet and BATCH-250C. Renumber one and re-point its controls, code comments, guarantees page and snapshot.
- Shards 180 and 181 are still taken by both, with no merge conflict to warn of it. Move this packet's two files to 182 and 183.
- `CLASSIFIED` is still the only textual conflict: 1502 base, 1509 here, 1512 in 250C. The two new controls change TypeScript, not SQL, and did not move it, so expect 1519. Recount with `regen-shared`.
- Reader rung 142 is still free in main and in BATCH-250C at 82566b3d5 (by search).

## Not verified

- Nothing was run. Every count and red result is the writer's.
- Deadlock freedom is from reading lock order on the paths listed, not a proof over every path.
- Full CI had not run on this commit.
