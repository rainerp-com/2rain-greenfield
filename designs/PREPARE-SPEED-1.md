# PREPARE-SPEED-1: a shorter wait between "Send for review" and "Ready", with every check kept

Design only, no product code. Read on 2026-12-22: `origin/main` `817c849c7`, `packet/BATCH-251L` `cacd284d7`, `packet/GO-LIVE-WAIT-1` `66a6ca0d3`.
Line numbers are on `origin/main`. RVS = `packages/postgres-provider/src/release-verification-service.ts`. No unmerged branch edits RVS, the clean-up order or `packages/compiler/src/verification.ts`.
Nothing was run for this design. Every "expected" number is worked out from earlier measurements and marked so.

## 1. What exists today

**The gap is real.** One preparation (GO-LIVE-WAIT-1, fourth purchase design, quiet machine):

| Step | Seconds |
|---|---|
| Queue, compile, storage | 0.1 + 3.5 + 0.5 |
| Scenarios, one at a time | 26.3 |
| Clean-up, 3 workers | 11.6 |
| Other checks, evidence, inserting the review | 2.0 |
| Until the open list shows "Ready" (it asks every 4 s) | 4.7 |
| **Total** | **48.5** |

**How a check runs.** `executeVerificationPlan` (`compiler/src/verification.ts:186`) walks the plan. `SemanticVerificationExecutor.execute` (RVS:2119) makes real records, tries good and bad input, and leaves the records there. `archiveProbeRecords` (RVS:2216) then reads and archives each one. Evidence is stored only after the clean-up succeeded (`#executeForPersist`, RVS:373).

**Why running them together was rejected** (PUBLISH-SPEED-2 section B, still right):
- A search probe passes only if a search for the hidden value finds **no** record at all (RVS:2897-2970). Uniqueness and list probes also see every live row. Another scenario's record can change the answer.
- One executor holds shared state: the counter behind every test value and request key (`#token`, RVS:4615), shared records, and the list of what was created.
- Under the only safe grouping inside one environment, 91% of the time sits in one group: 1.10 times faster at best.

**What that rejection did not look at: a second environment.** The grouping problem exists because all scenarios write into the *same* tenant environment. The database already separates environments:
- Module tables are shared, but each key and foreign key starts with tenant and environment, and row security is forced on both (`module-storage-materializer.ts:2040-2125`, `2175-2185`). Unique keys carry the scope columns (`:6132`).
- Request receipts and their lock are per environment (`trust/postgres-trust-service.ts:480-520`), as are the dated-price, document-number, structure and stock locks. Where a lock is keyed by company only (`quantity-mutation.ts:124`), a collision can only wait.
- A new environment gets its own empty release pointer by trigger (`0004_release_activation_contracts.sql:660-679`).
- The staff publisher's own login already inserts environments (`ensureScope`, `composed-application-runtime.ts:1563`), so no new grant is needed.

**What the clean-up proves.** It is more than tidying: the read before each archive refuses a release whose records cannot be read back (`VERIFICATION_PROBE_RECORD_UNREADABLE`), and each archive is a real audited write that can fail.

## 2. Options

**A. Lanes: the same scenarios, split over separate environments.**
One lane is the company's own environment. Two more are empty "checking areas" of the same tenant, which no person can enter. Each lane has its own executor and runs its share exactly as today, one at a time, then cleans up after itself.
- Costs: one migration (a marker and guards on environments), a lane runner, staging the candidate once per checking area.
- Could break: anything that lists all environments. Found one: `workflow_environment_ids()` (`0036:298-304`).
- Goes wrong if a scenario's answer depends on something only the company's environment has (roles, seeded default company). A real fault could then pass in an empty area. So the rule is reversed: a scenario runs in the company's environment **unless** it is on a closed list.

