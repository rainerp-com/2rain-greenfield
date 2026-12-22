Verdict: REVISE
d2568614c0e238d849865263ae18f5fc17c4b559

Reviewed: the packet's own 13 commits after daac0dec8. The two-holder engine, the migration, the names rule and the list are sound in the ordinary case. Four defects, two of them silent. "Ran" below means pure functions of this commit run with node in a folder of my own; no database.

## Blocking

**B1. A unit that can never come back, made by two ordinary Customize changes in the other order.** `packages/customization/src/guard-move.ts:518` (`conditionMoves`), `apply/linked-step.ts:90`, `module-runtime-interpreter.ts:10222`.
- The rule "Close waits until the linked unit is Available" is written on every move into Closed, except a move whose linked step already brings the unit there. That exception is decided once, when the rule is added. If the step is added after the rule, nothing refuses it and nothing takes the rule off.
- Ran: the packet's own three-in-one changes with the Close rule moved before the two linked steps. It applies and compiles. "Return unit to service" then carries both the refusing condition and the step.
- Then: job A takes Loader 1 in. "Return unit to service" is refused (the condition is asked before the step runs: "Loader 1 is In repair, not Available"). "Back in service" on the unit is refused ("Job A still holds it. Finish that first"). Neither side can ever finish. A rule cannot be removed (the record says so), so only taking the step off or archiving the job helps. Before this packet the press by hand freed the unit.
- The other way round is silent: take the step off "Return unit to service" after the rule was made, and that move closes the job with the unit still in repair, while the owner's rule says a job does not close then.
- Fix: decide it from the design as it stands, not when the rule is written. The compiler could leave out a condition its own step fulfils, with the condition kept on every move into the stage; or refuse either change by a sentence. Test: both orders give the same compiled moves; removing the step brings the condition back.

**B2. Two holders with different blocked stages: one can never let go.** `record-holds.ts:77-140`, `linked-step-runner.ts:351-361`.
- A unit has two stages that stop bookings, "Out" and "In repair", with moves Out > In repair and In repair > Available. A rental takes it Available > Out and gives it Out > Available. A job on the broken unit takes it Out > In repair and gives it In repair > Available.
- Ran `holdersOfMove` on this design: In repair > Available is held by the rental (On hire) and by the job (In repair). The job returns: "stillHeld", it closes, the unit stays In repair. The rental returns: its step starts from Out, the unit is In repair, so `wrongState`, no token, refused. "Back in service" by hand: refused, the rental still holds it. Stuck for good unless the owner built a move back to Out. At daac0dec8 the job's return made it Available and the rental's return was "already moved".
- The same dead end needs only one job when a person moves the unit by hand from one blocked stage to another that has no way back to the stage the job's step starts from.
- This is the "job and a rental" case the added point is about ("until BOTH let go").
- Fix: a giving step that finds the linked record in another blocked stage lets go of this record's own hold and says so (as `stillHeld` does), leaving the record to the next holder or to a press by hand. Test: the rental and the job above, in both orders, end with the unit Available.

**B3. The page is silent when the order's dates change to something it cannot read as a period.** `apps/web/src/booking-task.ts:591` and `:554`.
- `recordPeriod` answers null when either date is empty or the end is not after the start, and `bookingNotices` then says nothing.
- Ran: booked 10 to 15 June. End changed to 20 June: the sentence appears. Start changed to 20 June, end still 15 June: no notice. End emptied: no notice. Moving the start first is the natural way to postpone an order, and exactly then the confirmed booking for 10 to 15 June disagrees without a word.
- Claim 3 ("a later change of the dates is said on the page with both") and the brief ("never in silence") are untrue here. The control `be-booking-differs-without-a-word` tries only a later end.
- Fix: with a live booking and `periodFrom` set, say it also when the record gives no usable period ("... is booked for X to Y, but the dates of this order are empty / end before they start"). Test: start past end, and an emptied date.

**B4. "Warn" does nothing when the move is made through the assistant, and nobody is told.** `packages/operations-agent/src/session.ts:1935`; the only caller of `previewMoveWarnings` is `apps/web/src/surface-runtime.ts:4676`.
- The owner approves the sentence "Send to repair on Fleet units warns the person, who may still confirm, while the Fleet units is booked". A person asks the assistant to send Loader 1 to repair. The plan shows the move and its effect, no warning; the yes issues an ordinary grant and the unit goes, although a customer has it confirmed. Claim 2 says a warning stands on the confirmation. The "Left" list does not name this. OWNER-DEPOSIT-1 has the same gap for its own warning, but lists it.
- Refusals are not affected: they are the state writer's on this route too.
- Fix: put the `previewMoveWarnings` sentence into the plan's step (its reasons or effect) and make such a step need a yes. If left out, the owner's sentence in Customize and the record must say so. Test: a plan for a move with a warning carries the sentence.

