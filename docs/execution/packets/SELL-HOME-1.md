# SELL-HOME-1 — only a thing that is free and at home is sold or written off

Status: BUILDING
CI tier: pending full
Branch `packet/SELL-HOME-1` from `packet/BATCH-274` 610cd3762. Critical by path: migration 0327. Trades: hire of units (sold, written off), a repair shop's loan units, rooms or vehicles taken out of use. No trade word in the code.

## What it does
A company puts one rule on an action of a record, such as Sell or Write off: it is refused while a booking of the record waits or has it out, or while anything else has it. The refusal names each with its day. Where the thing is also stock, the review says that the action takes nothing out of stock and which slip does; the action that leads back says which slip to reverse.

## How
- **Reused:** the rule on an action (`guardMove`), its `notBooked`, the one state writer that asks it under the record's lock, `hasNow` (HAS-NOW-1), the reviews `previewMoveStop` and `previewMoveWarnings`, the stock adjustment (COUNT-BOOKS-1) and the slip of a sale.
- **New, no new kind of change:** two optional words on `notBooked`. `nobodyHas`: nothing else has it either. `stockLeaves` (sale or adjustment): by which slip its stock leaves, only where the company says it. Without them a release keeps its bytes. Reader 240 (provisional). No permission, role, account or grant.
- **Migration 0327** states two functions again from their last texts: `staff_member_closed_part` (0325) with two rows, so both words stay closed in the real sign-in; `booking_move_open` (0265), which also answers the times a record is out of service.
- **At home** needs no question of its own: the database moves a unit's stock only together with its hand-over and return, and no release may cut that link while one is out. "Out" and "somebody has it" are one fact.
- **Doors.** The press is refused in the one writer: page, list, board, another record's button, a follower, the daily run, the API, the assistant. Before the yes it is said on the page, the Task page, the approval list and in the assistant's plan. An import only makes records in their first stage, so it sells nothing.

## The design read (REVISE at c438ab6e8, four points, all built)
1. A sale record's own step takes the unit before it moves it, so the rule would have refused every such sale. What the pressing record has by its own step is left out; its booking and every other holder still refuse.
2. The words were untrue once a slip was made. Now: "takes nothing out of stock. If no ... has taken this one out yet, make one. If one has, do not make a second." The same for the way back.
3. Customize, the assistant and the approver read which actions count as having the thing, which do not, and why. A time out of service is said on the review; it does not refuse.
4. Running clocks are left out. A holder a person may not read gives no name, type or day.

## Found while building
- With the rule on "Send to repair" the review told people to make a stock slip. A slip is now named only where the company said how the stock leaves.
- `bookingsOfRecord` asks the calendar for a booking "from now" in a role that may not read it ("permission denied for schema platform"). Cured, tested with the new rule; the older one takes the same line.
- The wider rule takes the place of the older one on the same action; a warning never replaces a refusal.

## Limits
- The slip is made by a person. Nothing links it to the unit, so the program does not know whether it was made, and says so. A sale's slip names the item, not the unit: stock of a unit in a check can still leave by a slip.
- A booking of any one of a kind is no booking of this unit. A confirmed booking whose hours are over and that never went out stands no more, as before.
- A lost unit whose hire is open is not written off: Return first. Closing that hire without a Return (HIRE S29) is not cured here.
- A step of another record is refused at the press, with the sentence; its review does not say it before.
- A sold thing can still be booked where its stage does not stop bookings; the approver reads that.

## Controls (`test/evidence/SELL-HOME-1.expected-red.json`)
7, each run red for its own reason and restored here: `sh-only-bookings-asked`, `sh-own-booking-let-go`, `sh-hidden-booking-dated`, `sh-older-program`, `sh-warning-replaces-refusal`, `sh-open-in-worker`, `sh-open-in-database`.
Older ones that follow their text, none deleted. Run red and restored: `be-booked-unit-leaves`, `credit-limit-open-for-staff` (its test asked for the whole closed list, now for its own row). Pointed at 0327 and not run: `batch-266-shares-closed-for-staff`, `batch-268-prepared-closed-for-staff`, `batch-268-corrections-closed-for-staff`, `b271-waiting-lines-open-for-staff`, `chart-closed-in-the-database`, `mt-open-in-database`, `papers-linked-closed-for-staff`, `cancel-effects-hold-ignored`, `cancel-effects-line-booking-ignored`.

## Gates (sandbox PostgreSQL 16 en_US.UTF-8, Node 22.24.0; the pinned 22.22.2 is not on this machine)
- Green: typecheck, eslint and prettier on touched files, `regen-shared --check`, boundaries, the shipped and the demo release (unchanged bytes), the controls' manifests (7,762 entries). The schema picture was made again: only the two functions differ. This machine sorts the two `attest_booking_approval` the other way round, so their order was put back to that of `main`; `check:schema` here is red for that order alone.
- PostgreSQL, 0 failed: `sell-home` 8 cases, `sell-home-doors` 3, `proof-hire-stock` 21, `proof2-hire-sold` 1, `booking-edges-moves` 6, `-stages` 5, `has-now` 12, `has-now-finish` 8, `parts-settled` 8, `credit-limit-together` 12, `booking-class-reservation` 35, `cancel-effects` 6, `-lines` 4, `returned-unit-holds` 6, `staff-open-kinds` 1, `count-books-scrap` 6.
- Unit: all pairs of parts 1,509 and the files that touch this code, 0 failed.
- Still running at this commit: the other unit files, and the compiler, integration and architecture suites.
- Not run: full CI; a real browser; an amount in the books by this rule itself (that a scrap leaves at cost to Stock differences is `count-books-scrap`, a sale at cost `proof2-hire-sold`); a follower, the daily run and an import by themselves (one writer, by reading).

## Filed
- In the older rule a booking's hours are shown to who may read the record without its bookings list. Not this packet's.

## Test it yourself
1. Customize, "Rule on an action: Pumps while it is booked": choose Write off, tick "Also while anything else has it now", choose "A stock adjustment", approve.
2. Hand a pump over and press Write off: refused, the hire is named with its days, stock stays 2 / 1.
3. Return it, finish its check, press Write off: the review says that a stock adjustment is still to be made. Confirm, make it: 2 / 0.
4. Press the action that leads back: it says which slip to reverse.
5. Or: `node --import tsx --test test/postgres/sell-home.test.ts` (about 5 minutes).
