Verdict: ACCEPT
9c6f98df56598f5c5dd9e1b2cfe1e7679fd95577

# Second read: only the difference since 27546b599

Read only; nothing was run. No migration and no database function changed.

## B1 is cured

`selfPricedBy` (`packages/canonical-model/src/clock-starts.ts:253-322`) now follows worked-out values, one made of the next, in any order. Held against the real evaluator (`evaluateDerivedField`): there an absent operand anywhere makes the value absent, "an empty one counts as" fills it (also for a field read through a link), and a condition picks one side. The check asks the same, and takes either side of a condition, which is the safe side.

- **Repair shop:** Price x Quantity, empty counts as 45.00 and 1: refused with the choice, not offered, and refused when the formula comes after the choice.
- **Fabrication shop:** a step's price worked out from its work's "Price per step": refused in both orders.
- **Still allowed:** Price x Quantity with nothing said about empty ones. It has no value.
- **Where it stands:** in the compiler's check, so no order of changes and no other door goes round it. Both designs without the choice are ones the real compiler takes (`test/postgres/clocks-fabrication.test.ts`), which the old test's design was not.
- Totals worked out only at reading are left out, rightly: a bill refuses them as an amount (`document-generation.ts:1584`).
- One control, aimed at the new part.

## The five Filed points brought nothing new

1. Hours billed at a rate kept elsewhere: page and approver both say so now, from the same function.
3. A list colours the figure it shows. Hidden and unread totals still judge nothing.
4. One lock per record that work is named on, taken before any row and before the person's lock, always in that order; the number is read after it. No deadlock found.
5. and 6. Words only, right in the cases read.

## Is the place for LINK-START-1 usable? Yes, in three small steps

The set `links` is asked by starting values and by formulas alike, and the loop goes round until nothing is added, so links that wait for each other are found. **Nothing of it is active yet:** without these steps the join compiles and the hole of join note 5 below is open.

1. In `starts`: also `rows(rule, 'next').some((one) => behind(one.relationId))`.
2. In the loop, where a rule's `fieldId` is a link of the type: also `links.add(fieldId)`. Adding it to `given` alone, as the loop does by itself, is not enough: a price looked up through that link asks `links`.
3. Pass over a rule with `suggest: true`. It fills nothing in without a person, and would otherwise be refused for nothing.

Prices from a list (277) need no fourth step: their `relationId` is the link to the item. Tests: a line whose Item starts from its job and whose Price starts from that item (refused); the same with a price list (refused); an Item that is only suggested (allowed); a price whose second place (`next`) is the job (refused).

## Filed

- A Price with a fixed default in a hand-written definition is taken as given and not named as a price. Customize has no way to make one; name it at the join if it costs nothing.
- A number that is no price ("Estimated hours" taken from the job, a position worked out from the line number) is refused with the words "would be charged". The safe side, but the sentence will puzzle somebody.

The other join notes below stand (migration 0348, reader 256, `clocks > 0`, shared lists).

---

# First read (27546b599), as it was

Verdict: REVISE
27546b5998175b2bea7e331b2de8ac1e6bb8a191

Base: 0b441ccf4d139f09d01cd8e90181e69862cc2a96 (merge-base with packet/BATCH-276). 16 commits, 78 files, +3832/-226. Read only; nothing was run. One blocking point, small and in one function.

## What is right

