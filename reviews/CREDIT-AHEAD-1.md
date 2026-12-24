Verdict: ACCEPT
cc5d2df6dbddea06295aaa6e6e65733e2d44eaf0

Code review, round 3, by reading only (nothing was run). Read: the packet's own changes since bcee3090a (392eaceb6, b80cd39aa, 831aec1dc) and the hand-made part of the merge cc5d2df6d. Rounds 1 and 2 stand in this file's history. No blocker.

## The three small fixes: done
1. **Goodwill.** Asked per invoice: 20.00 on the first invoice no longer stops the draft of the second, at the press or at Issue. On its own invoice it still stops the draft, and the advice is now "credit by hand what is still due", no longer "press again".
2. **Rights.** Who may not read the quote is told that the amount could not be worked out, that the draft may be right, and to ask someone who may read the charges. Never "nothing is due", never "remove".
3. **Words.** A refusal names a credit note only to a person who may read it. The rights are read before the transaction opens, so one request holds one connection.
Each has a test on PostgreSQL; the typed note at Issue has its control. 19 controls, each text there once, each named test exists.

## The merge
- **The loop in `arrears.ts`** stops only when the rule gives time back AND the period takes something back. A period that costs nothing more is passed. Same meaning as the line in the review of PAUSE-RENT-1.
- **`billing-generate.ts`** keeps `endedStillTooMuch` and `!ahead` in `standing`, both needed.
- No control of either packet lost its text through the merge.

| Replayed by hand, rule on, 100/400/1,000 and 12 % | Result |
|---|---|
| stopped 18, on from 20, back 40 = 38 days, 1,000.00 billed | 700.00 + 84.00 more: 1,700.00 + 204.00 |
| the same, 2,000.00 billed ahead | 300.00 + 36.00 back: 1,700.00 + 204.00 |
| 200.00 + 24.00 credited before (net 800.00 + 96.00), then on again | 900.00 + 108.00 more: 1,700.00 + 204.00 |
| still out on day 19, stopped | nothing given back |

| Replayed, a rule without this block, hours by meter | Result |
|---|---|
| 210.00 + 400.00 billed, the hours are worth 350.00 | 50.00 is named as a credit |
| the 50.00 credited | nothing more is named, no "credited beside"; 150.00 and 300.00 are billed |

In Customize a pause cannot stand beside time billed ahead, so the first table is held by unit tests only. None of them walks the passing itself: add the case with 1,700.00 + 204.00 billed already (nothing due, nothing back). Not blocking.

**Does this merge need 6cc1a1d93?** Not for its own rule: that fix acts only on early 28-day billing, which is refused beside time billed ahead. The batch does need it. It merges without a conflict; take packet/PAUSE-RENT-1 at b8bfccf5b, which also has the two controls.

## Before the join, not code
The record "BUILT" with finished runs (19 controls, lock order, the day of the credit, PAUSE-RENT-1 merged). Without green runs it does not join.

## What the join must know
**HIRE-CORRECT-1 (c4936be68), the one place where money can go wrong:**
- It counts the credits that a correction asked for and says how much of them is "owed again", for a person to bill BY HAND. Under this packet's rule Generate bills that by itself, because the button's own credit counts as not billed. Together the same time would be billed twice. Credited 300.00 + 36.00 for day 10, corrected to day 12: Generate drafts 100.00 + 12.00, and nothing may ask for 112.00 by hand. So leave its "owed again" and its billing by hand out where `hasBillingUnusedTimeCredit(plan)`. Test exactly this case.
- It leaves the lines of an earlier booking out of the review. `aheadCredits`, `unusedTimeOf` (also its quantity check) and `aheadLines` must read that same filtered list, or a new booking gives back money of the old one.
- Both rewrote `billing-credited.ts`. Its sums are per credit NOTE, this packet needs them per credit LINE: keep `creditsOfLines`.
- A hand-over taken back: Generate refuses with "credit it", so the button gives nothing and an open draft of it cannot be issued. By hand only; that is right, say so in the record.

**REPEAT-BILL-1 (2920e70c4):**
- Conflicts in `quote.ts` and `billing-generate.ts`: keep the block `used` / `ended` and `settled = unused !== undefined || ...`, or the daily run meets `billing.negativeDifference` on every unit that came back early.
- The daily run only bills. Time billed ahead and not used is shown as a reason, never as something to bill, and it presses no credit.
- A draft for time ahead cannot be issued before that time has passed: the run must list it so, not as a failure.

**All:** migration 0272 is used by PAUSE-RENT-1, HIRE-CORRECT-1 and REPEAT-BILL-1; this packet has none. Readers 195, 196, 200, 204, 205 do not clash. Then shards and generated files anew.
