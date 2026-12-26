Verdict: ACCEPT
67ae239b8599eacecec6590d3f4326b854036040

# SELL-HOME-1, second read
Read: `git diff 3b457823f 67ae239b8` whole, with every caller of what it changes. By reading only: nothing was run. B1, B2 and B3 are all answered and cured. Nothing blocks. The gates still open in the record are not judged here.

- **B1 cured** (`stock-beside-move.ts`). A step out of a stage a ruled action leads to now says: changes no stock; only if the thing itself comes back, and a slip took it out, reverse it; if it stays away, leave the stock. True for "Collected" and for a real way back. "Leaves" asks for a slip of any kind, so Sold then Written off, and later "Report lost", ask for no second one. The lane did not take "only where the design says it is a way back" from the note: no design says that, and the condition in the words is the honest cure. Page, Task, approval list and assistant all read this one text.
- **B2 cured** (`recordNames`, `module-runtime-interpreter.ts:14225-14253`). The title of another record is read in the company its rights were decided in; a company's record without a known company has no name. The argument is required and all eight callers pass it: rule and warning (preview and press), "still held", what is left behind, the opened record, the credit limit. At the press it is the company stored on the row, under its lock. No name means no type, day, count or value either, in the new and in the older sentence. The other ways were looked at: the page of who has it and the list of free ones ask the gateway for each record; `linkedHereIn` and the credit limit go silent for another company's records. No way left was found by which a holder or a booking of another company is told.
- **B3 cured** (`record-facts.ts:52-67`). Without a company the business's own zone is asked (`hasNow`), else the hour says "UTC". No new lock; the same read the rule makes under the row's lock. It serves the review, the press and the list of free ones.
- **Tests, red without the cure:** B1 by its words (unit and database); B2 by `sh-other-company-named`, which takes out the company condition and lets "Secret trip" through, with the counter-proof that its own company is told; B3 because the calendar read raises `calendar.readUnavailable` in both cases.
- **Nothing else changed:** no migration, right, reader or compiled byte; one test file and shard 595.

## Filed
- The record still quotes the old words of the note (point 2 of the design read) and does not name the code review, the new test or the eighth control.
- The time out of service in the test is a booking row changed by hand; the lane says that Customize records none yet.
- Who has rights in both companies is told "not shown to you" of the other one's record: too little, never too much.

## At the join, added to the list below
- Run `sell-home-shared` and `sh-other-company-named` too. Shard 595 is taken in all four packets as well.
- **BATCH-275:** one more code conflict, in `requireStays`: keep its two questions and give `recordNames` the `null` as last argument. In every packet a call of `recordNames` without a company is a type error: give it the company its reads were decided in, never `null` to make it pass where a name is wanted.

---

# The first code review, kept (REVISE at 3b457823f8)
Verdict: REVISE
3b457823f8e3da3317b05a5d2daab156cf112256

# SELL-HOME-1, code review
Read: the whole diff 610cd3762..3b457823f8, the record, the brief and the design read, against the code it calls. By reading only: nothing was run. The question, its place, its lock and the migration are right and stay. Three points, each small. No new design.

## Blocking
**B1. The stock note can tell a person to make a wrong slip.** `packages/canonical-model/src/stock-beside-move.ts:46-71, 94-97`.
(a) *A step onward is told as a way back.* Every action that starts in the stage a ruled action leads to gets `way: 'returns'`; where it leads is not looked at. Sell (rule, slip of a sale) goes to Sold; the slip is made: 2 in the yard, books 2. Then "Collected" goes from Sold to Gone. Its review says: "“Collected” puts nothing back in stock. If a slip of the sale took this one out, reverse that slip." Who does so has 3 in the books where 2 is true, and the cost of the sale is gone too. The same for Written off to "Fetched by the scrap dealer". The file says that nothing is read from the shape of the design; this is.
(b) *Only one kind of slip counts.* The words for "leaves" ask only about the slip that this rule names. Sold (slip of the sale made), later Written off (rule, adjustment): "If no stock adjustment of -1 has taken this one out yet, make one." None has, the sale did: books 1, true 2. With LOST-UNIT-2 this becomes ordinary: "Report lost" takes the unit out by an issue of its own and writes it off in the same press, and the review of that press would ask for an adjustment as well.
*Cure, words only:* leaves: "If no slip of any kind has taken this one out yet, make a {slip}. If one has, do not make a second." Way out of such a stage: "“X” changes no stock. Only if the thing itself comes back with this, and a slip took it out, reverse that slip. If it stays away, leave stock as it is." These are true whichever way it goes. Under Limits: a way back over a stage in between (Sold, Collected, back in the yard) says nothing.
*Tests:* a move from Sold to a further stage does not say "reverse that slip" without the condition; Written off from Sold does not ask for a second slip.

