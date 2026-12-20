FIX LANE TIME-ZONE-DATA-1. Continue branch packet/TIME-ZONE-DATA-1 from its current tip (git fetch origin; git switch packet/TIME-ZONE-DATA-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/TIME-ZONE-DATA-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
RULINGS (they win over the review):
- R1: every process the product starts checks its own Node data before it serves or writes anything, and refuses with the one plain sentence: staff ERP, pilot root, worker, sign-in, readiness, agent CLI, customize CLI, and any other long-lived entry file. Find the entry files from the code (package.json scripts, docs/operations, tools/ci helpers), not from the review's list, and put a test on that list: a new entry file without the check reds. Processes that open the product database also check the database side once at start.
- The operator should not have to remember a variable. Prefer that the entry finds zone-data/icu itself (measure whether setting process.env.ICU_TIMEZONE_FILES_DIR before the first date call is honoured by Node 22.22.2; if not, one re-exec with the same arguments, signals and exit code passed on, or the variable in every script). Where the variable is already set to something else, the check decides. docs/operations/staff-signin.md says what happens and what to do.
- R2: two controls, one per call site, each red when the call is deleted; readiness reports what it measured, never a constant.
- The sentence for data NEWER than the probes expect must not say 'out of date': say that the server's and the recorded rules differ, and name the README's steps. Still refuse.
- README and the sentence must not send anyone to dev:reset as the only way: dev:reset throws the demo's data away. Give the steps that KEEP the data (new container from the pinned image on the same volume; 16.14 to 16.15 is a minor update in place), say that a backup comes first, and test the data-keeping route if your sandbox allows, else say it is not run. Never touch a running demo.
- scripts/run-suite.sh sets the variable for local suites; staff-erp-process.ts must not hide a missing one: one test starts the staff ERP with the variable absent and shows what happens.
- Measured on the laptop by the orchestrator (put it in the record, replacing 'not verified'): the four vendored files are byte-identical to unicode-org/icu-data tzdata/icunew/2026f/44/le; the new image pulls, is PostgreSQL 16.15 on Alpine 3.24.4 and gives Edmonton 10:00, Vancouver 09:00, Toronto 11:00 for 2027-01-15T16:00Z; check:schema PASS (214 applied) on it; zone-data-agreement 2/2 and business-calendar 22/22 on it.
- Do not merge newer batch heads; the batch-250 integrator does that.

===== REVIEW =====
VERDICT: REVISE 71b272525

# TIME-ZONE-DATA-1 — Critical review

Subject `origin/packet/TIME-ZONE-DATA-1` 71b272525, diff `d6ab00f76..71b272525` (35 files). Read-only: git show/diff/grep in `~/2rain-fix242`, plus one local probe with the laptop's own Node 22.22.2 on the four vendored files extracted with `git archive` (no repository code run, no pnpm, no container, no hosted run).

The data itself is right and the mechanism works. Two things are not true yet: the guard is not on the server that the operations document tells an operator to run, and nothing proves the guard is wired where the record says it is. Both are small fixes.

## What I measured myself

Laptop Node v22.22.2, the four `.res` files from the packet (`sha256sum -c SHA256SUMS`: all OK):

| How Node was started | `process.versions.tz` | Edmonton 2026-12-15 | Vancouver 2027-01-15 | Toronto Jan / Jul |
| --- | --- | --- | --- | --- |
| no variable | 2025c | UTC-7 (wrong) | UTC-8 (wrong) | -5 / -4 |
| variable = absolute path | 2026f | UTC-6 | UTC-7 | -5 / -4 |
| variable = a directory that is not there | 2025c | UTC-7 (wrong) | UTC-8 (wrong) | -5 / -4 |
| relative `zone-data/icu` from the repository root, and `../../zone-data/icu` from two levels down (what `pnpm start` and `pnpm dev` do) | 2026f | UTC-6 | UTC-7 | |
| the same relative path from any other directory | 2025c | wrong | wrong | |
| worker thread started with `env: {}` | same as its process | | | |
| child process started with `env: {}` | 2025c | | | |

So: a missing or mistyped directory is silent, exactly as the record says; worker threads are safe; a spawned child that does not inherit the variable is back on 2025c. Asuncion 2025-07 is UTC-3 either way. Denver on 2026-11-01 08:30Z is UTC-7 (still repeats 01:30); Edmonton is UTC-6 there (no longer repeats).

## Findings that block

### R1. The staff server runs on the old data and nothing refuses (question 1)

- `apps/api/package.json:11` — `"staff": "node --import tsx src/staff-main.ts"` has no variable. `:10` (`agent`) the same. Root `package.json:23` (`customize`), `:27` (`agent:eval`) and `apps/web/package.json:16` (`serve:shell-fixture`) the same.
- `apps/api/src/staff-main.ts:48` (`main`) never calls the guard in any mode (`services`, `erp`, `worker`, `activations`, `identity`, `contact`, `scanner`). `apps/api/src/pilot-composition-root.ts` (the staff ERP: it serves the same record pages through `createSurfaceRuntimeServer`) has no call either. The only two call sites in the tree are `apps/api/src/composition-root.ts:165` (the loopback demo server) and `packages/postgres-provider/src/readiness.ts:36`.
- `apps/api/src/agent-cli.ts:93` opens the runtime with `openComposedApplicationRuntime`, which sits below the guard.
- `docs/operations/staff-signin.md:16,33-34,49` is the only operator document for running the product, and it says `corepack pnpm --filter @north-star/api staff erp`. It was not touched.

The staff ERP does resolve typed times: `pilot-composition-root.ts:43` serves `createSurfaceRuntimeServer` (`apps/web/src/app-server.ts:36` -> `surface-runtime.ts:9238,9314` `resolveTypedEntry`), and its record writes go `serving-gateways.ts:190` -> `PostgresModuleRuntimeInterpreter` -> `date-time-storage.ts:229` (`resolveTypedEntry`) and `:249` (`tzdbVersion: processTzdbVersion()`).

Concrete failure, today (2026-12-20): an operator follows staff-signin.md. The ERP process starts on 2025c, says nothing, and a booking typed as 10:00 in Edmonton is stored as 17:00Z with `tzdbVersion: 2025c` — the exact error this packet exists to remove. Their PostgreSQL is whatever `STAFF_RUNTIME_DATABASE_URL` points at (I assume an operator-run database; nothing in staff-signin.md pins an image) and is not checked either, so posting dates near midnight can land on the wrong day with no message. The staff worker (`staff worker`) applies sign-in activations and release upgrades; I found no wall-time conversion in it on a light read, so the exposure I can show is the staff ERP. The worker should still carry the cheap Node check so a later change cannot reopen this.

CI cannot see this: `test/helpers/staff-erp-process.ts:36` and `staff-worker-process.ts:22` start those processes with `...process.env`, which on CI carries the variable. Green there, wrong when started by the documented command.

The test meant to hold the line, `test/unit/zone-data-guard.test.ts:302` "every Node that CI or the product starts reads the vendored zone data", checks three workflow files and two scripts (`start`, `dev`). Its title claims more than it checks.

Smallest fix:
1. Call the Node half (`nodeZoneDataProblem()`, no database needed, microseconds) first thing in `staff-main.ts` `main()` for every mode and in `agent-cli.ts`; call the full `assertZoneDataCurrentAt(<runtime url>)` in the `erp` mode before it opens. A refusal then prints the same sentence.
2. Add the variable to the `staff`, `agent`, `customize`, `agent:eval` and `serve:shell-fixture` scripts (or state for each why it converts no time).
3. One paragraph in `docs/operations/staff-signin.md`: set `ICU_TIMEZONE_FILES_DIR` to the absolute path in the service's environment, and the database needs tzdata 2026c or newer.
4. Extend the test at `:302` to those scripts, and add a control that removes the `staff-main.ts` call (R2 b).

### R2. Nothing fails if the guard is unplugged (question 1/2; claim 4 of the record)

- Delete `apps/api/src/composition-root.ts:165`: no test imports `assertZoneDataCurrentAt` or starts the composed app against stale data. Everything stays green.
- Delete `packages/postgres-provider/src/readiness.ts:36`: `test/postgres/observability-health.test.ts:55` still passes, because `apps/web/observability/health-server.ts:69` writes `zoneData: 'current'` as a constant on any successful check. The unit test at `zone-data-guard.test.ts:269` hands the health server its own `check` that calls the guard directly, so it does not go through `readiness.ts`.

The four controls in `test/evidence/TIME-ZONE-DATA-1.expected-red.json` are genuine (I read each mutation against its named test), but they prove the guard's arithmetic and one line of ci.yml, not that any server runs the guard. Under the rule "only lost proof or a false control should block", this is the claim "runs before the composed app opens; readiness runs it" resting on no proof.

Smallest fix: two controls. (a) remove `readiness.ts:36`, killed by a test that drives `createPostgresReadinessProbe().check()` with a stubbed pool client returning the 2026b Edmonton row and expects `ZoneDataOutOfDate`; (b) remove `composition-root.ts:165` (and the new `staff-main.ts` call), killed by a test that starts with an injected stale answer and expects the sentence.

## Answers to the six questions

### 1. Does every process that computes a time get the variable?

| Process | Variable | If missing |
| --- | --- | --- |
| CI: every job of ci.yml, evidence.yml, main-evidence.yml (workflow-level `env`) | yes; no job uses a container, a checkout `path:` or `env -i`, so `${{ github.workspace }}/zone-data/icu` exists after checkout | unit test `:68` reds; composed app refuses |
| Control and evidence runs (evidence.yml `control`, `files`, `regen-snapshot`; main-evidence `control`) | yes | same |
| Playwright: specs call `startComposedApplication` inside the Playwright worker (no `webServer` block exists) | inherited from CI | refuses with the sentence |
| Demo server `pnpm dev` (`apps/api/package.json:7`), `pnpm start` (`package.json:29`) | yes, relative paths that are right for the directory pnpm runs them in | refuses with the sentence |
| `node scripts/start-production.mjs dist/apps/api/src/measure-page.js` (documented in that script's header) | no | refuses with the sentence (it goes through `startComposedApplication`) — loud, fine |
| Customization service | same process as the composed app | covered |
| Customization sandbox child (`packages/customization/src/sandbox.ts:168`, env holds only the wall-clock setting) | no — runs 2025c | silent, but `sandbox-worker.ts`, `sandbox-chain.ts` and `packages/compiler/src` contain no offset lookup, typed-time resolution or date formatter (grep: none), and compiled bytes do not depend on zone data (record claim 2). Acceptable; say so in the record |
| PDF check child (`packages/postgres-provider/src/document-content.ts:262`, `env: {}`) | no | converts no time (imports checked). Fine |
| Worker threads (`document-pdf.ts:61`, `logic-block-runtime.ts:68`, `workflow-isolate.ts:54`) | share the process's data (measured) | fine |
| Staff supervisor children (`staff-services.ts:208`) | inherit whatever the parent had | **silent for the ERP child — R1** |
| `staff erp`, `agent` (both resolve typed times) | **no** | **silent — R1** |
| `staff worker / identity / contact / …`, `customize`, `agent:eval`, `serve:shell-fixture` | no | silent; I found no wall-time conversion in the worker on a light read and did not trace the others — give them the variable or say why not |
| Readiness host `apps/web/observability/server.ts` | no script sets it | it reports 503 with the sentence — but see L1 |
| `.github/workflows/analysis-fixture.yml` | no line | runs two architecture tests that convert no time. Fine; note it |
| Local `pnpm test:*` on a laptop or cloud lane | no (`scripts/run-suite.sh` exports nothing) | loud: four unit tests red and every composed-app test refuses — see L2 |

Is the guard run by every long-lived process? No: only the loopback demo server and the separate readiness host.

### 2. The guard

- Instants are right. Edmonton 2026-12-15 and 2027-01-15 (UTC-6; 2025c says -7), Vancouver the same two dates (UTC-7; 2025c says -8), Asuncion 2025-07 (UTC-3), Toronto January -5 and July -4 as the control. I reproduced all of them (table above). The Edmonton 2027-07 probe distinguishes nothing (UTC-6 under every release) but is harmless.
- The SQL is sound: the offset is computed from two `AT TIME ZONE` results, so the session's own zone setting cannot change it; an unknown zone is reported with the sentence.
- Cost. Start: one extra short connection and one query. Each readiness probe: eight offset lookups on cached formatters (`date-time-field.ts:259`) and one small query on the connection already held. Negligible.
- Can it accept wrong data? Yes, within limits: it checks three zones. PostgreSQL has no release label, so any other zone that changed between its tzdata and 2026f passes. Node needs label >= 2026c plus the probes. That is a reasonable floor; say in the README that the guard proves these zones, not "current".
- Can it refuse correct, newer data? Yes. The probes are exact offsets at 2027 dates. If Ontario adopts permanent daylight time, or Alberta reverses, a correctly updated database is refused at start and readiness turns 503, with a sentence that says its data is "out of date" (`zone-data-guard.ts:103`) when it is in fact newer than the code. With both sides pinned in the repository this only happens through a commit, where the two tests catch it. On a staff deployment, where the operator patches their own PostgreSQL, it would be an outage once R1 is fixed. It fails closed, which is the safe direction; make the sentence honest ("differs from the release this version was built for") and keep the README rule. Not blocking.
- One side updated: both sides must pass, so a half update refuses to start rather than storing skewed times. Correct behaviour.

### 3. Stored data (ADR-0087)

Consistent with ADR-0087 ("the stored instant remains authoritative … after a time-zone database change"; record zone shows the captured civil value and offset).

- Schedules — "none twice, none skipped": holds. `calendarRecurrence` advances by civil-day key (`calendar-recurrence.ts:411,428`), the store's primary key is (schedule, civil date) (`0143_schedule_store.sql:59`), and `schedule_advance` refuses a key that is not after the last (`0162:245-249`). The claim path (`packages/runtime/src/schedule-work.ts:162` `scheduleCatchUp`, `:125` `scheduleOccurrencesThrough`) asks only for the occurrence after the claimed key; it never compares the stored due instant with a recomputed one. A `next_due_at` armed under 2025c fires one hour late once, then the next is computed from the key under 2026f. I found no path to a suspend or skip. Read, not executed.
- Quotes: `quote.ts:1063` keeps `pinned?.zoneData`, so a replay keeps its stored label and boundaries; a fresh quote records what the process really has. Truthful — and under R1 a staff server would truthfully record `2025c`, which is how you would find affected rows later.
- Reminders: `reminder-deadline.ts:97-98` records both versions. Truthful.
- Bookings across the change: a booking typed under 2025c for a winter 10:00 sits at 17:00Z. Under 2026f a new 11:00 booking is also 17:00Z and collides with it, and a new 10:00 one does not. The record says this (stored-data section, first bullet) and says there is no customer data. I agree nothing needs migrating today; the only live exposure is new rows written by the unguarded staff server (R1).
- Posting dates near midnight: `zone-data-agreement.test.ts` pins `business_day_of` at both sides of midnight for Edmonton and Vancouver with Toronto as control. Good.

### 4. Workflow files

- evidence.yml and main-evidence.yml: the env line and its comment only.
- ci.yml: the env line, plus matrix entry `50` moved from the main list to the tail (lines 712 and 762). The set of shards is unchanged; this is the regenerated longest-first order after `zone-data-agreement` moved from shard 50 to 61 (shard 50 was 381 + 98 + 1 = 480 s, the test grew to 5 s; shard 61 becomes 345 s). The record's header says "one env line each" — ci.yml is not quite that; fix the wording.
- No change to permissions, action pins, caches, concurrency or triggers.
- Side effect worth knowing: a workflow-level variable also reaches the runner's own JavaScript actions and Playwright's browser. Before checkout the directory does not exist, so they fall back silently. I see no harm; not verified on a hosted run.
- Image pin: the new digest `aa6cb33c…` is in all three places (`test/helpers/postgres.ts:14`, `apps/api/src/main.ts:20`, `scripts/perf/list-search-0.mjs:22`); the mirror fallback at `postgres.ts:102` reuses the same constant. The old digest `57c72fd2…` is gone from the tree. No tag-only image reference exists (the only `postgres:16.15-alpine3.24` text is `zone-data/README.md:15`). Three older documents still say "16.14" as history (`docs/decisions/salvage/g0-p4a-ephemeral-postgres-pattern.md:44`, `docs/design-notes/LIST-SEARCH.md:353`, `docs/operations/runtime-slos.md:13`) — leave them.
- I did not check the image contents or that the vendored files equal the official ones (the coordinator does that). I did confirm the files match their own `SHA256SUMS` and that Node 22.22.2 loads them as 2026f.

### 5. Tests

- Billing goldens: not weakened. `test/helpers/billing-zone-data-label.ts:23-24` first asserts that the label equals this process's data and that the digest it is about to replace is the real digest of the result; only then does it swap the one label and re-digest. Any other byte moving still reds the five goldens. On a 2025c process it is a no-op.
- record-import moved to America/Denver (`record-import.test.ts:376`): same assertions (`08:30Z`, offset -25200) through the same supplied-offset branch; Denver still repeats that hour (measured). Not weaker. Small loss: nothing now proves that Edmonton 01:30 on 2026-11-01 with offset -25200 is refused as an offset the zone no longer has. One line in the unit test would cover it.
- x30-approval-block (16:00Z -> 15:00Z), date-time-field-window-index (17:15Z -> 16:15Z, comment 19:00Z -> 18:00Z): the new values are the correct ones (measured offsets).
- observability-health: the added `zoneData: 'current'` is a constant (R2).
- New image and hidden expectations: `db/schema.snapshot.json` and the tests hold no server version string; the only `server_version` reader is the perf script's report. Alpine's libc has no locale collation and the record says the ICU package is unchanged, so I expect no ordering change — but the snapshot job and collation-sensitive tests have not run on 16.15 anywhere. The record says so. That is for the batch's full run to answer; treat a red `regen-snapshot` or list-order test there as this packet's.

### 6. Joining it to batch 250

The 250 packets (`BATCH-250A` a23913c4c, `250B` de180593c, `250C` 2d741e863) are cut from ee31a7a89; this packet is cut from d6ab00f76, which is 16 commits (31 files) ahead of that and is not in `origin/main`. Merging this packet into a 250 branch therefore also brings those 16 commits; the `message-catalog.spec.ts` conflict that shows up with 250A comes from them, not from this packet.

From this packet alone (merge-tree with base d6ab00f76), each of the three conflicts in the same two places:
- `package.json` — the `test:unit:core:2` line (this packet appends `test/unit/zone-data-guard.test.ts`).
- `test/helpers/reachability-producers.ts` — the `unit-2` list.

Where a text merge goes wrong:
1. Appending on both sides in different orders fails the architecture test that compares the script with the producer order. Resolve the producer list by hand, then run `regen-shared` rather than editing package.json.
2. `ci.yml`, `repository-hygiene.test.ts` and `packages/postgres-provider/package.json` merge cleanly as text, but the ci.yml matrix order is generated: after the merge run `regen-shared --check`. 250A adds `permission-by-name` (15 s) to shard 61, giving 360 s with this packet's 5 s — inside 480.
3. Every 250 branch still carries the old image digest in the same three files; the merge takes this packet's side cleanly. Check afterwards with `git grep 57c72fd2` (expect nothing).
4. Any test a 250 packet adds that asserts an Edmonton or Vancouver instant between November and March was written against 2025c and will red under 2026f. I grepped the three diffs: no such instant, and no new billing golden. 250B's `test/helpers/staff-issued-invoice.ts` reads "today in Edmonton" from PostgreSQL; with both sides on 2026f it agrees with Node.
5. Any new entry point or spawn a 250 packet adds needs the variable or the guard (R1's list is the checklist).

## Lower findings (not blocking)

- L1. `/readyz` is served by `apps/web/observability/server.ts`, a separate process. Its Node half tests that host's own data, not the ERP's. Scenario: health host started with the variable, ERP without — readiness says `zoneData: current`. The start guard is what protects the ERP, which is why R1 matters. State this in the README.
- L2. No test script sets the variable, so after this lands every laptop and cloud-lane run without an `export` shows four unit reds and refused composed-app tests. Loud, so safe; but lane briefs and `scripts/run-suite.sh` should set it (default it when unset) or lanes will report false reds.
- L3. `pnpm start` and `pnpm dev` use `VAR=value command`, which only works in a POSIX shell. Fine on WSL and Linux.
- L4. The guard's refusal wording when the database is newer than the code (question 2).
- L5. `zone-data/README.md:9-10` says CI sets the variable "for every job"; `analysis-fixture.yml` has none.
- L6. Controls exist for ci.yml's line only; evidence.yml, main-evidence.yml and the two scripts are checked by the same test but have no control. Cheap to add.

## Not checked

- The vendored files against unicode-org/icu-data, and the image's contents (coordinator).
- Anything on the new image: no container was started; schema snapshot and collation are unproven until the full run.
- No test was run; the record's gate numbers are taken as reported.
- Playwright's browser reading the variable.
- The 16 commits between ee31a7a89 and d6ab00f76.

## For the owner, in plain words

What it fixes: Alberta and BC stopped changing clocks, and without this the program stores every winter time typed there one hour off; the fix itself is correct and I confirmed the new data gives the right hours. What is still wrong: the fix and its safety check are on the demo server only — the staff server that the setup document tells you to run would still start on the old data and store times an hour off, silently, and no test would notice if the safety check were removed. My recommendation: send it back for that one round (a few lines plus two tests), then land it with batch 250.
