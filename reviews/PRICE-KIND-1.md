Verdict: REVISE
c68ecc7c9fb6837f8f1c775dd16f7cb3fed37503
Design read: GO WITH CHANGES

By reading only, against origin/packet/BATCH-263 (088454c48); no code was reviewed for landing. The right place: the one price store, the one rule that chooses, no second engine. 1 to 7 are binding, silent wrong money first.

## Changes
1. **A running hire's price can still move: the kind has no date.** Every price has a day it applies from; the unit's link to its kind has none. Pins begin at the first bill. So a unit moved from Large to Small on day 5, before a first bill on day 7, is charged as Small from day 1: 330.00 instead of 600.00 for the week. In a rule priced by month or week of its own, every NEW period reads the kind of that day, so the price also changes between two bills. The brief says frozen at the hand-over. Take the unit AND its kind as they were at the hand-over (stored with that event, or read from the record's own change history at that moment); if neither can be done without a table, say so and stop. Test: kind changed before the first bill, and between the first and the second.
2. **A record's price "without a first day" needs one the engine cannot step past.** `selectTable` skips a set whose `effectiveFrom` is later than the opening. If it is the record's start and the start moves earlier (EARLY-OUT-1, HIRE-CORRECT-1), the agreed price is skipped without a word and the kind's price is charged. Use one fixed day before every record, and test a start that moved back.
3. **A record's price agreed after the first bill.** Under one stretch (`serviceTerm`) the first pin prices the whole hire, so a price agreed on day 10 would be published, shown, and never used. Refuse it once something is billed, naming the bill, or say exactly from which period it counts. The page must never show a price that does not apply. The same for taking it back.
4. **The percentage of which set?** "The set that applies now" is wrong for a booking in January made in December, when new prices begin on 1 January. Take the set of the record's first moment. And a percentage worked out for a small pump stays when, before the hand-over, a large one is booked instead: 10 % off 330.00 for a 600.00 machine. When what the rule prices by changes before the hand-over, say so and ask for the agreed price again.
5. **The list page would mix two kinds.** Terms are read once for each CUSTOMER of a page (`billing-quote.ts`: `rowRead(termsScope:customerId)`, `pageBatchedRead(…, customerId)`, `billing_quote_terms_page`). Two hires of one customer, a small and a large pump, would get the same terms. The key must be the record. Test: that page, "charge so far" beside each. Also: `billing_quote_terms`, its page form and `rate-prices.ts` (two calls) answer with the list price for such a rule. In 0295 make the old functions refuse a plan with `pricedBy`; never a silent list price.
6. **Falling through to the list must be said.** A unit with no kind, a kind with no price, a kind whose price ended or was merged into another: today's order gives the list price. The ruling allows it, but the page and the review must say "no price for Large pumps; the list price is used", before the first bill. The merge guard of 0257 refuses a customer with agreed prices: extend it to an item, a kind and a record.
7. **Which action publishes.** 0068 sends every selector that is not `base` to the override action. A price for an item or a kind is a price for EVERYONE and belongs to the publish action; customer and record prices stay with override. Generated rules share one right today, a designed rule may not: there a person who may give one customer a price could set it for all. The database also checks that the item, kind and customer belong to this company and that the selector's kind fits the rule; a rule without `pricedBy` refuses all five new kinds.

## Exactly one price
- The order is the ruling's, and within a level the newest day, then the newest publication. An equal pair still refuses ("Ambiguous"): keep that and name the two sets.
- Two units of different kinds on one record (a set, a pool, a class, two roles): the design is silent. Refuse the rule there by name, or one unit's price is charged for both. More than one booking on the record: the one with a use that is not void, else the live one; the page names it.
- **Left out prices:** `publishRateTable` demands every slot. Relax that only for time prices of a rule with `pricedBy`; percentages, minimums, caps and meter prices stay required. A minimum or cap whose time price is left out is refused. Zero is not "left out".
- **Gaps from the list:** two sets, two pins for one opening. The replay digest must hold both, and the page says which amount came from where. With nothing at the list level either, the price is left out, not zero.

## 28 days, early billing, rounding (worked out by hand)
Small 90/330/840, large week 600, 28 days 1,500, 12 % where a fee stands:
| Case | Worked out | Amount |
|---|---|---|
| large, 3 days | 1 week | 600.00 |
| large, 7 days and 1 hour | 2 weeks | 1,200.00 |
| large, 15th day begins | 3 weeks 1,800, so the 28-day price | 1,500.00 + 180.00, once, early |
| large, 30 days | 1,500 + 1 week | 2,100.00 |
| small, 15 days | 2 weeks + 1 day | 750.00 |
| small, 16 days | 2 weeks + 2 days = the 28-day price | 840.00, early |
| small 10 % off, 16 days | 81.00/297.00/756.00: 594 + 162 | 756.00 |
| gaps from the list (90.00), large, 3 days | 3 x 90, under 600 | 270.00 |
The early bill and the cheapest rate must read the SAME set: `priceReachedRefusals` looks at the rule, not at the set, and "several time prices" may now be one. A kind with no 28-day price: every 28 days at the latest, 4 x 600 = 2,400.00, early when the 22nd day begins. Test it. Rounding: half up for each price, once at the agreement; the hire's cents by the running total as today.

## What a person sees
- **The invoice line is stored and goes to the customer.** "Names are read with the reader's own rights" cannot hold there: the name is written with the right of whoever pressed. Put on the line only the kind's or item's own name and what it does not have, never the list's name, the percentage off or the price before it. On the page, prices stay under the quote right; a refusal ("nothing is booked") never holds an amount.
- "Its kind" without a name: right.

## Turning it on in a running app
The digest of a rule covers its bindings. Adding `pricedBy` makes it another rule: every published price (list, customers, base) is no longer found, and a hire partly billed is refused as "an earlier form of this rule". That is safe, not silent, but the approver must read it first: how many prices are to be entered again, which customers' own prices end, how many hires run. A new rule beside the old one is the usual way.

## Your questions
- **A customer's bare price refused:** right, it has no place in the ruling; one flat price for every kind is what this packet ends. The sentence names the way: a price for this kind, or a price list.
- **Kind before the customer's price list:** to the letter, yes. But GOLD then gives nothing on any kind that has a price, and there is no "GOLD price for large pumps". It is the owner's to confirm (below). Build it as ruled; the page says that the list was passed over.

## Bytes, older release, rights
A rule without the choice keeps bytes, digest and `selectTable`'s order: prove it with one stored quote digest too. Reader 206 is right. Rollback: the older rule has another digest and reads none of the new sets, but the row of pins stays; an older program must refuse a pin with a second set in words, not fail. No right, account, tax or table: agreed.
**Second trade:** an hour of work billed by clocked time may not run through this engine at all. Prove it with the path such an app really uses, or name another.
**Join:** FEE-28-1, PAUSE-RENT-1, this, HIRE-CORRECT-1, CREDIT-AHEAD-1. All touch `billing-generate.ts` (`chargeReasons`); this one alone changes `billing-selection.ts` and `terms()` in `quote.ts`.

## For the owner
Should a customer's price list come before the general price of a kind? As ruled, no.

Not verified: nothing was run.
