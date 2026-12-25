Verdict: ACCEPT
a2259aea240c3d7e9bec6d4cc36cc8adf5dd7cbb

Round 2. Read: dca89dc4b..a2259aea2, 19 files, all under test/ and docs/; no product file, migration, shard list or control changed. Nothing was run.

## Blocking
None.

## The eight points of round 1
1. **REPAIR S13: answered.** Wrong today. The draft is now really issued: 214.00 beside 150.00, 364.00 owed (test/helpers/proof2-repair-hours-days.ts, agreedPrice). A cure gives 0.00 and 150.00, so the test turns red.
2. **MAKE 31: answered.** Its own test presses "Bill up to" straight after the cancel and issues 3,200.00 (proof2-make-deal-days.ts, billedWithoutWork). A refusal turns it red.
3. **HIRE S29: answered, and more.** Stock 2/1 for 2/0; a write-off of the stock itself is refused too, and the same write-off of a pump nobody has goes through, so the refusal is for the right reason. The row says that the test counts pieces, not value.
4. **HIRE S10: answered as the coordinator ruled.** Counted apart; the row has both figures. That the program's owner settled it is the lane's and coordinator's statement; I did not find it written elsewhere than HIRE-RIGHT-1.
5. **REPAIR S12: answered.** A mark the owner adds, both bill buttons pressed: no invoice, nothing owed, cost kept; mark off, 182.00. The test can now fail.
6. **REPAIR S7: answered.** Both buttons refuse in words, the invoice count is unchanged, the cost is 7.50 and 30.00.
7. **Typed amounts: answered** in HIRE S32, S33, REPAIR S14, S33 and MAKE 1.
8. **REPAIR S30: answered**, 13 / 64.13.

The smaller points are answered as well: HIRE S21 reads the job's stage before and after and no longer swallows an error; REPAIR S27 reads the whole sentence; MAKE 2's 551.00 has its own TODAY WRONG test; MAKE 17, 19, 20 and 29, HIRE S7 and the parts not run are named.

## The count
It follows from the rows. I added up the lists of numbers at the head: 16 + 19 + 3 + 5 + 1 = 44, 10 + 11 + 17 + 3 = 41, 16 + 8 + 12 + 5 = 41. Each scenario stands once; the totals are 42, 38, 32, 13 and 1 = 126, and every group agrees with the words of its rows.

## Remarks (not blocking)
- **REPAIR S33: the two TODAY WRONG tests place no order.** The row says 120.00 is expected "from the order on", but anotherShop and cheaperShop (test/helpers/proof2-repair-stock-days.ts:167, :192) only type 120 on the job's list of other costs. The list is still true: MAKE 27 places a real order and the job shows no amount. But a cure that counts the ORDER would not turn these two red, and the second one only checks that "12.00" is nowhere on the page. When S33 is cured, first order the work for the job in both tests (`w.order` with `forLine`, as MAKE 27 does). Until then lean on MAKE 27.
- REPAIR S16: 254.00 is worked out by the program, but the line amounts 54.00, 160.00 and 40.00 are typed (test/helpers/proof2-repair-record-days.ts). Worth the same words as S14.
- REPAIR S12 and S7 run on a second kind of job ("Works"), not on the job of the other scenarios. The rows say so in part; enough.

## Did the change bring anything new?
Nothing wrong found. HOURS_STEPS has one more record type; the check of which clock buttons a job has looks only at the first type, so it is not loosened. The clocks, pay rates and stock accounts of the shop helper take a type and default to the old one. The red control on the undone finish keeps its two killed tests and their names: the new building test reads its figures before the point where the control breaks, so it stays green. No control or list names a test that was renamed.

## For the join
As before: shards 356 to 368, ci.yml, package.json, run-matrix.sh and `CLASSIFIED` are packed and regenerated at the join, not merged by hand. This piece joins last, so any TODAY WRONG or CANNOT BE SET UP test here that a sister lane of batch 270 cured will turn red: turn over the test, its row and the count at the head together.

## Not verified
The green runs in the record, the red controls, and hosted CI.
