# DAILY-STEP — every day, for each record where X is due, do Y (built switched off)

Status: BUILT (joined by batch 259; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51330596446
Branch `packet/DAILY-STEP` on `packet/BATCH-257` `1c2619665`. Access: Critical. Migration **0255** (0248 in the lane), shard 265 (258 in the lane): numbered by batch 259.

**What it builds.** One table (`platform.daily_items`), two contracts (`DueReader`, `DailyStep`), a run that only lists, a drain, and a host nothing starts. **Left out:** a real reader or step, a page, several steps per record, billing.

## Review round 1 (REVISE at 9552e6bec): what was wrong, what changed
- **B1.** A deadlock, timeout or lost connection inside the gateway ended a record as "refused". Now one place sorts every failure (`operation-fault.ts`): refused (final), passing (tried again), unknown (COMMIT sent, no answer). The wrappers carry that class and nothing else, beside the error, so a person's answers do not change.
- The item keeps the key its request is sent under. A new attempt takes the receipt before it asks anything. The database looks for it before it calls any item failed or stopped. Without one, the words say that the step may have been done.
- **B2.** The stock posting asks the same check at all four of its commits. An extra receipt for a run is refused. For a person it sends no new statement. `run-commit-check.test.ts` lists all 28 places that commit and all 47 single statements sent to a pool, each with its reason, and fails on a new one.
- **Long list.** A list has its own limit (20 s a turn, 60 s with its last page) and keeps its place page by page, due records or not. A run that got further has not failed.
- **Words.** A pause, an end, a suspension and a switched-off AI employee each say so.
- **Record.** The database refuses an input whose `recordId` is another record, and a receipt under another key than the item's. ADR-0073 says what is not checked.
- **Found by this lane:** the guards read every item in the store: 15.9 ms a write after 100,000 finished items. They use the index now: 1.65 ms.
- Small notes taken: the check refuses when `track_counts` is off; empty or long "nothing" words are made to fit.

## Claims
1. One row per run, record and step, and at most one unfinished item per company, record and step across all days.
2. The request key is made from the company, step, record and what makes it due, never the day. A retry sends the input first tried.
3. Each record is its own transaction under its own five-minute lease, tried three times at most. Only a refusal, or three attempts without a receipt, ends it as failed. One failure never stops the rest.
4. `standing_work_leased` takes a live item: claimed, current token, not expired, same authority and company, schedule active. An item is held to its own step and its one request.
5. Rights are asked again for each record. A loss or an owner's Stop stops what is left, keeps what is done, and suspends that one schedule.
6. A pause or an end stops what waits. A quick resume revives nothing.
7. A schedule edited in the middle finishes what was signed. The next day waits for a new yes.
8. A request transaction or stock posting of a run commits no write without the audit row of an accepted write. `callTrustedDefiner` refuses a run.
9. A run reads a record of no company only when its holder may, and never writes one.
10. The owner can tell a missed run, one that found nothing and a paused one apart (`dailyRunLines`).

## Off, four ways (`test/unit/daily-work.test.ts`, one test each)
No kind is registered; no page offers it; no deployment starts it; the default configuration leaves it off (`NORTH_STAR_DAILY_RUN`).

## ADR-0073's condition (sign-in item 1) is NOT closed
In a signed-in store the host refuses to start until a person sets `NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1=closed`. It trusts that setting. Still open in `current-plan-archive.md`: line 31 (the runtime can name a person and store their yes to a workflow step), line 32 (its own release approval rows, still FILED), line 29 (who connected an account can be made up; held shut by the demo-only lock).

## Rights
The worker login may execute nine functions by name: `daily_items_list`, `daily_run_rest` (new), `daily_item_claim`, `daily_item_authority`, `daily_item_request`, `daily_item_finish`, `daily_item_lapse`, `daily_run_lapse`, `daily_items_signed_in_store`. No table right, nothing for any person or role. **Missing, not taken:** an owner cannot read the result of each record.

## What BILL-RUN-A still needs
1. The owner's yes that drafts are made each evening with nobody pressing, and the hour.
2. Sign-in item 1 closed in writing.
3. Generate asks for a person's yes, so a run is refused: ADR-0073 amended for that one operation. Its audit row must name a company, and `billing_has_grant` must know a run.
4. A read function for the owner's list of results.
5. Never touch a draft a person made or changed; the hold after a void; an over-billed record needs a person.
6. The cause must change after "Bill this again", or the voided invoice's receipt answers "done". It names the period in a form that does not move with a corrected start.
7. The reader lists candidates only; each step works out its own amount. One Generate as a run, "nothing due" included, must pass the commit check.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- This packet: `daily-step` 24/24, `daily-step-run` 4/4, `daily-step-faults` 4/4 (new), `inventory-stock-count` 16/16 (one new), `daily-work` 16/16 (unit), `run-commit-check` 2/2 (new).
- 24 more PostgreSQL files that depend on what changed, all green: `schedule-store`, `-lifecycle`, `-inbox`, `standing-authority`, `-run`, `trust-substrate`, `application-grants`, `current-policy`, `pool-of-one`, `generate-pool`, `ai-employee`, `inventory-posting`, `inventory-stock-counts`, `stock-serializer`, `document-stock-issue`, `document-stock-return`, `write-fence`, `-swap`, `-world`, `linked-step`, `record-import`, `work-log`, `workflow-engine-fact`, `personal-inbox`.
- 58 unit files that name an edited file: 859 pass, 1 fails the same on the base (`posted-freeze.test.ts`, the field `place`). All 40 architecture files: 405 pass; the 6 that fail are the ones this record already named for the base (no Docker, the matrix lock).
- Typecheck, production build, eslint, prettier, `regen-shared --check`, `check-schema` and `expected-red validate` are clean.
- Cost of a run's write (medians of 200, sandbox): 1.65 ms for the whole audit row, its insert included, and 0.8 to 0.9 ms for the commit check, with no and with 100,000 finished items alike. The guards' own share of that row was 0.9 ms before this round and was not taken apart again; with it the checks add about 1.8 ms, under the 2 ms limit. The new guard on the receipt is not in these figures.
- **Not verified:** full CI, browser tests, the other PostgreSQL files and older controls, a real passkey, a run of many hours. `daily-step-faults` changes server settings with ALTER SYSTEM in its own database; it has not run on GitHub's image.

## Controls
45, each run red and restored in the sandbox, all prefixed `daily-step-`; the two weak ones name their failure now.
- From before (25): one-open-item, expired-lease, stale-token, same-authority, schedule-active, pause-outlives-resume, own-step, loss-pauses-the-run, finish-by-token, three-attempts, final, step-listed, no-table-right, worker-only, key-not-the-day, one-failure, order, audited-writes-only, no-definer-call, change-document, shared-read-holder, shared-read-no-company-list, shared-never-written, sign-in-item-1, off-by-default.
- New (20): fault-is-no-ending, gateway-carries-the-class, lost-commit-is-unknown, receipt-before-asking, receipt-before-failed, unsure-is-said, one-lease-one-request, own-record, input-first-tried, write-holds-the-item, pause-stops-what-waits, executor-off, list-under-own-lease, run-lapse-own-lease, refusal-vouches-for-nothing, row-taken-back, stock-posting-asks, commit-census, list-keeps-its-place, list-progress-is-no-failure.
- Older, moved by an edit of mine, red and restored: `wf1-g1-posting-stock-before-staff-session`.

## Test it yourself
There is nothing to see on any page. With PostgreSQL: `node --import tsx --test test/postgres/daily-step.test.ts` (15 seconds) and `daily-step-faults.test.ts` (75 seconds: the database makes each fault inside the application's own gateway). The test names are the rules in plain words.

## Decisions, and what is left
- One assertion changed: three attempts used up after a request was sent now also says that it may have been done.
- Edited outside this topic, a few lines each: `schedule-work.ts` (a handler's own limit; a handler may hand its lease back), a column on `schedule_occurrences`, both error wrappers, the stock posting's commits, `current-policy.ts` (claim 9), WRITE-FENCE-1's control `wf1-g1-posting-stock-before-staff-session` (new text around it).
- Left: a single page slower than a minute still fails after three tries; an executor that turns a fault into a code of its own reads as a refusal when no receipt exists; `request` keeps record content with no way to delete it; the host hears only that something failed; records waiting under a replaced yes wait for the next day; a notice when a run stops; a limit on items per run.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DAILY-STEP","base":"1c26196654f3057ab0dd1459d3e57e2169593fbd","head":"2ca851e79a926b3981bac779bfa52962f29613d6","changedPaths":[".github/workflows/ci.yml","db/migrations/0248_daily_items.sql","db/schema.snapshot.json","docs/decisions/ADR-0073-workflow-isolate-and-authority.md","docs/execution/packets/DAILY-STEP.md","package.json","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/daily-items.ts","packages/postgres-provider/src/inventory-posting-service.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/request-context.ts","packages/runtime/src/daily-work.ts","packages/runtime/src/operation-fault.ts","packages/runtime/src/schedule-work.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/run-commit-check.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/DAILY-STEP.expected-red.json","test/evidence/WRITE-FENCE-1.expected-red.json","test/helpers/daily-step-run.ts","test/helpers/daily-step.ts","test/helpers/reachability-producers.ts","test/postgres/daily-step-faults.test.ts","test/postgres/daily-step-run.test.ts","test/postgres/daily-step.test.ts","test/postgres/inventory-stock-count.test.ts","test/unit/daily-work.test.ts","test/unit/schedule-work.test.ts"],"symbols":[{"path":"packages/runtime/src/daily-work.ts","name":"drainDailyItems"},{"path":"packages/runtime/src/daily-work.ts","name":"dailyListing"},{"path":"packages/runtime/src/daily-work.ts","name":"dailyRequestKey"},{"path":"packages/postgres-provider/src/daily-items.ts","name":"startDailyRun"},{"path":"packages/postgres-provider/src/request-context.ts","name":"UnauditedRunWriteError"},{"path":"packages/runtime/src/operation-fault.ts","name":"operationFaultOf"},{"path":"packages/postgres-provider/src/request-context.ts","name":"runWriteCheck"}]}
```
