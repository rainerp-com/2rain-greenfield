# PRICE-KIND-1 — a price for a kind, for one thing, for one customer or for one record; a price left out is not charged

Status: IN PROGRESS (code final; the gates run)
CI tier: pending full
Branch `packet/PRICE-KIND-1` from `packet/BATCH-263` 088454c48. Money: Critical. Migration `0272_priced_by` (the next number without a gap; the join renumbers), surface reader 206, shards 302 and 303. No table, permission, ledger account, tax rule or dependency.

## What it is
1. A price rule may say what its prices go by: `bindings.pricedBy` with `item` (what a tracked booking hands over, or a link of the billed record) and `group` (a link on that item or on the record). A rule without it keeps its bytes, digest and reader.
2. Same price store (`billing_rate_tables`), new selectors: `record`, `customerItem`, `customerGroup`, `listGroup`, `item`, `group` beside `priceList` and `base`.
3. **Which wins:** agreed on this record; the customer's price for this one, then for its kind; the price list given to the customer; the one's own; its kind's; the price for everyone.
4. **A price left out is not charged.** Never all of them, never a percentage, minimum or cap. It is not taken from another set, unless the rule says "fill gaps from the list": then exactly the missing ones come from the price for everyone, and both sets are pinned.
5. **Frozen at the hand-over:** the unit, its kind (read from the record's change history at that moment) and the prices published by then. An exchange for another kind keeps the price. No table was needed.
6. **A price agreed on one record:** typed, or a percentage off, each price half up to the cent; the set keeps the percentage and the prices before it. It holds from before every record, so a start moved back keeps it. Agreed or taken back after a bill, it counts from the first time not billed, and the page says from when. If another kind is booked before the hand-over it is refused until agreed again.
7. **The database** finds item, kind and customer itself, in the snapshot that reads the prices, for each record of a list page. The older functions refuse such a rule. It takes a price only for this company, only for what the rule goes by, a record's price only from that record, and a price for an item or a kind only through the publish action.
8. **Said:** the page, the review and the invoice line say whose price it is and what it lacks. The invoice line never holds a list's name, a percentage or the price before it. When nothing closer exists, the page and the review say that the price for everyone is used.

## The brief's figures, on PostgreSQL
| Case | Amount |
|---|---|
| large (600 a week, 1,500 for 28 days), 3 days | 600.00 |
| large, 7 days and an hour | 1,200.00 |
| large, 30 days | 2,100.00 |
| small (90, 330, 840), 3 / 15 / 16 days | 270.00 / 750.00 / 840.00 |

Two trades: units of a booked role by size (`price-kind`), and visits by kind of work, with no booking (`price-kind-work`). Clocked hours are billed by another road and are not covered.
Bytes: authored design, compiled release and quote digests of an app without the choice are the same on the base and here (`73febde833a1…` from the base is pinned in the unit test).

## Controls (`test/evidence/PRICE-KIND-1.expected-red.json`)
@@CONTROLS@@
Re-pointed because the line they break moved, meaning unchanged: `pf2-price-of-another-customer`, `pf2-after-last-day-hidden`, `pf2-list-holders-untold` (PRICE-FORMS-2), `rc1-price-of-set-replaced` (RATE-CARD-1), `rs1-months-from-agreed-start` (RATE-START-1).

## Gates
@@GATES@@

## Not verified / gaps
- Full CI has not run. The rest of the language coverage check needs a full run's identity.
- A customer's price without a kind or an item is refused on such a rule; a price list is the way.
- Prices are typed from a record that has the kind; there is no page with all kinds.
- A link made in Customize cannot be filled on records that exist (LINK-SET-LATER): give the kind when the unit is made.
- A kind is a linked record, not a choice field. A kind merged into another while a hire runs: the hire keeps the old one.
- A running rule cannot gain the choice: a new rule is made and its prices are entered again. The approver reads this.
- Two equal prices are refused as ambiguous, but both are not named.
- A rule priced period by period takes a late agreed price from its next pricing period.

## Decisions
- Migration 0272, not 0295: the runner refuses a gap; the ruling allows it.
- Kinds in one record that differ (a set, several roles) are refused by name; one is never priced for all.
- A bare customer price is refused on such a rule: the ruling gives it no place.
- Gaps are filled from the price for everyone only, never from a customer's list.
- Prices published after a hand-over do not price that hire, unless none existed then.

## For the owner
- A customer's price list comes before the general price of a kind (ruling of 21:25Z). Say so if you want the kind first.

## Test it yourself
1. Customize: make "Sizes", then "Machines" with a link to Sizes, then a booked record type for Machines. Make a price rule per day, week and 28 days; at "Its prices are" choose "Can differ for each Machines, and each Size of Machines". Approve each.
2. Make size Large, machine Loader 7 of that size, and an order. Hold and confirm Loader 7.
3. On the order press "Show prices". Under the kind's price leave the day empty, type 600 for the week and 1500 for 4 weeks, press Review, then Confirm.
4. Hand over, return the same day, press Generate charges. You should see 600.00 and "Price for Large; it has no daily price, so at least one week is charged". The draft invoice says the same.
5. On another order agree 10 percent off for that order alone: only that order changes.

## Join
After PAUSE-RENT-1, before HIRE-CORRECT-1. Shared places: `chargeReasons` in `billing-generate.ts`, `terms()` in `quote.ts`, `billing-selection.ts`. Migration 0272 restates `billing_publish`, `billing_quote_terms`, `billing_quote_terms_page` and `require_record_archivable` whole: a later packet that changes one of them must carry both changes.
