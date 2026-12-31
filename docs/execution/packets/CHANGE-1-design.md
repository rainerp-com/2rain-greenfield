# CHANGE-1: whatever a company can add, it can change and take off again, on a live design

**For the owner.** 1. Today a company can add nearly everything and take back little. We tried all 130 kinds of change on a live design: for 38 we found no way to change them or to take them off.
2. One general way does it for all: *this earlier change ends from today*, or *it stands in another form from today*. No list of kinds, so what we add next month is in it.
3. **Example.** A bakery added the rule "a note has at most 3 letters", then two boxes. It opens its list of changes, presses "End this from today" beside the rule, reads what goes, and somebody approves it. The two boxes stay, and what was saved stays.
4. If a box becomes a must, the person chooses for the records that are there: nothing; each one when it is next edited; or one value for all that lack it, with their number shown first.
5. What was posted never changes. **The trial found real harm here:** ending a posting rule in the plain way left 30.00 in the books, let the record change to 35.00, and Undo turned nothing back. So a change that holds money, stock or a signature ends only by a way that says what stays; until it says so, the program refuses.
6. Nobody gets an easier way: who may end a thing, and who approves it, is as it was for adding it, never less.
7. It stays closed in the real sign-in until you open it. No question is yours today: the rules that stand answer them all.

Status: DESIGN CORRECTED by its read (`reviews/CHANGE-1-design.md`, REVISE, thirteen musts). Section 0 wins over every sentence below it. RUN = tried in the trial; READ = read in the code; NOT CHECKED = neither.
Which blocks make this? None: it is Customize itself. It names no kind, record type, field or trade.

## 0. What the read corrected
**What stands is worked out from the last change back, once** (musts 1 to 3). `whatStands(chain)`: an ending that ended itself says nothing; then, for each part of each change, the last thing said about it counts: made as recorded, in another form, or ended. A whole set that ends is said of each of its parts. The list of changes, a new ending, the upgrade and the check of a set-up all ask this one function; the answers of a company to a new version of ours are in it as well, the later one counts.
**A chain is played in one way** (must 2): the replay of the upgrade. A new ending is the difference between two plays, the changes that stand today and those that stand with it, both by the code of today, so no newer word of ours is in the difference. Section 2 read it off the two designs stored before and after the change; that gave a value back that had ended itself, and lost whatever a later change had put on it. What comes back is therefore made with the words of today. A later change that cannot be made without the part stands on it, and is named. The play begins at the first change that an ending is about, not at the first of all, and runs in the isolated worker.
**The difference is only ever the server's** (must 4): one that is sent along is refused, and `declareLiveChange` is refused in a set until slice 4.
**A stage, or a choice, keeps its way on** (must 5): the play asks `stays`, as the upgrade does. What holds values is put away at the place where it was made, so that what was made later has the same place in the order today and on our next version.
**Kinds** (must 6). The table judges every FORM of a kind. `declareNumbering` ends by its own `remove`, so the numbers stay on the records, and a new start asks the number fields that were put away too. `declareTimeCorrections` with `credit` holds money.
**`ends` only for what stands** (must 7): where a later change would be ended by the same `ends`, that one is named and nothing ends. A change that made no difference is refused in words, never "ended". One whose words a later change wrote over does end: the later one stands.
**A right that comes back, or an approval that goes or changes, is refused until slice 5**, by the two designs and whatever the kind: `design-loss.ts` knows what only shows.
**For slice 5** (must 13): whoever ends holds what comes back; an approval that goes or changes needs the owner's seat; the kind of the change that is named decides only whether it is open; the worker works the difference out again and compares. The checks by kind that have to look at the two designs. Worker: `touchesCompanyRule`, `#countedAtZero`, role delegation and ticks, `draftedRoleMissingRead`, buttons and `popupGrants`, workflow, own code, narrowing, `mayLoosenApproval`, the exact form of an approval, `everyKindOpened` with closed parts, report indexes. Database: `staff_change_admitted`, `staff_member_opened`, `staff_member_closed_part`, `staff_approvals_kept`, `staff_set_approvals_told`, the role clauses of `staff_review_refusal`, and in `staff_release_terms` those for approval, role, ticks and "by name only".
**Changing what holds money, stock or a signature** (`instead`) is opened by slices 7 to 9 too, kind by kind, with its ending.

