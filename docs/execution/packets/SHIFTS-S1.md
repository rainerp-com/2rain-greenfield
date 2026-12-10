# SHIFTS-S1 — Shift patterns and work schedules on a worker record type you built, with a Shifts list and My shifts

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48549870092

Tier Critical (migration `0138`, a writer, definer reads, minted permissions). Design `docs/design-notes/SHIFTS.md` (AMENDED) slice 1 with the design read's A9-A11. Base `origin/main` `506750fd6`. **Migration: took `0138`, the next contiguous number on origin/main (orchestrator renumbers at integration).** Rung 106 (operation). Shard postgres-88. MERGE-TOOLING-1 is not on main (no `scripts/regen-shared.mjs`); shared files edited by hand. Stops taken: none.

## Claims

1. `declareShiftPattern` adds, changes or retires a release-wide pattern (`shiftPatterns`); compile refuses a day past the cycle, an overlap including the last-day-into-day-1 wrap (A9), a shift under 15 minutes, a break as long as its shift. The storage payload carries an exact copy, verified at release load.
2. `addWorkSchedule` on a Customize-built record type with a to-one link to the workers mints Set schedule, End schedule, Add shift change, Remove shift change (o1, one `schedule.work/v1` binding each), Manage shifts and See shifts, the q2 Shifts read and four Tasks; Set schedule offers exactly the live patterns.
3. `north_star_internal.schedule_apply` follows `worklog_apply`: HUMAN only, pointer at the fence, operation from the pinned catalog, closed input, key lock, record row (company from it; none for a shared type), policy epoch, Manage and record read in SQL in the worker's company (tenant-wide for a shared worker, A10), then the receipt, then one lock per worker; trust rows and receipt.
4. Storage: append-only revisions (frozen pattern) and shift changes (a void is its own row), receipts; heads with `EXCLUDE (tenant_id =, environment_id =, worker_entity_id =, worker_record_id =, daterange &&)` and no state predicate: ended schedules keep their dates and stay in the exclusion (A9); one schedule per worker tenant-wide (A10). Forced RLS, no grants.
5. Wall times become instants by door 2 (gap: first instant after; ambiguous: earlier); lengths from instants (C10). `schedule_windows` merges per worker (A9, C18).
6. A11: `schedule_for_record` answers only under the block's own See shifts permission, held with the record's read permission in its company; `schedule_windows` reads the record row for its company and gives labels only to a reader holding both there, bare intervals to anyone else in the tenant; tenant and environment come from the trusted settings.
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

`test/evidence/SHIFTS-S1.expected-red.json` (16): one-per-date (C9), ended-stays-in-exclusion (A9), windows-merged (C18), length-from-instants (C10), windows-bare-without-read and list-needs-shifts-read and list-own-permission (C8/A11), writer-manage-in-sql (A10/A11), closed-input-keys, changes-append-only; fix round 1: windows-night-before, windows-label-needs-record-read, my-shifts-lock-free, windows-refuse-nonfinite, windows-refuse-bad-key, one-per-person. CLASSIFIED 680 → 696. C11 (frozen pattern across a pattern edit) needs a second release: owed.

## Gates

- Local: tsc (both configs), eslint, prettier; unit 13/13 (work-schedule-customize, -web) plus customization-upgrade 98/98; `test/postgres/work-schedule.test.ts` 9/9 on PostgreSQL 16; tenant-completeness 8/8; surface rules green; language coverage preflight green.
- Schema snapshot regenerated locally under the C collation: additions only; fresh-tenant replay snapshot unchanged.
- Full CI on `3899a53c0`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470889741 — success (every job green). Controls (evidence.yml, head `3899a53c0`): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48470941060 — success; all 10 also reproduced locally.

## Fix round 1 (critical read FIX; owner accepts the orchestrator's rulings)

