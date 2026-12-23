Verdict: REVISE
72e3e6600a792fbe1116844fa8e557f71c12b75d

Code review, round 1. Base 088454c48 (packet/BATCH-263). By reading only; nothing was run. `P/` = packages/postgres-provider/src, `M/` = db/migrations/.
The scheduled run itself is sound: I found no way for it to prepare a period twice, touch a person's draft, issue, post, send, or reach another company. One ruling is not built, and the page sends a person to the exact harm that ruling forbids.

## Blocking (medium)
**B1. A changed quantity: invoiced months are billed again, by the way out the page itself gives; and that record is never prepared again.**
`P/billing-generate.ts`, `preparedPeriods`, the quantity stop and `ON_THE_RECORD`; packages/domain/src/billing/quote.ts:1046 (`total.times(band.quantity)`).
- The ruling of 21:10Z: "A changed price or quantity counts from the first period not yet invoiced; months already invoiced never change." The price half is built. The quantity half is not: the run stops. The record's table says it stops, not that this departs from the ruling.
- The numbers, with a rule "per month" (250.00 for each unit, billed every month). January and February are invoiced at 500.00 for two units. On 5 March the quantity becomes 3. On 1 April the run says "what was invoiced is not changed by itself. Open the record, look at its invoices and generate its charges there." The person does so. Generate takes the whole time since the start at today's quantity, less what was billed: 3 x 250.00 x 3 = 2,250.00 less 1,000.00 = **1,250.00**, on one line printed "1 March to 1 April". March is 750.00. The other 500.00 is January and February billed again at three units. A rule with one price writes no reason on the line, and `supplements` is empty because March is a new period, so nothing tells the person.
- After that it does not recover. The stop asks whether ANY invoiced line was for another quantity (`invoiced.some(...)`). January and February stay at 2 for ever, so April, May and June are refused too, with the same sentence, by the run and by "Prepare what is due".
Expected: periods not invoiced are prepared at the new quantity and invoiced ones stay closed: 500, 500, 750, 750, 750, 750. If the engine cannot do that inside this packet, push it as a STOP question, not as a table row; until answered the sentence must not send a person to Generate without giving the amount for the invoiced months, and the stop must end once a person has dealt with it.
Test: two units, "per month", January to June, changed to 3 after February was invoiced; all six amounts written out; the run goes on by itself in the month after. Today's PostgreSQL test (prepared-bills-release) ends at the refusal and never follows its advice.

## To add in the same round (tests, no defect found)
- **T1. No test issues two invoices with one yes.** In ready-to-check.test.ts two are ticked, but one is changed first, so one is issued; the later test refuses all three; the clicked journey issues one. "Issue several" is half of what was asked for. Wanted: two periods of ONE record and one of another customer, one yes, three entries, the total issued equal to the total reviewed.
- **T2. "Never twice" has no control of its own.** The tests are there (two workers, a lost answer, a person at the same moment), but none of the 14 controls removes what holds them, and I found none in older evidence that names `billing_coverage_lock`. Add one for the lock, and one for the part of the key that says what the draft was worked out from (`coverage` in charge-so-far.ts).

## The design read's points
1. Request key: BUILT. It holds the record's revision, a digest of each rule's version, coverage revision, released lines and use cursor, since when, and the amount. Renewed twice, and voided then billed again, are tested. The "nothing due" case is right by reading, not tested.
2. A renewal does not look like a person's change: BUILT. The header is not written, so its date stays the first one.
3. One draft for each period, a person's untouched January does not hold February, all renewed in one transaction: BUILT.
4. Re-pricing: price list and the customer's own price BUILT, amounts tested; the end BUILT; quantity NOT (B1). A moved START after invoicing is not tested; by reading it is refused in words or the total comes out right.
5. The run's grant: BUILT. `billing_has_grant` adds only entries without an operation, of a live and leased authority, in its one company, cut to the holder's live rights. `billing_publish` refuses a run by name before any right is asked.
6. ADR-0073: amended, dated, worded as built. The database refuses issue, a stock move, a booking approval (`standing.notListed`) and a price.
7. `prepared` is out of both identities (0272 and `billingPricingPlan`), and of `billingPlanDigest`. Tested before, after, taken off and rolled back.
8/9. The date and the several issues are built as asked; see T1 and N3.

