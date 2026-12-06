# UNIT-DOWN-DESIGN — a unit in repair cannot be booked, and is bookable again when the repair is done

Status: DESIGNED
Design only, no product code · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/main` `79fdcdac3` (after BOOKING-SLOT-1, PR #202). Design note: `docs/design-notes/UNIT-DOWN.md`.

## Finding: S12b does not work on main after BOOKING-SLOT-1

Four independent reasons, traced statically (note §3): R1 the probe runs before any booking operation exists;
R2 the walkthrough's Equipment is a class member, and no operation has `resourceEntity` = Equipment, so there
is no offer and no runtime operand (`booking-rules.ts:176-178`, `0090:7-10`); R3 its Status field is optional
and blocks need a required enum (`booking-rules.ts:190`, `booking.ts:461`); R4 a lifecycle state and any field
added after the first slot are never in the availability query (`lifecycle.ts:503-507`, `booking-slot.ts:686-687`).
A named slot plus a required choice field that existed before the slot does work.

## Summary

- Slice 1 glue on `declareResourceBlock`: lifecycle state as the status, a sanctioned added availability
  selection, class `memberBlocks`, walkthrough order. S12b flips.
- New closed member `declareResourceBlockDriver`: "{Resource} can't be booked while a linked {Driver} is in
  {states}". Stored as `blockDrivers` on one anchor booking binding; evaluated at decision time with the
  own-status rule in `booking_eval_block` / `booking_blocked_members`. Many drivers OR together; Done,
  Cancelled, archive end the block with no edit. Any record type with a link to any bookable type.
- Overlap policy per driver: `flag` (default; existing claims stay, the unit and the order page show the
  conflict) or `refuse` (slice 3; the move is refused while planned claims exist; possession never refuses;
  diary lock before the driver row, the booking writer's order).

## Claims

1. One finished repair never unblocks a unit another repair still holds (C1).
2. A block never cancels or changes an existing claim; overlaps are flagged on the unit and the order (C2, C7).
3. A hold racing a driver move is either refused or flagged, never silently held (C3).
4. A blocked class member is never picked or counted (C4).
5. Driver evaluation never crosses a tenant or environment and reveals no driver record or company (C5).
6. Under `refuse`, planned claims refuse the move and in-use possession does not (C6).

## Slices

1 Down blocks (G1-G5, `memberBlocks`, M1 half; S12b flips) · 2 Repair drives it (`declareResourceBlockDriver`
flag-only, M1 half, `blockedBy`, owner-usage flag, drafter; walkthrough S12c) · 3 Refuse the move (M2).
Serialize with BOOKING-SLOT slice 2 and BOOKING-SLOT-UI-1 (all mount booking).

## Migrations (provisional; orchestrator assigns)

M1 `0128_booking_block_drivers.sql` (replace block operand/eval/members, availability `blockedBy`, owner usage
`blocked`/`conflict`, activation reader) · M2 `0129_booking_driver_move.sql` (`booking_require_driver_move`).
No table changes; pre-tenant (ADR-0066).

## One-way doors (recommendations; owner accepts recommendations)

D1 a block is a state, not a dated interval · D2 default overlap policy `flag` · D3 any company's driver blocks,
labels only · D4 additive optional keys on the v1 bindings, reader rung raised · D5 driver condition =
lifecycle state or required enum, values only.

## Test it yourself

Read note §1 (scenario) and §11 (each slice's ten-minute check). Nothing runs in this packet.

## Decisions

- Options A (workflow writes Status) and B (move writes the unit) rejected: one shared field lets the first
  finished repair unblock a unit a second repair still holds, silently.
- Driver is a separate kind from `declareResourceBlock` so each driving type is declared and retired alone.
- `memberBlocks` is a new key, not `resourceBlocks` on the class binding, which already means the class record.
- Static trace only (no `node_modules` in this lane); slice 1's first commit turns R1-R4 into discovery probes.
