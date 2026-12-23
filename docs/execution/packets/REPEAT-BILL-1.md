# REPEAT-BILL-1 — invoices that repeat are prepared on their day; a person checks and issues them

Status: STOP (design only; the build follows on this branch)
Branch `packet/REPEAT-BILL-1` from `packet/BATCH-263` 088454c48. Critical: money. Released from the hold by the owner on 2026-12-23, for exactly this gap.
Used by at least three trades: equipment rental (28 days), storage or property rent (a month), service contracts (a quarter). No trade word is in the code.

## What exists, what is missing
- Exists: price rules bill every month or 28 days, or as soon as the 28-day price is reached; Generate charges bills a period once, behind a lock per record; DAILY-STEP lists records each day, leases them and tries again; SCHED-3A gives a run the standing of one owner, who signs for it; Issue has a review with its figures.
- Missing: a real due reader and step; a fixed amount per month, 28 days or quarter in the price rule form; a list of what was prepared; one review that issues several.

## What is built
1. **A customization, not a setting.** Change kind `prepareBills` (Customize, and the assistant's draft) on a record type that a price rule bills. It writes `bindings.drafts.prepared` on its rules; taking it off removes that again. Without it no byte of a release moves. It is left out of the pricing identity, so prices already published stay. Reader 204: an older reader refuses the release by name.
2. **Two keys.** The released part alone does nothing. An owner also saves the daily schedule and signs for it (SCHED-3A). The run lists only the reads of those rules and their one Generate charges.
3. **Due reader:** pages through the records with the charge so far, under the run's own standing. It leaves out records with nothing due, held after a void, with a draft a person changed, or in a stage that is not billed.
4. **Step:** the existing Generate charges, no second formula. As a run it makes one draft for each period, oldest first, all in one transaction, dated the company's day. It never adds to a draft that stands. After the record changed it renews only a draft a run made and nobody touched. A person's draft is left, in words.
5. **ADR-0073, one exception:** a run may carry out Generate charges of a record type that declares `prepared`, and no other operation that needs a person. No approving person is recorded. Issue, a price, a stock move by the same run stay refused.
6. **Price rule form:** a fixed amount every month, every 28 days or every quarter from the start, billed when the period has ended. A started period is charged whole, and the form says so.
7. **"Ready to check"** beside the list of the invoice type, only where something is `prepared`: each draft with customer, period, amount, why now, which rule, when it was prepared and for whom the run acts. Below it: what could not be prepared, in words, and whether the daily run happened, was missed or stopped, and why.
8. **Issue several:** tick, then one review with every invoice, its lines and the total per currency. Each invoice keeps its own Issue, its own review and its own single-use yes. One that changed since is named and not issued; the others go on. Nothing is sent.

## Must hold, and what holds it
| Claim | Held by |
| --- | --- |
| A period is prepared once: two workers, a restart, by hand at the same moment | the coverage lock, not the day or the item |
| Missed days: one draft for each period | the periods are worked out from the record, never from the calendar |
| Price or end changed between two drafts | each draft is worked out anew; a standing one that no longer fits is renewed or refused at Issue |
| A stopped agreement | the same stop that Generate charges has |
| The company's time zone | the schedule's calendar for the day, the rule's zone for the period |
| The person left or lost the right | the authority is suspended when that commits; the list says so |
| Another company | authority, coverage and list are each one company's |

## Migration 0272 (0290 is reserved; a branch must be contiguous, so the join renumbers)
`billing_has_grant` also answers for a run: its holder's live rights, cut to the signed list and the one company, never more. `billing_projection` leaves out `prepared`. Two read functions for the list. No table, role or permission.

## Left off
The real sign-in: no page signs, no deployment starts a run, and the host refuses there as today. The demo composition starts it only when told to.

## For the owner
An amount billed at the **start** of its period can be prepared on that day, but the books refuse to issue it before the period has ended (`openItemPost.unearnedSuppliedLine`). The form therefore offers "when the period has ended" only. Issuing on the first day needs a decision on how income is spread, which is not taken here.
