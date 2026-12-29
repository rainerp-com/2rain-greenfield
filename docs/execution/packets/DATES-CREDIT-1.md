# DATES-CREDIT-1 — What is to be credited after new dates, as Generate says it

Status: BUILT
CI tier: pull request
Branch `packet/DATES-CREDIT-1`, on `packet/DATES-PRICE-1` a29a3ecd9d (main not merged). Money, Critical. Final code 4126a1bcfa.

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

## How
- The price hands back which lines and credits it was worked out with (`since`, `again`), and the balance takes those. So the two cannot part again.
- `billedForEarlier` in `billing-corrected.ts` holds Generate's sentence and its amount, less what was credited; Generate and the form call it.
- The rest is reckoned at the price of the next charge itself.
- **The sentence "What is invoiced is compared at the prices it was billed at; ..." is taken out.** The cost in the balance is now the price above it, or for time that goes on
  the same prices until now. No case is left where the two differ.
- Two hand-overs taken back: "It has more than one hand-over that was taken back, so what its next charge keeps cannot be told." The page of a record says it too.

## What stays, and why
- The same booking: only the difference, as before. With 40.00 credited already: 30.00 more, on the form and from Generate.
- What was billed by hand counts as billed for its own booking, and is said. Generate itself says nothing of those 40.00 there; that is older and not changed.
- Who may not read the prices, or the invoices, is told none of it: no amount, no invoice, no earlier booking.
- "For the dates now: 270.00": left as they are, Generate bills 270.00. Now tested.

## What more says it now
- The forms that correct a hand-over, a return or a stop ask the same function. Where an earlier booking still stands billed they now say Generate's sentence too; before, they said nothing of it.
- Invoices by hand are looked for at every customer the record was billed to, as Generate does; before, only at those with an issued invoice.

## Tests
- `test/postgres/credit-of-new-dates.test.ts` (new, shard 856), 10 cases on made-up types, whole sentences, each against Generate. On the untouched a29a3ecd9d: 6 red, with the
  amounts "before" above (the dates that stay: the credit was not said). The same booking twice, the hidden prices and the booking never billed pass there.
- `price-of-new-dates`: five expected texts follow the ruling (two of them only gain the credit); the other ten are word for word as they were.
- On 4126a1bcfa, all exit 0 (top-level test counted): credit-of-new-dates 11, price-of-new-dates 16, and 45 more PostgreSQL files, 271 of 271: the five price-of-time files, price-days and
  -before, the four charge-so-far, plan-dates, facts-of-dates, hire-dates, lost-unit-dates, the five billing files, several-units-bills, eight hire-corrections files,
  batch-268-corrected, batch-273-let-go, two money-asks-let-go, bill-at-cap-credited, six credit-ahead, three credit-invoice, ready-to-bill-refusals, record-pairs-booked.
- 30 unit, compiler and integration files that read what changed: 435 of 435.

## Controls, by `--manifest`, on 4126a1bcfa; each red for its own reason alone, and back
- `dates-credit-balance-of-another-booking` (since and again off the balance): 5 cases red. `dates-credit-own-sentence` (the form's own words, credits forgotten): 5 cases red.
- `dates-price-balance-as-billed` is **replaced** by the first. It protected that the form and Generate ask for the same credit, by holding the old prices; that is now held by leaving out the same lines.
- `dates-price-as-charged` quotes the new line: 7 red. `hc1-earlier-by-hand-forgotten` of HIRE-CORRECT-1 names the file the sentence moved to: 1 red.

## Gates
Types in both halves, eslint, prettier, `regen-shared --check`, language coverage 6,367: clean. `check-expected-red.sh`: the one known red, `SERVICE-DUE-1` `due-company-boundary`; every other quote is there once.

## Not checked
The full CI, architecture tests, preflight, the signed-in browser suite, the words seen in a browser. A credit that is only drafted, or one that names no line, on this form.
