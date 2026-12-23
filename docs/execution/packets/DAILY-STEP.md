# DAILY-STEP — every day, for each record where X is due, do Y (built switched off)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/DAILY-STEP` from `packet/BATCH-257` `8226b1899`, with its `0e7ea24c5` merged. Access: Critical. Migration **0248**, shard 258: provisional, integration renumbers them.

**What existed.** A daily calendar (0143, 0162) with no caller; the authority of work without a person (0245), which knew a run only.
**What was missing.** A piece of work per record, a drain, and a check on writes that leave no audit row.
**What this builds.** One table (`platform.daily_items`), two contracts (`DueReader`, `DailyStep`), a run that only lists, a drain, and a host nothing starts.
**Left out.** A real reader or step, a page, several steps per record, billing.

## Claims
1. One row per run, record and step, and at most one unfinished item per company, record and step across all days. A second run or worker is harmless.
2. The request key is made from the company, step, record and what makes it due, never the day. A retry sends the input first tried. A crash after the commit finds its receipt.
3. Each record is its own transaction under its own five-minute lease, tried three times at most. A failure says why, without quoting the record, and never stops the rest.
4. `standing_work_leased` takes a live item: claimed, current token, not expired, same authority and company, schedule active. 0245's text keeps its place as `standing_occurrence_leased`, so its controls stay live. A second trigger holds an item to its own step.
5. Rights are asked again for each record. A lost right, company, seat or account, or an owner's Stop, stops what is left, keeps what is done, and suspends that one schedule. Nothing restarts by itself.
6. A pause or an end stops what waits. A quick resume revives nothing.
7. A schedule edited in the middle finishes what was signed. The next day is withheld until there is a new yes.
8. A run commits no write without the audit row of an accepted write (`request-context.ts`). `callTrustedDefiner` refuses a run as it refuses a chat.
9. A run may read a record of no company only when its holder has a membership without a company, and never writes one. The list of companies stays closed to it.
10. The owner can tell a missed run, one that found nothing and a paused one apart (`dailyRunLines`), from what they may already read.

## Off, four ways (`test/unit/daily-work.test.ts`, one test each)
No kind is registered; no page offers it; no deployment starts it; the default configuration leaves it off (`NORTH_STAR_DAILY_RUN`).

## ADR-0073's condition (sign-in item 1) is NOT closed
The host asks the database whether people sign in to this store, and refuses to start until `NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1=closed`. A store that never said counts as signed-in. Nobody may set it before the orchestrator closes these in writing:
- `current-plan-archive.md:31`: the runtime can name a person and store their yes to a workflow step. In a signed-in store that right is only taken away (`0207:693`). ADR-0081's replacement, a function that uses up a proof, does not exist.
- `current-plan-archive.md:32`: the runtime's own release approval and verification rows. `0207` closes this for signed-in stores. The row is still FILED.
- `current-plan-archive.md:29`: who connected an account or confirmed an outside disclosure can be made up. Held shut by the demo-only lock.

## Writes a run could reach that insert no audit row
Refused as a class at the commit, whatever the table: record import attempts, jobs and staged uploads; address lookups; saved lists; inbox marks; Task journal dismissals. Refused earlier as well: Task journal boundaries (`callTrustedDefiner`), confirmation grants (0245, no token is signed), schedules and authorities (owner or member only). A refusal's own audit row may stand alone. Not covered: a statement sent to the pool outside a request transaction. I found none that writes for a request.

## Cost per write (500 each, sandbox, medians)
The guards add 0.9 ms to a run's audit row and the commit check 0.8 ms: 1.7 ms together, under the 2 ms limit. A person's row pays 0.14 ms for the guards of 0245 and this packet, and nothing at the commit.

