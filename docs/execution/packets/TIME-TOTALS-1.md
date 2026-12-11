# TIME-TOTALS-1 — total over time entries (MFG block 10 = FAB-PROJECT-GAPS row 6): STOPPED before code

Status: STOP (design read owed: labour-cost rate source and who sees it; no code written)
CI tier: full (pending)
Branch `packet/TIME-TOTALS-1` = `origin/packet/FAB-GAPS-3-S1` `56c3781f` (F1/F2, block 8) + this record only.
No migration, no rung, no Critical path touched. Narrative-only: no record-claim block owed.

## Why it stopped (STOP list (a) money/permission ruling and (d) design fork)

The charter asks for clocked hours **and** hours x rate as labour cost, with the rate "as the designs say (person,
role or item rate)". The designs decide the hours half and do **not** agree on a buildable labour-cost half:

1. **Hours (decided, buildable): FAB-GAPS-3 §5 = F4** (`origin/packet/FAB-GAPS-3-DESIGN` a38a45fd6):
   `addDerivedValue` `total` with `source: { kind: 'timeEntries' }`; closed head revisions only (open clocks not
   counted, page says so; A8); seconds summed exactly, hours = seconds / 3600 rounded once, half away from zero, at
   the total's scale, roll-ups sum inner seconds (A11, control C-F4d); SQL `platform.time_seconds_for_records`
   SECURITY DEFINER, company- and permission-checked, withheld = "Hidden" (A10, A12); new reader rung; migration
   (Critical). MFG-AUDIT-1 read amendment 15: "FAB F4 owns D04".
2. **Labour cost (not buildable here).**
   - TIME-CLOCK §9 (slice 5 = X6 W4) = INV-VALUATION P10 **TIME-COST-1**: rate source is a **company-owned,
     append-only, dated rate per worker record**, selected in SQL on the entry's `work_day`; cost is frozen on an
     **approve** revision (rate x seconds / 3600, quantized once, **half-even**, currency exponent); missing rate
     refuses `rate.missing`. None of it exists: `0133_time_entries.sql` stores "no rate and no cost"
     (INV-VALUATION.md:108); no rate table, no approve revision, on this base or any pushed branch.
   - MFG-AUDIT-1 read amendment 15: "Labour cost in money is INV P10/P11, **not hours x a typed rate**." The
     charter's "hours x rate" over unapproved clock time contradicts both designs (they cost approved entries only).
   - FAB-GAPS-3 §0 lists labour cost as "Not in this plan (TIME-CLOCK slice 5)".
3. **Who sees cost is unruled.** MFG read amendment 4: answered three ways (FAB per-type `readCost`, INV D11
   `inventory.cost.read`, BOM D10 no permission); "one owner ruling before F5, P12 or BOM-3 ships a cost figure".
   TIME-CLOCK defines no pay-rate permission. The charter's "a person who cannot see pay rates never sees labour
   cost" has no permission to bind to.

## Options (five-line stop)

- What: block 10 is two members with different owners; only the hours member has a decided design.
- Option A: orchestrator re-charters TIME-TOTALS-1 as **F4 only** (hours; M, Critical migration + rung, after F2
  which is on this base); labour cost rides P10 TIME-COST-1 then a cost-source total after the cost ruling.
- Option B: hold the whole block until P10 lands and the owner rules who sees cost; then one packet does both.
- **Recommendation: A.** It closes D04 / row 6 (the visible gap: actual vs planned hours) now; money waits for
  the rate store and ruling it needs anyway. The split is the orchestrator's (AGENTS §3), so this lane did not make it.

## Decisions (one line each)

- Rate source written down: per-worker dated rate, frozen at approval (TIME-CLOCK §9 / INV P10) — **design read owed**
  on (i) whether a cost total may read unapproved time, (ii) the cost permission (amendment 4), (iii) half-even (W4)
  vs half-away-from-zero (F4) when a cost total and an hours total sit side by side.
- TRAIN-3 merge **not made**: FAB-GAPS-3-S1 does not contain `origin/packet/TRAIN-3`; a trial two-parent merge
  conflicts in 8 files (`.github/workflows/ci.yml`, `package.json`, `scripts/run-matrix.sh`,
  `docs/execution/audits/FAB-PROJECT-GAPS.md`, four `test/architecture`/`test/helpers` reachability and
  expected-red files). Aborted: resolving `.github/` in a no-code stop adds a Critical-read item for nothing; the
  build lane does it (two-parent, no rebase) when re-chartered. FAB-GAPS-3-S1's own review also owes this merge.
- Nothing pushed but this record; no gate weakened, no limit raised.

## Claims

1. No code, test, migration or control is claimed. The expected-red file `test/evidence/TIME-TOTALS-1.expected-red.json`
   is not written (no claim to kill).

## Controls owed by the build (from the designs; for the re-chartered lane)

- F4: C-F4a company predicate dropped; C-F4b open entries included; C-F4c permission skipped -> withheld read;
  C-F4d 3 x 20 min at scale 1 -> 1.0 h (0.9 = red). Cost (after P10): C17 dated-rate SQL; cost shown without the
  ruled permission; unapproved entry costed.

## Gates

- `scripts/check-records.sh` rc 0 (build mode); one warning: line 4 uses the charter's `full (pending)`, the checker
  wants `pending full` (FAB-GAPS-3-S1 has the same line). Full CI not run (none owed for a stop).

## Test it yourself

- `git show origin/packet/TIME-TOTALS-1 --stat` -> one file, this record. Read "Options" and rule A or B.

## Filed

- MFG-GAPS block 10 row text ("hours x rate as labour cost") contradicts read amendment 15; fix on MFG-AUDIT-1 re-record.
