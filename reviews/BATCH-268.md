Verdict: REVISE
0271654a64422f2952cfae7f0ccb23c984a04c4b

Round 2 of the join review: the difference 3c62f03b2..0271654a6 only, read once. BATCH-267 is not merged at this head and is not part of this read. Everything below is from reading; no test, control or database was run. The amounts are worked out by hand from the code.

## Blockers

**R1. The control for B2 does not go red.** `test/evidence/BATCH-268.expected-red.json`, `batch-268-given-credit-asked-again`, takes out only `if (charge?.status === 'charge' && !isDue(charge)) return [];` in `stillLeft` (packages/postgres-provider/src/prepared-bills.ts). The stored reason begins with "To do by hand: " (`ToDoByHand`, unchanged by `billingRefusalWords` and by daily-work.ts:468), so two lines further down `if (one.reason.startsWith(BY_HAND)) return [];` still drops the row, and the test stays green. GitHub will report a control that proves nothing. The test itself is good. Repair: break the call instead, `left: found.left.flatMap((one) => stillLeft(one, now)),` to `left: found.left,`, and expect "CAD 20.00" (after 40.00 the list would still say 60.00).

**R2. B3: the goodwill sentence can stay away, and can come twice.** It goes by whether the drafted days overlap the credited days (billing-generate.ts, `undone` and `chargedAgain`, from line 1168). Money is counted as one running total, so days do not tell where the credit was charged again.
- *Silent.* 30.00 a day, bills every 7 days. Days 0 to 7 issued at 210.00, 30.00 goodwill, hand-over taken back, really out from day 1. After week 2: 13 days are 390.00, 180.00 stands, the draft is 210.00. The 180.00 is exactly what the first week now costs (6 days), so `runningCover` (billing-cover.ts:122) calls the draft exact and gives it days 7 to 14 only. No overlap, no sentence, on Generate and on "Ready to check". The customer pays 390.00 and the 30.00 goodwill is gone unsaid (with it: 360.00). At 3c62f03b2 this was said. It happens whenever the goodwill equals the price of the days that fell away. Test: the new goodwill test with `at(1)` in place of `at(5)`.
- *Twice.* A rule that charges from an early hand-over (EARLY-OUT-1). Days 0 to 7 issued at 210.00, 30.00 goodwill, taken back, really out 3 days earlier. Bill 1 (day -3 to 4) is 210.00 less 180.00 = 30.00 and says it. After its issue days 4 to 7 are still "not taken up", bill 2 (210.00) covers the whole time, and it says 30.00 of 210.00 again. Whoever follows both gives 30.00 twice.
- Repair: go by the bill, not by the days. Say it on the first draft after the take-back, that is while no issued line that was not voided stands for that component from after the take-back. A voided first bill then says it again, which is right.

**R3. Point 3 is not done.** `pricedBy` and `fillGaps` are still open to a signed-in owner in both walls. Worker: `STAFF_PARTS_CLOSED` (packages/postgres-provider/src/staff-review-kinds.ts:155, `bindRatePlan` at 171) closes only `taxCode` for `bindRatePlan`. SQL: the last `staff_member_closed_part` (db/migrations/0287_booking_corrections.sql:1117) the same. The form still draws and reads both (component-registry.ts:2776-2785, staff-design-screen.ts:288 and 329). The other closed parts of the batch are unchanged since round 1 and closed in both walls.

## B2, case by case
- Given in part: right. 210.00 issued, 150.00 owed, 40.00 given: the list says 20.00; 20.00 more and the row is gone, also from the due list. Tested.
- Voided: right by reading. Only credits that are open, partly settled or settled count (open-item.ts:1707), so a voided one is asked for again, and it is owed again. Not tested.
- **Drafted, not issued: not answered.** Ann has a draft credit of 60.00; "Ready to check" still tells Bob "give a credit for CAD 60.00" and does not name her draft. If both are issued, 120.00 is credited and 90.00 stands of the 150.00 owed. The database only stops credits above the line's 210.00. The record then asks to bill 60.00 by hand, so it shows, but only afterwards. Repair: name the draft credits on those lines in the sentence. If the coordinator accepts this instead, it belongs in the record as a limit.
- Two people at once: the same. Each read is live, but nothing holds a credit made by hand while a second person makes one. No run and no press gives such a credit by itself, so nothing is paid twice without a person.

## The points
1. B2: done for given and part; drafted open; control does not bite (R1).
2. B3: right in the tested case (day 5) and shown on all three ways, by hand, by the run and by "Prepare what is due"; not in general (R2). Its two controls, `batch-268-goodwill-unsaid` and `batch-268-goodwill-on-later-bills`, do go red.
3. Not done (R3).
4. Half. `batch-268-prepared-closed-for-staff` expects its own kind now. `hc1-delivery-on-the-first-way-out` (HIRE-CORRECT-1.expected-red.json:689) still accepts seven different words.
5. Not done: there is no docs/execution/packets/BATCH-268.md at this head.
6, 7, 8. Not done yet; they follow the merge of BATCH-267 (evidence downloads, snapshot order, page budget, record).
9. Done. The three files the test reads hold none of the listed words, and the test is untouched.

## Small
- `stillLeft` also drops a to-do by hand when the charge cannot be read just then: the page's time was used up (`later`), or the record moved to a stage that is not billed (`stopped`). The 60.00 then leaves the list although it was not given, until the next run lists the record again. Better: keep the row without its amount ("Open the record").
- The list of what is left (up to 50 records) is now worked out on each view of "Ready to check". The page budget in point 8 does not show this unless its data has such records.

## Outside the points
No change of behaviour found. billing-generate.ts: only `undone`, `chargedAgain`, `chargedAgainOn`. prepared-bills.ts: only the by-hand reason, `chargesNow`, `stillLeft`; amounts, fences and what is drafted are untouched. quote.ts and docgen-taken.ts name their return types; document-posting.ts is formatting; PRICE-KIND-1.md is a record.

## Not checked
No test, control, type check or build was run. The two examples in R2 were not run. The merge of BATCH-267, the picture of the database and the page budget are not at this head.

## Controls to dispatch
batch-268-given-credit-asked-again batch-268-goodwill-on-later-bills batch-268-goodwill-unsaid batch-268-prepared-closed-for-staff hc1-delivery-on-the-first-way-out
