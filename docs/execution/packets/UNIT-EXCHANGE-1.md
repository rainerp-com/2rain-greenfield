# UNIT-EXCHANGE-1 — change the booked unit during a booking: one press, stock both ways, the booking goes on

Status: BUILDING (first commit: what exists, what is missing, the slice)
CI tier: pending full
Branch `packet/UNIT-EXCHANGE-1` from `packet/BATCH-257` cf1686bb8. Critical: booking, stock, one migration. Numbers (migration 0248, reader rung, shards) are provisional.

## Start
**Exists.** The booking engine's `swap` (0059, `booking_fulfil`) ends one unit's use and begins the other's at one instant inside one booking; billing reads one run of time (`billing-exchange.test.ts`: 210.00, not 240.00). Hand over and Return of a unit that is stock move one item each in the booking's transaction (0221, 0224, `postUnitTransfer`). `addBookingSlotTasks` already changes a role after it was made (its `stock` setting). `byNameOnly` marks a right nobody gets by default (0216).
**Missing.** No form makes the step. A role that moves stock refuses it (`booking.stockLinkedRole`). The stock pairing knows one way out and one way back for each booking. Nothing says what an exchange will do before the yes.
**Slice.** `exchange` as a third choice of `addBookingSlotTasks` (no new change kind): a "Exchange" Task on the owner's page, under its own right, given by name only. Before the hand-over it changes the booked unit; after it, it also moves stock: the first unit back to where it left from, the second from its place to its out place, both or neither. The pairing is keyed by the leg of the booking.
**Left.** Another price, time without a working unit, one record for several units (design note, decision 1).
