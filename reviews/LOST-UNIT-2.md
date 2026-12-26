Verdict: ACCEPT
59b1c031896c4bee4d435e2bc4a04df1b5493765
Third, short read, of `git diff d760933ce 59b1c0318`. The two earlier reads stand below. Read only: nothing was run, and the open gates still have to pass.

## Blocking
None.

## Checked
- **Keys before rows.** `keysOfTakeBack` (`press-steps.ts`) finds the stock and the customers of the undone press. The list takes them before its rows on both ways in, plain and with followers. They are read before any key, but `takeBackPlan` reads all of it again afterwards. A key that is new since is only tried, never waited for; if somebody has it, the whole undo is refused in words.
- **One press.** The steps of the undo and their order are as before: void, stock back, booking, unit, added line, all in one commit. Any refusal takes everything back.
- **The rewrite** moves four pieces into functions with the same text. Only a list with an `undoes` step reads or locks more; delivery, exchange, company rules and other lists get empty lists there.
- **Sets.** `inSet` in 0327 is `group_id IS NOT NULL`, exactly what the engine refuses on. It is said in the review before the yes, and again by the undo as its reason. A unit that is not in a set does not get it.
- **`proof-world.ts`** gains an option for a price of one record. Without it every call does what it did.
- **The control** `lu2-coverage-before-the-rows` no longer needs a race. Another connection holds the coverage; without the line the report holds its rows while it waits, and the test fails on exactly that ("could not obtain lock on row").
- The undo is tested the same way, for the stock key and for the customer key. The exchanged unit, the line's own price and the set now have cases.

## Must happen in the gates
- `db/schema.snapshot.json` does not have the new text of `booking_loss_facts` (no `inSet` in it). Generate it again, or the snapshot check is red.

## Filed (no round)
The undo's lock order is still not whole. Both points below end in a refusal or a second try, never in wrong money, stock or bookings.
1. **The loss line comes after its order.** The list locks the pressed line and the ORDER; `takeBackPlan` then locks the added loss line (`removes`). That is a header and then an existing line, which ADR-0094 point 9 forbids. A report of another unit locks all loss lines of the order first and the order after them (`billedLineRecords`). With the same item and place the stock key now keeps the two apart, which is what the new test shows. With two different products on one order it does not: Ann takes back the pump while Ben reports the excavator, and PostgreSQL ends one of them.
2. **The booked unit's diary comes after the unit's row.** The undo locks the unit's row in `takeBackPlan` and reaches its diary only in the booking step. Whoever cancels or changes a later booking of that unit takes the diary first and the row after it. A return of ANOTHER unit of the order does not cross with the undo, nor does Generate.
- One cure for both: let `keysOfTakeBack` also name the unit and the added line. Take the unit's diary where a report takes it, and give the line, invoice, slip and unit to the list's one `lockStepRecords`. Repeat the two-people test with two different products.
- **Correction to the second read:** I wrote that the page sends the undo once more. For an undo that is ended inside `takeBackPlan` it does not: the person reads "Nothing was undone. Somebody else is working on the same records; try again."

---

# Second read, d760933ce (kept as it was)

Verdict: ACCEPT
d760933ce04d06680835847e7984ddea7098b809
Second read, of `git diff 0b8c985c7 d760933ce`: the two repairs and step 3. The first read (REVISE, 0b8c985c7) stands whole below. The branch has since moved to 299996b9b8, two lines of a test's clock only.

Read only: nothing was run. What follows is from the code and the tests' text. The gates are open and this ACCEPT does not stand in for them. All figures are invented.

## Blocking
None.

## B1 and B2 are repaired
- **B1.** `press-steps.ts` l.1312 `stopNamed` asks the presser's own read, in that company, of the invoice type and of every credit and payment type the sentence would name. If one is missing he reads one plain sentence without number, amount or day. Both paths and the payment go through it, and so does "Invoice ... is made void". Tested for each type; control `lu2-numbers-told-to-who-may-read`.
- **B2.** `refuseCredited` counts only a change made by an Issue of that credit type after the press (`issuesOf`, l.1516). Issue and use in one press goes through the same Issue, so it counts. The test gives 100.00 before the loss, uses it afterwards and the undo goes through; 50.00 given after the loss still stops it by name.

