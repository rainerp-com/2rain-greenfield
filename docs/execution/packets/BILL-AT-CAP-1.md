# BILL-AT-CAP-1 — a whole 28-day period is billed at the moment its price is reached, and "Ready to bill" makes the invoices

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILL-AT-CAP-1` from `packet/RATE-START-1` 844167145. Money: Critical. No permission, role, Customize change kind, AI exception or dependency. One surface reader rung (148) and one read-only migration (0237), both provisional.

## What exists, what was missing, what is built
- Exists: a rule bills every 28 days when a period has ended; Generate, the charge so far and the list each work with one record.
- Missing: billing once the price can no longer change; a list of what is due. **Found on the way:** posting refuses a line earned after the document's day (`openItemPost.unearnedSuppliedLine`), so an early bill could have been drafted but not issued before day 28.
- Built: (1) `schedule.orWhen: 'priceReached'`; (2) the form's default for several prices with one per 4 weeks; (3) "Ready to bill" on every record type a price rule bills.

## Design
- **Owed** = ended, or the engine's price until now equals its price of the whole period in use to its end (`reachOf`, `quote.ts`). The evidence says `owed: 'priceReached'`; a replay proves it again.
- **Why it cannot fall:** one stretch, prices fixed at its first moment, cheapest combination of whole started blocks: more time never costs less.
- **Decided from the code.** Refused in words: another pricing window, ladder, pro rata, cap, meter, advance time, one price, a second component. A minimum and a discount would be true too, but the bill could not name the price that was reached: refused. A pause does not move a period's end: allowed, and an open one never makes a price final.
- **28 days + x:** the line is one running total less what is billed, so nothing is billed twice or left out for any set, a month price included; there is nothing to refuse.
- **Earned day** of an early line: the review, because the time until then costs the whole amount by itself.
- **The list** reads 25 records a page through the charge so far; a press is the record's own Generate, under its coverage lock, for all periods due or none.

## Claims
1. PostgreSQL, through the page's Generate: 15 days 3 hours nothing, 15 days 4 hours one line of 1,000.00 for 4 May to 1 June; back on day 20 nothing more, on day 30 200.00; two units; an extension; two people at once; issued on day 15, voided, billed once more.
2. 400 hires of 1 hour to 120 days, eight price sets, late hand-overs, both clock changes, pressed at random moments: the bills add up to the price of the whole hire. The moment is that of the test's own search.
3. The form, preview, approver, drafter, "charged so far", Generate review, list and invoice line use the same words.
4. The list: two picked and one refused by name; pressed twice, once billed; two periods on one invoice; a voided invoice or removed draft held until "Bill this again"; a changed draft untouched; no press without the right to generate.

## For the owner ("Owner may change")
1. **An early invoice counts as income on the day it is made**, not spread over the 28 days. Without this it could not be issued early.
2. When the 28-day price never wins (28 days at 5,000), your example said day 28. By your rule the price is final once three weeks and four started days cost 1,600.00, so it is billed on day 25. The amount is the same.
3. Rules already live keep their billing. To move one, publish a new rule.

## Limits, listed
- An early bill, then a hand-over corrected to later: nothing until the period ends, then the difference. If it also came back too early to owe the bill, the existing "needs a credit" refusal stands.
- A rule with this setting and no price for the day asks for the price at once, not only at the period's end.
- A page works out charges for 2 seconds; a row not begun by then says so and is worked out on the record.
- The list follows the record list's own order and looks at 25 at a time; it cannot sort by what is due.

## Join notes
- **RATE-START-1, still open:** its last commit did not say `review round 1 done` when this was finished (2026-12-23 00:35 UTC), so its round is NOT merged. Without it a hand-over corrected after an early bill can bill the period again at a dearer price: `bill-at-cap-corrected.test.ts` shows it and is marked `todo`. **Do not go live without that merge.** Tried with 2d0727bd8 and not pushed: the test passes, types are clean, `bill-at-cap`, `ready-to-bill`, `charge-so-far-periods` and its own `rate-start-corrections` pass. At the merge: remove the mark, keep both sides of `rate-hires.ts`, move one of the two files on shard 222.
- **BILLING-FOLLOWUPS-1:** its stored days (`covers`) of an early line reach to the period's end; its `refuseChargedBefore` belongs in `against` too. Its migration also adds to charge lines; mine only reads them.
- **BILL-TAKEN-1:** also edits `charge-so-far.ts` (one line) and the open-item executor; keep both sides. **HOURS-TO-BILL-1, BOOKED-STAGES-1:** their charges are not time prices, so they are on the list through Generate only. **CREDIT-PART-1:** a credit frees no charge and holds nothing.
- **Daily run:** use `billingPageFacts` and `pressedOnList`.

## Controls (`test/evidence/BILL-AT-CAP-1.expected-red.json`)
9 of 9 red and restored in the sandbox: `bc1-billed-before-reached`, `bc2-billed-early-billed-again`, `bc3-return-gives-back`, `bc4-open-pause-is-final`, `bc5-two-bills-one-period`, `bc6-old-reader-admits`, `bc7-shown-amount-not-asked-again`, `bc8-list-bills-voided-again` and `bc9-list-writes-over-a-person` (PostgreSQL). Follow moved text, not run again: `bm1-other-binding-not-drafted`, `rc2-every-unbilled-period`, `rc2-part-never-whole`.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16, Chromium already there. No workflow was dispatched.
- typecheck, production build, eslint and prettier on touched files, `regen-shared --check`, language coverage, schema snapshot regenerated (237 migrations): green.
- Unit: `bill-at-cap` 11, `ready-to-bill` 3, `rate-start` and `rate-card` with `charge-so-far`; 116 files that touch billing, readers or the surface: 1,942 passed. Four fail only for want of a real Docker (`matrix ...`), and preflight's `lock-observability` because the sandbox is root: all fail the same on the base commit.
- PostgreSQL, every file that generates charges: `bill-at-cap` 7, `ready-to-bill` 9, `owner-clicks-bill-at-cap` 1 (clicked), `billing-drafts` 8, `billing-many-bindings` 12, `billing-binding-button` 5, `-interval` 4, `-rollback` 10, `charge-so-far` 8, `-at-end` 3, `-periods` 3, `-possession` 6, `customer-price-form` 15, `rate-price-form` 9, `rate-start` 8, `rate-card` 18, `owner-clicks-rate-card` 1, `owner-clicks-rental` 1, `narrow-screens-charges` 1, `rental-invoice-journey` 5. Database at most 118 MB. Of these, `bill-at-cap`, `ready-to-bill`, `-periods` and the clicked one ran again after the last speed change.
- **Not verified:** full CI; the fresh-tenant replay; the three older controls that follow moved text.

## Decisions
- `untilNothingIsDue` moved to `billing-generate.ts`; three older controls follow it (BILLING-MANY-1, RUNNING-CHARGE-2).
- Outside my topic, kept small: `staff-design-screen.ts`, `component-registry.ts`, `surface-runtime.ts`, `open-item-capability-executor.ts` (one read).

## Test it yourself
1. Customize, "Price rule for ...": "per hour", tick day, week and "per 4 weeks (28 days)", leave "When it is billed". The preview says when. Send, approve, wait for Live, enter 25, 100, 400, 1000.
2. Hand something over and say it was two days ago (a hand-over can be recorded a few days late). With a 4-week price of 150 instead of 1000 its 28 days cost 150.00 already. Open the list, "Ready to bill": the amount, why and since when. Press; the draft invoice can be issued today.
3. Or run it (5 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/bill-at-cap.test.ts test/postgres/ready-to-bill.test.ts`.