## 1. What cannot be changed today
The table: `test/fixtures/live-changes.json`, made and held by `test/helpers/live-table.ts` from the worked cases of every kind. It sends everything that is one step away from a change by the kind's own schema, then the kinds that name the same thing, and keeps what Customize says. A new kind that is not in it, or that neither ends by the general change nor says why not, is red.
- **RUN, all 130 kinds.** 42 are changed by sending them again in another form, 46 are taken off, 19 of these both. For 61 the script found neither.
- **Of those 61**, 18 get a new version by their own screen, which no single step makes (views, reports, measures, layouts, papers, price plans, time rules, consent, workflows: READ), 4 are endings themselves, and one (`declareDueTerms`) has a `remove` the script did not reach (READ). **38 stay as they were made:** a record type, a field, a link, a choice, lines, a calculation, a file box and its sort, a rule on a record, a check on an action, stages and actions, a button that makes a paper, tax, open amounts, time, a link for a customer.
- What Customize says then is mostly "already has", which is true and helps nobody: the thing cannot be reached.
- **What the brief expected, and what is so.** A live action CAN ask for one more text, number or file today, by a new check (`guardMove`: `textGiven`, `numberGiven`, `filesGiven`), and a text, number or date can be made a must by a rule (`addValidation`, `required`). What cannot be done: the action's own boxes (`asks`), a plain must on a choice or a link (only inside "When …, then …"), and taking any of these off again.
- **Two traps.** `asks` gives an action a box but does not demand it (RUN: pressed without, saved). And several refusals show an ID where a sentence belongs (`declareBookingClass`, `declareResourceBlock` say `revision.…`).

## 2. One general change
**`declareLiveChange`**: `{ of: <the change's ID>, member?, instead?, old?, difference }`. Absent `instead`: it ends. With it: the same kind of change in another form.
- **What an earlier change did is read off two stored designs**, the one before it and the one after it (`live-edits.ts`, `edits`). Nothing recorded is made again, so our newer words never slip into a live design (kernel note, "a change is proved once").
- **Ending** puts that difference, turned round, on the design of today. **Another form:** both forms are made on the live design without the change, and only THEIR difference is written. So the other form may name a field that came later (RUN), and what later changes wrote on it stands.
- **It is worked out by the server when it is drafted, stored in the change, and copied ever after**; one that is sent along is refused. Then draft, compile, words, approval, go-live and step back are those of every change.
- **RUN, design level:** of 130 kinds, 129 end to the very byte of the design before them. The other one, `declareBookableResource`, writes nothing into the design and ends by its own `choices: null`.
- **RUN, compiler:** the release without it is taken on top of the live one, with what holds values put away, for 125 of 129. The four it refuses hold money, stock or a signature: the words of a signature, stock by a line (a quantity got its unit and cannot lose it again) and open amounts, twice (a field that is put away still counts up: one line in `put-away.ts`). So no kind that is free of these three breaks it.
**Against a change for each kind:** 130 pairs to write and to keep right, and next month's would be missing. The general one was never wrong about the design. It is wrong about **what already happened**, in few kinds, and they say so in one word (section 6).

