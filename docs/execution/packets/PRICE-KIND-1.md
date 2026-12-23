# PRICE-KIND-1 — a price for a kind, for one thing, for one customer's kind or for one record; a price left out is not charged

Status: IN PROGRESS (design, ready to read; the build goes on)
CI tier: pending full
Branch `packet/PRICE-KIND-1` from `packet/BATCH-263` 088454c48. Money: Critical. One migration (0295), one surface reader (206). No permission, table, ledger account, tax rule, new Customize change kind or dependency.

## What exists
- One price store: `billing_rate_tables` (a whole set of prices for everyone, one customer or one price list, by `selector`) and `billing_list_assignments`. One rule chooses (`selectTable`), one engine charges the cheapest combination, prices are pinned at the first bill. The rate rule of a record type is a `billingPlan`; its three price actions publish.
- RATE-CARD-1 names the gap ("a price by item or class ... a new selector is a money ruling and a migration"), PRICE-FORMS-2 stopped on a price for one record. Both rulings are now given. No branch has built either.
- The price lists of sales order lines (PRICE-SOURCE) price goods by quantity, not time. They are another engine and are not touched.

## Design
1. **The rule says what it prices by** (`bindings.pricedBy`, optional): `item` = what a tracked booking role hands over, or a link of the billed record; `group` = a link on that item, or on the billed record itself. Read by stable ID. A rule without it keeps every byte, digest and reader.
2. **New selectors in the same table:** `record`, `customerItem`, `customerGroup`, `item`, `group`, beside `priceList` and `base`. On such a rule a customer's price names the item or the group; the bare `customer` selector is refused there, because the ruling gives it no place.
3. **Which wins:** record, customer + item, customer + group, item, group, then the list (the customer's price list by its priority, then everyone). Within one selector the newest day wins and an ended one never brings back an older one, as today.
4. **A price left out.** On such a rule a set may leave out time prices, never all of them. What is left out is not offered to the engine: 3 days with only a week price of 600.00 cost 600.00. Nothing is taken from another level, unless the rule says `gaps: 'fromList'`; then exactly the missing ones come from the list level, and both sets are pinned.
5. **A record's price** has no first day: it holds for the whole record. It may be typed, or be a percentage off the set that applies now; the stored set then keeps the percentage and the prices before it, and is refused when the arithmetic does not agree (half up, to the cent, each price). Taking it back publishes an ended successor.
6. **Whose unit.** The first unit handed over on the booking (its first use not voided); before that the one booked now. So an exchange keeps the price, as the ruling says; a person who wants another agrees a price on the record. A rule by a booked role with nothing booked is refused by name, never charged from the list.
7. **Frozen.** Pins work as today: from the first bill on, a billed stretch keeps its set, also when the unit's kind is changed later. Pinned sets are always returned with the record's terms.
8. **The database** resolves item and group itself, from the stored record, booking and links, in the snapshot that reads the prices: `billing_quote_terms_for` (one call for a record or a page; same checks as `billing_quote_terms`, same company). `billing_publish` is restated whole with one more condition: a `record` price is published only from that record.
9. **Said.** The record page, the review of Generate and the invoice line name the source and what it leaves out: "Price for Large pumps, which has no daily price." Names are read with the reader's own rights; without them "its kind".
10. **Forms.** The price rule form gets one choice, "Prices are" (the same for all / by the booked one and its kind / by a linked record). The page's Prices panel gets a form for each level; an amount may stay empty. The assistant drafts the same member.

## Two trades
Rental: units of a booked role, and their kind. Services: an hour of work by kind of work, a link on the job, no booking.

## Reader's questions
- Is refusing a customer's bare price on such a rule right (2), or should it stand between the customer's kind and the unit's own price?
- The kind before the customer's price list (3) is the ruling to the letter: a customer on list GOLD still pays the kind's price.