## Step 3, by reading
1. **Only that unit.** Booking, day, unit and stock are found from the pressed line. The order gets only the added line, its slip, its bill and its charges. The compiler refuses any other step on the record above (`linked-step.ts`, `reachesRecordAbove`).
2. **Money.** The order's Generate bills each line's time once, and the lost line's stage is billed too. Test: 270.00 + 180.00 + 9,400.00 on one invoice, then 360.00 alone for the unit that goes on. After an undo the void sets the other unit's 180.00 free and it is billed once more, once.
3. **Two units.** One after the other, with the first taken back alone: 270.00 + 9,400.00 of the other stay. At the same moment, beside a Generate: each once.
4. **Followers.** Only the lost unit's planned visit is called off and taken up again; one that has started is left and named.
5. **Rights.** Each step on the order goes through its ordinary button with the person's own right, own-records rule and receipt. Roles are told only to who holds the press's right.
6. **Locks for the report.** Keys, coverage of the order and then of its lines by ID, diaries, rows with every line before its order. The coverage order is the one Generate takes, and Generate takes none of the turn keys, so report and Generate do not cross.
7. **General and closed.** `above` is a word of its own in the change, closed in SQL and in the program. A design approved before cannot hold such a step (it was refused), so its bytes and reader floor stay.

## Filed (no round); the first is best done now, while the gates are open
- **The undo takes its keys after its rows.** The undo's list locks the line and its ORDER first; only then does `takeBackPlan` ask for the stock key (l.1133) and the customer's key (l.1136). A report takes the stock key first and the order later. With one unit per order the two could not meet. With several they can: Ann takes back the loss of unit 1 while Ben reports unit 2 of the same order, same item and place. Each waits for the other and PostgreSQL ends one after about a second. It rolls back whole and the page sends it once more, so no money or stock is wrong; at worst somebody reads "try again". Cure: read what the undone press took and take the stock and customer keys where the list opens, before the rows. Add that pair to the two-people test. The record's "PostgreSQL ends nobody" holds only for reports beside a Generate.
- **A unit booked in a set.** A loss of it can be reported, but the engine refuses to take it back (0327 l.273 and l.596, `booking.groupOperationRequired`). This was so in 1B. Say it before the yes, or allow it; there is no test.
- **Not covered by a test on a line:** a unit exchanged on its line and then lost, and a line with a price of its own. The code asks by the pressed line in both cases, so I expect them right. One case each is cheap.
- **The control `lu2-coverage-before-the-rows` depends on a race.** In that test's company every press also opens through the followers' door, which takes the coverage by itself (`lockFollows`). With the line removed only the reviews can still cross. Hold one side at a barrier, or use a company without followers, and check that it is red every time.
- **An unknown cost** is now refused only in a list that adds a line (`semantic-operation-gateway.ts` l.4949), not in one that ends a booking and takes a line typed by hand. The record says "every list with the new steps".
- **The undo of one unit voids an invoice that may carry the rent of others.** That rent becomes due again and is found by Generate, but the page does not say so. One sentence would do.
- **Issue with application.** `issuesOf` leaves out the older `openItem.issueApply/v1`. No Customize form makes one for a credit today.

## At the join, new since the first read
- BATCH-275 merges with no conflict in packages, apps or migrations, but the two `floorOf` in `billing/quote.ts` are still there, and rungs 240 and 241 are now taken there too (`RECORDS_APART`, `GOODS_MARK`; it goes up to 245). Give the loss and the press two new rungs.
- EXCHANGE-ASKS-1 still conflicts in `booking-task.ts`, `booking-binding-schema.ts`, `staff-review-kinds.ts`; MOVE-IN-BOOKS-1 in `module-runtime-interpreter.ts`, `staff-review-kinds.ts`. SELL-HOME-1 and START-UNDO-1 have none in the code.
- `staff_member_closed_part` now has nine rows of this branch, `above` among them.
- Run `lost-of-several` on every join, also with a started day and a calendar month, and with START-UNDO-1's button on the line.

