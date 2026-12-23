You are a BUILD lane for the 2rain greenfield ERP (repo arpabove/arp). Read AGENTS.md (binding) and the top section "Active delivery plan for purchase and sale" of docs/execution/current-plan.md first. Program goal: an owner, signed in, with no operator, fixture or behind-the-scenes service help, sets up and runs a general PURCHASE cycle and a general SALE cycle from a blank company. Today 0 of 2. Remaining gaps: (a) first permission grant is an operator step, (b) designating which accounts are inventory/clearing/cost of sales is an operator step, (c) after independent approval, activation (going live) is done by a publishing service the tests call directly, (d) some payment apply/unapply steps are service-assisted, (e) AI and Customize share one draft/review path for customer refunds only; the supplier variant is half built.
BASE: git fetch origin --tags; create your branch packet/BATCH-250C from origin/packet/BATCH-249 (its newest head). Never rebase, never force-push, never push main, no PR, no workflow dispatch, never enqueue. Never push to another lane's branch.
RULES: generic building blocks only, no industry-specific runtime code, no tenant scripts with posting or approval authority, no new AI authoring exceptions, no real model calls. Do not add or widen a permission or grant unless this brief says so; if the work cannot be done without one, STOP and say exactly which and why. No migration unless unavoidable; if one is, use the next free number, say so in the record. Never weaken or delete an existing test, control or limit. When you add test files run `node scripts/regen-shared.mjs` and commit what it regenerates; never hand-edit package.json test lists.
POSTGRES IN THE SANDBOX: sudo apt-get update; sudo apt-get install -y postgresql; sudo localedef -i en_US -f UTF-8 en_US.UTF-8; mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker; PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/<file>.test.ts. The same PATH runs test/helpers/expected-red.mjs.
GATES before the final push: typecheck (NODE_OPTIONS=--max-old-space-size=5120), eslint and prettier on touched files, the unit tests you touch, every PostgreSQL test file you add or touch, `node scripts/regen-shared.mjs --check`. For each claim that a silent harm cannot happen (wrong amount, repeated posting, crossed company boundary, wider grant, release activated that should be refused) add one expected-red control in test/evidence/<ID>.expected-red.json and run it red.
RECORD: docs/execution/packets/<ID>.md, at most 80 lines, line 3 `Status: BUILT (gates green in lane; full CI rides the orchestrator batch)` or `Status: STOP (<plain reason>)`, with a plain-language "Test it yourself" section. Commit with a `Packet: <ID>` trailer. Commit and push your branch often (work is lost if the session dies). FINAL MESSAGE: head SHA, files changed, gates with real counts, what is NOT verified, and any decision you made in one line each.

PRINCIPLE FOR THIS WAVE (owner-endorsed external review, 2026-12-18): do not add another individually configurable feature that cannot be combined with the others. Build a reusable capability that any owner-built record can use through Customize, reusing the existing shared inventory, posting, booking and permission engines; each must unlock several industries (rental, repair, distribution, fabrication, logistics are examples only and must not appear in runtime code). Prefer widening an existing Customize change kind over adding a new one; the AI drafter must be able to draft whatever the visual builder can (no new AI exception). Start the record with at most 20 lines: what exists today (file evidence), what is missing, the smallest generic slice you will build and what you leave as listed follow-ups. Other lanes are working in parallel: stay inside your topic's files; if you must edit a file another topic obviously owns (payments/settlement forms, role and grant code, release activation, stock account designation, billing price rules, linked-step moves), keep the edit minimal and say so.

NOTE: the repository moved to https://github.com/arpabove/arp on 2026-12-19. Hosted runners are scarce there today: dispatch NO workflow. Your sandbox PostgreSQL runs are the evidence, so run every PostgreSQL file you add or touch and say exactly what ran. Use Node 22.22.2 (the repo pin) for byte-for-byte digest tests. Commit messages end with the line `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Migration numbers, reader rungs and shard numbers you take are provisional; integration renumbers them.



