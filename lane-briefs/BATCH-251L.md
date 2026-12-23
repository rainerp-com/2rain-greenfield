You are a BUILD lane for the 2rain greenfield ERP (repo rainerp-com/2rain-greenfield). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 2 of 2 (green full run 50924081973, batch 250). Next: rentals, repair and distribution from the same generic blocks.
BASE: git fetch origin --tags; create your branch packet/BATCH-251L from origin/packet/BATCH-251 (newest). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: on 2026-12-21 the program moved back to https://github.com/rainerp-com/2rain-greenfield (arpabove/arp was flagged by GitHub). Push only there. Dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



CONTROLS: run red and restored in the sandbox only the controls you add; list all by name, the orchestrator runs them on GitHub in parallel. PostgreSQL files need ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu.

YOUR ID: BATCH-251L. TOPIC: SHORT INTEGRATOR LANE. Join OWNER-APPROVER-1 e63716c48 (accepted) onto batch 251 by meaning. No new feature.
1. Merge origin/packet/OWNER-APPROVER-1 at e63716c48 (one merge commit). The join notes in the review below are binding: expectedTableCount 316 (both sides say 315: git merges it silently and wrongly); the migration moves to the next free number with renumber-migrations, and every control, record, ADR and test naming it is re-pointed; shards re-tagged and repacked; CLASSIFIED recounted; the snapshot regenerated on a C.UTF-8 cluster, compared entry by entry; reachability producers and test lists by meaning.
2. packet/BATCH-251's own integrator lane is still finishing its gates. Merge origin/packet/BATCH-251 again whenever its record docs/execution/packets/BATCH-251.md appears or reads BUILT, and once before your final push. Check for its record every few minutes while your tests run; do not wait idle more than 60 minutes: if it is still not BUILT, finish, say so and stop.
3. RUN on the joined tree, two PostgreSQL files at a time, ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu: named-approver, named-approver-lapse, x30-approval-block, approval-composes, combined-business-rental, linked-step, staff-company-memberships, by-name-narrows-holders, one file of each other piece of batch 251 (labour cost, billing, unit stock custody and costs, staff-settle-failed-go-live), tenant completeness, learn-tour. Typecheck, `tsc -p tsconfig.build.json --noEmit`, eslint, prettier, test:unit, architecture tests, regen-shared --check, pack-postgres-shards --check, expected-red validate, check:schema.
4. Do NOT run controls in the sandbox. In the final message and record list by name EVERY control of batch 251's six pieces plus every older control whose file or mutated text changed since main 817c849c7: the orchestrator runs them on GitHub.
5. TEST DATABASE SIZE. On GitHub every test database lives on a 256 MB tmpfs; fake-docker in the sandbox does NOT enforce it, so a test can be green here and red there with SQLSTATE 53100 "No space left on device". That happened to test/postgres/named-approver.test.ts at e63716c48. Give named-approver.test.ts and named-approver-lapse.test.ts `LINEAGE_INSTALL_VOLUME` (test/helpers/postgres.ts; see fd8e749ff for the pattern): provisioning, not a relaxed bound. For every PostgreSQL file any piece of batch 251 added or made longer, measure the peak size of the data directory (WAL included) while it runs; above 200 MB it gets the same option. Table in the record: file, peak MB, option. Change no product limit.
RECORD: docs/execution/packets/BATCH-251L.md, short (what was joined, conflicts by meaning, gates, the control list); line 4 `CI tier: pending full`.

===== REVIEW OWNER-APPROVER-1 round 3 =====
Verdict: ACCEPT

OWNER-APPROVER-1, review round 3. Read: `8914ddf65..e63716c48` (code head `0c90eed2c`; only the record changed after it). By reading only: I ran no test, control or typecheck. SQL lines are `db/migrations/0219_named_approver.sql` at e63716c48.

## Blocking defects
None.

## The six checks
1. **B1 closed.** The work list now drops a lapsed approval only when the viewer's basis is `selfRefused` (worklist WHERE), so a sole owner gets their own lapsed approval back, on the page and through `decide`.
   - Never by anyone else: `move_approval_decide` is unchanged and still asks `move_approval_qualifies` first, then returns `alreadyDecided` while the stored decision stands.
   - A standing approval has `lapsed` NULL, and `approvalFormOffered` (record-approvals.ts:184) then offers no form. `release` lapses offer none either; a new request is possible because the live-move index includes the release and fence.
   - No approver named: `lapsed`, `wanted` and `watch.owner` are all off, and the new predicate selects the same rows as 0120's. The lapse test's first subtest covers it.
   - Audit: the trigger writes one row per change of `decided_at`; the test reads both rows (Mo `named-approver`, then the owner `sole-owner`, with Mo in the departures). The first decision stays in the audit table. The request row, and so the page, shows only the latest one.
