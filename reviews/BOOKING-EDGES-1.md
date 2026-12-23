Verdict: REVISE
0cc107538db1a2a6dc6c61e093f797c6b8b3d967

Round 6, part 1. Read: the packet's own seven commits after f5d0f478b, `0238` line by line, the census, the drafts, the form, the approver's text. "Ran" means pure functions of this commit with node in a folder of my own; no database. Both defects of round 5 are closed at the cause. One new defect stands: a false sentence with the wrong answer preselected, in the order in which this repository sets up its own company. The fix is a few lines; part 2 need not wait for it.

## Blocking

**B1. With the steps first and the list last, the form always proposes "No", and says something untrue.** `packages/customization/src/linked-step.ts:355` (`movesLater`), used by `liveMoveSteps().proposed` and shown by `customize-screen.ts:5554` (`keepsProposal`).
- `movesLater` counts a later action only when its step starts in a stage that stops bookings TODAY (`edge.stopped`, read from the design as it is). The question is asked because of the list being CHOSEN. For a first list nothing is stopped yet, so no later action ever counts.
- Ran through the real screen. Loaders: Available, Needs repair, In repair, In paint. Jobs: "Take in" does Fetch [Needs repair > In repair], "To paint" does Paint [In repair > In paint], "Finish" does Back [In paint > Available]. No list yet; the owner ticks the three stages. The page reads, for both actions: "No later action of Jobs moves the Loaders, so no is proposed", with "No, it passes it on" ticked. "Finish" moves the loader; the sentence is false.
- Accepted as proposed, a job at work holds nothing: "Back" by hand or a second job's "Finish" frees a loader that is in pieces, without a word. That is the damage of round 5's B2, now with the owner's yes to a wrong statement.
- The same when a list is widened. In use: In repair. Added: In paint. "To paint" is asked, "Finish" starts in the stage just added, and no is proposed.
- All 24 orders of those four changes, each answered as proposed: in all 6 with the list last, both actions pass the loader on; in the others the result is "keeps/keeps" 4 times, "keeps/passes" 6, "passes/keeps" 4, "passes/passes" 4. The new order test gives its answers itself, so it does not see this.
- Ruling 3 says yes when a later action still moves that unit. Fix: give `movesLater` the stages of the list that is being chosen (`askedByBlock` knows them), and let the assistant's listing (`steps[].proposed`) say the same or leave it out.
- Test: the three steps, then the first list, through the screen: yes ticked for "Take in" and "To paint"; the same for a widened list; a hire whose last action is asked still gets no. One control that reads the present list again.

## Settle in the same round if it is cheap, not blocking
- **The list first, the actions in their natural order.** "Take in" is drafted before "Finish" has its step: "no later action" is true at that moment, no is proposed, and nobody asks again when "Finish" gets its step. A sentence at the later step would do: "Take in" passes the loader on today; the list's form changes that.
- **Census.** It looks for `PERFORM ... record_transitions`. A mover written as an SQL-language function (`SELECT ... record_transitions`) passes the new test untold (ran); the older count test asks for a classification only if it has a recognised UPDATE. Match the name without the word before it. It does not look at `ends` either: `document-stock`, `line-stock-draft` and `open-item` pass a fixed false. True today, because none of their moves is marked as cancelling and can carry a step.
- **Older, but the new form shows it now.** A type that first had its list as a class member and is later booked by name too: the form shows no stage ticked although the class list is live, and sending any list is refused with a bare revision ID (ran; `applyBookingRule`, `prior?.choices`). Say it in words, or take the class list over.
- A customer's answer that cancels lets go, and the unit stays where it stands. No page tells staff, as it does when they cancel themselves. One line in the record.

## 1. B1 of round 5: every door tells
- `contact_decide` in 0238 is 0203's body with the comment and one line more, nothing else (compared by program). 0203 is the last definition here and on batch 259. Owner, SECURITY DEFINER, search_path and the grant to `north_star_contact` stand. Both inner functions are revoked from PUBLIC and granted to nobody.
- The customer learns nothing: same columns, no new refusal, no name. The line runs after the record moved and before the receipt; it cannot refuse. An answer that cancels waits for the unit's row if staff hold it at that moment: a wait, not information. Lock order is record, then unit, as everywhere.
- The release it reads is the active one: a link of an older release is refused before (`contact_recipient`). The SQL rule for "this type takes something" equals `holdLinks`; I compared them term by term.
- My census: 0117 (issue, apply), 0127/0203/0238, 0079/0095/0102/0154; `transitionRecordState`, `document-stock`, `line-stock-draft`, `open-item`, the kernel's purchase, sales, settlement and journal writers, `line-stock-hold`; archive in the interpreter, archived lines in `open-item`. It is the packet's list. A new SQL mover with `PERFORM` that does not tell fails two tests (ran).
- Archiving is not in the census. An archived holder never counts, so nothing is lost by it.

