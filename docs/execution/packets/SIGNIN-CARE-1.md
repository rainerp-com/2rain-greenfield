# SIGNIN-CARE-1 — housekeeping without a press, and a journal that must be reversed on its day

Status: BUILT (joined by batch 265; its first full CI had one red, cured there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51507990495
Slice W1 of SIGNIN-BUILD-1. Base packet/BATCH-263 088454c48. Critical: `db/migrations/**`, permissions. Migration 0278 (numbered at the join, BATCH-265). Reader rung: none taken.

## What was true first (proved on PostgreSQL in the real sign-in, before any change)
- A journal dated 10 January, "reverse on" 31 January: the deployed staff worker made its passes and nothing reversed it; the close through 31 January was refused, and the page said only "Save unavailable".
- **Who can meet it today: nobody by clicking.** The first record type that collects costs gives the journal its review card, but no page offers the Reverse on date. It takes a direct request through the signed-in gateway. No company is stuck now; full Customize would change that.

## What there is now
1. **By hand, at once, with no new right.** The refused close names the journals with links. A person who may post the journal opens it, reads the exact opposite and confirms it, once, from its day on. It uses the journal's own Post: same operation, right and single-use confirmation.
2. **By itself, closed until the deployment opens it.** `STAFF_WORKER_HOUSEKEEPING` names `reversals`, `bookings`, `discussionNotices`, each with the owner's ruling (`reversals@2026-12-23/9`). Absent: none runs, no connection opens. Without its ruling a job is refused and all else runs. A wrong name stops the worker.
3. **Each job is caught alone**, runs beside go-live and never in its way, on the existing workflow worker login, for this company's environment only (0088's sweep reached every company).
4. **Old reservations:** the first pass prints the number and stops; `bookingBacklog` accepts it.
5. **A reversal the books refuse is told to people** who may post journals, on the journal, on Today and on the company's page: when it was tried, why not, what to do. It stays until it is posted.
6. A posted reversal says who confirmed it, or "by the system, approved by ...". The posting card says "automatically" only while the job was seen to run in the last ten minutes, else "to be reversed by hand on ...".
7. Before opening: `staff housekeeping` (read-only) prints how many are overdue and their total; Go-live settings shows the same, the open jobs and their rulings.

## Claims and their controls (`test/evidence/SIGNIN-CARE-1.expected-red.json`)
All 14 run red for the declared reason and restored on PostgreSQL in the lane, and `reverse-review-names-date` of REVERSE-1, whose words changed.
- Nothing runs while off or without its ruling: `care-off-when-absent`, `care-needs-its-ruling`. Old bookings are only counted: `care-count-only-first`.
- This company only: `care-sweep-own-environment`, `care-count-own-environment`. One failure stops no other: `care-one-failure-alone`.
- By hand: `care-right-to-post` (the review), `care-press-asks-the-right` (the last press), `care-press-posts-what-was-read`, `care-exact-opposite` (what is read; the posted mirror rests on REVERSE-1), `care-not-before-its-day`, `care-second-press` (once).
- People are told: `care-close-says-why`, `care-refusal-is-told`.

## Gates run in the lane (Node 22.22.2, PostgreSQL 16.16, en_US.utf8)
- typecheck, eslint and prettier on every changed file: green. `regen-shared`, 6282 controls validated: OK.
- New: staff-reversal-by-hand 7, staff-housekeeping 7, staff-housekeeping-work 7, unit staff-housekeeping 4: all pass.
- Neighbours, all pass: ledger-close, ledger-document-post 24, ledger-cost-objects 8, ledger-dimensions 13, personal-inbox 9, booking-commitments 41, delegated-ledger 3, fixed-assets-product 19, staff-books-start 2.
- Design section 7, all pass: staff-field-preview 5, staff-review-requests, staff-review-approval-change, staff-sole-owner-approval, staff-second-approver, staff-worker-wake, staff-record-additions, staff-owner-activation-recovery, workflow-host 25, `ai-builder-parity`, and 28 of the 29 `owner-clicks-*`.
- **Red, not from this packet:** `owner-clicks-merge-customer` fails the same way on the base 088454c48; the newer BATCH-263 (044fefa81) already cures it in the test.
- Unit and compiler suites 4716 pass; the 9 reds were cured (two inventories this packet had to extend) or pass alone (machine load, memory). Three journeys failed while the machine ran out of memory (two crashed browsers, one 20 s click limit: unit-stock, unit-exchange, carriage) and passed when run again.
- Architecture 420 pass; 6 fail here and on the base alike: they need a docker daemon.
- Production build and package boundaries: green. **Not run:** GitHub CI, the performance page budget, Playwright browser specs.