YOUR ID: BATCH-250C. TOPIC: STORAGE-RETIRE-2 joins batch 249, and everything that stands before storage reviews are on by default is closed. Critical (materializer, migrations). High priority: without it an owner cannot build a purchase or a sale on a normally installed system.
1. Merge origin/packet/STORAGE-RETIRE-2 (4dcb3e015, accepted; review below) in one merge commit, following the review's section 4 (migration renumbered after the base's newest, controls and the claim re-pointed, the conflicts, both snapshots regenerated, the document's sentence).
2. Fix, each with a test and an expected-red control:
   - J1: the lock timeout before LOCK TABLE.
   - J2: a busy storage lock is a RETRY by the worker that does not spend an attempt (the existing WAIT outcome may be the right one), never a refusal that tells the author to rename a field.
   - J3: trace first, with a PostgreSQL test, whether a failed go-live can still go live on the same generation. If it can, refuse convergence while such a generation names the table. If it cannot, prove it with the test.
   - Blocking item 3: a go-live that started and failed for good must not leave the company at ANOTHER_REVIEW_PENDING, nor need an operator. The worker settles it by itself: its storage is accounted for or retired, never one that could still swap, and nothing that ever held a person's record. Say in the record which states are settled, when, and by whom.
   - Items 5, 6 and 7 of "to decide": do the staff-path run and the choice-option control; a worker that is down already stops every review, so document it; a released request must not read open for 23 hours.
   - Item 8: warm the cache outside the lock if that is small; else log once when the count of abandoned changes passes a stated number. Item 9: prove by test or by reading that no owner path moves the pointer back, or handle it.
   No limit is raised. Never drop a column or table that ever held a record.
3. The default itself is NOT changed here. The record ends with "Ready to switch on by default: yes / no, because ...", and the exact small diff for it (staff-main.ts, staff-signin.md, the tests that assert the no-storage sentence) as a list.
Run on the merged tree: every module-storage-* file, staff-review-recovery, the STAFF-APPROVAL and STAFF-DRAFTS files, module-storage-transition, from-blank-sale, from-blank-purchase. Two at a time at most.
LESSONS from batch 248's CI, do them before you say BUILT: `git diff --check origin/main HEAD` is clean; a schema snapshot only from a cluster with the locale en_US.UTF-8, proven by check:schema PASS on the unchanged base first; for each changed sentence, code or count, git grep the old one in test/postgres, test/helpers and test/integration and run every file that meets it; shards by scripts/pack-postgres-shards.mjs, then node scripts/regen-shared.mjs.
Gates: typecheck, lint, format check, all of test/architecture, the whole unit suite, test:compiler, test:integration, expected-red validate, regen-shared --check, pack-postgres-shards --check. A red that is the sandbox's is shown red on the base too.
Other lanes work beside you on the same base (BATCH-250A permissions, BATCH-250B owner journeys): keep shared edits small. Merge origin/packet/BATCH-249 again before the final push.
Record docs/execution/packets/BATCH-250C.md: at most 80 lines, Status on line 3, "CI tier: pending full" on line 4; BUILT only when the numbers are in the record. Push after every step.

===== REVIEW OF STORAGE-RETIRE-2 (ACCEPT 4dcb3e015) =====
ACCEPT 4dcb3e015

# STORAGE-RETIRE-2 — second read, after the review fixes

Subject `origin/packet/STORAGE-RETIRE-2` at `4dcb3e015` (code head `ebc11cf7e`), which merges BATCH-248B `3f1ca0002` and BATCH-247 `5ff507414`. Join target `origin/packet/BATCH-249` at `12dfe062d`; main `445dcc0cf`. First review: `STORAGE-RETIRE-2.prev.md`. Read-only (`git show/diff/grep/merge-tree`). **Nothing was executed.** `mat` = `packages/postgres-provider/src/module-storage-materializer.ts`, `cs` = `customization-service.ts`, both at the subject.

## Verdict in short

Every first-round item is closed in code, and the two that blocked (F1, F3) have a real test and a control that mutates the named line. I found no sequence in which the new clean-up drops, archives or un-roots storage that a live release, a reviewed change, a rollback or a person's record needs. What is left is small and none of it is silent harm, so it can be fixed at the join (J1) and before the default changes (J2) rather than in another lane round. **Conditions on the ACCEPT: J1 is applied at the join (a hand edit to a Critical file), and J2 and J3 are settled before the default changes.** Storage reviews stay off by default; the list for turning them on is section 5.

## 1. Each item: closed, tested, controlled?

