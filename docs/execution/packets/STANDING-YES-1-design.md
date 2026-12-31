# STANDING-YES-1: the design, for a fresh reader (second reading)

For slices 2 to 4. Slice 1 is built; nothing else here is, unless it says so. The owner's words are in the record. **RULE ZERO:** no act, type, workflow or app is named in the engine; the list and the form are two entries of the shared catalogues, which a company places itself.

**What changed since the first reading** (musts and rulings by number):
- 1, 2, 3: the sentence "the kernel stays as it is" was wrong and is gone. Slices 3 and 4 wait for a page of their own, "WHO ANSWERS"; section 9 says what it will hold. No code of them before that read.
- 4: emails leave slice 3 and become 3b, on the owner's word alone. Preparing one for a person's yes stays.
- 5: each ask of an act has one mark, `states` or `person` (section 4).
- 6: both guards of 0255 for `ask:`, tied to the act and the proposal (section 3).
- 7: the program has a digest of its own, and the act has another (section 2).
- 8: no negative figure and no credit; one live yes for the four; the day hangs on those four; one measure for each act; a quantity with its unit and receivers in the terms (sections 2 and 5).
- 9: the table says whose receipt ends a proposal; `issueBill` only plain.
- The table: archive, restore and a new record have their line; `settle` comes in; what is not whole left (`copyRecord`, `depreciateAssets`: run, and so); moved goods and slips do have a review of their own; acts of a company say so.
- All SHOULDS: sections 3 to 8.

## 1. The idea in one paragraph
Code only puts a row in `platform.workflow_proposals`. Beside a person, a **standing yes** may answer it: the same act, the same key for life, the same review worked out again. It rests on `standing_authorities` (0245): a holder with rights of now, a signature, an end and a suspension, and a robot that is never a person. New is that such an authority can be about **what one asker prepares** instead of about a schedule.

## 2. Tables (no login reads or writes one; functions only)
| Table | What it holds |
|---|---|
| `standing_robots`, `standing_authorities`: widened | `schedule_id` may be empty, and then `asker` is there; a CHECK says exactly one. One robot for the life of an asker in a company. What asks about a schedule keeps its text. |
| `standing_yes_terms`, one row for each such authority, never changed | company; asker (a workflow by its ID, or a connection); act; record type; how many a day; the **measure** (`none`, `field`, `quantity`, `receivers`, `total`) with its currency or unit, most for one, most a day; last day; the yes-or-no field that says "do not touch"; what the signer fixes: answers and, for a `person` reason, words of their own; who is told of a failure; **program** and **contract** |
| `standing_yes_days` | the counter: (company, asker, act, record type, day of the company), how many, how much. It only grows. It hangs on the four, so signing again on one day starts nothing anew. |
| `standing_yes_asks`, one for each proposal it looked at | authority, lease, tries, and how it ended: done with figure and count, or **why it waits** |
| `standing_stops` | one row for each company, made with the company's first yes; stopped by whom and when |

- **Program:** a digest over body, trigger, clock, grants and author of the live `workflow_definitions` row. Not the release, the engine, the host or the SDK: an update of ours, or a field on another type, ends nothing. For an app: who made it and where its data goes; its program we cannot see, and the page says so.
- **Contract of the act:** a digest over its line in the catalogue and over the operations of that act for that record type, words left out. A move that begins to post ends the yes.
- **One live yes** for (company, asker, act, record type): a unique index. A second signature replaces the first.
- CHECK: figures and limits are whole smallest units and never below zero.

## 3. Functions, and who may run them
| Function | Login | What |
|---|---|---|
| `standing_yes_prepare`, `_end`, `_stop_all`, `_go_on`, `_list`, `_did` | pages; owners only, asked inside | `_prepare` gives nothing until it is signed |
| decision kind `standingYes` (0092) | verifier | what is signed is the row of the terms, word for word |
| `standing_yes_claim(company)` | worker | leases ONE open proposal that a live yes covers, for a minute. A lease never keeps a person from saying yes: it holds no lock, and whoever takes the proposal first has it. |
| `standing_yes_identity(proposal, lease)` | worker | robot, authority, work `ask:<proposal>`, as 0255 does for `item:`. The same process then enters with the pages' login as that robot; so the lease gets from one login to the other in the request, and both ask it. |
| `standing_yes_take(proposal, digest)` | pages, under such a lease | what `workflow_take_proposal` is to a person: section 4 |
| `standing_yes_waits(proposal, lease, why)` | worker | writes why it waits, in a transaction of its own |
| `standing_work_leased`: one kind more, `ask:` | inner | the one place 0245 names |
| `standing_step_guard`, `standing_receipt_guard`: also for `ask:` | inner | the audit row carries the proposal's act or an operation of its signed list; the receipt the proposal's key, or a key derived from it. One lease is one act. |
| `standing_yes_kept`, deferred on `standing_yes_asks` | inner | at the commit: section 5 |

