# STANDING-YES-1: the design, for a fresh reader

For slices 2 to 4, which wait for this read. Nothing here is built unless it says so. The owner's words are in the record. **RULE ZERO:** no act, type, workflow or app is named in the engine; the list and the form are two entries of the shared catalogues (a source, five acts), which a company places itself.

## 1. The idea in one paragraph
Code still only puts a row in `platform.workflow_proposals`. Beside a person, a **standing yes** may answer it: the same engine, the same key for life, the same review worked out again. It rests on `standing_authorities` (0245), which already has a holder with rights of now, a signature, an end and a suspension, and a robot that is never a person. What is new is that such an authority can be about **what one asker prepares** instead of about a schedule.

## 2. Tables (no login reads or writes one; functions only)
| Table | What it holds |
|---|---|
| `standing_authorities`, `standing_robots`: widened | `schedule_id` may be empty, and then `asker` is there (a workflow by its ID, or a connection); a CHECK says exactly one. One robot for the life of an asker in a company. Everything that asks about a schedule today keeps its text. |
| `standing_yes_terms`, one row for each such authority, never changed | asker; **program** (a workflow: `workflow_definition_digest`; an app: who made it and where its data goes); act; record type; **contract** of the act (its catalogue line and its operations, without words); how many a day, at most; currency, most for one, most a day (whole smallest units); which amount it goes by; last day; the yes-or-no field that says "do not touch"; who is told of a failure |
| `standing_yes_days` | authority, day of the company, how many, how much. Only grows. |
| `standing_yes_uses`, one for each proposal, never changed | authority, proposal, figure and count as the database read them, receipt; or why it waits for a person |
| `standing_stops` | company, stopped by whom and when: the one press for all company code |
| `workflow_proposals` | `answered_by` may name the robot only together with a use of this transaction |

## 3. Functions and who may run them
| Function | Login | What |
|---|---|---|
| `standing_yes_prepare`, `_end`, `_stop_all`, `_go_on`, `_list`, `_did` | the pages; owners only, asked inside | write down, end, stop all, let go on, tell. `_prepare` gives nothing until it is signed. |
| kind `standingYes` of the signed decisions (0092): terms and consume | verifier | what is signed is the row of `standing_yes_terms`, word for word, with the count and the sums in it |
| `standing_yes_claim(proposal)` | worker | leases one open proposal that a live yes covers: a lease of one minute, one try, then it waits for a person |
| `standing_yes_take(proposal, digest)` | the pages, only under such a lease | `workflow_take_proposal` for the robot: all of section 4, then the counter |
| `standing_work_leased`: one kind more, `ask:<proposal>` | inner | the one place that 0245 names for this |
| `standing_yes_kept`, a deferred trigger | inner | at the commit: section 5 |

The door of apps and the workflow worker get **no** new right to act: they put a row, as now. The answers are given by a loop in the server of the pages, with the runtime login, as a request of the robot.

## 4. The order of one act, and of the locks
Release pointer, policy epoch, holder's account, authority, stop of the company, run or connection, proposal, the day's counter, then what the act locks. (0394 and 0245 have the first two alike; the new ones stand between.) In one transaction:
1. Live, not stopped, not past its last day; holder still an owner with every listed right in that company; program and contract as signed; the run or the app still stands.
2. The record's "do not touch" field is not yes. The act asks a person for nothing (`asks` empty). It needs no approval. It is not on the list of section 7.
3. The act runs, with its review worked out in here. `readByAPerson` has no words. The review names one figure in the signed currency, or the act has none by its catalogue line.
4. The counter takes one and the figure: `UPDATE … WHERE n < most AND sum + figure <= most`. No row: everything is undone.

Anything else than yes undoes the whole, writes **why** in a transaction of its own, and the proposal waits for a person, who reads that sentence first ("340.00 is above 200.00"). It is not tried again by itself, unless a new yes is signed.

## 5. The figure is the database's
The application says a figure to be shown and compared. The one that is **counted** is read by `standing_yes_kept` from what this transaction wrote: an open item's amount, the debit side of the journal entries, the quantity and value of the movements, the number of receivers, or the amount field of the record that was made or changed. It is compared with the taken figure; another one, two currencies, or more documents than the act said: the commit is refused. So a taken-over page server cannot book 5,000.00 and count 5.00.

