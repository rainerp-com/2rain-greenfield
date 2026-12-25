Verdict: ACCEPT
012fcc3d093430653aa0e68ca323da4f56381027

Short reread: only the difference from a5c448624, by reading. Nothing was run, no test and no database; the gates named in the packet are the lane's own word. The two earlier reviews stand below.

## The four points, each closed
1. **Doors.** A press now asks after the lines and the orders it makes as well, and after every record it opens, not only the first (`record-follows-press.ts`, `sourcesAfter`; gateway, `OPENED`). "Fill lines from" shows what follows above its Confirm, takes the same yes, and says a refusal in its own words (`surface-runtime.ts`, the line fill). Receive stock, Finish, Issue, Void, and goods that leave with their arrival: the posting is not stopped and nothing is done beside it; with the result the person reads "An Inspection is needed now ... Press “Plan inspection”" (`tellAfterPosting`). That is one of the two ways the ruling allows, and a sound one: the yes was given to the figures of the posting. The customer's answer by a link is refused in Customize in both orders, also for the record above the first one (`unreadMove`, `applyCustomerLink`).
2. **A record all companies share** is refused in words by the one binder that Customize and the compiler both call, and is no longer offered (`record-follower.ts`, `ownedByCompany`).
3. **The limit** counts only records in a stage of the rule and with a date, and is asked only when the press can change their answer. Example: an order with 140 lines, 12 of them with a stop day, is confirmed: 12 count. A new phone number on that order looks at none. The plan for the locks refuses nothing.
4. **A hidden follower:** one neutral sentence, last, once for a press, the same for planned, started and billed; no type, name, count or day. The digest of the yes does not differ either. The control covers it.

**Locks, the yes, the repeated press:** the locks are taken in the order they had, with the filled order's lines before the order. The digest no longer hangs on the order of lines that get another ID at each try. A press that loses a lock is tried once more only when all of it was undone; a lost answer to a commit is not tried again. The yes and the press key are the same at the second try, so nothing can be done twice. A design without the choice takes the old path with no read more.

## To mind while building
None of these stops the packet.
- After a posting the sentence is said once. Two pages have no place for it: the one for a person who may press but not read the record afterwards (`surface-runtime.ts:13055`, "committed, reading withheld"), and "Save and place" when it succeeds (`document-editor.ts`, it goes straight to the record). Example: goods of 12 June are received by a person without the right to read arrivals; nobody reads that an inspection is needed. A neutral line there is enough, as the task page has one.
- Where a person has no right at all on the second type, "You may not make a Test" (none is there) and the neutral sentence (one is there) still differ. It tells no name, day or stage.
- For the join: the credit button for unused time on a line beside SEVERAL-UNITS-1, as ruled.

## Filed
- "Somebody else is changing one of these records" is also said when the connection was lost twice.
- An invoice rule for "Settled" alone cannot be made: refused in words, as money is recorded on another page. A later slice may let that page tell it.
- The page after a fill says "Lines added" only when something was said; otherwise it goes back to the record as before.

---

# Earlier: the review of the code at a5c448624

Verdict: REVISE
a5c44862425c0c2923e22ac8a4106a58148634e5

Read: the code of a5c448624 from f55ba1a51, by reading only. Nothing was run, no test and no database, so what is said below about a run is what the code says, not what was seen. The review of the design (9f6c85ed8) stands below.

The core is right. The three points of the design review are closed: a line carries the button; "never made", "one stands" and "taken up again with its new day" are separate rows in one place (`followAct`); an approval on changes and a follower refuse each other in both orders. The yes does what was shown or nothing: all of it is done, then compared, and a difference undoes it. The four points below are each a small repair.

## Blocking

