# BOOKING-SLOT-UI-DESIGN — booking a unit from a record page

Status: AMENDED 2

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/47729308253

- Design: [`docs/design-notes/BOOKING-SLOT-UI.md`](../../design-notes/BOOKING-SLOT-UI.md). No product code. Base `origin/main` `3ce189bc5`; branch `packet/BOOKING-SLOT-UI-DESIGN`.
- Amended from the Critical design read [`BOOKING-SLOT-UI-design-read.md`](../reviews/BOOKING-SLOT-UI-design-read.md) (BUILD WITH AMENDMENTS): all 11 findings verified against code, none found wrong; mapping in design §8, one-way doors in §9.
- Amended again from the confirming read [`BOOKING-SLOT-UI-design-confirm.md`](../reviews/BOOKING-SLOT-UI-design-confirm.md) (AMEND AGAIN): items 1-4 and 11 applied, none found wrong (one citation corrected: `0126:383-385` is a plain read today); log in design §8, round 2.
  - Item 1: the state check is also in `booking_apply_kit`, per member after the receipt return, read from the pinned catalog in SQL (no executor list); set forms of S7/S2.
  - Item 2: migration `0133` adds a live-only answer; Hold/Confirm/Cancel take their booking id from it; own sentences for permission, usage-limit and read failure; control C9.
  - Items 3, 4, 11: wording.
- Inputs: BOOKING-SLOT design (§11.3 ruling), BOOKING-SLOT-1 (code, record, review DEFECT 2/3, NOTE 6/8/11, orchestrator amendment), BILLING-BINDINGS-1A (Generate Task precedent), FORMS-UX design.

## Claims (design)

1. No booking screen: the generic record Task gains T1 interval input, T2 availability statuses, T3 booking value source (unavailable when the bookings read is unreadable), T4 step-result read, T5 step-1-only precondition offer rule (slice 3), T6 refusal returns to the entry step for catalog-marked codes.
2. `declareBookingSlot` (hash domain `booking.slot/v2`) writes Hold, Book, Confirm and Cancel Tasks and records their ids and the `<own>_bookings` ids in its choices; `addBookingSlotTasks` gives an existing role its Tasks; a first-party owner gets none. DEFECT 2's skip stays permanently.
3. Confirm/Cancel find the live booking through `<own>_bookings`; migration `0133` (provisional) adds plain-slot `resourceId` (resource read grant), `deadline` and history `operation`, with a reader floor and a stated read window. Confirm/Cancel/assistant card refuse to render without the unit title. Set bookings are ignored; Cancel = hold or confirmed.
4. Availability before Hold from one `booking.availability` call per 16-row page; Hold stays the authority.
5. Refusals: one sentence per code incl. `booking.closed` (expired/otherwise), `unresolvedBoundary`, `groupOperationRequired`, `ownerStateNotAllowed`.
6. `limitBookingStates` is a separate member; the role revision never carries the state rule. Written on hold, confirm and changeInterval, inherited by widened roles, never on cancel. `booking_apply` and `booking_apply_kit` (migration `0134`, provisional) check after the receipt and the owner-revision check, from the pinned catalog. A placed popup makes the limit refuse by name.
7. `availablePopups` resolves declared-read Task conditions, so the owner's placed button shows.
8. Assistant: flat Hold form, one wire shape; Hold+Confirm only as the Book pair; card prints unit, offsets, zone name and pinned state.

## Controls declared (silent-harm only)
S1 state check reads and enforces · S2 owner row `FOR SHARE` · S3 pinned review revision · S4 bookings read under its own permission · S5 every wire key equals the card (DST overlap) · S6 widget never picks an offset · S7 retry returns the receipt after a transition · S8 set hold of a Draft visit refused · S9 no unit, no card · S10 unreadable bookings offer no Task · C9 busy record still offers Cancel · C1 Cancel never limited · C2 retire reopens · C4 every shipped Task still offered · C5 placed popup shows.

## Decisions
- Teach the planner a flat form rather than flatten the executor arguments.
- State check in `booking_apply` and, per member, in `booking_apply_kit`, after each receipt return and the owner-revision check, read from the pinned catalog in SQL (round 2); never in the executor before the receipt.
- Bookings read for the Tasks is the live-only answer of 0133 (round 2), not full mode; full mode would refuse a busy record with `booking.usageLimit`.
- Group-owned live booking on a slot resolves T3 `state` to `'group'`: no Task of the role shows.
- "Held until" in Hold's own result moves to slice 2 with T4; slice 1 shows the deadline in Confirm's review via T3.
- `addBookingSlotTasks` is built although pre-tenant, so a v1 role can be booked from a screen.
- FORMS-UX-1: no restyling; new controls render through its field anatomy.

## Slices
1 Hold/Confirm/Cancel Tasks, T1/T3/T6, migration 0133, popup source, sentences · 2 statuses, T4, Book (BOOKING-SLOT slice 2 first) · 3 T5, `limitBookingStates`, executor + 0134 · 4 assistant. Slice 1 waits for BOOKING-SLOT-1 on `main`; slice 3 serializes with BOOKING-SLOT slice 2.

## Owner questions
Ten, each with a recommended answer and the read's verdict (design §6): Q1, Q5, Q7 SAFE; Q2 SAFE (Findings 2, 4 in); Q3 SAFE and preferred; Q4, Q9 SAFE with Finding 3; Q6 SAFE with Finding 6; Q8 SAFE after Finding 5; Q10 (first-party owner, new) unread.

## Owed elsewhere
- BOOKING-SLOT-1 fix round: remove `availableInStates` before merge (orchestrator amendment 1).
- BOOKING-SLOT design §3.4/§7 (`BOOKING-SLOT.md` on `packet/BOOKING-SLOT-DESIGN:181`, not edited here): default the set's `usageQueryId` to `<own>_bookings` (shared ids). The earlier claim that the ids were "written into both notes" was wrong; only this note has them.

## Gates

- Prettier clean on both docs. `scripts/check-records.sh`: exit 0, no finding for this packet (build mode; pre-existing findings for other packets unchanged). Preflight on the committed tree: 12 of 13 steps green; `lock-observability` fails on the cloud sandbox root (its two lease-unwritable tests), as other cloud lanes record; docs-only change.

## Not verified
Whether a lifecycle transition moves the owner revision; derived state fields; the expiry `operation` value; sealed-role permission grants; `booking_record_change`, kit path, availability SQL. No screen walkthrough (cloud lane).
