# BOOKING-SLOT-UI-DESIGN — booking a unit from a record page

Status: DESIGNED

CI tier: pending quick

- Design: [`docs/design-notes/BOOKING-SLOT-UI.md`](../../design-notes/BOOKING-SLOT-UI.md). No product code. Base `origin/main` `3ce189bc5`; branch `packet/BOOKING-SLOT-UI-DESIGN`.
- Inputs: BOOKING-SLOT design (§11.3 ruling), BOOKING-SLOT-1 (code, record, review DEFECT 2/3, NOTE 6/8/11, PLAIN ANSWER a-d), BILLING-BINDINGS-1A (Generate Task precedent), FORMS-UX design.

## Claims (design)

1. No booking screen: the generic record Task is extended with five optional v6 keys or rules: an interval input (T1), availability statuses on a reference picker (T2), a booking value source (T3), a step-result read (T4), and Tasks offered only where their steps' preconditions hold (T5).
2. `declareBookingSlot` writes Hold, Book, Confirm and Cancel Tasks on the owner's record page (the bindRatePlan precedent). The bare-command dead buttons (DEFECT 2) then disappear through `taskOwnsCommand`. The popup block places a relabelled button unchanged.
3. Confirm/Cancel find the booking with no id typed: at most one live booking per (owner record, role) (`booking_live_owner_slot`). It is read through a minted owner bookings Q2, and the review pins the revision, so a moved booking is `staleRevision`, never confirmed blind.
4. Availability is shown before Hold, from one `booking.availability` call per 16-row page with `work` = this order. The Hold stays the authority.
5. Refusals: one plain sentence per Booking code, including expired hold, stale revision, `noLongerAvailable` and the new `ownerStateNotAllowed`.
6. When booking happens is the business's choice: a separate `limitBookingStates` rule member (not a reserved role key; departs from NOTE 11 with the reason given). It is enforced in the booking executor because the gateway never evaluates capability preconditions (silent-harm control S1). Cancel is never limited.
7. Assistant: the planner takes a flat Hold form and builds the one nested wire shape. The plan card is rendered from the wire arguments. Confirm/Cancel resolve the live booking. Hold keeps `confirmation: 'none'` (plan approval is the yes); Confirm/Cancel keep the person's grant.

## Controls declared (silent-harm only)
S1 executor state check · S3 pinned review revision · S4 bookings read is read-only · S5 assistant card equals the wire arguments · S6 daylight-saving offset never silent.

## Decisions
- Teach the planner a flat form rather than flatten the executor arguments: one wire shape stays shared by the UI, executor, SQL, exact set and goldens.
- Book (hold + confirm in one review) is added because the contract-time ruling makes a long hold impossible (≤ 24 h).
- Handyman all-or-nothing booking stays the exact set (BOOKING-SLOT slice 4); this packet gives one Task per role.
- Grants: minted reads reach only all-permission roles (DEFECT 3). The walkthrough uses Admin, and a generic "give a permission to a role" member is an owner question (Q6), shared with BILLING-BINDINGS §7.
- FORMS-UX-1: no restyling; new controls render through its field anatomy.

## Slices
1 Hold/Confirm/Cancel Tasks + bookings read + sentences · 2 availability statuses + Book · 3 `limitBookingStates` · 4 assistant. Slice 1 waits for BOOKING-SLOT-1 on `main`; slice 3 serializes with BOOKING-SLOT slice 2.

## Owner questions
Nine, each with a recommended answer (design §6): Hold confirmation, Book, separate state rule, one state list, busy units shown, grants, day grain, prefill, all-or-nothing.

## Gates

- Prettier clean on both docs. `scripts/check-records.sh`: no finding for this packet (build mode; pre-existing findings for other packets are unchanged). Preflight: 12 of 13 steps green. `lock-observability` fails on the cloud sandbox root, as other cloud lanes record; this is a docs-only change.

## Not verified
The plain-slot usage terms (revision, state, resource, agreed interval, hold deadline). Whether T5 belongs in `previewTaskEligibility` or in the offer loop. No screen walkthrough (cloud lane).