- **A running clock is never money.** `values` keeps the ended hours, and billing, credits, cost, pay and postings read ended entries only. The figure with the running clock is a separate one (`runningTime[..].with`) that only pages, list columns, the work plan and the assistant show. By hand: 2.25 ended + 0.50 running = 2.75 shown, 4.00 - 2.75 = 1.25 left; a bill pressed at that moment counts 2.25, and the page says so.
- **Day against jobs.** Day 08:00 to 16:30 = 8.50; jobs 4.00 + 3.25 = 7.25; between them 1.25. The night the clock goes back gives 9 h and the one it goes forward 7 h, because seconds are counted, not wall time. At exactly 12:00 h a clock still counts 12.00; after it, it is "forgotten" and counts 0.00 with a sentence.
- **One moment for one page.** Total, rest and plan use one instant per transaction, so they cannot disagree on a page.
- **Two presses.** The person's own lock stands before the day and the job clock. The same press again gives the same receipt and starts nothing more; a second job is refused; when one part is refused, the record, the clock and the day all go back. I found no order of locks that can deadlock (person after record and header; what comes after is only new rows).
- **Corrected time** moves the edges of the day only with the day's own right, and refuses closed books, another day over it, another person's day, and jobs that would stand outside.
- **Not seen is not zero.** Totals somebody may not see stay "Hidden", also the figures worked out from them; running time is asked only after the whole total may be shown, record by record, in its own company.
- **Stage doors** are asked under the lock, for the job clock and for named work.
- **Restated functions** start from their last text: `time_apply` and `time_correct` from 0303, `time_running_for_records` from 0312, with grants repeated. New internal functions are closed to everyone else. Older runtimes are kept off by the new operation reader.

## Blocking

**B1. Named work can be charged with nobody pricing it: the guard reads starting values, not worked-out values (money).**
`packages/canonical-model/src/clock-starts.ts:213-240` (`selfPricedBy`), used by the compiler's check at 293 and by the offer in `packages/customization/src/change-kinds/declare-clock-start.ts:44-46`.

The lane rightly refuses the choice where a price fills itself in. It looks only at `resolvedValues` of kind `start`. A price or amount that is **worked out** (`derivedDecimals`, `derivedTotals`) is not looked at, and `owedOn` (117-127) takes such a field out of what is owed, so the choice is offered and compiles.

- *Repair shop.* Task lines with Price, Quantity and Amount = Price x Quantity, where the owner said "an empty price counts as 45.00, an empty quantity as 1" (`absentAs`, an ordinary part of the calculation block). Ana types "Hunt the rattle" and clocks in. The line is saved with Amount 45.00. The next press of Bill reads that amount (`packages/postgres-provider/src/docgen-bill.ts:1739-1741`), it is neither blank nor 0.00 (1813), and the customer is billed 45.00.
- *Fabrication shop.* A Step belongs to a Work. Its Price is worked out as the Work's "Price per step" 45.00 (a calculation that only reads through the link). Tom names "Deburr the frame"; the Step costs 45.00 at once.

In both, the page said "It is added to Tasks without a price, and nothing charges it until somebody gives it one" (`apps/web/src/surface-composition.ts:4153`), and the approver was told the same (`packages/customization/src/clock-start-words.ts:56`). So the person and the approver were both told the opposite of what happens. The refusal sentence for starting values names exactly this harm.

Also: for a real line the first branch of the guard can never fire. The binder does not let a line's starting value come through the link to its header (it wants a link of ownership `reference`), so the design in the unit test's "priced" case (`test/unit/declare-clock-start-customize.test.ts`, about 105-120) is one the compiler refuses anyway. For lines, today, only a fixed starting value is caught; the worked-out one is the way a line really gets its price.

*Cure.* `selfPricedBy` also returns the field when a stored money or decimal value worked out on the type (and a derived total that is money) has a value on a record of which only the words, the line number and the parent link are filled in: every operand is given by a literal, by `absentAs`, by a field with a default or a starting value the guard already knows, or by a path that begins at the parent link; follow one worked-out value into the next. When in doubt, refuse with the same sentence. It must stay in `clockStartProblem`, so that a formula added **after** the choice is refused too. A plain Hours x Rate with an empty Rate has no value and must stay allowed. A worked-out number that is no price may be refused too; that is the safe side. Test on designs the real compiler accepts: one line with `absentAs`, one linked type with a path, one Hours x empty Rate that stays allowed, and the formula added later. One control is enough (money).

## Filed (no round for these)

