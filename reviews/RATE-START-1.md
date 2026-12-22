Verdict: REVISE
67d934fb44daaacb17aef675a9fd6145b81b2ffa

Round 1. (fec9e6df6, pushed meanwhile, changes only the record: it fills in the gates. No code differs.) Read: the packet's own commits eb37f3177..67d934fb4 and what the merge changed by hand. I ran only pure functions of this SHA in a folder of my own (node directly, no pnpm, no database).
The cheapest-price search is right, every way of billing in pieces ends at the same total, and old rules are byte for byte the same. Two small things must change first. Both are about WHICH prices a long hire gets, which this packet newly fixes to one single moment.

## Blocking
**B1. After billing, correcting the hand-over by minutes re-prices the whole hire at prices published later.** `packages/domain/src/billing/quote.ts`, `opening` (`coverage.active[0]?.start`) and `terms(at)` (`termPins.get(at)`).
The prices already billed are kept under the exact instant the stretch opens. That instant is now the hand-over, so a correction finds no kept price and chooses again from everything published by now. "Applies from" accepts a past day (`rate-prices.ts`, `dayStart`).
- Run here: agreed 4 May 09:00, out 10:00, back after 21 days, billed and issued 1,000.00. Later new prices of 50 / 200 / 800 / 2,000 are published with "Applies from 1 May". With no correction: nothing more. Hand-over corrected by ten minutes, to earlier or later: **1,000.00 more is drafted**. Month by month, the same correction gives 0.00, because those months stand on the agreed start.
- With lower prices the same correction makes the bill negative, so Generate refuses with "needs a credit".
- ADR-0083 says a later source correction is rated "under the original rates"; the publish confirmation says "Issued charges stay as they are." The record lists only "a price that began in between", not this.
- The review page does show 2,000.00 as the rate, but not that the correction caused it.
- Fix: while a time charge has live billed lines, a moved opening keeps the price version (and list assignment) those lines were billed with. Choose anew only when nothing is billed. If the hand-over really moves to a day with other prices, either keep the billed ones too (ADR) or say it in words on the review; name the choice in the record.
- Test: the example above at 0.00 more, both ways, and with lower prices; a hand-over corrected before any bill still takes the prices of its new day. Control: the kept price looked up by the new instant only.

**B2. The page where prices are published tells the owner that a new price reaches a running hire next month. Under the new default it never does.** `apps/web/src/surface-runtime.ts`, the "Prices" panel ("Time that opened before that day keeps the earlier price until its next pricing period opens: each month, unless the rule says otherwise.").
- Every new rule with several prices now has one stretch and no next period. An owner who raises the month price from 1,000 to 1,200 for a hire that stays out a year reads "each month" and bills 1,000 a month to the end. The hint "unless the rule says otherwise" does not say what this rule says; the true sentence is only on the design form, once, perhaps months earlier.
- Fix: say it per rule on this panel, and in the publish, customer price and price list confirmations: for `serviceTerm`, "Time that has already begun keeps its prices until it ends; the new ones are for time that begins on or after this day." Month and 4-week rules keep their sentence.
- Test: the panel and one confirmation for a rule of each kind.

## The money, checked with a search of my own
- **Cheapest price.** My search drops no way at all and shares no code with the engine's search (only its day boundaries). 278 random price sets (2 to 5 prices, day or week missing, 28 days dearer, cheaper or equal to the month, equal ways), four zones, both clock changes, to the minute, up to 130 days: 11,119 hires, **0 differences, never less for more time**.
- **Pauses and short returns.** 10,158 lengths over hires with three gaps from a minute to 20 days: the total never fell.
- **Pieces.** My own run of Generate over the pure charge-set functions: 1,666 hires (7 days, 28 days, monthly, at the end), 6,808 bills, 793 voids, 227 removed drafts, 1,183 corrected hand-overs, 813 corrected returns, with prices unchanged: **every finished hire ended at the exact cent of one single bill.** Four were refused as "needs a credit", after a correction made the time shorter; nothing is taken back silently.
- **Evidence.** 1,497 of those quotes were stored as text and replayed: the same bytes.
- **Old rules.** 75 plans (seven one-price units including both fees, three sets month by month, minimums, cap, ladder, pro rata, five windows), 3,375 quotes on each side of the packet: plans, digests, reader floors and results identical (3,450 lines compared).