---

# First read, 0b8c985c7 (kept as it was)

Verdict: REVISE
0b8c985c774c83cefddcf0658f6e7f0f5a824314
Step 3 (one unit of several, a line that acts on its record) is not in this read. The branch has since moved to 0f1d472266 with it; that is a second read. The diff to that commit does not touch either blocking place.

Read only: nothing was run (no test, build or CI). What follows is from the code. Base 610cd3762, join 8c302d9d28, repairs 507baa6eb, aba67aa4d, d1338cc3d, 33178b4c0, 0b8c985c7. All figures are invented.

## Blocking

### B1. The undo's refusal tells invoice and credit numbers, amounts and days to a person who may not read them
`packages/postgres-provider/src/press-steps.ts`, `refuseUsed` (from l.1296) and `refuseCredited` (from l.1395), called at l.1146-1147 of `takeBackPlan`; reached from `#takeBack` in `packages/runtime/src/semantic-operation-gateway.ts` (about l.5338) before any button of the undo, and so before any of their rights, is asked. The cells are read under the module's own role. The sentence becomes a `StepNothingToPost`, which `apps/web/src/step-actions.ts` l.95 prints as it is.
- Scenario: a loss was reported and invoiced at 11,825.00. The bookkeeper then credits 100.00 of the rent. A yard worker holds the right of "Undo report lost", but no right to read invoices or credits, and opens the undo. He reads "Invoice INV-7 cannot be made void: credit CR-2 takes back CAD 100.00 of 8 to 14 June". The other path tells him "credit CR-2 gave back CAD 100.00 of invoice INV-5" with its days, and a payment's number is told the same way.
- Numbers were told in 1B already; the amounts and days are new in aba67aa4d. Everywhere else in this branch the same facts are hidden: Generate's words have a plain form for who may not read the type, and the history says "a record you cannot open".
- Cure: before the sentence is built, ask that person's own read, in that company, of the invoice type and of each credit or payment type (`readableRecordTypes`, `packages/runtime/src/press-notes.ts` l.29). Who may not read one gets a plain sentence without number, amount or day, for example "What this action billed was used or credited since. Ask somebody who may read invoices and credits." Test both paths, and a payment, with a person who has the undo's right and lacks those reads; add one permission control.

### B2. A credit given before the loss blocks the undo once anybody touches it afterwards
`press-steps.ts`, `refuseCredited`: a credit counts as "since then" when ANY change of its record is later than the press (`recorded_at>$5` on `trust_business_change_documents`), not when the credit was issued later. Applying a credit writes such a change on the credit (`open-item-capability-executor.ts` l.1243 and l.4249-4431: new applied amount, balance and stage). The test covers only a credit issued after the press.
- Scenario: INV-5 bills a week, 700.00. CR-1 gives back 100.00 of it on Monday. On Tuesday the unit is reported lost. On Wednesday the bookkeeper uses CR-1 on INV-5, or on any other invoice. On Thursday the unit is found and the report is taken back. It is refused: "since then credit CR-1 gave back CAD 100.00 ... Void credit CR-1 first." That is untrue: the 100.00 was given back before the loss, and the undo would restore exactly that state. Whoever follows the advice must release and void a right credit, and the customer owes 100.00 too much again.
- The condition came with 1B and was missed in that read.
- Cure: compare the moment the credit took the line back. `platform.open_item_credited_claims.credited_at` (0262) holds it per credit line; if the runtime may not read that table, use the change that moved the credit out of draft. Test: a credit before the loss, applied after it, and the undo goes through to the cent; a credit issued after the loss still refuses.