**B2. A record of another company is named before the yes.** `module-runtime-interpreter.ts:14229-14250` (`recordNames`), used by `record-facts.ts:453, 464`; doors: `session.ts:1833`, `surface-composition.ts:7059`.
A bookable type may be shared by all companies (`bookableResourceTargets`; the diary's company is empty then). Neither `booking_move_open.booked` nor `hasNow` filters by company. The preview decides the reads in the company that the caller passes; the title is then read by record ID alone, and row security knows only the tenant. So: a vehicle shared by A and B, out on a hire of B. Somebody with rights in A only asks the assistant to retire it: the plan says "Hires H-12, handed over, 2027-03-02 09:00 to ...", B's record, type and days. The press itself is right: the stored company is empty, so nothing is readable and it says "a record that is not shown to you". The older rule with "warn" has the same hole through the assistant; the new rule promises the opposite and brings checks and repairs into it.
*Cure:* `recordNames` gets the company the reads were decided in; the title of another record is read with `approvalCompanyPredicate(of, company, values)` where its type belongs to a company. Another company's gives null, so it falls under "not shown to you". One place, and it cures the older sentences too.
*Test and control (company separation):* a shared thing held in B, a person of A only: preview and press both without name, type and day; still refused.

**B3. A shared thing with a time out of service cannot be retired from its page at all.** `record-facts.ts:50-58, 122`.
`calendarZone` asks `platform.business_calendar_read(company)`, which raises `calendar.readUnavailable` for an empty company (0073:284-292). The page of a shared type has no company (`surface-runtime.ts:11646-11652`, `company ?? null`). As soon as one time out of service is recorded, `outagesOfRecord` throws inside the review; the page answers that the review could not be kept (`surface-runtime.ts:13109-13124`), each time again. The design wanted this time SAID and not to stop anything: a broken thing is often just what is retired. The same call at line 89 turns the refusal of a shared thing booked "from now" into a bare database error; nothing is sold then, but no reason is given.
*Cure:* without a company do not ask that function; take the tenant's own zone (`hasNow` answers `zone`, `record_has_now`), and where there is none say "UTC" beside the hour.
*Test:* a shared type, one outage, company null: the review gives the sentence; a booking "from now" gives the refusal in words.

## The four points of the design read
1. **Cured.** `pressedOn` holds the pressing record for its own linked move only (`module-runtime-interpreter.ts:5273-5282`); `bookedFact` leaves out its step, exchange and opening, never its booking, and compares type and ID. The preview of a linked move passes the same. Red cases are there: check and repair by their own button, a deal on a free unit, a deal on a unit in a check.
2. Cured as asked for the way out and the direct way back. B1 is what was not seen then, by me either.
3. **Cured.** `holdersSentence` names what counts and what does not, with the reason, from the same `stepDoes`; out of service is said (B3 for the shared type).
4. **Cured.** Clocks left out; the holder types' reads are asked. Task page and approval list say the refusal before the yes, for the new word only.

## Checked and right
- **Every door.** `transitionRecordState` asks after the UPDATE has locked the row and before the move's own occurrence is written. That order matters: `record_hold_counts` drops a hold once its thing has stood in a bookable stage, so a "Sold" that does not stop bookings does not hide the check either. Page, list, board, linked step, follower, daily run, API, assistant and an approval given earlier all end there; a refusal rolls back the spent approval too. No new lock, ADR-0094 point 9 untouched. Booking read first, with its READ COMMITTED guard.
- **Who has it.** Called off or archived lets go; handed over is told once; a set and a kind chosen to a unit are found by the unit's own booking row; an exchange passes on.
- **Rights.** Nothing readable gives one sentence without number, name, type or day, and the value is null; several hidden ones are told once. "Own records only": a type kept so may have no booking, no linked step and no opened record (`role-reads.ts`), so it can never be a holder.
- **Migration 0327.** Both functions start from their last text (0325 and 0265), compared line by line: two rows, and `outages`. Owner, search_path, time zone and grants stay with CREATE OR REPLACE. Tenant and environment stand in the new read.
- **Older designs.** Both words are left out when not said, the compiled condition is copied as it is, and `previewMoveStop` answers `notBooked` only with `nobodyHas`. Both words closed in worker and database. No trade word in the code.
- **Tests** ask the figures of S31 (2/1 stays, then 2/0), the race of Hold and Scrap, and hidden records. The seven controls bite where they say.

## Filed
- The new sentence shows a booking's hours to who may read the record but not its list of bookings, as the older one does. The record says this only of the older rule.
- The words about a time out of service have no test through a review (only the SQL answer); B3 brings one.
- 20 bookings and 5 times out of service at most are read; a longer list does not say "and more".
- On the page of a shared type the refusal comes only at the press, since `previewMoveStop` needs a company.
- A rule once made cannot be given its slip, or be turned from warn to refuse, by the same form ("already looks at this").

## At the join
**Run:** `sell-home`, `sell-home-doors`, `booking-edges-moves` and `-stages`, `has-now`, `has-now-finish`, `cancel-effects` and `-lines`, `booking-class-reservation`, `staff-open-kinds`, `credit-limit-together`; unit `sell-home`, `credit-limit`, `line-host`, role reads; the seven `sh-` controls, and those of `staff_member_closed_part` and `booking_move_open` that were only pointed at 0327.
**Every packet:** 0327 is taken in all of them: the next free number after 0333. `staff_member_closed_part` starts from the LAST text of the joined branch plus the two rows here, never from this file: its 0325 text would open again what the others closed. `booking_move_open` is stated again by none of the four: take it whole. Reader 240 is taken in all four. Shards 593 and 594 are taken. Controls that point at 0327 follow the new number; `CLASSIFIED` is counted again.
- **BATCH-275** (8260d5b66): starting text 0332, nine rows more than here (`mark`, `moments`, `kind=ready`, `onMoves`, `rhythm` twice, `closingDay`, `linkedActive`, `linksAgree`). Readers 240 to 244 taken: 245 or later. Two code conflicts, keep both sides: the import from `record-facts.js` (`asRuntime`, `factCatalogs`, `outagesOfRecord`) and `guardMove` in `staff-review-kinds.ts` (five entries). `record-facts.ts` then has an `asRuntime` of its own beside the alias `withRuntimeLogin`: keep the alias.
- **LOST-UNIT-2** (0b8c985c7): eight closed rows; readers 240, 241. No code conflict, but the meaning meets: B1 (b) before this join. Its step over `booked` moves a unit without a link of the record's own: look whether `holdersSentence` and `holderReads` name it. Try: rule on Write off, then Report lost on a hire that is out: goes through, one piece leaves, and the review asks for no second slip; its undo gives one back.
- **EXCHANGE-ASKS-1** (068d3aada): rows `asks`, `mark`, `moments`; readers 240, 241. Try: an exchanged unit in a check is refused for sale; the one that went out is refused by its hire.
- **MOVE-IN-BOOKS-1** (e306baa70): row `placeChanges`; reader 240. The note reads the place from the unit's own field, which this packet lets a person change: "by its own record" stays true.

---

# The design read, kept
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