## Decisions, one line each
- **Inbox:** the ruling asked for the inbox of who may post. No page shows any inbox today, so a message there would reach nobody; the notice is on Today and the company's page, read live, so it cannot go stale. Feed an inbox page when one exists.
- A setting opens the jobs, not a command (design section 2); the ruling stands in the setting, the log and on Go-live settings.
- One new table, `staff_housekeeping_jobs`: what the worker last ran, written only by it, so the ERP never claims what the worker does not do. It opens nothing.
- An auditor tells the two ways apart: by hand, the consumed approval grant names the journal and a `reversalDigest`; the ledger entry itself holds no receipt (0154).
- By hand the clock, the day and the lines are the ledger's own; the press carries only a digest of what was read.
- The older test and control of the posting card (REVERSE-1) hold the new words, as the review ruled.
- `discussionNotices` has nothing to deliver yet: no discussion channel is installed.

## Not done, and gaps
- After going back to a version in which the journal has no cost column, its Post has no review, so a reversal still open cannot be confirmed by hand; the worker still can.
- Cured at the join (BATCH-265): the local demo's host reports the job before it posts, so its cards say "automatically".
- A refusal for closed books has no time ("tried when"): 0154 stores none.
- The refused case in the test is raised by a planted trigger with the ledger's own refusal name; no real asset was registered.
- The notice lists the first twenty; with several companies it does not name the company, the link does open the right one.
- `db/schema.snapshot.json` swaps the two `attest_booking_approval` overloads under this machine's en_US.utf8: take it again at the join. A trial merge with 044fefa81 conflicts only in the counted `CLASSIFIED` line of `expected-red-live-target.test.ts` (regen-shared).
- ADR-0073 has one line: this does not start the scheduler. Shared files: one small block each in `staff-main.ts`, `pilot-composition-root.ts`, `composition-root.ts`.

## Test it yourself
1. Real sign-in, a journal with a cost column and a Reverse on date that has passed (by request, see above). Company page, Close books through that day: refused, the journal is named. Open it, Review the reversal, Confirm. Close again: done.
2. `corepack pnpm --filter @north-star/api staff housekeeping` with the worker's settings: the overdue number and total; nothing changes.
3. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-reversal-by-hand.test.ts test/postgres/staff-housekeeping.test.ts test/postgres/staff-housekeeping-work.test.ts`

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SIGNIN-CARE-1", "base": "088454c48549dfc1430d2dbb2cf1700dbc8aaee7", "head": "d179300d8ec14b2b6f4d1d029358b4a6109acf6a", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/pilot-composition-root.ts", "apps/api/src/staff-housekeeping.ts", "apps/api/src/staff-main.ts", "apps/web/src/component-registry.ts", "apps/web/src/customize-screen.ts", "apps/web/src/journal-reversal.ts", "apps/web/src/ledger-refusals.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-launcher.ts", "apps/web/src/surface-runtime.ts", "db/migrations/0278_housekeeping_and_reversal_by_hand.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/decisions/ADR-0073-workflow-isolate-and-authority.md", "docs/execution/packets/SIGNIN-CARE-1.md", "docs/operations/staff-signin.md", "package.json", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/reversal-words.ts", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/journal-reversals.ts", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/staff-field-preview.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/evidence/REVERSE-1.expected-red.json", "test/evidence/SIGNIN-CARE-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/staff-deployed-processes.ts", "test/helpers/staff-reversing-journal.ts", "test/helpers/staff-worker-process.ts", "test/postgres/ledger-cost-objects.test.ts", "test/postgres/staff-housekeeping-work.test.ts", "test/postgres/staff-housekeeping.test.ts", "test/postgres/staff-reversal-by-hand.test.ts", "test/unit/learn-tour.test.ts", "test/unit/merge-points-at.test.ts", "test/unit/staff-housekeeping.test.ts"], "symbols": [{"path": "apps/api/src/staff-housekeeping.ts", "name": "openStaffHousekeeping"}, {"path": "apps/api/src/staff-housekeeping.ts", "name": "staffHousekeeping"}, {"path": "packages/postgres-provider/src/journal-reversals.ts", "name": "journalReversalsRead"}, {"path": "packages/canonical-model/src/reversal-words.ts", "name": "reversalRefusalWords"}, {"path": "apps/web/src/journal-reversal.ts", "name": "reversalsWaitingWords"}]}
```
