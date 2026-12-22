# SCHED-3A — the authority of work that runs without a person

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SCHED-3A` from `packet/BATCH-254` `abe1ec436`. Access: Critical. Migration **0237** and shards 221, 222 are provisional: batch 255 also uses 0237 to 0239, but the runner refuses a gap, so integration renumbers this one.

**What existed.** Schedules, occurrences and leases (0143, 0162) with no authority, no caller of `scheduleWorkRegistration` and no kind of work. A delegation pattern for AI chats (0156). "Is this a person" asked in about twenty SQL functions, each keyed on workflow automations or AI employees.
**What was missing.** Anything a run could act as, a yes that lasts, and a guard that knows it.
**What this builds.** One robot per schedule, one signed standing authority, one live check, one guard on the audit row. All of it is switched off: no kind is registered, no host runs one, no page offers it (`schedule-work.test.ts`, last test).

## Claims
1. A robot has no account, role, membership or grant, ever. It is recorded as AUTOMATION for its holder. 44 person, decider, signer and grant columns in 32 tables refuse it, and new ones fail a test until they do.
2. An authority names one company, one schedule revision, listed operations and one holder. Only the holder's own passkey decision makes it live. Any owner ends it at once.
3. Losing a listed right, the company, the owner's seat or the account suspends it when the loss commits. It never restarts. A new authority, from the same or another owner, replaces it.
4. Every decision reads the holder's rights now, cut to the list and the company (`platform.standing_authority_grants`), never from a shared or remembered read.
5. The audit row's trigger refuses, under lock: an authority that is not live, an operation not listed, another company, no company, a stale lease, a named approving person.
6. `north_star_internal.standing_work_leased` alone decides whether work is leased. Slice 3 adds items there.
7. The host never signs a confirmation for a run, and a run's request for approval is made in its holder's name.
8. The AI-routine half of amendment 11 is included: a routine writes only under an authority issued to that same AI employee, and also needs its own role.

## Every place that asks "is this a real person"
The test `every place that asks…` calls each with a robot and reads the list from the database, so a new one must be added. Called: `is_not_a_person`, `move_approval_is_person` (it said yes to a robot; restated), `ai_require_owner`, `staff_require_decision_authority`, `staff_membership_authority`, `staff_reviewer_authority`, `staff_reviewer_target`, `staff_sole_owner`, `staff_approver_choices`, `staff_holds_customize_author`, `ledger_may`, `labour_rates_readable`, `ai_employee_issue`, `ai_employee_revoke_role`, `ai_settings_set`, `workflow_apply_remedy`, `workflow_approval_worklist`, `workflow_lock_runnable_effect`, `staff_has_role`, `staff_can_manage`, `staff_activation_settings_owner`, `schedule_member`. Ledger, open item, stock and booking grants refuse a robot as user and as giver. In TypeScript, seven executors take HUMAN as the approver; a run is AUTOMATION there and gets no confirmation token.

## Where the documents differ; the newest wins
- Passkey at every level (BILL-RUN 16), so the demo has no door of its own (SCHED read 28).
- The holder is an owner (BILL-RUN 16), not any staff member (design 4.2).
- A suspended authority is final (BILL-RUN section 2), not resumed by its holder (design 4.3).
- The list names operations (BILL-RUN 12), not only permission pairs (design 4.2).
- The authority points at the schedule, not the reverse (SCHED read 25), so a takeover changes no schedule row.

## Is sign-in item 1 closed today? No
`ADR-0073:42-43` keeps the scheduler off until it is. Its three rows are still FILED (`current-plan-archive.md:29,31,32`). Release approval and verification can no longer be made up by the runtime in a signed-in store (`0207:680-719`). A person's yes to a workflow step is only shut off there (`0207:693`): no such decision kind exists (`0092:76`, `0117:370`, `0118:200`, `0150:407`, `0192:355`, `0200:61`), so ADR-0081:235's condition is not met. The orchestrator must close it in writing before DAILY-STEP runs anywhere real.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- New PostgreSQL files: `standing-authority.test.ts` 15/15 (two connections for each race) and `standing-authority-run.test.ts` 5/5 (the application's own gateways on the seeded release). A migrated cluster is 78 MB; the second file uses the 2 GB volume of its shared world.
- 80 PostgreSQL files that touch the guarded tables: 78 green, 923 tests passing. `release-activation` and `tax-catalog` fail one test each, the same on the base: the sandbox has no `docker pause`, and it sorts text by another locale.
- All 286 unit files: 285 green. `compile-perf-combined` ran out of its 90 s on the overloaded machine and passed 5/5 alone. Architecture: 356 pass, 4 fail for want of Docker, the same on the base; the live-target file 13/13.
- Typecheck, production build, eslint, prettier, `regen-shared --check`, boundaries and `check-schema`: clean. Schema snapshot regenerated in the C locale; replay snapshot unchanged. Every control in the repository still names live text.
- **Not verified:** full CI, `preflight.test.ts`, the other PostgreSQL files, browser tests, a real passkey (the tests supply its result), the time the checks add to each write, and the merge with batch 255.

## Controls
25, each run red and restored: `sched-3a-` never-human, acts-for-the-holder, no-approving-person, never-a-person-column, no-booking-yes, one-person-predicate, no-minted-yes, actor-automation, proof-required, live-rights, list-ceiling, list-by-operation, live-company, never-a-shared-read, loss-is-remembered, ended-refused, guard-list, guard-other-company, guard-no-company, stale-lease, expired-lease, pause-outlives-resume, signed-revision, guard-under-lock, requester-is-the-holder. Eight `AI-EMPLOYEE-S1` controls follow the restated guard into 0237: never-recorded-as-person, attribution-names-the-person, off-switch-write, never-anyones-person, stop-waits-for-write, write-in-issuance-company, ended-issuance-writes-nothing, end-waits-for-write. `b249g-ai-employee-decisions-stay-live` follows its edited line. All nine were run red and restored.

## Test it yourself
Nothing to see on any page yet. With PostgreSQL: `node --import tsx --test test/postgres/standing-authority.test.ts` (about 7 seconds). Read the test names: they are the rules in plain words.

## Decisions, and what is left
- Ordinary record writes did not name their company in the audit row, so the guard refused all of them. A run's record write now names the record's own company. **Generate charges, documents raised from others, line fill, stock count, custody and time still name none and are refused.** BILL-RUN-A must add it to `billing-generate.ts`.
- An edited schedule needs a new yes, even for a new time of day. The strictest reading; easy to relax.
- A run cannot read a record that belongs to no company. Billing may need shared items: decide in slice 3.
- An AI routine cannot submit for approval yet (0156 refuses it).
- Not built, for SCHED-3b or later: a notice when one is suspended, pausing the schedule itself, an expiry date, the list in words for the owner.
- `apps/api/src/staff-identity.ts` hides the new decision from the sign-in pages: one line, another topic's file.
- No new permission. New function rights: runtime prepare, end, list and the live check; workflow worker, whom a leased occurrence acts for.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SCHED-3A","base":"abe1ec43605280ae7723bfbb5fcbcfc3185bc27c","head":"cbe5596d8a2f2f5d6dd4f2dc875e9fec6e626c31","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-identity.ts","db/migrations/0237_standing_authority.sql","db/schema.snapshot.json","docs/decisions/ADR-0073-workflow-isolate-and-authority.md","docs/execution/packets/SCHED-3A.md","package.json","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/standing-authority.ts","packages/runtime/src/request-context.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/AI-EMPLOYEE-S1.expected-red.json","test/evidence/BATCH-249G.expected-red.json","test/evidence/SCHED-3A.expected-red.json","test/helpers/standing-authority.ts","test/postgres/standing-authority-run.test.ts","test/postgres/standing-authority.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/standing-authority.ts","name":"PostgresStandingAuthorities"},{"path":"packages/postgres-provider/src/standing-authority.ts","name":"standingRunIdentity"},{"path":"packages/postgres-provider/src/standing-authority.ts","name":"standingRunEntry"},{"path":"packages/runtime/src/request-context.ts","name":"standingAuthorityOf"},{"path":"packages/postgres-provider/src/current-policy.ts","name":"PostgresCurrentPolicyGateway"}]}
```
