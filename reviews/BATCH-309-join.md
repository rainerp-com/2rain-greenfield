STOPPED: no verdict. The read was ended by a stop order before it was finished.
ed445ad467a7a715c3f79fa0a0526e119b876f3b

The join of BATCH-309 against f9fe040764. By git only; nothing was run. This is neither ACCEPT nor REVISE. No must was found in what was read.

## Read, and it holds
- **Each piece is whole.** Every line that a piece added stands in the join, but for what the join had to change: migration numbers, shard numbers, counted totals, derived lists, customer B's pins and one comment.
- **The conflicts solved by hand**: in staff-customize.ts only a comment was in conflict, and it says what both pieces say. In link-set-later.test.ts the entries of standing-yes.ts and stock-correct-step.ts both stand.
- **What is open, the same in the database and the program**:
  - staff_act_opened (0515) and STAFF_ACTS_OPENABLE: setCalendar, fitIn, bookNewTimes, planDay, addStock, takeOffStock.
  - staff_open_change_kinds (0516) and STAFF_KINDS_OPEN_FROM_START: declareOtherNames, declareLinkLater, declareChangeHistory, declareRecordTree. The four kinds that trips stand on are open only while one of fitIn, bookNewTimes, planDay is.
  - staff_member_opened (0516) keeps the texts of 0277 and 0479, with the call of staff_act_opened, and adds the tree on a page, the total from below and the set of bookings. The matching functions in the program were compared by reading only.
- **Migrations 0512 to 0516** state or exchange no function twice among them. 0515 is the text of 0500 with two names more; 0516 takes over 0416, 0277 and 0479 without losing a line.
- **The picture of the database** differs from that of 308 by exactly the sum of the differences of the three pieces with a migration.
- No old migration number is left in the controls. Surface reader 426 is used once. No caller of the renamed itemTrackingMode is left.

## Seen, not a must
1. The set-up check of 308 (config-blocks-shown.ts, block `page`) lists the keys of a page's look. `nextSteps` and `goesTo` of NEXT-STEP-1 are not among them, so by reading a type whose page uses them would be told as "not known". The test for new work only prints this. Cure: name both there.
2. ROLE-OUTLIVES-1.md still says that 0512 to 0514 are kept and that its migration becomes 0515 or later; it is 0513. BATCH-309.md does not name STOCK-REASON-1, OPEN-MORE-1 or 0514 to 0516 as joined, and has no owner's list yet.

## Not read, or not finished
- **Customer B's pins.** All four changed hashes fit NEXT-STEP-1 and STOCK-REASON-1, but that these two ALONE explain them is not shown: OPEN-MORE-1 also puts the operationIds of two button offers in one order, which could change `targets`. Hashes cannot be told apart by git.
- STOCK-REASON-1 and STOCK-ADD-1 on top of slice 3 of STANDING-YES-1: withinPress and stock-correct-step.ts were read in part. By 0512 a correction of stock is not an act that a standing yes covers.
- ci.yml and the shards: not checked that every test file has its place.
- The record's list of functions, logins, rights and tables against the migrations.
- c5f58c0348 and 4ee7f052c9, pushed to packet/BATCH-309 after this commit: only their list of files was seen.
