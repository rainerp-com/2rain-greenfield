# STANDING-YES-1: the design, after its second reading

For slices 2 to 4. Slice 1 is built, cured after its read, and closed; nothing else here is, unless it says so. The owner's words are in the record. **RULE ZERO:** no act, type, workflow or app is named in the engine; the list and the form are two entries of the shared catalogues, which a company places itself.

**What changed since the second reading** (its musts, and the rulings of note 33a5fdd13):
- Must 1, "a field" is the whole Edit: the terms NAME the fields; what else the program sends in waits for a person (section 2, "Named fields"). The contract holds what works with them, and what the stage of a move opens.
- Must 2, stock that a plain move places or frees: one function says what an act does to money, stock and rights; the preparing, the signature and `take` all ask it (section 3, `standing_yes_never`).
- Must 3, the guards: `take` writes down which operation may go under which key and on which record; after the count nothing more is written under the lease (section 5).
- Rulings 4 to 8: an empty amount is no figure; a sum for each measure and currency or unit; "the day is full" is not "refused", with two choices at the signing; `claim` writes the reason after the third lost lease; letting it go on after a stop is signed; both logins taken over together; which confirmation is meant; where "what apps did" and "far more than usual" stand.
- The table: `fillLines` is `design` with a figure; `markSent` and `takeBackSent` are never done by a standing yes.
- From the first reading, unchanged: slices 3 and 4 wait for "WHO ANSWERS"; emails are 3b, on the owner's word alone.
- **What building slice 2 put right here:** nobody is named to be told of a failure; every owner is, on every page, by the list "Programs that need you" (a yes that stopped by itself, or far more than an ordinary day). A button that makes lines beside its record is not signed yet: its lines are counted by nothing. Why something waits is kept twice, with the figure and without it, and the figure is told only to who may read the field it stands in. The list of the yeses is `north_star_internal.standing_yes_list`, because the lists of the pages read under a narrower login; `standing_yes_askers` says to an owner which program prepares what.

## 1. The idea in one paragraph
Code only puts a row in `platform.workflow_proposals`. Beside a person, a **standing yes** may answer it: the same act, the same key for life, the same review worked out again. It rests on `standing_authorities` (0245): a holder with rights of now, a signature, an end and a suspension, and a robot that is never a person. New is that such an authority can be about **what one asker prepares** instead of about a schedule.

## 2. Tables (no login reads or writes one; functions only)
| Table | What it holds |
|---|---|
| `standing_robots`, `standing_authorities`: widened | `schedule_id` may be empty, and then `asker` is there; a CHECK says exactly one. One robot for the life of an asker in a company. What asks about a schedule keeps its text. |
| `standing_yes_terms`, one row for each such authority, never changed | company; asker (a workflow by its ID, or a connection); act; record type; **the fields it may fill in, by name**; how many a day; the **measure** (`none`, `field`, `quantity`, `receivers`, `total`) with its currency or unit, most for one, most a day; last day; the yes-or-no field that says "do not touch"; what the signer fixes: answers and, for a `person` reason, words of their own; two choices, below; **program** and **contract** |
| `standing_yes_days` | the counter: (company, asker, act, record type, day of the company): one count over all, and one sum for each measure with its currency or unit. It only grows. It hangs on the four, so signing again on one day starts nothing anew, and signing again in another currency mixes nothing. |
| `standing_yes_asks`, one for each proposal AND authority | lease, tries; **the pairs of operation and key, and the record, that this act may write** (as 0363 keeps `line_keys`); how it ended: done with figure and count, **the day was full**, or **why it waits** |
| `standing_stops` | one row for each company, made with the company's first yes; stopped by whom and when, and by which signature it went on |

