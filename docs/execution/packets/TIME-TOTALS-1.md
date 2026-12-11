# TIME-TOTALS-1 — a total of the hours clocked on a record, and a parent's total of them (FAB F4, D04 / row 6)

Status: BUILT (Critical review owed; full CI rides a train)
CI tier: pending full
Design `docs/design-notes/TIME-TOTALS-1-DESIGN.md` + read `docs/execution/reviews/TIME-TOTALS-1-design-read.md` (GO, 12
amendments, orchestrator ruling 2026-12-11: hours only, cost stays with INV P10 TIME-COST-1, form in scope); FAB-GAPS-3 §5.
Base `packet/FAB-GAPS-3-S1` `56c3781f` (ruling: relaunched from this branch tip). Critical: `db/migrations/0140_*` (new
SECURITY DEFINER read + grant). Rung: query reader 20. Stops: none.

## Claims
1. `addDerivedValue` `total` takes `source: { kind: 'timeEntries' }` in place of `relationId`: `sum` = hours (`scale` 0-4,
   default 2), `count` = entries. Persisted shape `rollups[].source/scale` (a door, re-baselined pre-tenant).
2. Counted: each entry's head revision that has ended (`seconds`/`ended_at` set) and is not void, in the record's company
   (by fact, not `state = 'closed'`: an approved revision of P10 still counts). Open clocks are not counted; the page says so.
3. Hours = summed seconds / 3600 rounded once, half away from zero, at the total's scale. A roll-up (`total` over a link
   whose `aggregandFieldId` is a time total) sums its records' seconds and rounds once (C-F4d), sum only.
4. `platform.time_seconds_for_records(r, permission, entity, records[], companies[])` (0140, SECURITY DEFINER, EXECUTE to
   `north_star_runtime` only): one call per total per get (roll-up bounded by `maximumLines`); each record in its own
   company under the Time list's read permission; no row when withheld, never raises; permission/entity from the release.
5. Withheld = "Hidden", never 0 or a part: a record whose time is withheld, a NULL company, or (roll-up) any record in
   another company than the totalling record withholds the whole total (C-F4a, C-F4c, C-F4e); a roll-up also asks for
   the totalling record itself, so one with no records is Hidden too (review 5); a derived total reading it is withheld.
   One company is all-or-nothing, so C-F4e reduces to the wall. Record read: the get's grant; linked records: the
   outer total's dependent read (both unchanged).
6. Refused by name: `{Type} has no clock-in to total.`; a rule reading it (`a clock-out does not lock the record`); misc shapes.
7. Query reader rung 20 when any total reads clocked time. 8. Screen: *Add a total* → "Time clocked on this {Type}" (types with Time entries); approval text and drafter (existing
   `timeEntries` catalog, A9; member guidance names the source). Record page: "Hidden" / "· Open clocks are not counted."

## Decisions
- Read placement (A12 kept exactly: runtime-only grant): the module statement only states the records and companies (one
  snapshot with the record); the hours are read right after it in the same read transaction as `north_star_runtime`
  (`MODULE_RUNTIME_READ_ROLE` restore/assume, verified), not inside the module role (which lacks the grant). In a page
  snapshot the switch and the read use the unmemoised client (`unmemoised`), and a failed read is not masked (review 1).
