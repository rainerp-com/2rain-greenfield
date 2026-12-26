# SMALL-GAPS-271 — Five small gaps of general blocks

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/SMALL-GAPS-271` from `origin/packet/BATCH-270` b07ff7aaa. PROOF-2 list: REPAIR S20, S3, S33 and MAKE 22, 41, 12. No question for the owner. No new right, role, ledger role, account or tax rule. All names and amounts are invented.

## What a company can do now
**1. A list cut by a linked record (S20).** In a saved view an owner ticks stages or choices of the record a row links to, and "only" or "leave out". The page, the number on the tab, the card on Today and the CSV ask one and the same condition (`linked-view-filter.ts`, `linkedFilterPredicate`). 3 open tasks, one of a Draft job: 2; the job is opened: 3; back to Draft: 2. A hire firm keeps the deliveries of monthly hires: 1 of 4. The approver reads what is left out, that a row without a link stays or goes, and who cannot open the view.
**2. "At least one of these fields" (S3).** Customize offers it as a form, for 2 to 12 fields; the assistant can propose it. The compiler tries more example records only when its first ones prove nothing, so designs that compiled before keep their bytes. A rule that names a field which is always filled is refused by that field's name: "“Name” must always be filled in, so this rule would never refuse anything. Leave it out of the rule."
**3. Clocked hours say what still runs (MAKE 22).** 1.50 + 0.75 = 2.25, and beside it 0.50 running, on the record, its line and the list; the assistant says it too. Sums, formulas and exports keep 2.25. Clocked out: 2.75 and no note.
**4. Ordered work counts for its record (S33).** New change "Ordered cost" (`ordered-cost.ts`): an owner names the link, the amount and the stages of the order at which it counts. Real orders are placed in the tests:

| Job | Posted cost | Ordered, not billed | Posted and ordered together |
|---|---|---|---|
| order in Draft | nothing is told as ordered | | |
| order open, 120.00 | 0.00 | 120.00 | 120.00 |
| bill of 135.00 drafted | 0.00 | 120.00 | 120.00 |
| bill issued | 135.00 | 0.00 | 135.00 ("15.00 more") |
| bill void | 0.00 | 120.00 | 120.00 |
| bill of 110.00 issued | 110.00 | 0.00 | 110.00 ("10.00 less", and that the rest may still come) |

Second trade: an assembly with 80.50 and 19.50 ordered straight for it (100.00; the first billed: 80.50, 19.50, 100.00). Nothing is posted or stored; margins on the page stay what is posted.

## Part 5, read and not built
- **MAKE 41 (the finish makes the record of the one unit, with its serial number).** Not small. A finish posts stock; making a record of another type in the same press needs the right to add that type inside a posting, an undo that decides what becomes of the unit's own history, and the owner's word on when a unit is stock and when an asset. The number itself is kept with the stock today.
- **MAKE 12 (cost by section of a work order).** Hours by section work today (hours on lines). Parts do not: a take posts its cost to the work order as a whole, and a section needs its own cost holder in the posting writer (`stock_books_write`). That is money in the ledger and a packet of its own, after COST-OBJECT-SOURCES-3.

## Who sees what
- View: needs the right to the linked list. Without it the view, its number and its card are not told, and the gateway refuses the question itself. Refused beside "own records only" of the linked type.
- Running time: only with the total it stands beside (the database function asks the total's own function first).
- Ordered: needs the lists of orders, bills and their lines, the item, and the posted cost. One missing, or only one's own of them: no figure, whether or not anything is ordered.
- Real sign-in: "Ordered cost", and the linked part of a view, stay closed until their own review (0313). "At least one of these" is a rule like the others that may be opened.
- Undo: delete the view, take the rule or the declaration off. Nothing stored depends on them.

## What stages mean (lane rule J)
No stage is judged by its place. A view and an ordered cost use only the stages the owner ticked; a bill counts by the draft and void stages its own posting names. Tested with one trade that ticked Closed and one that did not, with moves back to Draft, a cancelled order, and issue and void made by the posting.

## Customer B
Release bytes unchanged. Pins of the words moved; both texts compared. New, all offers: linked stages in "saved view" (2 lists), the change "Ordered cost" (no offer for them, their list is empty), the check "at least one". Nothing removed or reworded.

## Gates
- PostgreSQL, each file run on its own, all green: one-of-several 3, linked-views 4, linked-views-clicks 1, ordered-cost 5, ordered-cost-clicks 1, line-host 12, line-host-clicks 1; neighbours time-totals 15, viewer-filters 1, shared-list-names 6, part-for-record-cost 1, staff-open-kinds 1, record-invoiced 1, calendar-view 1.
- Unit, architecture, compiler and agent suites whole, once, before the last repairs: 7,057 tests, 7,024 passed, 32 failed. What failed through this lane was repaired and run again, green; five files failed only for lack of time or memory and passed alone. 13 tests stay red, all red on the untouched base too: six need Docker or a user that is not root; seven are the base's own (`customization-ai-draft-slice2`, `fixed-asset-depreciation`, `learn-tour`, `merge-points-at` for changeHistories, `part-pairs` two, `steps-that-stay`). `apps/web/test` 92.
- Typecheck, production build, boundaries, app-release, eslint, prettier, `regen-shared --check`: green. Compile budget on an idle machine 7 of 7 (1.0 s of 5 s).
- Controls: 15 of this lane red and restored. The four on ordered cost through PostgreSQL ran before the word repairs of review round 1. Three older ones re-pointed to 0305 and `cost-hidden-saved-list` (COST-HIDDEN-1), re-pointed to its new line: red. `validate` over all manifests: OK.
- Review: round 1 two repairs, round 2 accepted; its last point (Calendar tabs) is repaired with a test.

## Not verified, and limits
- The full CI. How "Ordered cost" goes with every other change kind is not tried in the pairs list (it says why).
- Views go by stage or choice only, two conditions at most; Calendar, Map, Board and the assistant's own list reading do not offer such a view.
- A bill for a part of an ordered line takes the whole line's place: 60.00 billed of 120.00 reads "60.00 less ... If the other 60.00 is still to be billed, it is not in this figure", never that nothing is ordered; the amounts do not say which case it is. No line is drafted for a difference (the 18.00 and 12.00 of S33). A bill in another currency is said, not compared.
- A standing bill that posted no cost on the record (issued before its type posted, or brought in as an opening bill) still takes the order's place; a bill type whose lines have no cost link is not looked at. Goods kept in stock are left out and counted in a note. The table of linked records shows posted cost only.
- Speed is not measured: up to 100 ordered lines are read one by one, each order and item once. A record with more than 100 lines of its own is told it is too many.
- A view by a stage the linked list does not show yet adds that stage to the linked list's own query; the approver is not told. That the switch from such a tab to Board or Map drops it has no test of its own (Calendar's tabs do). "Own records only" on a linked list or on bills is proved without a database.
- "At least one" does not take yes/no fields.

## Test it yourself
1. Customize, lists, save a view of the tasks; under Job tick Draft and "leave out". Go live, open the view: tasks of draft jobs are gone, and the tab shows the same number. Open one of those jobs: its tasks appear.
2. Customize, rules, "At least one of these fields": serial, plate, colour, mark. Add a machine with none of them: refused in your words. With a plate: saved.
3. Clock in on a task and open its job: the hours, and beside them how much still runs.
4. Customize, "Ordered cost": the link from the order's line to the job, its amount, the stages Open and Received. Order grinding at 120.00 for a job, open the job; issue a bill of 135.00 for that line; void it.

## For the joiner
- Migrations 0312, 0313 and readers 230, 231 (0304, 0305, 227 and 228 on its branch). 0313 states `staff_member_closed_part` again from 0305: one last text with all rows; three older controls (BATCH-266 one, BATCH-268 two) follow it.
- `line-host.test.ts` and `surface-composition.ts` are shared with LOOSE-ENDS-271. The base's `db/schema.snapshot.json` was behind its own migrations; it is made again here.
- PROOF-2: its refusal test for four texts now passes the compiler, and names "Name" where Name is in the rule; its "TODAY WRONG" notes for S20 and S33 hold until its shops add these parts; MAKE 22 reads the running time.
