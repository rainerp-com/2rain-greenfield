# BILL-AT-CAP-1 — a whole 28-day period is billed at the moment its price is reached, and "Ready to bill" makes the invoices

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51294385989
Branch `packet/BILL-AT-CAP-1` from `packet/RATE-START-1` 844167145, with its review round 2 merged (48c013864). Money: Critical. No permission, role, Customize change kind, AI exception or dependency. One surface reader rung (148) and one read-only migration (0237), both provisional.

## What exists, what was missing, what is built
- Exists: a rule bills every 28 days when a period has ended; Generate, the charge so far and the list each work with one record.
- Missing: billing once the price can no longer change; a list of what is due. **Found on the way:** posting refuses a line earned after the document's day (`openItemPost.unearnedSuppliedLine`), so an early bill could have been drafted but not issued before day 28.
- Built: (1) `schedule.orWhen: 'priceReached'`; (2) the form's default for several prices with one per 4 weeks; (3) "Ready to bill" on every record type a price rule bills.

## Review round 2 (796f490a4, REVISE): what changed; ACCEPT at 68a86d0e8 (its small notes and the join: packet/BATCH-258)
- **B1, too much billed is always said.** An early bill is never more than the time costs; a correction recorded later can make it more, and then the program was silent for months. Now every review compares the live bills with the cost of the time until now. The record, the Generate review and "Ready to bill" (a group of its own, "Billed too much so far") say the same words every day until it is gone: "Billed 100.00 more than the time costs so far; it is taken off the next bills, or credit it." Added, because it would lose money unsaid: "After a credit, bill that part by hand: the next bills still take it off." When no time can follow: "... no later bill can take it off, so credit it." Nothing is refused for it, so the record's other rules go on; "can be billed from" is not said meanwhile.
- **Without amounts.** Who may read the prices but not the invoices reads "More is billed than the time costs so far", without a figure, on the record and on the list. **Not built:** a person who may not read the price rule's quote is told nothing. The program works out charges only with the person's own rights; telling them needs a read of `<type>_billing_quote` beyond those rights, which this packet may not add.
- **B2.** A short hire "charged until the agreed end", billed early and back before that end, is reviewed; its delivery is billed.
- **B3.** An ended period whose draft was withdrawn, or whose invoice was voided, is offered at the next press, the first unbilled one first. The generated test found one more way to the same silence: a correction after a review had gone past the running period; closed too.
- **Another form.** A rule made again under its name with or without the reached price has price lists of its own and shorter periods. A line of this rule now carries that mark (`fence.reached`, in the JSON stored already), and `otherFormLines` refuses in RATE-START-1's words instead of "no published price applies".
- **Small ones.** A stopped record says why on the list and the record (`CHARGE_STOPS`). A page always works out its first row. A draft made before a correction and owed no more is named on the list. ADR-0083 says B1 and B3.

## Review round 1 (cac39212a, REVISE), in short
The price counts from the hand-over, bills from the agreed start: a period ends after 28 days or when 28 charged days since the hand-over are full (`reached-periods.ts`). "Due now" counts only what is known; "Work out the rest" begins with the rows left. One question whether a record may be charged at all: `CHARGE_STOPS`.

## Design
- **Owed** (periods: see round 1) = ended, or the engine's price until now equals its price of the whole period in use to its end (`reachOf`, `quote.ts`). The evidence says `owed: 'priceReached'`; a replay proves it again.
- **Why it cannot fall:** one stretch, prices fixed at its first moment, cheapest combination of whole started blocks: more time never costs less.
- **Decided from the code.** Refused in words: another pricing window, ladder, pro rata, cap, meter, advance time, one price, a second component. A minimum and a discount would be true too, but the bill could not name the price that was reached: refused. A pause does not move a period's end: allowed, and an open one never makes a price final.
- **28 days + x:** the line is one running total less what is billed, so nothing is billed twice or left out for any set, a month price included; there is nothing to refuse.
- **Earned day** of an early line: the review, because the time until then costs the whole amount by itself.
- **The list** reads 25 records a page through the charge so far; a press is the record's own Generate, under its coverage lock, for all periods due or none.