## 2. The card door is no gap
True. The compiler refuses every active ordinary action on the machine of any open item (`open-item.ts:1227`), and a step whose action has not exactly one active ordinary operation (`linked-step.ts:471`). So no action of an open item or of the payment behind it carries a step, for owner-built and supplied types alike; and `linkedStepTargets` offers steps on an owner's types only.

## 3. The list of stages
- Ran: 50 random companies, 277 changes: two record types with steps on one unit type, steps added, taken off, put back, lists longer, shorter and gone, answers given or kept, each change saved and all replayed. The page asked about exactly the steps that lie between two stopped stages; a list without a needed answer was always refused; what each step does was always the owner's last answer. No difference.
- A rollback is the older chain of changes and gives the older design. An answer in a list that is later replaced does not linger.
- Form, assistant and save refuse by name; the approver reads each step whose meaning changes. The compiler cannot refuse and the record says why. Acceptable.

## 4. A list that was live before round 6
- Nobody is stuck: the check looks only at the change being saved and at steps that did not ask before it. The list's form shows the present answer as no and lets it be changed.
- A unit can come free while a record of such a design has it: its step passes on, as every design does today. No worse than before, but nobody is told. A line on the Customize page would be better: "Take in passes the loader on; nobody was asked."

## 5. The model
- The table and the truth are apart now, with untold moves, "stood free since" and the customer's door; the second test forgets that door and is caught. It would have found B1 of round 5. It cannot find B2 or today's B1: those are about drafting.
- Mine, written apart: three records of two types, two units, the real `stepOf`, `moveStepOn`, `linksThatHold`, `holdLinks`; occurrences and transaction numbers as 0238 compares them; steps, customer moves, cancels, archives, links changed, exchanges. 115,000 walks, 4.6 million presses: no unit freed while a live record has it, none that nobody has and cannot be freed, the table and the truth equal everywhere. With the customer's door forgotten: 3,176 units freed.
- One finding, for part 2: after an exchange onto a unit that stands in a FREE stage, a later step of the holder that keeps the unit is refused ("not where the step starts"), 899 times. The exchange must bring the new unit into the stage of the old one in the same transaction, before the hold is written, or refuse.

## 6. For HAS-NOW-1
The writer, the reader and "a source counts by its own rule" can stay. Too narrow today, each a column or a CHECK, not a rebuild: `relation_id` is required (a running clock has no link); `source` is a closed list of three; one open row for each holder, link and source; no end time (a booking's hold runs out); no quantity or amount (held money); and "stood free since" is read from stages, so a thing without a list of stages is free at its first own move. That last rule must belong to the source, as the exchange's does.

## Controls
The seven new ones and the nine that were pointed anew: each `original` occurs once, same mutant, and each takes away what it names. 115 controls on the files touched: none is lost. Missing: B1 above.

## Join notes
- **GREEN-TAG-1.** `keeps: true` on its queued step, as its record says. Opening links must go into BOTH twins: `holdLinks` and, in SQL, `record_hold_answered`, which returns at once for a type without a step of its own; else a customer's answer on an opened record ends its hold in silence, B1 again. Simplest: let the SQL tell whenever an open row exists. No test compares the two twins; add one.
- **ONE-DOOR-1** (d391197d1). It binds the compiled step, so the word `keeps` is in. A step that takes or lets go says that by the LIST, not by a word: bind what `stepDoes` answers, or a list changed after the approval changes what was approved. `keepsSentence` belongs in the approver's text. `writeOwnMove` stays in `transitionRecordState`.
- **STEPS-1** (more than one step on an action). An answer names record type and action, not the step: `saySteps` writes it on every step of the action, `undecidedSteps`, the form's `step:n` and `answersFor` look by the same pair, and `typeOf` in `record-hold.ts` reads the first move only. Add the link or the step's ID to the answer before that list grows. A cancel with several steps must let go once.
- **MERGE-RECORDS-1** (0257, `require_record_archivable`). Merging points links at the survivor, so a job's hold on the duplicate unit ends without a word and the survivor may stand Available. Refuse, for a merge, a unit that some record has and a record that has a unit; ask `platform.record_holds` in that function, and mind that 0257 is then the live body.
- **FACTS-1** (631c92411): as in round 5; take the hold files from here and carry `waitsHere` into `typeOf` and `mutualWaits`.
- **UNIT-EXCHANGE-1**: section 5, besides the five points of round 5.
- Numbers as ruled: readers 176 to 178; migrations are the next free ones above batch 259 (it ends at 0259 today). The controls that now name 0238 (HOLD-EDIT-1, X14-CUSTOMER-LINKS-S3 and this packet's) move with it.

## Not verified
No PostgreSQL test, browser or build was run by me: the customer's test, the claim that `contact_decide` works with the line, and the schema snapshot were read only. I ran the lane's order test (8 of 8) and the census. Speed of the SQL twin on a large application was not measured. Of the other packets I read their records and the lines named.
