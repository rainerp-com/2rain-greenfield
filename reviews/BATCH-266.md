Verdict: ACCEPT
0b04ac42fb92331afedc6ffa3520eb8a6bd67d14

## Round 3: BATCH-265 joined (0b04ac42f)

Read: the hand-made parts of 3e20e11e2b and e690c768ed, what follows them, and the closed lists. No test, control or CI run was made for this review.

1. Closed lists: right. `share` and `kind=unusedTime` stand beside `perLinked` in STAFF_PARTS_CLOSED and in `staff_member_closed_part`. The database half is a NEW migration, 0283_staff_closed_parts; 0277 is not on main but belongs to BATCH-265, so restating instead of editing it is correct. 0283 has all 22 rows of 0277 and these two; the snapshot holds the same 24. CREATE OR REPLACE, so no grant changes.
2. Nothing of the two gets in through a ready form either. The database lets a set of form members with `declareDocumentGeneration` pass, but the worker rebuilds the whole change from the form's choices and compares it; no form ("Add to a record type", booked record, price rule, linked document) can write a share, a credit for unused time, down time, a charge stop, `stays`, `textGiven` or a linked step.
3. `addBookingSlotTasks`, `addLinkedStep`, `bindRatePlan`, `addRatePlanVersion` and `declareDocumentGeneration` are closed as whole kinds until their own review, so down time, charge stop, delivery steps and the credit in a price binding are closed today. `guardMove` is a kind the installer may open: `stays` and `textGiven` then open with it. Both only refuse a move or an entry; neither posts, bills, books or moves stock.
4. Migrations: 0276 to 0278 are 0280 to 0282 without a changed byte. Among 0276 to 0283 the only function stated twice is `staff_member_closed_part` (0277, 0283). No old number is left in code, tests or controls.
5. Controls: every original stands exactly once and none points at replaced SQL; no control mutates 0277's copy of the closed list.
6. Snapshot: sorted by schema and name, all 1429 functions of 265 in the same relative order, six more; `attest_booking_approval` with `released uuid` first, in functions and in grants.
7. `unreadPauseEdges` stands once, in billing-refusals.ts, byte for byte the old body.

Small points, no blocker:
- S6. One new choice does reach a signed-in owner without the list: the price rule form now offers "Every calendar month, on its first day" (booked-record-draft.ts, SCHEDULES.calendarMonth). It decides when invoices are due, not who may do what, and the approver reads it in words. Record it as intended.
- S7. Down time and charge stop are answered in staff-kind-fields.json as ordinary fields. When `addBookingSlotTasks` gets its own review and is moved to the openable list, nothing else keeps them closed; that review must name them (they change what is charged).

## Round 2: only 3c89f135e and eac0a22d6, by reading
The merges between them (90deb7bc1, 3ef440684) were not read. Everything below this section is round 1, at d4c3587a7.
- **S1: closed.** `returnProblem` matches the engine in each case. Down time still open: refused only when it began after the stated time. Down time that ended: refused only when it ended after it. Collected exactly at the end of its down time, or exactly when it was marked down: accepted by both. A stop of the charge is left out, as the engine takes it off itself. Without a zone the time is written in UTC, as everywhere on these pages. Only roles of single units record down time, so no part return is refused by mistake.
- **Whose read:** the booking's own page uses the bookings this person's page read already. The job's page asks `ownerLive` through the person's own query gateway, and only after a return was refused with this code. Refused or failed, it falls back to the general sentence, which names both possible causes and is true.
- **An old page:** nothing in the engine changed. If the down time was entered after the page was read, the engine still refuses and nothing moves; the general sentence is shown.
- **Other pages:** `ownerLive` is the read taken out of `loadLiveBookings`, with the same checks and the same "failed" answer. No other page changes.
- **0276:** two comments only, outside every function. Right to edit: it never reached main.
- **The schema snapshot:** two forms of attest_booking_approval change places; the content is the same.
- **S2: in the record**, with the limit, the way by hand, and that nothing refuses the design. The read without a control is there too.
- **S4: closed.** The amounts are mine: 1,000.00 + 120.00, then 600.00 + 72.00 (1,600.00 + 192.00), and 224.00 to credit. Both tests compare exact cents and would fail if a down day were charged, a day billed twice or the bill came early. collected-while-down fails on the old sentence and checks that nothing was written.
- **S3 and S5: closed.** The branch holds the newest 264, so hn-later-step-hides-the-way and batch-264-charge-beside-rent-changes can run.
- **Controls:** every changed text stands exactly once at eac0a22d6. One more to run: booking-busy-record-live-read.
- **Small, not blocking:** after an exchange, "It is recorded as down" can speak of the unit that left. The refusal is right and "enter a later time" helps; only the word "It" is loose.
- **Still open:** the results in the record (it says @@CONTROLS@@), and the merge with BATCH-265 (section 8), which is read then.

