Verdict: ACCEPT
2c352ce08839883fc50658ede9134f1e584c7342

## Third reading: the one commit after b0c495eb6
Read only that commit; the engine was run once more for the new figures. It changes 4 lines of the record and the header comment of `test/helpers/three-in-one-setup.ts`. No test, control, configuration or product line is changed.
**The blocking statement is closed.** Row N5 now says "works, not always the cheapest", and claim 5 says that months are priced one by one from the agreed start, also names the case with no lateness, and says which figure is tested and which are only worked out. Who presses is right for claims 1, 3, 4, 5 and 6. The header comment is true: five changes are written by hand.
**Still not exact (not blocking; for the joiner, a few words each):**
- "A month's hire (30 days) collected 2 days late costs 1,200": true when agreed from 1 June, or in any other month of 30 days. Agreed on the 1st of a month of 31 days it is 1,100. My own proposed sentence left the date out. Add "agreed from 1 June", and "agreed from 1 April" to the 19-day case (from 4 May it is 1,400).
- "BOOKED-STOCK-1 ... rewrite them": at eb70ff550 it has not touched `three-in-one-one-unit`. Until it does, that journey should go red at the join, by reading.
- Row A1 still says the owner "did it all"; the header now rightly names the approver and the technician.
- That the unasserted refusals were "seen by hand" is the lane's word; I cannot check it.
**RATE-START-1** is named correctly: its brief, widened at 20:08Z, is the continuous `serviceTerm` window. There is no branch yet, so N5 names a plan, not a result. When it joins, claim 5 and N5 must be rewritten; the five tested amounts stay.

---
# Round 2, on b0c495eb6 (REVISE; its blocking point is closed above)
Round 2. Read: the packet's own commits after daac0dec8, every one of the nine journeys, the helpers, the record and the eight controls. I ran only the billing engine of this SHA as a pure function (git archive, node directly) beside a cheapest-cover search of my own. No test was run.
The journeys are genuine and round 1 is closed. REVISE is for ONE statement of the record, about the cheapest rate. It is untrue, and it is the point the owner has given an instruction on. Words only: no test, control or product change is needed, and a reading of the changed lines is enough to close it.

## Blocking (the record)
**1. "The cheapest rates except after a late hand-over" (row N5) is false, and claim 5 hides how ordinary the late case is.**
- **It also happens with no lateness at all.** Agreed and collected on 20 February, out 39 days: the engine charges 1,800.00; a week, two days and then a month cost 1,600.00. From 25 February, 38 days: 1,700.00 against 1,400.00. The cause is a short month followed by some days.
- **The late case is not rare.** The record's only example is three weeks collected 19 days late. The ordinary one is a month's hire collected two days late: 1,200.00 instead of 1,000.00.
- N5 is marked "works", while the owner's instruction is that the cheapest rate wins by default.
- **Fix expected.** Claim 5: "**Not always the cheapest.** Each pricing month is priced on its own and counts from the AGREED start. A month's hire (30 days) collected 2 days late costs 1,200 instead of 1,000; three weeks collected 19 days late cost 1,500 instead of 1,000; even on time, a hire of 39 days from 20 February costs 1,800 instead of 1,600. Only the 19-day case is tested (RATE-CARD-1); the others were worked out with the engine." Row N5: state "works, **not always the cheapest**", last column "one continuous pricing window for the whole hire (`serviceTerm`, ADR-0083)".

## The cheapest rate, in plain words
**When.** The engine cuts a hire into months and finds the cheapest mix inside each month separately. The first month starts on the date written on the order, not on the day the customer collected. A hire that crosses such a month end is priced as two short hires, and neither part reaches the month price.
**How much too much** (25 / 100 / 400 / 1,000; engine against my own search):
| Agreed from | Collected | Out | Charged | Cheapest | Too much |
|---|---|---|---|---|---|
| 1 June | 1 hour late | 30 days | 1,025 | 1,000 | 25 |
| 1 June | 1 day late | 30 days | 1,100 | 1,000 | 100 |
| **1 June** | **2 days late** | **30 days** | **1,200** | **1,000** | **200** |
| 1 June | 7 days late | 30 days | 1,400 | 1,000 | 400 |
| 1 June | up to 9 days late | 21 days | 1,000 | 1,000 | 0 |
| 1 June | 14 days late | 21 days | 1,400 | 1,000 | 400 |
| 1 April | 19 days late | 21 days | 1,500 | 1,000 | 500 |
| 20 February | on time | 39 days | 1,800 | 1,600 | 200 |
| 25 February | on time | 38 days | 1,700 | 1,400 | 300 |

The largest I met in a sample (starts through 2026, 1 to 27 days late): 500 on three weeks, 800 on 30 days. A customer who collects late but returns by the agreed date, inside the first month, pays nothing extra. The bill shows the two parts; it does not say a cheaper mix exists.
**Whose fault.** The engine's rule, not this test configuration and not the price form. `billing-generate.ts` sets the anchor to the order's own start field; `quote.ts` cuts the windows from it (`pricingWindows`, `occurrences.ts`). ADR-0083 decided it on purpose ("repeating from original service start"). It reaches every company with a month price. Sets without one use 4-week windows from the same agreed start and have the late case too.
**Smallest generic fix** (not this packet; Critical, money):
- Starting the windows at the first hand-over closes only the late case. The February cases stay.
- What meets the owner's instruction is the window ADR-0083 already names and defers "until a customer needs it": `serviceTerm`, one continuous window for the whole hire, in which a month block runs from the day it begins. It should be a new declared value of `pricingWindow`, written by the price form for every rule with several time prices. Rules already approved keep their months, so old bills replay to the same bytes.
- One question goes with it: a window takes its prices on the day it opens, so with one window a long hire keeps its first prices to the end, where today a new price reaches it at the next month. The engine's limit on search steps must be measured on a hire of a year.
- Until then, "correct the agreed start before billing" is only an idea; nobody has run it.

