Verdict: ACCEPT
8e7d13aa158e7677644ffa2dcb9abc80b39cd0c2
# LOOKUP-KEEP-1: independent review, after round 3 (Critical), 24 December
Read: only the diff 27bc978d8..7ba80cf01, by reading; nothing was run. Everything accepted at 27bc978d8 stays accepted (2a16fc7da in this branch's history). Both blocking points are in the new code of this push, and each is a few lines.

## After round 3

### Blocking
**A1. Somebody approves a price they are not shown.** `serving-gateways.ts`, `decide`; `recordApprovalForm` in `surface-composition.ts`.
The card now says "Hourly price: not shown to you", and still offers Approve. `decide` reads the raw request and stops only when the whole record is hidden (`valuesHidden`). `valueHidden` stops only a proposal that EMPTIES the price. So a hidden amount is approved blind.
Example: a call stands at 80.00 for 3 hours. A manager proposes 8.00 by mistake. A clerk who may decide but may not see the price reads "not shown to you", presses Approve, and 8.00 and 24.00 are stored. Before this push the clerk read the 8.00. The standing ruling (BATCH-250A) is that approving what you may not read defeats the approval.
The same holds for a move whose price is asked at the press.
Fix: in `decide`, for APPROVED, ask the same `asRead` question; if it names `withheldFieldIds`, answer `valueHidden`. No Approve button on such a card, with the sentence instead; Decline stays. The sentence says "empties a value": make it "changes a value that is not shown to you". Server side, not only the button.
Test: 80.00 to 8.00, a change and a move, approved by the clerk: `valueHidden`, 80.00 stays, the request waits, somebody who sees it decides. A control.

**A2. `mayReadSources` can ask the wrong right.** `packages/runtime/src/agreed-prices.ts`.
It takes the first active `get` without a readModel. Queries are stored in the order of their ID, and for a type with a booking calendar `<type>_booking_detail` stands before `<type>_get` and asks another right, `<type>_bookings`.
Example: parts started as "Cost of Machine 20.00 plus 60 %", machines have a calendar, the rule is taken off. A planner who may see the bookings of machines and read parts, but not machines, reads 20.00 in the old evidence. The other way round, somebody who reads machines and not their bookings loses the evidence without a reason.
Fix: the query the type's own create reads back: `recordReadQuery` in `canonical-model/src/record-read-query.ts` (what `pinnedRecordReadQuery` uses; taking the canonical one avoids an import circle with the query gateway). No answer there means nobody, as now.
Test: a source type with a calendar, both people; a control that puts the first `get` back.

### Cured
- **Evidence after the rule is off.** Value and evidence are asked separately, per former rule, of every type it was looked up in, mark-up table and "otherwise" included. Test and control for an ordinary type. Only A2 is wrong.
- **A type read only as part of a page:** right. The line's own `get` right is asked, not the page's. Whoever has only the parent's right is not told; the safe side. A type without a create and with several reads has no answer: told to nobody.
- **The approver's sentence** now says two different things for guarded and own sources, and both are true once A2 is cured.
- **The control** `start-count-tells-the-price` is back, on a unit test. The record has the older server under Limits and names the test of claim 10. All 969 controls on files this packet touches name text that is there exactly once. `start-empties-what-is-hidden` is now a sharper mutation.

### Every way to an approval request
- The list of approvals, the history on the record's page and the asker's own state all come from `recordApprovals.worklist` and `.history`: both pass `asRead`. A question that fails withholds all guarded fields. `decide` does not pass it: A1.
- The assistant has no read of these requests, and I found no email or notification that carries their values.
- **Workflow approvals do not pass it.** They are another service (`apps/web/src/workflow-approvals.ts`): they hide everything when the record may not be read, and otherwise print the plan's whole input. A workflow that sets a guarded price would show it. Older than this packet and not made worse by it: list it under Limits, cure it at the join.

### Not blocking
- What is worked out from the two evidence fields themselves (a formula or a filtered count over "looked up") is not withheld with them for a source on an own type. The amount is shown to that reader anyway; the cost sentence is not.
- The right is asked in "some company", not the record's: somebody who reads parts in two companies and materials in one is told the evidence in both. The companies of READ-SCOPE-1 cure it.

## For the join
**Reader 211** for operations; READ-SCOPE-1 has query reader 219. Test shards 356 to 362 here: pack again. Also company-rule-pins and part-pairs.json.

**HISTORY-1.** It shows what the person's own read returns and does not withhold, so it follows this packet if `formerStarts` survives the merge. One joined test: rule off, a clerk opens "Changes" of the old line and reads neither 20.00, 32.00 nor "plus 60 %".

**READ-SCOPE-1.**
- Its approval cards must withhold by this same function (`asRead`, which asks `fieldsWithheldFrom`), with the request's company passed in; no second one. Then a field hidden from a role is absent from the card, and A1's refusal covers it too.
- `mayReadSources` and its own choice of a type's read must be one function, the one of A2.
- The tick shows the price and what is worked out from it, never the evidence, cost or mark-up; also for a rule taken off. Whoever has the tick sees the price on the card and may approve it.
- Pass the companies into `emptiedUnseen` and `mayReadSources`.
- It refuses a save that names a field hidden from a role; this packet stores what is typed for a price hidden by the cost right. Test one of each.

## Gates still open
Full CI (rides the batch); the controls seen red (the record gives no result); the tests of A1 and A2.

## Not verified
Nothing was run. A1 and A2 are traced in the code, not seen on a screen.

## Round 4 (read by the orchestrator, not by the reviewer of the earlier rounds)
Only 7ba80cf01..8e7d13aa1 was read; nothing was run. A1 done: `decide` answers valueHidden for any withheld field before a change or a move is applied, the card offers Decline alone and says who can approve. The older guard inside the save is gone; the only callers of applyChange and of the service's decide are in serving-gateways.ts (597, 622), behind the new check, and both compositions use it. A2 done: recordReadQuery, with a unit test on a type with bookings and the control start-asks-the-bookings-right.
For the join with READ-SCOPE-1: one asRead, with its hidden fields and the request's company; workflow approvals pass it too. Any new caller of applyChange or decide needs the same check.
