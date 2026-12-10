# SHIFTS-S1 — Shift patterns and work schedules on a worker record type you built, with a Shifts list and My shifts

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470889741

Tier Critical (migration `0138`, a writer, definer reads, minted permissions). Design `docs/design-notes/SHIFTS.md` (AMENDED) slice 1 with the design read's A9-A11. Base `origin/main` `506750fd6`. **Migration: took `0138`, the next contiguous number on origin/main (orchestrator renumbers at integration).** Rung 106 (operation). Shard postgres-88. MERGE-TOOLING-1 is not on main (no `scripts/regen-shared.mjs`); shared files edited by hand. Stops taken: none.

## Claims

1. `declareShiftPattern` adds, changes or retires a release-wide pattern (`shiftPatterns`); compile refuses a day past the cycle, an overlap including the last-day-into-day-1 wrap (A9), a shift under 15 minutes, a break as long as its shift. The storage payload carries an exact copy, verified at release load.
2. `addWorkSchedule` on a Customize-built record type with a to-one link to the workers mints Set schedule, End schedule, Add shift change, Remove shift change (o1, one `schedule.work/v1` binding each), Manage shifts and See shifts, the q2 Shifts read and four Tasks; Set schedule offers exactly the live patterns.
3. `north_star_internal.schedule_apply` follows `worklog_apply`: HUMAN only, pointer at the fence, operation from the pinned catalog, closed input, key lock, record row (company from it; none for a shared type), policy epoch, Manage and record read in SQL in the worker's company (tenant-wide for a shared worker, A10), then the receipt, then one lock per worker; trust rows and receipt.
4. Storage: append-only revisions (frozen pattern) and shift changes (a void is its own row), receipts; heads with `EXCLUDE (tenant_id =, environment_id =, worker_entity_id =, worker_record_id =, daterange &&)` and no state predicate: ended schedules keep their dates and stay in the exclusion (A9); one schedule per worker tenant-wide (A10). Forced RLS, no grants.
5. Wall times become instants by door 2 (gap: first instant after; ambiguous: earlier); lengths from instants (C10). `schedule_windows` merges per worker (A9, C18).
6. A11: `schedule_for_record` answers only under the block's own See shifts permission, held with the record's read permission in its company; `schedule_windows` gives labels only to such a reader and bare intervals to anyone else in the tenant; tenant and environment come from the trusted settings.
7. My shifts: `schedule_my_shifts` reads the records whose worker link names the sign-in's linked worker; nothing about anyone else. Top-bar link only when the release declares shifts; one read, only on `/?myShifts=1`.

## Decisions

- Worker-like type = a Customize-built type with a to-one link to the account link target (note §16 fallback); the worker key is that record. The Party page path follows.
- End schedule is a fourth Task (the note named three); Remove shift change voids every live change of one date.
- Dates and times are text inputs (`2027-01-04`, `06:00`): no date input type exists; SQL refuses anything else (`schedule.dateInvalid`, `timeInvalid`).
- Zone from `business_calendar_at` (company version, else tenant default), noted in §6 of the note.
- A weekly cycle's day 1 defaults to the Monday on or before the start.
- My shifts needs no permission beyond being the linked person (own data, as TIME-CLOCK's own clock-out).
- Drafter (SH01-SH03) is a dated `DRAFTER_EXCEPTION` (owner SHIFTS slice 1b); slice 1 lands patterns through the Customize form.
- Added codes: `schedule.dateRequired|dateInvalid|timeInvalid|timesRequired|offHasNoTimes|breakInvalid|reasonRequired|noSchedule|alreadyEnded|noChangeThatDay|calendarMissing|notPermitted`.

## Controls

`test/evidence/SHIFTS-S1.expected-red.json` (10): one-per-date (C9), ended-stays-in-exclusion (A9), windows-merged (C18), length-from-instants (C10), windows-bare-without-read and list-needs-shifts-read and list-own-permission (C8/A11), writer-manage-in-sql (A10/A11), closed-input-keys, changes-append-only. CLASSIFIED 680 → 690. C11 (frozen pattern across a pattern edit) needs a second release: owed.

## Gates

- Local: tsc (both configs), eslint, prettier; unit 13/13 (work-schedule-customize, -web) plus customization-upgrade 98/98; `test/postgres/work-schedule.test.ts` 9/9 on PostgreSQL 16; tenant-completeness 8/8; surface rules green; language coverage preflight green.
- Schema snapshot regenerated locally under the C collation: additions only; fresh-tenant replay snapshot unchanged.
- Full CI on `3899a53c0`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470889741 — success (every job green). Controls (evidence.yml, head `3899a53c0`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470941060 — success; all 10 also reproduced locally.

## Test it yourself

1. `corepack pnpm dev`; Customize → Company settings → Shift patterns: name "4x10", 7 days, lines `1 06:00 16:30 30` … `4 06:00 16:30 30`; Review, Approve, Activate. Add "Days and nights", 14 days, days 1-5 `07:00 15:30 30 Day`, days 8-12 `22:00 06:30 30 Night`.
2. Make "Technician" (Name) with a link "Person" to a party. Record types → Shifts → Technician → Add Shifts; the preview lists four actions and two permissions.
3. On Bea's Technician (Person = Bea's worker party): Set schedule 4x10 from a Monday; Add shift change, Extra shift, Friday 07:00–12:00. The Shifts list shows the next two weeks.
4. Set schedule Days and nights from the Wednesday: "…already has a schedule in that period…". End schedule, last day Sunday; set again from Monday: it works.
5. Link Bea's sign-in on the Staff page, sign in as Bea at 390 px, press My shifts in the top bar.
6. Automated: `node --import tsx --test test/unit/work-schedule-customize.test.ts test/unit/work-schedule-web.test.ts`; with Docker `test/postgres/work-schedule.test.ts`.

## Filed

- C11 control (pattern edit across releases) owed; slices 2-6 (A1-A8, A12-A15 apply there).

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "SHIFTS-S1", "base": "506750fd6cedcc70ecb109ed580564d5a7d63ce3", "head": "83f4546fae4a4e64a0cc847d6ee7c6e7c069f518", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/erp-capabilities.ts", "apps/web/src/app-server.ts", "apps/web/src/customize-screen.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/work-schedule.ts", "db/migrations/0138_work_schedules.sql", "db/schema.snapshot.json", "docs/design-notes/SHIFTS.md", "docs/execution/packets/SHIFTS-DESIGN.md", "docs/execution/reviews/SHIFTS-design-read.md", "package.json", "packages/canonical-model/src/booking.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/work-schedule.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/projections.ts", "packages/compiler/src/storage.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/apply/work-schedule.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/customization/src/work-schedule.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/work-schedule.ts", "packages/runtime/src/semantic-operation-gateway.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/architecture/test-lock-observability.test.ts", "test/architecture/test-reachability.test.ts", "test/evidence/SHIFTS-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SHIFTS-S1.json", "test/helpers/reachability-producers.ts", "test/helpers/work-schedule-fixture.ts", "test/helpers/work-schedule-world.ts", "test/postgres/work-schedule.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/work-schedule-customize.test.ts", "test/unit/work-schedule-web.test.ts"], "symbols": [{"path": "packages/customization/src/work-schedule.ts", "name": "applyWorkSchedule"}, {"path": "packages/postgres-provider/src/work-schedule.ts", "name": "scheduleReadModel"}, {"path": "apps/web/src/surface-composition.ts", "name": "withMyShifts"}]}
```
