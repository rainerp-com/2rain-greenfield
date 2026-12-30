# BATCH-291 — planning, tracing, starts by the clock, approvals in steps, a room for company code

Status: STOP (joined with batch 290 as BUILT, the points of the read are in; waits for batch 290 on main, then BUILT)
CI tier: pull request
Branch `packet/BATCH-291` from `packet/BATCH-288` at ddb98f5aaf, on main 034915e9e1 (batch 289), with batch 290 at 589bc600bc (BUILT; their migrations 0408 to 0415 stand before these; what they open is in their own records). Integrator lane: no new feature. Critical: stock, rights, company separation, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens what exists (its own record says how); the join adds no page, block, button or right.

## For the owner: what each piece means
| Piece, taken at | Migration | In plain words |
|---|---|---|
| LOT-TRACE-1 `af66ab735a` | 0416 | Type a lot or a number and see where it went and what it came from; hold it wherever it lies, and nothing takes it until somebody lets it go. |
| BUY-ENOUGH-1 `0195f3f0f2` | none | What to order counts the smallest order, the size of a pack, what is used until it arrives and what must stay in reserve, and says how it came to the number. |
| DEMAND-1 `2a99b18063` | none | What is likely to come stands beside what is ordered, in the same buying plan; later you see whether it was right. |
| REPORT-TWO-1 `878bb123f9` | 0417 | One report from two lists side by side, with the difference and the percent. |
| START-1 `387144df39` | 0418 | A workflow starts by the clock, tells somebody when it fails, goes on from the step that failed, and can be read as a picture. |
| APPROVAL-STEPS-1 `f2d1993671` | 0419 | Who has to say yes goes by any field of the record, in up to five steps that follow each other. |
| CODE-ROOM-1 `a11822e9a5` | none | What a company programs runs in a closed room of its own, where no login, file or network is. |

## NOT approved yet: every new login, function, tick and right
All of it stays closed in the real sign-in, as each piece left it. Nothing here gives anybody a right by itself.
| New | Who may call or have it | In plain words |
|---|---|---|
| Tick "May hold stock" | a role, in its company; off for everybody, also Admin | May hold a lot, a number or a place, and move held goods inside the company. |
| Tick "May release held stock" | the same, apart from the first | May let held goods go again. This tick may be given as soon as `stockHold` is open, and while anything is held, also after `stockHold` is closed again: else held goods could never be let go. |
| `stock_hold_may` | the program's login | Says which of the two ticks this person has. |
| `stock_hold_set` | the program's login | Holds goods, with a reason; asks the tick. |
| `stock_hold_release` | the program's login | Lets them go, with a reason; asks the other tick. |
| `stock_hold_form_did` | the program's login | Says what one's own press did when its answer was lost. |
| `stock_holds_of` | the login of the lists | Gives the holds of one company. |
| `stock_hold_check` | the login of the lists | Refuses to book goods out that are held. |
| `stock_trace_facts` | the login of the lists | Says for what goods were taken and what was finished with them. |
| `workflow_standing` | the program's login | Shows which clocks there are, whose they are and what became of the last time; not in the real sign-in. |
| `workflow_own` | the program's login | Gives a workflow to one person who looks after it; asks the right to stop a run. |
| `workflow_approved_roles` | the program's login, only for a workflow's own robot | Tells a run what its approver could not see, so that the run does not see it either. |
| `workflow_run_rows`, made anew with one more question | the program's login, as today | The list of runs also says by which clock a run began and whether it can go on. |
| Wider: the person a workflow was given to | that person | May set, pause and end its clock, start it now, let its failed runs go on or put them away. |
| Wider: who may stop a run | as today | May also pause or end somebody else's clock that starts a workflow, and start it now. |
| Wider: who may say yes to what a workflow asks | as today | May say it to a run by the clock too, but never to one's own clock. |
| Wider: `ledger_source_lines`, one more column | the login of the lists, as today | A report over the books may tell the product or the like of a line, only to who may read that list. |
| New account `erp-room` on the server, with a group for its one socket | nobody signs in with it; not made by us | Runs the closed room. Until the owner has it set up (`docs/operations/code-room.md`), a company's programs are refused in words. The account was said yes to on 28 December; the group, the service file, the profile and the setting `CODE_ROOM_SOCKET` still wait for the owner. |
| Closed parts `stockHold`, `stockRelease` (but for the line of its tick above), `approvalSteps`; closed kind of change `declareExpectedNeed`; a clock that starts a workflow | nobody | Each waits for a yes of its own. |

