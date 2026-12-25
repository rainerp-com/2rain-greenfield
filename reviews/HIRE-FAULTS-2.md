Verdict: ACCEPT
b0bc1da5cfd780d09f3f1ba2e0057fbba2982ea6

Read against 50bda0f31, the lane's own three commits. Reading only; nothing was run. No amount changes anywhere: the diff touches no pricing, billing or ledger code. No blocking defect. The points below are for the lane to fold in before it writes "BUILT".

## What was checked and holds

**The number of the transfer.** The database asks for the revision of the hand-over event (0293, `booking_stock_matches`). N is the booking's revision after the take-back.
| Case | Event | Program's number |
|---|---|---|
| hours not over | N+1 | N+1 |
| hours over, not swept, page says N | N+2 | N+2 (`withLapsedBooking`, then +1) |
| swept, page read after it, says N+1 | N+2 | N+2 |
| swept between page and press, page says N | N+2 | N+2 (`marked`) |
| the sweep passes between the program's read and the write | N+2 | N+2 |
| the hours end between the program's read and the write | N+2 | N+1: refused at commit, whole; the next press works |
| marked "no show" by a person | none | the engine answers `booking.closed` |
| older page (N-1, or before "Change dates") | none | `booking.staleRevision` |

- **Pressed twice, same request:** the booking is one or two revisions on, the program steps aside and the engine gives its stored answer. This also holds for the other unit after an exchange.
- **Two presses at once:** the second finds the booking out and is refused. Booking and stock are one transaction, so both halves roll back.
- **Exchange after the take-back:** the other unit goes out on a number of its own, and its return and a later exchange find that number. An exchange before it: the take-back itself is refused, as before.
- **Paused hire:** the take-back voids the pauses; the number comes from the booking's revision, so earlier pauses do not matter.
- **Another customer had the unit since:** `booking_check_use` refuses with `booking.capacityTaken`; nothing moves.
- **Out twice, or an event without its transfer:** `booking_stock_true` and the pairing trigger at commit are unchanged and stand behind every row above. A wrong number can only refuse.
- **Rent:** it is taken from the use, which starts at the time typed. 3 x 90 = 270.00 and 2 x 90 = 180.00 are right.
- **0304:** compared with 0293, its last text. Only `'noShow'` was added. Read only, grants kept, silent where a role has no corrections.
- **Rights:** none wider. Without the choice, or without the right to see the bookings, `booking.handedOverBefore` still refuses.

## Smaller points, to repair

1. **A job's step now refuses work that goes through today, with an untrue sentence.** `linked-step-stock.ts:146`. `last.at` is the latest movement of any unit of the booking, not of the unit that leaves.
   Example: agreed day 1 to 8. Pump A out "day 3", taken back, exchanged for pump B. On day 5 the job's Delivered is typed "day 2". At the base B goes out, 2/1. Now it is refused: "B was handed over on this booking before, and that was taken back". B never was. Hand over on the record still works, so nothing is lost.
   Repair: compare only when the last way out was this same unit's. Add the test "exchanged, then Delivered earlier: 2/1".
2. **The month sentence is not true of every rule it stands on.** `pricing-window-words.ts`, `MONTH_COUNT_WORDS.own`: "to the same date of the next month".
   - One stretch (`serviceTerm`, what the form makes for several prices) with a stop of the charge: a month is counted in charged days (`cover.ts`, `continuousMonths`). From 11 June, charge stopped 1 to 6 July: the 930.00 month has 30 charged days and ends 16 July, not 11 July. With 50.00 a day beside it and a return on 16 July the bill is 930.00; by the sentence a reader expects 930.00 + 5 x 50.00 = 1,180.00.
   - A month that begins on the 29th, 30th or 31st: 31 January runs to 28 February. `CALENDAR_MONTH_WORDS.whole` says this already.
   Repair: add "or to the last day of a shorter month", and for `serviceTerm` "days on which the charge is stopped are not counted, so it ends that much later". `PRICE_LENGTH_WORDS` has the same old gap.
   The rest is right. The sentence stands only where a price per month is used, and not in day, week or 4-week windows. The example stands only on a month price alone, by its share, by calendar month, without cap, minimum, discount or advance: 930.00 + 21/31 x 930.00 = 1,560.00, billed 620.00 and 940.00.
3. **Said twice.** In the form's preview of several prices `PRICE_LENGTH_WORDS` already says how a month runs, and `own` says it again a few lines on (`booked-record-draft.ts:1531`).
4. **Advice that cannot be followed.** `refusal-sentences.ts`, `booking.handedOverBefore`: "Otherwise: Cancel this booking and book it again." Once the hours are over, this packet's own case, Cancel is refused (`booking.closed`). Say "Otherwise book it again; if its hours are not over, cancel this booking first."
5. **The record is behind the code.** It says "The cure, no migration" and "Stays: every migration", but 0304 exists. It does not name the new refusal `booking.outBeforeTakenBack`, which the brief asks for. Status, controls and gates are still to be written.
6. **Tests missing for claims that hold only by reading:** the same press twice after the agreed end (one transfer, 2/1), also for the exchanged unit; a hire that was paused before the take-back.

## Controls
All seven match once, and every older control on the changed files still matches once; none is left pointing at the replaced text of 0293.
- `hf2-other-unit-way-out`: its expected text is doubtful. With `null` the number is the one pump A's transfer already has, so the stock kernel may answer with a conflict of its own before the booking's check at commit says `booking.stockTransferRequired`. Run it before relying on it.
- `hf2-page-before-the-clock` expects only `booking\.`, which any booking refusal satisfies. Name `booking.stockTransferRequired`.

## For the join
- Migration 0304 is also used by LOOSE-ENDS-271, MONEY-ASKS-1 and SECTIONS-ONE-BILL-1. Renumber, also in the control `hf2-marked-stock-said`. None of them restates `booking_owner_stock`.
- `render.ts`: SECTIONS-ONE-BILL-1. `refusal-sentences.ts`: MONEY-ASKS-1. `linked-step-runner.ts` (read here, not changed): TAKEN-LINE-1.
- Regenerate the shards, `ci.yml`, `package.json`, the schema snapshot and `CLASSIFIED`.

## Not verified
No test, control or clicked journey was run, and the record gives no results yet. The clicked journey opens with corrections already allowed in its design, as it says; the signed-in form does not offer that choice.
