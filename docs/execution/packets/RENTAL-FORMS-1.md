# RENTAL-FORMS-1 — an owner prices time and bills their own record type by clicking

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51031091816
Branch `packet/RENTAL-FORMS-1` from `packet/BATCH-251`, merged again at f64ffd050 before the final gates and at 1265824f4 (documents only) after them. Money: Critical. No migration, reader rung, permission or grant.

## What existed, what was missing, what this builds
- Existed: `addRatePlanVersion`, `bindRatePlan` (several named rules per type), the terms and Generate engines. The only rule form was on the local-demo Customize screen (`customize-screen.ts`, `ratePlanForms`), which the staff process never mounts; it also needed a plan somebody had added already.
- Missing on the signed-in path: a form for a record with a booked period, for a plan, for a binding, for a price (a person had to type a JSON text into "Billing proposal"), and any sight of the amounts before Generate.
- **Defect found: Generate charges hung for ever for every signed-in person.** Its transaction holds the person's session row `FOR UPDATE`; the quote it reads on a second connection asked for the same lock. Older tests use demo identities, which have no session row. Fixed in `request-context.ts` (`withinHeldStaffSession`): reads nested in that one transaction verify the same session by the same function without locking it again.
- Built: (1) two signed-in Customize forms, "New record with a booked period" and "Price rule for <record type>"; (2) a price form on the record page; (3) the Generate review shows each charge and the total; (4) the clicked journey.
- The forms draft existing member kinds only. The unit and the invoice are generic: any owner-built record with a customer, a currency and two date-times can be billed.

## Claims
1. A price rule form offers only what the person can read, and refuses in the binding engine's own sentences (a second time rule, another currency, a used name, a wrong zone).
2. The staff worker admits a saved rule or booked record only when it rebuilds it whole from its choices (`matchesPriceRule`, `matchesBookedRecord`), and books only a type the owner built. It does not know what the author may read; Save checks that.
3. The amount, unit and day a person confirms are read back from the stored proposal, and exactly that record revision is published. A published price is never edited; a later one follows it.
4. A person without the price permission sees no form, and a posted one is refused before the record is touched.
5. The Generate review runs the real Generate and rolls it back before its first write, so it shows the engine's amounts against what is already charged, and names the draft lines confirming takes off. A second press adds nothing.
6. The AI drafter drafts the same booked record and price rules, byte for byte as stored (unit, through its real entry point).

## The journey (`owner-clicks-rental`), CAD 45.00 a day plus a CAD 25.00 fee
| Step | Result |
|---|---|
| Machines, orders with customer and booked period; daily rule with its invoice; fee as a second rule; customer receipt | clicked: four designs, each sent, approved alone and live |
| Two prices published from the order's page | clicked; shown, then stored |
| Hold, confirm, hand over, return | clicked, in real time |
| Charges reviewed (70.00) and generated once; pressed again before and after issue: nothing added | clicked |
| Invoice issued, paid, applied; trial balance | clicked; pages first, database second |
| Hosting steps (install, owner invitation, storage drafting on) | not the owner's, as in the sale journey |

## Gaps seen in that one run (not built)
- A hand-over or return is recorded as of now: no field for when, though the engine takes late times. So the journey bills one started day; longer hires are covered by engine tests only.
- A hold starting in the past is refused with "Save unavailable", not the reason (`booking.startInPast` has no sentence).
- The stored proposal shows as raw text in the record's details ("Daily rate billing proposal").
- Override price and Assign price (one customer, price lists) still need that text typed by hand.
- Prices are reached from a record, not from a price list page. Drafted lines carry no words, only amounts (L10 of BILLING-MANY-1).
- A price published between a review and its confirmation changes the drafted amount (N10); the draft invoice shows it before issue.
- An AI-saved rule cannot yet be reopened in the form to be sent for review.

