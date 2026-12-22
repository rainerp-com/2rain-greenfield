# PRICE-FORMS-2 — a customer's own price and price lists by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51054135730
Branch `packet/PRICE-FORMS-2` from `packet/RENTAL-FORMS-1` 61146fa4a, its review round merged at 06c438549. Money: Critical. No migration, reader rung, permission, grant, Customize change kind or AI exception.

## What existed, what was missing, what this builds
- The gap is real: RENTAL-FORMS-1 has a form for the price for everyone only; Override and Assign needed a typed JSON text, and that text showed raw on the record.
- **The brief's premise is partly wrong.** It calls Override price "one record". The engine has no price for one record: a price is for everyone, one customer, or one price list (`BillingRateTableSchema`, `billing_quote_terms`), and Override publishes the last two. See the stop below.
- Built, on the record page of any type with a price rule: (1) a price for this record's customer; (2) a price on a named list; (3) giving this customer a list; each with an optional last day; (4) which price applies, why, and what follows it on each later day; (5) the stored text in words; (6) a new review when charges, prices or lists changed after the review.
- The bare Override and Assign commands are hidden from a person who has the forms, as Publish already was.

## STOP on one part: a price for one record (not built)
ADR-0083 (accepted, line 48) fixes the order: customer, then the list with the highest priority, then everyone. A record price adds a rank above the customer: a money ruling, not a form. Once ruled it needs a `record` selector, a new read of `billing_quote_terms` that takes the record (migration), the refusal of a record price published from another record, and the control "an override surviving on another record", which cannot be written today. Until then every confirmation says the price is for all of the customer's records, "not only this one".

## Claims
1. The customer is never typed or posted. It is the one the rule bills, read by the quote's own role read; the confirmation names whom the STORED proposal is for and refuses when that is not this record's customer.
2. The amount, unit, days, customer and list a person confirms are read back from the stored proposal, and exactly that record revision is published, by the rule's existing Override or Assign action. Nothing published is edited.
3. The reason comes from the billing engine's own selection (`selectTable`), run on the rows the quote reads; before a confirmation the proposal is added to them. An ended price or list never brings back an older one (the engine's old rule, unchanged), so the confirmation names the day and amount that follow a last day or an already published later price, and the page lists the day an entry was really replaced.
4. The list given last comes first: the form sets the priority above all earlier ones. List names are stored in one spelling ("gold" is "GOLD").
5. The database shows a list's prices only once the customer has the list, so the review of a new list says "if it has a price", and the page says afterwards when it has none.
6. Confirming a Task whose step was previewed (today: Generate charges) works the preview out again. If anything shown differs, nothing runs and the new figures are shown to confirm. A retry is asked again too, unless the first try committed (found by its own request key): then it is replayed.
7. A customer price, list price or list whose review is older than another published one is not confirmed; the person enters it again.
8. A price rule's stored text shows as "Last entered here: CAD 40.00 per day for this record's customer, from ..." (or "another customer, not this record's") and is no longer a box on the ordinary create and edit forms.

