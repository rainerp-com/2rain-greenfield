Verdict: REVISE
7854c738e3db812a1b004c85899b4ab24f43b1aa

Round 2. Read: the packet's own commits after 67d934fb4 and the hand part of the merge of BATCH-254 27350d567 (only the shard list). Pure functions of this SHA were run in a folder of my own (node directly, no pnpm, no database).
Round 1 is answered: B1, B2 and the speed are closed. The two questions the round asked hardest also hold: no time is billed twice or left out, and credits are always said. One route of B1 is still open: a rule made again under the same name after a rollback. The fix is a few lines.

## Blocking
**B3. A rule replaced under its own name re-prices time that is already billed.** `packages/canonical-model/src/billing-charge-set.ts` (`coverageEvidence`: a live time line without `fence.pricedAt` counts as "nothing kept"), `packages/postgres-provider/src/billing-quote.ts` (`prior?.pricedAt && hasBillingServiceTerm(plan)`: the kept prices are dropped when the rule is no longer one stretch), `packages/domain/src/billing/quote.ts` (`windowTerms`).
- How a person gets there: a second time rule on the same record type is refused ("would bill the same days twice"), and "Changing a binding is not available yet". So the way from month by month to one stretch, or back, is: roll the change back, then make the rule again. A new name is refused at the billed hires (`billing.coverageUnknown`). The same name gives the same plan ID and the same charge ID, so neither `unknownCoveragePlans` nor `unaccountedLines` sees it. `billing-binding-rollback.test.ts` already ships a plan ID again with other terms after a rollback.
- The new rule starts with an empty price list. For running hires to be billed, the owner must enter prices from a day before they went out, and will type today's prices. The old ones are not shown any more.
- Run here: 25 / 100 / 400 / 1,000 month by month, agreed 4 May 09:00, out 10:00, 21 days, 1,000.00 billed and issued. The rule is made again as one stretch at 30 / 120 / 480 / 1,200: **200.00 more is drafted for the same three weeks.** At double prices: 1,000.00 more. The other direction (one stretch, then month by month) gives the same 200.00.
- A hire that went out exactly on time is refused instead ("no published price applies on the date it needs one"), because its kept price stands at the agreed start. Until this packet every rule counted from that start, so this case was refused as long as the agreed start itself had not moved. Two starts, the agreed one and the hand-over, open the silent path.
- The confirmation then says "Issued charges stay as they are" and "so does time already billed": not true here.
- Lower prices are safe: "needs a credit".
- Fix: refuse, in `reviewChargeBinding` beside `unaccountedLines`: (a) the rule is one stretch and a live time line has no `pricedAt`; (b) the rule is not one stretch and a live time line has one. The sentence of `versionUnknown` nearly fits ("an earlier version of rate plan ..., void the invoice, then generate charges again"). In normal use every live time line of a one-stretch rule has the key, so nothing else is refused.
- Tests: both directions, out an hour late, dearer prices: refused, nothing drafted; after the void billed once at the new prices. A pure test is enough if the check is a pure function; one case in `billing-binding-rollback.test.ts` would prove the route. One control on the check.

## B1, checked with a model of my own
My own Generate over the pure functions. A separate model says which prices must hold, and my own search (it drops no way, it shares only the day boundaries) says the amount. 1,882 hires, each billed every 7 days, 28 days, monthly or at the end:
- 7,663 bills, 4,000 issued, 1,290 voided (one, or all of them), 326 drafts removed or edited by hand, 3,843 new prices published during the hire (half to double, many with an earlier "Applies from"), 2,790 corrected hand-overs (1,377 of them a second or later one of the same hire), 943 corrected returns, 1,135 unit swaps.
- **15,808 running totals compared: 0 differences.** Every finished hire ended at the exact cent of one single bill at the prices its live bills were made with. 2,603 of those reviews kept a price that a new choice would have changed.
- Live lines of one hire never stood at two prices: the first live one decides, and every later one follows it.
- 131 times the total fell below what was billed: each time refused as "needs a credit", and each time a credit was really owed. Never swallowed.
- 1,608 of the quotes were stored as text and replayed to the same bytes. An older program refuses evidence with `pricedAt` (strict schema) and refuses the rule by its reader rung. The fence is free JSON that nothing compares, so no migration is needed.
- When every bill is voided, or a correction made the only draft stale, the prices of the corrected day apply, as ruled.

## B2
Closed. Panel and all four confirmations say it per rule, and the shown text is part of what is confirmed. The sentences are plain and true, except in the case of B3.