- **Program:** a digest over body, trigger, clock, grants and author of the live `workflow_definitions` row. Not the release, the engine, the host or the SDK: an update of ours, or a field on another type, ends nothing. For an app: who made it and where its data goes; its program we cannot see, and the page says so.
- **Contract of the act:** a digest over its line in the catalogue, over the operation, over every named field with every rule, act or part of the design that names it, and for a move over its target stage with everything that names that stage (billing, showing, the work of others). Left out are what only shows (lists, pages and forms inside; an outside view, an outside page and what a role may read are no showing: they decide who sees a record, and count) and names for people, by their keys (`label`, `help`), never "every text": a text that an act writes counts. A later change that gives a field or a stage another meaning ends the yes, and the owner is told which.
- **Named fields.** For `setField` the terms name each field and the signing shows them. A button that makes a record takes no value from the program at all, only the record it is made from; the day it takes one, that field is named here like any other. Judged by what is there, and by no second judge: `aloneActs` and `gateIds` (`app-alone.ts`), `fieldIsWorkedWith` and `linkIsMoreThanAName` (`link-start.ts`); what they do not know yet is added in them, and so for apps too.
  - Never: what decides a tax, a currency or a unit; what shows a record to somebody outside or to a role; the "do not touch" field; a field that another live yes counts by; the stage, which only a move changes.
  - An amount: only as the measure of this very yes. An amount left empty is no figure: a person.
  - A field that something works with (a credit limit, a price, terms of payment): only by name, and the signing says in words what works with it.
- **Two choices at the signing,** both with the careful answer unless the owner picks the other: what does not fit in the day *waits for a person* (or: goes on the next day, in the order it came); what already waits when it is signed *waits for a person* (or: goes too, and the page says how many there are now).
- **One live yes** for (company, asker, act, record type): a unique index. A second signature replaces the first.
- CHECK: figures and limits are whole smallest units and never below zero.

## 3. Functions, and who may run them
| Function | Login | What |
|---|---|---|
| `standing_yes_prepare`, `_stop_all`, `_list`, `_askers`, `_told`, `_why`, and `standing_authority_end` as it is | pages; owners only, asked inside | `_prepare` gives nothing until it is signed; ending and stopping need no signature |
| `standing_yes_never(act, type, terms)` | inner | **the one function that says what this act does to money, stock and rights on this type, from the live design.** Asked by `_prepare`, at the signature and by `take`. Money or stock without a fitting measure, or a right: not signed, not done. |
| decision kinds `standingYes` and `standingYesGoOn` (0092) | verifier | what is signed is the row of the terms, word for word; and to let all go on after a stop is signed the same way, with the list of what starts again |
| `standing_yes_claim(company)` | worker | leases ONE open proposal that a live yes covers, for a minute. A lease never keeps a person from saying yes: it holds no lock, and whoever takes the proposal first has it. After the third lease that nobody ended, it writes the reason itself: nobody is left who holds one. |
| `standing_yes_identity(proposal, lease)` | worker | robot, authority, work `ask:<proposal>`, as 0255 does for `item:`. The same process then enters with the pages' login as that robot; so the lease gets from one login to the other in the request, and both ask it. |
| `standing_yes_row(proposal)` | pages, under such a lease | hands the robot the plan of its one proposal; `workflow_proposal_rows` still tells it nothing |
| `standing_yes_take(proposal, digest)` | pages, under such a lease | what `workflow_take_proposal` is to a person: section 4. `answered_by` becomes the robot. It writes the allowed pairs and the record on its row. |
| `standing_yes_waits(proposal, lease, why)` | worker | writes why it waits, in a transaction of its own |
| `standing_work_leased`: one kind more, `ask:` | inner | the one place 0245 names |
| `standing_step_guard`, `standing_receipt_guard`: also for `ask:` | inner | an audit row or a receipt has to be one of the pairs on the row, each once, and the record that changed has to be the proposal's own, or for a new one be made from it. Nothing is said of "a key derived". Once the act was counted, every further row under that lease is refused. |
| `standing_yes_kept`, deferred on `standing_yes_asks` | inner | at the commit: section 5 |

The door of apps and the workflow itself get **no** new right: they put a row, as now. `workflow_proposal_rows` and `program_ask_rows` still tell a robot nothing; `program_ask_answerable` lets a robot with such a lease through, and nobody else new.

