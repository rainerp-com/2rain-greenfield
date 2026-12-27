Verdict: REVISE
495f6ad6c1cc6c9ba45d5b294aed0edc893bae22

Block half only (canonical model, compiler, customization, runtime, assistant, web, their tests). By reading; nothing was run. One blocking point with one cure; the block itself, its contract and the three deletions are right.

## Blocking

**1. The buttons an engine's change writes are worked out again from today's code each time the change is applied. This locks companies out of Customize: those that have an engine on already now, and all others at the first better word.**

What happens. Every draft, publish and platform upgrade first applies ALL recorded changes again and compares each release root (`customization-service.ts` `#reproduce` 7173, called at 1823 for the upgrade, 3561 and 3706 for a draft; `assertReproducedRoot` 8241; `docs/architecture/posting-kernel-guarantees.md`, row "Recorded changes always compile again"). `placeEngineButtons` now writes `popupActions` for the SAME recorded bytes (`declare-numbering.ts:217`, `declare-time-corrections.ts:291`, `declare-cost-plan.ts:307`; all three kinds are on main), with label, target, contract and asks taken from the catalogue of the day (`apply/engine-buttons.ts:65-76`).

 a. *A company that has it on already.* A shop has "Give one by a press, oldest first" live since an earlier version. This version starts; the owner adds a text field. The recorded numbering change now gives a design with a button in it, another root than the recorded one: `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`. No change, no publish. The upgrade refuses too, because it reproduces the source first (1823). So the record's sentence "gets the buttons at its next upgrade" cannot come true: that upgrade never starts. The three acts have no button and none can be made.
 b. *Every company, later.* We call the entry "Give numbers" "Number them", or Correct time asks one thing more. `popup-actions.ts:201` says the words "are ours to better", and the version is there to be raised. Each company with the written button is then locked out in the same way.
 c. *An upgrade, also when (b) is solved.* A company took "Remove time" off. Its recorded retirement must equal the button as it stands but for the status (`apply/popup.ts:52-62`). On the new version the button is written with the new label or contract: "Retire the current version of the button.", the upgrade stops. If the entry is gone nothing is written, and a recorded rename or retirement ends at line 41-51, "stale". Point 6 of the design read (idle, never stops) holds only for buttons a company made itself.
 d. *Same family.* `popup.ts:86` refuses while applying a recorded button for what is not "idle": the longest Reason goes from 200 to 120 and a stored fixed reason has 150 characters ("The constant does not fit the field", `popup-actions.ts:660`); `operationIds` differ (644); a source field of ours changed. Every later change of that company fails.

The tests do not see it: `step-buttons.test.ts` "now and at an upgrade" plays the chain twice with the same catalogue, and the idle test uses a button with no predecessor.

"No company is live" (ADR-0066) allows resetting the platform's own release; it does not make (b) to (d) go away, and they start with the first company. Test companies with an engine on are stuck at once.

*Cure (one).* Write the buttons when the change is DRAFTED and store them in its bytes: whole revisions, as `notCounted` is written in today (`own-numbering.ts:20`) or in `preparePatchForRecording` (`patch.ts:1519`), or as `addPopupActionRevision` members of the same set. Applying a change only copies what is stored; no stored button = none written. Then (a) keeps its old bytes, and that company makes the button from the offer that Customize shows already (or its next change of the engine writes it): say this in the record in place of "at its next upgrade". (b) and (c) go by themselves: stored label, stored contract, stored predecessor; a changed entry leaves it idle. For (d): while applying, check only the shape (page, slot, ID, place); what the entry or a field says today is asked where a button is drafted, which `customization-service.ts:4315` does already.
*Tests, plain ones:* a chain stored as the base 8ff7509bbb writes it, for each of the three kinds, gives the same root and takes a next change; with a catalogue whose label, version and asks differ, a recorded turn-on, rename and retirement give the same bytes on the old base and replay on a new one; the same with the entry gone.

## Filed (no round for these)
**RULE ZERO: held.** The web files, the compiler and the shared model name no act, type or trade except in `STEP_CATALOG`; `step-button.ts` draws by kind of part. The three pages, their addresses, gateways and markers are gone; what is left is engine words (`runtime/time-words.ts`). One member was widened, no second block. The kiln is in no line of `packages`, `apps` or `db`, and its buttons are made, reworded, reordered and copied by clicking. Taking off is tested in the unit test only: one click more would close it.
- Order BETWEEN buttons: only by taking off and making again; Customize has an order for the questions only.
- `step-button.ts:23` and `:177`: the NAME of a sent field is put back unescaped (`ask:"><b>`). A post from elsewhere is refused and the page's policy runs no foreign script, so nobody can use it today. Escape the name, or keep only names the act asks for.
- Approver, `engine-button-words.ts:50`: a reworded question is told by the company's word alone. "Customer name" may be the Reason. Say both: “Customer name” (Reason).
- The review page shows the figures and what happens in our words for all four acts, fixed reasons included; I found none that hides an answer. But only because each engine does it: see the join.
- A required answer from a record's field that is empty, or that the person may not read, is neither asked nor named (`step-engines.ts:766`; the comment says it "is left to them"). Nothing wrong is written, but there is no way on: ask it then.
- Lines of a group: the name stands on the cell (`td aria-label`), not on the input; the select of a searched record shares its label with the search field. After a problem the focus stays at the top.
- Compile cost is good: one walk for all entries, none for a page whose buttons all start engines. Limits: 3 in a place, 24 questions, 8 operations, 80 characters. A company without the block keeps bytes, offers and prompt; only the schema and guidance of the button kind are longer, as the record says. The assistant only drafts; `availablePopups` drops a button without a Task, so it never presses. Stage 1 at 16,596 of 16,384 bytes is the base's own fault, yet somebody must bring it down before the join is green.
- Forged button and part IDs, a wrong row, an older release, a button taken off: refused or asked again. No test was made weaker; the moved ones ask the same amounts, rights and refusals, some more (another answer than the one read, the same form twice).

## For the join
1. **Before the first act that posts, pays or sends** (INTERCO-STOCK-1, INTERCO-BILL-1): nobody reads `onlyByYes`. The approver must read "It posts" (pays, sends), and the general review must itself show, above the yes, our name of the act, what it does, that it posts, and every fixed answer in our words. A button may be called "Cancel" and its yes "Back"; then only this tells the person. In the block, not in each engine; with a test over the whole catalogue.
2. `surface-composition.ts:2504` puts every button of the place `row` beside the time entries, whatever source it belongs to. With SMART-LIST-1's sources and RECORD-PARTS-1's parts it has to compare the source of the entry with that of the rows. An addition, nothing to undo.
3. TICK-ACT-1 has `tickedRows` both as place and as a target kind of its own in the same member. Fits, if its runner reads the same entries.
4. INTERCO-STOCK-1, TICK-ACT-1 and RECORD-PARTS-1 also change `apply/popup.ts`: take the cure above first.
5. `engine-sources.ts` here is the early commit; take SMART-LIST-1's.
6. A written button that finds three in its place refuses the whole engine (`popup-actions.ts:852`). Not reachable with today's four; as soon as a second engine writes buttons on lists or rows, leave the button out and say so.
7. SCREENS-UPGRADE-1: draw `stepButton` with its row buttons; nothing to undo.
