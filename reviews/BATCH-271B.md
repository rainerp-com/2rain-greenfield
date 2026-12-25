Verdict: ACCEPT
b675e11f1ca3d0918a6ee1f6e5387a3c73cb7e5e

# Round 2: the repairs of part B on packet/FIX-271

Read: only the difference from `081c3616a` to `b675e11f1` (newer than the `ce94e0a0e` I was sent), and in it only the points of part B. By reading; no test was run by me. No product defect, and no repair made anything of part B weaker.

**1. The first stage: repaired.**
- `isCalledOff` takes the first stage and never calls it cancelled while an action leads on from it. The press, Issue, the time button, the total, the moves of billed work and the raised records all give it. The database (0308) and the code read it from the same place, the default of the stage column, and say the same for every stage.
- Billed twice: no. A call at New stays the one that was made; a press again is refused, and a dropped call cannot come back beside it.
- Never billed, or newly refused: no. A record at New is billed and its draft can be issued, also by a button that names no stages.
- Not weaker: "Call off" back to New is still refused while an issued bill stands, because that asks the mark on the action itself. A dropped record with a way back still makes room and still bills nothing.
- A page does not know the first stage. For a cancelled stage without the mark Blocked that can be brought back, it no longer says why nothing is billed; the press refuses with the reason.

**2. The recorded opening-bills change: repaired.** One without a due date goes through the old code alone: no field added, nothing asked. The form and the assistant both write a date or `new`. Its unit test has a type that already holds "Due date" and one with a field that must be filled in.

**3. Opening bills with the payment run and the cash flow: done.** 450.00 brought in moves no cash; paid in a run, payable is 0.00, the bank -450.00, opening balances stay 450.00, and the cash flow shows -450.00 under suppliers.

**4. The note on a draft whose section moved: right.** 1,400.00 stand on the draft, 400.00 of them for the other section, "that do not all belong together with" it. The move of that comparison into `sharesTogether` left the choice of the shared draft as it was.

**5. "Billed so far" beside the page's panel: NOT done yet.** `test/postgres/batch-271-sections.test.ts:97` and `:116` only print both figures; nothing compares them. I still find the product right by reading: both use `storedInvoiceLinesSql`.

## Filed
- Point 5: put asserts in place of the two `console.log`: South 800.00 and North nothing after the first bill; South 2,000.00 and East 500.00 after the second; total equal to panel each time. The record already says this test exists.
- The record still holds `@@RAN@@`.
- A first stage that is itself marked Blocked, with only a cancelling action back to it: the page hides the bill button, the press would bill. No design here has it.
- All 388 controls on files this difference changes match their text exactly once.

---

# Round 1, at 3be53e63a52945ccfb2e8e2a5f18c34a06e1ad9c: ACCEPT

# BATCH-271, join review part B: billing, prices, the books, papers

Read: `081c3616abb28850d4ae8b5df964b835e747ce3f` ("all pieces joined") against its base `da6cd62e3` (BATCH-270). Two commits came after it, `302de7250` and `3be53e63a`: each has a message and no change (all three trees are `9718f0a14`). The last SHA read is `3be53e63a`. Its message says that part A holds point 1 below for blocking; I had written and published this review before I saw that, and have not read part A. My reason for "smaller" stands in the point; the repair is the same. By reading only: no test and no control was run by me, and CI was not looked at. The record itself says its PostgreSQL files, unit list and architecture suite were still running.

## Blocking
None.

## Smaller. Points 1 and 2 should be repaired in this batch, before the merge

