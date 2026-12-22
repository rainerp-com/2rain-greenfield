Verdict: ACCEPT
06c438549a6eb6525bfa6a7c28cc38edc4afb1de

Round 2. Read: the three commits after 61146fa4a (4f929bf17, a7e468b95, 06c438549), by reading only. Nothing was run. No migration, GRANT, REVOKE, SECURITY DEFINER, new permission or new test file in them.
Paths below: PG = `packages/postgres-provider/src`, WEB = `apps/web/src`, CUST = `packages/customization/src`.

## Blocking defects
None. Round 1 had none, and the fix round adds none of medium or higher severity.

## Round 1 notes: closed or not
- N1, N2 closed. PG/billing-generate.ts `ChargesPreviewed` lists the lines in `set.withdraw`, which is the same list the real Generate archives, so page and write cannot name different lines. Lines archived by hand, or on an archived draft, are left out because they are off the draft already. A line changed by hand shows the first drafted amount, and the page says so. Nothing is written: the throw is still before the first draft write.
- N3 closed for every plan the signed-in forms can build. `planPriceUnit` now lists what a plain price may state (`PLAIN_TERMS`) and treats every other term as "with the rule's other terms", so a term added to the model later is not described wrongly by default. "Per unit" matches the engine: time is always multiplied by the quantity, a fee only when `perQuantity` is set (packages/domain/src/billing/quote.ts:697, 782).
- N5 closed. I checked the sentence against the engine: the price is chosen at the opening of each pricing window (`terms(w.start)`), the window is a month from the service start unless the plan says otherwise, and a once-only fee is priced at its start or end.
- N6 closed at the cause. `submitRatePrice` reads the record under the address's company before anything is stored, for review and for confirm. The test compares record revision and published prices before and after.
- N7 closed. Form and worker now use one function, `ownBookableTypes`. The softened comment is true.
- N8 closed. H1, H2, N4 and N9 are listed in the record, not fixed, as ruled.
- Controls called not genuine: closed. The existing-invoice branch, `matchesBookedRecord`, the total and the held session each have a control now. The two new booked-record cases are asserted to parse first, so only the rebuild can refuse them.

## Controls
- Script check at the tip: 60 control entries point at files this packet changes; each `original` occurs exactly once, and every test name declared by this packet's 17 entries exists.
- The nine new controls remove what they name. `rf1-price-unit-shown` moved to CUST/booked-record-draft.ts with the same mutation (every unit reads as "week").
- The older controls that run `staff-signin.test.ts` (`staff-session-revocation`, `staff-session-idle`, `rb1-i0-staff-snapshot-sealed`) still die at their declared sentence: the new nested reads come after those assertions.

## Non-blocking notes
- R1. A plan added by an operator that bills a pooled booking still reads "per day" while it charges times the booked quantity (3 units at 45.00 a day: 135.00). The record says so. I checked that the signed-in form cannot choose such a booking: CUST/booking-set.ts offers only `kind: 'unit'`. Before pooled bookings can be priced by clicking, `planPriceWords` must know the booking's kind.
- R2. The "Applies from" text does not mention that a period already generated keeps its price (term pins). Example: 45.00 is drafted for a period opened 3 February, then 40.00 is published from 1 February; Generate again still drafts 45.00. Older engine rule, and the preview shows 45.00.
- R3. WEB/surface-runtime.ts `submitRatePrice`: an archived or missing record also gets "does not belong to the company in this address", which may not be the reason. The page's "Back to record" link goes back to the same wrong address.
- R4. H1 and H2 (a signed-in person waits for ever when typing a price over a looked-up price, or filling template lines whose rule reads a linked record) have no owner yet. They can also hold up a go-live, so they need a packet of their own soon.

## Merging this tip into packet/BATCH-252
Trial merge with d070f7484 (`git merge-tree`, no working tree touched): no conflicts. The batch holds exactly 61146fa4a, so only these three commits come in, 11 files.
1. No shard, `package.json`, `ci.yml` or producer change is needed. Keep the batch's shard headers: `rate-price-form` is postgres-125 there (this branch says 184) and `owner-clicks-rental` is postgres-191 (this branch says 186). The trial merge keeps them.
2. `rate-price-form` has two more subtests, but its estimate still says 130 s, and postgres-125 also carries `combined-business-rental` (335 s). Watch that shard's time.
3. PG/staff-design-draft.ts is changed on both sides. The result must keep the batch's `staffSaveWaits` in the catch and this tip's `ownBookableTypes` import. The trial merge has both.
4. WEB/surface-runtime.ts merges cleanly as text. The company check must stay before `if (confirm)`.
5. On the merged tree the script finds each `original` exactly once (61 entries on these files) and no duplicate control name; 4947 controls in all.
6. A GitHub run made before this merge does not cover it. Run again on the merged commit: all 17 `rf1-*` controls (nine are new; four older ones declare one more broken test, and `rf1-price-unit-shown` among them mutates another file; `rf1-click-request-beside-browser` was not rerun in the lane), and `rate-price-form`, `staff-signin`, `owner-clicks-rental`, `owner-clicks-sale`, `billing-binding-*`, `billing-many-*`, `billing-drafts`, plus the two unit files.
7. The new worker rule refuses a saved, not yet approved change that books a built-in type. The batch's stocked bookings go through `matchesLinkedDocument`, a different path, and are not affected by it.

Later rows:
- PRICE-FORMS-2 (b29cb25c3) holds the old tip and conflicts in WEB/surface-runtime.ts, PG/rate-prices.ts and this packet's control file. Use `planPriceWords` and the "other terms" words in its `rate-price-words.ts`, and put the company check before both its confirm branch and its `forCustomer` read, so all four kinds of price get it. Then re-point `rf1-price-cents-shown` and `rf1-price-other-company` if their text moved, with the same mutation.
- BATCH-251L (b242149d0, not yet in batch 252) and BILLING-FOLLOWUPS-1 also edit PG/billing-generate.ts. That file merges cleanly with each, and their new refusals land before `if (previews.has(r)) throw`, so the preview refuses whenever Generate does. Keep that order.

## Not verified
- No test, typecheck, control or browser journey was run. The lane's counts (16/16 controls, 9/9, 10/10, 1/1, 5/5, 8/8, 12/12) are its own claims.
- The claim that the one failing architecture case also fails on 61146fa4a was not checked.
- The trial merge was checked as text and by the control script, not compiled.
