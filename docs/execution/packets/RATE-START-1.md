# RATE-START-1 — several time prices are priced as one stretch from the hand-over, so the cheapest rate is charged however late it goes out

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/RATE-START-1` from `packet/RATE-CARD-1` c5c473640 with `packet/BATCH-254` 165de04eb, then 27350d567, merged. Money: Critical. No migration, permission, grant, Customize change kind, AI exception or dependency. One surface reader rung (147, provisional).

## What exists, what was missing, what is built
- Exists: a rule with several prices charges the cheapest combination inside each pricing month (or 4 weeks). Those count from the AGREED start.
- Missing: the owner's order, "if it goes out only for 3 weeks but monthly rate is cheaper then default to that". Three weeks collected 19 days late cost 1,400.00; 38 days from 25 February cost 1,700.00, on time.
- Built: `pricingWindow: 'serviceTerm'`, named and deferred by ADR-0083 and now amended there: ONE window for the whole time, from the first moment that is charged. The form and the drafter write it for every rule with several time prices; month by month stays a tick.

## Review round 2 (REVISE at 7854c738e), answered
- **B3.** A rule rolled back and made again under its own name in its other form (one stretch, or month by month) priced billed time anew. Red first through a real rollback and second go-live: a week billed at 210.00 was drafted again. One pure function (`otherFormLines`) in the review that Generate and the charge so far share now refuses, before any price is looked up: "Nothing was drafted. The time of this record was billed under an earlier form of this rule (“…”), which priced it another way, so generating it now would price the same time again. Void that invoice, then generate the charges again, or bill the rest by hand." Both directions, the same start and an hour later.
- **Its way out was closed too:** after the void, a record whose start had not moved was refused for ever ("no published price applies"), because the price lists kept for it belong to the earlier form. With nothing live, `usablePins` drops the lists this rule cannot read; the time then bills once at the new prices. A draft never issued is made again.
- **Words.** The sentence on the prices page and in the price confirmations now ends "... and so does time already billed under this form of the rule". The go-live and rollback texts of Customize never made that promise (read, not changed). The Prices intro no longer says "under its prices" where there is none.

## Review round 1 (REVISE at 67d934fb4), answered
- **B1.** A corrected hand-over re-priced billed time. Each drafted time line keeps which prices it was charged at (`fence.pricedAt`, in the JSON it already stores: no migration). While a line is live, a moved hand-over counts the time anew at those prices; with every bill voided, or only a draft, at the prices of the corrected day.
- **B2.** The Prices panel and all four confirmations say per rule when a new price reaches time that is charged. **Speed:** of the ways to one day only the further or cheaper go on; every tried price set can be priced.

## Design
- **Where the start is taken.** `quote.ts`: the first charged instant of the bands (hand-over under actual time; agreed start under agreed or advance time). The window has a calendar of its own from there.
- **Parted from invoices.** Cycles, fees, terms and line identities stay on the agreed start (`BillingCalendar` of the service). A time line is one running total less what is billed, so no hour is billed twice or left out: the brief's STOP does not apply.
- **More time never costs less:** a cover of the longer time also covers the shorter one. The brief's second STOP does not apply.
- **A month** has the length from the date its charged day began to the same date of the next month.
- **Evidence.** The stored derivation already names the window's start and pins its prices there. Added: `calendar.pricing`, the day boundaries from that start, only for these plans. A replay without them is refused.
- **Drafts made before.** The window is part of the approved rule. A live rule keeps its window and its bytes; nothing is redrafted.
- **The search** (`continuousCover`) goes forward day by day, no deeper call for a longer hire. The step limit is unchanged.

## Claims
1. The examples, on PostgreSQL through the page's own Generate charges, once and weekly: an hour late then five weeks 2,000.00; three days late then 31 days 1,000.00; 19 days late then three weeks 1,000.00 (weekly: 200 + 400 + 400). 39 days from 20 February: 1,600.00.
2. One hour to 100 days, four price sets, five starts (leap February, month ends, both clock changes): the amount is that of an independent search in the test, the same for a hand-over 1 hour, 3, 10 and 19 days late, and never less for more time. Also to the minute around clock changes, and with pauses.
3. Bills every 7 days, 28 days, monthly and one bill end at the same total. A later return and a corrected hand-over bill the difference.
4. One-price rules, minimum charges, fees, invoice dates and rules already approved are unchanged; `rate-card` still passes with every old figure.
5. The form, preview, approver, drafter, price example, order page, Generate review and invoice line say which start was used ("counted from the hand-over on 4 May, 10:00") and that the first prices stay.

## Measured (four prices, 100,000 steps allowed; one search over two years)
25/100/400/1,000: 3,453 steps, 0.1 s. 426 random sets: up to 33,923 steps, 0.4 s. The review's 14.99 / 327.33 / 1,329.16 / 9,043.14: 16,286 (was 168,991). A whole bill with its reasons: at most 0.6 s. Against the test's own search: 23,100 random hires, 0 differences; 3,000 stay as a test.

## For the owner ("Owner may change")
1. **A long hire keeps its first prices to the end.** The other choice is the tick "Price each month on its own instead": a new price arrives at the next month, but the total can be higher.
2. A rule with ONE week price still has the month edge (five weeks at 400.00 cost 2,400.00). Not touched, as ordered.
3. Rules already live keep their months. A second time rule beside a live one is refused, so to move one: roll its change back (only while it is the latest change), make it again in the other form, enter its prices. Time already billed must be voided first or the rest billed by hand; best done when no billed hire is out.
4. A month price billed every 28 days gives uneven bills, right in total. One booking with a long gap inside is one stretch: 14 days, then 7 days two months later, are three weeks.
5. When every bill of a hire is voided, the next one keeps the first prices if the hand-over is unchanged, and takes the prices of the corrected day if it was moved, even by ten minutes.

## Limits, listed
- A hand-over before the agreed start is refused by the existing guard; its way out is to correct the start.
- The form that builds these record types offers no action to correct a hand-over; the test corrects it with the booking kernel's own functions.
- When a day costs 23 hours or more and the time crosses a clock change, a return within a few minutes could in theory cost one such hour too much. The random hires above, many with such prices, found none.
- A hire of ten years is refused aloud (step limit) when the prices are nearly in proportion, as 10 / 240 / 1,680 / 7,200; ordinary prices pass.
- A billed hire whose hand-over is corrected to a day before the first published price is refused aloud ("no published price applies"), although its kept price is known.

## Join notes
- **THREE-IN-ONE-1** (2c352ce08): amounts stay. Its four `why` texts get ", counted from the hand-over on <day>, <time>" before the colon: `three-in-one-long-rates.test.ts` "9 days: weekly rate ..." and "3 weeks: monthly rate ..."; `three-in-one-rates.test.ts` "3 hours: 3 x hourly ..." and "2 days: 2 x daily ...". In its record, claim 5 ("Not always the cheapest", months from the AGREED start) and row N5 go.
- **BATCH-255**: in `quote.ts` keep `explained &&` around this packet's `lengths` and `from`; reader 147 and shards 221 to 223 are provisional. In `billing-generate.ts` a drafted line keeps BOTH `lineFence(...)` and 256's `quantity`; `otherFormLines` stays before the quote is read and `usablePins` stays where the coverage is built. **BILL-AT-CAP-1** needs this tip.

## Controls (`test/evidence/RATE-START-1.expected-red.json`; 11/11 red and restored in the sandbox)
`rs1-months-from-agreed-start`, `rs1-stretch-opens-at-agreed-start`, `rs1-one-price-moved-too`, `rs1-pieces-counted-anew`, `rs1-month-keeps-first-length`, `rs1-old-reader-admits`, `rs1-words-name-other-start`, `rs1-dearer-cover-wins`; new: `rs1-moved-start-picks-new-prices`, `rs1-billed-prices-not-kept` (PostgreSQL); round 2: `rs1-other-form-billed-anew` (PostgreSQL). Round 1 also ran: 45 older controls of the billing engine, 4 of RATE-CARD-1, 2 of PRICE-FORMS-2.

## Gates (this round)
- PostgreSQL, 0 failed at the end (node's counts): `rate-start-corrections` 10 (new), `rate-start` 8, `rate-card` 18, `rate-price-form` 9, `customer-price-form` 15, `owner-clicks-rate-card` 1 and `owner-clicks-rental` 1 (clicked), `charge-so-far` 8, `-possession` 6, `-periods` 3, `-at-end` 3, `billing-drafts` 8, `billing-binding-possession` 16, `-rollback` 10, `billing-many-bindings` 12, `billing-many-possession` 1, `billing-terms-compiler` 14, `-cycle-journeys` 6, `rental-invoice-journey` 5, `build-eval-rate-plans` 6. After the last page change only the first, the two price forms and the two clicked ones ran again.
- `owner-clicks-rental` failed twice first: a 20 s click under load, then truly (my sentence stood before "No price is published yet"; it is now below the prices). Unit 3,669 pass. `logistics-discovery` hit its 90 s compile limit beside other suites; alone 90 of 90. Integration 472, compiler 236.
- Typecheck, production build, eslint and prettier on touched files, boundaries, app release, `regen-shared --check`, `expected-red validate` (5,194 entries).
- Architecture 398 pass, 6 fail, the same six as before: they need real Docker.

## Not verified
Full CI. A clock change in autumn on PostgreSQL (pure tests only). Whether the live assistant follows the guidance (no model call). `check:language-coverage` and `check:reachability` need a whole CI run. The claim block below covers this round, from the BATCH-254 merge on.

## Test it yourself
1. Customize, "Price rule for ...": "per hour", tick day, week and month. The preview says the whole time is priced as one stretch. Send, approve, wait for Live, enter 25, 100, 400, 1000.
2. Order from 4 May, hand over on 23 May, return three weeks later, Generate charges: 1,000.00, "counted from the hand-over on 23 May".
3. Issue that invoice, publish higher prices from an earlier day, and look at the Prices panel's sentence for the rule.
4. Or run it (5 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/rate-start-corrections.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "RATE-START-1", "base": "8eeb7dc444ca70ac7c2a66ccbc72d28b9320f7f1", "head": "1098d65c4804a527ea15bb9c0d3118519b868626", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/surface-runtime.ts", "docs/decisions/ADR-0083-period-and-usage-billing.md", "package.json", "packages/canonical-model/src/billing-charge-set.ts", "packages/canonical-model/src/billing-evidence.ts", "packages/customization/src/pricing-window-words.ts", "packages/domain/src/billing/cover.ts", "packages/domain/src/billing/quote.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "packages/postgres-provider/src/rate-prices.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/RATE-START-1.expected-red.json", "test/helpers/rate-hires.ts", "test/helpers/rate-start.ts", "test/helpers/reachability-producers.ts", "test/postgres/rate-start-corrections.test.ts", "test/unit/rate-start-search.test.ts", "test/unit/rate-start.test.ts"], "symbols": [{"path": "packages/domain/src/billing/cover.ts", "name": "continuousCover"}, {"path": "packages/customization/src/pricing-window-words.ts", "name": "priceReachWords"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "lineFence"}]}
```