Join review, by reading only: no test, control, digest, click or CI run was made. Read: the hand-made part of every merge that carries (BATCH-266), and 49836adaa, d19dc2c9d, d4c3587a7. The five pieces have their own reviews and were not read again.
No blocker. Before the batch is enqueued: merge the newest BATCH-264 (section 5), finish the long gates, and write docs/execution/packets/BATCH-266.md, which is not on the branch yet.

## The notes, point by point
- **1. DELIVER-UNIT-1: done.** d270fae1b is in. Its migration is 0277, reader 197. `booking_linked_state` is restated by nobody else in the batch. The stock keys of the units are in the one lock plan taken before any row (`stepStockIdentities` in `#lockListStock`).
- **2. EVERY-LINKED-1: done.** 0276 comes after 0275 and starts from its text. A line that "Bill lines" put on an issued invoice is now held. Proven by a rewritten test in billed-charge.test.ts: the amount is refused with the invoice's number, archiving is refused, and it is free after a void. bc1-archived-billed-twice has this test as a second kill.
- **3. PAUSE-RENT-1: done.** 98b48c69b, migration 0278, with the "one press" fix and both late controls.
- **6. CREDIT-AHEAD-1: done.** b88c7f133. The guard in arrears.ts stops only the giving back; `endedStillTooMuch`, `!ahead` in `standing` and the `ahead?.quote` fix of 6cc1a1d93 all stand.
- **8. FORM-GAPS-1: done.** 83a4ff57c, reader 202, ci.yml from the generator. Its open wording point N1 (a ladder) is fixed too.

## 1. SQL functions stated more than once
I compared each body with the one before it.
| Function | Last text | Starts from | Holds |
|---|---|---|---|
| booking_linked_state | 0277 | 0139 | all, plus `lapsed` |
| inventory_lock_document_grant | 0277 | 0099 | all, plus the trial |
| north_star_internal.booking_apply | 0278 | 0254 | all, plus the pause lines. 0268 restated only the outer platform.booking_apply |
| booking_fulfil | 0278 | 0088 | all, plus the pauses |
| booking_owner_live | 0278 | 0254 | all, `exchanged` too, plus `pauses` |
| open_item_supply_lines | 0276 | 0275 | all, plus rules 7 to 9 |
| open_item_billed_whole, open_item_billed_twice | 0276 | 0275 | all, plus shares and the BATCH-266 line |

0276, 0277 and 0278 restate no function in common. 0277 and 0278 are byte for byte the pieces' own files; 0276 differs only by the BATCH-266 lines.

**The one new rule of the join is right.** A credit for unused time has one line for the time and one for each percentage, all naming one record. MANY-MAKERS-1 would have read them as two bills of that record and refused the draft. They are left out by their key in both reads, and batch-266-credit-is-no-bill proves the first read. The second read (all records, no list given) has the same line and no control.

## 2. Money, by hand (day 100, week 400, 28 days 1,000, 12 %)
1. **Delivered, down, early bill.** The Delivered step starts the hire on day 0; down days 3 to 6; back by the Return step on day 40. The 16th charged day begins on day 18, so 1,000.00 + 120.00 are billed then. Days 28 to 31 cost nothing more and are passed. 37 charged days = 1,000 + 400 + 200 = 1,600.00 and 192.00, so the last bill is 600.00 + 72.00. Together 1,792.00, no day twice.
2. **Down time entered after the early bill.** Billed 1,120.00 on day 17; down days 4 to 9 entered on day 19; returned on day 19. 14 charged days = 800.00 + 96.00 = 896.00. 224.00 is named as a credit. While the hire goes on, the next bills take it off and no credit is asked for.
3. **Billed ahead, delivered late.** 1,000.00 + 120.00 billed ahead from day 0; delivered on day 2; back on day 10. The days before a late hand-over stay charged, so 10 days = 400 + 300 = 700.00 + 84.00. The credit is 300.00 + 36.00 and is drafted once. A pause cannot stand beside this rule: Customize and the compiler both refuse it.
4. **Shares beside the hold and a second button.** Agreed 10,000.00, deposit 2,000.00, 40 % billed: 4,000.00 less 800.00 = 3,200.00. After Issue the 10,000.00 cannot be changed. A second button that also read "nothing billed" is refused by the database, because its share does not start at 40. The rest is 6,000.00 less 1,200.00 = 4,800.00.