2. **B2 closed.** I tried each state against `move_approval_blocked` (505):
   - disabled account: its memberships are revoked (0047:149), so it is not a holder;
   - role held only in a second company: filtered out, and the sentence names the record's company;
   - asker able, another holder on an earlier version: names the other, true;
   - asker alone, on either version: "the only person ... is the one who asked", true;
   - several earlier holders: all named; a holder kept out by policy: the bare "Nobody can approve this now."
   - The owner-only row is dropped unless the record read is exact (move-approval-service.ts:492). Its basis is NULL, so neither page offers a form (record page: `approvalFormOffered`; list: surface-runtime.ts:7584) and `decide` answers `notDecidable`. The test revokes the owner's read right and checks this.
3. **N2 closed.** The added visibility needs a record page, a status other than PENDING and the Approve right in that company. Values still go through the record-read check (`valuesHidden`).
4. **Nothing widened.** `qualifies`, `stands`, `request`, `decide`, `apply_change`, `consume` and `review` are unchanged. `move_approval_blocked` is SECURITY DEFINER with a fixed search_path, revoked from PUBLIC and granted to nobody; the snapshot agrees.
5. **Controls hold.** Each of the 23 `original` texts on 0219 occurs exactly once.
   - `c476be1f3`: under the mutation the proposer passes the check and the write is stopped by `record_move_approvals_not_own`. The provider prints `constraint=...`, so the kill names the right cause. The other kill of that control still dies on the self-approval assertion.
   - `3e0263093` is the same mutation with a shorter anchor. `lapsed-own-approval-is-replaceable` restores the old predicate and dies on the missing second audit row.
   - No assertion was removed by the packet. The other test files in the range (`reservation-live-read`, the storage-retire harness, `owner-clicks-journey`) are byte-equal to BATCH-250 `fd8e749ff`, as is `x30-approval-block.test.ts`. `learn-tour` moves two buttons to the file they now live in.
6. **Merges.** dbe3f38a0 and ee6b35964 are clean. 6dc0f3a17 and e63716c48 only resolve the coverage text and the record. Nothing new is broken that I can find.

## Non-blocking
- An approval lapsed on a record edited since still offers "Replace approval"; the press is refused as stale and a new request works. The record says so.
- An old `release` lapse keeps saying "must be asked for again" even after a later request was approved and used. Cosmetic.
- "No one in <company> holds the role" counts people. An AI employee holding it is not mentioned.
- The bare "Nobody can approve this now." gives no way out; it needs a policy exclusion or a holder with no staff account.
- No PostgreSQL test covers the B2 sentences for a disabled account, a second company or several causes at once; I checked those by reading. In the lapse test Mo's final departure is an SQL update, not the staff page.
- A holder whose role lost the Approve right and later got it back is told they hold it "from before it could approve this". Slightly loose; the remedy (give it again) is right.
- N4 and N6 stay open, as the record says.

## Join notes for batch 251 (packet/BATCH-251 at cb7d7d996)
Trial merge: conflicts in `ci.yml`, `package.json`, `run-matrix.sh`, `expected-red-live-target.test.ts` and `reachability-producers.ts`.
1. **`expectedTableCount` merges silently and wrongly.** Both sides went 314 to 315; the merged manifest has 316 tables. Set **316**. This replaces my round 2 note ("keep 315").
2. **Migration number:** 251 uses 0219, 0220 and 0221, and git does not complain about two 0219 files. Move this one to the next free number (**0222** today) and re-point `file` in **23** controls (11 own, 12 older), the record and ADR-0006.
3. **Shards:** 251 uses 180 to 185; this branch uses 180 (`named-approver`), 181 (`linked-step`) and 182 (`named-approver-lapse`). Re-tag from 186 or where there is room, then regenerate the lists.
4. **`CLASSIFIED`:** 1513 here, 1530 there, both from 1502. Expect 1541, but recount.
5. Regenerate `db/schema.snapshot.json`; it merges without a conflict, so do not trust it.
6. No function is replaced by both sides, and 251 touches no approval function. `surface-composition.ts`, `surface-runtime.ts`, `render.ts` and `semantic-operation-gateway.ts` merge by themselves.
7. Re-run after the join: `named-approver`, `named-approver-lapse`, `x30-approval-block`, `approval-composes`, `staff-company-memberships`, `purchase-approvals`, `combined-business-rental`, `learn-tour` and the live-target and tenant-completeness tests.

## Not verified by reading
- Any green or red result. In round 2 the writer ran only the new control; the other 23 (11 own, 12 older) were last run red before 0219 changed, and full CI and the browser specs have not run on this code. Run both before landing; `x30-self-approval`, `unnamed-approver-no-exception`, `named-approver-only` and `own-request-while-another-could` matter most, because the work list now reads the same basis and more subtests could turn red than declared.
- Lock order under load, and the cost of the work list with many requests and staff.