**B. Carry over results from the last verified release.**
- Costs: a new kind of evidence, changes to ADR-0020 and ADR-0033, a fingerprint of the running program (none exists: I found no build digest in the repository).
- Could break: trust in the evidence, if the key misses one input.
- Goes wrong when the key is made only from the design. Example: release 5 adds a field and is checked *before* its storage is finished at go-live. Release 6 changes a label. By design text nothing changed, but the tables now differ from what release 5's check saw. The key must hold the tables as they really were, not as planned.
- Per-scenario carrying ("only this record type changed") is **not provable today**: the program parses whole catalogs, and writes also read the page definitions (`module-runtime-interpreter.ts:1970`, `1985`, `7145`, `7677`). A scenario's own fingerprint covers only its own text (`projections.ts:3400-3404`).

**C. Show "Ready" before the clean-up, or archive in bulk with SQL.** Rejected.
- Goes wrong when an archive fails after the owner already approved: test records stay in the company's lists and a check that refuses today refuses nothing. Bulk SQL also skips the audit rows.

## 3. Decision

**Build A. Then B in one narrow, all-or-nothing form. Never C.**

**Which scenarios are independent.** Inside one environment: treat none as independent. In different environments: all of them, because neither can read or lock the other's rows. That is a property of the database, so it needs no proof per scenario kind.

