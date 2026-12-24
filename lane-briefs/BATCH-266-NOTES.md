# BATCH 266, notes for its joining lane (the newest version is on origin/claude/lane-briefs)
Order: as listed. A piece that is late is left out and comes later; the order of the others stays.

## 1. DELIVER-UNIT-1: JOIN NOW at cd0025a59 or later (ACCEPTED at 77da84051)
Its migration (0273 there) and reader 197 are provisional; the control files of DELIVER-UNIT-1 and X9-S1B-KERNEL name the file. It replaces `booking_linked_state`: if another piece restates it, join the two bodies. The unit's stock keys stay first in the lock plan of LEDGER-ENTRIES-1. Its record gets real gate results.
## 2. EVERY-LINKED-1: JOIN NOW at 999d1baff or later (ACCEPTED, record BUILT)
It contains MANY-MAKERS-1 and BILLED-CHARGE-1 (264 has them, with 0274 and 0275): its own 0274 comes after 0275 and starts from 0275's text of the two functions. A line billed by a "Bill lines" button made in Customize was free to change after Issue: with this piece it is held; prove it on the joined tree.
## 3. PAUSE-RENT-1: JOIN NOW at cf70dc058 or later (ACCEPTED; one small fix and its record follow: merge them when they are there)
Its migration is renumbered after EVERY-LINKED-1's.
## 4. PRICE-KIND-1: WAIT (one page sentence, then its own lane merges PAUSE-RENT-1; that merge is read once)
## 5. HIRE-CORRECT-1: WAIT (its own lane merges PAUSE-RENT-1 first; restates two functions of PAUSE-RENT-1's migration: join the bodies; its blocker 3 is proven again afterwards)
   Prove on the joined tree: with PAUSE-RENT-1, B3 (210.00) on the merged `booking_fulfil` and `booking_owner_live`, also for down time corrected or entered late after the return (it may stop following it), and the four new read keys kept. With CREDIT-AHEAD-1, the by-hand note and both reviews never ask for the same amount twice, hand-made credits are still said, B2 and both round-2 examples again. With both, B1 (150.00) where the booking taken back had an early bill or a bill ahead.
## 6. CREDIT-AHEAD-1: JOIN NOW at cc5d2df6d or later (ACCEPTED; its record follows), BEFORE 4 and 5
It has no migration and already contains PAUSE-RENT-1; keep PAUSE-RENT-1's newest commits (6cc1a1d93, b8bfccf5b). Its guard in arrears.ts stops only the giving back. HIRE-CORRECT-1 merges it in its own lane.
## 7. REPEAT-BILL-1: JOIN after PRICE-KIND-1 and PAUSE-RENT-1, when its branch says `record BUILT` (ACCEPTED at 98b2b60a8)
- FEE-28-1 (in 264): billing-generate.ts conflicts. In `chargeReasons` keep BOTH sides (quantity words and percentage words). Test a percentage with fewer and with more units.
- PAUSE-RENT-1: same function; join the quantity, early and pause words before this packet's `continue`, and keep `!paused.size` in the early way out. With CREDIT-AHEAD-1, in quote.ts and billing-generate.ts keep the `used`/`ended` block and `settled = unused !== undefined || ...`, or the daily run is refused on units that came back early; the run shows unused time as a reason, never bills it, and lists drafts for time ahead as "not issuable yet". Its daily run shows the "reading is needed" refusal and goes on until nothing is due. Test: 3 units invoiced, a pause entered later for those days, then 1 unit.
- PRICE-KIND-1, THE DANGEROUS ONE, git does not show it: this packet's `unitThrough` must rate a price agreed mid-hire as `pricedInside` does. Otherwise 840.00 is set against 789.00 invoiced, 51.00 a unit wrong once a unit is taken away. It must use `pricedInside(...).comes` up to that end, or else today's way with `offered`; `mayAddUnits` calls it too. Percentage `parts` are split by stretch and multiplied by that stretch's quantity. Tests: price agreed mid-hire with 2 units throughout = 1,578.00; the same with one unit taken away. The automatic issue passes the same supplied-line fence.
- Its migration 0272 is renumbered; also booked-record-draft.ts, component-registry.ts, staff-design-screen.ts by hand.
## 8. FORM-GAPS-1: JOIN NOW at 83a4ff57c (ACCEPTED, record BUILT); it need not wait for the others
Reader 202 and shards 302/303 provisional; its ci.yml hand edit is replaced by the generator; line-host.test.ts pins the reader numbers. The approver's text of every time price plan with a ladder, prorate or `partial` changed.

