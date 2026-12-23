# REPEAT-BILL-1 — invoices that repeat are prepared when they are due; a person checks and issues them

Status: BUILDING (code final follows; gates and controls below are filled in as they finish)
Branch `packet/REPEAT-BILL-1` from `packet/BATCH-263` 088454c48. Critical: money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Used by at least three trades: equipment rental (28 days), storage or property rent (a month), service contracts (3 months). No trade word is in the code.

## What a person gets
- **A customization, not a setting.** Change kind `declarePreparedBills` (its own Customize form, a tick on the price rule form, the assistant's draft). It writes one word, `bindings.drafts.prepared`, on the price rules of one record type. Reader 204. Without it no byte of a release moves.
- **A fixed amount** every month, every 28 days or every 3 months in the price rule form, billed when its period has ended.
- **"Ready to check"** beside the invoice list: every prepared draft with customer, record, period, amount, why now, its date, and that the system prepared it, for which rule and in whose name. What could not be prepared stands below it in words, then the daily run: listed, missed, or stopped and why.
- **"Prepare what is due"**: a person presses; one draft for each period, under that person's own rights.
- **Issue several:** tick, one page with every invoice, its date, its figures and the total for each currency, one yes. Each invoice is its own Issue, transaction and entry. The oldest period of a record goes first; when it is refused its later ones wait. The result says what was issued beside what was checked.
- **The daily run** (DAILY-STEP, SCHED-3A): built and tested, started by nothing except the local demo when told to (`NORTH_STAR_PREPARE_BILLS=on`), and refused in a store people sign in to.

## How it differs from the two presses that exist
Generate charges on a record drafts one period onto the standing draft of that customer. "Ready to bill" puts all periods on one invoice. Both keep their bytes. Preparing is the third way: one invoice for each period, dated the company's day, in one transaction.

## Rules, with the numbers the tests hold (250.00 a month, January to June)
| What happens | Result |
| --- | --- |
| Nothing; two workers; a lost answer; the same press twice; by hand at the same moment | six drafts of 250.00, on 1 February to 1 July, each once |
| Nothing ran for three months | three drafts, oldest first |
| The customer's own price is 275.00 from 1 April | 250, 250, 250, 275, 275, 275, by the run alone |
| The price list says 300.00 from 1 April | the run stops in words; after a person generates April on that record: 250, 250, 250, 300, 300, 300 |
| The end moves to 10 May after March was invoiced | five times 250; the May that had begun is charged whole |
| 2 units at 250.00 become 3 after January and February were invoiced | the run stops in words; the two months stay at 500.00 |
| A draft the run made, the record changed | renewed on the same invoice; twice in a row, then the next period |
| A draft a person made or changed, a voided invoice | left alone, and named with the reason |
| 28 days at 1,000.00, reached after 15 days and 4 hours | one draft that day for the whole 28 days |

## What holds "never twice"
The coverage lock of Generate charges, not the day, the item or the key. The key of an item names the record's revision, its charges and voids, the use it bills by, since when and how much, so an old receipt never answers for a renewal.

## Rights (migration 0272; the join renumbers it)
- `billing_has_grant` answers for a run with its holder's live rights, cut to the signed list and the one company. Its other callers only read: quote terms (one and a page), charges of a page, page facts, and the two new reads. The read of a record's own bookings (`booking_usage_owner`) asks the same rule. `billing_publish` refuses a run by name, first.
- ADR-0073 has the one exception: a run may carry out Generate charges of a type that says `prepared`. Issue, void, a price, a stock movement and a booking stay refused, by the application and by the database.
- Three new functions for the runtime login. No table, role or permission, and no confirmation is ever signed for a run.

## Limits, listed
- An amount billed at the START of its period is drafted then; the books take it only when it is earned. The list says from which day. How that income would be spread is the owner's to decide.
- The run works once a day: a price reached after its hour is prepared the next day. Nobody can sign for a run on a page yet; in the demo only a test does.
- On the signed-in Builder the tick comes with a new price rule. For a rule that is live already, the assistant's draft or the local Customize form is needed.
- A renewed record whose period is no longer owed leaves an empty draft invoice. A date a person gives a draft counts as a person's change: nothing more is prepared for that record until it is issued.
- PAUSE-RENT-1 and a fixed amount on agreed dates exclude each other, and FEE-28-1's percentages come with the same Generate: both need their test at the join.
- Changing the agreed end does not say beforehand that a period that has begun is charged whole; the price rule's own words do.

## Test it yourself
1. Customize, "Price rule for ...": "a fixed amount every month", tick "Prepare its draft invoices when they are due". Send, approve, wait for Live, enter 250.
2. Make an agreement that began two months ago. Open the list of the invoices, "Ready to check", "Prepare what is due": two drafts.
3. Tick both, "Check the ticked invoices", read the total, issue.