**What may run in a checking area (closed list; everything else stays in the company's environment):**

| Kind | Checking area? |
|---|---|
| `searchableExclusion`, `enumReject`, `uniquenessFold`, `uniquenessExact`, `archiveRestrict`, `resolverAuthority`, `typedErrorSurface` | yes |
| `declaredEvidence` that calls an ordinary create, change, archive, restore or read | yes |
| `declaredEvidence` that calls an engine action, or lists a confirmed fact | no |
| `coupledRecord`, `formulaValidation`, `moveApprovalRefusal`, `linkedStepWitness`, any kind added later | no |
| Any scenario about the company record itself, or whose records need a template form | no |
| Any release that has a `coupledRecord` scenario (it reads real roles, `#candidatePolicy`, RVS:660) | whole release stays in one lane, as today |

The company-scope refusals (`verifyLegalEntityScopeOmissions`), the workflow checks and the logic examples run once, as today.

**Is anything checked less? No.** Every scenario still runs once on real PostgreSQL, on the same tables. The one difference is that a checking area holds no customer rows. Those rows can only make a probe fail by accident: the probe's own record carries the hidden value, so a field that is wrongly searchable is found without them.

**Before "Ready", all of this must be done:** every lane's scenarios passed; every record of every lane was read back and archived, with created = archived per lane; only then the evidence, the worker's witness and the review row. The only work that refuses nothing is clearing *other* abandoned drafts' leftovers (RVS, end of `#recoverLeftovers`). It costs nothing on a normal run, so it stays where it is.

**B, narrow form.** If *everything* a check can read is identical, reuse the whole last result; otherwise run everything. In practice this serves label and layout changes. The key, compared value by value, any missing value meaning "run":
1. The full list of scenario fingerprints and the derived ones.
2. Every projection the runtime loads, byte for byte. In the page projection a closed list of display-only members (label text, order) is removed first; an unknown member counts.
3. The program: a digest of every file the worker loaded, the lockfile, the Node version, time-zone data.
4. The database: server version, migration checksums, definitions of functions, triggers and policies, and the module tables' real catalog digest **as observed during the check**, not as planned.
5. The environment: tenant calendar, policy epoch, and today's business day (so a result never outlives a day).
6. The source: the live, activation-verified release of the same environment, whose evidence digest equals the staff worker's own witness (`staff_evidence_witness`, 0207). Evidence without that witness is never a source, because the ERP's login can write evidence rows. A carried result names the run that really executed; it is never copied from a copy without that name.

**OWNER:** B changes two accepted decisions (ADR-0020 section 4 and ADR-0033 allow a skipped scenario only for two fixed reasons). Recommendation: allow it, in this all-or-nothing form only. A needs no owner decision: no person gets any access.

**Expected seconds (derived, not measured):**

| Step | Now | A | A, label or layout change with B |
|---|---|---|---|
| Queue, compile, storage | 4.1 | 4.1 | 4.1 |
| Stage the candidate in two checking areas | 0 | 0.5-1 | 0 |
| Scenarios | 26.3 | 10-13 | 0 |
| Clean-up | 11.6 | 11-13 | 0 |
| Building and comparing the key | 0 | 0 | 0.5-1 |
| Other checks, evidence, review | 2.0 | 1-2 | 1-2 |
| List shows "Ready" | 4.7 | 4.7 | 4.7 |
| **Total** | **48.5** | **about 31-38** | **about 10-12** |

- Basis for the scenarios: three workers made the clean-up 2.4 to 3.0 times faster (52.6-61.7 s to 20.4-22.2 s, PUBLISH-SPEED-3-CLEANUP). Scenarios are the same kind of work, many short round trips.
- The clean-up does not get faster: it already uses three workers. Lanes overlap, so an early lane cleans while another still checks.
- Three lanes in one Node process is near the ceiling, because Node was busy about 40% of a serial run (PUBLISH-SPEED-2 M2, M4). More needs slice 4.

## 4. BUILD BRIEF

Base branch for all: `main` after batch 251 and GO-LIVE-WAIT-1 are joined. RVS and `db/migrations/**` are Critical paths: a Critical read is owed.

### Slice 1: PREPARE-CLOCK-1 (small, first)
- RVS `#executeForPersist`, `#archiveRecords`, `insertEvidence`: record monotonic times (stage, scenarios per kind, clean-up, evidence). `staff-main.ts` logs one line per preparation, `ERP_PREPARATION_TIMES`, numbers only.
- `insertEvidence` (RVS:5413) sends one statement per result, one after another. Send them in batches with `unnest`, same rows. Expected gain up to 1 s.
- Migration, permission, grant: none.

### Slice 2: PREPARE-LANES-1 (the useful one)
- **Migration** (next free number; 0222 is claimed by two branches):
  - `platform.environments` gets `checks_environment_id uuid NULL`, a foreign key to an environment of the same tenant.
  - `workflow_environment_ids()` leaves marked rows out.
  - Triggers refuse, for a marked environment: a pointer swap, a policy role, membership or grant, a release admission.
  - Grants: none, to anyone. The publisher's existing login inserts the two rows, on first use.
- **New file** `verification-lanes.ts`:
  - `laneOf(scenario, facts)`: the closed list above; default is the company's environment.
  - `assignLanes(plan, derive)`: spreads the eligible scenarios by a fixed weight per kind. Same plan, same split. Weights change speed only.
  - `runLanes(...)`: starts the lanes; the callback given to `executeVerificationPlan` waits for that scenario's own result, so the compiler file, plan digest and exact-partition check stay unchanged. On the first failure no lane starts another scenario, running ones finish, every lane cleans up, then the first error is thrown (`runThenCleanup`).
- **RVS** `#executeSemanticCandidateWithExecutor`: build gateways, view and executor once per lane with that lane's trusted context. No state is shared, so `#token`, `#createdRecords` and `#sharedArrangements` need no change. `#archiveRecords` takes a width of 1 inside a lane, so the total stays at three connections of the pool's four (`staff-publisher.ts`, `login(..., 4)`).
- **`composed-application-runtime.ts`**: stage the candidate in each checking area under its own release id (`tenant_releases_release_id_unique` forbids reuse), derived from the candidate's id. `withReleaseScopeLock` also takes the areas' locks, on the same connection, in a fixed order, and releases them.
- **Leftovers:** a killed run leaves records in an area too. `#recoverLeftovers` runs per lane. `leftoverCandidateReleases` must skip area releases whose real candidate has evidence, or the list grows with every design.
- **Evidence:** the run id text names the lanes and their environments, so the record says where each part ran. Format and digest rules unchanged.
- **Rules to keep:** one executor per lane; no retry of a refusal or timeout; evidence only after all lanes are clean; no lane ever becomes live; areas are never shown to a person.

**Expected-red controls**

| Control removes | Must go red |
|---|---|
| the lane's own context (both lanes use the company's environment) | test that no area scenario leaves a row in the company's environment |
| the closed list (every kind may move) | unit test: an unknown kind and `coupledRecord` stay home |
| waiting for all lanes' clean-up before evidence | a failed area clean-up must leave no evidence and no "Ready" |
| the created = archived count of one area | a dropped record must refuse the release |
| stop on first failure | a planted failure in lane 2 must refuse, with that scenario's own error |
| the marker filter in `workflow_environment_ids()` | the workflow worker must not visit an area |
| the trigger on pointer swap, and the one on memberships | SQL test: both refused for a marked environment |
| per-lane leftover recovery | kill during an area's scenarios; the next try must clear and pass |