## 6. What a taken-over part could do at worst
- **A company's program or an app:** put proposals. Within a signed yes they are done, up to its numbers a day, on records of that type it may name. No more, and never another act.
- **The worker:** lease proposals and so make them wait. It cannot say yes; it has no `take`.
- **The page server:** what it can do for a person signed in today, and for a robot at most what a yes says, counted by the database. It cannot sign, widen, or start a yes again.

## 7. Never by a standing yes: closed in SQL and in the catalogue, both asked
Ruling 6, and from the note: a repeating bill that goes out unchanged, erasing, publishing a design. An entry without `nature` counts as money, stock and a right, and cannot be prepared at all. Only the owner's own words change this list.

## 8. The points of the notes
- **What an act is stands once:** `nature` in its `STEP_CATALOG` entry: `money`, `stock`, `givesRight` (the same words and meaning as `Nature` on SETUP-CHECK-1, `config-contract.ts`), and `whole`, `amount`, `takenBack`. That contract has these three as well. Its `changed` and `takenOff` say how a **block** comes off a design; `takenBack` here says how an **act** is undone, so it is another question.
- **"Do not touch":** no new block. The signing names a yes-or-no field of the type, which the company adds and whose right to edit is its own. The database reads it under the record's lock.
- **An old reservation that goes away by itself:** a clock over the records (START-1) prepares "Call off", and a standing yes with a number and a last day answers. Nothing else is needed.
- **A failure** is told to the person named at the signing, by the list "Failed" (0418) and one line in their inbox.
- **Nobody there to ask:** signing calls `workflow_somebody_may`, as DOOR-2 does, and refuses to be silent: "Nobody could say yes to what is above the limit." The list asks it again at each look. The yes stands **only in the table**: it is of a person and not of the design, so a check of the whole design cannot read it from the design; `_list` gives it what it needs.
- **The bank rule that goes by itself** (`alone`, BANK-RULES-1) could rest on it: asker = the rule, program = its digest. In the way: it books in the name of the person whose run it is, asks the limits of the assistant, and makes and posts in several operations. Not touched.
- **The limits of the assistant** (0422, 0444) cannot: there nothing said means yes, here it means no, and it counts one chat, not a day. They share how an amount is counted (`deedAmount`, whole smallest units, "not known" asks). Not touched.

## 9. For the reader: four questions
1. **The approvals of money and stock name a human.** `open_item_attest_approval`, `ledger_attest_approval`, `inventory_attest_document` and `attest_booking_approval` want `human_id`, and 0245 refuses a robot in both columns. The kernel stays as it is. Proposed: `human_id` is the holder, who signed; `principal_id` may be the robot only where a use of this very transaction stands; the trail and the history keep `approving_human_id` empty and say "by a standing yes". Is that the owner's yes of ruling 5, or does it say that a person confirmed it (ruling 9)?
2. **A move of a company's that also does steps** (hand over, take the parts, issue) is one press in real life. Its review is drawn by the record's page alone. It stays out until there is one general review for both. Right order?
3. **One lease, one try.** A fault that passes (a lock, a restart) also ends with a person. Safe, and sometimes tiresome.
4. **Two counters or one.** A counter for each yes; nothing adds up over several of them. The page of the list shows the sum of all.

## 10. All acts of the catalogue
"Slice 1": may be prepared for a person when that slice is done. "Amount": where the figure comes from; "goes by": the amount field that is signed. Whoever says "a person" stays out of slices 1 to 4.