## Rights
The worker login may execute eight functions, by name: `daily_items_list`, `daily_item_claim`, `daily_item_authority`, `daily_item_request`, `daily_item_finish`, `daily_item_lapse`, `daily_run_lapse`, `daily_items_signed_in_store`. The last only answers the host's start question. No table right, and nothing for any person or role.
**One right is missing and was not taken:** an owner cannot read the result of each record. That needs a read function for `north_star_runtime`. BILL-RUN-A needs it for its list.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- New files, on the merged tree: `daily-step.test.ts` 19/19, `daily-step-run.test.ts` 4/4 (the application's own gateways on the seeded release), `daily-work.test.ts` 11/11.
- 24 more PostgreSQL files, all green. On the merged tree: both standing-authority files, `schedule-store`, `schedule-lifecycle`, `current-policy`, `application-grants`, `trust-substrate`, `generate-pool`, `pool-of-one`. Before the merge only: `schedule-inbox`, `ai-employee`, three confirmation-grant files, three shared-names files, `task-journal-labour`, `release-approval`, `personal-inbox`, `workflow-engine-fact`, `workflow-record-transitioned`, `work-log`, `staff-second-approver`.
- All unit files ran before the merge. Eight failed the same on the base, and pass since the merge. The rest that failed ran out of memory or time and passed when run again alone.
- Architecture, merged tree: 403 pass, 6 fail the same on the base (no Docker, and the matrix lock).
- Typecheck, build configuration, eslint, prettier, boundaries, `regen-shared --check` and `check-schema` are clean. The schema snapshot is in the order of the test image (C locale).
- **Not verified:** full CI, browser tests, the other PostgreSQL files, a real passkey, a run of many hours. The database of `daily-step.test.ts` peaks at 81 MB of the 256 MB GitHub gives.

## Controls
25, each run red and restored: `daily-step-` one-open-item, expired-lease, stale-token, same-authority, schedule-active, pause-outlives-resume, own-step, loss-pauses-the-run, finish-by-token, three-attempts, final, step-listed, no-table-right, worker-only, key-not-the-day, one-failure, order, audited-writes-only, no-definer-call, change-document, shared-read-holder, shared-read-no-company-list, shared-never-written, sign-in-item-1, off-by-default.

## Test it yourself
There is nothing to see on any page. With PostgreSQL: `node --import tsx --test test/postgres/daily-step.test.ts` (about 10 seconds). The test names are the rules in plain words.

## Decisions, and what is left
- One step per kind of work. A second step (issue after draft) is a second kind whose reader finds what the first one made.
- An operation that names no company in its audit row is still refused (Generate charges). BILL-RUN-A adds it.
- After a loss the schedule's owner saves it again and signs a new yes. Another owner cannot take a schedule over yet (SCHED-3b).
- A person's edit between two days makes the same cause a different request. The gateway refuses it, so nothing is done twice.
- Edited outside this topic: `current-policy.ts` (claim 9), `schedule-work.test.ts` (its "nothing calls it" list knows the new file, whose own test takes over), one pin in `expected-red-live-target.test.ts`.
- Left: a notice when a run stops, and a limit on the number of items one run may list.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DAILY-STEP","base":"0e7ea24c56aecafd5452656459427f313099ac8e","head":"adc6be9b7a07c6a0408dcd1e8d0251a6dc7bcbd2","changedPaths":[".github/workflows/ci.yml","db/migrations/0248_daily_items.sql","db/schema.snapshot.json","docs/decisions/ADR-0073-workflow-isolate-and-authority.md","docs/execution/packets/DAILY-STEP.md","package.json","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/daily-items.ts","packages/postgres-provider/src/request-context.ts","packages/runtime/src/daily-work.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/DAILY-STEP.expected-red.json","test/helpers/daily-step.ts","test/helpers/reachability-producers.ts","test/postgres/daily-step-run.test.ts","test/postgres/daily-step.test.ts","test/unit/daily-work.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/daily-work.ts","name":"drainDailyItems"},{"path":"packages/runtime/src/daily-work.ts","name":"dailyListing"},{"path":"packages/runtime/src/daily-work.ts","name":"dailyRequestKey"},{"path":"packages/postgres-provider/src/daily-items.ts","name":"startDailyRun"},{"path":"packages/postgres-provider/src/request-context.ts","name":"UnauditedRunWriteError"}]}
```