## Round 1, item by item
1. **One company: closed, and true.** `-together` installs one company and finishes all three in it. My arithmetic: received 10 x 2.50 + 5,000 = 5,025.
   - Open: inventory 5,025 - 10 - 7.50 = 5,007.50; receivable 40 - 40 + 165 = 165; deposit 300; revenue 40 + 165 = 205; cost 17.50; undeposited 340. Both sides 5,530.
   - Finished: inventory + 10 = 5,017.50 (7 x 2.50 + 5,000); receivable 0; deposit 0; revenue 205 + 225 - 40 = 390; cost 7.50; undeposited 505; bank -75 - 40 = -115. Both sides 5,530.
   - Compared on the trial balance page, in the ledger and in the stored movements. Every business step is a click; the database is only read, apart from the named fixtures.
2. **Time: closed.** Agreed start and hand-over lie two days apart, and billing from the wrong one gives 400, not 200. **The clock cannot hide a fault here:** if the typed times were ignored and the clock used, the bills would be about 225 instead of 200 in `-together`, 400 instead of 200 and about 225 instead of 75 in `-rates`. Agreed time instead of real time goes red as well. The five rental amounts agree with the engine and with my own sums: 75, 200, 600, 1,000, and 200 in `-together`.
   What the set-back clock does skip is said: a person cannot book in the past, cannot record a hand-over after the booked time (N11), and has 7 days for stock (N12).
3. **Who presses: closed**, but see the first wording note. The clerk's refusal is real: same permissions, own session, own token, the same request the approver may decide.
4. **Two jobs: closed**, recorded and clicked. "Back in service" is marked as by reading.
5. **Missing rows: closed.** "Double billing possible" is stated correctly: 35 + 15 typed, then "Bill lines" drafts 50 more; it is issued and revenue is 100 for 50 shipped.
6. **Unit test and swallowed failure: closed.** The role must be found; the refusal is an assertion.

## Not blocking (same edit, words)
- The header says the owner presses every step unless another person is named. Claim 1 names only the technician's clocked time. In that journey the APPROVER approves the rental and the TECHNICIAN confirms the parts slip. The approver also approves in claims 5 and 6.
- "Agreed from day 9 but collected on day 7 and back on day 5" reads backwards. Say "9 days ago, 7 days ago, 5 days ago".
- Not shown by an assertion in these files: the approver and the clerk not seeing the customer (A1, N1), the refusal with a code (N12), the used SKU (C2). Write "seen by hand" or "by reading". N11's "each time" was tried once.
- Records already worked on (the order, the job, the slip) are often reopened by address, not through a list. "Handed-over addresses" does not tell a reader that.
- `three-in-one-setup.ts`, header comment: "Every change below is drafted by the function..." is untrue for five; the record is right.
- `tio-rental-billed-from-agreed-start` is genuine, but goes red first on "Three hours" (100 instead of 75), before the figures its claim names.
- `-together` (344 s) and `-rental` (322 s) are over the 300 s goal, said openly. The enforced ceiling is 1,100 s, so doubled time on GitHub still passes.
- A journey that runs over midnight in Edmonton can go red, because days are counted from "today" at each step.

## Limits, rights, older tests
No product code, migration, right or limit is changed by this packet: beyond RATE-CARD-1 the diff is 21 files of tests, test data, shard lists and the record. COMBINED-BUSINESS-1's frozen list and journeys are untouched. All eight controls match exactly once and expect text that exists; the two new ones remove what they name.

## Join notes for batch 255
- **Generated lists** clash with every row: `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`. Shards 204 to 212 are taken (BATCH-254 goes to 220). The classified count is by hand: +2 for this packet.
- **BOOKED-STOCK-1** joins without a conflict but `-one-unit` part 2 should go RED: it pins that a sale ships a booked loader, which that packet refuses. That branch holds this tip and has not changed the file; the record names only BOOKING-EDGES-1 and BILL-TAKEN-1 as turning gaps red. Rewrite the block and row N9.
- **BOOKING-EDGES-1** closes N3, N7, N8, C1, C2 and turns `-one-unit` part 1 red. Conflicts by hand in `three-in-one.ts` (its `quoteRental` takes `{starts, ends}`, here a pair), `three-in-one-rental`, the record and `billing-generate.ts`. Its Hold takes the order's dates, its unit list has new words, and its review of Generate charges shows hand-over times: `billRentals` and `-rental` read those tables and must follow.
- **BILL-TAKEN-1** turns the last block of `-distribution` red on purpose; row D3 changes.
- **HOURS-TO-BILL-1** splits `three-in-one-repair` (conflict by hand); row R3. **COST-MANY-1** changes the setup and must turn the unit test "gap R5" and that row around. **MONEY-TO-BANK-1** joins the helpers by itself; row D7.
- **BOOKED-STAGES-1** conflicts in `booked-record-draft.ts` and `staff-design-screen.ts`, through RATE-CARD-1. **BILLING-FOLLOWUPS-1**: `billing-generate.ts`, `charge-so-far.ts`, also through RATE-CARD-1.
- A change of the pricing window moves claim 5 and N5, not the five amounts tested here.

## Not verified
Red and green runs, times, CI, the pages themselves. The two red-at-join predictions come from reading. My search used one zone without clock changes and samples of dates, not every date.