## Not blocking
- Hold on a cancelled job: "In repair > Cancelled" with a "Reopen" straight back to In repair counts Cancelled (or a plain Closed) as holding (ran). The unit then waits for a cancelled job until it is reopened and returned, or archived. A move marked `cancels` should let go.
- A taking step on a second move ("Resume" from "Waiting for parts") makes Waiting count as not holding (ran), so another job's return frees the unit meanwhile. Say it in the record or the step's form.
- `requireNotHeld` sits only in `transitionRecordState`. The capability writers (they call `assertRecordStateMove`) and the customer's Decide door (0205) do not ask, so "on every route" is too wide. I found no likely bookable type moved that way; CANCEL-EFFECTS-1 put its check in the shared function.
- A move into the same stage added after a rule does not carry it; the guidance says "every action into the same stage waits too".
- Hours not chosen yet and no order dates: only blocked units are marked, booked ones look like the rest, and the page does not say it has not checked. At the review an unknown answer is not said either (the engine refuses).
- Typed hours that cannot be read fall back to the order's hours for the list, under the heading "for these hours".
- Resource types with eligibility rules always get "could not be checked" (`booking.eligibilityWorkRequired`); list this limit beside the 160 units.
- "This Rental orders says", "To book the Rental orders's hours": plural type names read badly.
- `document-posting-engines.ts`: the new lines split the CANCEL-EFFECTS-1 comment from its code. `serving-gateways.ts` does the same to a LINKED-STEP comment.

## What held up
- Race of two people: the taking step locks the unit FOR SHARE, the letting-go step FOR UPDATE, the by-hand move by its UPDATE, and holders are read after the lock in READ COMMITTED. Two jobs reviewed as "still held" cannot both leave. Booking engine: it locks diary, then owner and unit FOR UPDATE; the new read takes no lock, so no new lock order, and a Hold racing "Send to repair" is seen or meets the moved unit.
- Archived holder, changed link, company: archived rows are left out, the link is read live, the company comes from the row written. A type with no give-back move never holds, as the record says.
- Refusal: under the row lock, inside the move's transaction, also for a linked step. Compile keeps conditions off moves the system makes and off customer decisions. An existing guard rule keeps its path, meaning and bytes.
- 0231 against 0205, line by line: `open` and `named` identical, every clause kept, same arguments, search path, UTC, SECURITY DEFINER, tenant and environment scope, grants kept by CREATE OR REPLACE. The READ COMMITTED guard is skipped only for an empty state field, which no writer passes.
- List against engine: same function; late out is open-ended, back to back is free, blocked wins, lapsed holds and past confirmed bookings are left out, an error gives "could not be checked".
- Times: taken as instants, shown in the business zone, a repeated hour keeps its offset. A stale page is refused by the order's revision.
- Names: a holder, a booker and a linked record are named only after the person's own read. N5: words only, the quote's cents are untouched. Assistant and form draft the same two changes. No tax, currency or access choice taken. No industry word decides anything in runtime code.

## Controls and tests
- `be-wording-changes-the-amount` adds a fault (rewrites the use) instead of removing a protection; it proves the amounts are tested, not the words' harmlessness. The other eight remove what they name; the four re-pointed older ones keep their mutation.
- Not tested: "refuse while booked" (`notBooked` with refuse) on a database, alone or racing a Hold; a job and a rental as holders; cancel and archive of a holder; a unit out late in the list; a warning on a board. A control for the second look at Confirm (`stays`) is missing.

## Missing from the lane (its gates still run)
- The record has no "Test it yourself", no gate counts, no list of controls and no word on what did not run, yet line 3 says the gates are green. Correct this with the last commit.

## Join notes
- BATCH-254 (97f14d708): 0231 is taken there (0231 to 0236), so this becomes 0237 or later, and the two CANCEL-EFFECTS-1 controls and `schema.snapshot.json` follow. Operation reader 146 is its SIGNED_MOVE (145 its STOCK_PART_RETURN): move MOVE_CONDITION. Shards 208 to 220 are taken there. Text conflicts in 13 files. By meaning: `guardMove` has `signed` there and `whenEmpty`, `notBooked`, `otherwise` here. Keep all, and refuse `signed` with `warn`, which would otherwise be accepted and ignored. `SignedMoveMember` extends the same patch.
- RATE-CARD-1: surface reader 145 is also claimed there (BILLING_LINE_WORDS). `ChargesPreviewed` in `billing-generate.ts` conflicts: keep its reason and these From/To words.
- BOOKED-STOCK-1: its own 0231, shards 208 to 212, `billing-generate.ts`, and the three-in-one helper, rental test and gap table conflict.
- BOOKED-STAGES-1: its own 0231 to 0235, operation reader 145, `guard-move.ts`, `compiler.ts`, `document-posting-engines.ts`, `upgrade-replay.ts`, both draft files conflict.
- GREEN-TAG-1 merged 36a2ae40e, not this tip: it lacks the last three commits and all four fixes. Its 0232 replaces `booking_move_open` again, so it must stay after this migration. It already moved the surface reader to 147. It builds on `move-conditions.ts`, so B1 and B4 reach it.
- COST-MANY-1: only the shared lists conflict (ci.yml, package.json, run-matrix.sh, reachability producers); shards 208 and 209 clash.

## Not verified
No database, browser or control was run. B1 and B3 were run as pure functions; B2's holders were run, its refusal read from the code; B4 is read.
