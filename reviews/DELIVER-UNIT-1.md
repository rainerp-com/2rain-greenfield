Verdict: REVISE
b1c2ec65a1d88df797c0cf31023920e26803bdfc

Code review, round 1, by reading only: nothing was run. Own work reviewed: 31f9ebb60..b1c2ec65a (LEDGER-ENTRIES-1 has its own review). The stock and booking core holds. Both blockers are in how the page takes the real time, and both can start a hire at the wrong time.

## Blockers

**1. A typed time is dropped without a word when the person presses Confirm.** `statedTimeForm` (surface-runtime.ts:14517) is a form of its own with its own button "Use this time". It stands directly above the Confirm form of `renderConfirmationTransition`. The Confirm form does not carry the typed time, and nothing at the confirm step can see that one was typed.
Example: left Friday 08:00, pressed Monday 09:00. The driver types Friday 08:00 and a note, then presses the main button "Confirm". The hire and the stock start Monday 09:00: three days and one hour are not billed, and nobody is told. On the booking's own button the time is typed in the step before the review, so this cannot happen there. The ruling says "never a guessed time".
Change: time, note and both buttons in one form (or the same fields sent with Confirm). At Confirm, a typed time that is not the one in the reviewed token shows the review again and does nothing. Test in the browser: type a time, press Confirm at once; nothing moved, and the page shows the typed time. Add a control.

**2. The real time cannot be given once the booked hours are over.** The page first reviews with the time now. After the end of the hours `linkedStepOutcome` says `ended`; linked-step-runner.ts:998 then sets no `moment`, so surface-runtime.ts:6939 finds none, shows no time field and does not read a time that was sent.
Example: booked today 08:00 to 17:00, delivered 08:00, pressed 18:00 at the office. The page says "change the booking's hours ... before handing over". That is the wrong advice: it changes what was agreed, and it does not name the way that works. The booking's own button takes 08:00 here, because the engine asks whether the STATED time is within the hours (0088, `f.agreed_interval @> effective`). The ruling was: if the ordinary hand-over takes the real time, this one does too, by the same rule. One-day hires make this the ordinary late press.
The gateway can do it already (`{...state, now: stated.at}`, and the confirm ignores the hours); only the page cannot reach it. The late test calls the gateway directly with a booking that is still running, so it does not see this.
Change: give `moment` for `ended` too when the unit is stock, show the time field there without a yes, and say in the sentence that an earlier time can be given. Test through the page with hours that are over, with the exact start in hire and stock.

## The special points
- **Out without its stock, or moved twice: holds.** `runStepStock` returns false only when the release moves no stock for this step, or for a Return whose hand-over moved none; `booking_stock_paired` (0254) is the floor. The booking and its stock share one request key. The same press is answered by its receipt; a second person meets the stock locks and another booking revision. "Already out" and "already back" post nothing.
- **Return check: holds.** `before`, `plan` and `takeOver` get the hire's record, booking and revision from the reviewed step, never the job's. Each step has its own key. "Already returned" opens nothing. The token is verified before anything is written, so changed input is refused.
- **The approval and the trial: holds.** 0273 is 0099's body with one block. It writes only under a rehearsal marker (which cannot commit), channel UI, and the same person; the setting is emptied afterwards. No grant to a role is new.
- **Approval before locks: holds for a single action.** In a list with an engine action it is asked inside the list's transaction, on the issuer's own pool, as the booking approval already is. The issuer's INSERT waits for nothing the press holds.
- **Lock order: holds.** Stock of all units first in one sorted plan, then the press's key, the job, the booking, the unit. With two journal entries the places come before the plan and the items are in it.
- **Held by another, down, elsewhere, swapped:** read again under the locks, refused whole.
- **The driver's rights: hold.** The booking step's right, the stock operation's right and the right to add the check are asked at the review and again at the press, in the hire's company, at the press's policy epoch. No new or wider right, account, tax or shared setting.
- **How far back, and who:** the engine's own rule (days allowed for this role, a note, not in the future). There is no separate right on the booking's button either.
- **Undo:** by Return on the booking, said on the page; the job stays done.
- **Company B, and an app without the step:** the new fields and page parts appear only where a step's unit is stock or its Return opens a record. Reader 197 is asked for either.

## By hand
1. One unit at Yard, delivered, collected: Yard 1, 0, 1; Out 0, 1, 0; four movements, no journal entry for the unit.
2. Stated 18 hours ago out and 3 hours ago back: 15 hours of use, the same instants in hire and stock. Correct once the time reaches the token; see blockers 1 and 2 for when it does not.
3. Two jobs on one booking at once: the second finds the changed booking revision and is refused whole.

## Design read and rulings
1 to 9 are built. The ruling on the late press is built in the engine and the gateway, not fully on the page (blockers 1 and 2).

## Controls
All 14 are real mutations of the claimed line, and each mutated text is there exactly once at this head; so is every text in the six older files that were changed. No control covers the time on the page.

## Small
- Two lists that return the same two units in opposite order, with a due rule on the opened check, take the `northstar.due` keys in step order (`beforeOpening`, once for each step), before the sorted stock plan. PostgreSQL stops one of them (40P01) outside the place that turns it into words. Nothing is lost, but claim 2 is proven for hand-overs only. Take these keys sorted, and test the opposite order with returns.
- The record says "gates green" while `## Gates` still holds the placeholder `@@GATES@@`.
- The time field also shows for a role that allows no late record; the refusal then comes only after the yes.

## Join notes
Migration 0273 and reader 197 are provisional; the control files for 0273 name the file, so a renumbering must follow in DELIVER-UNIT-1 and X9-S1B-KERNEL. Keep the unit's stock keys first in the plan of LEDGER-ENTRIES-1.