Three new tables (`stock_holds`, `stock_hold_releases`, `workflow_owners`) are open to no login. BUY-ENOUGH-1, DEMAND-1 and APPROVAL-STEPS-1 give no right to anybody. Bodies that changed for a clock are in the table of `START-1.md`. Compared with batch 290 by the picture of the database: the logins gained these functions and nothing else.

## The join, by meaning
- **What the merge of batch 290 (03cc5516ea, then 398594f830 and 589bc600bc) changed by hand, for the short look.** `staff-review-kinds.ts`: the list of parts holds `stockHold` and `outsideDoor`. `expected-red-live-target.test.ts`: the comment counts 15 GRANT and 9 DO blocks. `unit-part-seconds.json`: batch 290's times, then our twelve. `reachability-producers.ts`: batch 290's places, our files placed anew, none lost. All else is made by a script: migrations 0411 to 0414 are 0416 to 0419 (LOT before STEPS), readers 296 to 300 are 304 to 308, shards, pairs, pins, golden pages, the database picture. Compared as text with both sides: no kind of change, word, scheme or choice went; the golden pages differ in the name of the style sheet alone; the picture gained and changed exactly what this batch had before. No function is stated by this batch and by 289 or 290.
- **Found by a run after that merge, please look:** batch 289 gives each login only the locks it names. The login of the worker may ask for a lock and not wait in it, so no workflow started by the clock any more. No new right: the start asks for the same lock again every 50 ms, for some ten seconds (`turnOf`, `workflow-clock.ts`); if it is still busy the time is taken up again, as after any busy moment. "Two workers look at once" and "“Start now” and the clock take turns" hold. Second: with the kinds of all batches the assistant's first call was 17 bytes over its limit of 16,384; `declareBookingSet` and `declareBookingSlot` say their purpose shorter, no rule went.
- **What a place lies in** (the must of the read) is the link from a place to a place. A company's own link "Parent" from its places to its cost places stood before it by name, and the hold of a yard no longer reached the bin in it. Test in the one company, control `b291-a-place-lies-in-a-place`.
- **Order of the migrations.** APPROVAL-STEPS-1 adds its closed part to `staff_part_waits` as it stands, LOT-TRACE-1 states that function in full. The other way round the part would have been open in silence, so the steps come last.
- **What can be used is one figure.** Goods on hold are left out where both ways of adding up meet: one record's sum, and LIST-SPEED-1's sum for a whole list. BUY-ENOUGH-1 plans from it.
- **`listRows` is the one reader of whole lists** for buying and expected need; all portions are of one moment. Test: "a list that changes between two portions is still the list of one moment". Control `b291-list-in-one-snapshot`.
- **A report of two sides with batch 287's "Income and costs when paid"**: how goods count is asked once and told to both sides. By hand: 732.04 booked beside 602.04 paid (goods when paid) or 732.04 (goods when sold).
- **A start by the clock with a room that is away** (`WorkflowTryLater`, `CompanyCodeNoRoom`): waiting for a room is not counted as a try, or a run would be given up after ten.
- **CODE-ROOM-1's three points** are in: the profile is loaded in the job that runs the room's test; the guide is right for Ubuntu 22.04 and Debian 12; an upgrade that waits for a room is told to the owner from the second time on. Two rules of the tree its files had not met: its socket is on the list of connections, and the compile room imports by the name of the package.
- **With batch 290.** Whole sets (SETS-1) count nothing of a place on hold: 1 and 2 sets, the yard on hold, 0 and 2 (`line-stock-sets-shelf`). A report of two sides goes to Excel too, figures as figures. No function is stated by both; the words of the assistant and of Customize were compared as text, nothing of either side went.
- **Found by the lists of the tree, none of them known to a piece:** "Take it over" (DEMAND-1) named the items of a plan to somebody who may read the numbers and not the items; it asks now, with a control. Expected numbers and a spare amount worked out from a withheld amount are withheld too. The plan a number is tried in had the key of an object of another change. Four refusals of the room had no sentence. The list of clocks was never read without one list.
- **What rested on a built-in record:** five files of LOT-TRACE-1 (`stock-hold-companies`, `-figures`, `-ways`, `-numbers`, `-units`) stand on the frozen design, because their world is shared with older tests that do. What they claim stands on a company's own records in `stock-trace-hold`, `stock-hold-edges` and the one company below. **Names:** what several pieces read of stock stands in `stock-part-ids.ts`; names of a type's own fields in `record-table.ts`.