**The same as `takenOff` of the upgrade, and not.**
| | left out of a new version | ends from today |
|---|---|---|
| The design | made again on the new version without it | the live one, less what it wrote |
| What holds values | put away (`put-away.ts`) | the same |
| A choice, a stage | stays, with its way on | the same |
| What happened | as if never made | stays; the way back from it stays too |
| A new must | taken off again by `putAway` | wanted: it is told not to (`mustAsked`). Found by RUN: the must vanished in silence |
| Approval, clock, booking | counted, `under_way` | the same trigger, plus section 4 |
| Money, stock | "holds", said before the yes | `ends` says what stays, or it is refused |
**On our next version** an ended change IS one that was left out, and one in another form IS "changed to fit": `endedAsAnswers` turns them into those answers and the replay is not touched. RUN: the upgraded design is the live one to the byte. The two sorts of answers travel in one list; an answer to the upgrade given later wins.

## 3. Old records, where a change asks for more
It asks more where a field or a link becomes a must (`presence`, `required`), a rule or a check comes on, or an action asks for a value. The first case needs an answer; without one the draft is refused in words (RUN). The column goes on allowing an empty value: the design asks, never the column, so no storage step and no migration (one planner rule, `asksOtherwiseOnly`). "When next edited" is one new word on the field (`askedOfOld`); whether an older reader of a design needs a step for it is NOT CHECKED.
| | Only new records (`newOnly`) | When next edited (`whenEdited`) | One value for all |
|---|---|---|---|
| A new record | refused without it (RUN) | refused (RUN) | refused |
| An old one that lacks it, edited | saved (RUN) | refused, names the box (RUN) | the value goes in |
| One that has it, emptied | refused (RUN) | refused | refused |
| An act of an old one that lacks it | goes (RUN) | goes (RUN): an act is no edit | goes |
| An act that waits for that very value | asks for it at the press | the same | has it |
| Import | a new row needs the column; a row that changes an old one does not | needs it, the row is told by its number | as "when next edited" |
| Workflow, own code | makes no record without it; it says so and rests on that record | its edit of an old one is refused the same way | the same |
| Person outside | their form gets the box; a form open in a browser is sent back with it | the same | the same |
- **One value for all** = `whenEdited` from the go-live, and then a run that fills it in: ordinary edits, one by one, as the person who chose it, with their right, in the history of each record. No writing in the go-live, so nothing waits and a step back undoes nothing of it. The number is counted before the yes and again when it starts. **What may not be edited any more** (posted, issued, agreed, in a closed stage, archived, another company's) is not touched: shown apart, with its number. The value is one for all: never for a field that must be the only one of its kind, a number that counts up, or a file.
- RUN: the edits, one by one. NOT BUILT: the run and its count; it is a job of `bulk-jobs.ts`. READ: import, workflow and outside go through the one check (`refuseEmptiedText` in `prepareMutationBody`); NOT CHECKED each by a press.

## 4. What is under way
The one question stays: **can it still be ended in the new design?** The trigger `under_way_kept` (0480) asks it at every go-live, so this change is asked too (READ).
- **A waiting yes.** It is bound to the release it was asked in, so after any go-live it is `stale` and never counts as given (READ: `move-approval-service.ts`). But whoever asked is told only where the action needs no yes any more. **To build:** the trigger also takes back a request whose action asks something else than when it was asked, or whose check ended (one migration).
- **A clock, a booking** that nobody could end any more stops the change, with its number and what to do first. **A step back is never refused.**
- **New sorts, for section 6:** goods that a line took and nobody put back; a paper that is issued and not settled; a record that is posted and not turned back; an open request for a signature. Each kind with money or stock says which one is its own, and `under_way` counts it.
- **A run** (import, bulk edit, filling in): it stops between two records at the go-live, says how far it came, and is started again on the new design by a person. NOT CHECKED: what a run does today at a go-live.

## 5. What goes with it
- **Who names it** is found in the design, not in a list: every row that names an ID that goes (`namesOf`). RUN: a field with a later rule on it is refused, and the rule is named by its own words; an action with a later check on it the same.
- **For the person it is one press.** The draft finds which later change wrote each of them (the same difference, asked the other way round), lists them in words, and ends them in the same set, last one first; one yes for all, or nothing. Two things are only told: a later change of the look (a place, a name, an order) goes quietly with the part, and a workflow or a piece of own code rests and says so.
- **What a later change wrote at the same place stands** and is told: "Weight" was renamed since; ending the first form does not take the name back.
- **Something of ours that names it** cannot go with it: the part is then put away and still there for that reader, or the change is refused with the reader's name.

## 6. Money, stock, a right, a check
- **What stays.** `TakenOff` gets one more word, `ends`: the change that leaves behind what is needed for what happened. Trial: `addPostingRule` ends by the `endPostingRule` that is there. A kind that holds money or stock, or says `cannot`, and has no `ends`: refused in words (RUN).
- **RUN on PostgreSQL, both ways** (`live-change-posting`). Plain ending, a ticket posted at 30.00: its line could be changed, the total said 35.00, the books kept 30.00, and its Undo went through **without an opposite entry**. With `ends`: the line stays held, the total stays 30.00, Undo writes the opposite entry, and a later Post books nothing.
- **45 of the 130 kinds hold money, stock or a signature and do not say what stays.** Slices 7 to 9 are theirs; until then they are refused. The other 84 are free with slice 1.
- **Nothing happened yet?** Then nothing has to stay, and the plain ending is right for these too. It is asked of the database, inside the go-live as well, by the new sorts of section 4; "nothing" is said only where it was counted.
- **Never a choice:** posted entries, movements, issued papers, signatures, the history, one bill for one thing, one company beside another. The go-live writes nothing into any of them.
- **Who may, and who approves.** Three rules, and all three have to say yes: (a) whoever ends it needs what adding it needs: each check of a draft that looks at `change.kind` (roles, narrowed rights, workflows, own code, buttons: `#draft`, `#admitChange`) looks at the change that is named and at `instead`; (b) what makes somebody's right wider is read off the two designs (`openedByName`, `mayLoosenApproval`, today by kind) and asks the owner's seat; (c) nobody approves their own, but for the one who works alone, as today (0209, 0481).
- **A hole to close before it opens.** The real sign-in opens changes kind by kind (`staff_change_admissions`, 0277). One row for `declareLiveChange` would open the end of EVERY kind, also of those the owner keeps closed (narrowed rights, tax, posting rules, signatures). Both walls have to look at the kind of the change that is named: the worker and the database. One migration.
- **Companies stay apart:** the change that is named is looked up in the live chain of the company that asks, and nowhere else; another one's ID is "not in your live design any more" (READ; press it in slice 1).
- **A check that comes off** says in the text for the approver what is not checked any more, by `design-loss.ts`; nothing is ticked beforehand.

## 7. The three that cannot be left out of an upgrade
- **Stock by a line.** From today no line takes or holds anything new. Holds are let go in the go-live's own run, each by its own record. What was taken stays taken; "Put back" and "Return" stay, on a line that took something, until nothing is out; the slips, their cost and their claim to be billed stay as they are. `ends` = the same change with only its way back.
- **The words of a signature.** They never go back to older ones: RUN, the compiler refuses it ("revision 1 is lower than the published revision 2"). Ending the change means: the words of before as a NEW revision. What was signed keeps the words it was signed with.
- **The place of a signature, closed.** Ending the closing would open the same place again. RUN: the design allows it to the byte. The rule: it opens again only if nobody asks for a signature that was withdrawn with it; a link that ended stays ended, and rules that waited for it come back only as listed.

## 8. Added again
- What was put away comes back **by ending the ending**: with its ID, its values, its place and what went with it. RUN on PostgreSQL: a field ended, two changes later its ending ended, and the value was there.
- Added anew by the old name, a field is refused today: "had a field that was put away … Choose another name" (RUN; 17 kinds, those that make something stored). Customize then offers the first way with one press, or a new field beside it, empty.
- A rule, a check, a button, a view: added again as if new (RUN).
- Values that nobody saw meanwhile are said before the yes, with their number, as today (`withWhatReturns`).

## 9. In words: what a person reads before the yes
1. **A bakery ends a rule.** "From today nobody checks “A note has at most 3 letters” on Orders. 214 orders are saved as they are; none is changed. You can add it again. *Checked less from today: this needs Mira's yes.*"
2. **A bicycle shop makes a box a must.** "“Frame number” has to be filled in on every new Repair. 37 repairs have none. ○ Leave them. ○ Ask for it when one is next edited. ○ Fill in one value: [____] in 31; 6 are finished and stay as they are."
3. **A tool hire lets "Hand over" ask for one more thing.** "“Hand over” now also asks for “Deposit slip”. 2 requests for a yes to Hand over are taken back when this goes live; Sam and Ines read it on the record and ask again."
4. **A printer ends a field.** "“Ink batch” is not shown any more. 1,102 jobs have a value; they are kept, and come back if you end this. With it go: the column on “Jobs this week”, and the rule “Ink batch must be filled in”. All of it, or nothing."
5. **A clinic for toys ends a posting rule.** "“Finish” books nothing from today. The 58 repairs that were booked stay in the books, and “Reopen” still turns each of them back. Nothing that is booked changes."

## 10. For the check of a set-up
Its words `changed` and `takenOff` (`Nature`, `Way` in `config-contract.ts`) are given up. They are by block and written by hand; this is by part and worked out. It asks one function, beside `live-edits.ts`:
```ts
waysOf(partId): // an ID or a rule the finding names
  | { of: string; member: number; can: ('end' | 'otherForm')[]; needsOld: boolean;
      touches: { goesWith: Place[]; holds: Held[]; records: number | 'notCounted' } }
  | { ours: true }                 // shipped, no change of the company: only hidden or arranged
  | { cannotYet: string }          // money or stock without `ends`
```
A cure is then a filled-in `declareLiveChange`, shown with its words of section 9, and asked each time. It is never pressed by the check. `records` is counted when the cure is opened, not in the check.

## 11. What people notice, and what stays closed
- Whoever works notices nothing until a change goes live. Then: a box more or less, a must with a star, a button that is gone; a form that was open is refused once and sent again (NOT CHECKED: whether what was typed stays).
- Customize gets "End this from today" and "Change this" beside each change in its list, and the words above. The page of the approver is the one of today.
- Closed until the owner opens it, kind by kind: all of it in the real sign-in. Money, stock and signatures open last, each after its own read. The assistant may fill one in; a person presses.

## 12. The order of building
Hours are of a building lane like this one, gates included, estimated from this trial (it took this lane an hour and a half; each database test runs 4 to 7 minutes). Each slice: a test on a made-up type, pressed at the gateway, and a combination that hurts.
| | What | Files | Tests | Hours | Areas |
|---|---|---|---|---|---|
| 1 | The general change, for every form that holds no money, stock or signature; what stands; the table | `what-stands`, `live-edits`, `live-change`, `upgrade-replay`, `put-away`, `customization-service` | `live-table` in `reworded-kinds-*`, `live-change`, chains made by chance (unit, PostgreSQL) | 7 | permissions |
| 2 | A must, three answers, for fields and links; the run; the count | `storage.ts`, `schemas.ts`, `module-runtime-interpreter`, `bulk-jobs` | import, workflow, own code, outside form, each pressed | 5 | company separation |
| 3 | An action asks one more value and demands it; a waiting yes is taken back and told | `lifecycle.ts`, one migration | a yes given before and after; two people at once | 3 | permissions, migrations |
| 4 | What goes with it, in one press; words before the yes | `live-change`, `customize-screen` | five examples of section 9, clicked | 4 | none |
| 5 | Who may, by the two designs (section 0); the two walls of the sign-in | `staff-review-kinds`, one migration | each closed kind stays closed by both walls; each check of the list | 3 | permissions, migrations |
| 6 | Buttons, calculations, looked-up values: what a stored value is after its formula ends | `document-generation`, `derived-value` | a value stays as last worked out, then typed; a button with drafts it made | 4 | money |
| 7 | First the counting for 7 to 9; then `ends` and `instead` for money: posting, tax, open papers, price plans, bills (about 30 kinds), after a table: what stays, what is counted, what turns it back | `under_way` (one migration), a file of its own for each `ends` | posted, paid in part, credited, then ended; turned back after | 12 | money, migrations |
| 8 | `ends` and `instead` for stock and bookings, stock by a line first | a file of its own for each | taken, held, half returned, then ended | 8 | stock |
| 9 | Signatures, `ends` and `instead`; the rest by the table | `documents`, a file of its own for each | signed, asked, then ended | 3 | none |
Order: 3 and the check of 2 beside 1; then 5 beside 4 and 6; then 7; 8 and 9 beside each other. Nothing opens before 5.

## 13. The trial: what it proved and what it taught
**RUN on PostgreSQL**, through the Customize service, the compiler, a go-live and a press at the gateway, on a made-up type (`test/postgres/live-change.test.ts`, four tests, all green):
- An action that is live asks for one more value, a field that came after it. A check then demands it; the check ends; the action goes without.
- A box becomes a must, "only new records": a new one without it is refused, an old one is edited and closed, a filled one is not emptied; then it is no must again.
- The same, "when next edited": the old one is refused by the name of the box, its action goes, filled in it is saved.
- A rule ends with a later change behind it, is added again, one step back shows the design between; a field ends, is put away, and comes back with its value.
- The table, all four parts, design and compiler: green. The neighbours whose code the trial touches: `must-fill`, `must-fill-later`, `guard-move` on PostgreSQL and the compiler's storage tests, green. After the PostgreSQL runs one planner condition moved up a line (the same condition), nothing else in the program. Both type checks green, eslint and prettier on the files of the trial.
**RUN as units** (`test/unit/live-change.test.ts`): a later check or rule on what goes; changed and then ended, to the byte; the next version of ours, to the byte; stock refused.
**Red, or not there, on purpose:** the trial has no screen, no set (one part at a time), no words of its own for the approver beyond the difference of the two designs, no migration, no AI case. So four test files are red, each for `declareLiveChange` alone, until slice 1: `general-blocks` (RULE ZERO wants a line that says which general block a new kind is; that list is Critical, so its read writes it, not a trial), part 4 of `reworded-kinds` ("nobody is asked": an ending is no change of its own on a newer version), `change-kind-ids` (no pin) and `customization-ai-draft-gates` (no scored case). Links as a must (`relations.required`) are planned the same way and NOT CHECKED.
Traps for whoever builds it:
- **Size.** What a dropped row said is stored whole in the trial. Stock by a line gives 119 KB (RUN) and a change may hold 64 KB: store its SHA-256 instead; the live row must have it, which the bound parent revision already sees to.
- **After an upgrade of ours** the stored designs of before say less than the live one (a layout has a new `placementRuleVersion`), and the difference took that for a later change (RUN: `addLayoutRevision`). Then "before" and "after" are those of the replay on the live version, which makes them anyway; with that it ends in the compiler too.
- **An empty list is not "no list".** The design language refuses it; the list goes with its last part (RUN).
- **Its place in the order may be taken** when something comes back: it goes to the end (RUN).
- **The place in a set** counts in the recorded change. `#history` leaves ended parts out, so an index taken from there is off by one after the first: look it up in the recorded chain. The trial does not yet.
- **A change that was changed** ends as it stands now, with every form since (RUN), not as it was first.
- **The key is not called `edits`:** the upgrade reads every change with that key as places of a page (`placeOf`, `upgrade-asks.ts`). Found by the type check.
- `refuseEmptiedText` asked of texts only; the trial asks it of every type.
- A part of a set that holds money ends by itself, never with the rest.