| Item | Closed in code | Test | Control |
|---|---|---|---|
| F1 act only on settled plans; lock and re-read emptiness | Yes, except the lock timeout (J1) and failed attempts (J3): `settled` = every generation of the target `EXPIRED` (`mat:4490-4497`), used for convergence, abandoned options and the leftover relaxation (`mat:1768-1793`, `:4953-4958`); `LOCK TABLE ... ACCESS EXCLUSIVE` and a second size read before any ALTER (`mat:1936-1944`) | Two companies in the window; B then goes live and saves | `never-converge-over-unsettled` genuine; `converge-only-empty-tables` now mutates the one helper both reads use |
| F2 a lapsed or withdrawn review stops being a root | Yes (0210 reader clause; release under the request lock) | Through the staff worker: lapsed, withdrawn, and the approval/lapse race in two sessions | `lapsed-…`, `withdrawn-…`, `lapse-waits-for-approval` genuine |
| F3 application is the guard | Yes | "On hold" through the real gateway and interpreter after "Paused" is live; asserts `MODULE_ENUM_VALUE_INVALID` (read: `test/helpers/module-storage-gateway-write.ts`) | Re-pointed; the mutant stores the row, so it reds on the real harm |
| F4 cache and cost | Least recently used, trimmed after a check, bound 512; cold run measured; waiter budget stated | Unit test | genuine |
| F5 unreadable plan | Partly, see R3 | Yes | genuine |
| F6 swapped-from history | Yes (0210, second branch) | Yes | genuine |
| F7 wording, requiredness tests, partition sentence | Yes | Yes | n/a |
| F8 no other company's identifiers; staff sentence | Yes, see J2 | Sentence asserted | n/a |
| F9 docgen copy | Yes | Copy scenario | genuine |

Tests I read in full: the two-company window, the gateway write, the staff lapse/withdraw and the race. F4, F5, F6, F7 and F9 tests: by title and by the control's kill string only.

Residuals, worst first, with the smallest fix for each:

- **J1 (fix at the join, one line).** `mat:1936-1938` says "the transaction's lock timeout applies", and ruling 2 asked for the existing timeout. None is set at that point: `lock_timeout` is only set inside `rebuildSearchKey` (`mat:7907`), which runs later, and I found no role or pool default (grep). So the `LOCK TABLE` waits without limit while the one storage lock is held for every company, behind anything that holds a lock on that table. Fix: `SELECT set_config('lock_timeout', SEARCH_KEY_REBUILD_LOCK_TIMEOUT, true)` before the `LOCK TABLE`. Other ALTERs in prepare have the same exposure already; this one was promised a bound.
- **J2 (fix before default-on).** Every materializer refusal, `MIGRATION_LOCK_TIMEOUT` included, becomes the terminal `STORAGE_REFUSED` (`cs:4463-4472`), whose new sentence tells the author to rename the field or drop the calculated value. For a busy lock that is wrong advice, and with the 0.25 s waiter it will be a common refusal once several people work. Fix: the worker returns `RETRY` for `MIGRATION_LOCK_TIMEOUT`.
- **J3 (inferred; settle before default-on).** A table created by a generation that entered go-live and failed (`IN_ATTEMPT`/`RECONCILING`, target no longer a root once its attempt is terminal) is not in `unsettledTables` (`mat:1789-1793` covers retired plans only). If a settled plan also names that table and it is empty, a third design converges over it. I did not trace whether the failed target can still go live on the same generation (`loadGeneration` admits both states). If it can, this is F1 through another door: green go-live, saves refused. It needs a failed attempt that applied nothing in the attempt (otherwise its leftovers already refuse every prepare). Fix: refuse convergence of any table while a generation in `IN_ATTEMPT`, `RECONCILING` or `READY_TO_SWAP` with a non-root target exists whose prepared elements name it (`module_storage_element_applications` has the names, as F5 uses them).
- **R1 (ride).** The choice-option half of F1 (`...unsettled` in `mat:1780-1785`) is right by reading but has no test or control; the two-company test covers tables only. Fix: mutant drops `...unsettled`; assert that A's "add D" over B's unrecorded "add C" is refused.
- **R2 (ride).** The reader clause has controls only for "must stop being a root". The three conditions that keep a root (no approval, generation `EXPIRED`, never swapped) are shown by the race test and by reading, not each by a control. Fix: one control per condition on the lapse test.
- **R3 (ride, decide at the first renderer bump).** F5 removes only `surplus` entries. An unreadable plan that widened a live choice check still leaves `altered managed constraint` for everyone. And the match is by recorded name only, not shape (`mat:4666-4678`): a named leftover is accepted in any shape (out-of-band only).
- **R4 (ride).** Through the staff worker only a choice field is revised after a lapse. A record type revised after a lapse (convergence) is shown in the materializer harness only. Fix: one more step in `staff-revise-after-lapse`.

