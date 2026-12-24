Verdict: ACCEPT
acec9c157d9280cc2ffdcb1aa0f7a58216635deb

Read: cd1373599 only ("goodwill given after the first new bill is said too"). acec9c157 after it touches test helpers and one unit test. By reading; no test, control or database was run. Amounts are worked out by hand: 30.00 a day, bills every 7 days, 210.00 issued for the hand-over that was taken back, really out from day 5.

## What it does
Each new line keeps `credited`: all that was credited on taken-back lines of its part when it was drafted. The sentence says: credited now, less the largest `credited` on an issued line that was not voided (`notTakenUp`, billing-generate.ts).

## The eight questions
1. **Goodwill after the first bill: right.** Day 14: 270.00 less 210.00 = 60.00, issued, counted nothing. 30.00 goodwill. Day 21: 480.00 less 180.00 less 60.00 = 240.00, says 30.00, counts 30.00. Once it is issued, day 28 (210.00) is silent. Tested.
2. **A second goodwill: right.** 20.00 more after that: 50.00 less 30.00 taken up, so the next bill of 230.00 says 20.00, and the one after is silent. Not tested.
3. **The bill that took it up is voided: right.** Its line no longer counts, so the 30.00 is said again. If a later bill counted 50.00 and is voided, and the one with 30.00 stands, 20.00 is said. The first case is tested.
4. **A credit note voided after a bill counted it: it can hide a new credit.** See S1.
5. **Two take-backs: right, and better than before.** The bill that counted the 30.00 stands, so it is not said again (round 3, S2, is solved). If that bill of 90.00 is itself credited in full, the next draft says 90.00 of 300.00; the first 30.00 is left out although it is charged again too, when nobody had lowered that bill. Rare.
6. **Lines from before this commit** count as 0.00: the credit is said once too often, never too seldom. There are none in practice, because a take-back that charges ask about comes with this same batch.
7. **No comparison and no digest holds the new value.** `sameFence` names its fields one by one; the state digest, the quote digest, the due list's digest, the supply key and the issue fences do not contain it. The database stores the fence as it comes and checks no keys (0239). So a draft from before is neither refused nor made twice.
8. **The amounts billed cannot change.** `credited` is read in one place, `notTakenUp`, and that gives words only.

## Small points, none stops the batch
S1. **Question 4, with amounts.** 30.00 credited before the first bill; day 14: 270.00 less 180.00 = 90.00, counts 30.00, issued. The credit note is voided. Day 21: 480.00 less 300.00 = 180.00, issued; it gives the 30.00 back and counts nothing. Now a new goodwill of 30.00. Day 28: 690.00 less 450.00 = 240.00 in place of 210.00, and nothing is said, because the first bill's 30.00 is still the largest. A new one of 20.00 is silent too; of 40.00 only 10.00 is said. If no bill lies between the void and the new credit, silence is right. Repair: take `credited` of the newest issued, unvoided line of that part (order of `stored.sets`), not the largest. Every bill brings one running sum up to date, so the newest one tells the truth. Otherwise a limit in the record.
S2. **A draft that stands from before the credit says it although it did not count it.** The draft of 60.00 stands, then 30.00 goodwill is given. Until the next Generate or daily run, "Ready to check" says 30.00 on that draft. Whoever lowers it by 30.00 and issues it reads the 30.00 again on the next bill (240.00) and may give it twice. Not new. Repair: `chargedAgainOn` goes by the `credited` of the draft's own lines, less what issued bills took up.
Both concern the sentence only; every bill's amount follows the ruling.

## Controls
In BATCH-268's file, and in all 89 controls on the two changed files, every text stands exactly once (by script). By reading, the four goodwill controls and the one for the form go red for the sentence they name.

## Not checked
No test, control, type check or build was run. Cases 2, 4, 5, S1 and S2 have no test.

## Controls to dispatch
batch-268-goodwill-unsaid batch-268-goodwill-on-later-bills batch-268-goodwill-after-a-void batch-268-goodwill-after-the-bill batch-268-price-kind-on-the-form