## 4. One act, in one transaction
Locks, in this order: release pointer, policy epoch, holder’s account, authority, stop of the company, run or connection, proposal, then what the act locks, and the day’s counter last: nobody who holds it waits for anything else.
1. Live, not stopped, not past its last day; the holder still an owner with every listed right there; program and contract as signed; the run or the app still stands; the company has a calendar.
2. The record's "do not touch" field is not yes; it is read once run and proposal are held. Nothing that this one fills in is counted by another live yes. The act needs no approval and is not on the list of section 7; `standing_yes_never` has nothing against it. **In slice 2** every move that places or frees a hold, and every new or changed line whose hold follows, is a person's; a quantity that reads the reservations may come with slice 3.
3. What the program sends in are named fields only; another one: a person. Every ask that is required has an answer. An ask without a mark counts as `person`. So: `states`, from the program, within what the signing fixes; a `person` reason only from the signer's own fixed words, told as theirs and of that day; an acknowledgement or a secret never. Anything missing: a person.
4. The act runs, its review worked out in here. `readByAPerson` has no words. An act on a type that another record follows is closed at the signing.
5. The rules over the whole act, then every other check that waits for the commit, are asked now; then `standing_yes_count`, the last function of the act, counts: insert the day's row if there is none, then `UPDATE … WHERE n < most AND figure <= most_one AND sum + figure <= most_day`. No row: everything is undone. Of an amount that is changed the greater of before and after counts.

Anything else than yes undoes all of it, says why in words, and the proposal waits for a person ("340.00 is above 200.00"). What was refused is not tried again under that yes. **A full day is another ending:** it waits for a person, or for the next day where the owner chose that; a person may still take it at any moment. Where nothing had begun (a restart, a lock) it is leased again, three times at most. What was leased when everything was stopped waits and goes on with the rest. What an app asked for ends when it is paused, as before; its yes goes on when it is on again.

**What it sets off.** The act is an ordinary one: other workflows start as from a person's press, and their own standing yes counts for itself, with its own number a day. That number ends a circle; the page names what the act sets off: by the stage it leads to, by the one it takes a record out of, and by the record that a button makes. Each is a part of what was signed.

## 5. The figure is the database's
The application says a figure, shown and compared. The one that is **counted** is read by `standing_yes_kept` from ONE named table for each measure: `field`, the signed amount field of the record that was made or changed; `quantity`, the movements of this transaction in the signed unit; `total`, the open item: what the customer or supplier owes, tax included, and the signing page says so; `receivers`, the receivers queued. Below zero, a credit, another currency or unit, two documents, or a figure other than the one taken: the commit is refused. So a taken-over page server cannot do 5,000.00 and count 5.00. **Nothing after the count.** `SET CONSTRAINTS ALL IMMEDIATE`, which our own commit uses, makes `standing_yes_kept` look early; so when it has looked the row is closed, and the guards refuse whatever is written after it. With `none` on a type that has money fields the signing says "No amount is counted here", and that an order or a draft can lead to money later.

## 6. What a taken-over part could do at worst
- **A company's program or an app:** put proposals. Within a signed yes they are done, up to its numbers a day, on records of that type it may name. Never another act, and never more.
- **The worker:** lease proposals and make them wait. It has no `take`.
- **The page server:** what its login can do today without any standing yes: write rows of a module table for whoever is signed in, and blank the setting by which a row says that it is a robot's. A yes adds one thing: an act that stands as a robot's, for one leased proposal, counted by the database. It cannot sign or widen, let anything go on after a stop, or choose the words that an owner signs: those are the design's. So the pairs, the figure and the day hold for what is written **as the robot**; against a page server that writes without saying so the database holds here no more than it does today.
- **Both together,** and one process holds both logins: it can lease what is open and answer it at once, so within a signed yes nothing waits for the loop. As the robot it gains no act, no field, no record and no number more. It could leave proposals undone, or say a wrong reason for that.

## 7. Never by a standing yes: closed in SQL and in the catalogue
Ruling 6, and from the notes: a repeating bill that goes out unchanged, erasing, publishing a design. In SQL it is a list of what an operation acts on, asked at `_prepare`, at the signature and at `take`: rights, roles, keys, sign-in, design, tax codes and treatments, closed periods, companies, approvals, decisions, standing yeses; and every change of a record that asks a confirmation for its own sake (`updateRecordEffect` with a confirmation, as opening a closed month). A move or a bill asks its confirmation of whoever does it; that one is what a standing yes answers. An entry without `nature` counts as money, stock and a right, and cannot be prepared at all. `disposeOfAsset`, `allowExpiredLot`, `markSent` and `takeBackSent` stay closed too: the last two say for a person what that person did. Only the owner's own words change this list.