## 2. Can clean-up now remove something still needed?

**Found none.** What I checked:

- Nothing new drops or archives. The only `DROP` on the new paths is the search-key generated column on a table proven empty under `ACCESS EXCLUSIVE`. Reference counts are bookkeeping (`mat:7389-7431`); no code acts on a zero.
- A preparation stops being a root only when all hold (0210): no approval; its one generation (`preparation_id` is unique, `0007`) is `EXPIRED`; that generation is past its own `expires_at` or its staff request is withdrawn or spent; and history never shows its target swapped in or out.
  - *Live release*: the pointer branch is untouched.
  - *Reviewed change, approved or in flight*: the new clause never fires while an approval exists. (The older rule is unchanged: an approval whose attempt ended stops being a root; see J3 for what that leaves.)
  - *Pending review*: generation is `PREPARED`, stays, even after the window passes, until the worker's release runs.
  - *Rollback target or anything that held people's records*: history keeps it.
- `EXPIRED` is written in three places: the release function (under the request rows' lock, after reading that no approval exists) and two orphan clean-ups that act only when no preparation row exists (`cs:4286`, `:5268`). A staff approval needs a `PREPARED`, unexpired generation (`0207:776-778`), and the claim trigger takes the same lock first (`0207:621-634`). So an approval cannot follow an expiry, and an expiry cannot pass a held approval. An `EXPIRED` generation cannot enter an attempt.
- A release committing `EXPIRED` in the middle of another company's prepare: the prepare read roots first, so the plan is still accounted there; later reads only see it retired. The mix errs to "not abandoned, not converged".
- Inferred, not shown, very narrow: an upgrade preparation (no staff patch) is approved without a generation check. If `cs:5268` retired its generation and the preparation row still landed afterwards, it would stop being a root at `expires_at` and become one again on approval, then fail its attempt. No data at risk; loud. If wanted: restrict the `expires_at` branch to staff-review preparations.

## 3. Time under the one storage lock

- Record's numbers (sandbox, real application; 0 / 10 / 100 abandoned changes): prepare warm 0.36 / 0.53 / 1.2 s; first prepare after a restart 0.36 / 1.4 / 7.4 s; live check 0.24 / 0.40 / 1.8 s.
- A second prepare or go-live waits about 0.25 s (6 tries, 50 ms apart) and is then refused. So the whole hold time is refusal time for every other company; see J2 for what the person is told.
- Growth is still linear, about 9 ms per abandoned change warm. After F2 every lapsed or withdrawn review is an abandoned change, so 100 is an ordinary number, not a stress number. No limit was raised; the test's 10 s bound is kept.
- New work under the lock is small (one history read per company with leftovers, one name query per unreadable plan) except J1, which is unbounded.
- Not measured: the new reader clause. It runs on every root read (several per prepare, per company) over preparations, which are never deleted, with a request and a history lookup each. The cost test's abandoned changes are copied generations without preparation or request rows, so this growth is not in the numbers.
- Not done, as the record says: warming the cache outside the lock.

## 4. Joins onto `origin/packet/BATCH-249` that need hands

Main and BATCH-249 already contain BATCH-248B and BATCH-247. `git merge-tree` against BATCH-249 gives six conflicts and several silent joins.

1. **Migration number (silent).** `0210_storage_ever_active_releases.sql` sits beside BATCH-249's `0210_posting_rule_step.sql`; BATCH-249 uses 0210 to 0214. Renumber to 0215 with `scripts/renumber-migrations.mjs`. Four controls name the file path (`swapped-from-was-live`, `lapsed-…`, `withdrawn-…`, `lapse-waits-for-approval`), and the record-claim's `changedPaths` names both 0204 and 0210: check the script rewrote them.
2. **Functions.** BATCH-249's 0210 to 0214 do not redefine `module_storage_read_kernel_live_roots`, `staff_review_generation_released`, `staff_review_request_spent/open`, `staff_release_terms` or `staff_review_claim` (grep), so the packet's bodies are still built on the newest. Re-check if anything lands in between.
3. **Schema snapshot (silent).** `db/schema.snapshot.json` auto-merges, and BATCH-249 changed it by about 2,400 lines. Regenerate from CI; do not trust the text merge. The release replay snapshot (`fresh-tenant-full-replay`) was not regenerated in the lane.
4. **Conflicts.** `.github/workflows/ci.yml`, `CI-EVIDENCE-ATTEMPT-1` and `CI-EVIDENCE-DOWNLOADS-1` manifests: take BATCH-249's side (the packet only carried BATCH-248B's spelling). `package.json`, `test/helpers/reachability-producers.ts`: take BATCH-249's, then `node scripts/regen-shared.mjs` (producer order). `test/architecture/expected-red-live-target.test.ts`: by hand, keep both sides' entries.
5. **Shard tags.** BATCH-249 moved `module-storage-retired-generation` to `postgres-77` and others; the packet's files carry 135, 156, 161 and composed. Run the shard budget preflight.
6. **Clean but worth one look.** `cs` auto-merges with the `#retireGeneration(orphan…)` call removed (checked in the merged tree); the reader count 6 in `module-storage-transition.test.ts` survives; the interpreter control's line exists on BATCH-249 (`:17647`). BATCH-249's new `contend` helper in the retired-generation test uses `refusal` and `prepare`, which now come from the harness: typecheck after the merge. Run `expected-red validate`.
7. `docs/operations/staff-signin.md` on BATCH-249 still says "Keep `no-storage` until packet STORAGE-RETIRE-2 is installed". Replace that with the list below when this lands, or it reads as permission.