## Claims
1. PostgreSQL, through the page's Generate: 15 days 3 hours nothing, 15 days 4 hours one line of 1,000.00 for 4 May to 1 June; back on day 20 nothing more, on day 30 200.00; two units; an extension; two people at once; issued on day 15, voided, billed once more.
2. Random hires (1 hour to 120 days, 0 to 40 days late, eight price sets, both clock changes, pauses, corrections), against the test's own price search: the bills add up to the price of the whole hire; none is more than the time so far costs; none certain waits past the next press. About 1,100 a run; 4,567 more at a9f2c57a6 and 3,559 more on round 2's code, three other seeds each. With drafts, voids, corrections while the first bill is a draft, an agreed end charged or not, and standstills of months, at every press: no error, nothing billed above what is owed, nothing ended left waiting, too much said to the cent. 1,000 hires a run (9,238 presses, 407 of them billed too much); 5,901 more (54,255 presses) over three other seeds.
3. The form, preview, approver, drafter, "charged so far", Generate review, list and invoice line use the same words.
4. The list: two picked and one refused by name; pressed twice, once billed; two periods on one invoice; a voided invoice or removed draft held until "Bill this again"; a changed draft untouched; no press without the right to generate, for another company's record, or on half of a record that fails. Hold, touched draft and amount are asked again under the lock.

## For the owner ("Owner may change")
1. **An early invoice counts as income on the day it is made**, not spread over the 28 days. Without this it could not be issued early.
2. When the 28-day price never wins (28 days at 5,000), your example said day 28. By your rule the price is final once three weeks and four started days cost 1,600.00, so it is billed on day 25. The amount is the same.
3. Rules already live keep their billing. To move one: roll its change back while it is the latest, make it again, enter its prices; hires billed under it must be voided first or billed by hand, so best when none is out.
4. **A credit given for too much billed is not taken into account by later bills.** The sentence says so until the join with CREDIT-PART-1; do you want a credit to count by itself there?

## Limits, listed
- A credit frees no charge here, so after one the "too much" sentence stays until later bills took it off (CREDIT-PART-1 at the join, below).
- Quantity bands of one record paused apart share one count of charged days (Booking gives one band). Without a price for the day the rule asks for it at once.
- A page works out charges for 2 seconds; a row not begun by then is offered under "Work out the rest". The list follows the record list's own order, 25 at a time.
- The form offers no action to pause a hire or to correct a hand-over; PostgreSQL corrects it with the booking kernel's functions, pauses are proven in the pure tests.

## Join notes (the review's numbers; all for the integrator)
Joined in BATCH-258: migration 0253, reader 162; the notes are answered in that record.
1. Fifteen files conflict as text; `lineFence`, `chargeSetOf`'s last argument and `reviewCharges` are new since. 2. Migration 0237 becomes 0248 or later. 3. Reader 148 becomes a number above RATE-START-1's.
4. GENERATE-POOL-1: the press's `untilNothingIsDue` must read through `readsOnHeldConnection`, and so must `refuseStoppedCharge`.
5. BILLING-FOLLOWUPS-1: `refuseChargedBefore` sees all periods in `drafting`; take `owed` out of `owedThrough`'s evidence.
6. RATE-START-1: joined; its refusal comes first in `reviewChargeBinding`, so the list has it too.
7. BOOKED-STAGES-1: `refuseChargeStage` is one entry of `CHARGE_STOPS`, reading through `onClient`; its sentence now reaches the list. It needs a flag for the warning's own read, or every Cancel names it (BATCH-258-NOTES).
8. EARLY-OUT-1: `startService` before `reachedPeriod`; its moved periods must come from `reachedPeriods`, and a corrected hand-over leaves the checkpoint where it is.
9. BILL-TAKEN-1: keep both sides; name a mixed draft's total beside the time's. 10. MARK-SENT-1: nothing to change.
11. CREDIT-PART-1: take a credit already given off `overBilledOf`'s amount and count it in the allocations, then drop the "After a credit" sentence.
12. Daily run: `billingPageFacts` and `pressedOnList`; a record with `overBilled` needs a person.

## Controls (`test/evidence/BILL-AT-CAP-1.expected-red.json`)
All 21. Red and restored in the sandbox on this round's code: `bc1` to `bc7`, `bc10`, `bc14`; new: `bc15-too-much-unsaid`, `bc16-short-hire-fails`, `bc17-withdrawn-period-waits`, `bc18-stop-sentence-lost`, `bc19-too-much-not-listed`, `bc20-reached-form-billed-on`, `bc21-unseen-too-much-untold` (PostgreSQL). On GitHub, run 51229752657, before this round: `bc8`, `bc9`, `bc11`, `bc12`, `bc13` and the moved `bm1-other-binding-not-drafted`, `rc2-every-unbilled-period`, `rc2-part-never-whole`, all green. Older ones on the code changed now, red and restored: `rs1-billed-prices-not-kept`, `rs1-other-form-billed-anew`, `rc2-price-permission`, `rc2-invoice-permission`, `rc2-bookings-permission`, `rc2-part-never-whole`, and 15 pure ones of the billing engine and its words.