## 8. What people see
- **The history:** "Done by the program “…” by itself, under the standing yes that … signed on …: up to … each, … and … a day. This one: … That day so far: … Nobody read this one before it was done. … answers for the standing yes."
- **The signing page** always says: "A limit for one does not stop many small ones; only the sum of the day does.", that anything queued before a stop still goes, the sum of all yeses there are, and "Nobody could say yes to what is above the limit" where `workflow_somebody_may` finds nobody.
- **When the holder goes** (right, seat, account, company) the yes is suspended at once (0245), every owner gets one line in their inbox, and everything waits for people. They read it on every page, in “Programs that need you”.
- **The list** gives, beside each yes: used today, waiting and why, and who could answer above it.
- **What apps did, and far more than usual** (DOOR-2): an app's act by a standing yes stands in "What apps did" with the words above, and counts towards "far more than usual" like what it does alone; "Pause" there stops both. For a workflow the list of standing yeses says the same: today, an ordinary day, and the stop beside it.
- **The assistant** may say in words which yes a program would need. It has no act for it.
- **An old reservation that goes away by itself:** a clock over the records prepares "Call off", and a yes with a number and a last day answers. "Do not touch" is that field. Nothing more.
- **Relatives, not touched:** the bank rule `alone` books in the name of the person whose run it is; the limits of the assistant (0422, 0444) mean yes where nothing is said, here it means no.
- **A firm without company code** pays nothing: the trigger hangs on `standing_yes_asks`, never on journals or receipts, and the loop does one indexed look and stops where no yes lives.

## 9. Slices 3, 3b and 4 wait
"WHO ANSWERS" (`STANDING-YES-1-kernel.md`) comes after slice 2: the one shared function for "who answers for this invocation" with its one new arm, the rights questions, every person column that opens, the locks and the controls. A move that also does steps stays a person's press until there is one general review for both. `settle` for ONE open document (one party, one currency, one payment, whole or a stated part; it records, no bank is told) is the last part of slice 4.

## 10. All acts of the catalogue
"Prepared": built in slice 1, for a person's yes. "Ends by": whose receipt ends the proposal. "Design": what the act does to money and stock hangs on the design of that type; whoever has not looked counts it as yes.

