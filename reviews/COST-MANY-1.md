Verdict: ACCEPT
db9ef6dcc10bcad08a396b2ade2b3a5690ad7ef7

Independent review, round 3. Range: the packet's own commits after 9b3e9487d, and what its two merges changed by hand (THREE-IN-ONE-1 2c352ce08, BATCH-254 165de04eb). By reading; only pure functions were run (`linkingCostTypes`, `linkedFiguresWords`, on made-up releases, in a folder of my own). No blocking defect.

## The round 2 ruling, point by point
1. **A billed type behind a linked record: closed at the cause.** `linkingCostTypes` now asks "collects cost OR `billedTo`". Run by me: a billed claim that names a rental is named; the same claim without a button is not; a claim whose LINES name the rental is named by its own type; a type two steps away, past one that is not billed, is named; a button that bills clocked time (BATCH-255's shape) counts as billing.
2. **A plain "Together" in an ordinary company: closed.** Only an ENDED booking can be settled by the stored link, and only when the link names another record. A live one is still counted in words. The standing sentence is on the page.
3. **The clock control: closed.** `twoDays()` is worked out once, and the quote and the booking use the same end in every caller.
4. **Merges and figures: done.** The hand changes in the merges are lists, shard numbers, the record table and one place in `targets.ts` where both sides are kept. Nothing was dropped.

## Can a plain "Together" still be read while something is missing?
For an ended booking of this unit, by what its record names:
- **An archived record:** the stored id is still read, and the archived record's own page counts it. Settled, rightly.
- **A record this person may not open:** the id is a column of the rental, which the person may read. Settled, with no name and no hint shown.
- **No record at all:** "some bookings could not be checked", never plain.
- **Two units, one of them this one:** it is a linked record and counted here. Two others: counted there.
- **More than four links to the type:** only the first four are asked. If those are empty the answer is "not certain", so it errs on the safe side.
- **Ended early, or a hold that ran out:** the same path as any ended booking.
- **A unit taken from a class, or a role since removed:** live is "not certain".
- **A refused or failed read:** "not certain". Only the exact answer "names another" makes it certain.
- **One rental that booked units A and B and names A:** B reads a plain "Together". The ruling chose this, and the page says it.
- **Billed but not collecting cost:** named, one step away and further.

## Rights and leaks
The link is read by the linked type's own read, in the page's company, after that read, its list and the bookings read were each asked for. No new right and no denied row. The words are the same for somebody who may not read bookings, whether or not there are any. No name of an unreadable unit reaches the page.

## Figures, by my own arithmetic
- Billed: one started hour 25.00 + fee 25.00 = 50.00. Supplies 1 x 2.50. Rental 50.00 - 2.50 = 47.50.
- Repair 3 x 2.50 = 7.50, not billed. Together 50.00 - 10.00 = 40.00. Cost of sales 2.50 + 7.50 = 10.00.
- Bought 10 x 2.50 + 5,000.00 = 5,025.00; stock 5,015.00. Debits 50 + 5,015 + 10 = 5,075; credits 5,025 + 50 = 5,075. All as asserted.
- Job half: 45.00 - 7.50 = 37.50; stock 5,017.50. Unchanged and right.

## Tests and controls
- All fourteen controls: text once, test name and message exist, and each change removes what its claim names. The two re-pointed ones keep their meaning. The 103 controls of any packet on files changed after the joins still find their text once.
- `tio-return-wrong-cost`: the same mutation. For a whole return the share is 1 and nothing came back earlier, so it gives 17.50 - 1.00 = 16.50 as before.
- The sale journey: only the unit "EA" was added to the box's label; every assertion stands.
- The split journeys: every assertion of the first single file is in one of the two halves, with the job's 45.00 in the first and the rental in the second. The one thing no file shows any more is both billed on one unit at once; `cost-many` adds two types together.
- `cost-many-left-out` lost no assertion when its set-up moved to a helper. `cost-many-fleet` fails without the fix (three ended rentals gave "not certain" before).
- No migration, grant, permission, limit, rung or dependency by this packet. No industry word in what runs.

## Reads per page
New: at most one more read for each unlinked record with an ended booking. For each type that can book: at most 50 linked records, then list pages up to the 51st other record, then at most 50 x 3 reads, four at a time. Bounded, and a failure becomes words. The unlinked half is still not measured, and the record says so.

## Notes, not blocking
- N1. A type that names a LINE of a linked record is not named, and the line reads a plain "Together" (run by me). The record lists it; the page says only that a record linked "to one of these records" is not counted. Add "or to a line of one".
- N2. `billedTo` knows owner-made buttons and price rules of today's release. A built-in sales order that links to a rental, or a type whose button was retired after it billed, is not named one step away. The standing sentence covers both. Same rule as the ruling.
- N3. Where LINES name the unit directly, the line table is named with "do not collect cost", also when its own record type does collect. Never a plain "Together", but the reason can be untrue; name the header, as is now done one step away.
- N4. `three-in-one-profit-rental` takes 260 s and `three-in-one-profit` 219 s; round 1 asked for under 200, the limit is 300. The record says why. See the join.
- N5. With more than 50 other rentals a unit never reads a plain "Together". Listed; it needs a new SQL read.

## Join notes
- **BATCH-254 27350d567:** one text conflict, `ci.yml`. `render.ts` and the architecture test merge by themselves.
- **BATCH-255 ebda71724:** conflicts in `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `expected-red-live-target.test.ts` (1600 against 1608: regenerate, take neither), THREE-IN-ONE-1's record and controls, `three-in-one-setup.ts`, and the shard line of seven test files. Shards 221 to 225 clash with its 221 to 242.
  - `three-in-one-setup.ts`: keep `composed.set(steps, made)`; its `composed = made` would break the second configuration.
  - The table: R3 from BATCH-255, R4 and R5 from here. `tio-return-wrong-cost`: both sides are the same mutation, keep either. `tio-technician-sees-invoices`: take BATCH-255's test file.
  - `record-invoiced-read.ts` merges by itself: keep `billedTo` and `money` exported.
- **Clocked hours: MUST be reworded at the join.** Billed hours name the record as their source, so they are counted as invoiced, and a type with only a time button is named as billed. Their labour cost is not posted, so it is not in the cost. The page would then say "Invoiced less cost: CAD 157.50. Drafts and time recorded are not in it" for a job billed 165.00, of which 120.00 IS for time. Say instead that the COST of recorded time is not in it, in both places (`record-invoiced.ts` 121 and 309), with a test on a job that billed hours. Nothing is left out of the invoiced side.
- **PRICED-SUPPLY-1, RATE-CARD-1, BILLING-FOLLOWUPS-1:** no new source. Their lines keep the record in the stored key or as the source, and the amounts are read from the invoice itself.
- **Time:** BATCH-255 adds two steps to every three-in-one configuration ("Billing rates per person", "Jobs bill their clocked time"). `COST_STEPS` takes them over. "Billing rates" links only to a person, so the plain "Together" stays. But compiling and installing grows again on a file at 260 s: measure it first, and leave those two steps out of `COST_STEPS` if it nears 300. Do not raise the limit.

## Not verified
- No test, control, typecheck, build, page or CI was run by me; gate counts and times are the lane's.
- Hosted times of the two profit files; reading time with 50 records that do not link here.
- The joined tree of BATCH-255 was merged in memory only, to list its conflicts.