## In plain figures (25 / 100 / 400 / 1,000)
- The month price is reached after **15 days and 4 hours** (800 + 100 + 4 x 25). Three weeks out: 1,000.
- With a MONTH price the next charge begins after the calendar month: **31 days** from 4 May, 30 from 4 June, 28 from 1 February (29 in a leap year). With a 28-DAY price of 1,000 it always begins after 28 days.
- One year: 12,000 by the month, 13,100 by 28 days. That is the owner's choice of price, and the form should make it easy to see (BILL-AT-CAP-1 offers 28 days first).
- A month price billed every 28 days gives uneven bills: 1,000 five times, then 900, 900, 900, 700, 1,000, 1,000, 700, 900. Right in total; worth one sentence for the owner.

## Non-blocking
- Speed: ordinary prices on two years take 0.2 s. The step limit no longer limits the TIME: with an hour near 1/21 of a day, one search took 40 to 48 s on this laptop while other searches ran beside it, and one set (14.99 / 327.33 / 1,329.16 / 9,043.14, two years) needed 168,991 steps, so it would be refused. Up to an hour of 1/10 of a day the most was 22,281 steps, 0.5 s. The record's "widest set tried: 32,620 steps, 0.5 s" should name these figures.
- One stretch also joins time with a long gap inside one booking: 14 days, two months back, then 7 days are three weeks, 1,000. That follows from the ruling; tell the owner.
- A meter with one allowance for the whole stretch is billed only at the end, and its charge is named by the hand-over: a hand-over corrected after that bill should be refused by name. Only a drafted plan can have it. Read, not run.
- A hand-over earlier than agreed is refused by the older guard, as the record says; the brief's "2 days early" is therefore tested only as pure arithmetic.

## Tests and controls
- The packet's unit file passes here (9/9), its one-minute promise file too (4/4, 99 s), and `rate-card.test.ts` 18/18.
- All eight new controls: run red, each breaks exactly the tests it lists, with the texts it lists. All 201 control edits on files this packet touched match exactly once.
- `rc1-weeks-cut-at-month-edge` keeps the same mutation (a set without a month price loses its 4-week window) and goes red on its four tests. The other RATE-CARD-1 unit controls were not run again.
- `rate-card.test.ts` on PostgreSQL moved its harness to a helper: the same 10 cases and 43 assertions, now month by month on purpose.
- No control covers B1.

## Join notes
- **BATCH-255 (ebda71724).** Conflicts: `quote.ts`, `canonical-model/billing.ts`, `rate-card.test.ts`, RATE-CARD-1's record and the generated lists. In `quote.ts` keep BOTH sides: `if (explained && choosesRates(c))` around this packet's `lengths` and `from`; losing `explained` brings back up to two extra searches per bill. Reader 147 there is `LAYOUT_FILL_SURFACE_READER` and 145 became 149: take 151 or later here, with the pinned number in `rate-start.test.ts` and its control text "30 !== 147". Shard 221 becomes 243 or later.
- **THREE-IN-ONE-1** joins without a conflict but its texts go stale: `three-in-one-long-rates.test.ts` and `three-in-one-rates.test.ts` expect reasons without ", counted from the hand-over on ...", and its record says "not always the cheapest". Change the words, not the amounts.
- **BILL-AT-CAP-1** (6674802e7 when read) joins cleanly, but it bills early because "prices are fixed at the first moment": it needs B1's fix. Merge the fixed tip into it. Its reader 148 clashes with `DOCGEN_PRICED_SURFACE_READER`.
- **BILL-TAKEN-1** (436e3a656): only generated lists clash in this packet's files. Its readers 145 and 146 must be renumbered.
- **BOOKED-STAGES-1** (bfb630d52): `booked-record-draft.ts`, `render.ts` and `staff-design-screen.ts` clash; keep both. Its many migration clashes come from BATCH-254, not from this packet.

## Not verified
PostgreSQL files, the clicked journey, typecheck, production build, full CI: read, not run. B1 was run on the pure review, not through the page. `rc1-planned-called-billed` red. The gates in the record of fec9e6df6 are its own claims.