| Acts | Prepared | Whole | Amount | Taken back | Never by a standing yes, and why |
|---|---|---|---|---|---|
| `move`, `setField` | today | yes | goes by, or none | the opposite move, the old value | a move that needs an approval |
| `makeRecord` | today | yes | goes by, on what it makes | archive it | |
| `issueBill` | slice 1 | yes | its review: the total | void | |
| `billLines`, `billTime`, `makeSlip` | slice 1 | yes | the draft it makes: goes by | archive the draft | |
| `moveGoods`, `takeStock` | slice 1 | yes | quantity; value where the books have it | the slip or document back | |
| `turnBack` | slice 1 | yes | its review | write the journal again | |
| `moveMoney`, `writeOff`, `costsWait`, `costsBack` | slice 1 | yes | its review | turn back; void the note; the other of the two | |
| `becomeEquipment`, `backToStock` | slice 1 | yes | its value | the other of the two | |
| `depositReceipts`, `voidDeposit`, `postBankLine`, `matchBankLines`, `depreciateAssets`, `disposeOfAsset`, `recognizeOverTime`, `reverseRecognized` | slice 1 | yes | its review | its opposite; a disposal is not taken back | `disposeOfAsset`: nothing takes it back |
| `emailPaper`, `sendReminder` | slice 1 | the email is queued whole; it goes later | receivers | cannot be | an address that no record holds |
| `markSent`, `takeBackSent`, `changeLink`, `fillLines`, `copyRecord` | slice 1 | yes | none, or goes by | each its own undo | |
| `dateLot`, `allowExpiredLot`, `holdStock`, `addCode`, `makeCode` | later | yes, but no receipt under the key today | none | each its own undo | `allowExpiredLot`: somebody looks at the goods |
| `handOver`, `return`, `collect`, `endLost`, `moveBooked` | slice 3 | yes | the unit and the hours | each its own undo | question 2 first |
| `moveMade`, `copyDay`, `addLine`, `takeBack`, `carryIn` | no | part of a list or of rows | | | they stand on what an earlier step made |
| `settle`, `orderItems`, `draftNeeds`, `keepExpected`, `takeSpare`, `takeOver` | no | several records together | sums | | a proposal is about one record |
| `giveNumbers`, `prepareDue`, `stopBulkJob` | no | **no: in parts** | | | |
| `moveLine`, `correctTime`, `removeTime`, `fillInTime`, `putBreakBack`, `holdTraced`, `releaseStock`, `takeOffCode`, `moveCode`, `forgetChoice`, `matchLine`, `undoMatch`, `takeStatementBack`, `answerRow`, `askRowsNow` | no | yes | | | a row of a list or a line, no record of its own; later, by a wider proposal |
| `moveToCompany`, `takeMoveBack`, `makeBillThere`, `nameOwnCompany`, `chooseBetweenAccounts`, `postBetweenCompanies`, `reverseBetweenCompanies` | no | yes | | | **another company** |
| `clockIn`, `clockOut`, `clockInNamed` | no | yes | | | a person's own clock |
| `approveHours`, `takeHoursBack`, `approveRequest`, `sendBackRequest`, `sayYes`, `sayNo`, `answerAsk`, `stopRun`, `tryAgain`, `answerFailed`, `setClock`, `startNow`, `holdClock`, `giveWorkflow` | no | yes | | | **an approval, or answering for somebody**; code would answer itself |
| `customerAccess`, `connectApp`, `chooseAppRole`, `newAppKey`, `endAppKeys`, `turnAppOff`, `turnAppOn`, `pauseApp`, `endApp`, `undoAppAct`, `connectRows`, `renewRowsKey`, `endRows`, `rowsKeyGone`, `addAiLimit`, `liftAiLimit` | no | yes | | | **rights, roles, keys, signing** |
| `closeBooks`, `closeYear`, `reopenBooks`, `setBooksStart`, `putAccount`, `setUpChart`, `setUpStockBooks`, `chooseAssetAccounts`, `nameStatementAccount`, `chooseCosts`, `chooseWear` | no | yes | | | **opening a closed month**; the rest says how the books are kept |
| `startReconciliation`, `completeReconciliation`, `reopenReconciliation`, `discardReconciliation`, `startFromLines`, `bringInStatement`, `putAssetInService` | no | yes | | | somebody reads a statement, a file or an invoice |
| `mergeDuplicate` | no | yes | | not once stock moved | **taking history away** |
| `repeat` | no | yes | | stop it | it lets later entries come by themselves |
| `takeActBack` | no | yes | | | it is itself the undo of another act |
| `send` | no | yes | receivers | cannot be | a word to a colleague; a workflow has its own notices |
| `openLabels`, `goTo`, `countLine`, `openCamera`, `ledgerFile` | no | write nothing | | | |
