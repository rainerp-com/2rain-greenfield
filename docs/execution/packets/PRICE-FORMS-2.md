# PRICE-FORMS-2 — a customer's own price and price lists by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/PRICE-FORMS-2` from `packet/RENTAL-FORMS-1` 61146fa4a. Money: Critical. No migration, reader rung, permission, grant, Customize change kind or AI exception.

## What existed, what was missing, what this builds
- The gap is real: RENTAL-FORMS-1 has a form for the price for everyone only; Override and Assign needed a typed JSON text, and that text showed raw on the record.
- **The brief's premise is partly wrong.** It calls Override price "one record". The engine has no price for one record: a price is for everyone, one customer, or one price list (`BillingRateTableSchema`, `billing_quote_terms`), and Override publishes the last two. See the stop below.
- Built, on the record page of any type with a price rule: (1) a price for this record's customer; (2) a price on a named list; (3) giving this customer a list; each with an optional last day; (4) one sentence saying which price applies and why; (5) the stored text in words; (6) a new review when charges changed after the review.
- The bare Override and Assign commands are hidden from a person who has the forms, as Publish already was.

## STOP on one part: a price for one record (not built)
ADR-0083 (accepted, line 48) fixes the order: customer, then the list with the highest priority, then everyone. A record price adds a rank above the customer: a money ruling, not a form. Once ruled it needs a `record` selector, a new read of `billing_quote_terms` that takes the record (migration), the refusal of a record price published from another record, and the control "an override surviving on another record", which cannot be written today. Until then every confirmation says the price is for all of the customer's records, "not only this one".

## Claims
1. The customer is never typed or posted. It is the one the rule bills, read by the quote's own role read; the confirmation names whom the STORED proposal is for and refuses when that is not this record's customer.
2. The amount, unit, days, customer and list a person confirms are read back from the stored proposal, and exactly that record revision is published, by the rule's existing Override or Assign action. Nothing published is edited.
3. The reason comes from the billing engine's own selection (`selectTable`), run on the rows the quote reads; before a confirmation the proposal is added to them.
4. The list given last comes first: the form sets the priority above all earlier ones. List names are stored in one spelling ("gold" is "GOLD").
5. The database shows a list's prices only once the customer has the list, so the review of a new list says "if it has a price", and the page says afterwards when it has none.
6. Confirming a Task whose step was previewed (today: Generate charges) works the preview out again. If anything shown differs, nothing runs, the page says so and shows the new figures to confirm. A retry of a confirmed Task is replayed, not asked again.
7. A price rule's stored text shows as "Last entered here: CAD 40.00 per day for one customer, from ..." and is no longer a box on the ordinary create and edit forms.

## Controls (`test/evidence/PRICE-FORMS-2.expected-red.json`)
CONTROLS_RESULT
- `pf2-price-of-another-customer`, `pf2-wrong-customer-stored`, `pf2-last-day-charged`, `pf2-changed-price-charged`, `pf2-reason-is-the-price`, `pf2-price-without-permission`.
- RENTAL-FORMS-1's `rf1-price-unit-shown`, `rf1-price-cents-shown` and `rf1-price-without-permission` follow their code to its new place (same mutation; the first two also break one new test).

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
GATES_RESULT

## Not verified
NOT_VERIFIED

## Gaps left, listed
- A price published in the moment between the second look and the charge itself still goes through; the draft invoice shows it before issue. Closing it needs the reviewed figures inside the Generate request.
- No page lists all price lists or offers them to pick; a list's name is typed. That needs a new database read, so a new database grant.
- A price cannot be entered for a customer without opening one of their records.
- Two lists given to one customer at the same moment can get equal standing; the engine then refuses to charge, and the page says so.

## Decisions
- No price for one record (above). No migration, to keep the database read and its grants as they are.
- The wording moved from `rate-prices.ts` to `rate-price-words.ts` (customization), so the record page and the forms share it.
- Outside my topic, kept small: the Task confirmation in `surface-composition.ts`; `priceProposalFieldIds` in `surface-contract.ts`; `field-value-format.ts`.

## Test it yourself
1. Follow RENTAL-FORMS-1 steps 1 and 2, so a record type has a price rule with a price, and open a record that names a customer.
2. Press "Show prices". Under "A price for <customer> only" type an amount and a day, Review. Read whom it is for and why it applies, then Confirm. Open another customer's record: its price has not changed.
3. Under "A price on a price list" enter a list name and an amount, confirm. Then on a customer without an own price, "Give <customer> a price list" with the same name. The sentence at the top changes to the list's price.
4. Press Generate charges and stop at the review. In a second window publish another price that applies to it, from another record. Confirm in the first window: nothing is charged and the new amounts are shown.
5. Or run it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/customer-price-form.test.ts`
