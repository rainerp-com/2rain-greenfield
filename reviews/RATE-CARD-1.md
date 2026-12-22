Verdict: ACCEPT
c5c4736409966da27b6d48d5e8a1581d24c7ab63

Round 2. Read: the five commits d4175e954..c5c473640, plus the engine files they rest on. I ran only pure functions of this SHA (git archive, node directly, no pnpm, no database): the unit file (18/18), seven of the eight controls, my own prices against a search of my own, and a before/after comparison with d4175e954 and 3fe4ec9f6.
B1, B2 and B3 are closed at the cause, and I found no new silent defect. One question of money is open for the owner: a late hand-over.

## The three blocking defects of round 1
- **B1 closed.** Several prices without a month price write `pricingWindow: 'fourWeek'` (`booked-record-draft.ts:414`). 35 days at day 100 / week 400 cost 2,000.00 (was 2,300.00); 56 days with 4 weeks at 900 cost 1,800.00 (was 2,100.00). The month-window sentence is in the form, the preview, the drafter text and the approver's text, from one file.
- **B2 closed.** "Took over" now needs the earlier bills to be the engine's own price of the time before, without that rate (`rate-price-words.ts:201`). 9, 10 and 30 days no longer say it; 21 days does. In 10,380 bills of mine (six price sets, every 7 days, every 28 days, monthly, 1 to 70 days) 874 said it; no sentence had a wrong billed amount, bill amount or sum.
- **B3 closed.** Bills that are only worked out are "will be on the bills before this one"; "billed already" comes from stored lines only (`billing-generate.ts:658`). Generate itself has no planned lines, so an invoice never carries "will be".

## Amounts I worked out (25 / 100 / 400 / 1,000; handed over at the agreed start, 4 May 2026)
| Out | hour+day+week | day+week | hour+week | all four | week only (one price, unchanged) |
|---|---|---|---|---|---|
| 1 hour | 25 | 100 | 25 | 25 | 400 |
| 6 hours | 100 | 100 | 150 | 100 | 400 |
| 5 days | 400 | 400 | 400 | 400 | 400 |
| 9 days | 600 | 600 | 800 | 600 | 800 |
| 21 days | 1,200 | 1,200 | 1,200 | 1,000 | 1,200 |
| 31 days | 1,900 | 1,900 | 2,000 | 1,000 | 2,000 |
| 35 days | 2,000 | 2,000 | 2,000 | 1,400 | 2,400 (five weeks are 2,000) |
| 38 days | 2,300 | 2,300 | 2,400 | 1,400 | 2,400 |
| 56 days | 3,200 | 3,200 | 3,200 | 2,000 | 3,600 (3,200) |
| 100 days | 5,800 | 5,800 | 6,000 | 3,500 | 6,800 (6,000) |

- Every hour from 1 to 2,400, five starts (4 May, 31 January 2026, 31 January and 1 February 2028 for the leap February, 20 October), Edmonton: the three sets without a month price never cost more than my cheapest combination, and no price ever falls when time grows. Toronto over both clock changes: the same for the combinations that finished (all three sets from 20 October; hour+day+week and hour+week from 20 February).
- Billed once or in pieces (every 7 days, 28 days, monthly; 1 to 100 days, some with an hour less or five more): the same total in all 420 cases of each of the 19 set-and-start pairs that finished (two of them in Toronto over the autumn change); no negative bill. Billed, then the return corrected to a later day: 444 of 444 agree.
- One price: 28 plans (7 units x 4 schedules), their digests and quotes are byte-identical to d4175e954 and to 3fe4ec9f6. Four sets WITH a month price: plans, input digests, result digests and the rest of the quote are identical to d4175e954.
- Issued invoices: nothing rewrites a stored line or reason. The window is part of the plan, so a rule that is live keeps the one it was approved with.

