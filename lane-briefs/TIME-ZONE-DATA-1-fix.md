FIX LANE TIME-ZONE-DATA-1. Continue branch packet/TIME-ZONE-DATA-1 from its current tip (git fetch origin; git switch packet/TIME-ZONE-DATA-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/TIME-ZONE-DATA-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ROUND 2 (only B1-B3 of the Round 2 section are open; round-1 items are closed, keep them). Rulings: B1 move the fold case to America/Denver (a zone that still repeats an hour) and re-run both COMMS-1 reminder controls red and restored, updating the manifest name/namePattern if the title changes. B2 add 'docker start <container>' before the dump, plus the host-installed PostgreSQL clause (update the OS tzdata package and restart). B3 print the ZoneDataOutOfDate sentence on its own on pnpm dev, as staff-main does, with one assertion. Also fix the two stale comments (operations-agent.test.ts:240, report-analysis.test.ts:798). Keep record-import.test.ts on America/Denver. Small round: aim to finish within 90 minutes.

===== REVIEW =====
VERDICT: REVISE 0966c049d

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

## Round 2 (0966c049d)

Confirm round. Subject `origin/packet/TIME-ZONE-DATA-1` 0966c049d; delta `71b272525..0966c049d` (6 commits, 31 files). Fix brief read from `origin/claude/lane-briefs:lane-briefs/TIME-ZONE-DATA-1-fix.md`. Read-only: `git fetch`, `git show`, `git diff`, `git grep` in `~/2rain-fix242`. Nothing run: no Node, no tests, no container. Everything below comes from reading the code. Where I state behaviour, I traced it by hand. I take the gate counts as the record reports them. The scan covers the tree at 0966c049d (base d6ab00f76). It does not cover tests added on main or on batch-250 since then.

**Verdict: REVISE (small).** Both round-1 blockers are closed:
- The guard runs in every entry that serves people or writes, and a test finds entries from the code.
- Every call site has a control, and readiness reports what it measured.

Three things are left, all a few lines each:
- **B1:** the new zone data turns an existing control of another packet false.
- **B2:** the README's data-keeping route fails at its first step on the path the owner will actually hit.
- **B3:** on that same path, the refusal arrives wrapped in a stack trace, not as the plain sentence.

### B1. A control this packet turns false (question 3)

`test/evidence/COMMS-1-deadlines.expected-red.json:203-221`, control `comms-reminder-earlier-offset`:
- **The mutation:** `packages/canonical-model/src/civil-calendar.ts:50` `ms = Math.min(...candidates)` -> `Math.max`.
- **What should kill it:** only `test/unit/reminder-deadline.test.ts:24-34`, "Edmonton civil subtraction uses … the earlier offset in a fold". That test's fold is Edmonton 2026-11-02 01:30 minus one civil day, which is 2026-11-01 01:30.

Why it now survives. Under 2026f, Edmonton has no fold on 2026-11-01. In `resolveBoundary` (`civil-calendar.ts:40-50`), the offset two days before and two days after are both −6, so the two candidates are equal and `min == max`. The gap half of the test takes the `ms = hi` branch, which the mutation does not touch. With the mutation applied, the test still passes (07:30Z either way), so the control no longer reproduces: a false control, and the "earlier offset in a fold" claim loses its proof. I traced this by reading; I did not run it.

GitHub CI will not show it: evidence.yml and main-evidence.yml run only controls whose manifest a change adds, changes or names. A full `evidence:expected-red --run`, or the next change to COMMS-1, will show it red.

Fix: move the fold case to a zone that still folds on that date, for example America/Denver, where the same civil times and offsets still apply. Then re-run both COMMS-1 reminder controls (MUTATION_RED). If the test title changes, update the manifest's `namePattern` and `name` with it (names are global). The sibling control `comms-reminder-first-valid-in-gap` (the 2026-03-08 gap) is unaffected: Alberta still sprang forward that day.

### B2. The data-keeping route breaks at step 1 (question 4)

`zone-data/README.md:54-55`, step 1: `docker exec <container> pg_dumpall …`. The owner reaches the README because `pnpm dev` refused. That refusal runs `shutdown(1)` (`apps/api/src/main.ts:96` -> `:154` `stopContainer`), so the container is already stopped and `docker exec` fails with "is not running". It fails loudly and loses no data, but the documented route does not work as written.

Fix: start with `docker start <container>`, then dump, then `dev:stop` and continue as written. While there, add one clause to `docs/operations/staff-signin.md:51-56` and the PostgreSQL sentence (`zone-data-guard.ts:34-35`): a PostgreSQL installed on the host (not in a container) is fixed by updating the OS `tzdata` package and restarting PostgreSQL.

### B3. On `pnpm dev`, the refusal is not the plain sentence (question 2)

`apps/api/src/main.ts:85-96` writes every start failure as `COMPOSED_APPLICATION_START_FAILED ${error.stack}`. A demo database still on the 16.14 image gives `COMPOSED_APPLICATION_START_FAILED ZoneDataOutOfDate: Time-zone data is out of date: PostgreSQL …`, followed by a stack trace. That is the most likely way the owner meets this guard. staff-main already prints a `ZoneDataOutOfDate` message alone (`staff-main.ts:682`).

Fix: do the same in main.ts's catch (print the message alone when `error instanceof ZoneDataOutOfDate`), plus one assertion. The Node half is already plain on this path: `main.ts:20` exits through `refuseStaleNodeZoneData()` before this catch.

### What ran versus what I read

- **The lane ran** (record, Gates), on vendored 2026f with apt PostgreSQL tzdata 2026e:
  - round 1: full `test:unit` (5+939+850+1008+479), `test:compiler`, `test:integration`, and the PostgreSQL files record-import 2/2, x30-approval-block 30/30, date-time-field-window-index, calculations-joint-price, entered-units-receipt, line-rows, price-lists 7/7, report-reader-bounds, document-templates, billing-binding-possession and rental-invoice-journey;
  - round 2: full `test:unit` (5+939+853+1016+479) with the variable unset (run-suite.sh supplied it), plus the staff and composed PostgreSQL files listed in the record.
  - So every unit hit below is also covered by a green run. reminder-deadline passing there is exactly why B1 is silent.
- **Read only** (not run on the new data): operations-agent (agent suite), report-analysis (round 1's compiler run), workspace-contract and the browser specs. Also every expected-red control of other packets except HARDEN-1, OWNER-ACTIVATION-2/3, DOCS-1 and TRAIN-10, which the lane re-ran.

### Question 3 first: old-rule tests that would fail on the new data

**Tests that would fail on GitHub CI: none found.** **Controls turned false: one (B1).** Method: I listed every test and fixture line with an instant from Nov 2026 to Mar 2027 or later in winter (264 lines, `test/**`, `apps/web/test/**`, `packages/**/test/**`). I also grepped `-25200 / -28800 / -21600`, `MST|MDT|PST|PDT`, `-07:00 / -08:00`, `UTC[−-]0[78]` / `GMT[−-][78]`, `7 * 3600`, and fall-back, spring-forward and "repeats" wording. I also grepped every other packet's `test/evidence/*.expected-red.json` for Edmonton, Vancouver, offsets and candidate-selection mutations, and read the hits: COMMS-1 (B1), G15-PRICE-DATES (a 2020 date), LINKED-STEP-S1/S2 (an explicit-offset instant outside the booked hours either way), REPORTS-1-s2 (same buckets), X30 (Toronto against Edmonton still differ), BOOKING-SLOT-UI-1 (Berlin) and X7-DATE-MATHS (Toronto). Then I read every hit that is in America/Edmonton or America/Vancouver, plus the composed-app tests: `apps/api/src/composition-root.ts:150` makes Edmonton the composed app's business zone.

- `test/postgres/record-import.test.ts:376,382,420,477`: **already changed in round 1** (71b272525) to America/Denver, which still repeats 01:30 on 2026-11-01. At 0966c049d the -25200 case is Denver (lines 376/382/477), and the lane ran record-import 2/2 on the new data in round 1. On `origin/main` and on the base d6ab00f76, the same case is still Edmonton, at lines 374/380/475. I infer that the other lane's red came from a tree without this packet; its line numbers (382/477) match neither tree exactly. Integrator: when merging, keep the Denver side. The Alberta side of that proof is now `test/unit/zone-data-guard.test.ts:178`: Edmonton 01:30 at -25200 is refused with `DATE_TIME_OFFSET_INVALID`, and offsets are `[-21600]`.
- Already corrected by this packet: `test/postgres/x30-approval-block.test.ts:526-531` (15:00Z) and `test/postgres/date-time-field-window-index.test.ts:274` (16:15Z). The billing goldens go through `test/helpers/billing-zone-data-label.ts`, which round 1 read as not weakened.
- Checked and passing on both rule sets. The civil date or instant comes out the same under 2025c and 2026f:
  - `test/compiler/report-analysis.test.ts:798-820`: Dec 1 01:00Z is still Nov 30 at 19:00 local.
  - `test/agent/operations-agent.test.ts:240-257,335-337`: 07:00Z is 01:00 local, still Nov 17; 10:00Z is 04:00, before the 06:00 boundary.
  - `test/postgres/price-lists.test.ts:980`: still Nov 30.
  - `test/unit/workspace-contract.test.ts:838`: the day map is injected.
  - `test/unit/reminder-deadline.test.ts:24-34`: the same 07:30Z (which is the cause of B1).
  - The civil `2026-12-01T09:00` Edmonton entries in `calculations-joint-price:159`, `entered-units-receipt:180` and `line-rows:162` assert no instant.
  - `test/unit/record-import-csv.test.ts:203` passes the entry through without resolving it.
  - Everything else is Toronto, New_York, UTC, Etc/GMT, Denver or Los Angeles.
- Tests that pass but now prove less: `test/unit/reminder-deadline.test.ts:24`, which is **B1**: its control is now false.
  - The comments at `operations-agent.test.ts:240` ("UTC-7 in November") and `report-analysis.test.ts:798` ("18:00 MST") are out of date. Their values still hold.

### 1. Round-1 findings, entry points and the variable

| Round 1 | Closed? | Where (0966c049d) |
| --- | --- | --- |
| R1: staff server unguarded | **Yes** | `apps/api/src/staff-main.ts:70` `refuseStaleNodeZoneData()` is the first statement of `main()`, so it covers every mode: services, erp, worker, activations, decisions/activate, identity, invite/installer, contact, contact-provision/restore, scanner. Every database URL a mode opens goes through `databaseSetting()` (`:58-65`), which runs `assertZoneDataCurrentAt` once per URL: `:90,120,170,195,212,361,440,508,543,563,626`. The staff ERP root checks again at `apps/api/src/pilot-composition-root.ts:87`. A `ZoneDataOutOfDate` is printed as its own sentence, not the generic setup line (`:682`). |
| R1: agent, customize, other CLIs | **Yes** | `agent-cli.ts:42,91`, `scripts/customize-cli.ts:53,74`, `receipt-sealer.ts:563,570`, `scripts/fake-hosted-card.ts:32,42`, `postgres-provider/src/migrate.ts:12,19`, `main.ts:20`, `measure-page.ts:33`, `web/src/demo-server.ts:9`, `web/observability/server.ts:12` (Node side; the database side runs on each `/readyz`). |
| R1: scripts lack the variable | **Yes** | `apps/api/package.json` dev, agent and staff; root `start`, `customize`, `db:migrate`, `agent:eval` and the six `sealer*` scripts; `apps/web` `serve:shell-fixture`. All use `${ICU_TIMEZONE_FILES_DIR:-…}`, with a relative path that is correct for the directory pnpm runs each in. `scripts/run-suite.sh:20` defaults it for local suites. |
| R1: staff-signin.md silent | **Yes** | `docs/operations/staff-signin.md:42-56` explains what happens, the variable for a service unit started without the script, and the PostgreSQL route that keeps the data. |
| R1.4 / R2: nothing fails if unplugged | **Yes** | 15 controls. One per call site: readiness.ts, composition-root, pilot root, staff-main Node check, staff-main database check, agent-cli through the entry list. Readiness returns `{node, probesAgreed}` (`readiness.ts:44`, `health-server.ts:72-82`), never a constant. |
| R1.4: the line-302 test claims more than it checks | **Yes** | `test/unit/zone-data-entries.test.ts` finds entries from package scripts, `dist/` names in scripts and docs/operations, and files that install signal handlers. Each is listed as checked, exempt with a reason, or part of an entry. It then starts each checked entry without the variable and expects the exact sentence and exit 1. |
| Wording: "out of date" for newer data | **Yes** | `zone-data-node.ts:136`. Only an answer equal to `olderOffsetMinutes` says "out of date"; any other answer says "Time-zone rules differ … Follow 'When a government changes a zone'". Control `zone-newer-data-wording`. |
| README / dev:reset | **Yes** | See question 4. |
| L1-L6 | Yes | README states what the readiness host does and does not see, and names analysis-fixture.yml; run-suite.sh sets the variable; L6 controls added. |

Where the variable is set:
- CI: workflow `env` in ci.yml:43, evidence.yml:72 and main-evidence.yml:26. analysis-fixture.yml runs Python and two architecture tests that convert no time. Its absence there is recorded in the README.
- Dockerfiles: the only one is `analysis/image/Dockerfile`, a Python analysis image with no Node product process. There is no product container image to update.
- Test helpers that start servers: `erp-process.ts`, `staff-erp-process.ts`, `staff-worker-process.ts`, `document-http`, `dev-environment`, `migrations`, `customization-boot…` and `staff-owner-activation-recovery` all pass `...process.env`. `staff-services.test.ts`, the one that starts staff modes with only PATH, now passes the variable through (`:176,221,325`). `assistant-endpoint` X15 keeps the real Node check and stubs only the database half. The browser specs pass `...process.env` (inferred from a grep of their `spawn` calls; not run). The staff supervisor passes every setting except other services' database URLs to its children (`staff-services.ts:173-185`), so the variable reaches them.
- Children with no variable: the customization sandbox and the PDF check run on 2025c and convert no time. That was accepted in round 1 and is recorded.

### 2. The guard

What it checks:
- Node (`packages/runtime/src/zone-data-node.ts`): Edmonton at 2026-12-15 and 2027-01-15 (−6; the old answer was −7), Edmonton at 2027-07 (−6), Vancouver on the same two winter dates (−7; old −8), Asunción at 2025-07 (−3), and Toronto in January and July (−5 and −4) as the control. A version label older than 2026c is also refused.
- PostgreSQL (`zone-data-guard.ts:38-58`): the same probes through `AT TIME ZONE`, so the session's own zone setting cannot change the answer. An unknown zone is reported with the sentence.

What I checked about it:
- Both sides must pass. A half-updated install refuses.
- **Can it pass on stale data?** Only for zones it does not probe; the README says so. For Edmonton and Vancouver, no: a 2025c answer fails the first probe (shown by the `zone-guard-*-offsets` controls).
- **Can it refuse good data?** A host whose Node has newer ICU of its own passes: the probes are exact offsets and the label comparison is `>= 2026c`. When the scripts point a newer host at the vendored 2026f files, Node uses 2026f, which still passes. It refuses only data whose probe answers differ, and then with the "rules differ" sentence, which fails closed, as round 1 asked.
- **Edge:** `process.versions.tz` undefined is refused even when the offsets are right. That only happens on an unusual Node build. Acceptable.

The refusal sentence itself is plain (but see B3 for how `pnpm dev` wraps it). It names the zone, the instant, both offsets, the variable's current value (or "not set") and the absolute vendored path. A test pins the exact text.

### 4. README and dev:reset

Apart from B2:

`zone-data/README.md:47-71`, the route that keeps the data: back up (`pg_dumpall`), `dev:stop`, `docker rm` the container only, then `pnpm dev`. I read `apps/api/src/main.ts:185-203` and `dev-container.ts:63`. `pnpm dev` runs a new container from the pinned digest on the existing `<name>-data` volume, so the route matches the code. `dev:reset` appears only as "throws the demo's data away: use it only when the data does not matter".

Neither sentence sends anyone to dev:reset:
- the PostgreSQL fix (`zone-data-guard.ts:34-35`), asserted by `doesNotMatch(/dev:reset/)` at `zone-data-guard.test.ts:132`;
- the "differ" sentence, asserted at `:166`.

The record says honestly that the route was not run. The orchestrator's laptop measurements replace "not verified". The remaining `dev:reset` mentions elsewhere in the tree are older packet records and ADRs that this packet does not touch.

### 5. Controls and assertions

- I read all 15 mutations against the tests they name. Each one breaks the line it names, and the named test fails for the stated reason.
  - With the start-guard deletions, the stubbed pg (`test/helpers/stale-zone-data-postgres.ts`) answers only the probe query. A skipped check therefore reaches another statement and fails with "no database in this test", not with the expected `ZoneDataOutOfDate`.
  - The readiness control swaps in a constant measurement, so the stale-data case loses its rejection.
- No assertion was weakened or removed in the delta. The two removed `assert.equal` / `assert.match` lines in `zone-data-guard.test.ts` were replaced by stricter ones: an exact full sentence instead of a prefix match, plus `doesNotMatch(/dev:reset/)`. `observability-health.test.ts:55` now expects the measured values instead of the constant.
- The record-claim head `aa13ac8c1` is the last code commit. 0966c049d changes only the record, which follows the same convention as round 1.

### Lower notes (not blocking)

- N1, N2: moved into B2.
- N3. Some staff database URLs are not checked separately: `STAFF_APPROVAL_DATABASE_URL`, `STAFF_WORKER_RUNTIME_*`, `STAFF_MATERIALIZER_*`, `STAFF_MODULE_RUNTIME_*`, `STAFF_WORKFLOW_WORKER_DATABASE_URL`. I infer they are normally the same server as a URL that is checked. Harmless today.
- N4. `zone-data-entries.test.ts:298` asserts that the pinned Node's built-in data is older than 2026c. It will fail on purpose when Node is upgraded, with a clear message. That ties into the filed Node-pin follow-up.
- N5. The same test starts 10 `tsx` entries in parallel, each loading its full import graph before the check runs, with a 60 s timeout. Watch it on a slow runner.
- N6. Comments and test titles noted under question 3.

### Not checked

- Nothing was run. The data-keeping route, the new image and the gate counts are as the record and the orchestrator report them.
- The vendored files and the image contents: the orchestrator measured these.
- Whether the full GitHub run is green: that comes with the batch's full CI.

### For the owner, in plain words

The two problems from last time are fixed. Every program the product starts now checks its time-zone data first. That includes the staff ERP you would run following the setup guide, its worker, sign-in, the installer and the command-line tools. If the data is old, the program stops with a message saying what is wrong.

Three small things are left:
- One old safety test from another feature now proves nothing, because Alberta no longer changes clocks. It needs moving to a place that still does, such as Denver.
- The README's backup step fails, because the demo database is already stopped when you get there.
- When the demo refuses to start, the message comes with a wall of technical text around it.

Each is a few lines. My recommendation: send it back for those three, confirm quickly, then land it with batch 250.
