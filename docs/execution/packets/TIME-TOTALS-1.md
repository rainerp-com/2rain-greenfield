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
4. `platform.time_seconds_for_records(r, permission, entity, records[], companies[])` (migration 0140, SECURITY DEFINER,
   EXECUTE to `north_star_runtime` only): one call per total per get for all its records (roll-up bounded by the outer
   total's `maximumLines`); each record asked in its own company under the Time list's read permission (`time_holds`);
   returns no row when withheld, never raises. `permission`/`entity` come from the compiled rollup (`timePermissionId`,
   the Time list query TIME-CLOCK minted), never from a request.
5. Withheld = "Hidden", never 0 or a part: a record whose time is withheld, a NULL company, or (roll-up) any record in
   another company than the totalling record withholds the whole total (C-F4a, C-F4c, C-F4e); a derived total reading it
   (% of plan) is withheld too. The record's own read grant is the get's (gateway, unchanged); each linked record's list
   read is the outer total's dependent read (unchanged).
6. Compiler refusals: `{Type} has no clock-in to total.`; a rule reading it: `A rule cannot read “{Total}”: a clock-out
   does not lock the record. Show it on the page instead.`; relation+source, field/filter/window/stages, min/max refused.
7. Query reader rung 20 (`TIME_TOTAL_QUERY_READER`) when any total reads clocked time; older readers refuse the key.
8. Screen: *Add a total* → "Time clocked on this {Type}" (types with Time entries); approval text and drafter (existing
   `timeEntries` catalog, A9; member guidance names the source). Record page: "Hidden" / "· Open clocks are not counted."

## Decisions

- Read placement (A12 kept exactly: runtime-only grant): the module statement only states the records and companies (one
  snapshot with the record); the hours are read right after it in the same read transaction as `north_star_runtime`
  (`MODULE_RUNTIME_READ_ROLE` restore/assume, verified), not inside the module role (which lacks the grant).
- The company wall is also structural: a link's storage key carries the company; the PG test forges it past the key.
- Time totals skip the gateway's dependent-read check (the SQL decides per record); a narrowed reader still withholds.
- `maximumLines` is pinned on a time roll-up's compiled entry (the one-call bound); refused on any other entry.
- No `approvedOnly` option and no void filter beyond `state <> 'void'` (A8): P10/slice 2 extend the function.
- G16 slice 2 order (am. 9): this lane runs first per the relaunch; G16-S2 merges after it (same apply/aggregate files).
- Base carries two `0138` migrations (am. 8): this migration takes 0140; renumbering is the integrator's. Local PG runs
  renamed them in the working tree only (never committed).
- Cost is out (am. 6); filed for TIME-COST-1's read: an hours total beside a cost total on a one-worker record reveals
  the pay rate; for TIME-CLOCK slice 2: the Time-list footer total must reuse this function (am. 7).

## Slices

- One slice: member + binder + rung + migration + read + page + form + drafter + controls (test-it-yourself below).

## Controls (`test/evidence/TIME-TOTALS-1.expected-red.json`, 7 entries, `test/postgres/time-totals.test.ts`)

- `time-totals-company-predicate` (C-F4a) → 2, 5; `time-totals-rollup-company-wall` (C-F4a roll-up) → 5;
  `time-totals-open-entries` (C-F4b) → 2; `time-totals-permission` (C-F4c) → 4, 5;
  `time-totals-round-once-entries`, `time-totals-round-once-rollup` (C-F4d) → 3; `time-totals-withheld-whole` (C-F4e) → 5.

## Gates (local sandbox)

- See the Gates round below (filled at the end of the build).

## Test it yourself

- Customize: Project; Phase (Planned hours) linked to Project; Time entries on Phase. *Add a total* → "Time clocked on
  this Phase", "Actual hours". Ask the assistant: "Project actual hours = sum of the phases' actual hours".
- Publish; clock 20 min three times on Phase A: Phase shows `1.00 · Open clocks are not counted.`; Project `1.00`.
  Clock in again and leave it open: unchanged. A person without "See Phase time" sees `Hidden` on both.

## Filed

- MFG-AUDIT-1 re-record: MFG block 10 reads "hours total (F4, TIME-TOTALS-1); labour cost (TIME-COST-1 then P11)"; D04
  flips there after the train merge (mfg-discovery is not on this base, am. 10).