| Acts | Prepared | Whole | Ends by | Measure | Money, stock | Taken back | By a standing yes |
|---|---|---|---|---|---|---|---|
| `move`, `setField` | yes | yes | its own | field, or none | design, and so for rights | the opposite; the old value | slice 2; named fields; not with an approval, with steps, where a hold is placed or freed or a booking may be, or where the move calls the record off |
| `makeRecord` | yes | yes | under the key | field of what it makes | design | archive it | slice 2; named fields; no line whose hold follows |
| archive, restore | yes | yes | its own | none | design | the other of the two | not in these slices |
| an app's new record | yes (0441) | yes | its own | field | design | archive it | not in these slices |
| `makeSlip` | yes | yes | its own | none | no | discard the slip | slice 3 |
| `billLines`, `billTime` | yes | yes | its own | field of the draft | no | archive its lines, then the draft: run, and lines, hours and periods are free again | slice 3 |
| `moveGoods`, `takeStock` | yes, but for made goods, which do more | yes | its own | quantity | both | the slip or document back | slice 3 |
| `issueBill` | yes, plain issue only | yes | its own | total | money | void | slice 4; with a payment applied, a person |
| `turnBack`, `costsWait`, `costsBack` | yes | yes | the operation it runs | total | money | write it again; the other of the two | slice 4 |
| `moveMoney` | yes | yes | a derived key | total | money | turn back | slice 4 |
| `writeOff` | yes | yes | a derived key | total | money | take the note off the invoice, then void it | slice 4 |
| `becomeEquipment`, `backToStock` | yes | yes | a derived key | total | both | the other one, at cost less wear | slice 4 |
| `postBankLine`, `recognizeOverTime`, `reverseRecognized` | yes; about a company | yes | the operation it runs | total | money | undo the match; the other of the two | slice 4: the terms name company and accounts; nothing to bound, not signed |
| `disposeOfAsset` | yes; about a company | yes | the operation it runs | total | money | nothing | **never** |
| `changeLink` | yes | yes | the operation it runs | none | design, and so for rights | its own undo | not in these slices: a link can decide who sees a record and what is billed |
| `fillLines` | yes | yes | the operation it runs | field: what the lines come to | design | its own undo | not in these slices: nothing says in one place what they come to |
| `markSent`, `takeBackSent` | yes | yes | the operation it runs | | no | the other of the two | **never**: code would say for a person what they did |
| `emailPaper`, `sendReminder` | yes | the email is queued whole; it goes later | the operation it runs | receivers | no | cannot be | slice 3b |
| `settle` for one document | slice 4 | yes | a derived key | total | money | take the payment off | slice 4 |
| `handOver`, `return`, `collect`, `endLost`, `moveBooked` | slice 3 | yes | its own | the movement; else the unit and the hours | money no; stock design: a unit that is also stock moves in the same transaction | only the last event of a unit in stock | slice 3 |
| `copyRecord` | no | **no**: its writer opens a transaction of its own | | | design | | |
| `depreciateAssets` | no | **no**: each asset is posted in one of its own | | | money | | |
| `depositReceipts`, `voidDeposit`, `matchBankLines` | no | not run | | | money | | they pick among receipts and lines that a program does not read |
| `dateLot`, `allowExpiredLot`, `holdStock`, `addCode`, `makeCode` | no | yes, but no receipt under the key | | | | each its own undo | `allowExpiredLot`: **never** |
| `moveMade`, `copyDay`, `addLine`, `takeBack`, `carryIn` | no | part of a list or of rows | |  | |  | they stand on what an earlier step made |
| `settle` for several, `orderItems`, `draftNeeds`, `keepExpected`, `takeSpare`, `takeOver` | no | several records together | | sums | |  | a proposal is about one record |
| `giveNumbers`, `prepareDue`, `stopBulkJob` | no | **no: in parts** | |  | |  |  |
| `moveLine`, `correctTime`, `removeTime`, `fillInTime`, `putBreakBack`, `holdTraced`, `releaseStock`, `takeOffCode`, `moveCode`, `forgetChoice`, `matchLine`, `undoMatch`, `takeStatementBack`, `answerRow`, `askRowsNow` | no | yes | |  | |  | a row of a list or a line, no record of its own; later, by a wider proposal |
| `moveToCompany`, `takeMoveBack`, `makeBillThere`, `nameOwnCompany`, `chooseBetweenAccounts`, `postBetweenCompanies`, `reverseBetweenCompanies` | no | yes | |  | |  | **another company** |
| `clockIn`, `clockOut`, `clockInNamed` | no | yes | |  | |  | a person's own clock |
| `approveHours`, `takeHoursBack`, `approveRequest`, `sendBackRequest`, `sayYes`, `sayNo`, `answerAsk`, `stopRun`, `tryAgain`, `answerFailed`, `setClock`, `startNow`, `holdClock`, `giveWorkflow` | no | yes | |  | |  | **an approval, or answering for somebody**; code would answer itself |
| `customerAccess`, `connectApp`, `chooseAppRole`, `newAppKey`, `endAppKeys`, `turnAppOff`, `turnAppOn`, `pauseApp`, `endApp`, `undoAppAct`, `connectRows`, `renewRowsKey`, `endRows`, `rowsKeyGone`, `addAiLimit`, `liftAiLimit` | no | yes | |  | |  | **rights, roles, keys, signing** |
| `closeBooks`, `closeYear`, `reopenBooks`, `setBooksStart`, `putAccount`, `setUpChart`, `setUpStockBooks`, `chooseAssetAccounts`, `nameStatementAccount`, `chooseCosts`, `chooseWear` | no | yes | |  | |  | **opening a closed month**; the rest says how the books are kept |
| `startReconciliation`, `completeReconciliation`, `reopenReconciliation`, `discardReconciliation`, `startFromLines`, `bringInStatement`, `putAssetInService` | no | yes | |  | |  | somebody reads a statement, a file or an invoice |
| `mergeDuplicate` | no | yes | |  | | not once stock moved | **taking history away** |
| `repeat` | no | yes | |  | | stop it | it lets later entries come by themselves |
| `takeActBack` | no | yes | |  | |  | it is itself the undo of another act |
| `send` | no | yes | | receivers | | cannot be | a word to a colleague; a workflow has its own notices |
| `openLabels`, `goTo`, `countLine`, `openCamera`, `ledgerFile` | no | write nothing | |  | |  |  |

About sixteen acts of bookings and of publishing a price have no line in the catalogue: nobody may prepare them, and that stays.