## Checked and in order
- Real sign-in: the pilot composition builds only the page and the button. The host starts only under LOCAL_DEMO, with its own switch, passes `signInItem1Closed: false`, and the database's own question refuses a store with sign-in.
- Migration line by line: the four replaced functions keep every earlier rule (compared with 0057, 0084, 0068 and 0059; the only differences are the ones named). The new functions fix `search_path`; EXECUTE goes to north_star_runtime only, and not for the internal one. No table, role or permission.
- No confirmation is signed for a run: `preparedByRun` needs a standing authority, no token, the Generate capability and a release that says `prepared`.
- A press under a person's own rights; the list is closed to somebody without the prices, in the page and in SQL.
- An app that has not added it: the word is optional and absent, no older reader moves, both existing presses keep their path. The link and page appear only where `generatesFor` is not empty.
- Older release: reader 204 refuses it by name. Taken off or rolled back: the run says so and drafts nothing; what stands stays.
- 28-day engine: one draft for the whole 28 days, earned up to the moment of preparing. No second formula.

## Controls
Fourteen. Each `original` stands once in its file at this SHA, each removes the protection it names, and each kill is a named test with its own message. The two BOOKING-1 controls and the two of DAILY-STEP that moved keep the same mutation. `rb1-invoiced-months-again` is genuine for the stop and says nothing about what happens next (B1).

## Not blocking, one line each
- N1. "Nothing was due that is not billed already." is also shown above a list of records that WERE due and were refused (`prepareWhatIsDue`, prepared = 0 with outcomes). Untrue; say how many were left out.
- N2. An end moved back so that a prepared period is no longer owed: nothing is unbilled, so the record is not listed and the stale draft stays on "Ready to check" with a tick and "Its period ended". Issue refuses it, so no wrong bill, but the list should say it is out of date (`outdated` is already worked out).
- N3. An earlier period left out at the REVIEW step does not hold back its later ones; only a refusal at the issue does.
- N4. "A person changed it since ... nothing more is prepared" is also shown when only words were corrected (`changedByHand` compares revisions; `billingPageFacts` leaves words out).
- N5. The assistant's guidance says "at most 60 at a time"; more than 60 periods are refused altogether, none is prepared.
- N6. A "fixed amount every month" is not multiplied by the quantity (two units: 250.00, not 500.00). The form should say so beside "per month", which is.
- N7. A record moved to a stage that is not billed before its last period was prepared is not listed and not named here.
- N8. The head of `P/daily-items.ts` still says no product code builds a `DailyWork` or calls `startDailyRun`.

## Join notes
- **FEE-28-1** (6d0303049, accepted). Text conflicts: billing.ts, booked-record-draft.ts, component-registry.ts, staff-design-screen.ts, ci.yml, package.json, reachability-producers.ts. billing-generate.ts merges by itself: read it by hand. `pricePlan` and `matchesPriceRule` must keep both (percentages and the last member `declarePreparedBills`; `at(-1)`/`at(-2)` count from the end); `planPriceUnits` must read the repeating amount through `pricedComponents`; `billingReleaseMismatch` needs 196 and 204. Test at the join: 1,000.00, 120.00 and 20.00 prepared once, on one draft, renewed together.
- **PAUSE-RENT-1** also takes migration 0272: renumber one. Test that down time and a fixed amount on agreed dates refuse each other.
- 0272 now holds the last text of `billing_has_grant`, `billing_projection`, `billing_publish` and `booking_usage_owner`: any lane that replaces one starts from it.
- New shards 302 to 304; `CLASSIFIED` 1819.

## Not verified
No test, control, type check or release digest was run. The amounts in B1 are worked out from the engine's text, not observed. The gates and red controls are still open in the record, which has no digests before and after yet.
