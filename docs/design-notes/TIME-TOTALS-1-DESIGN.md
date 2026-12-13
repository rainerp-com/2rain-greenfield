# TIME-TOTALS-1 — design addendum: total clocked hours now; labour cost belongs to TIME-COST-1

Status: DRAFT, design read owed. Docs only, 2026-12-11. Answers `docs/execution/packets/TIME-TOTALS-1.md` (STOP
record, same branch). Reuses, does not redesign: FAB-GAPS-3 §5 F4 (hours total), TIME-CLOCK §9 / INV-VALUATION P10
TIME-COST-1 (dated rates, approve, frozen cost), INV-VALUATION D8 and D11, and the owner's 2026-12-11 approval that
WIP and labour enter the books (INV-VALUATION-DESIGN read, owner addendum). MFG-AUDIT-1 read am. 4 and 15.

## Decision

1. **TIME-TOTALS-1 totals hours only (Option A of the record).** It is FAB F4: `addDerivedValue` `total` with
   `source: { kind: 'timeEntries' }`, exactly as FAB-GAPS-3 §5 designs it. It closes D04 / FAB-PROJECT-GAPS row 6
   (actual vs planned hours). No rate, no money.
2. **Labour cost is not "hours x a typed rate"** (MFG am. 15). The rate source is TIME-COST-1's company-owned,
   append-only, dated rate per worker, chosen in SQL on the entry's `work_day`; cost is frozen on the **approve**
   revision (rate x seconds / 3600, quantized once, half-even, currency exponent); a missing rate refuses
   `rate.missing`. Books: P11 INV-LABOUR-WIP-1 posts approved labour to WIP or job expense, credit "Labour applied"
   (D8, no overhead), now owner-approved to enter the books.
3. **The money total is a later member of the same block**, owned by TIME-COST-1 (or a follow-on after P10):
   `source: { kind: 'timeCost' }` sums the **frozen** minor units of approved entries in the record's company. It is
   not built here, and it is not a separate screen.
4. **Order.** F4 runs after F2 (on `packet/FAB-GAPS-3-S1`, this branch's base), MFG wave 2. The build lane merges
   `origin/packet/TRAIN-3` (or later) two-parent first; the 8 conflicts the record lists are the lane's to resolve.

## Generic building block

The existing `addDerivedValue` `total` (Customize) over the existing `addTimeEntries` block, on any record type with
time (work orders, repair orders, jobs). Shown through the existing record page and list columns; no time screen.

## Invariants (from F4; restated so the build cannot drift)

- I1 Closed head revisions only; open clocks are not counted and the page says so (A8).
- I2 Seconds are summed exactly; hours = seconds / 3600 rounded once, half away from zero, at the total's scale;
  roll-ups sum inner **seconds**, never rounded hours (A11).
- I3 Read in the record's company under its read grant and the minted time-read permission; SQL
  `platform.time_seconds_for_records` (SECURITY DEFINER) checks both; a withheld value shows "Hidden", never 0 (A10, A12).
- I4 (for the later cost total) a cost total reads approved, frozen cost only; an unapproved entry contributes hours,
  never cost, and the page says "Not yet approved". It sums frozen minor units and never re-rounds, so half-even
  (cost, per entry at approve) and half-away-from-zero (hours, per total) never round the same quantity.

## Permissions

- Hours: the time-read permission TIME-CLOCK mints ("See <type> time"). No cost permission is involved.
- Cost (later): **one** cost-read permission for the whole product (INV D11 `inventory.cost.read`, shared with FAB
  F5/F6 per INV read am. 31; whichever exists on the base is reused). Pay-rate rows are TIME-COST-1's to guard (rate
  management permission; a person who cannot see pay rates never sees a rate). The owner's "who sees cost" ruling
  (MFG am. 4) is still owed before any cost figure ships; it does not block the hours total.

## Tests and expected-red controls owed (`test/evidence/TIME-TOTALS-1.expected-red.json`)

- C-F4a drop the company predicate in the SQL -> another company's seconds counted (red).
- C-F4b include open entries -> an open clock changes the total (red).
- C-F4c skip the permission check -> a withheld reader sees hours (red).
- C-F4d 3 x 20 min at scale 1 -> 1.0 h; summing rounded per-entry hours gives 0.9 (red).
- Tests: roll-up of two child records sums seconds; "Hidden" for a withheld reader; open-clock note shown; walk D04
  flips (probe re-pointed from `addActualHoursTotal`); whole MFG walk re-run after the train merge (MFG am. 13).
- Owed by TIME-COST-1, not here: C17 dated-rate SQL; unapproved entry never costed; cost shown only with the ruled
  permission.

## Out of scope

Rates, approval, frozen cost and the `timeCost` total (P10 TIME-COST-1); posting labour to WIP or expense (P11);
overhead (D8: none in v1); burdened vs wage-only rate (accountant, INV read am. 29); billing time to a customer.

## Charter correction

MFG-GAPS block 10 "hours x rate as labour cost" is replaced by: "hours total (F4, this packet); labour cost
(TIME-COST-1 then P11)". Recorded for the MFG-AUDIT-1 re-record.
