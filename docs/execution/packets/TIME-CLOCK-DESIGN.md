# TIME-CLOCK-DESIGN — clocking in and out on any record, designed as one Customize block

Status: DESIGNED

CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/47682298751

- Design: [`docs/design-notes/TIME-CLOCK.md`](../../design-notes/TIME-CLOCK.md). No product code, no migrations.
  Base `origin/main` `79fdcdac3`. Branch `packet/TIME-CLOCK-DESIGN`. Cloud lane.
- Inputs: X6-WORKERS (W1-W5) and the merged W1/W2-W5 code (`0123`, `0125`, `account-link-read-model.ts`,
  `staff-protocol.ts`); RENTAL-CUSTOMIZE-GAPS S12/S15/S32; billing `headsAt`; ADR-0094; the `bindRatePlan` Task
  precedent; BOOKING-SLOT-UI (T3/T5/T6, `limitBookingStates`).

## Claims (design)

1. One platform capability `time.entry/v1` with append-only revisions, current heads, a per-person lock row and
   receipts. It is written only by `time_apply`, a copy of the `booking_apply` skeleton. Clock events use server
   time only, truncated to the second. The work day is the company business day of the start, honouring the day
   boundary.
2. Three Customize members: `addTimeEntries` (per record type; Clock in / Clock out Tasks, Time list, minted
   permissions), `setTimeClockRules` (tenant-wide: overlap refuse/switch/allow, open-too-long flag, self-correct)
   and `limitTimeClockStates` (clock in only; clock out never limited).
3. One generic Task extension: T7, a `timeClock` value source resolved per viewer. If the read is unavailable, no
   Task is offered.
4. W1's link is reachable by the owner today (the Staff page), not by Customize (by design, S15). The minimal step is
   a worker picker on the Staff link field (bridge in slice 1). W3 is not needed. W4 is slice 5.
5. Nothing closes an open clock automatically. Corrections are revisions with a reason. Void, never delete.
6. Approval freezes the rate (`headsAt` on the work day), seconds, rounding and a cost rounded once, half-even.
   Labour lines reach the invoice through X5-DOCGEN, priced by billing and not by the cost rate.

## Controls declared (silent-harm only)

C1 client time refused · C2 one open clock under concurrency · C3 only the owner clocks out · C4 company boundary ·
C5 append-only · C6 company-day dating · C7 unlinked writes nothing · C9 totals read heads · C10 replay once · C11
no negative duration · C12 switch at one instant · C13 archived refuses clock in · C14 indicator is the viewer's ·
C8/C8b state limit in SQL, clock out never limited · C15 correction keeps history and needs permission · C16/C17
frozen cost and rate selection.

## Decisions

- Option C (platform capability) over a Customize line table (client time, revision collisions) and over booking
  fulfilment (plan versus actual).
- The overlap rule is tenant-wide because the worker is tenant-wide; rates are per company.
- Clock Tasks bind no record `expectedRevision`. The stale check is the entry's own revision.
- `keepOpen` is the only v1 behaviour when a record leaves an allowed state (Q3).
- Slice 1 runs after BOOKING-SLOT-UI slice 1 (same composition floor). Otherwise STOP (b).

## Slices

1 capability + `addTimeEntries` + T7 + Staff picker (Critical) · 2 rules, indicator, drafter · 3 state limit · 4
corrections · 5 approval and labour cost (= X6 W4, Critical) · 6 labour lines on the invoice (after X5-DOCGEN).
Migrations `0135`-`0138` are provisional; the orchestrator assigns them.

## Owner questions and one-way doors

One-way doors 1-8 (design §11) and questions Q1-Q6 (§12) each carry a recommendation. The design proceeds on them.

## Gates

- Prettier clean on both docs. `scripts/check-records.sh` exit 0 (build mode); the CI tier line cites the dispatched quick run on the design commit `cf09fae78`; docs-only, no executable or Critical path.

## Not verified

Minted `custom_` permission grant to non-owner roles; the transition path never reading time facts; the T6
`returnsToEntry` mark; no screen walkthrough (cloud lane).
