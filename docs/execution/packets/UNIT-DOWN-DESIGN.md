# UNIT-DOWN-DESIGN — a unit in repair cannot be booked, and is bookable again when the repair is done

Status: AMENDED
Design only, no product code, no migration written · tier: none (docs) · Critical paths touched: none · stops: none.
Base `origin/main` `79fdcdac3`. Design note `docs/design-notes/UNIT-DOWN.md` (amended; §12 answers the read, §13 names the BOOKING-SLOT-UI-1 conflicts). Read: `docs/execution/reviews/UNIT-DOWN-design-read.md` (BUILD WITH AMENDMENTS, A1-A12).

## Finding: S12b does not work on main — five reasons
R1 probe runs before any booking operation; R2 Equipment is a class member, no operation has it as resource; R3 Status is optional; R4 lifecycle state and later fields are not in the availability query; **R5 (new) a class-only member has no availability query**, so G4 as first drafted could not be built.

## Summary
Slice 1: glue on `declareResourceBlock` (lifecycle state as status, class `memberBlocks` with no availability query, walkthrough order). Slice 2: `declareResourceBlockDriver` (flag only; driver states OR together; Done, Cancelled, archive unblock). Slice 3 (`refuse`): **unblocked by the design** for lifecycle-state drivers (diary lock before the UPDATE; class reservations counted); two build-time checks recorded in note §5.4.

## Answers to the design read (orchestrator ruling = owner accepts recommendations)
| A | Answer | Where |
| --- | --- | --- |
| A1 lock order | Confirmed false: the UPDATE (interp:6021) precedes `assertRecordStateMove` (:6037). Diary lock now before the UPDATE; deadlock case is control C6b. OR-5 | §5.4, C6b |
| A2 other ways in | Table of every way; `refuse` only for lifecycle moves of a driver with no capability writers and a non-blocking initial state; relink and restore flag, and the sentence says so. OR-4 | §5.4, C6c |
| A3 class reservations | Under `refuse`, also refused when the class gets short; flag under `flag`. OR-6 | §5.4, C6d |
| A4 availability gate | M1 widens `block_feature` to `memberBlocks` and `blockDrivers`; query rung provisional 101 | §5.3, C8 |
| A4b window read | M1 replaces `booking_window_blocked` (0110) so company-owned units see drivers | §5.3, C9 |
| A5 class-only member | Chosen: no availability query; field selected by the member's Q0 get; grant = that permission. OR-1 | §3 R5, G4 |
| A6 order-page leak | Flag goes on BOOKING-SLOT-UI-1's live answer, only under the unit's read grant, bare (no labels). OR-3 | §5.3, C7 |
| A7 blocked forever | A blocking state with no way out is refused with a plain sentence; removing the last exit is a dependency. OR-2 | §5.2, §6, C12 |
| A8 controls | C2 regression only; C3 refuse-only; added C8-C13 incl. unresolvable operand, anchor loss | §10 |
| A9 history | Today nowhere on the unit (move rows company-owned only); door D6, build before first tenant; OR-7 | §9 D6 |
| A10 doors | D3 company scope now a declared choice (default any); D7 archive, D8/D9 limits, D10 possession, D11, D12 listed; unknown vs unresolvable: both block, way out stated | §8.4, §8.9, §8.10, §9 |
| A11 dependencies | Links are create-time (prerequisite); BOOKING-SLOT-UI-1 must merge first; anchor guard is a hard precondition and covers class operations | §5.2, §11 |
| A12 specification | `booking_require_driver_move` signature (no tenant, release or time argument); domain on state column; no selection collision with lifecycle (traced); plain sentences; cite and function-family fixes | §5.4, G1-G2, §6 |

## BOOKING-SLOT-UI-1 conflicts (built, under review; note §13)
Order page reads `booking_owner_live`, not `booking_owner_usage` (flag moved there); it holds migration 0128 (M1 now 0129, lands after); rungs 89/90 vs provisional 100/101; sentences go in `booking-task.ts`, not the catalog; `booking-slot.ts` is shared (re-check G2 after rebase). No conflict blocks the design.

## One-way doors (plain recommendations in note §9)
D1 state not dates · D2 flag by default · D3 company scope a choice, default any · D6 history deferred (before first tenant) · D7 archive unblocks · D8 line-table repairs cannot drive · D9 one rule per link · D10 possession never refuses · D11 `refuse` covers moves only · D12 nobody is notified.

## Migrations and rungs (provisional)
M1 `0129_booking_block_drivers.sql`, M2 `0130_booking_driver_move.sql`; operation rung 100, query rung 101 (86-99 reserved).

## Test it yourself
Read note §1 (scenario) and §11 (each slice's ten-minute check). Nothing runs in this packet.

## Decisions
- Options A and B rejected: a shared field lets the first finished repair unblock a unit a second repair holds.
- Driver is a separate kind from `declareResourceBlock`; `memberBlocks` is a new key, not `resourceBlocks` on the class binding.
- Static read only (no `node_modules`); the design read's unopened cites were opened here: 0110, lifecycle.ts:495-530, field-definition.ts:69, link.ts, interp:5998-6065.
- Not verified: whether a company-B record can link a company-A unit; slice 2's first commit tests it (note §8.4).
