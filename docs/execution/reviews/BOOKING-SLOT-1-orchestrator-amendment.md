# BOOKING-SLOT-1 — orchestrator amendment to the fix round (2026-12-06)

Binding on fix round 1; supersedes two rulings in the fix prompt, after the BOOKING-SLOT-UI design read (Finding 8 and 9):

1. **NOTE 11: do NOT reserve an `availableInStates` (or similar) key in the role's hashed choices.** When booking is allowed is a separate rule member (`limitBookingStates`, BOOKING-SLOT-UI design). If the key was already added, remove it before merge, or, if removing it is impossible without moving a revision, record it in the record as "reserved, never used". Record under Owed: "booking state choice = limitBookingStates (BOOKING-SLOT-UI)".
2. **DEFECT 2: the exclusion of `booking.commitment/v1` unit commands from plain record-page buttons is permanent**, not "until BOOKING-SLOT-UI". Tasks read the operation catalog, not the page's command list, so the later Tasks do not need the skip removed. Word the record accordingly.