## Checked and found right, by reading
1. Migration 0327: every restated function was compared by script with its last text on the base (0293, 0254, 0292, 0325). Only the loss's own lines are added. `search_path`, owner checks, revokes and grants stand; the new functions are bound to the trusted tenant and environment. Against both parents, the join lost no line of batches 264 to 274.
2. Numbers: the number comes from the hand-over's own record, not from the unit's present name. The issue and the return must carry the same number, and a lot works too. A number that is unknown is refused by name. One that moved since is stopped at commit.
3. Money: too much billed is named with invoice, days and amount and never netted; tax follows the line's own setting; the undo's entries are the opposite ones to the cent; a double press reads one answer.
4. Bookings: a completed booking counts like the others, later bookings are named by the reader's right, and a lost unit no longer holds stock.
5. Other rights: missing costs, missing roles, the history's numbers and names of other records follow the reader.
6. Lock order (stock, counterparty, records) and the second read under the locks are in place; a stale review is refused.
7. The new parts are closed in the real sign-in, in SQL and in the program.
8. No industry word found in the general code. 9. Each repair has a test of its own, except the cases in B1 and B2. That each is red without its repair was not run and is not confirmed here.

## Filed (no round)
- A 0.00 line stands on the invoice only when the same press drafted charges (`docgen-bill.ts` l.1787-1791). With the rent already billed up to the loss and another line billed, the review says "is charged at 0.00" but that line is left off. No money is wrong. Decide after the loop whether any other line stands.
- Two places know only the loss: `press-history.ts` tells "done with it" only for lists with `endLost` or `takeBack`, and an unknown cost is refused only in a list with `endLost`. Any list of steps has both needs.
- A number moved elsewhere since: the review says it is not in stock and nothing is taken, then the yes is refused. Safe; the review could say so first.
- `roles_holding` does not leave out excluded roles or look at a right limited to one resource, so a named role may not help.
- 33178b4c0 removes one control, `loser-at-the-invoice` of LEDGER-ENTRIES-1. It guards a wording, not a sum; the test itself stays. Say so in the record.

## To run and keep at the join
Compared by `git merge-tree` and by reading only.
- All five branches have a 0327 of their own and restate `staff_member_closed_part`. The loss's migration takes the next free number after them, and the last text must hold the rows of all. Reader rungs 240 and 241 must still be free. Generate schema snapshot, test lists and CI lists again; do not merge them by hand.
- BATCH-275: `packages/domain/src/billing/quote.ts` merges WITHOUT a conflict but declares `floorOf` twice (merged l.828 and l.861), and the second one uses `rating`, which is no longer in scope there. Make one: 275's `term ?? calendar`, with the loss's `noMinimum` and `durationEnd`. In `billing-generate.ts` keep `declaredPlan`, the rhythm and the started days beside the loss's words. Run a loss with a started day, a calendar month, a closing day, a minimum term and rent in advance. With 0333 ("bill it again" after a credit): run the undo when a credited line was freed and billed again, and what is said to be billed too far.
- EXCHANGE-ASKS-1: its 0328 restates `booking_fulfil`, `booking_owner_live` and `booking_linked_state`. Whichever comes later must hold both texts. Run: a unit exchanged and then lost leaves with the second number, and the undo brings back that one; the exchange's questions are not asked at a loss.
- MOVE-IN-BOOKS-1: conflicts in `module-runtime-interpreter.ts` and `staff-review-kinds.ts`; keep its `staff_part_waits`. Run: a unit moved between places and then lost leaves from where it stands, and returns there with the same sums.
- SELL-HOME-1: run a sold unit that is reported lost, and a lost unit that somebody wants to sell; each is refused in words and the stock leaves once.
- START-UNDO-1: run its undo beside "Take back": one press is never undone twice, by either button or by two people at once.
- On every join: the lost-unit files (plain, bare, dates, ahead, taxed, numbers, pages, told), several units on one order, credits, step posting locks, and the real sign-in's closed parts.