- Company wall is also structural (a link's key carries the company); the PG test forges past it. Time totals skip the
  gateway's dependent read (SQL decides per record); a narrowed reader still withholds. `maximumLines` pinned on a time
  roll-up only. No `approvedOnly`/void option beyond `state <> 'void'` (A8). G16-S2 merges after this lane (am. 9).
- Base has two `0138` migrations (am. 8): ours takes 0140; renumbering is the integrator's. One slice. Cost out (am. 6).

## Controls (`test/evidence/TIME-TOTALS-1.expected-red.json`, 8 entries, `test/postgres/time-totals.test.ts`)
- `time-totals-company-predicate` (C-F4a) → 2, 5; `time-totals-rollup-company-wall` (C-F4a roll-up) → 5;
  `time-totals-open-entries` (C-F4b) → 2; `time-totals-permission` (C-F4c) → 4, 5;
  `time-totals-round-once-entries`, `time-totals-round-once-rollup` (C-F4d) → 3; `time-totals-withheld-whole`
  (C-F4e, returned-count clause only, killed via the C-F4c case) → 5; `time-totals-empty-rollup-permission` → 5.

## Gates (local sandbox, head `56940b3f`)
- typecheck, eslint (changed files), `prettier --check .` green; `test:unit` 1551/1551 (10 min 9 s); new unit file 11/11
  (~3.5 s added); `fab-project-discovery` 54/54, its isolated-worker compile 21.0 s, `rental-customize-discovery` 30.5 s
  (both under the unchanged 90 s limit). `check-records.sh` rc 0 (build mode).
- PostgreSQL `time-totals.test.ts` 7/7 in 92 s locally (tag postgres-69, estimate 150 s; shard 300 + 150 ≤ 480), with
  the base's `0138` pair renamed in the working tree for the run only (0138→0139, 0139→0140, ours 0140→0141; restored).
- Expected-red replay: 8/8 red and restored (`expected-red.mjs run`), on a local-only commit of the same tree with the
  migrations renumbered by `scripts/renumber-migrations.mjs --base origin/main` (never pushed).
- Schema snapshot: `db/schema.snapshot.json` gains the function and its two routine grants (generated locally; the
  generator's en_US order also swaps two existing `attest_booking_approval` overloads, not taken). Fresh-tenant replay
  snapshot unchanged. Release lineage not touched (no authored app change). Full CI: not run (rides a train).

## Review round 1 (`reviews/TIME-TOTALS-1-review.md`, FIX): 1 page snapshot reproduced red, fixed, PG case in
`readSnapshot`; 2 gates above; 3 control split; 4 `clockedTotalCells` + compiled floor tests; 5 empty roll-up Hidden +
control; 6 merged `origin/main` (`672fc27d`, two-parent).

## Owed notes: P10 owes the control "an approved entry still counts in the hours total" (am. 3); TIME-COST-1's read:
hours beside cost on a one-worker record reveals the pay rate (am. 6); TIME-CLOCK slice 2's footer reuses the function (am. 7).

## Test it yourself
- Customize: Phase linked to Project, Time entries on Phase; *Add a total* → "Time clocked on this Phase"; ask "Project
  actual hours = sum of the phases' actual hours". Clock 3 x 20 min: Phase `1.00 · Open clocks are not counted.`,
  Project `1.00`; an open clock changes nothing; without "See Phase time": `Hidden` on both.

## Filed: MFG block 10 = "hours total (TIME-TOTALS-1); labour cost (TIME-COST-1 then P11)"; D04 flips after the train.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "TIME-TOTALS-1",
  "base": "56c3781fdcf509690991ffe9999d4b7014b67265",
  "head": "56940b3fcb2733878795daa5bdc4a29962011cde",
  "changedPaths": ["apps/web/src/customize-screen.ts", "apps/web/src/surface-composition.ts", "db/migrations/0140_time_seconds_for_records.sql", "db/schema.snapshot.json", "package.json", "packages/canonical-model/src/formula-validation-bindings.ts", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/line-totals-schema.ts", "packages/canonical-model/src/line-totals.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/time-totals.ts", "packages/compiler/src/compiler.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/apply/derived-value.ts", "packages/customization/src/derived-value.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/request-runtime-view-service.ts", "packages/runtime/src/semantic-query-gateway.ts", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/TIME-TOTALS-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/time-totals-fixture.ts", "test/postgres/time-totals.test.ts", "test/unit/fab-project-discovery.test.ts", "test/unit/time-totals.test.ts"],
  "symbols": [{"path": "packages/canonical-model/src/time-totals.ts", "name": "timeTotalRead"}, {"path": "packages/canonical-model/src/time-totals.ts", "name": "TIME_TOTAL_QUERY_READER"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "resolveTimeTotals"}, {"path": "packages/postgres-provider/src/module-runtime-interpreter.ts", "name": "unmemoised"}, {"path": "apps/web/src/surface-composition.ts", "name": "clockedTotalCells"}]
}
```
