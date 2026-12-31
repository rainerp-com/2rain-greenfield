Verdict: REVISE
Commit read: 8cc68f367c16cf1c67194a60a52405abb06cd6ad (`packet/SAY-BOOK`, against b4d65b8848)

- **For the owner.** Most of it is true: holding, confirming, lending, taking back and clocking are told as the program does them, and what was not tried says "not known".
- Two refusals are left out, each in several places. The bar was two.
- **Example.** A customer keeps a bike too long. Until it is back, the program refuses every new booking of that bike, also for next month. The check does not mention it.
- **Second.** A repair cannot be finished while somebody is clocked in on it, nor a rental while its tool is out. The check does not mention that either.
- Nothing I found books money or moves stock wrongly. The cure is small: a few sentences, and one comparison.

## 1. The habits of its brothers

- **"Quiet": READ,** all entries hold. A right to correct is asked by the button itself, and own corrections of time are refused by the compiler. **Who must read: READ,** right, but Clock out asks for the right to read the record, which the engine does not (0398, `time_apply`): too strict, no cure asked. **Switched off since: B2** is its like.
- **S1, SHOULD, RAN (W1). A limit held against nothing.** What is booked has to say the same as the record. Where each has a list of answers of its own, no answer is ever the same, and Hold is always refused (`booking.resourceIneligible`, 4 of 4). The check says "nothing found", with a hint; its own ways go through that Hold. Cure in `alike`: two lists without a common answer are "never"; where a check of the company names a box of either, "not known" (`keptTo` of SAY-1).

## 2. Acts, by the engine first (list pushed before the check ran)

- **B1, blocking, RAN. A record ends by an ordinary action** (`finishRefusal`, record-finish.ts:633). With a clock running: `MODULE_RECORD_STILL_HAS` (E1). With its thing out: `MODULE_MOVE_BOOKINGS_OPEN` (R2), also where only a line has it (E1, a type of which the check says "nothing found" as it is). `keptBooked` states only what calls off, and stages that let go. Cure: the same need on each move after which no action leads on, settled by Return, and by Clock out unless the move waits for the clocks itself. Only what is **out** counts: one that is confirmed does not stop it (RAN; I had expected it would).
- **B2, blocking, RAN. The thing is still out past its hours with somebody else:** `booking.capacityTaken` (`booking_check_remaining`, 0059:610) for any later hours. Stated at Hand over, **not** at Hold, Change hours and Exchange, where "nobody else may have it in those hours" carries another code. Beside it, a late hand-over with a new end when somebody else has it: `booking.newEndTaken` (0397:345).
- Hold, else: nothing left out that hangs on the set-up. Clock out: nothing. READ, not pressed: a hand-over or exchange at an earlier time, when another had it, `booking.historicalOverlap`.
- **S2, SHOULD, RAN.** "The hours may not be over" is said of every change of hours; one that is out can be kept longer after its hours. Say it of held and confirmed ones.

## 3. Settings

- RAN, each written into a design (`options.mts`): more than there is, by amount or kind, stock, losses, charges, questions at the end, breaks, late, over the plan, approvals, named work, a day that starts or ends with a job, clocks that move or run together, a rate for work: all "not known". A few of those are named only as "these acts of the engine", not by the setting. Silent: a late end (its needs are stated); bookings that are never handed over, and own corrections of time (READ: Customize makes no such act, the compiler refuses the other); and how long a hold lasts, which under half a minute is told as "0 minutes".

## 4. What a booking keeps others from

- RAN, the check on six designs of the packet, held against the engine by reading: Archive of both, calling off, also over lines, and leaving a stage are said where they hold. No false alarm found. Missing: B1.

## 5. Four designs (`designs.ts`; `EXPECT.md` was pushed first; `press.proof.ts`). "Check" is without the open condition of the ready-made buttons; with it all that book or clock are "not known"

| Design                                           | The check                  | Pressed                                           |
| ------------------------------------------------ | -------------------------- | ------------------------------------------------- |
| R1 bikes by the hour, a role at the counter      | nothing found              | 4 of 4 ways went, and the role; B2 and S2         |
| R2 a rental with stages, and a tool              | not known                  | went; "Finish" refused while the tool is out (B1) |
| W1 two lists of sizes that have to match         | **nothing found**          | Hold refused, always (S1)                         |
| W2 a clock only at a stage that nothing leads to | a fault, by its right name | refused                                           |

- **Is R2 said so that a person understands? Half.** Five findings say the same thing, and the cure ("Let the booking state its stages beside those of the record") is for us, not for an owner. One sentence would do: "This check cannot yet follow a rental that has stages and a booking. Try it once yourself."
- **Is a second row of stages enough? No (READ).** Also lacking: the condition of the ready-made buttons, which alone keeps every booking "not known"; B1, which ties the two rows together; a row for each role and for lines; a thing whose own stage moves with the hand-over; and what is charged by use, once for each record.

## 6. Faults of today, on `origin/packet/BATCH-304` (cdc865f74): READ there, RAN on this commit

- **Archive while a clock runs: still so** (0406:1207 returns before the clock is asked). The person is not locked in: the bar on every page shows the clock with its own Clock out, which reads no archived record (app-server.ts, `ownClockOut`; pressed through that service, not in a browser). Smallest cure: ask for the running clock above that line, as a merge does.
- **Hand over before the booked hour: still so** (0356:211). The refusal says "only during its booked hours". Cure: name the hour there, and that Change hours comes first.
- **No time zone: half cured.** An owner can now set one by a button (0479, `setCalendar`), once it is opened for that business. The refusal still misleads: "Those times do not fit the business calendar. Check Start and End" (refusal-sentences.ts:659). At the join `BUSINESS_ZONE` ("No page sets it") needs its page and right.
- **Buttons missing without a word: not so,** on either commit. The page says "You cannot see this …'s bookings" (booking-task.ts, `bookingNotices`). The record should be put right.

**NOT CHECKED:** the pages in a browser; several people at once; corrections, down time and pay rates beyond reading; the packet's 220 presses, gates, counts and 299 worlds (its 28 unit tests ran green). RAN means at the gateway on PostgreSQL 16 in this sandbox, or the check itself where I say so.
