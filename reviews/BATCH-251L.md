Verdict: ACCEPT
b242149d0047c6d04523366251aa32a676163f60

BATCH-251L, round 2. Read: the three commits `cacd284d7..b242149d0` on `claude/wip-BATCH-251L-fix`, the first review, the
review of BILLING-FOLLOWUPS-1, and the billing code on main (`817c849c7`). B1 is closed at the cause for the case
reported. One narrow silent double charge remains. Main does the same harm by a shorter route, so it is a follow-up here.

**Merge condition.** PR 350 still points at `cacd284d7`, which has the defect. This verdict is for `b242149d0`: the PR must
carry these three commits and be green on GitHub first. I found no GitHub run on the fix branch, and the record names none.

## Blocking defects
None.

## B1 of round 1: closed
- `unaccountedLines` (`billing-charge-set.ts:385-403`) finds live lines whose component is not in the plan version being
  drafted. Generate refuses `billing.coverageUnknown` before `coverageEvidence` and before every "nothing due" exit.
- The round 1 case: plan A's old `time` line is not in A version 2 (fee only), so all of Generate stops. Every binding is
  reviewed before anything is written, in one transaction, so nothing is drafted for plan B either.
- The second gap named in round 1 (an advance-only review drops the other allocations) is closed by the same check.
- No false refusal by an odd ID: every quote line carries a component ID of its own plan, percentages included.
- A stale draft line (record edited) is withdrawn as before, not refused; released lines are ignored.
- Splitting "time and fee" into two plans, swapping IDs between two plans, or renaming a component now refuses aloud.
- The refusal reaches the person unchanged when several plans are bound, and says how to get out.

**The test is genuine (by reading).** The new PostgreSQL case takes the real path: two rollbacks, the re-used ID bound WITH
the invoice, a running order. Without the check A finds nothing due and B drafts, so the client's lines become
`['210.00','210.00']` and the first assertion fails with the words the control declares. It also tests the way out (void,
then one 210.00) and a record never billed. Most of the diff in that file is the old body moved into a helper: no old
assertion was dropped or weakened.

## Wrong charges still possible at this tip
**W1. Same plan ID, same component ID, another KIND of charge. Silent. Not reachable click for click on main, but the same
double charge is, more easily.** (CAD)
1. Plan A v1: component `rental`, time, 30.00 a day, billed weekly. Order from 1 December, no end. Issued: 210.00.
2. Roll back. Bind A v2 with the invoice: component `rental` is now a one-off fee at service end. Beside it bind plan B:
   time, 30.00 a day, weekly.
3. 11 December, Generate: the ID `rental` is still there, so nothing is refused. A finds nothing due. B drafts 1 to 8
   December again: 210.00. The client is charged 420.00 for 210.00.

On main step 2 refuses the second binding. But main counts old charges as known for every plan merely DECLARED
(`billing-generate.ts:320` there). So on main: bill under A, roll back, bind B alone, Generate: the same second 210.00,
with no ID re-used at all. This branch refuses that. An owner who wants what W1 wants meets the double charge on main by
binding B only. So the branch closes the likely route and leaves an unlikely one (rollback, plan ID AND component ID both
re-used, the new charge not due yet, a second plan for the old work). That is why I do not block. Round 1 also said its
expected fix would miss this. The record, the design note and the code comment all state it openly.

**W2. The same with a meter:** same plan and component ID, another meter stream, beside a plan that reads the old stream.
Same shape as W1. Per the BILLING-FOLLOWUPS-1 review Customize cannot bind meters today; I did not check that myself.

I found no other silent wrong charge in billing here. In particular:
- An old plan that Generate does not draft (gone, only declared, or for quotes only) always refuses, whatever kind of
  charge replaces it. The new double charge found in BILLING-FOLLOWUPS-1 (daily price replaced by a flat price) is NOT here.
- A kept component with new prices, or a plan ID alone whose charge changed kind, is refused aloud when it is rated.

## Non-blocking notes
1. W1 needs no migration. The stored `occurrence` starts with the kind (`["time",..]`, `["fee",..]`, `["meter",..]`,
   `["pct",..]`, or `serviceStart`/`serviceEnd`), and `billing_coverage_state` already returns it. "Needs the stored plan
   version" is therefore wrong in the comment on `unaccountedLines`, design note 5.3 and the record. BILLING-FOLLOWUPS-1
   closes W1 this way; land it soon, keeping both checks as its review says.
2. The sentence says "an earlier version of rate plan"; after a rollback to an older version it can be a later one.
   "Another version" is always true.
3. After voiding, the prices pinned under the same plan ID stay. A fee of the new version that opens at an instant already
   pinned then fails aloud with a system error. The sentence should also offer putting the earlier billing rules back.
4. A newer version that keeps its components but has new prices fails as "semantic operation execution failed" once it
   rates billed days: loud, but no use to a person. The record says so.
5. The new "ordinary newer version" case finds nothing due, so it proves no false refusal, not correct re-rating. The
   integration case covers that part.
6. Round 1 notes 1 (no rule stops an assistant adding a pay rate) and 3 are listed as not done. Fine to file.

## Controls
- All 29 entries that touch a file changed in this round, or belong to the new manifest: each `original` occurs exactly once,
  none is a no-op. In the two edited `BILLING-MANY-1` entries only the claim changed.
- `b251l-dropped-component-refused` removes exactly the new refusal. The three journal controls each remove one strip
  (`selected`, `selections`, `rows`), and the test now proves that each part holds a record before it looks for a figure.
- None is not genuine.

## Join notes
- BILLING-FOLLOWUPS-1 conflicts in `billing-charge-set.ts` and `billing-generate.ts`; follow the seven points in its review.
- Shard 185 is now estimated at 450 s (290 + 100 + 60), well inside its limit.
- No migration, grant, permission, AI rule or runtime word changed in this round.

## Not verified
- I ran no test or control; counts and red runs are the record's statements. W1 and the main comparison are by reading.
- If the lane adds only results or record text after this SHA, a delta read covers it. Any later code change needs a read.