## Batch 263's last commit (01:15Z)
`0e71c4137` on packet/BATCH-263: one test widened and one record line; no product file. It reaches you through BATCH-264 or main.

## CLOSED (02:35Z)
This batch stays at the pieces that are joined at d4c3587a7. PRICE-KIND-1, HIRE-CORRECT-1, REPEAT-BILL-1 and HIRE-RIGHT-1 go into BATCH-268. Go on with the long gates and the record; the join review runs.

## JOIN REVIEW: ACCEPT at d4c3587a7 (02:45Z). Left before BUILT
Full text: claude/review-BATCH-266.
1. S1, refusal-sentences.ts:203: a unit out since 1 May is down from 5 May; "collected 4 May" is refused with "went out after that time", which is false. The sentence says that the unit is recorded as down since 5 May and that this has to be corrected first. One test.
2. S4, one new PostgreSQL test: a linked delivery starts the rent, 3 days down, the early 28-day bill, back on day 40: 1,600.00 + 192.00; down time entered after the bill: 224.00 to credit.
3. S2 goes into the record as a limit (a record billed in shares that also has time billed ahead: its unused time is credited by hand).
4. Merge the newest origin/packet/BATCH-264. Then, when BATCH-265 says `record BUILT`, merge origin/packet/BATCH-265: your migrations become 0280, 0281, 0282 (15 control files and one test name follow); by hand customize-screen.ts imports, reachability-producers.ts, four test headers.
5. **Git does not show this one:** 265's closed lists need an answer for your new fields. `share` and `kind=unusedTime` stand beside `perLinked` in STAFF_PARTS_CLOSED and in `staff_member_closed_part` (CLOSED: they need their own full review before a signed-in owner may set them up). `stays`, `textGiven`, the down-time and the charge-stop choices go into test/helpers/staff-kind-fields.json; anything that touches money, stock or bookings is closed there too.
6. docs/execution/packets/BATCH-266.md (at most 80 lines), real results.
Push `fix(BATCH-266): review points, code final` after 1 to 3, and `docs(BATCH-266): record BUILT` at the end. Points 1, 2 and 5 are looked at once more.

## The database picture is in the wrong sort order (03:02Z), GitHub turns red on it
In db/schema.snapshot.json the two `attest_booking_approval` stand the other way round than on GitHub's image (the overload with `released uuid` comes first). Cause: a cluster with another locale. Use `initdb --locale=en_US.utf8` (FIX-252.md, "database picture"), regenerate the picture as the last step and run check:schema. A merge of BATCH-264 brings its picture right; do not keep your own side. Four CI jobs fail otherwise.

## DELIVER-UNIT-1 a2e9d243f (record BUILT, 03:00Z): merge it once
Since d270fae1b only one older control that follows the definition it mutates, and the record. If you already re-pointed that control yourself, keep the version that goes red on your tree.

CREDIT-AHEAD-1 a8d6fb46e (one test since your merge) and later its record: merge them once, together with BATCH-265.

## 04:00Z: review points ACCEPTED at eac0a22d6. Do not wait for long local gates
The pull request's full run does them again. As soon as BATCH-265 says `record BUILT` (soon), merge it with point 5 of the join review (closed lists), run the files that meet, check:schema, validate, regen-shared --check, typecheck, architecture tests; then the record with what you really have. Push `merge(BATCH-266): BATCH-265, code final`, then `docs(BATCH-266): record BUILT`.

## PAUSE-RENT-1 18611cec2 is MISSING here (04:25Z): merge it before BUILT
A function moved unchanged (`unreadPauseEdges` into canonical-model); without it test/architecture/module-press-law is red (two tests) in the full CI. Take origin/packet/PAUSE-RENT-1 (98d46c49d), keep YOUR shard packing and evidence downloads, then run ALL of test/architecture once.

CREDIT-AHEAD-1 4315a827e (record BUILT) and PAUSE-RENT-1 98d46c49d: take their records with your own final record.

## Merge of BATCH-265 ACCEPTED at 0b04ac42f (05:00Z). Only the record is left
S6 into the record as intended: the price rule form offers a signed-in owner "Every calendar month, on its first day"; it only sets when invoices fall due. S7: if `addBookingSlotTasks` is ever opened, that review names `downTime` and `chargeStop`. The controls run on GitHub (133). Take the final records of CREDIT-AHEAD-1 and PAUSE-RENT-1, no product code any more unless a test is red, then `docs(BATCH-266): record BUILT`. No placeholder (`@@`) stays in any record of this batch.