## 3. The lock plan
Joined correctly in `#lockStepList`. `others` holds the open draft first, then the named records, then the places of a unit, and the check "nobody holds this" reads that same list. The items of the units go into the ledger's plan with the drafted and named items. `recordsPostByStep` keeps both reasons (it posts by its list; it moves a unit).

## 4. Texts
The approver reads both halves everywhere the merges met: early price, percentages made again, calendar month, the way prices add up; and in Customize "stays" beside "text given". One refusal is false now, see S1.

## 5. Small, not blocking
- **S1. A false sentence on a return (packages/runtime/src/refusal-sentences.ts:203).** A unit that went out on 1 May is marked down from 5 May, still open. The driver types "collected 4 May". The engine refuses with booking.inconsistentTimeline, and the person reads "went out after that time, so it cannot have come back then". It went out before. The cause is the open down time. Nothing is changed and no money is wrong, but nobody can tell what to do. It was true before pauses existed; now it is wrong on the booking's own Return and on the linked one. Fix: say also "or it was marked as down after that time: correct that first", with one test.
- **S2. Shares and time ahead on one record.** Rule 7 of 0276 does not leave out the "$unused" key. A record that is billed in shares by one button and whose time is billed ahead by a price rule can be billed by both, but its credit for unused time is refused with "billed another way". A person can still credit by hand. I found nothing that refuses the design. Add the same exception to rule 7, or say it in the record.
- **S3.** The branch does not hold the newest BATCH-264: 9 commits, tests and records only. The conflicts are ci.yml and charges-together.test.ts. They bring the 1,595.50 / 1,267.50 example with the second kill of batch-264-charge-beside-rent-changes, and the test that turns hn-later-step-hides-the-way red again. Until then that control survives here.
- **S4.** No test joins a linked delivery or return with a pause and a bill (example 1). Worth one test.
- **S5.** The comment in 0276 still says "0273's two reads"; it is 0275.

## 6. Closed lists and readers
195 pauses, 196, 197 linked stock, 198 (shares in the surface family, "stays" in the operation family), 199, 200 unused time, 202 text given. No two of one family share a number, and all are in the rung tables that an older server is checked against. The list in line-host.test.ts holds them. The new kind `unusedTime` stands beside `credit` in every list I found. The step catalogue takes only Hand over and Return, so no pause can become a linked step.

## 7. Controls
By script over all 6,446 controls: names are unique, every changed text stands exactly once, and none points at an SQL text that a later migration replaced. The list below is 92 new, 37 re-pointed, and hn-later-step-hides-the-way. That last one and batch-264-charge-beside-rent-changes are only worth running after S3.

