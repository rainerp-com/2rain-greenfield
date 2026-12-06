# TIME-CLOCK-DESIGN — clocking in and out on any record, designed as one Customize block

Status: AMENDED

CI tier: quick https://github.com/rainerp-com/2rain-greenfield/actions/runs/47682298751

- Design: [`docs/design-notes/TIME-CLOCK.md`](../../design-notes/TIME-CLOCK.md). No product code, no migrations.
  Base `origin/main` `79fdcdac3`. Branch `packet/TIME-CLOCK-DESIGN`. Cloud lane.
- Inputs: X6-WORKERS (W1-W5) and the merged W1/W2-W5 code (`0123`, `0125`, `account-link-read-model.ts`,
  `staff-protocol.ts`); RENTAL-CUSTOMIZE-GAPS S12/S15/S32; billing `headsAt`; ADR-0094; the `bindRatePlan` Task
  precedent; BOOKING-SLOT-UI (T3/T5/T6, `limitBookingStates`).
- Amended per the Critical design read `docs/execution/reviews/TIME-CLOCK-design-read.md` (BUILD WITH AMENDMENTS):
  items 1-24 verified on `origin/main` and applied; none rejected. Table: design §"Design read amendments".

## Claims (design)

1. One platform capability `time.entry/v1` with append-only revisions, current heads, a per-person lock row and
   receipts that compare actor, operation, input and release. Written only by `north_star_internal.time_apply`, a
   copy of the `booking_apply` skeleton; HUMAN actors only. Clock events use server time only, with a closed input
   key list. The work day is the company business day of the start; no calendar refuses.
2. Three Customize members: `addTimeEntries` (per company-owned, Customize-built type), `setTimeClockRules`
   (tenant-wide, always declared in the release, never a default in code) and `limitTimeClockStates` (clock in
   only). A Customize entry and a Settings → Time rules form offer them before the drafter does.
3. T7 resolves the viewer's open clock and name on the server; buttons and results name that person. T8 names the
   list extensions (total, history, Show void).
4. W1's link is reachable by the owner today; the Staff-page worker picker is its own item (identity boundary), not
   in this vertical. Entries for someone else use `time_worker_of`, the link live at the stated start.
5. Nothing invents hours: no timer and no `switch` closes an entry past the open-too-long limit. Stated times never
   overlap the person's other entries. Corrections are revisions with a reason. Void, never delete.
6. Approval freezes rate, seconds and a cost rounded once, half-even. An invoiced entry is locked; one source row
   per entry; quantities come from summed seconds.

## Controls declared (silent-harm only)

C1 closed input keys, server instant · C2 one open clock under concurrency (two connections) · C3 only the entry's
person clocks out · C4 company boundary on reads · C5 append-only (as table owner) · C6 company zone and boundary ·
C7 unlinked writes nothing · C9 heads only · C10 replay returns the first result · C11 no negative or interleaved
time · C13 archived refuses clock in only · C14 indicator is the viewer's · C18 clock out of this record and block
only · C20 own clock out always reachable · C23 no rules, no clock · C24 undeclared calendar refuses · C26 entry
company is the record's · C27 worker frozen after relink · C19 added entry carries the subject's worker · C21 no
stated overlap · C15 correction keeps history · C12/C22 switch at one instant, never over-age · C8/C8b state limit
· C16/C17/C28 frozen cost, SQL rate selection, no self-approval of stated time · C25 invoiced once and locked.

## Decisions

- Option C (platform capability) over a Customize line table (client time, revision collisions) and over booking
  fulfilment (plan versus actual).
- The overlap rule is tenant-wide because the worker is tenant-wide; rates are per company.
- Clock Tasks bind no record `expectedRevision`; slice 1 pins its admission with a test first.
- `keepOpen` is the only v1 behaviour when a record leaves an allowed state (Q3).
- Slices run in order (each replaces `time_apply`); corrections are slice 2. Slice 1 after BOOKING-SLOT-UI slice 1.
- Doors accepted on recommendation: rules always declared (9); linked sign-ins only, no shared-device mode (10);
  entry company frozen (11); open entries out of totals (12); invoiced entries locked (13); one permanent block per
  type (7); switch never closes an over-age entry (5, Q7).

## Slices

1 capability, `addTimeEntries`, declared rules (`refuse`), T7, indicator with Clock out (Critical) · 2 corrections
· 3 switch/allow, drafter, popup · 4 state limit · 5 approval and labour cost (= X6 W4, Critical) · 6 labour lines
on the invoice (after X5-DOCGEN). Migrations `0135`-`0140` are provisional; the orchestrator assigns them.

## Owner questions and one-way doors

One-way doors 1-13 (design §11) and questions Q1-Q11 (§12) each carry a recommendation. The design proceeds on them.

## Gates

- Prettier clean on both docs. `scripts/check-records.sh` exit 0 (build mode); the CI tier line cites the dispatched quick run on the design commit `cf09fae78`; docs-only, no executable or Critical path.

## Not verified

Minted `custom_` permission grant to non-owner roles and a step without `expectedRevision` (both pinned first in
slice 1); the assistant channel's actor; the transition path never reading time facts; no screen walkthrough.
