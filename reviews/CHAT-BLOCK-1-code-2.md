Verdict: REVISE
1272954523a7bc682275e41b9b0a9500dab37fef

Second read, only the cures: `a3f85ee63..1272954523`. Read with git; nothing was run.
One fault is left, inside the cure of B1. It is one line and one test. Everything else is cured.

## Blocks
**B1, second half: "Show older" works once, then the button is dead.** (`apps/web/src/live-parts-client.ts:721-762`)
- A press switches the button off (`showOlder`: `pressed.disabled = true`). When 200 older ones came and there are still more, it calls `before(words)`. That compares `[older, words]` with what stands there. Both are the same as before the press, so it returns at once and the same button stays, switched off. Nothing switches it on again: every later reading compares the same way. The keyboard loses its place too, because a button that is off takes no focus.
- Who meets it: anybody at a talk with more than 400 entries. Sam opens the log of a machine with 450 entries and presses once. Entries 51 to 250 come. "There are older ones." still stands there, and the button cannot be pressed. Entries 1 to 50 cannot be reached in this part, and opening the page again ends at the same place.
- The record says that a talk "gives them at a press" (section 8, and B1 in section 15). Beyond 400 that is not true.
- The tests cannot see it: with 201 and 230 entries one press brings everything and the button goes.
- **Cure:** after the older ones are put in, take the box away before `before(words)`, so that it is made anew (or switch the button on again there). **Test:** 430 entries, press twice by the keyboard: after the first press the button is on and has the focus, after the second entry 1 is there and the button is gone.

## Cured
- **B1, the rest.** The reader gives the last 200 in the source's own order, turned round again. The page sends the ID of the last row, not a count. If that row is gone or slid out of the window, the talk is told anew, not doubled. If the first row is gone when older ones are asked for, it is read again from its end. The person's own word stands there once. Lists say "Only the first 200 are shown". What is kept from a person is said. The older ones go through the same rights and the same proof of the record. The tests with 201, 230 and one more while the page is open are red without it.
- **1.** The door asks at every request that this person may open the record; it refuses an act that names no row and a `before` that was not given. The engine in the test trusts what it gets, so the test is red without the door.
- **2.** A half that writes to a table not named in the test makes it red. It goes by the text of the file, which is enough here.
- **3.** A draft is kept with its record or company; the test goes from one record to the next and back.
- **4.** Without an AI model its parts are absent, not "Loading".
- **5, 6, 7.** No link with a control character; `undoLast` says what it does; the right test is named.
- **8.** Customize offers what a door serves, by hand and to the assistant. A part that stands on a page stays and can be moved or taken off, and what a stored design means does not depend on the server. The new sentence about the real sign-in is true: its one door serves the place at the side alone.
- **RULE ZERO is kept:** the door, the reader and the page name no engine and no page. Other users of the reader get the same query as before.

## Small, none blocks
1. The unit test of point 4 builds a general door of its own. If `live-door.ts` lost `everyOther: givesRows`, no test would be red. Ask the real door.
2. `targetsAfter` in `ai-draft.ts` works out the offers after an earlier change without `offeredForms`. The assistant is not told of an unserved part there, so I see no way to it today; pass it through the same function when slice 5 touches it.
3. For the note to engines: a talk needs an order in which a new row comes last. One that sorts before the last row seen appears only when the page is opened again. The work log is ordered by its number.

Not read: slice 5, the two points for the merge with AI-BASE-1, and the lists that go with the tests (`ci.yml`, `package.json`, `run-matrix.sh`, the coverage decision, `staff-kind-fields.json`). The gates in section 15 are the lane's word.
