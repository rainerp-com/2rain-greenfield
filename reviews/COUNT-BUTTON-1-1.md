Verdict: REVISE
f4a86d3cf828ad4031d58604037a53d2e349bbdb

Read by READ-COUNT-BUTTON-1, 31 December 2026, by git only. Nothing was run; what follows is read in the code of this commit.
In short: the button goes from the right place and nobody loses an act that works. But taking it out renumbers the buttons behind it, and a company that placed a button of its own on one of those has its next platform upgrade refused.

## Must

**M-1. A company's own button on the same page stops its platform upgrade.**
A button that a company places itself (Customize, "Add a secondary record button") keeps a digest of the whole Task it starts, `layoutDigest({ contract, task })` in `packages/canonical-model/src/popup-actions.ts` (`taskOptions`). The Task's `orderKey` is in it. An upgrade makes all changes again on the new code (`replayCustomizationPatches`), and a digest that differs is refused: `checkedPopup`, "The operation contract changed", told as `INCOMPATIBLE_TYPE` by `applyRefusal` in `upgrade-replay.ts`. If the Task is gone it is `RETIRED_TARGET`. One finding refuses the whole upgrade. Placed buttons on booking Tasks are real: `test/evidence/BOOKING-SLOT-UI-1.expected-red.json`, C5.

`writeTasks` in `booking-slot-kind.ts` now drops "Change how many" BEFORE the Tasks get their numbers (`nextOrder` = highest + 10). On a record that is no line this moves:
- (a) "Cancel ... by kind", always, and every Task added to that page afterwards, whatever it is (change dates, work log, bill, another role). Each gets a number 10 lower, so a new digest. Example: a job asks for a jig by kind; the company places its own button "We do not need it" on "Cancel Jig by kind". It works today. After this change the next upgrade is refused with "different contract", though nothing about cancelling changed.
- (b) "Change how many" itself. A company that placed its own button on it has a button that never worked, and now an upgrade that is refused because of it.

Taking the own button off first does not help: the old change is in the chain, is made again before the one that retires it, and is refused there.

Cure:
- (a) Give all five their numbers as before and only then take "Change how many" out, so that a gap stays. Then every other Task of the page is the same to the byte. Count room on the page with the four that stay.
- (b) An own button on "Change how many" of a record that is no line must not stop an upgrade: pass it over, with its later revisions, or let it stand idle as a button of an engine does. `upgrade-replay.ts` is held by UPGRADE-REPAIR-1: agree on the board who writes it. (Another way that cures both: leave the Task in the design and do not draw it, nor an own button on it, where the owner is no line. Then it also goes at once for companies that have it today.)
- Test, red at this commit: a chain made with the Tasks as main b8ffbb94cf writes them, with one own button on "Cancel ... by kind", one on a Task added to the page later, and one on "Change how many"; the upgrade is `applied`, and the first two buttons are still there and still start their Tasks. The present upgrade test (`count-button.test.ts`, unit) has no own button, so it cannot see this.

## Shoulds
- S-1. The record says for the owner "Then it goes by itself". Add what M-1 leaves: what a company with an own button on it sees.
- S-2. Stopping and asking again (`stopByKind`, `askByKind`) moves the numbers too, on main as well. With the cure of (a) it is no worse than before; a line in the record is enough.

## Looked at and found right
- RULE ZERO: no type, trade or role is known by name. `isLineType` asks only whether the record is owned by another. The tests make up their own types.
- The refusal is the same as before, for the page, a workflow, the assistant and the API: the same links and the same word. The operation stays. The record is right that the question is "is it a line", not "has it lines".
- Lines keep all five buttons, and "Change how many" works there (database test, 2 and back to 1).
- Live designs: a save starts from the stored design, so nothing is lost before an upgrade.
- Pages without a composition of their own: `surface-contract.ts` now drops the bare "Choose the ..." and "Change how many". Without a booking they could only be refused. "Add" and "Take out" on the page of the kind have a slot of their own (`..._kind_members`) and are untouched; so are classes without a pick by name (assign, release).
- The kind and the record that asks can never be one type (`kindOffers`), so the wider clearing in `writeTasks` takes no button from a line.
- A full page: a record with room for four now takes the asking, a line still needs five; both places that count agree.
- No migration, right, login, table, money or stock. Companies apart: nothing here reads across them.

## For the owner
Nothing to decide.