## Review round 1 (`claude/review-RENTAL-FORMS-1`: ACCEPT, no blocking defect)
Fixed; N1, N2, N3, N6, N7 and N8 each with a test that failed first for the reason given (N5 is a sentence on the page, without a test):
- N1, N2: the review lists the draft lines it replaces or takes off, with their sum. A line changed by hand is shown at the amount first drafted, and the page says so.
- N3: a price charged for each unit says "per unit"; a plan with a minimum, cap, discount or partial rule reads "for <price>, with the rule's other terms", never "per day".
- N5, N8: the page says "Applies from" is compared with the day the billed time opens; the two-decimal limit is named as the form's own.
- N6: a price is refused, before the record is touched, when the address names another company than the record's. Before the fix that page offered the price.
- N7: the worker applies the form's rule on built-in types; the comment now says what it does not check.
- Controls: nine added. Four make weak ones genuine (existing invoice, booked record, the total, the held session); five are for the fixes. The held session was already refused when expired or revoked; only the test was missing. The booked record's old case was refused at parsing, before the rebuild it was meant to test; two cases that parse replace it as evidence.
Listed, not fixed:
- H1, H2 (older, serious, loud): typing a price over a looked-up price, and filling template lines whose rule reads a linked record, wait for ever for a signed-in person (`module-runtime-interpreter.ts:2181` and `:1764`; wrap in `withRecordCompanyPolicyClient`). Not reproduced here.
- N4: reviewing a price edits the record, so its draft charges need Generate again; the page does not say so. N9: Generate and its preview use two of six pool connections.
- A plan from outside these forms that bills a pooled booking charges times the booked quantity, but reads "per day". These forms offer only bookings of one named record.

## Controls (`test/evidence/RENTAL-FORMS-1.expected-red.json`; red and restored in lane: 8/8 in the first build; in round 1 the nine new and the seven others except `rf1-click-request-beside-browser`, 16/16)
First build: `rf1-price-unit-shown`, `rf1-price-cents-shown`, `rf1-unbuilt-change-admitted`, `rf1-price-without-permission`, `rf1-preview-writes`, `rf1-period-charged-again`, `rf1-preview-amount-shown`, `rf1-click-request-beside-browser`.
Round 1: `rf1-existing-invoice-change-admitted`, `rf1-unbuilt-booked-record-admitted`, `rf1-built-in-type-booked`, `rf1-fee-per-unit-said`, `rf1-other-terms-hidden`, `rf1-preview-total-shown`, `rf1-preview-withdrawal-hidden`, `rf1-price-other-company`, `rf1-held-session-unchecked`.
A ninth, a fresh request key on the price confirmation, survived and was dropped: the single-use confirmation stops the repeat, not the key. The repeat itself is tested.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Round 1: typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4880 entries): clean.
- PostgreSQL, 0 failed: `rate-price-form` 9/9, `staff-signin` 10/10, `owner-clicks-rental` 1/1, `billing-binding-button` 5/5, `billing-drafts` 8/8, `billing-many-bindings` 12/12.
- Six unit, web and architecture files: 148 of 149. The one failure, the matrix lock case, fails the same way in this sandbox on the reviewed tip 61146fa4a.
- First build: typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (4871 entries): clean.
- PostgreSQL, 0 failed: `owner-clicks-rental` 1/1 (new, 418 s), `rate-price-form` 7/7 (new), `owner-clicks-sale` 1/1, `billing-binding-button` 5/5, `-possession` 15/15, `-interval` 4/4, `-rollback` 7/7, `billing-many-bindings` 12/12, `billing-many-possession` 1/1, `billing-drafts` 8/8, `rental-invoice-journey` 5/5, `staff-field-preview` 5/5, `staff-signin` 10/10. After the last code change (render functions moved within one file) only the two journeys were rerun.
- Unit, architecture, integration and compiler files that touch these areas: all pass but three cases that cannot pass in this sandbox and that BILLING-MANY-1 lists on untouched main (the matrix lock and two lease cases).

## Not verified
Full CI. `owner-clicks-sale` and the other billing files of the first build were not run again in round 1. The words for a draft line changed by hand have no test.

## Decisions
- Join: PRICE-FORMS-2 moves `slotWords` to `rate-price-words.ts`; keep its file and use `planPriceWords` and the "other terms" words there. It also rewrites `submitRatePrice`: keep the company check before its first read.
- Beside the price form the bare "Publish prices" command is hidden, because it publishes without showing the amount; a person who may publish but not edit keeps it.
- A rule is always named; its name is its plan ID. An early return bills to the return unless the owner chooses the agreed end.
- Outside my topic, kept small: `request-context.ts`, the worker's admission list in `customization-service.ts`, `change-title.ts` (names a price rule), a step preview in the operation gateway and its release router.

## Test it yourself
1. Signed in as the owner: any location, More, Customize, "New record with a booked period". Preview, Save draft, Send for review, approve on Decisions, wait for Live.
2. Customize again: "Price rule for ...". Same steps. Open one of the new records, press "Show prices", type an amount, Review, Confirm.
3. Hold, confirm, hand over and return the unit, then press Generate charges and read the amounts before you confirm. Press it again: nothing new.
4. Or watch it clicked (7 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/owner-clicks-rental.test.ts`