## The search
- Dropping ways is safe while all the started hours of a way fit in the shortest day; I followed the proof, month lengths and clock changes included.
- My search against it: 25,140 hires to the minute, up to 95 days: hours at 1/17 to 1/25 of a day; days of 23 to 30 hours' price; no day price; three zones; windows over both clock changes, the ends of January, March and October, a leap February. **0 differences, never less for more time.**
- The listed limit ("could cost one such hour too much"): I looked for it in 18,600 of those hires made for it (hour 5 to 25, a day at 23, 24 or 25 hours' price or none, a clock change before the end of a long month) and found no case. It needs three rare things at once. The note may stay as it is.
- Speed: about 420 price sets on two years: at most 33,701 steps, 0.25 s. The limit is unchanged. A hire of ten years is refused, loudly, when the prices are nearly in proportion (10 / 240 / 1,680 / 7,200); ordinary ones pass. Add this to the limits.

## Non-blocking
- A voided bill made again with the hand-over unchanged keeps its first prices; with ten minutes corrected it takes the new ones. That follows the ruling; tell the owner in one line.
- A billed hire whose hand-over is corrected to a day before the first published price is refused ("no published price applies"), although its kept price is known: the first review runs without the kept prices. Loud; list it. Read, not run.
- The intro of the Prices panel promises a sentence "under its prices"; before the first price there is none.
- The record's "To move one, publish a new rule" cannot be done beside a live time rule. Say how (roll back, make it again, void or finish the billed hires first).

## Tests and controls
- `rate-start.test.ts` 10/10 here. Nine of the ten controls run red here: each breaks exactly the tests it lists, with the texts it lists.
- `rs1-moved-start-picks-new-prices` is genuine. `rs1-billed-prices-not-kept` (PostgreSQL) was read: its text occurs once, it removes exactly the kept key, and its four tests follow from that.
- The new PostgreSQL file asks the page as well as Generate, and it covers one-price and month-by-month rules.

## Join notes
- **BATCH-257 on BATCH-256 (696149f3f).** Conflicts: `quote.ts`, `billing-generate.ts`, `canonical-model/billing.ts`, `rate-card.test.ts`, RATE-CARD-1's record and the generated lists.
  - `quote.ts`: this packet's `lengths` and `priceCover(segments, lengths, ...)`, and `if (explained && choosesRates(c))` around the push with `countedFrom`.
  - `billing-generate.ts`: BOTH keys: `fence: { ...lineFence({ plan, due, current }, line.componentId), quantity }`. Taking 256's line alone brings B1 back silently; only `rs1-billed-prices-not-kept` and its test would show it. Re-point that control only if the function changes.
  - `billing.ts`: keep `BILLING_LINE_WORDS_SURFACE_READER = 149`. 147 is `LAYOUT_FILL_SURFACE_READER` in ANOTHER file, so that clash shows no conflict: take 153 or the next free after BOOKED-STAGES-1, and "30 !== 147" in the evidence file.
  - Shards 221 and 222 are taken: 252 or later, after BOOKED-STAGES-1's.
  - `owedThrough` (`running-total.ts`) rates on the review's own evidence, so it carries `pricedAt`. Add one test in the join: first of two issued weeks voided, hand-over corrected, prices raised: the week comes back at the old price and `covers` names its days.
  - 256's `chargedBefore` does not see B3 either: same plan ID, same kind of charge.
- **THREE-IN-ONE-1** (in BATCH-255): the four sentences the record lists. `owner-clicks-rental-designs.ts:86` ("3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.") stays: it is the design's example, and this packet's clicked test passes with it.
- **BILL-AT-CAP-1** (cac39212a): merges this tip with conflicts only in `rate-hires.ts` (keep both sides) and generated lists. Then remove the `todo` in `bill-at-cap-corrected.test.ts`. Its `reachOf` gets its values from `windowTerms` after the merge: right. Its search hook stays true under the new search. Its reader 148 and migration 0237 are taken. Its "publish a new rule" note has the same gap as B3. Run again: `bc2`, `bc3`, both `rs1` controls of this round.
- **GENERATE-POOL-1** (b5b94ec2e): the same three code conflicts as BATCH-256, no other. Reading the quote on the held connection changes nothing here. Run `rate-start-corrections` after the join.
- **BOOKED-STAGES-1** (3a807bbce): also the import list of `booked-record-draft.ts` (keep both). Its rule on when charges may be generated does not touch prices.
- **EARLY-OUT-1**: not pushed when I looked. The first charged moment may then lie before the agreed start; the kept prices must follow the first bill, not the agreed start. Test: billed, then the hand-over corrected across the agreed start, both ways, prices raised in between. Start it on the tip that closes B3.

## Not verified
PostgreSQL files, the clicked journeys, typecheck, production build, full CI: read, not run. The route of B3 was run on the pure functions with the guards' own code; the rollback and the second go-live were read in `billing-binding-rollback.test.ts`, not clicked. `rs1-billed-prices-not-kept` red.