## 5. What still stands between landing and `STAFF_ERP_DRAFTING=on` by default

In order. Items 1 to 4 block; 5 to 9 should be decided; 10 is the flip.

1. **The joined tree green in full CI**, with J1 applied and both snapshots regenerated.
2. **J2: a busy storage lock must be a retry**, not a refusal that says "rename it".
3. **A go-live that started and failed.** Its leftovers are unaccounted for every company (named, not healed), and J3. Also, a generation left `IN_ATTEMPT` or `RECONCILING` from the current live release makes every later storage review of that company `ANOTHER_REVIEW_PENDING` (`0207:432-436`) until some other change goes live; that last part is by reading one predicate. The way out today is an operator. Needs: account or retire a failed attempt once its outcome is terminal, or an owner-visible "try again".
4. **The same label with another type** is still refused; the way out is another label. FIELD-ID-CHOICE (approved, own packet) is the fix. Until then one company's refused "Amount (number)" refuses another company's "Amount (text)" on a shared record type.
5. **One staff-path run of a record type revised after a lapse** (R4), plus R1's control.
5a. **The heal depends on the worker's pass.** A lapsed review stays `PREPARED` and a root until the release runs. With the worker down, the revised change is still refused. Say so in `staff-signin.md`, or let the reader see a spent request without waiting for the release. Related: a review that was approved and whose go-live was refused before storage ran keeps a `PREPARED` generation that nothing expires, so its record type reads "still being prepared for review" for good (inferred).
6. **A released request reads open again.** 0207's release resets `updated_at`, so a window-lapsed request counts as waiting for another 23 hours (record follow-up 4). Inferred effect: it sits in the approver's list and in the author's count though it can never be approved. Fix: do not reset `updated_at` there.
7. **Cost growth.** Every "No" now adds an abandoned plan for good. Decide the count at which someone is told (with the 1600-column note), and warm the cache outside the lock so the first change after a restart does not hold it for seconds.
8. **A release that was live and is no longer the pointer** has its columns reported as surplus for everyone (the was-live test asserts this). Inferred: if an owner can ever move the pointer back, the next storage change is refused. Confirm no owner path does that, or account once-live plans.
9. Choice-field writers other than the interpreter (import, workflow, AI tools, linked moves, definer SQL) are traced by reading only, by the lane and by me. One gateway test per writer kind before a second company shares a table.
10. The flip itself: `apps/api/src/staff-main.ts:475`, `docs/operations/staff-signin.md:31`, and the tests that assert the `no-storage` screen sentence.

## What I only inferred

- J3 (whether a failed target can go live again on the same generation), section 2's upgrade-preparation edge, and section 5 items 3 (the lock-out), 5a (second half), 6 and 8.
- Disclosure the record lacks: no GRANT was added, but `platform.staff_review_generation_released` (executable by `north_star_activation_verifier`, definer) now writes `module_storage_generations`, which only the materializer login wrote before. It can only set `PREPARED` to `EXPIRED` for a spent request with no approval.
- That nothing outside the repository sets a default `lock_timeout` for the materializer login (J1).
- That `renumber-migrations.mjs` rewrites control file paths.
- All gate counts, timings and red controls are the lane's; I read the mutations and the assertions they kill, and ran none.
- BATCH-249's 56-line change to `cs` was not read line by line, only that the merge is clean and the release call survives.
