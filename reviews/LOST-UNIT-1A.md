Verdict: REVISE
280d8d92ebdbfba979c4cbaed50006ecd47cd8cb

Round 1. Base 28e63b0b0. Read only; nothing was run. The packet record docs/execution/packets/LOST-UNIT-1A.md
does not exist at this SHA, so code and tests were judged, not claims. No later commit was on the branch.

## Blocking, MONEY OR STOCK

M1. The migration removes the commit guard that keeps bookings and stock together, for every company.
db/migrations/0294_loss_reports.sql:153 has `DROP TRIGGER booking_stock_paired ON platform.booking_history;` and
no CREATE follows. In 0293 the same line (154) is followed by CREATE CONSTRAINT TRIGGER (155-158); that half was
lost in the restatement. db/schema.snapshot.json agrees: the trigger and its constraint are in the base and gone here.
The restated function is right, but nothing calls it any more.
Example: a pump that cost 1,250.00 is with a customer. A return that reaches the booking engine without its stock
transfer (what unit-stock-custody.test.ts:437-456 does) now commits: the booking says returned, stock still says
"With customers". Before, the commit was refused with booking.stockTransferRequired. The same holds for a hand-over,
an exchange, a corrected time, and a return under a release that no longer links the role to stock. The normal buttons
move the stock themselves; this was the last check behind them.
Fix: add the CREATE CONSTRAINT TRIGGER of 0293 again, with the same WHEN, and regenerate the snapshot.
Tests that should already be red: unit-stock-custody (:353 disables a trigger that no longer exists, :447, :454),
unit-exchange (:456, :488), hire-corrections-edges (:124, :286), unit-stock-costs (:542). They were not run for "code final".

M2. A minimum is still charged after the loss (settled answer 20), and the page says nothing of it.
"minimum" occurs nowhere in loss-report.ts, the page or the tests. billing-quote.ts only moves the AGREED end
(earlierEnd). packages/domain/src/billing/arrears.ts:405-411 and service-use.ts:205 then take the later of the return
and the end of earlyReturn.minimumTerm; minimumMoney and minimumDuration (cover.ts:541) and a fee's minimumTerm
also still apply.
Example: 100.00 a day, 500.00 a week, minimum one week. Out 1 December 09:00, lost 2 December, pressed 20 December.
Owed: 2 days, 200.00. Invoiced: 500.00, so 300.00 too much. Pressed on 4 December the invoice carries no rent at all
("No rent is left to bill until that day") and a later Generate bills 500.00.
Fix: with a standing loss report, rate without any minimum, and say before the yes that the minimum was not reached
and is not charged. Test both dates above, a money minimum, and the undo (the minimum counts again).

M3. Rent past the loss that is already on a DRAFT is issued by the press, unnamed, when the price rule bills by the
agreed dates. The fit allows such a rule (loss-report.ts of canonical-model: `useSource &&`), and Customize offers it (a price
rule without a booked role). Its draft is only redrafted when the record's revision or use cursor moves (sameFence,
billing-charge-set.ts:176). A loss moves neither for this rule. Generate then finds less owed than drafted;
because `corrected` is set for a loss (billing-generate.ts:1166) that is "settled", nothing is due, and the draft stays
as it was. loss-report.ts takes it as onDrafts[0] and issues it. `past` (about line 1298) counts only lines that were
issued before, so the "too much" section stays empty.
Example: agreed 1 to 11 December at 100.00 a day, 500.00 a week: draft of 800.00 made on 12 December. On 16 December the
unit is reported lost on 3 December. Owed 300.00; the press issues 800.00, 500.00 too much, and does not name it.
Fix: make the loss part of the fence (for example its loss id), so the draft is stale and drafted again; or withdraw
draft lines whose period ends after the loss. Test: this case, and its undo.
Not affected: rules that bill from hand-over to return. Their cursor moves with the return, so the draft is redrafted.
The lane's draft test (loss-report-billed) uses such a rule, and a week that ended before the loss.

## Not blocking, MONEY OR STOCK

M4. A loss reported for TODAY is charged only until the minute of the press (loss_begin: `least(at, end of day)`), while
the page says "that day is charged". Out 8 December 09:00, lost 10 December: pressed that day at 08:00 it is 2 days, 200.00;
pressed the next day it is 3 days, 300.00. Settled answer 1 reads "the loss date itself is charged", but also "as with a Return
today", which is what happens. Either charge through the end of the loss day, or make the sentence true. Needs a ruling.

## Not blocking, OTHER

O1. apps/web/src/loss-report.ts, lossRefusalWords: a person reads "LossAsk somebody who may do all of it." (a rename hit the text).
O2. Settled answer 7: requireRights asks only each button's own permission. By the record of COST-HIDDEN-1 a costed take also asks
for a set of reads. Somebody without those is refused by the step itself, with the sentence of O1 and without the name of who
can confirm; and loss_who_may may name a colleague who lacks the same reads. No test covers this person.
O3. Four older controls no longer find their text (count 1 in the base, 0 here), so they prove nothing until pointed again:
batch-258-press-asks-for-a-second-connection, gp1-second-connection, hc1-sum-off-for-a-rule, document-post-line-freeze.
O4. Shared cost: billing now reads platform.loss_ended once for every record it rates, for every company, also without
"Report lost", and one by one on list pages where the terms were made one read. Ask only when the design declares a report.
O5. Not proven by any test or control: this packet has no expected-red file yet; the refusal of a unit whose cost is not known in a
company that keeps stock in its books (only the company without books is tested); that the feature is closed in the real sign-in.

## Read and found in order

- Restated functions against their last text: booking_effective_instant (0059), booking_resource_blocked and
  booking_blocked_members (0131), booking_check_handover (0088), booking_stock_paired's body (0293): only the named additions.
- New functions: search_path set, revoked from PUBLIC, tenant from the trusted context; loss_reports has forced row security, no table grant.
- Loss date: future, before the hand-over, and before THIS unit went out after an exchange are refused; the older-than-the-role
  exception holds for that one transaction and instant.
- One transaction; request key and one standing report per unit are unique; every figure is in the digest compared under the locks.
- Entry amounts, tax code and income account come from the rent rule; the unit leaves from where its hand-over put it, checked at commit.
- Undo: void, put-back, booking open; refused for a payment or a credit, also a later credit on an earlier invoice.
- Rights: no new permission or role; the named role only narrows. Later bookings a person may not see are told with dates only.
- Closed in the real sign-in by reading: pilot-composition-root.ts passes no lossReports.
- No industry word in runtime code. The five re-pointed controls in 0294 match once each, but M1 makes three stock ones red without them.

## Not verified

- Nothing was run: no test, control, browser journey, snapshot or type check.
- Lock order under load: the press locks the record and unit rows before the booking diary, loss_reopen the diary first. A clash would be
  refused in words ("try again"), not posted; two different actions at once on one unit are not tested.
- The permissions a costed take asks for (O2) are taken from the COST-HIDDEN-1 record, not traced in code.
- A due date typed on a draft weeks ago, when the press takes that draft over and dates it today.
- Whether a record page of another company can show the loss notice (dates only).

## Count

Money or stock: 3 blocking, 1 not blocking. Other: 0 blocking, 5 not blocking.
