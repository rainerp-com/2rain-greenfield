Verdict: ACCEPT
2002c340929071f1054c92c905c84c28ab0dddb8

Round 3 of the join review. Read: 1891b371e (the answer to round 2), the hand-made parts of the merges since 0271654a6 (82aba47dd, c81210da1, b2bd77d57) and the merge after it (2002c3409, only tests and records of BATCH-267). The verdict covers 1891b371e and the present head 2002c3409; no product file differs between them. All by reading and by scripts over git content; no test, control or database was run. Amounts are worked out by hand from the code.

## The rulings
**10, goodwill goes by the bill: done** (billing-generate.ts, `undone` and `chargedAgain`).
- 30.00 a day, 210.00 issued, 30.00 goodwill, really out from day 1: 13 days are 390.00, 180.00 stands, the draft is 210.00 and says it. Tested.
- Early hand-over, really out from day -3: the first bill (test: 420.00 less 180.00 = 240.00) says it, the next one of 210.00 (630.00 less 420.00) does not, and after a void of the first it is said again. Tested.
- "After the take-back" is not a clock. A line is earlier when the booking counter it was drafted at is below the counter of the take-back. So a bill issued in the same minute falls on the right side.
- A bill of another part of the rule does not silence it, and does not say it either: both go by the part (`componentId`).
- A bill issued by a collect button counts: "issued" is read from the supplied line itself (0239), whichever button issued its invoice.

**11, draft credits: done.** 60.00 owed: a draft of 40.00 leaves 20.00 asked, 40.00 and 20.00 leave nothing asked, a draft above what is owed is said with the surplus. Voided is asked again. The link goes only to who may read that credit (`creditDraftLinks`); the words hold no number. The drafts of the record's own button are kept apart, so they are not counted twice. Tested, also with the right to read credits taken away.

**12, control: done.** It breaks the call and expects "CAD 20.00"; it must go red.

**13, `pricedBy` and `fillGaps`: closed in every wall.** Form: not offered and refused when sent (staff-design-draft.ts). Worker: `STAFF_PARTS_CLOSED` and `partsHeld`, asked at review and at signing (customization-service.ts:4505 and 4837). SQL: `staff_member_closed_part` and `staff_part_waits`, both last replaced in 0293, the last migration; 0293 holds 0289's whole text plus the new rows. No name is opened by this batch. `corrections`, `dates` and `prepared` are in `staff_part_waits` and `onNoForm` too, and no name opens them. BATCH-267's approval with Take stages stands outside `every(readyFormMember)`, as the notes ask.

**14: done.** hc1 names one text (`INVENTORY_POSTING_IDEMPOTENCY_CONFLICT`). A to-do that cannot be read stays without an amount.

## The merge with BATCH-267
Every conflict keeps both sides. 0284 to 0289 and 0290 to 0293 share one function only, `staff_part_waits`, and it carries both. The database picture holds 0293's texts, with the `released uuid` overload first. Evidence downloads: at most 24 (bound 32). Shard lists of 178 and 177 (bound 250). The three gateway files hold no banned word.

## Controls
6,807 controls, no name twice, every text stands exactly once in its file. None of them sits in a function that 0290 to 0293 replace.

## Small points, none stops the batch
S1. **A goodwill credit given after the first new bill is charged again without a word.** 210.00 issued, taken back, really out from day 5; the bill to day 14 is 270.00 less 210.00 = 60.00 and is issued. Now 30.00 goodwill is given on the old 210.00. The next bill is 480.00 less 180.00 less 60.00 = 240.00 in place of 210.00, and says nothing, because an invoice after the take-back stands. This follows ruling 10 as written. Better: count only a later line that was issued after the credit. Otherwise list it as a limit.
S2. **A second take-back says an old goodwill again.** The 30.00 was said on the first new bill and left off there; then that hand-over is taken back too. Both invoices are now "before the take-back", so the next draft says 30.00 of 210.00 once more, and a person who follows it gives 30.00 twice. The bill itself is right. Rare; a limit for the record.
S3. Several drafts for one part that stand at once (the daily run makes one for each period) each say the same 30.00. That is the ruling; the words could say "on one of them".
S4. One drafted credit with two lines reads "Credits ... are drafted" as if there were two.
S5. A record archived after it was listed keeps its "Open the record" row for up to 40 days.
S6. The row for `fillGaps` in `staff_part_waits` has no control of its own, nor has the form; `staff-finished-goods-closed.test.ts` checks the row and `owner-clicks-price-kind.test.ts:145` the closed form. The ruling asked for a control for each wall: worker and SQL have one, the form has not.
S7. The record docs/execution/packets/BATCH-268.md is still to come. It has to list: two hand-written credits at once, S1, S2, and "Change dates" against Generate (lock order, not new).

## Not checked
No test, control, type check or build was run, nor the page budget. hc1's new text was not seen printed. The rest of BATCH-267 was not read.

## Controls to dispatch
batch-268-goodwill-unsaid batch-268-goodwill-on-later-bills batch-268-goodwill-after-a-void batch-268-given-credit-asked-again batch-268-drafted-credit-asked-again batch-268-by-hand-vanishes batch-268-price-kind-open-for-staff batch-268-gaps-open-for-staff batch-268-price-kind-open-in-sql batch-268-corrections-by-ready-form batch-268-corrections-closed-for-staff batch-268-prepared-closed-for-staff hc1-delivery-on-the-first-way-out