**1. "Cancelled" forgets the first stage, so a button that makes a record once makes it twice.**
`packages/canonical-model/src/bill-stages.ts:31` (`isCalledOff`), used by `packages/runtime/src/bill-stages.ts:87, 105, 119`, `packages/canonical-model/src/made-totals.ts:190`, `billed-moves.ts:72`, and the same rule in `db/migrations/0308_raised_over.sql` (`ended`).
The join did this for the raised records: SECTIONS-ONE-BILL-1 asked `isCancelledEnd` there (a stage with a way on was never cancelled); the ruling "one rule" put `isCalledOff` in its place. That rule calls a stage cancelled when every action INTO it cancels. If the only action back into the first stage is such a one, every brand-new record is "cancelled".
Example, with the design of this batch's own `test/postgres/clock-over.test.ts:75-80`: a Call starts at New; "Plan" goes to Planned; "Call off" goes from Planned back to New and is marked as cancelling. A repair has a button "Make call", once.
- Press: call 1, at New. Press again: before this batch nothing is made. Now New counts as cancelled, the database lets call 1 go, and call 2 is made. A press for all linked records makes every one of them again.
- The total "calls made" says 0 while calls stand at New.
- A bill button that names no stages refuses a new record as cancelled. 2 h at 90.00 clocked at New (LOOSE-ENDS-271 allows that clock) are not billed until somebody plans the call: 180.00 later, not lost.
What limits it: once one of the two is planned, the other cannot be (`docgen_restore_raised` refuses), so nothing is billed twice. No design shipped here has such a mark. That is why it does not block.
LOOSE-ENDS-271 has the answer already: "The first stage never is" (`clock-stages.ts`, `stageIsOver`).
Smallest repair: `isCalledOff` takes the first stage and never calls it cancelled when an action leads on from it; where it is not known, the stage also needs the mark Blocked, as in `stageIsOver`. In 0308 take the first stage from the default of the stage column, as the clock does. One test (press twice at New: one call), one control.

**2. MOVE-IN-1: a recorded `declareOpenItemCarryIn` is applied in another way than before.**
`packages/customization/src/apply/opening-bills.ts:127-190`. A change that says nothing of a due date was applied as it stood. Now it adds a field "Due date", or is refused (a field that must be filled in; "already has a field called Due date"). A company with such a recorded change no longer gets its recorded bytes and can save nothing more in Customize.
The record leaves this open and gives a wrong reason: "The assistant could draft it before". It could not. In the base the kind is in `DRAFTER_EXCEPTIONS` (`ai-draft-kinds.ts:685`) and no form in `apps/web/src` names it; only a typed change through the service could hold one. So I count it as smaller.
Smallest repair, as the record proposes: a change that says nothing of a due date is applied exactly as before; the form and the assistant always say it (a chosen date, or "new"). And correct that sentence in the record.

**3. A joined test the notes ask for is not there: MADE-PLAN-1 with DROP-SHIP-1.** The notes (line 61) want a line delivered directly: 40.00 planned, 40.00 used, once. No cost-plan or made-plan test has a direct line. By reading it is right: `cost_plan_keep` (0315) plans every stocked line; "used" is the issue movement less its return, one of each for a delivery and its undo; the arrival is no part of it, and the bill goes to an account that is not a cost. Add the case to `cost-plan.test.ts`.

**4. The other one the notes ask for: the total "billed so far" beside the page's own panel, for a section.** Both read `storedInvoiceLinesSql`, so they agree by reading. `made-totals-credited.test.ts` covers one record with one share, not a shared bill or a moved section. Two more asserts in `batch-271-sections.test.ts` do it.

**5. A section moved while its share stands on a draft that is not issued.** `docgen-bill.ts`, about line 2055: the record's own draft comes before the job it belongs to. Example: South 2,000.00, 40 % (800.00) on job A's draft, not issued; South is moved to job B; press up to 100 %: 2,000.00 stand on job A's draft, and the note says it bills records "that belong together", which is no longer so. The amounts are right, each once. Repair: when the draft also holds another record's shares and is not that of the job above now, take the lines off and join the right one. Or name it in the record. The joined test only moves after Issue.

**6. No test crosses opening bills with the payment run or the cash flow.** By reading they tie (below). Cheap to add: an opening supplier bill of 450.00 paid in a run: payable 0.00, bank -450.00, cash flow "Suppliers and costs owed" -450.00, opening balances unchanged.

## A job with three sections, by hand
Job J, CAD. North 1,000.00, South 2,000.00, West 500.00; an extra of 300.00, declined; East 700.00, moved later.

| Step | What the code does | Draft or bill |
|---|---|---|
| North 40 %, South 50 %, West 100 % | three presses, one draft under one key for J | 400 + 1,000 + 500 = 1,900.00 |
| South's work is cancelled, then Issue | refused, South is named; nothing is issued | 1,900.00 |
| Press on South | `pressStop` refuses South by name and takes its line off; the others stay | 900.00 |
| Issue | bill 1 | 900.00 |
| The extra, declined | not billed, its stage is said | 0.00 |
| Cancel West | refused by the number of bill 1 | |
| South is brought back, 50 % | a new draft for J | 1,000.00 |
| North up to 100 % | the rest joins it | 600.00, together 1,600.00 |
| Issue, then Void bill 1 | refused: a later share of North stands on bill 2; bill 2 goes first | |
| Close J | asks why South's 1,000.00 never will be billed | |
| East: 40 % on J (280.00), issued, moved to job K, 100 % | the bill now holds K; the rest stands on K's draft | 420.00 |