## For the owner before a first customer (not blocking: form, preview, approver and record say it)
**The pricing months and 4 weeks count from the AGREED start, also when the hand-over is later.** The record gives one example of 19 days. It is wider than that:
- One hour late, then out exactly five weeks at day 100 / week 400: 2,100.00, not 2,000.00. Three days late: 2,300.00.
- Three days late, out 31 days, all four prices: 1,300.00, not 1,000.00. 15 days late: 1,900.00.
- All four prices, three weeks out: still 1,000.00 up to 10 days late from 4 May; 1,100.00 at 11 days, 1,400.00 at 19 days (1,500.00 from 1 April).
- Of all pairs of 0 to 27 days late and 1 to 60 days out, 997 of 1,680 cost more than their cheapest combination with the four prices, and 702 of 1,680 with day/week.
Agreed for 35 days, handed over 10 minutes late and back before the agreed end: 2,000.00, nothing extra. Back 10 minutes after it: 2,100.00. The invoice shows the two parts but not why it was split. This is the engine's old rule, not this packet's; the owner's words ("3 weeks but monthly is cheaper") are not met in the last case. Round 1 and the ruling said "from the hand-over"; the packet is right that this was untrue.

## Non-blocking
- Record, B1: "the owner's four prices: largest difference 0.00" holds only for the three dates it names. From 20 February, 39 or 40 days cost 1,800.00; a week, two days and then a month from 1 March cost 1,600.00, so the difference is 200.00. From 20 October, 76 days: 100.00. The ruling asked for the largest one: put 200.00 in the record. The comment in `rate-card.test.ts` ("from months of 28, 30 and 31 days") has the same gap: its 28-day month is the last window and nothing follows it.
- "4-week period" is also said for a plan whose window is a week or a day (`rate-price-words.ts:239`). Only a plan drafted outside this form can have that. Say the window's own name.
- Without a month price the form and preview still explain how long a month is. Harmless.
- "A way out should be to correct the agreed start before billing; not run" is honest, but should be run before the owner is told so.
- Still true from round 1: all prices 0.00 give no note; one week price alone keeps its month edge (five weeks 2,400.00), named for the owner.

## Controls
- All 199 control edits that point at files touched this round still match exactly once. No older test, control or limit is weaker; the changed test lines only gain cases or read the new words.
- I ran the seven unit controls red in a copy: each breaks exactly the tests it lists, with the texts it lists. `rc1-weeks-cut-at-month-edge` and `rc1-took-over-said-again` remove what they name. `rc1-planned-called-billed` needs PostgreSQL: read only; its edit makes the planned part always empty, which is the old defect.

## Join notes
- **BILLING-FOLLOWUPS-1** (7d029c2e3; its round 3 is still to come): one conflict in code, `charge-so-far.ts`, `untilNothingIsDue`. Keep both: `const drafting: BillingChargeLine[] = [];` and `const reasons: string[] = [];`, and return both. `billing-generate.ts`, `billing-quote.ts` and `quote.ts` join by themselves; check that `chargeReasons` still gets the live lines that are not in `storedIds`, and that `against` still reads `stored.lines` of its own rule only. Conflicts in `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts` are generated lists.
- **HOURS-TO-BILL-1** (54652979e): no conflict in code, but git joins it silently with TWO meanings of 145: `BILLING_LINE_WORDS_SURFACE_READER` here (`billing.ts:71`) and `DOCGEN_TIME_SURFACE_READER` there (`document-generation.ts:119`). BATCH-254 uses 145 and 146 for operation readers. Renumber by hand, with the pinned numbers in the tests.
- **THREE-IN-ONE-1** (0997a8ab5) has merged exactly this tip and changes no product code; its record already says "not always the cheapest". If the owner changes the start of the months, its figures move too.
- Rules drafted on d4175e954 without a month price and not yet live must be drafted again; none is released.

## Not verified
PostgreSQL files, the clicked journey, `rc1-planned-called-billed` red, typecheck, full CI: read, not run. A late hand-over over a clock change. My searches with other prices than 25 / 100 / 400 / 900 / 1,000.
