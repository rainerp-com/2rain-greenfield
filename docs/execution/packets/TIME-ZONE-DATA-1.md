# TIME-ZONE-DATA-1 — Node and PostgreSQL carry IANA 2026f; Alberta and BC times stop being an hour off

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/TIME-ZONE-DATA-1` from `origin/claude/batch-249` `d6ab00f76`. Critical: `.github/workflows/*` (one env line each; a Critical read is owed before queueing). No migration, grant, permission or workflow dispatch.

## Today, missing, slice (topic: zone data, not a Customize kind)
- Exists: one resolver for typed wall times (`canonical-model/src/date-time-field.ts` `resolveTypedEntry`, Intl/ICU); PostgreSQL `AT TIME ZONE` for business days (0073 `business_day_of`), reports and work-log text; `zone-data-agreement.test.ts` asked only that the two agree.
- Missing: current data. Node 22.22.2 = ICU tz 2025c; image `16.14-alpine3.24` = Alpine tzdata 2026b (Vancouver right, Edmonton UTC-7). Both agreed because both were old.
- Slice: vendored ICU 2026f zone files for the pinned Node; image digest with tzdata 2026f; a guard at start and in readiness; tests on the instants. Follow-ups below.

## Design: where instants become wall times
- Node (ICU): typed civil -> instant (`resolveTypedEntry`, `civilCandidates`), record display, time clock (`apps/web/src/time-clock.ts`), calendars (`shortOffset`), schedules (`calendarRecurrence`), billing calendars, reminders. All pages are rendered by Node.
- PostgreSQL (`/usr/share/zoneinfo` of the image): posting/business day (`business_day_of`, `inventory_business_period`), reports' business day, civil dates (0112/0113), work-log `whenText`, booking windows.
- Browser: none. A form posts the typed civil text plus zone (`dateTimeFromForm`); `<input type=datetime-local>` has no zone; Node resolves and renders. The browser's own ICU never converts.
- Disagreement: a time typed in Edmonton was resolved by Node (2025c: UTC-7), stored as instant + civil + offset (self-consistent, so the storage check passes), and then dated by PostgreSQL. With 2025c Node and the 2026f image, 10:00 Jan 15 was 17:00Z, a 10:00-11:00 wall hour in PostgreSQL. The guard now refuses either side being old.
- Abbreviations: no surface prints one. Record zone prints `UTC−06:00 America/Edmonton`, calendars `GMT-6`, time clock and lists bare wall times. Nothing to change; no city or province in runtime code (the probe list names IANA zones as data).

## Claims
1. The pinned Node reads ICU 2026f from `zone-data/icu` (hash-listed) when `ICU_TIMEZONE_FILES_DIR` names it; `process.versions.tz` then says `2026f` (checked; a missing dir silently falls back to 2025c, which the guard refuses). CI sets it in ci/evidence/main-evidence `env`; `pnpm dev` and `pnpm start` set it.
2. Node stays 22.22.2: test:compiler 235 pass, 1 skipped under 2026f, so canonical bytes and release digests are unchanged. 22.23.5 (tz 2026e) would move the compiler pin (`determinism.test.ts:76`, `toolchain-contract.test.ts:9`), so not taken.
3. PostgreSQL pins (test/helpers/postgres.ts, apps/api/src/main.ts, scripts/perf/list-search-0.mjs) move to `postgres:16.15-alpine3.24` `sha256:aa6cb33c…` (built 2026-11-05; tzdata 2026f; Edmonton `CST6`, Vancouver `MST7`, Toronto unchanged). Package diff against the old image: alpine-release 3.24.1->3.24.4, musl 1.2.6-r2->r3, openssl/ldap/xz/zlib patch levels, tzdata 2026b->2026f; icu-libs unchanged, so collation order is unchanged.
4. `assertZoneDataCurrentAt` runs before the composed app opens; readiness (`/readyz`) runs `assertZoneDataCurrent` and answers 503 `zoneData: out_of_date` with the sentence. Probes: Edmonton x3, Vancouver x2, Asuncion, Toronto x2 (control).
5. Rule when a government changes a zone: `zone-data/README.md` (new ICU files + sums, image digest, release/floor/probes, two tests).

## Stored data (ADR-0087 followed; no change to it)
- Instants computed from an Edmonton wall time after 2026-11-01 under 2025c sit one hour late (Vancouver: Node 2025c said UTC-8, also an hour late). Affected kinds: date-time and timed-interval fields (bookings, appointments), schedules' `next_due_at`, a billing calendar computed fresh, reminder deadlines. Civil dates and date-only intervals are unaffected.
- A stored triple keeps its captured civil time and offset: record zone still prints `10:00 UTC−07:00 America/Edmonton`; viewer zone shows 11:00. Editing re-resolves at UTC-6.
- Schedules: occurrence keys are civil dates (`schedule_occurrences_once` PK), so none runs twice or is skipped; an already-armed `next_due_at` fires one hour late once, then advances at 09:00 local.
- Quotes: a replay uses the pinned boundaries and keeps `zoneData` (`calendar.ts` `pinned`), so its stored result stays. A fresh quote records `2026f`. Reminder deadlines are not stored; a recomputation after 2026-11-01 can move one hour and says so (`tzdbVersion` 2026f beside `anchorTzdbVersion`).
- Demo operator: a dev container on the old image is refused at start with the sentence; `dev:reset` recreates it. No customer, nothing migrated.

## Tests
- `test/unit/zone-data-guard.test.ts` (8): hashes; floor; 2025c-shaped data refused with the sentence; booking typed in Edmonton/Vancouver Jan 2027 (16:00Z, 17:00Z) and Toronto Jan/Jul; schedule across 2026-11-01; time clock over midnight; readiness 503; CI and scripts set the variable. Four fail on stock 2025c.
- `test/postgres/zone-data-agreement.test.ts` (2): agreement plus current offsets, booking stored and read back at 10:00, posting date near midnight (`business_day_of`). Both red on stock Node; test 2 red with the 2026b image's Edmonton file swapped into the sandbox's zoneinfo (restored after).
- Grep of every test naming Edmonton/Vancouver (or the shared `ZONE`) with an instant after 2026-11-01, each run under 2026f; three needed the new rule, reason beside each: `x30-approval-block` (09:00 Edmonton 2027-01-12 = 15:00Z), `date-time-field-window-index` (09:15 Vancouver 2026-11-02 = 16:15Z), `record-import` (its repeated-hour case: Alberta no longer repeats 01:30, so America/Denver, same offsets).
- Billing goldens (`billing-rules` s3a-ii-b/c, `billing-booking-possession`): only the recorded `zoneData` label moved. `test/helpers/billing-zone-data-label.ts` puts back `2025c` (after checking the digests it replaces); the old bytes match exactly, on 2025c and on 2026f.
- `observability-health`: readiness body now has `zoneData: current`. `scripts/dev/fake-docker.sh` gains `stop`. zone-data-agreement moves postgres-50 -> postgres-61 (shard budget; provisional).

## Controls (TIME-ZONE-DATA-1.expected-red.json; all four MUTATION_RED here)
zone-guard-postgres-offsets (2 killed), zone-guard-node-offsets (1), zone-data-ci-route (1), zone-conversion-edmonton-offset (1).

## Gates
Sandbox, Node 22.22.2 with `ICU_TIMEZONE_FILES_DIR=zone-data/icu`, apt PostgreSQL 16 (tzdata 2026e) via fake-docker; no workflow dispatched.
- typecheck exit 0; eslint and prettier on touched files clean; `regen-shared --check` current; `git diff --check origin/main HEAD` clean; expected-red validate OK (4677 entries, 417 manifests); check-records exit 0.
- test:unit exit 0 (5 + 939 + 850 + 1008 + 479); test:compiler 235 pass, 1 skipped; test:integration 465 pass, 2 skipped.
- test/architecture 394/401: the 6 sandbox-only reds BATCH-249 lists (3 container-guard, 1 lock deadline, 2 unrecordable lease); the shard-budget red my estimate caused is fixed (1/1 after).
- PostgreSQL: zone-data-agreement 2/2, observability-health 1/1, x30-approval-block 30/30, date-time-field-window-index 1/1, record-import 2/2, business-calendar 22/22, calculations-joint-price 1/1, document-templates 9/9, entered-units-receipt 2/2, line-rows 1/1, price-lists 7/7, report-reader-bounds 1/1, billing-binding-possession 15/15, rental-invoice-journey 5/5.

## Not verified
- Pulling the new image (no Docker here): the digest, tzdata and package list were read from the registry layers; the schema snapshot and collation under the new image are left for hosted CI.
- Browser specs (Playwright) were not run; the page converts nothing (above). PostgreSQL files outside the grep were not run.

## Test it yourself
1. `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node -p process.versions.tz` prints `2026f`; without it, `2025c`.
2. `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/unit/zone-data-guard.test.ts`: 8 pass; without the variable, 4 fail naming Edmonton.
3. PostgreSQL as in the brief, then the same variable with `test/postgres/zone-data-agreement.test.ts`: 2 pass.

## Follow-ups (filed)
- Node 22.23.5+ needs its own compiler-pin decision; until then the vendored files are the route.
- Playwright: one spec typing a booking in Edmonton and reading it back on the page.

## Decisions (one line each)
- Vendored ICU files over a Node bump: keeps canonical bytes; README holds the update rule.
- 16.15-alpine3.24 over 16.16: the smallest step on the same Alpine with tzdata 2026f.
- Billing goldens keep their 2025c measurement by relabelling, not by new digests.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"TIME-ZONE-DATA-1","base":"d6ab00f76b3c6a01e504001edc8c61298f0a6361","head":"a2d16e89d4398643d1aa227ffd1f2d1549cf55c5","changedPaths":[".gitattributes",".github/workflows/ci.yml",".github/workflows/evidence.yml",".github/workflows/main-evidence.yml","apps/api/package.json","apps/api/src/composition-root.ts","apps/api/src/main.ts","apps/web/observability/health-server.ts","package.json","packages/observability/src/metrics.ts","packages/postgres-provider/package.json","packages/postgres-provider/src/readiness.ts","packages/postgres-provider/src/zone-data-guard.ts","scripts/dev/fake-docker.sh","scripts/perf/list-search-0.mjs","test/architecture/repository-hygiene.test.ts","test/evidence/TIME-ZONE-DATA-1.expected-red.json","test/helpers/billing-zone-data-label.ts","test/helpers/postgres.ts","test/helpers/reachability-producers.ts","test/integration/billing-booking-possession.test.ts","test/integration/billing-rules.test.ts","test/postgres/date-time-field-window-index.test.ts","test/postgres/observability-health.test.ts","test/postgres/record-import.test.ts","test/postgres/x30-approval-block.test.ts","test/postgres/zone-data-agreement.test.ts","test/unit/zone-data-guard.test.ts","zone-data/README.md","zone-data/icu/SHA256SUMS","zone-data/icu/metaZones.res","zone-data/icu/timezoneTypes.res","zone-data/icu/windowsZones.res","zone-data/icu/zoneinfo64.res"],"symbols":[{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"ZONE_DATA_RELEASE"},{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"ZONE_DATA_FLOOR"},{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"ZONE_DATA_PROBES"},{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"nodeZoneDataProblem"},{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"postgresZoneDataProblem"},{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"assertZoneDataCurrent"},{"path":"packages/postgres-provider/src/zone-data-guard.ts","name":"assertZoneDataCurrentAt"}]}
```
