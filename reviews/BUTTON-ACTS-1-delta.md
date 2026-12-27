Verdict: ACCEPT
9b66081c6dc85c7ba9ec1bb098a595816d5d6e0d

BUTTON-ACTS-1, the difference 495f6ad6c..9b66081c6, both halves. The two merge commits only join the branch with itself; nothing of another lane came in. Read from git only: no test, build or container was run, so "red" and "green" are the packet's own words. Short names: SE = packages/postgres-provider/src/step-engines.ts, SB = apps/web/src/step-button.ts, EBD = packages/customization/src/engine-button-draft.ts.

## Blocking
None. The blocking point of f18adbbe9 is cured.

## Answers
1. **Buttons stored when drafted: yes.**
   - `copyEngineButtons` (apply/engine-buttons.ts) only copies; no apply file asks the catalogue any more. `apply/popup.ts` asks an engine button's shape only; what the entry or a field says is asked while drafting (`engineButtonsProblem`).
   - An author's own `buttons` are taken out and written again by the platform (customization-service.ts, `withoutEngineButtons`, then `withEngineButtons`). The second look compares the bytes, so a forged button is refused (`recordsAsStored`, control `ba1-forged-button-stored`).
   - `engine-buttons-stored.test.ts` fails otherwise: it replays all three kinds with a renamed, raised, longer entry and with none, compares bytes, and goes through `replayCustomizationPatches` with a renamed and a taken-off button.
   - A type made before gets nothing by itself. Customize lists "Actions without a button" and adds them in one press; clicked on PostgreSQL with "Glaze jars". What the company took off is not offered as missing.
2. **Real act above the yes: yes.** SB `acts` puts our name, what it does, its effects and every fixed answer between the figures and the yes. The approver reads "Behind it is ...", the effects, and a reworded question with its own name. A button called "Cancel" with the yes "Back" still says "It posts to the books." What is left depends on the entry being honest: Filed 1 and 2, Join 3.
3. **Known or not known: right for the four acts here.**
   - `did` is asked first, after every refusal and after every fault. A wait that ran out, a broken connection or an engine's `notKnown` gives back the same yes under the same key.
   - Look again, Edit, Review, reload, Back to the form and a changed answer all keep the key. While the first may still commit, only the button on the page, also in a second window, starts a new key. That second yes compares again under the locks: a line moved from section One to Two (58.80) is then "changed", not moved twice.
   - Told again: it is acceptable. Correct time and Move a line read the present state through the person's rights of now and say only "done already" where these are gone. Remove time says one fixed sentence without a name or a figure. Nobody else's form is told: the receipt is found by person, action and key. What is told is the present state, not "the words shown then"; that is the safer of the two.
4. **The three lanes.** INTERCO-STOCK-1 (1ea8a92ae) and INTERCO-BILL-1 (7a119ec79) have merged 31ec38114, which has all the code of this head, and rest on it. Join 1 to 4 are to be done with them. TICK-ACT-1 (51d5d417a) still stands on contract 2 and must merge this head first: Join 5.

## Filed
1. `EFFECTS` (step-catalog.ts) has no word for an act that gives a right or access. None does today; add it with the first (Customer access).
2. An answer the engine does not repeat in its review is shown nowhere under our own name for it. The engines here repeat theirs. A general list of all answers beside `fixed` would hold for every engine.
3. "Press again to find out" (SE 529): the press DOES it if it was not done. Somebody who has changed their mind has no way to look only. Cure: say "Press again to do it, or to see that it was done", and offer "Look again" beside it; the read half tells it already. Also show `acts` on this page and on "Go on": the only button there may read "Back".
4. SE 848: `recordValues` swallows every fault, a lost connection too. A fixed value from the record then counts as empty and the press ends in "Fill in ...". Cure: throw on where `uncertainFailure` says so.
5. EBD 180: when a stored change is looked at again, a button written before it is counted twice (in the design and in `mine`). With one other button already beside the time rows, turning on corrections is drafted with both buttons and then refused for review as not reproducible. No other entry stands beside those rows today. Cure: count by action ID.
6. upgrade-replay.ts 139 (`bindings`) still reads the `operationIds` in a button. If a later version of ours retires such an operation, the upgrade stops with RETIRED_TARGET, although the button would only be idle. Cure: leave the target of an engine's button out of the IDs that are compared.
7. After one part of Give numbers is lost, the sum told leaves that part out ("25" where 50 were given). No record gets two numbers.
8. A change waiting for review while our catalogue changes has to be drafted again. Say it in the record.
9. The gates in the record do not say which runs were made after 495f6ad6c.

## For the join
1. **Before an engine with derived keys joins (both INTERCO lanes):** SE 740 swallows a fault of `did` that is no database fault and then asks the receipts with the form's own key, which such an engine never writes. Example: the bill was made, but reading its name in the other company throws; the page says "Something changed ... Nothing was made." Cure in the shared path: for `keys: 'derived'` a fault of `did` is thrown on or is "not known yet", never "not done". INTERCO-STOCK-1 catches its own reading; INTERCO-BILL-1's `doneAs` does not.
2. **"Actions without a button" with INTERCO-STOCK-1:** "Move to another company" is offered on every record page. The list then shows 50 lines, all ticked, hides the rest, and one press comes to about 120 KB by my estimate, over the 65,536 bytes of one change, so it is refused. Cure: tick beforehand only what an engine the company turned on would bring; let the size of the change, not the number 50, end the list.
3. `moveToCompany` and `takeMoveBack` say `onlyByYes: 'posts'` but not `also: ['movesStock']`. Add it, or the effects line leaves the goods out.
4. `broughtBy` and `bringsButtons` (EBD 34, 59) name each change kind; INTERCO-BILL-1 adds one more and TICK-ACT-1 has `prepareDue`. Let each kind's descriptor say which acts it brings, so that the shared file names none.
5. **TICK-ACT-1:** `placeEngineButtons` is gone. `declarePreparedBills` stores its buttons in the change (point 32), and `removeEngineButtons` takes off what the change put there. Its own runner needs the same three things: `did` asked again after a refusal, "not known yet" with the same key, and act, effects and fixed answers above the yes.
6. RECORD-PARTS-1, CODE-FLOW-1 and IMPORT-BOOKS-1 also still have `placeEngineButtons` and the old `engineButtonProblem`: take this packet's `apply/engine-buttons.ts`, `apply/popup.ts` and customization-service.ts there.
7. `staff_member_closed_part`: one new last text with the union of all lanes (points 29 and 44). A change set may now hold engine buttons; they are closed member by member in the code (`everyKindOpened`). Let the union test ask one inside a set.
8. WRITTEN-AT-APPLY-1 edits near the same lines of customization-service.ts: keep `withEngineButtons` after the counting and before the final compile, and in the check of a confirmed change.
9. surface-composition.ts 2506 names the time source for its own rows, which is right today. Where parts and smart lists draw rows, the source comes from the part.