Billed for J without East: 900 + 1,600 = 2,500.00 = North 1,000 + West 500 + half of South 1,000. Nothing twice, nothing forgotten.

## What I checked and found right
- **Sections and standing bills.** One function, `belongingLinks` (`record-above.ts`), says what belongs together, upwards for the shared draft and downwards for the bills that hold a record. A customer never holds; a rule content with none (two jobs for one machine) does not join. `pressStop` is asked in every press, also for time; each press bills one section, so one that is refused stops no other.
- **One rule for cancelled:** the pages, the total and 0308 give the same answer (point 1 is the same gap in all). A step that was recorded keeps `isCancelledEnd` at compile.
- **`storedInvoiceLinesSql`** serves the panel, the margin and the total; a record's lines and its clocked time are both found.
- **Clock, rent, delivery, ordered cost.** The stop of an agreed price and "cannot be approved again" stand in the right order in `docgen-time.ts`. Rent is not drawn into a shared draft, which joins only drafts of shares. A delivery costs its job once (80.00). Ordered cost is in neither cost nor margin (9.00). Both new drafts say `amountField`; `amount` is still the object of an approval.
- **`open-item-capability-executor.ts`** has both: `carryIn` with its own cleaned number, and in Void `laterSharesStand` before any line is let go.
- **The books.** Opening bills stand against opening balances and touch no cash. The cash flow reads the money accounts, a voided payment is taken off where it stood, and a delivery touches no cash. A repeating journal only makes drafts, on a press. A payment run rehearses, compares what was read and pays after the yes; nothing goes to a bank.
- **SQL functions stated again:** `ledger_entry_planned` (0311) holds the supplier payment of 0310 and the delivery; `staff_member_closed_part` (0316) every row of 0305 and 0313; `staff_part_waits` (0311) that of 0303 and one row more. `time_still_due`, `time_stage_allows` and `require_record_archivable` (0307) differ only by their own arms. No guard is lost.
- **Periods and locks.** Closed books, the start of the books and the seal are asked by opening stock and repeating journals. The run takes all supplier keys in one order, then the records, as a payment does; the key of a shared draft is taken in the same sorted turn as the others.
- **Joined tests:** they say what they claim, with amounts: 800.00 and 1,700.00; 60.00 and 100.00; six races of made again and brought back; a run of 125.00 beside two deliveries of 80.00; 9.00; 342.00, 80.00 and 92.00. Missing: points 3 and 4.
- **Controls:** 2,302 entries (those of the pieces, and every older one on a changed file) were compared with the joined tree: each original text stands exactly once in its file. No name is used twice.
- **Others unchanged:** company B's release pins stay; only the digests of its Customize words and offers moved. No file that prints a paper is changed, so old papers keep their bytes.

## What the second join (BATCH-272, tax) must watch here
1. **A bill of several sections with tax rules and proofs.** Tax and proof belong to the whole draft, but the press of one section adds or takes off only its lines: work out tax and proof again after each press and before Issue. Test: 400.00 + 1,000.00 + 500.00, South taken off, tax on 900.00 only. `billProofs` stays after `#byTaxRules`.
2. **A share of a taxed line.** Tax on the share, not on the whole line. The last share takes the rest of the price; say how its tax is rounded, so that 40 % and 60 % give the tax of 100 % or the difference is named. "Rest not billed" and "billed so far" stay before tax.
3. **The Void check.** `laterSharesStand` stays before lines are let go and before any tax or proof is taken back; a refused Void leaves the tax report as it was. `carryIn` and the tax plan both live in `open-item-capability-executor.ts`: keep both.
4. **Opening bills beside the tax report.** They hold no tax and are no sale: not in the report, neither as taxed nor as "no tax"; their Void (`openItem.carryInVoid`) neither. No tax rule may be asked for them. Test 1,500.00 brought in, report unchanged.
5. **Income over months.** `staff_part_waits` starts from the text in 0311 and gets the row for `recognizeOverTime`; keep `directDelivery`. The margin reads what was billed before tax: say whether that is billed or already earned. A share over months: a later share must not start the months of the first again.
6. **`ledger_entry_planned`:** start from 0311. The supplier payment must have exactly two lines; a tax line on it would be refused.
7. If point 1 above is repaired, 272 takes that text of `isCalledOff` and 0308.