Commits `ade97ed40` (SQL, 0138 edited in place) and `97ef9151c` (page, Customize), `8e9259cbd` (SURF001: `recordDisplayName` moved into `surface-composition.ts`), `0570d5967` (snapshot in CI's catalog order). Tests in `test/postgres/work-schedule.test.ts` (PG) and `test/unit/work-schedule-*.test.ts` (U).

- FIX 1 My shifts without a time block — top bar marker `data-my-shifts`, `topbarEnd` per attribute; U "FIX 1: the real shell…" renders `renderSurfaceRuntime` for the Shifts release (no time block).
- FIX 2 overnight dated `from_date-1` — `schedule_merged` keeps every island overlapping the window's instants, not clipped (comment); PG C18 Sun 20:00–02:00 case; control windows-night-before.
- FIX 3 label gate — record row's company, See shifts AND record read; PG "FIX 3 / A11…"; control windows-label-needs-record-read.
- FIX 4 lock-free link — `staff_linked_record_read()`; PG My shifts in `SET TRANSACTION READ ONLY`; control my-shifts-lock-free.
- FIX 5 non-finite date, malformed key → `schedule.readRefused`; PG "FIX 5…"; controls windows-refuse-nonfinite, windows-refuse-bad-key.
- RULING 6a Set derives its end (next later schedule's start; no end input); 6(b) End on a not-started schedule withdraws it (state `withdrawn`, empty range, CHECK adjusted, revision kept); sentences updated; PG "Ruling 6…" scenarios A and B.
- RULING 6b one schedule per person — Set refuses an overlap on another non-archived record naming the person (any type, any company), person advisory lock; the page names the other record only if the viewer can read it; PG "Ruling 6b…", U sentence; control one-per-person.
- LOW 7 End/Remove evidence: `schedule_change` before/after (revision, state, effectiveTo); Remove names voided change ids (`entity.shiftChanges`); PG shift-changes and Ruling 6. LOW 8 every whole-week cycle anchors day 1 on Monday; PG set-schedule. LOW 9 pattern namespace from targets (`shiftPatternNamespace`), apply refuses another; U customize.
- Fix round 1 gates: local tsc (both), eslint, prettier, unit 1404/1404, PG work-schedule 13/13, 7 controls reproduced locally; schema snapshot regenerated (additions/changed 0138 bodies only), fresh-tenant replay unchanged. Full CI on `4fe2c5a4c`: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48506028738; controls: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48505929977 (round-1 controls also green on `64addc9be`: run 48482881125).
- Decision: End on a not-started schedule withdraws it only when the last day is before its start (superseded in fix round 2); withdrawing a later schedule does not extend an earlier one it bounded.

## Fix round 2 (orchestrator rulings; `0138` edited in place, renumbered at integration)

- FIX 1 the state CHECK on `work_schedule_revisions` and `work_schedule_heads` now reads `effective_to IS NOT NULL AND ...` in the withdrawn and ended arms (a CHECK passes on NULL). PG "Fix 1…" inserts (withdrawn, NULL) and (ended, NULL) directly into both tables and requires `check_violation`; controls schedule-revisions-last-day, schedule-heads-last-day.
- FIX 2 (ruling 6b on every path) the Set check moved into `schedule_person_other` (shared); `north_star_internal.require_schedule_person_free(release, entity, record, relations)` is called from `prepareMutationOnClient` (`work-schedule-guard.ts`) for a restore and for any update naming a relation. It locks the record row, then the person (Set's own advisory lock), and refuses with a plain sentence naming the person and the overlapping dates ("Kim worker… already has a schedule on another worker record from 2031-06-16 to 2031-06-29."). PG "Fix 2…": (a) Person changed to someone planned, (b) empty Person filled, (c) archived record restored over the person's other schedule (refused, then allowed once the other ends), and the race (a restore and a Set on the person's other record at once: exactly one succeeds). Control schedule-person-guard removes the guard; schedule-one-per-person's claim now says it is Set's check. **Noted:** the gateway admits relations on create only (ADR-0052 s4), so (a) and (b) cannot be reached through a gateway write today; the guard takes the relations a write names, so a future relink path is covered, and (a)/(b) are tested by calling the guard as the module runtime role with the candidate link. The refusal's code is `WORK_SCHEDULE_PERSON_HAS_SCHEDULE` (no message-catalog entry yet; the page shows the generic refusal for a restore).
- FIX 3 End on a not-started schedule withdraws it only when `last_day < head.effective_from`; a last day on or after the start ends it normally ("set from 1 Apr, End with last day 30 Apr on 3 Mar" gives 1 Apr–30 Apr; PG "Fix 3…"). Control schedule-end-not-started. Decision fixed above.
- Controls 16 → 20; CLASSIFIED 696 → 698 (the two last-day CHECK controls are pinned by hand as inline CREATE TABLE constraints). Schema snapshot regenerated: the two CHECK bodies, `schedule_apply`, and the two new functions with their grants only.
- Gates: local tsc (both), eslint, prettier, PG work-schedule file, controls, unit: see the lines below.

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
{"schemaVersion": "northstar.record-claim/v1", "packet": "SHIFTS-S1", "base": "506750fd6cedcc70ecb109ed580564d5a7d63ce3", "head": "0570d596738ffa67ca229d592737a8ed90adacbd", "changedPaths": [".github/workflows/ci.yml", "apps/api/src/composition-root.ts", "apps/api/src/erp-capabilities.ts", "apps/web/src/app-server.ts", "apps/web/src/customize-screen.ts", "apps/web/src/surface-composition.ts", "apps/web/src/surface-runtime.ts", "apps/web/src/work-schedule.ts", "db/migrations/0138_work_schedules.sql", "db/schema.snapshot.json", "docs/design-notes/SHIFTS.md", "docs/execution/packets/SHIFTS-DESIGN.md", "docs/execution/reviews/SHIFTS-design-read.md", "package.json", "packages/canonical-model/src/booking.ts", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/schemas.ts", "packages/canonical-model/src/work-schedule.ts", "packages/compiler/src/compiler.ts", "packages/compiler/src/projections.ts", "packages/compiler/src/storage.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/shared.ts", "packages/customization/src/apply/work-schedule.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "packages/customization/src/work-schedule.ts", "packages/postgres-provider/package.json", "packages/postgres-provider/src/composed-application-runtime.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/serving-gateways.ts", "packages/postgres-provider/src/work-schedule.ts", "packages/runtime/src/semantic-operation-gateway.ts", "packages/runtime/src/semantic-query-gateway.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/architecture/tenant-completeness.manifest.json", "test/architecture/test-lock-observability.test.ts", "test/architecture/test-reachability.test.ts", "test/evidence/SHIFTS-S1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/SHIFTS-S1.json", "test/helpers/reachability-producers.ts", "test/helpers/work-schedule-fixture.ts", "test/helpers/work-schedule-world.ts", "test/postgres/work-schedule.test.ts", "test/unit/customization-ai-draft-gates.test.ts", "test/unit/customization-upgrade.test.ts", "test/unit/work-schedule-customize.test.ts", "test/unit/work-schedule-web.test.ts"], "symbols": [{"path": "packages/customization/src/work-schedule.ts", "name": "applyWorkSchedule"}, {"path": "packages/postgres-provider/src/work-schedule.ts", "name": "scheduleReadModel"}, {"path": "apps/web/src/surface-composition.ts", "name": "withMyShifts"}, {"path": "apps/web/src/surface-composition.ts", "name": "topbarEnd"}]}
```