### Functions that two pieces state in full: the last text, compared with each piece's own
| Function, its last text | Pieces | What differs from each |
|---|---|---|
| `staff_part_waits`, 0419 | batch 288 (0407), LOT, STEPS | 0407's list, with `stockHold` and `stockRelease` (LOT) and `approvalSteps` (STEPS) |

No other function is stated by two of them; what LOT, REPORT, START and STEPS restate was not changed in 287 or 288 since they began.

## By hand, all in ONE company of its own types (`batch-291-one-company`)
Paint: 10 on the shelf in two lots of 5, 12 promised. Nothing held: 2 are missing. One lot on hold: 7. "Order" makes one draft, 7 at 4.00 = 28.00. At six in the morning a clock starts the company's own workflow, once; it reads 28.00. That is above 20.00, so the yard says yes, then the books, and only then the order opens; one yes is not enough. 5 to use and 7 coming are 12: nothing is missing. One more promised: 1; the lot let go: none. The held lot leaves on no slip, the other does. Sand: 5 in a bin of the yard, 5 promised; the yard held, 0 can be used, 5 are missing and none leaves.
**Not in this company:** expected need beside a hold stands in `expected-need` (40 likely, 25 held, 10 on the way: 30 missing, let go 5); that nobody says yes to a run of their own clock stands in `workflow-clock` ("never whose clock it is", also past the list).
**To know:** a workflow cannot read "What must be ordered" (closed on purpose), so a person presses "Order" and the clock looks at the drafts.

## Checked in the lane (no GitHub run was started)
- On the last tree: both type projects, the build with its declarations, eslint and prettier on what was touched, controls, regen. On the tree with batch 290 at 03cc5516ea: boundaries, the shipped release and the demo, the lineage, `new-document-names` against main, shards, the database picture of 419 migrations.
- After that merge: 82 PostgreSQL files (all that the pieces or batch 289 changed in more than a tag, and seven neighbours), and all unit, compiler, integration and architecture files. After the second merge 14 more that nobody had run: budgets of statements, approvals and bills by clicks, what the merge touched. Every file of the pieces and some 100 neighbours ran before the merge.
- **Reds of that merge, cured:** the two above; `own-pages-speed` counts two statements more, one for each stock figure that asks what is held (159 and 287); `outside-view-customize` compared IDs that a ready list makes anew each time (`without-fresh-ids.ts`, from `company-rule`). Looked for by script in all tests: texts this batch took out of the program (none left) and the old order of attributes (none).
- Controls run red and restored: the three of the join (`b291-…`), and `sb-closed-in-sql` and `aba-one-person-one-step`, whose functions LOT and STEPS state anew.
- **Time limits.** `pick-sheet-units` (88 percent) and `workflow-consumer` (85 percent) were near theirs beside four other files; alone 416 s of 900 and 469 s of 1,200. The program did not get slower, no limit was changed.
- Red here for want of a real Docker, of a user who is not root or of a quiet machine, and left to the required checks: `repository-hygiene`, `dependency-boundaries`, `test-lock-observability`, `performance-budget`. `query-filter-lowering` is red here and on batch 290 alike, by the sort order of this database (BATCH-290, Limits).
- **Not tried here:** the profile of the code room under AppArmor. Its first GitHub run is its first trial.

## Next
When batch 290 is on main a note asks for the merge of main; then BUILT BATCH-291. No pull request is open.