The door of apps and the workflow itself get **no** new right: they put a row, as now. `workflow_proposal_rows` and `program_ask_rows` still tell a robot nothing; `program_ask_answerable` lets a robot with such a lease through, and nobody else new.

## 4. One act, in one transaction
Locks, in this order: release pointer, policy epoch, holder's account, authority, stop of the company, run or connection, proposal, the day's counter, then what the act locks.
1. Live, not stopped, not past its last day; the holder still an owner with every listed right there; program and contract as signed; the run or the app still stands; the company has a calendar.
2. The record's "do not touch" field is not yes. The act needs no approval and is not on the list of section 7.
3. Every ask that is required has an answer: `states`, from the program, within what the signing fixes; a `person` reason only from the signer's own fixed words, told as theirs and of that day; an acknowledgement or a secret never. Anything missing: a person.
4. The act runs, its review worked out in here. `readByAPerson` has no words. Following records whose operations are not listed: a person.
5. The counter: insert the day's row if there is none, then `UPDATE … WHERE n < most AND figure <= most_one AND sum + figure <= most_day`. No row: everything is undone.

Anything else than yes undoes all of it, says why in words, and the proposal waits for a person ("340.00 is above 200.00"). What was tried and refused is not tried again unless a new yes is signed. Where nothing had begun (a restart, a lock) it is leased again, three times at most.

**What it sets off.** The act is an ordinary one: other workflows start as from a person's press, and their own standing yes counts for itself, with its own number a day. That number ends a circle; the page names what the act sets off.

## 5. The figure is the database's
The application says a figure, shown and compared. The one that is **counted** is read by `standing_yes_kept` from ONE named table for each measure: `field`, the signed amount field of the record that was made or changed; `quantity`, the movements of this transaction in the signed unit; `total`, the open item: what the customer or supplier owes, tax included, and the signing page says so; `receivers`, the receivers queued. Below zero, a credit, another currency or unit, two documents, or a figure other than the one taken: the commit is refused. So a taken-over page server cannot do 5,000.00 and count 5.00. With `none` on a type that has money fields the signing says "No amount is counted here", and that an order or a draft can lead to money later.

## 6. What a taken-over part could do at worst
- **A company's program or an app:** put proposals. Within a signed yes they are done, up to its numbers a day, on records of that type it may name. Never another act, and never more.
- **The worker:** lease proposals and make them wait. It has no `take`.
- **The page server:** what it can do today for a person signed in; for a robot, one act for one leased proposal, counted by the database. It cannot sign, widen or start a yes again.

## 7. Never by a standing yes: closed in SQL and in the catalogue
Ruling 6, and from the notes: a repeating bill that goes out unchanged, erasing, publishing a design. In SQL it is a list of what an operation acts on, asked at `_prepare`, at the signature and at `take`: rights, roles, keys, sign-in, design, tax codes and treatments, closed periods, companies, approvals, decisions, standing yeses; and every operation that a person has to confirm for its own sake. An entry without `nature` counts as money, stock and a right, and cannot be prepared at all. `disposeOfAsset` and `allowExpiredLot` stay closed too. Only the owner's own words change this list.

## 8. What people see
- **The history:** "Done by the program “…” by itself, under the standing yes that … signed on …: up to … each, … and … a day. This one: … That day so far: … Nobody read this one before it was done. … answers for the standing yes."
- **The signing page** always says: "A limit for one does not stop many small ones; only the sum of the day does.", that anything queued before a stop still goes, the sum of all yeses there are, and "Nobody could say yes to what is above the limit" where `workflow_somebody_may` finds nobody.
- **When the holder goes** (right, seat, account, company) the yes is suspended at once (0245), every owner gets one line in their inbox, and everything waits for people. A failure is told to the person named.
- **The list** gives, beside each yes: used today, waiting and why, and who could answer above it.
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
| `move`, `setField` | yes | yes | its own | field, or none | design | the opposite; the old value | slice 2; not with an approval or with steps |
| `makeRecord` | yes | yes | under the key | field of what it makes | design | archive it | slice 2 |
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
| `markSent`, `takeBackSent`, `changeLink`, `fillLines` | yes | yes | the operation it runs | none | no; `changeLink` design | each its own undo | slice 3 |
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