## Controls (`test/evidence/PRICE-FORMS-2.expected-red.json`)
Red and restored in lane, 14 of 14 on the code with N3 (8b503e015); `pf2-retry-charges-unseen` and `pf2-changed-price-charged` again after the last code change (381859460).
- Unit: `pf2-price-of-another-customer`, `pf2-wrong-customer-stored`, `pf2-stored-customer-unchecked`, `pf2-other-customer-words`, `pf2-last-day-charged`.
- PostgreSQL: `pf2-changed-price-charged`, `pf2-retry-charges-unseen`, `pf2-committed-try-forgotten`, `pf2-older-review-confirmed`, `pf2-reason-is-the-price`, `pf2-after-last-day-hidden`, `pf2-replaced-price-looks-open`, `pf2-list-holders-untold`, `pf2-price-without-permission`.
- RENTAL-FORMS-1's `rf1-price-unit-shown`, `rf1-price-cents-shown` and `rf1-price-without-permission` follow their code to its new place (same mutation; the first two also break one new test); red and restored here with `rf1-fee-per-unit-said` and `rf1-other-terms-hidden`, except `rf1-price-without-permission`, the same mutation as `pf2-price-without-permission`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4894 entries): clean.
- PostgreSQL, 0 failed. On the last code (381859460): `customer-price-form` 15/15 (with its parent; run as the controls' restored suite), `tasks-refused` 10/10, `billing-drafts` 8/8. On 8b503e015, before one markup function was shared: `rate-price-form` 9/9, `owner-clicks-rental` 1/1 (643 s with other runs beside it). On 394aa3baf, before N3 was merged: `billing-binding-button` 5/5, `billing-many-bindings` 12/12, `billing-binding-rollback` 7/7.
- The branch's other session, 0 failed. On the final code (ecd674677): `customer-price-form` 15/15, `rate-price-form` 9/9, `owner-clicks-sale` 1/1, and the 81 unit files that touch these areas, 1292/1292. On 351d01430, before that sharing: `owner-clicks-rental` 1/1, `billing-binding-button` 5/5, `billing-many-bindings` 12/12, `billing-drafts` 8/8, `billing-terms-quote-gateways` 1/1, `logistics-discovery` 90/90, integration 466/466. On b56a95a10: architecture 395 of 401; the six are the container guard, matrix lock and lease cases, which fail the same way on untouched 61146fa4a here.
- The 66 unit, architecture, integration and compiler files that touch these areas: 1105 of 1107. One failure was real (LEARN-1 S2 counts every button; a third retry button): fixed by sharing the markup, its file passes again. The other, the matrix lock case, is the one RENTAL-FORMS-1 records as failing in this sandbox on 61146fa4a.

## Not verified
Full CI, and the new sentences in a real browser beyond the rental journey. Replaying a committed try whose answer was lost: tested at the Generate executor, not by clicking. No test has more than three later changes (the page tells three, then the day of the next). The page was clicked by a browser test, not looked at by a person. On a loaded machine the other session saw two journeys and one walkthrough fail once each (a 15 s page load, one stylesheet answered 502, a 90 s compile limit); each passed when run again.

## Review round 1 (`claude/review-PRICE-FORMS-2`: REVISE at b29cb25c3)
The new tests ran first on the unfixed code: 6 of 13 cases failed (five new checks, and the new words for the stored price).
- **B1 fixed in words only** (ruling); the engine's rule is untouched. Through PostgreSQL: own price 40 open, 30 for February, everyone 45. The review names 2026-03-01 and CAD 45.00 and says CAD 40.00 does not come back; the page and its table agree; Generate on a March record charged CAD 90.00 for two days. Also tested: a list given again with a last day, a list price with one (said for the list's holders too), a price entered before a later one, the same for the price for everyone, and a new list after an ended price.
- N1, N2, N3, N5, N7 and N8 done; N4 and N6 are listed below; N9 agrees with the stop. The no-permission test now also checks that the record's revision stayed the same (N7).
- RENTAL-FORMS-1's "per unit" and "with the rule's other terms" words now live in `rate-price-words.ts`; its company check covers all four kinds.
- Two sessions worked on this branch: this one's fix of B1, N1, N2, N5 and N7 was kept, the other added N3 and moved the selection rule.

## Gaps left, listed
- A price published in the moment between the second look and the charge itself still goes through; the draft invoice shows it before issue. Closing it needs the reviewed figures inside the Generate request.
- No page lists all price lists or offers them to pick; a list's name is typed. That needs a new database read, so a new database grant.
- A customer or list price is entered from a record that names a customer. A list typed as text before this packet in small letters ("gold") is another list than the form's "GOLD".
- Two lists given to one customer at the same moment can get equal standing; the engine then refuses to charge, and the page says so.

## Decisions
- `selectTable` and `instant` moved word for word to `canonical-model/src/billing-selection.ts` (the engine re-exports them), because shared code may not import the billing engine and a second copy of the rule could disagree with it. Added to `engines.manifest.json`.
- No price for one record (above). No migration, to keep the database read and its grants as they are.
- The wording moved from `rate-prices.ts` to `rate-price-words.ts` (customization), so the record page and the forms share it.
- Outside my topic, kept small: `previewTaskStep` takes the key of an earlier try (gateway, `billing-generate.ts`); the Task confirmation in `surface-composition.ts`; `priceProposalFieldIds` in `surface-contract.ts`; `field-value-format.ts`.

## Test it yourself
1. Follow RENTAL-FORMS-1 steps 1 and 2, so a record type has a price rule with a price, and open a record that names a customer.
2. Press "Show prices". Under "A price for <customer> only" type an amount and a day, Review. Read whom it is for and why it applies, then Confirm. Open another customer's record: its price has not changed.
3. Under "A price on a price list" enter a list name and an amount, confirm. Then on a customer without an own price, "Give <customer> a price list" with the same name. The sentence at the top changes to the list's price.
4. Press Generate charges and stop at the review. In a second window publish another price that applies to it, from another record. Confirm in the first window: nothing is charged and the new amounts are shown.
5. Or run it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/customer-price-form.test.ts`