1. A step billed by its hours at a rate of its Work or of a rate table is charged as soon as somebody bills that time, without a price on the step. A person does press that button, but "nothing charges it" is too strong; say "its hours can still be billed at the rate of ..." where such billing exists.
2. `dayLeftOpen`: a day longer than the owner's length (10 h, really still at work) cannot change jobs without ending the day; there is no "yes, still working". The approver is told, so it is a choice; a question would be kinder.
3. The colour rule of a list judges the ended figure while the cell shows the one with the running clock (`apps/web/src/surface-runtime.ts:7131`, `component-registry.ts:9954`): "1.25 left" is shown, and a rule "less than 1.50 left" does not colour it because it reads 1.75.
4. Two people who name work on one job in the same second both read max + 1 (`packages/postgres-provider/src/clock-starts.ts:96-101`) and get the same line number; I found nothing that keeps them apart. Nothing is lost or charged twice.
5. The refusal of an undo, and the words when a line is taken off, can say "0.00 h are still running" about a forgotten clock.
6. Beside a count of entries the note "what is billed counts 3" reads oddly.
7. After the day ended, a later job clock stands on no day (known to the lane), while the same time added by hand is refused as outside the day.
8. Somebody who may correct job time but not days can learn from refusals where the day begins and ends.
9. Exports and saved reports keep 2.25 with no word about the running clock.

## Join notes

Merges WITHOUT a conflict and is wrong:

1. **Migration 0348** is claimed by 277 (0348 to 0352), 278 (to 0353), FACTS-OF-DATES-1 (0348, 0349), LINES-MOVE-1 and STAGE-BILLS-1. CLOCKS-1 takes the next free number; its own controls, and those of TIME-CLOCK-1, CLOCK-FIX-1, HAPPENED-1, BATCH-263 and SMALL-GAPS-271 that now point at the 0348 text, move with it.
2. **Operation reader 256** is claimed by 277 (bill price; 277 goes to 260, 278 to 261), FACTS-OF-DATES-1 (256, 257), STAGE-BILLS-1 (256) and CLOCKS-1. Take the next above the tip, in `CLOCK_START_OPERATION_READER`, the list in `reader-rungs.ts`, `document-posting-engines.ts` and the comment.
3. **The three restated time functions** (`time_apply`, `time_correct`, `time_running_for_records`): no lane beside it states them again today. One that does later must start from CLOCKS-1's text, or the day and the forgotten clock go away in silence.
4. **`time_running_for_records` means something else now**: `seconds` leaves out a forgotten clock, `clocks` still counts it. Ask `clocks > 0` for "has work begun", never `seconds > 0`.
5. **LINK-START-1 (in 277) widens B1.** Starting values there also have `next` places and `through`, may stand on prices of a list, and a **link** may fill itself in, which can then bring a price. `selfPricedBy` reads only `relationId` and `otherwise`. On the joined text it must also read `next`, and follow a link that starts from the parent. Test: a line whose Item starts from its job, and whose Price starts from that item.
6. `company-rule-pins.json`, `staff-kind-fields.json`, `part-pairs.json` and the schema snapshot are made again on the joined text, never one side picked. The kind list, `staff-review-kinds.ts`, `reachability-producers`, `ci.yml` and `package.json` lists keep every side's rows; shards 675 and 676 are claimed by several.

For `BATCH-279-NOTES.md`, SHOP-PLAN-2 with CLOCKS-1:

- Point 1 is right. Add: a forgotten clock (over the owner's length) also means the work has begun, but adds no hours; `clocking` must come from `clocks > 0`. Its planned end therefore jumps back once when the clock passes 12 h. Test that too.
- Add: `clocked` stays null where the time may not be seen, also when a clock runs; "unseen first, then the stage" must stand **before** the running seconds are added.
- Add: `runningTime` changed its type (`with` is new, `hours` may be null), `runningBeside` and `timeTotalNote` take other arguments, and the assistant's key `stillRunningNotIncluded` is now `clockStillRunning`. No lane beside it uses them today.
- FACTS-OF-DATES-1, LINES-MOVE-1 and STAGE-BILLS-1 state `staff_member_closed_part` and `staff_part_waits` again; CLOCKS-1 does not, its kind is closed in TypeScript only. One last text for all of them, as the notes say.
- LINES-MOVE-1 already refuses to move a line that a clock stands on (its 0348, line 32); named work is such a line, so run that test once on a line made by naming. STAGE-BILLS-1: a bill made by a stage must skip a named line without a price in words, and never count its running clock.

## Not checked

Nothing was run: no tests, no database, no browser, no full CI, and not whether the re-pointed controls still turn red for the right reason. The neighbours were searched for the names above, not reviewed.
