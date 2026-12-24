# HIRE-RIGHT-1: six faults a database run found in hiring

Status: IN PROGRESS (design, ready to read; building goes on)
CI tier: pending full
Branch `packet/HIRE-RIGHT-1` from `packet/BATCH-263` `fe176fb12`, with `packet/PROOF-1` merged (tests only). Critical: bookings, stock, money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Trades that use it: equipment or vehicle hire, and repair shops (a loan unit, a job's invoice). No trade word is in the code.

## Causes and cures
1. **A hand-over typed after the agreed end (S20).** `booking_apply` first settles what is due on the unit. The confirmed booking itself is due, so the same press makes it "no show" at revision n+1 and then compares the page's n: `staleRevision`, rolled back, each time. The engine already allows a hand-over of a booking the clock settled (0062). Cure: for `start` only, the revision before the clock's own step is accepted when that very step is the clock's `markNoShow`. The time stays inside the agreed hours and the role's days for late entries; a note is asked; another booking that has or had the unit refuses. When something else settled it first, `booking_owner_live` names it apart (`lapsed`), and the page still offers Hand over, beside Hold. Same operation, same right.
2. **8 days and 12 hours (S10).** Under "Decided".
3. **A unit in repair, booked for next week (S16).** A blocking status blocks every booking, whenever it starts. New choice beside each blocking status, "may be booked for later" (`resourceBlocks.later`): a booking that starts after now is accepted, and the page says before the yes that the unit is in that status now. One that has started, the hand-over, and an exchange to it are refused as today. A rule without the choice keeps its bytes. Not for units booked by kind.
4. **The hire's own end (S18).** Where a role takes its hours from two dates of the record (`periodFrom`, exists), those dates are the booking's while it is held, confirmed or in use: the state writer refuses another value under the record's lock, and the form does not offer the two fields and says why. Searched: "Change dates" of HIRE-CORRECT-1 moves the dates and the booking in one transaction; it is not built a second time. Until it joins, the way out before the hand-over is cancel, change, hold again.
5. **The box nobody answered (S43).** A rule compares an empty yes/no as "unknown", and a rule on an action refuses unknown. Cure at the evaluator of the owner's rules: beside a yes/no that has an answer, an empty yes/no field is "not yes". "Must be answered" still fails on it. Nothing stored is written. Workflows, tones and filtered totals already never take empty as yes; they are not changed.
6. **Refused delete or Void (S44, REPAIR S2 a, f).** The refusals exist; the words are missing. Void: the amounts applied and what to do first. Delete: which kind of record still names it; a live booking: cancel or return it first. Record types and figures are named only to a person who may read them.

## Not one of these may happen (a control each)
- A late hand-over moves stock or starts rent twice; it goes through when another booking had the unit; an old page's revision is accepted for any other step.
- A unit in repair is handed over; a lost one is booked for later.
- The dates of a record and its booking part.
- An empty box passes "must be yes", or a real "yes" passes "must not be".
- A refused Void or delete changes something, or names what the person may not read.
- An older program reads `later` as nothing (reader 215).

## Decided
- S10 stays 425.00. The scenario's plan says for a part week `prorate`, which the plan's own declaration defines as pro rata of the active time: 350.00 x 8.5 / 7 = 425.00. Counting started days is another rule, which that plan does not state; the proof will be a test beside it.
- S15 says a pump in repair is refused for tomorrow, S16 that it is accepted for Monday. Nothing recorded tells them apart, so the brief's words decide: accepted, with the warning.

## Reader, please look at
1. The `later` choice stands on the status and not on the booking. Agreed?
2. 5 also makes "must be yes" fail on an empty box when a record is saved (it passed until now).
