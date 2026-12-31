# DATES-PRICE-1 — The form that changes dates names what the next bill asks

Status: BUILT
CI tier: pull request
Branch `packet/DATES-PRICE-1`, on `packet/OUTSIDE-1-PRICE` f93ef867be (main not merged). Money, Critical. Final code ed37e5b64f.

## What a person sees differently (90.00 a day when billed, 100.00 a day since; three days asked)
| On "Change dates" of a hire | Before | Now | Generate then bills |
|---|---|---|---|
| billed, hand-over taken back, booked again | 270.00 | 300.00 | 300.00 |
| the first hand-over only drafted | 270.00 | 300.00 | 300.00 |
| billed by its agreed time, a draft from before the change | 270.00 | 300.00 | 300.00 |
| two price rules (a fee of 20.00) | 290.00 | 320.00 | 320.00 |
| three days billed, two asked | 180.00 | 200.00 | 200.00 |
| billed for two hand-overs, both taken back | 270.00 | no price, and why, as on the record | not measured |

**No bill changes.** Generate is not touched. No migration, right, grant, release byte or kind of change. RULE ZERO: an existing form and engine; no block, page or type is named.

## How
- `pricesAsCharged` alone chooses, as for the price on a record. The new dates are saved before the next bill, so a draft from before counts no more. `takenBack` moved to
  `billing-corrected.ts` and is shared. The forms that correct a hand-over, a return or a stop ask through the same `priceForDates` and got the same choice.
- **Part A.** What a least amount added is worked out only for who asks (`asksLeast`): `price-of-time.ts` alone. The breakdown on the page is as it was.

## What stays, and why
- The balance, the lines counted as billed, what was billed by hand, let go or given back: reckoned as before, since Generate reckons them so.
- The same booking, moved: 270.00, and 270.00 is billed. Its invoice still counts, so the bill keeps its price, and so does the form.
- A hire that is out, also one put right after it was billed: as before. Seven days of the latter: 630.00 on the form, 630.00 billed in all.
- An invoice of the customer before: as before (today's price). `pricesAsCharged` refuses there, which would have taken the price off the form.

## Where the price and the balance beside it would contradict each other
Three days billed (270.00), taken back, booked again, two days asked. The price is 200.00; the balance says "It costs CAD 180.00 ... CAD 90.00 too much". With 40.00 billed by
hand: price 300.00, balance "It costs CAD 270.00". No rule was made up. The balance keeps every word, and one sentence follows it, only where the two differ:
**"What is invoiced is compared at the prices it was billed at; the next charge asks the price above."** So in that one case "billed by hand" says a new price and this
sentence more than before; where the price did not move it is the same word for word. The sentence is for the owner to judge.

## Tests
- `test/postgres/price-of-new-dates.test.ts` (new, shard 855), 15 cases on made-up types, whole sentences compared. The same file on the untouched f93ef867be: 7 red, with the
  amounts "Before" above; the customer case then still lacked its expected text, and the text read was the same on both. The other 7 pass there: the same booking, by hand
  beside a return taken back, never out, out, out and put right, out with a stop, out with two price rules.
- `test/integration/billing-rules.test.ts`, one more: without `asksLeast` the answer has the same amounts and no `least`; with it, 440.00 of 500.00.
- On ed37e5b64f, all exit 0 (top-level test counted): price-of-new-dates 16, price-of-time 11, -again 8, -currencies 3, -lines 13, -meter 4, price-days 7, price-days-before 4,
  charge-so-far 9, -at-end 4, -periods 3, -possession 6, plan-dates 6, facts-of-dates 4, hire-dates 6, hire-corrections-dates 1, lost-unit-dates 8,
  billing-binding-possession 16, billing-hand-over-corrected 1, billing-exchange 1, billing-drafts 8, billing-terms-compiler 14, several-units-bills 17.
- 38 unit, compiler and integration files that read what changed: 422 of 422.

## Controls, by `--manifest`, on ed37e5b64f; each red for its own reason alone, and back
- `dates-price-as-charged` (the form without `asCharged`): 7 cases red, with the old amounts. `dates-price-balance-as-billed` (the balance with it too): 2 cases red, "It costs 200.00" and "300.00".
- `outside-price-bill-taken-back` of OUTSIDE-1-PRICE names the file `takenBack` moved to; run again: red and back. No other control quotes a line that changed.

## Gates
Types in both halves, eslint, prettier, `regen-shared --check`, language coverage 6,367: clean. `check-expected-red.sh`: the one known red, `SERVICE-DUE-1` `due-company-boundary`.

## Filed
- Older, not changed: after such a take-back the form asks a credit of 90.00 for two days, while Generate asks one of 270.00, all of it, as billed for an earlier booking.
- "Billed for two hand-overs" now has no price; what is billed too much is then not said on the form either. Before, the form said none in the case tested.

## Not checked
The full CI, architecture tests, preflight, the signed-in browser suite, the words seen in a browser. The new sentence on the correction forms: no case was found that shows it.
A rule billed ahead, a price agreed on the record and a waived invoice after a take-back, on this form.