## 8. What meets BATCH-265
265 already holds the newest 264, so merging main brings S3 as well.
- **Migrations.** 265 has 0276 to 0279. These become 0280 (shares), 0281 (unit steps), 0282 (down time), in this order. No function is stated by both batches, so no body has to be joined.
- **Who names the numbers:** the control files BATCH-266, BILL-TAKEN-1, BOOKING-1, BOOKING-SLOT-UI-1, BOOKING-SLOT-UI-3, DELIVER-UNIT-1, EVERY-LINKED-1, G19-CLASS-RESERVATION, LINKED-STEP-S2, MANY-MAKERS-1, PAUSE-RENT-1, RESOURCE-ALLOCATION-1, UNIT-EXCHANGE-1, X20-RESOURCE-BLOCKED, X9-S1B-KERNEL; the test name "0277: a trial approves ..." in delivered-unit.test.ts; comments in booking.ts, docgen-open-drafts.ts, linked-step-runner.ts, linked-step-stock.ts; posting-kernel-guarantees.md; the packet records.
- **By hand:** customize-screen.ts (imports: keep `staysLabel` and 265's housekeeping imports), reachability-producers.ts (both lists), and the suite header of charges-together, owner-clicks-bank-receipt, step-posting-books, universal-calculations. **Generated anew:** ci.yml, package.json, run-matrix.sh, the schema snapshot, CLASSIFIED (1917 there, 1886 here), evidence-download-unbounded.
- **Git does not show this one: 265's closed lists for staff changes.** Its test "every field of every kind that may ever open has an answer" will ask about this batch's new fields. `declareDocumentGeneration` with `share` or `kind=unusedTime` moves money: put both beside `perLinked` in STAFF_PARTS_CLOSED (untilOwnReview) and in `staff_member_closed_part` (265's 0277), the same in both. `guardMove` with `stays` and `textGiven`, and the down-time and charge-stop choices of `addBookingSlotTasks`, need their answer in test/helpers/staff-kind-fields.json. `addBookingSlotTasks` and `addLinkedStep` wait for their own review there; that review must now know that a linked step moves stock and starts rent.
- **Merge without a conflict, read them once after:** module-runtime-interpreter.ts, semantic-operation-gateway.ts, render.ts, targets.ts, ai-draft-kinds.ts, surface-runtime.ts, line-totals.ts.
- 265 adds no reader number.

## Controls to dispatch

allocation-other-company-resource batch-264-charge-beside-rent-changes batch-266-credit-is-no-bill batch-266-shares-closed-for-staff bc1-archived-billed-twice bc15-too-much-unsaid booking-blocked-snapshot booking-busy-record-live-read booking-class-place-command booking-live-owner-check booking-state-limit-after-receipt booking-state-limit-enforced booking-workflow-hold-grant change-quantity correction-age correction-stored-age credit-ahead-above-billed credit-ahead-before-the-end credit-ahead-credited-then-later credit-ahead-down-time-once credit-ahead-earlier-period credit-ahead-hand-credit-billed credit-ahead-hand-credit-twice credit-ahead-hand-credit-whole credit-ahead-issued-after-hand-credit credit-ahead-late-start credit-ahead-no-button credit-ahead-older-reader credit-ahead-other-company credit-ahead-other-quantity credit-ahead-second-draft credit-ahead-stale-issued credit-ahead-typed-credit-at-issue credit-ahead-typed-credit-beside credit-ahead-while-out du-already-out-again du-down-unit-offered du-due-keys-in-step-order du-hire-without-its-stock du-hours-over-no-time du-lapsed-not-found du-late-booked-now du-older-reader du-other-company du-other-stock-than-read du-return-without-check du-right-not-asked du-stock-locked-late du-too-far-back-offered du-trial-approves-a-press du-trial-approves-the-assistant du-trial-leaves-approval du-two-returns-one-key du-typed-time-dropped el-above-the-caps el-credit-as-deposit el-credit-not-said el-deposit-above-agreed el-deposit-called-used el-earlier-bills-not-taken-off el-figures-not-frozen el-finished-task-reopened el-free-line-archived el-hidden-bill-told el-merged-customer-forgotten el-merged-while-open el-old-task-trapped el-older-runtime-shares el-one-share-by-two-buttons el-open-task-made el-press-other-party el-reopened-by-a-race el-rest-lost-from-sight el-shares-of-another-company el-two-currencies el-two-customers el-whole-beside-share evidence-download-unbounded fg-calendar-month-cost fg-calendar-month-cut fg-calendar-month-early fg-calendar-month-words fg-reason-blank fg-reason-invisible fg-reason-nobody-could-write fg-reason-of-its-own-action fg-reason-older-reader fg-reason-required gt-opened-has-nothing gt-opened-without-its-first-move gt-refused-part-left-out hn-later-step-hides-the-way kinds-closed-part linked-step-no-time linked-step-return-latest-by-state linked-step-return-no-time manual-noshow merge-bill-button-lines mm-line-on-two-types owner-bill-picker partial-quantity pause-resume pr1-advance-time-not-seen pr1-correction-lost-between-bills pr1-costless-period-hides-the-next pr1-credit-counted-nowhere pr1-dated-rule-not-seen pr1-early-bill-blocks pr1-ended-hours-left-to-the-next-bill pr1-exchange-leaves-it-open pr1-go-on-inside-a-bill pr1-late-entry-without-right pr1-late-readings-asked-last pr1-meter-hours-dropped pr1-older-runtime-reads-it pr1-pause-still-charged pr1-return-refused-by-plan pr1-second-early-bill-hidden pr1-settled-named-twice pr1-stop-beside-agreed-end pr1-undo-reaches-a-stop pr1-wait-refused recovery-attendance steward swap-resource swap-target-company taken-billed-other-way taken-returned-then-shipped-again ue1-late-exchange-now ue1-other-item-unlocked unit-stock-one-connection unit-stock-other-role x9-grant
