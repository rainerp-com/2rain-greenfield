# GATE-1: the check of a set-up, told on the review of a change

Status: STOP (the owner's word of 1 January, passed on by another session: the work is handed over; not finished)
CI tier: pull request
**For the owner.** Whoever reviews a change reads what in it will not fit, before the yes. It warns and stops nothing.
- **An example:** *"Start check": "Pumps" has to be filled in, because the action also does something there. The box in "New Checks" may stay empty, and does not say that it is needed.* With it stand the cure and a link to the page for it.
- **What people notice from the landing on:** in the real sign-in nothing. The switch is off: `SETUP_CHECK_TOLD` in `apps/api/src/staff-setup-check.ts`. In the local demo it is there.

**RULE ZERO. Which blocks make this?** The general list of findings (`apps/web/src/findings-list.ts`), which knows no engine. Migration, right, table: none.

## Done and pushed
- The panel on the review, the list for the live design, and the same findings as data for the assistant (`config-told.ts`, `setup-findings.ts`, `setup-findings-page.ts`). `checkedSetUp(design, people)` is the one function that PEOPLE needs.
- A thread of its own (`setup-check.ts`): the page waits 3 s at most, the thread ends after 30 s. Answers are kept by the digest of the design in the memory of the server, in no table, so a restart forgets them.
- **Cured on 1 January:** the program did not build (a type without a name, 911c4fea8). In the built server the thread found no package and would always have said "not checked" (907b5d2c8, with a test that is red without the cure).
- **A wrong warning, cured (ddca3bbec):** "stuck for ever" was told of a record whose work is over and that only has a way back ("Open it again"). It is "good to know" now (`wayBack`).

## Point 5, the wrong warnings: begun, not finished
- 151 designs are written by `config-designs.ts`; 149 were checked, 2 are no valid design. Before the cure of `wayBack`: 92 faults in 51 designs, 31 different ones. The whole count was not made again after it; three designs were.
- 14 designs hold all 31. They were pressed with `config-told.proof.ts`: 11 pass, 2 are red, 1 was cut off by the stop (`batch-288-design#togetherDesign`, e344680bccc2bf05). Some ran before the cure of `wayBack` and some after it.
- "Pass" means that no warned act went through each time with the least filled in. Some acts were never pressed, or could not be tried: "Correct time" (`proof3-company#BUILDING_STEPS`), both faults of "Fill lines from Recipes" (`parts-by-section-steps#RECIPE_STEPS`), "Finish" and "Give up" on Repairs, "Open it again". For those the press proves nothing.
- **Red, not opened, so perhaps wrong warnings:**
  1. `bill-first-design#billFirstDesign` (7e886cbab51191ce): "Make the arrival" is said to need "Location" on every line; it succeeded with the least filled in.
  2. `billed-stands-fixture#FREE_STEPS` (99528c2a1dcaf39d): "Lend" is said to be stuck for ever once a repair is cancelled; it succeeded. Not looked at: whether the press stood in that state.
- The chains of changes (`config-told-run.ts chains`) ran over ten minutes in two parts and were ended by the stop, without a result.

## Tested
| What | On | Result |
|---|---|---|
| `setup-findings.test.ts` on PostgreSQL | a87778f66 | 6 of 6 |
| `staff-setup-findings.test.ts` on PostgreSQL | a87778f66 | 2 of 2 |
| the 17 unit files of the check and `config-statements` | ddca3bbec | 476 of 476 |
| the build (`tsconfig.build.json`) | 911c4fea8 | green; not run on the two commits after it |
| time in the built thread, the four largest designs then written | 907b5d2c8 | 1.6 to 2.0 s |
| time of the check from source, 149 designs, other work beside it | 907b5d2c8 | middle 154 ms, longest 2.7 s |

## Not tested
- `pnpm build` and `pnpm typecheck` on the last code; eslint; `regen-shared --check`; `check-expected-red.sh`; `test/architecture` but `config-statements`; the two PostgreSQL files after the three cures.
- A first review of a large design checks two designs at once. Whether both fit into the 3 s was not measured.

## Base
BATCH-307 at b8caa12979 is merged in, and its tip had not moved at 04:18Z. `packet/CHECK-JOIN-2` also works on the check and is not merged here.
