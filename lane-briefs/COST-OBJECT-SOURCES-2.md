You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/COST-OBJECT-SOURCES-2 from origin/packet/COST-OBJECT-SOURCES-1 at d6d76e79d (accepted; it contains batch 245). Never rebase, never force-push, never push main, no PR, no full CI dispatch, never enqueue.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: COST-OBJECT-SOURCES-2. TOPIC: labour cost on a job, shown only to people who may see pay rates, plus the review follow-ups of COST-OBJECT-SOURCES-1. This packet touches pay data and permissions, so it is Critical.
PERMISSION AUTHORISED BY THIS BRIEF: exactly one new read permission for cost rates (and, if the platform's pattern needs it, one write permission for maintaining them). Both are explicit-only: an "all" role, including the shipped Admin, never receives them; the owner seat holds them and can grant each by name. No other permission or grant may be added or widened. ENGINE-GRANTS-EXPLICIT-1 (origin/packet/ENGINE-GRANTS-EXPLICIT-1) shows the explicit-only pattern for operation permissions; if a record-type or read permission cannot be made explicit-only with the existing mechanism, STOP and say exactly why.

PART A, labour (generic: any owner-built record that is a cost object and has clocked time):
 1. Rates live in their own dated, append-only rate lines for a person or a work type, with their own read permission. They are not a field on the person. A correction is a new line; an old entry keeps the rate in force on its work date.
 2. Each time entry is valued at the rate on its work date. A missing rate is stated in words with a count, never treated as zero. The valued amount is never written onto the time entry or any record that others can read.
 3. All or nothing per job: the server sends labour only if the viewer may read the rate of EVERY entry on that job. Otherwise it sends nothing (absent, not zero, not a hint of the amount) and the panel says labour cost is not shown to them.
 4. The posted margin is the same for everyone. "Labour (not posted)" and "Margin after labour" are two extra lines behind the gate. Hours stay visible as today.
 5. The same server-side gate applies to every way out: reports, exports, list sorting and filtering, calculated fields, document templates, cost-plus price rules, AI answers (which act with the asker's grants), errors and logs. Where a route cannot carry the gate, the rate and everything derived from it must be unavailable on that route; list each route in the record with how it is closed.
 6. Payroll posting stays out of scope.
 Customize and the AI drafter can declare whatever an owner must declare, through one schema.
PART B, follow-ups from the review below:
 1. M1: a held take whose job was archived before release. Ruling: keep refusing, never post without the record; give it a plain sentence that says what the person can do, and a PostgreSQL case.
 2. M2: add cases for a take and a bill line on one record, a held release, an archived record on a put-back, and a release changed in between. Run stock-books-receive, the order-shipment books suite, builder-line-billing and stock-issue-cost-object.
 3. Run all 12 controls in COST-OBJECT-SOURCES-1's evidence manifest (5 new, 7 re-pointed) and write the result of each in COST-OBJECT-SOURCES-1's record, whose line 26 points to a result that was never written. If a re-pointed control is not red, STOP and say so: the review's acceptance depends on it.
 4. Fix the lows: put-backs counted as parts taken; the coverage sentence after a zero-value take; the put-back's confirmation sentence reading the current release; an owner cannot add the link to an existing "Lines take stock". Add an index for the panel's movement lookup only if you measure that it is needed.
CONTROLS for part A: a viewer without the permission receives a labour figure; one unreadable entry still shows a partial labour total; a rate change altering an old entry; a missing rate counted as zero; an "all" role receiving the rate permission; an AI answer, a report or a formula revealing the rate.
Commit part B first and push it, then part A. Parallel lanes to stay clear of: OWNER-SEAT-3, ACCOUNTING-WIRING-2, STAFF-DRAFTS-1, PUBLISH-SET-1, PUBLISH-SPEED-3-CLEANUP, MOVE-KIND-1, CALCULATIONS-JOINT-1 (formula derivation), OWNER-JOURNEYS-2, SHARED-RECORD-TYPE-1.

===== REVIEW OF COST-OBJECT-SOURCES-1 =====
VERDICT: ACCEPT d6d76e79d476b3a7cec01d8d02be1b496e9cdd4a

# COST-OBJECT-SOURCES-1 — independent Critical review (posting)

Reviewer did not write the packet. Read-only: `git show` / `git diff b8c587ad3..origin/packet/COST-OBJECT-SOURCES-1` in `~/2rain-fix242`. Nothing was run (no tests, no pnpm, no hosted runs). Every statement below is from reading code and SQL, unless it says otherwise.

Accept means: no silent wrong amount, double posting, crossed company or widened grant was found. It is conditional on the two merge conditions in "Before this integrates". Condition 2 needs a commit, so the tip will move: the accept carries over to a commit that changes only the packet record. The Medium findings are loud refusals or wording, and belong in a small follow-up before the first customer.

Scope of the accept: parts 1 and 3 of the brief (parts from stock, the panel). Part 2 (labour) and the brief's rate-change control are not built, and gap G08 stays open.

## What was traced and holds

1. **Migration 0200 vs the true latest bodies.** `stock_books_write` was last defined in 0165 (0169 replaces its callers `stock_book_document` and `stock_release_hold`, not the writer). `ledger_record_pl` was last defined in 0186. A body-to-body diff shows only additions:
   - `stock_books_write`: a `named` list (0200:48-54), the record on the cost-of-sales leg (0200:63-66), and the mirror legs carrying the original line's set (0200:69-75). Everything else is byte-identical to 0165:190-244: the held-return account check, provenance, the claim insert, the writer call, the GRNI entitlement insert.
   - `ledger_record_pl`: two new columns in the one CTE, `partsNotIncluded`, `parts`/`otherCost`, `source` per posting, `sources` from the same expression. The gate, the catalog check, the visibility read, `complete`, `tied` and the cut-over are unchanged.
   - Undeclared issues, receipts (`expense IS NULL`), order shipments (`effect='shipment'`, no document grant row), voids and receipt returns (mirror of an entry with no set gives `'{}'`) produce the same legs, the same digest and the same line order as before. `stock_books_reconcile`'s line-position checks (asset line = 2n, cost line = 2n-1) still hold because no leg was added or reordered. Transfers and counts never reach this writer.
2. **The record on the cost line.**
   - Right record: it is the movement fact's own `cost_object_*`, which `inventory_finish_document` stored from the reviewed slip.
   - Right company: the writer reads the record with `legal_entity_id = entry company` (0102:45-53).
   - Right amount: `abs(k.minor_delta)` from the frozen component, unchanged.
   - Never on the asset line: the leg builder only touches the second leg; the writer (`ledger.costObjectRole`) and the row trigger `ledger_dimension_role_guard` both refuse a record on a balance-sheet line.
   - Split lines give one leg pair per line, each with the record. Several records are several slips and so several entries. A partial take is just a smaller slip.
   - Backdated take: posts on the slip's business day, or is held if that day is closed.
   - Which issues name their record is read from the release the slip was reviewed under (its grant row), and the latest `inventory_finish_document` (0166:108-116) only consumes a grant whose release and fence are the active ones, so what posts equals what the person was shown.
3. **Returns and put-backs.** A return is always a full mirror of the original entry (partial reversal is refused upstream, pre-existing). The writer builds its own mirror from the stored lines and copies the original set ids (0155:130-136, set ids written at 0155:298), and skips the "live, readable, declared" check for mirrors. So a put back credits the same record when the record was archived, when the release changed, and when the link was later removed. The claim's legs now use the same `ledger_dimension_split` as the writer, so the digests agree; before 0200 a mirror of a line with a record would have been refused, which is why this edit was needed.
4. **Balance, digest, double posting.** Same claim table, same one-entry-per-transaction tripwire, same digest function. Legs stay in debit/credit pairs of equal amounts. No new path to a second entry.
5. **Predicates, definer, grants.** Every new read is scoped by tenant, environment and company (0200:51, 168-173). `ledger_record_pl` stays `SECURITY DEFINER` with `search_path = pg_catalog, pg_temp`, all names schema-qualified; `CREATE OR REPLACE` with an unchanged signature keeps the 0186 ACL. `stock_books_write` stays invoker-rights; all three entry points into it (`platform.inventory_finish_document`, `platform.stock_finish_legacy`, `north_star_internal.stock_release_hold`) are definer functions owned by the same role that already reads `inventory_movement_facts`, which has the same RLS regime as the newly read `inventory_document_grants` (0099:37-41). No table, grant, permission or role changes.
6. **Controls.** The seven re-pointed controls keep the same mutation text, and each `original` occurs exactly once in 0200. No other manifest entry still points into the two replaced bodies in 0165/0186. Nothing was weakened; the three touched panel tests now pin `parts` and `otherCost` exactly. The schema snapshot diff is two `definition` lines, the two functions.
7. **Generic.** No industry word in runtime code. One schema (`LineStockDraft.costObjectLink`) serves the form and the drafter; the drafter sees `recordsCost` because targets are serialised whole (ai-draft.ts:511-514). The compiler refuses a link that is not the issue's own record link to a declared cost-object type on a moving-average issue (document-posting.ts:373-389), and a release declaring it needs rung 136.

## Findings

### Medium

**M1. A held take that names its record can become impossible to release.**
`db/migrations/0169_document_receipt_books.sql:541-582` (call at 579) → `db/migrations/0200_stock_issue_cost_object.sql:48-66` → writer check `db/migrations/0155_open_item_carry_in.sql:241-262` (target read at 250, row lock at 260).
Scenario: a tech takes parts on Job 12 dated into a closed month (or while a stock account is inactive). The journal is held. The job is finished and archived. The accountant reopens the month and releases the hold. `stock_release_hold` passes the *active* release and the *releaser's* identity with no original, so the writer demands that the record is live, readable by the releaser, and still a declared cost-object type. Any of the three failing raises `ledger.costObjectUnavailable`. The journal stays held until someone restores the job, grants the accountant read on jobs, or re-marks the type. A held take never calls the writer, so nothing checks the record when the parts are taken: the first refusal comes at release, to a different person, possibly weeks later. It is loud, and the stock reconciliation still reports the amount as held, so nothing is silently wrong. But there is no test, the record does not mention it, and the person sees a generic storage error (no mapping for `ledger.costObjectUnavailable` in `packages/` or `apps/`).
Smallest fix: one PostgreSQL test that holds a declared take, archives the record and asserts the exact refusal; a plain sentence for that refusal on the take and on the hold release ("Job 12 is archived; restore it to post this stock cost"); and the owner ruling below. Do not post without the record on release.

**M2. Evidence for the replaced writer is thinner than the record implies.**
`docs/execution/packets/COST-OBJECT-SOURCES-1.md:26`.
- The record says "Expected-red: see the final line of this section". There is no such line. No red result is recorded for the 5 new or the 7 re-pointed controls.
- `books-entitlement-amount` was re-pointed to 0200, but its suite, `test/postgres/stock-books-receive.test.ts`, is not among the files the lane ran. So that control was not run red, and the receipt, held-receipt and receipt-return paths through the replaced writer were not run at all. The same goes for the order-shipment suite.
- The new tests cover one line, one take, one put back, and stock accounting off. Not covered by any test: two lines on one slip, a bill or invoice line and a take on the same record (parts and other cost both non-zero), a held take then its release, a held return, a return after the record is archived or the release changed, a zero-value take. I traced each and found them correct, but the brief asked for them to be shown.
- The parts / other cost split is pinned from each side in separate fixtures, never on one record: the new test has only stock lines (other cost 0.00), and the three re-pinned journal and invoice tests have no stock lines (parts 0.00). Together they would catch a wrong split, but no test shows a record where both are non-zero and add up.
Smallest fix: see "Before this integrates", plus one mixed fixture in the follow-up (journal + bill line + two-line take on one record, asserting parts, other cost and cost separately).

### Low

**L1. "Parts not included" counts put-backs as parts taken.** `0200:168-173`, text at `apps/web/src/component-registry.ts:3509-3517`. With stock accounting off, take 6 and put 6 back: the panel says "2 part lines taken from stock for this record have no cost here", though nothing is left on the job. Smallest fix: count only issues that have no reversing movement (`effect='issue'` and no row with `reversal_of_movement_id = m.movement_id`), and drop `'return'`. A held return then needs its own words; "a put back is waiting to post" is enough.

**L2. The coverage sentence can contradict the figures.** `component-registry.ts:3500-3504`. When there is no stock journal line, the sentence lists "parts taken from stock" under "Not in it". That is untrue when the take was zero-value (decision 5 counts it as included) and misleading when the link is declared and nothing has been taken yet. Smallest fix: list parts as missing only when `partsNotIncluded > 0`.

**L3. The return's confirmation sentence reads the current release, the database mirrors the original.** `packages/postgres-provider/src/document-stock-executor.ts:246-269` (`named` at 256-259). If the link was added or removed between the take and the put back, the person reads "reverse the original cost of sales on the same record" when the original had none, or the plain sentence when the credit does go to the record. The posting is right; only the sentence can be wrong. Smallest fix: decide `named` for a return from the original entry's cost line having a set, not from the current issue block.

**L4. The panel scans the company's movement facts on every record read.** `0200:168-173`. The four indexes on `inventory_movement_facts` are keyed by item, source line and reversal, none by cost object. Smallest fix (follow-up migration): an index on `(tenant_id, environment_id, company_id, cost_object_entity_id, cost_object_record_id)`.

**L5. An existing "Lines take stock" can never gain the link, and the record Builder cannot draft it.** `packages/customization/src/apply/line-stock.ts:226-233` refuses a second `declareLineStock` for the same lines table, and `linked-document-draft.ts` (`demandAndTakeWithCost`) has no such choice; the PostgreSQL test splices `costObjectLink` into the Builder's output by hand. Today the only route is: build the record without stock, mark it a cost object, then add "Lines take stock" with the box ticked. Form and drafter are equal here, so parity holds, but the capability is narrower than the record's "Test it yourself" suggests.

**L6. Nits.** `not_included bigint` is declared and never used (0200:103). A person who may confirm slips but may not read the record type now gets a generic refusal once the box is ticked; a concurrent edit of the record makes the take fail on the writer's `FOR SHARE NOWAIT` (same pattern as invoices in JOB-PROFITABILITY-2). Both want a plain sentence.

## Before this integrates (conditions of the accept)

1. The batch's CI must run `stock-books-receive`, the order-shipment books suite, `builder-line-billing`, `stock-issue-cost-object`, and all 12 controls (5 new, 7 re-pointed) red. If any re-pointed control is not red, this verdict is void.
2. Fix record line 26 so it states what ran red and what did not.

## Follow-ups

- COST-OBJECT-SOURCES-1a (small, before first customer): M1 test and plain sentence; the mixed fixture from M2; L1, L2, L3, L6.
- L4 index, with the next migration that touches inventory facts.
- L5: an "edit" for Lines take stock, and the choice in the record Builder.
- Already listed by the lane and still right: labour (COST-OBJECT-SOURCES-2), line-scope takes and order shipments (COST-OBJECT-SOURCES-3).
- Pre-existing, not this packet: two ORDER-SHIPMENT-BOOKS-1 controls still point at 0165 text; worth a check that their text was not superseded by 0169.

## Not checked

- Nothing was executed. The lane's green counts, the red controls, and the snapshot regeneration are taken from the record.
- Fresh-tenant replay, the browser run of the checkbox and the panel, and the hand-kept ordering of the snapshot.
- `inventory_reviewed_movements` (0169:33-...) was read only far enough to see that a return's facts must carry the original's cost object; I did not re-audit how a fresh slip's cost object is bound to the reviewed grant (pre-existing, 0099-0169).
- Whether another unmerged branch also replaces either function. A sweep of the 637 remote branches updated since 2026-12-10 found only this branch (0200) and two already-merged packet branches carrying the old pre-renumbering copies. The sweep ran under a time limit and may have been cut short, and older branches were not searched, so integration must still check: the last definition wins.
- Whether an archived record can be restored through the app (decides how bad M1 is in practice).
- Rung 136 and migration number 0200 are provisional; uniqueness was checked only at this tip (134, 135, 136 are distinct).
- `CLASSIFIED` rose by 4 for 5 new controls: the count covers migration-targeted entries only, and the fifth control targets a TypeScript file. Read, not run.

## Owner rulings

1. **Held take, record no longer available (M1).** Recommended: keep refusing, say why in plain words, and let the person restore the record or the permission; nothing posts without its record. Rejected: posting the held cost without the record (the job would silently lose a part), and skipping the check on release (a stale or other-company record could be stored).
2. **What "not included" counts (L1).** Recommended: only parts still out on the record; a take that was put back is not counted.
3. **Labour cost visibility.** The lane's recommendation is the right gate but is not enough as worded. Hours are visible to anyone who can read the job's time entries, so any figure that contains labour cost gives the rate away by division, or by subtraction from a margin. The rule for COST-OBJECT-SOURCES-2:
   - **One permission** covers the stored rate and every figure derived from it. The rate lives in its own dated rate lines (own record type, own read permission), not as a plain field on the person, so that reading a person does not reveal the pay.
   - **All or nothing per job.** The labour figure shows only if the viewer may read the rate of every entry valued on that job, in that job's company. Otherwise the server sends no labour figure at all (absent, not zero), and the panel says "labour cost is not shown to you". No partial sums.
   - **The posted margin never changes with the viewer.** Revenue, parts, other cost and margin stay exactly the ledger-tied figures everyone sees today. "Labour (not posted)" and "Margin after labour" are two extra lines behind the gate. Nobody without the permission ever sees a number that contains labour.
   - **Same gate everywhere, on the server.** Reports, exports, list columns, sorting and filtering by labour cost, calculated fields, document templates, price rules that bill at cost plus, and AI answers (the AI acts with the asker's grants). The valued amount is never written onto the time entry or any record that job readers can read.
   - **Dated and append-only.** Each entry is valued at the rate in force on its work date, rounded per entry; a new rate line never changes an old entry (the brief's rate-change control).
   - **A missing rate is said, not zeroed.** "3 entries have no rate" beside the figure.
   - This needs a new permission, which the wave's brief forbids without saying so: the next brief must authorise it explicitly. Posting payroll stays out, as the lane recommends.