**1. Four presses change a first record and neither do anything nor say so.** The wrap knows a press by the type its action writes (`semantic-operation-gateway.ts:3906-3920`, `:3934`). These do not name it there, or lose it later:
- **(a) A button that makes a record WITH its lines.** The press asks which first records it made by the type of the line only (`record-follows-press.ts:168-175`); the receipt is the header's, so `madeUnder` finds none (`record-follows-host.ts:279-306`). Example: "Make order" copies pump A with "Stops on" 12 June into a new order; the rule asks for the date only. No Collection, no word. A later save of the line's note makes none either, for the answer did not change. Repair: ask for the types of `lineOf` and `above` as well; `sourceIds` then finds the lines. The same place takes only the first of two records that two steps open (`withOpened(result, first)`, `:4207`).
- **(b) "Fill lines from ...".** It writes lines and may copy a date. Its action names no type. Example: an order is filled from a standard list whose lines have a day: ten lines with dates, no Collection. Repair: its target type and record count as changed (`lineFill.targetEntity`, `input.recordId`); its page shows one fixed sentence for a refusal it does not know (`surface-runtime.ts`, the fill's catch), so it needs the words too.
- **(c) A press that posts and moves the stage: Receive stock, Finish, Issue and Void of a type the owner built.** Example: "one Inspection when a Delivery is Received". Customize accepts it; "Receive stock" moves the stage to Received (`apply/lifecycle-receive.ts:321-350`, `document-stock.ts:661`) and nothing follows. Done as a STEP of another action the same press is seen, for a step names its type. Repair: take the header type and record from the posting's or the open item's own binding, or refuse such a stage in Customize in words.
- **(d) The customer's own answer by link.** `platform.contact_decide` (0264:385) moves the record in the database, past every door. Example: Quote to Accepted by the customer, rule "while the Order is Accepted": no line gets its Collection, and an accepted order is locked, so nobody can give the date again to make it. Nobody of the company pressed, so nothing may be made there. Repair: refuse it in Customize in both orders, as is done for bookings, posting rules, stock and linked steps at the same door (`documents.ts:340-450`, `customerDecisionBookingRefusal`): where a link's answer enters or leaves a stage that a rule names, in the first type or the one above.

**2. A rule about a record that all companies share stops every save of the first type.** The form offers, and the binder accepts, any linked type with stages (`change-kinds/declare-follower.ts:99-105`, `record-follower.ts:250-271`). The reader throws a bare error for a type without a company (`record-follows-host.ts:55-60`, called for the record above at `:127`).
Example: Client is shared by all companies and has the stages Active and On hold. Rule: a Test follows a Repair that is Agreed while its Client is Active. It goes live, because the check before going live skips followers. From then on every new Repair, every save and every stage of one ends in an error without words.
Smallest repair: refuse a shared type above, in words, in the binder; do not offer it. (Allowing it instead needs more: one press on the Client would reach the Repairs of the other companies, and refusal and count would tell of them.)

**3. A record with more than 100 records below it can no longer be saved at all, whatever is changed.** The limit is thrown while the first records are looked up (`record-follows-host.ts:100-110`), for every press on the record above, also a plain Edit, and it counts all that are not archived: finished ones, ones without a date.
Example: a Contract with 101 Repairs in two years, 98 of them finished; the rule names the Contract as the record above. Somebody corrects its telephone number: "One press looks at 100 at most, so nothing was saved." The Contract cannot be edited or closed any more, and there is no "some of them first".
Smallest repair: count only those that can matter (in the stages of the rule, with a date where it asks for one, or with a follower that stands), and look below only where the press can change the answer: a stage, an archive or a restore of the record above, or an Edit where the followed date is worked out from it.

**4. Rights: a follower the person may not see is told after all, with its stage and as a count.** An unseen one that would have to move or be called off takes the words of the missing right (`record-follows-press.ts:231-240`, `record-follows.ts`, `withoutRightWords`).
Example: Ann may not read Collections. She moves the stop of pump A: "You may not change the date of a Collection, and this Line needs that for 15 June 2031." For pump B she reads "Something that belongs to this Line stays as it is; you may not see it." So she knows that A has one that is not started and B one that is. With "go on and say so" an order with ten lines gives one sentence for each hidden one: a count.
Smallest repair: for one that is not seen, one sentence whatever its stage ("Something that belongs to this Line would have to change with it, and you may not see it. Ask somebody who may."), and one time for each press. The rest is right: own right at the door of each deed, the company of the first record, no name, no day. The control `follows-unseen-not-told` should meet this case.

## Checked and good
- **The same press again, two people:** answered as done from its receipt; the button's key and the once-store hold it to one record.
- **Locks:** stock, press key, release, the buttons' keys, diaries, company, number series, then rows with the line before its order (`lockStepRecords`). That is ADR-0094 point 9, and the order of the steps, Return and waiting stock. Two people on two lines of one order wait for each other at the company and the order. SEVERAL-UNITS-1 now locks lines before their order too, so Generate and Issue fit.
- **Merge:** a duplicate whose follower stands is refused before the yes, naming the type. **Import, assistant, API, automations:** refused in words, only when something would change.
- **Hidden fields:** a field or type that this part names cannot be hidden from a role while the rule stands (`role-reads.ts` refuses what is on no list; `taken-titles.ts` for the titles).
- **Billed, started, on another day, two made by hand:** left alone and named. Dates by hand come out as in the brief.
- **Without the choice:** no byte, no read in the database. **60 deeds:** thrown inside the transaction, nothing half done. **Real sign-in:** closed by the list "after its own review".

## To mind while building
1. A job archived by hand, or merged into another one, no longer counts as "called off by a person": the next new day makes a new one. It is read before the yes, so nothing is silent.
2. Two pages press without a place for the yes: a task with several steps, and "Save and place" on an order. The second says only "Placement could not be completed". The record's own page works; say so there.
3. A plain save that loses to another person's lock is no longer tried again by itself, now that it is one of several. The page should say "try again", not "unavailable".
4. A follower whose own rule refuses (an open booking, clocked time) stops the first record's save, with that rule's words. Allowed in this slice; for hire it will be asked for soon.

## For the join
- **Reader 234 is taken** by HELD_PRICE in BATCH-273; 235 is claimed by BATCH-273, PLAN-DATES-1 and CUSTOMER-TERMS-1. Shards from 540 on are used by 273 (to 553), SEVERAL-UNITS-1 (to 556), CUSTOMER-TERMS-1 (to 543) and PLAN-DATES-1 (540). No migration here.
- **`document-generation.ts` with SEVERAL-UNITS-1: a real conflict of rules, not of text.** Both gave `header()` a fourth argument `line`. There a line carries the button that gives unused time back; here every button on a line but "one record, once" is refused before that is asked. Joined carelessly, that credit button on a line is refused. Both must pass, with one test for each.
- `semantic-operation-gateway.ts`: 273, SEVERAL-UNITS-1, CUSTOMER-TERMS-1 (other places than `invoke`; `issueInvocation` has a fifth argument here).
- `module-runtime-interpreter.ts`: 273 and SEVERAL-UNITS-1 (also at the line fill, where point 1b is repaired), PLAN-DATES-1 (the work plan only). `serving-gateways.ts`: 273, SEVERAL-UNITS-1.
- **BATCH-271 and BATCH-272:** the base holds most of both. What came after it meets this packet only in `module-runtime-interpreter.ts`, `part-pairs.json` and `staff-kind-fields.json`.
- `surface-runtime.ts`, `document-editor.ts`, `plain-refusals.ts`: 273, SEVERAL-UNITS-1. Look at the confirmation page and at the removal of an order's line, which there also takes off draft invoice lines.
- New in 273 and SEVERAL-UNITS-1: every new press that moves a stage of an owner's type or makes such a record belongs to point 1. `billed-stands.ts` changed; `billedLines` is used here.
- `link-set-dependents.ts`: PLAN-DATES-1. `document-posting-engines.ts`: 273, SEVERAL-UNITS-1, CUSTOMER-TERMS-1. `projections.ts`: 273, SEVERAL-UNITS-1.
- Lists that most of them touch: `reader-rungs.ts`, `staff-review-kinds.ts`, `change-kinds/index.ts`, `change-member.ts`, `patch.ts`, `render.ts`, `targets.ts`, `apply/shared.ts`, `package.json`, `ci.yml`, `run-matrix.sh`, `reachability-producers.ts`, `block-pairs.ts`, `part-pairs.json`, `staff-kind-fields.json`, the evaluation cases and the assistant's list.
- The files were compared by name and by their changes against f55ba1a51; no merge was tried.

## Filed
- "Doors" in the record names "a button that makes a first record"; correct it with point 1.
- The comment in `lockFollows` speaks of a record "not there yet"; for a button that makes the first record no company is known then and those locks come later. The company's own lock keeps the order.

---

# The review of the design

Verdict: REVISE
9f6c85ed863c6595fdf4a502ae37348085e5664a

Read: the design (docs/execution/packets/RECORD-FOLLOWS-1.md, "D" with its line number) against the code of f55ba1a51. By reading only; nothing was run.

The way chosen is right and stays: widen the steps, no second machinery, one wrapped door, the yes read first and then done exactly so. "Looked first" (a) to (e) is true. Three points change what is built. Each is a few lines in the design; go on with the rest meanwhile.

## Blocking

**1. The main case cannot be set up: a line cannot carry the button.**
D10 says the button is reused as it is, and D13 puts "Plan collection" on a Hire line. `packages/canonical-model/src/document-generation.ts:845-862` refuses every line of a record as the record a button makes from (`isLine`), in Customize and again in the compiler.
Example: order H-1 has pump A and pump B as its lines. The owner adds "Plan collection" on Hire line and reads "Choose a company-owned record type you built as the record to raise from." So 12 June, 15 June, 18 June, the way back to a quote and "two lines" can be set up for none of them. The button on the order that makes one for each line is refused by D30.
It works only if a hire line is a record type of its own with an ordinary link to the order. Then it is no line of the order's form, and the lock and "ten lines" cases of the design are about something else. Several units on one order are lines (SEVERAL-UNITS-1, way A).
Smallest repair: let a line be what a "makes a record, once" button is pressed on (only this kind of button; bills and clocked time stay as they are): the check above, the form's list, the press taking the line and then its record, and the link back to a line. If that is too much here, say so at the top of the record and ask; do not prove the dates on a type that is no line and call the hire case done.

**2. The table (D17 to D24) misses cases that happen every week; in two of them the job is never made or the save is stopped.**
- **Needed before and after, and none was ever made.** Ann may not make a Collection job and the company chose "go on and say so": the line stops on 12 June, no job. Bert, who may, moves it to 15 June. The answer was "needed" before and after, so D22 makes nothing and says a person called it off. Nobody did, and the pump is never fetched. The same for a line that had its date before the rule went live. Repair: "called off by a person" and "never made" are two rows. Never made (the once-store has no row of this type for it, and nothing links back): this press makes it, and says so.
- **Not needed before, needed now, and one still stands.** The driver started the job of 12 June; the stop is taken away, the job stays and is named; the stop is given again for 20 June. No row says what happens. "Else the button makes one" meets "this record already raised one" (`docgen-capability-executor.ts:1069`) and the whole save is refused: the date cannot be given again. The same where no call-off action is named, where a person made the job by hand (then the store knows nothing and a second one is made), and where a step of the same action has just made it. Repair: one that stands is always taken first; in its first stage and not billed its date is set, otherwise it is left alone and named. The button is pressed only where none stands.
- **Taken up again has its old day.** Job of 12 June called off, the stop given again for 20 June: D19 brings "that one again", still on 12 June. Repair: taken up again AND its date set, in the same press; if the date cannot be set in that stage, the compiler refuses the rule.

**3. A change that waits for approval ends in a dead end.**
D31 leaves out a follower that waits for an approval, but not a FIRST record whose change does. A type may ask approval for an edit in a stage (`changeApproval`, `module-runtime-interpreter.ts:10426`). The approver's yes then runs the stored edit through this same `invoke` from the approvals page (`packages/postgres-provider/src/serving-gateways.ts:725-748`). By D29 that is "every other door".
Example: on a contracted order a change of the stop needs approval. Ann saves 15 June on the line's page: it waits. Otto approves: refused, "do it on the record's own page". Ann does it there: it waits again. The date can never change; today it can.
Smallest repair for this slice: Customize refuses the rule in words where the followed date, or an edit of the first type, asks for approval, and refuses adding that approval while the rule stands. Better, later: the approver reads the same sentences and the yes covers them.

## Point 5 of the question: delivery and collection must be two types
True today: `besideProblem` (`packages/customization/src/apply/document-generation.ts:475-512`) refuses a second button between two types when one of them copies no lines, and the once-store counts both as the same thing (0274, `docgen_raised_repeats`, the empty source table).
How heavy: **heavy for hire and for a workshop, bearable for repair.** A calendar and a board show one type's list, so a driver with both kinds has two calendars and nobody sees that he is planned twice at 9:00. A workshop with ONE work order type cannot have "Cutting" and "Assembly" follow the same made unit. A repair shop with pick-up and return has the driver's trouble, on fewer jobs.
**It need not be in this packet, and it can be lifted afterwards without converting anything a company has**, on one condition that does belong in this packet. An entry of `recordFollowers` names the button, so a second entry with another button of the same type fits the stored form as it is. The once-store keeps which button made each record (`operation_id`) since 0160. Lifting it needs later: a restated `docgen_raised_repeats` and unique index (rows stay), a reader that tells the button, a second button allowed in Customize, and a fixed value a button writes ("Kind: Collection"), which no button can do today.
**The condition: which job is "the one that follows" is asked in ONE place, from the once-store's row first; the link back only finds what a person made by hand.** While there is one button from a type to a type, the reader of today is enough (`platform.docgen_raised_for`, by the type made; it does not say the button), so no migration now; later that one reader is given the button. By the link back alone (D14, "2 Collection jobs belong to this Hire line; neither is changed") a delivery and a collection of one type would later stop each other for every line.
What cannot be undone later without handwork is a company's own choice: jobs already kept as two types do not become one. So lift it before a ready-made hire app is offered with this rule in it.

## To mind while building
1. **A follower the person may not see.** The design names the one that is left alone, and counts two. Whoever may not read that type, or sees only their own (READ-SCOPE-1), reads no number, day, stage or count: "Something that belongs to this Hire line stays as it is; you may not see it. Ask somebody who may." The same in the rehearsal, in the digest's sentences and in "2 Collection jobs belong ...". Permissions: this wants a control.
2. **"Go on and say so" is decided before the act, by asking the right.** In one commit there is no savepoint for a part (`record-writer-transaction.ts`, `whole`): an act that failed in the database ends the whole press and cannot be passed over. It must cover moving and calling off as well as making.
3. After somebody without the right moved the stop from 12 to 15 June, the job stands on 12 June and "the old day" of the next press is 15. It is then left alone for good. Say "its day is 12 June, not 15 June", never "a person chose it", and offer the way (its own page).
4. **The same press sent again:** the answers before and after are then equal, so there is nothing to do and the digest of the yes no longer fits. Answer it as done, as `openStepList` does, not as "changed since you read it".
5. **Locks.** D27's list lacks what the pressed action itself takes before rows: held stock and the diaries of booked units (`#lockListStock`, and `lock_record_allocations` in `step-locks.ts`). An order going back to a quote that lets go of held stock would hold its rows first and wait for the stock, while a Take holds the stock and waits for the line. Take them in the steps' own order, before the rows; read the lines of the header again under the locks. Two connections: the header back to a quote beside a new date on one of its lines.
6. **No transaction inside a transaction:** `runTogether` throws when one is open ("Nested record writer transaction"). An action with engine steps, a paired press, an opened record and `invokeTogether` each open their own; the wrapper has to join them. The rehearsal itself leaves nothing: numbers are rows and go back with it.
7. **Going live.** The check of a design before it goes live saves records of every type through this door, as 'API' (`release-verification-service.ts:4400`). If that door refuses, no company can activate the rule. It needs its own way in, tested with a rule that asks for a follower.
8. **Refusing is right for this slice** at the board, table editor, assistant, import and automations: a person has read nothing there. But only when a follower would really change; a card moved to a stage that changes no follower goes on as today. The board shows the way to the record's page as it does for linked steps (`linkedMoveDoors`). Missing in D29's list: archive and restore; two records merged into one; a file or button that makes many first records at once; a company rule that proposes a step; an order's form that saves its header and each changed line as a press of its own (one yes for all of them, or a yes for each, never half without a word). An import of open orders is to be done before the rule is added: say so in the refusal.
9. **Archive:** a link made in Customize stops the archive while the other record is there, called off or not. So a hire line cannot be taken off its order until its job is archived by hand. No harm is silent, but let the refusal name the job. Restoring a first record with a date is a press that makes it needed.
10. **Days with a time are left out**, and the dates a booking follows are always days with a time. So "Change dates" never meets this rule, and a hire company types its stop day by hand in a field of its own. Say so in Customize. A calculated day worked out from such a date must be refused too: Change dates would be refused here, and the record's own page refuses a booked date (`booked-dates.ts`): neither door would work.
11. **"Started" is "not in the first stage":** as the brief rules, and nothing is guessed. For a type whose stages are Planned, Scheduled, On the road a job that was only Scheduled no longer follows. The sentence in Customize must say it with the stage's name: "Its day follows only while it is in [Planned]." A list of the stages in which it still follows, named by the owner and the first one when left out, costs little now and helps every shop with a planner.
12. "Two stand" is under "Refused" but says "neither is changed". The save of the first record goes on and says it; it is not stopped.
13. The compiler also refuses: a button limited to stages in which the rule can be needed but the button is not there; a call-off, take-up or Edit that asks for something typed, for an approval, or has steps that post.
14. Ten lines with followers three deep must fit the rehearsal's 15 seconds. Set a number of lines above which the press says so in words.
15. Reuse `raisedStanding` (`company-rule-raised.ts:32`): it already answers "what this button made here, and stands".

## By hand
12 June: one job on 12 June. 15 June: the same job. Started, then 18 June: it stays on 15 June and is named. Back to a quote: Planned is called off, started stays and is named. Two lines on one day: two jobs. The table gives all of these, once point 1 lets a line carry the button.
Company B: without the list nothing is stored or read. Right as designed. The real sign-in: closed by the list of kinds; right.

## Filed
- D17 to D24: write "no job yet", "called off by a person" and "called off by this rule" as separate words.
- D31 says "as two types here"; say in Customize what it means for one driver's calendar.
- The button's own right is what is asked, as by hand; the words "You may not make a Collection job" fit both.