**Planted faults, the real proof.** Build three candidates that must be refused: a hidden field made searchable, a unique key without its index, a link whose archive guard is missing. Each must be refused by the same code with one lane and with three.

**Clicked journey:** owner opens a purchase form, adds a field, "Send for review", sees "Ready", approves with the passkey, sees it live, saves a purchase using the field. Then: no test record in any list or search, and Customize and Decisions show nothing new. `owner-clicks-purchase` already clicks most of this; add the last checks.

### Slice 3: PREPARE-CARRY-1 (after the owner's yes and the ADR amendments)
- New file `verification-carry-key.ts` (the six parts). New evidence version with a third reason, "carried", naming the run that executed; validator in `compiler/src/verification.ts`; migration widening the 0018 check. RVS uses it before starting lanes.
- First run it **in shadow**: compute the key, still run everything, log whether the carried answer would have matched. Switch it on only after the full test suite shows no mismatch.
- Controls, one per key part: change only that part (a trigger body, one program file, the real table catalog, the calendar, the policy epoch, an unknown page member) and the full run must happen. Plus: evidence forged by the ERP login must not be a source.
- Journey: rename a column heading, send, "Ready" in about 10-12 s; then add a field and see the full check run.

### Slice 4: PREPARE-PROCESSES-1 (only if slice 2's clock shows Node is the limit)
- Run each area lane in its own process. Same split, same rules, more connections. Decide on measured numbers.

**At the same time?** Slice 1 and slice 2 both edit RVS: one after the other. Slice 3's key file with its unit tests, and the ADR text, can be written beside slice 2; its wiring into RVS comes after. `customization-service.ts` is not needed by slices 1 and 2, so GO-LIVE-WAIT-1 follow-ups and STORAGE-ON-1 can proceed.

**How to measure**
1. Use slice 1's log line; never a stopwatch on the page alone.
2. Copy one database with four purchase designs. On a quiet machine replay the same fifth design three times before and three times after, alternating. Report all six numbers, not the best.
3. Report per lane: scenarios, seconds, records created and archived, and deadlock retries (expected 0).
4. Repeat once for the large combined business (about 1,200 scenarios) and once on the hosted runner.
5. Success for slice 2: scenarios at most 15 s where they were 26 s, and the same verdict and scenario list as one lane. If the gain is under 1.5 times, stop and read the clock before adding lanes.

## 5. What reading could not settle

- The real gain. No one has timed lanes; the table above is arithmetic from other runs.
- Whether every database function that bypasses row security filters by environment. The ones I read do (template probe, leftovers) or read one tenant-wide setting (calendar); the slice must list all functions a create, change, archive or read reaches, and keep in the company's environment any scenario that reaches one that does not.
- Whether a missing seeded default company changes any eligible scenario. The planted faults and the one-lane comparison must show it.
- How long staging a candidate per area takes (0.5-1 s is a guess) and how fast its stored rows grow.
- Which page members are truly display-only. Until each is shown to be unread by writes and reads, it stays in the key.
- The last 4.7 s: the page asks every 4 s. Telling the page instead would save about 2-4 s and is independent of this design (GO-LIVE-WAIT-1 follow-up).