## Gates
Sandbox, Node 22.22.2, PostgreSQL 16, Chromium already there. No workflow was dispatched.
- **Round 1, all at a9f2c57a6** (before round 2): 24 PostgreSQL files, 168 passed, 0 failed, database at most 121 MB; 453 unit tests around billing; typecheck, production build, eslint, prettier, `regen-shared --check` green.
- **Round 2.** PostgreSQL, 30 files, 0 failed (node's counts): `bill-at-cap-over` 4 (new; its three cases red at a9f2c57a6), `bill-at-cap` 7, `-late` 6, `ready-to-bill` 10, `-refusals` 8, `charge-so-far` 8, `-at-end` 3, `-periods` 3, `-possession` 6, `billing-drafts` 8, `billing-many-bindings` 12, `-many-possession` 1, `billing-binding-button` 5, `-interval` 4, `-possession` 16, `-rollback` 10, `billing-terms-compiler` 14, `-cycle-journeys` 6, `-quote-gateways` 1, `rate-start` 8, `-corrections` 10, `rate-rule-remade` 9, `rate-card` 18, `rate-price-form` 9, `customer-price-form` 15, `rental-invoice-journey` 5, `narrow-screens-charges` 1; clicked: `owner-clicks-bill-at-cap`, `-rate-card`, `-rental`, 1 each. `ready-to-bill-refusals` was red once by a change of mine (one look at the clock left out), cured in the program. The new file's database: 119 MB.
- Unit 3,217, integration 472, compiler 236, 0 failed. Typecheck, production build, eslint, prettier, boundaries, app release, `regen-shared --check`, `expected-red validate` (5,216 entries). Architecture 398 pass, 6 fail: the six that need a real Docker or a user who is not root, as on RATE-START-1 alone.
- **Not verified:** full CI; the fresh-tenant replay; `check:reachability` and `check:language-coverage` (they need a whole CI run); a pause through a page.

## Decisions
- `untilNothingIsDue` moved to `billing-generate.ts`; three older controls follow it (BILLING-MANY-1, RUNNING-CHARGE-2). Outside my topic, kept small: `staff-design-screen.ts`, `component-registry.ts`, `surface-runtime.ts`, `open-item-capability-executor.ts` (one read).

## Test it yourself
1. Customize, "Price rule for ...": "per hour", tick day, week and "per 4 weeks (28 days)", leave "When it is billed". The preview says when. Send, approve, wait for Live, enter 25, 100, 400, 1000.
2. Hand something over and say it was two days ago (a hand-over can be recorded a few days late). With a 4-week price of 150 instead of 1000 its 28 days cost 150.00 already. Open the list, "Ready to bill": the amount, why and since when. Press; the draft invoice can be issued today.
3. Or run it (5 minutes), after `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`: `node --import tsx --test test/postgres/bill-at-cap.test.ts test/postgres/ready-to-bill.test.ts`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILL-AT-CAP-1", "base": "a9f2c57a68afeedec785dd08c9ca3af02858e2ee", "head": "68a86d0e8bb8ee440a6a0de80fb2251b44fc8532", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/component-registry.ts", "apps/web/src/ready-to-bill.ts", "apps/web/src/surface-runtime.ts", "package.json", "packages/canonical-model/src/billing-charge-set.ts", "packages/canonical-model/src/billing-running-charge.ts", "packages/customization/src/rate-price-words.ts", "packages/domain/src/billing/arrears.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/charge-so-far.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILL-AT-CAP-1.expected-red.json", "test/helpers/bill-at-cap-coverage.ts", "test/helpers/rate-hires.ts", "test/helpers/rate-start.ts", "test/helpers/reachability-producers.ts", "test/postgres/bill-at-cap-over.test.ts", "test/postgres/ready-to-bill-refusals.test.ts", "test/unit/bill-at-cap-drafts.test.ts", "test/unit/bill-at-cap-over.test.ts", "test/unit/rate-other-form.test.ts", "test/unit/ready-to-bill.test.ts"], "symbols": [{"path": "packages/domain/src/billing/arrears.ts", "name": "overBilledOf"}, {"path": "packages/customization/src/rate-price-words.ts", "name": "overBilledWords"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "stoppedSentence"}]}
```
