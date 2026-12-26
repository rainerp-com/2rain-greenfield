Verdict: REVISE
c438ab6e8685c56eb47c541e5cb184cd3271aef4

# SELL-HOME-1, design read
Read: the design and the brief against the code of 610cd3762. Nothing was run. The shape is right and stays: one more question on `notBooked`, asked by the one state writer, no migration. Four points below change behaviour. They are small; the lane goes on and answers them in the record. No second design read is needed: the code review checks them.

## Blocking
**B1. A sale or disposal record can never move a free unit to "Sold" by its own step.** The hold is written before the unit moves (`linked-step-runner.ts:2082-2087`, then `hooks.run` 2093). A step from a stage that can be booked into one that stops bookings (Free to Sold) is `keeps`, so it writes `took` (`record-hold.ts:46-50`). The unit's own rule then asks `hasNow`, which returns that new row (`0269:168-172`), and the press is refused with the pressing record named as holder. So a unit that is free and at home is refused every time. The same happens for a step between two stopped stages marked "still has it" (In check to Written off).
The review is wrong the other way round: for a step that lets go (In check to Written off, pressed on the check) it reads before the hold is let go, so it would say "the check has it", and the press then goes through.
*Cure:* give the fact the record whose step this is. Leave out what THAT record has by its own step, exchange or opening (`source` step, exchange, opened). Its booking (hold, confirmed, handed over) and every other holder still refuse. The same in the preview of a linked move (`module-runtime-interpreter.ts:2755-2799`).
*Red tests:* a sale record's step on a free unit goes through; on a unit another check has it is refused; the check's own "Scrap" goes through; the hire's own step with its unit still out is refused.

**B2. "Which slip is still to be made" is untrue when the slip was made first.** The design allows both orders and says that nothing links a slip to the unit. Then the review tells a person who already made the slip to make it, and a second good unit leaves the stock (2 in the yard, true answer 1, books say 0). The same for the way back: "reverse the slip" where none was made. The place can be wrong too: it comes from the unit's own field, and a return goes back to where the hand-over took it from, whatever the field says now (`0221:169-171`).
*Cure:* say only what is known. "This action takes nothing out of stock. If no stock adjustment [sale] has taken this unit out yet, make one. If one has, do not make a second." Way back: "If a slip took it out, reverse that slip. If none did, there is nothing to reverse." Part of a slip reversed needs no sentence of its own then. Give the place as "by its own record". Item and place only to a person who may read them.
Better where it costs little: for a unit with its own number the database already knows that a count or adjustment took it out (`stock_units_gone`, `0299:1178-1201`; not for a sale). Not required.
*Answer to the lane's question:* yes, "said, not posted" is enough with these words. The reasons given for not posting in the same press hold.

**B3. "A check or a repair has it" holds only for some checks, and nobody is told which.** A hold exists only over a link whose step moves the unit into or out of a stage that stops bookings (`record-holds.ts:82-103`), or that a step passes on when it opens a record. Not seen, so sold without a word:
- a check whose step leads to a stage that does not stop bookings;
- a repair that only links to the unit, with no step;
- a unit recorded out of service in the booking engine (`recordOutage`, members of a class): left out of both reads on purpose (`0263:82`, `0269:49,53`).
Nothing is to be guessed from a name, so the rule cannot find these itself; it must not look as if it did.
*Cure:* (a) Customize (form, assistant, approver's words) lists from the design by which actions a record can have this one, and names each action that moves it by a step and does NOT count, with the reason; where no action counts it says "only bookings are looked at". For a repair without a step it points to the rule that exists, `linkedHereIn`. (b) A live out-of-service time is said on the review of the action, with its days. It need not refuse: a broken unit is often just what is written off. Put it under Limits.

**B4. The day of a holder needs more than reading its record.** The page names a booking's or clock's times only to someone who also has that record's bookings or time list (`who-has-read.ts:2-5, 68-97`). The design asks only for the record. `hasNow.who` also returns running clocks, so for a bookable person the refusal would tell others when that person clocked in, and a forgotten clock, or one of a closed account, would block for ever (`who-has.ts:36-40`; `clocksToStop`, `record-finish.ts:197-208`, leaves both out).
*Cure:* leave `source: 'clock'` out of `nobodyHas`. Add the holder types' own reads to `RECORD_FACTS.notBooked.reads` (today only booking owners, `record-fact.ts:549-568`), or every check reads "not shown to you". An unreadable holder gives neither name, type nor day.

## Checked and right
- **Out and held are one fact for stock.** Hand-over, exchange and return move the stock and the booking together, and a release that cuts the link is refused while a unit is out. A holder of a type all companies share gets no `record_holds` row (`0269:40-41`) but is in the booking read, so keep BOTH reads. A unit chosen for a booking by kind is found from the moment it is chosen (own booking row, `0263` does not filter `parent_id`). An exchange passes the hold on.
- **Races.** The UPDATE locks the unit's row first (`module-runtime-interpreter.ts:14001`, question at 14027). Hold, confirm, hand-over, exchange, choosing a unit and taking a hold lock the same row FOR UPDATE (`0293:616-636`, `0131:185-196`, `0050:214-222`). The later one waits and reads again. No new lock, so ADR-0094 point 9 is untouched. Ask the booking read first: it carries the READ COMMITTED guard.
- **After the sale** a new booking or a late hand-over is refused only if the stage stops bookings (`0293:1025-1034`). The design has the approver read that; keep it.
- **Lost with the hire open: Return first.** Accepted; it matches S29 and S31 as asked.
- **Doors.** The one writer covers page, list, board, step, follower, daily run, import and API. "Finish all the same" on a step still lets the other record go on, as its owner chose.
- **Old designs.** Bytes stay if both words are left out when not said. `previewMoveStop` must fire for `notBooked` only WITH `nobodyHas`; else an old action gets a new sentence.

## Filed
- `previewMoveStop` is called only by the page (with list and board) and the assistant. The Task page (`surface-composition.ts:7055`) and the approval list (`surface-runtime.ts:20321-20346`) read only warnings, and it answers nothing to someone who may only approve (`semantic-operation-gateway.ts:2641`). Add them, or take them off the list of doors.
- A booking handed over is in both reads: say it once. The sentence names three and then "and more" (`move-condition.ts:592-595`).
- Under Limits: a sale slip names the item, not the unit, so stock of a unit in a check can still leave by a slip; a part or unit taken by its number on a slip has no holder.
- A holder that is finished and gives nothing back: the refusal says "finish it, or archive it", as `requireNotHeld` does.
- The older `notBooked` shows a booking's hours without asking for the bookings list. Not this packet's.
