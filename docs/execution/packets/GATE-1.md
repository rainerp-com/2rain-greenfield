# GATE-1: the check of a set-up, told on the review of a change

Status: CODE FINAL (closed: the switch for the real sign-in is off)
CI tier: pull request
**For the owner.** Whoever reviews a change reads what in it will not fit, before the yes. It warns and stops nothing.
- **An example:** *"Start check": "Pumps" has to be filled in, because the action also does something there. The box in "New Checks" may stay empty, and does not say that it is needed.* With it stand the cure and a link to the page for it.
- **What people notice from the landing on:** in the real sign-in nothing. In the local demo: the panel "Does it fit together?" on the review of a change, one list for what is live, and the same in the assistant's answer about a draft.
- **To turn it on:** `SETUP_CHECK_TOLD` in `apps/api/src/staff-setup-check.ts` from false to true, in a commit of its own. That commit is not made here.

**RULE ZERO. Which blocks make this?** The general list of findings (`apps/web/src/findings-list.ts`), which knows no engine. The rest is Customize itself. Migration, right, table: none.
**For the reader, Critical:** one line is new under `general` in `test/architecture/general-blocks.baseline.json`: the address `setup`, the list for the live design.

## Facts
| Function | Who may call it |
|---|---|
| `setupFindings(change or live)` in `customization-service.ts` | whoever may change the whole application; the statement itself asks for that right. In the sign-in only for a change the person may open, and only while the switch is on |
| `checkedSetUp(design, people)` in `config-told.ts` | code alone; it is the one PEOPLE needs |
| `toldTo` | takes out what the person may not read, and says how many that were |

- **Time:** a thread of its own. The page waits 3 s at most, then says "not checked in time"; the thread ends after 30 s. Answers are kept by the digest of the design in the memory of the server, in no table: a restart forgets them.
- **Measured in the built program:** the slowest design (`batch-288-design#togetherDesign`) 2.5 s alone, 2.7 to 2.8 s with a second one beside it, as at a first review; three other large ones 1.0 s alone. A slower server will say "not checked in time" there the first time.
- **A break** shows "not checked"; the reason goes to the log of the server (`SETUP_CHECK_FAILED`).
- **What a person may not read** goes by the measure of Customize: a type that is a part of another ("Item alias" of "Item") is hidden with that other one, and not by a right of its own. That was so before.

## Cured since the first stop
- The program did not build, and in the built server the thread found no package, so it would always have said "not checked". A test stands on the compiled thread; it is red without the cure.
- "Stuck for ever" was told of work that is over and only has a way back ("Open it again"). It is good to know now (`wayBack`), and no fault.

## Independent review repairs

A way back must lead to a stage the record already passed on every route
to this point. If a shortcut can also reach the destination, a blocked
forward step still appears in the live list.

One three-second wait covers the revision lookup, reading the design,
the worker and the links to each cure. If the warning breaks, the server
logs the failure. A saved draft still offers approval. An approved change
still offers activation.

When the staff switch is tested, the same release, pointer, fence and
policy version must apply to visibility and to the findings. The server
checks them before looking up a cached answer. A saved change must also
start from that release. A mismatch withholds the answer. The switch
stays off. There is no migration or change to anyone's access.

## Point 5, the wrong warnings
- **149 designs of the repository** (2 more are no valid design; 42 exports make none alone): 91 faults in 51 of them, 30 different ones.
- **All 30 pressed on PostgreSQL, and each was refused.** One was pressed by hand, for the proof stopped before its cause: "Fill lines from Recipes" wants a "Charge" that nobody can type. **Wrong: none of the 30.** The 31st was the way back above.
- The old proof let two through, "Make the arrival" and "Lend". It had pressed beside the fault: an order without lines, a loaner without a cancelled repair. `config-told.proof.ts` now presses where the fault says it stops.
- **2,198 changes, one after another, in the chains of the tests:** 88 faults in 73 of them, 26 different ones. 25 are among the 30. The other, "Open" on Repairs in `link-later-shop#CHAIN_STEPS`, was not pressed; the same rule on Orders was.
- **True, and perhaps meant so:** some of these buttons are for a case that not every record has, such as "Finish before the next" where there is no next one. The press is refused for good there, so by the ruling of CHECK-JOIN-1 it is told.
- The check cannot follow 4,810 types in these designs. It says so by their names.

## Gates (sandbox; no run on GitHub)
- **On 9c833fd938, the last code:** `pnpm build`, `pnpm typecheck`, `regen-shared --check`, `check-expected-red.sh`: green. `staff-setup-findings` on PostgreSQL: 2 of 2, on the same files.
- On 2cf1566dd, before the last merge of batch 307 (six test files): `setup-findings` on PostgreSQL 6 of 6; `setup-findings` and `setup-check` unit 65 of 65. eslint and prettier on the files of this packet.
- On ddca3bbec: the 17 unit files of the check with `config-statements`, 476 of 476. The check has not changed since.
- `test/architecture` without `record-claim-fidelity` and `test-lock-observability`, on 2cf1566dd: nine reds. Four were mine, are cured, and their two files pass. Three are "matrix ..." and want a real Docker. Two in `ci-checkout.test.ts` wanted the whole history of the repository; with it that file passes, 12 of 12.
- No control: nothing here touches money, stock, rights, company separation or a migration.

## Base
BATCH-307 at 4d2119149f is merged in. `packet/CHECK-JOIN-2` also changes `config-check.ts` and is not merged here: the join has to keep `later`, `back` and `onlyBack`, and press the 30 again, for more types can be followed there.

## Test it yourself
In the demo: Customize, add a step to an action over a link that may stay empty, and open its review.
