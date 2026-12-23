You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; CONTINUE the existing branch packet/UNIT-STOCK-1 (git switch packet/UNIT-STOCK-1; tip 6aece1ce3; packet/BATCH-250 is already merged in, merge nothing else). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: UNIT-STOCK-1, slice 1, fix round 2. Stock and posting: Critical. The round 2 review below (REVISE at 6aece1ce3) is binding; everything it calls closed stays closed. The design ruling still binds (lane-briefs/UNIT-STOCK-1.md). Keep this round SMALL:
1. B1: never reinterpret a stated time. Cut only the digits after the third decimal of the seconds, as text, and pass everything else on exactly as the person or caller wrote it, so the engine's own format check (0059) judges it. Both halves must still use the same instant. Tests on a stock-linked role: a time without a zone, 2026-02-30, an empty string and a non-string are refused exactly as on an unlinked role, with booking and stock unchanged; a valid time with an offset, with microseconds and with none each give one identical instant in both halves. One expected-red control restoring the `new Date()` reading.
2. N1, RULED: settle it knowingly. First write the PostgreSQL race the review describes (hand-over of a unit against posting, and against putting back, a "Take from stock" slip for a record that holds stock: same record, same item, different locations) and see whether 40P01 appears. If it does, make the slip and put-back paths lock the host record before the item, in the order the hand-over uses, provided that stays a small change inside those two paths and moves no check; keep the race as the test. If that is not small, or it would turn around the lock order of another path, change nothing there, STOP on this item only, and state in the record: which two actions, that PostgreSQL undoes one whole, and what sentence each person sees; the sentence must then be "try again", never a storage error.
3. N2, N3, N4, N5: the sentences in the guarantees page and the record; run the moved control red (or list it).
4. Schema snapshot: regenerate db/schema.snapshot.json so that its order matches main's (the two platform.attest_booking_approval overloads must be listed as on main; your en_US sandbox cluster swaps them). Use a C.UTF-8 cluster, then check that `git diff origin/packet/BATCH-250 -- db/schema.snapshot.json` shows only this packet's objects.
Join notes (migration number, shards 182 and 183, CLASSIFIED) stay with the integrator. No new or wider grant, no second migration file (0219 may be edited; it has not landed). Rerun every control in the packet's manifest and every PostgreSQL file it adds or touches on the FINAL code. Record: "Fix round 2", within 80 lines, line 4 `CI tier: pending full`.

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
