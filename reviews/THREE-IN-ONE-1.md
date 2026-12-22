Verdict: REVISE
daac0dec852d240092fc3759bacb999340809228

Read only; nothing was run. Diff a970f63e3..daac0dec8: tests, test data, shard lists and the record. No product code, so nothing here can store or post a wrong figure. REVISE is for the RECORD: the owner decides from it, and five statements promise more than the journeys show. All five can be fixed in words; two deserve a small test.

## What holds up
- No shortcut found that breaks the claims: every business step is a click in a real browser; `f.pool.query` only reads; requests are compared one for one with the browser; the debts are exactly the two hosting steps. No demo actor, no SQL write.
- The order, job, rental, invoice, payment, refund and deposit types are owner-built (28, unit-tested to link only to Item, Location and Party).
- The figures tie together. Distribution: 17.50 - 17.50 + 15.50 - 9.30 + 17.50 = 23.70, and 2400 = 33.00. Repair: 25.00 - 7.50 = 17.50. Together: 7.50 + 5,000 = 5,007.50, cost 10.00 + 7.50 = 17.50, revenue 40 + 165 = 205, receivable 165, deposit 300. Whole trial balances are compared, on the page and in the ledger, so one wrong figure goes red.
- A second press of Generate adds nothing (asserted). No industry word in runtime code. No existing test, control or limit weakened (the classified count goes up by the one new SQL control).

## Blocking (the record; packets/THREE-IN-ONE-1.md)
1. **"One company runs all three end to end" is not what ran.** Each of the five journeys installs its own fresh company. Sale, repair and rental are each finished in a separate copy; the only run with all three (`three-in-one-together`) stops with the unit out, the rental not billed, the deposit held and the job unpaid, and has no return, no technician and no clocked time. Claim 5 says "unfinished"; nothing says claims 1 to 4 are separate companies. Fix: say so in Start and at Claims.
2. **N5 "Bill the time out: works, right amount" rests on a rental that was out for seconds.** The test hands over and returns at once, so any count from the start gives one started day. The order's start is set one minute before the hand-over. Failing case the test cannot see: agreed from Monday, handed over Wednesday, back Friday; billing from Monday would charge 4 days for 2 and the journey stays green. Not run and not listed: a hire of several days, a late return, hourly, weekly or monthly prices, the cheapest mix. Only a daily rate is configured; the price form gives one time price per rule and a second time rule is refused (`billing-binding.ts:236`). The engine itself does choose the cheapest cover by default (`cover.ts` `bestCover`), but this company does not use it. RENTAL-FORMS-1 lists "longer hires are covered by engine tests only"; this record dropped that. Fix: state "one started day only" and add a row for several rates.
3. **The daily work is done by the owner, not by staff.** Only a technician and an approver have roles. Buying, shipping, invoicing, booking, handing over, deposits and payments are all pressed by the owner, who holds every permission. R1 and N1 describe "item and customer not shown to you" as a problem of those two roles, but the cause (OWNER-REPAIR-1 gap 1) applies to any role given for one company, so a salesperson or yard worker would probably meet it at once. Fix: a row "ordinary staff do sales, receiving and rentals: not tested, probably blocked by R1's gap", and R1 "workaround", not "works, owner helps".
4. **A unit still in repair can be booked (claim 4, N7, N8).** By reading `linkedMoveOutcome` (`linked-step-runner.ts:344`): job A takes Loader 1 in; job B's "Take unit in" is accepted as "already In repair"; job A's "Return unit to service" makes it Available while job B still says "Unit in repair", and it can be booked and handed over. "Back in service" pressed on the unit itself does the same with one job open. N8 names only the forgotten press. Fix: add both; a two-job case in the fleet journey would settle the first.
5. **Gaps that this or the source journeys show, missing from the table:**
   - D3: a hand-typed invoice is not tied to its slip. "Bill lines" afterwards still drafts the whole order: CAD 100 billed for CAD 50 shipped (OWNER-DISTRIBUTION-1 gap 1, "seen"). The row says only that the invoice is typed.
   - D4 "works": returned goods count as owed to the customer again until the order is closed. The test closes the order for that reason (`three-in-one-distribution.test.ts:125`).
   - A booked unit looks like free stock: the fleet journey asserts on hand 1, owed 0 while Rental 2 holds the only loader. I found nothing in the stock issue code that reads bookings, so a sales order could ship it. This gap exists only when sales and rentals share one stock, which is the point of the packet.
   - One rental order carries one hand-over of one unit: a replacement on the same order after a breakdown is refused (`booking-capability-executor.ts`, `refuseSecondPossession`), and several units need several orders.

## Word more carefully (not blocking)
- "25 changes, each drafted by the function the Builder's form or the assistant calls": 20 are. Five are change data written by hand in the test (Fleet units, Pay rates, A job may take a fleet unit, Rental orders, the named role approves). They pass the same parser and apply path.
- "Fixtures (everything not done by a person)": also the second person's separate network address (`clientAddresses`), the simulated passkeys, and that the distribution journey runs without the staff worker.
- Claim 3 "until the person holding the named role approves": shown is that an approval is needed and that this person can give it, not that someone else's approval is refused. `tio-quote-booked-unapproved` removes the booking-state limit, not the named approver.
- Claim 4: the refused hand-over followed "Send to repair" pressed on the unit, not the job's press.
- Claim 2: "to the cent" is on a few seconds of clocked time, and it is not in the books (R2 says so; the claim should).
- Distribution "end to end": supplier bill and payment were not run here, so CAD 33.00 stays accrued. This belongs in the table as a row.
- Money received stays in 1050 while refunds leave 1010, so Bank ends at -35.00 and -230.00. No row says how money is banked.
- The technician's role also reads the platform's purchase orders, receipts and supplier bills, because confirming a costed slip needs them. R1 should say so.

## Tests
- `three-in-one-setup.test.ts`, "the technician holds no permission on money": untrue (`vendor_bill read` is held; the word list leaves out "bill"), and the loop sits behind `if (technician)`, so it checks nothing if the role is not found. Assert that the role exists and rename the test.
- `three-in-one-repair.test.ts:181` swallows any failure to open the list; only its control makes that check mean something.
- Time: 266 s, 268 s and up to 280 s in the sandbox. The estimates file says GitHub runners are often 1.7 to 2 times slower, so 300 s may be passed there. The enforced single-file ceiling is 1,100 s, so it will not go red. The fleet file's tag (240 s) is below its own measurement (266 s).
- Controls: each `original` occurs once and removes what its claim names, except as noted for `tio-quote-booked-unapproved`.

## Join notes
Shards 203 to 207, the classified count (1572) and the shared test lists will clash with other rows.

## Not verified
Red and green runs, times, CI, the "seen" sentences on pages, and the scenarios in 4 and 5, which come from reading or from the cited records.
