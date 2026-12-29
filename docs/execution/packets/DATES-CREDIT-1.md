# DATES-CREDIT-1 — What is to be credited after new dates, as Generate says it

Status: STOP (addition 2: with it Generate sends a person to a drafted credit where today it sends to none; the case is below)
CI tier: pull request
Branch `packet/DATES-CREDIT-1`, on `packet/DATES-PRICE-1` a29a3ecd9d (main not merged). Money, Critical. Final code 4126a1bcfa; accepted at 1f246db095 (review-DATES-CREDIT-1-code). Since then only a test, its controls and this record.

## What the form says beside its price (90.00 a day when billed, 100.00 a day since)
| Case | The form before | The form now | Generate afterwards |
|---|---|---|---|
| 270.00 billed for another booking, taken back; two days asked | 90.00 too much | 270.00 to credit | 270.00 to credit; bills 200.00 |
| the same, 100.00 credited before the form is opened | nothing to credit | 170.00 to credit | 170.00 to credit; bills 200.00 |
| a third booking, two before it billed 90.00 each and taken back | nothing to credit | 180.00, on both invoices | the same; bills 300.00 |
| 90.00 billed, taken back, booked again, 40.00 by hand | next charge 180.00 | next charge 300.00; 90.00 and 40.00 to credit | 90.00 to credit; bills 300.00 |
| 900.00 billed, a draft of 900.00 waits, 800.00 agreed since | next charge 900.00 | next charge 800.00 | bills 800.00 |
| the same booking out again, two days | 70.00 too much | 70.00 too much | 70.00 too much; bills nothing |

**No bill, credit or posting changes.** Generate says and bills what it did: its sentence moved to a function that both call. In the first two cases the
customer ends at 200.00 for two days once the credits and the new bill are issued. No migration, right or release byte. RULE ZERO: an existing form and engine.

## Addition 1, done: the same booking with a credit and a bill by hand (Example B of the review)
- 270.00 billed for three days, 40.00 by hand, 100.00 of the 270.00 credited, the hand-over taken back, now two days at 90.00. The form asks for 40.00, the next charge
  bills 10.00, Generate says and bills the same, and the customer ends at **180.00**. **A gain not named before:** without `again` the form asks for 30.00 and the customer ends at 190.00.
- The start is not the very same one: a form refuses hours that are over, and three billed days are longer than two. It is the same booking, moved to later that day, at the same 90.00.

## Addition 2, STOP: Generate's own sentence at the prices of the charge it is about to make
Tried on a copy of 1f246db095, not in this branch: `afterCorrections` gives `billingPlannedPrice` the same `asCharged` as the form (since, again, the current cursor).
| Measured on PostgreSQL | Generate today | With the change | Billed, both |
|---|---|---|---|
| 900.00 billed, 40.00 of it credited, a draft of 900.00, 800.00 agreed since, return put right | costs 1800.00, next 900.00, 40.00 by hand | 1700.00, 800.00, 40.00 | 800.00 |
| **the case:** 900.00 billed for 28 days, a draft of 900.00 for the next, 800.00 agreed since, 100.00 credit drafted, not issued; the hand-over was really on the 29th day | "Nothing new to charge", no word of a credit | 100.00 too much, and a link to the drafted credit | nothing; the draft comes off |
- So a person is sent to a draft where today to none: what the order says to stop at. The new answer agrees with the form, which already says 100.00 too much; today Generate is silent there.
- No bill was made or held back otherwise in what was measured. By reading, not run: the day's list would then also show that record as "to do by hand", and joining it with another would call it billed too much.
- **To decide:** may Generate say that credit and link its draft? If yes, the change is those few lines, with these two cases as tests.

## How
- The price hands back which lines and credits it was worked out with (`since`, `again`), and the balance takes those. So the two cannot part again.
- `billedForEarlier` in `billing-corrected.ts` holds Generate's sentence and its amount, less what was credited; Generate and the form call it.
- The rest is reckoned at the price of the next charge itself, so the sentence "What is invoiced is compared at the prices it was billed at; ..." is taken out: no case is left where the two differ.
- Two hand-overs taken back: "It has more than one hand-over that was taken back, so what its next charge keeps cannot be told." The page of a record says it too.

## What stays, and why
- The same booking: only the difference, as before. With 40.00 credited already: 30.00 more, on the form and from Generate.
- What was billed by hand counts as billed for its own booking, and is said. Generate itself says nothing of those 40.00 there; that is older and not changed.
- Who may not read the prices, or the invoices, is told none of it: no amount, no invoice, no earlier booking. "For the dates now: 270.00" stays: Generate bills 270.00.

## What more says it now
- The forms that correct a hand-over, a return or a stop ask the same function. Where an earlier booking still stands billed they now say Generate's sentence too; before, they said nothing of it.
- Invoices by hand are looked for at every customer the record was billed to, as Generate does; before, only at those with an issued invoice.

## Tests
- `test/postgres/credit-of-new-dates.test.ts` (new, shard 856), 10 cases on made-up types, whole sentences, each against Generate. On the untouched a29a3ecd9d: 6 red, with the
  amounts "before" above (the dates that stay: the credit was not said). The same booking twice, the hidden prices and the booking never billed pass there.
- On 4126a1bcfa, all exit 0 (top-level test counted): credit-of-new-dates 11, price-of-new-dates 16, and 45 more PostgreSQL files, 271 of 271: the five price-of-time files, price-days and
  -before, the four charge-so-far, plan-dates, facts-of-dates, hire-dates, lost-unit-dates, the five billing files, several-units-bills, eight hire-corrections files,
  batch-268-corrected, batch-273-let-go, two money-asks-let-go, bill-at-cap-credited, six credit-ahead, three credit-invoice, ready-to-bill-refusals, record-pairs-booked.
- 30 unit, compiler and integration files that read what changed: 435 of 435. `price-of-new-dates`: five expected texts follow the ruling, ten are as they were.
- On c1e29c8ad7: credit-of-new-dates 12 of 12, with the new case. No other file was run again: no program file changed.

## Controls, by `--manifest`; each red for its own reason alone, and back
- New: `dates-credit-again-alone` (only `again` off, `since` stays), on c1e29c8ad7: the new case alone red, with 30.00. `dates-credit-prices-of-the-next-charge` (the balance
  at the old prices, the same lines left out), on 9e13037d61: the case of 900.00 and 800.00 alone red.
- `dates-credit-balance-of-another-booking` (since and again off the balance), on c1e29c8ad7: 6 cases red, the new one among them.
- The others on 4126a1bcfa: `dates-credit-own-sentence` (the form's own words, credits forgotten): 5 cases red.
- `dates-price-balance-as-billed` is **replaced** by the first. It protected that the form and Generate ask for the same credit, by holding the old prices; that is now held by leaving out the same lines.
- `dates-price-as-charged` quotes the new line: 7 red. `hc1-earlier-by-hand-forgotten` of HIRE-CORRECT-1 names the file the sentence moved to: 1 red.

## Gates
On c1e29c8ad7 types in both halves, eslint, prettier and `regen-shared --check`: clean. On 4126a1bcfa types in both halves, eslint, prettier, `regen-shared --check`, language coverage 6,367: clean. `check-expected-red.sh`: the one known red, `SERVICE-DUE-1` `due-company-boundary`; every other quote is there once.

## Not checked
The full CI, architecture tests, preflight, the signed-in browser suite, the words seen in a browser. A credit that is only drafted, or one that names no line, on this form.
