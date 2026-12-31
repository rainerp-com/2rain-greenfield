Verdict: ACCEPT
8dc503474aac66fb90e3c8b2a2c44cbc6f66035e

Read by git only, the difference since cbe8f29173. No suite was run; which tests were green is what the record says. The rule of the days was worked out again in a small script of my own.

## Musts
None.

## Shoulds
1. **The test "somebody else is refused" does not reach the owner's question for sure.** In `staff-calendar-set.test.ts` the second person is the one of `anotherApprover`: a role with no grant at all, who may not even be able to open the page of the company. The test asks only for a status of 403 or more, and a crash (500) passes too. So it can stay green with the owner's question taken out. The agreement asks for a test that nobody else can press it. The rule itself holds: the engine and `business_calendar_change` ask the database, and `calendar-set-button.test.ts` proves it, outside the real sign-in, with a person who has every right but the owner's. Cure: give the second person those rights (`notAnOwner`), and look for "Only an owner of the business sets its time zone".
2. **The control `calendar-set-opens-nothing-beside` turns red for another reason than it names.** With `||` in place of `&&` a button of `setCalendar` is open with nothing opened. The test stops there, at its second question, before it asks about anything beside the act. Cure: take off only the second half (`&& !holdsClosedPart(...)`), so that the button with `scan` or a `workflowStart` in it is what turns red.
3. **A waiting request can be told wrongly after a closing.** `staffReviewAdmits` now says yes to every button once `setCalendar` is open, and the list "Your review requests" asks only that and `partWaits`. Two cases: a button of an ordinary action, sent while `addPopupActionRevision` was open and closed since; and a button of `setCalendar`, closed since, while the others are open. Neither line says that it was closed again. Only words: the worker and the database both refuse it. Cure: ask `everyKindOpened` of the stored button there.
4. **The record says "a second person approves it".** Where the owner is the only one who can approve, they approve their own change, as everywhere (SOLE-OWNER-APPROVAL-1). Say it so.

## What was asked
- **The must of the second read.** Cured, in the database and in the form, by the same rule. My script took 12 zones, each hour from 0 to 12 on both sides, and six dates, among them days on which clocks change: about 138,000 accepted changes, and no day stands twice or is left out. Exactly 24 hours is tested both ways, with the half hour less that fits, and each half of the rule has its control.
- **Its shoulds.** 1, 2, 4 and 5 are cured. An unknown zone gives its sentence, from the form too. Of 3 the record says plainly that `asOf` and a company's program have no test of their own.
- **How far the opening goes.** As far as the yes. `staff_act_opened` takes one kind of change, one kind of target and one name from a fixed list, and only where that name was opened. Then it asks every other closed part of the same button again, so a scan, a workflow or a second act of an engine in it stays closed. The program has the same rule and a test holds the two lists together.
- **`engineAction` stays closed**, also where every other button is open, and one closed member closes a set. The wider `staffReviewAdmits` opens nothing: the page, the worker and the database each ask of the change itself afterwards.
- **Nothing opens by itself.** The migration writes no row; the installer types the name with the owner's ruling, and can close it.
- **Only an owner.** The right is asked when the button is offered, when it is read and at the yes, in the real sign-in by the role `staff-owner`. An AI and an automation are refused.
- **Companies apart.** No new reading or writing across businesses. The names that are open are read for one business and one place.
- **The migration.** Against the picture of the database: one new inner function without a right for any login (`staff_act_opened`), and `staff_member_opened` changed in place, which stops if the text is not the one it knows. The record names both. No new login, right or table.
- **The controls.** Every control that names one of the changed program files or this migration still finds its text exactly once.
- **RULE ZERO** holds. The form on Customize is the general one for acts without a button, narrowed to the act that is open.

## For the join
- A later migration that states `staff_member_opened` whole again has to keep its question to `staff_act_opened`. The claim says so; `staff-calendar-set.test.ts` finds it.
- 0447 is used by other pieces too and is given again. Nothing in the program depends on the number, but the controls name the file.

## For the owner
- After the installer has opened it, an owner can put one new button on the page of a company: "Set the time zone and the start of the day". Whoever may approve changes approves it; that is the owner alone where nobody else can.
- Pressing it is for an owner only. It holds for all companies of the business from a coming day on. It cannot be taken back, only set again from a later day.
