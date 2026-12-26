# LOOSE-ENDS-271 — four loose ends: time corrected on a closed job, an unseen mark-up, a clock on a finished job, shorter controls

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51870310147
Branch `packet/LOOSE-ENDS-271` from `packet/BATCH-270` `50bda0f31`. Critical: migration 0307 (0304 on its branch; the merge guard, the clock's stage check). No new permission, role, ledger role, account, tax rule, setting or reader. Nothing posts or sends by itself.

## What it does
1. **CLOCK-CLOSED-1.** Time corrected or added on a job in its last, approved stage waits for an approval that cannot come. The review of the correction, and of Add time, now says so before the yes: no button bills it, nothing will remind you, settle it by hand (an invoice for what is missing, a credit for what is too much). The billing button says the same instead of "Approve it again". The merge asks only for time a button can still bill: ended AND last corrected or added before the approval, the button's own test.
   Where a record's history does not show its approval at all, the merge still stops, now with a way out in words: press the button once, bill by hand what it leaves, archive the job.
   At 64.00 an hour, 2:00 billed as 128.00, then closed: corrected to 2:30, 32.00 is billed by hand and the customer can be merged (before: stopped for ever). An hour nobody billed, not corrected since the approval, still stops the merge.
2. **MARKUP-UNSEEN-1.** A price shown by a tick (32.00) was hidden from everybody when an OLDER mark-up table existed that no role of the person reads. That table now counts as unseen. If a role of theirs does read it, the price stays hidden until its fields are hidden too, and the approver reads that. What cannot be told counts as seen.
3. **A waiting workflow step that creates a record** is nothing to a person who sees only their own records, unless the new one names them (or, for a line, belongs to a record of theirs): not listed, neither approved nor declined. Tested through the page as well.
4. **REPAIR S21.** CLOCK-FIX-1's choice refused only once the owner had made it. Now no clock starts where the work is over, choice or not, on the record or on the record a line belongs to. The database decides under its lock, after the receipt, so a repeated press keeps its first answer. The page says why instead of offering the button. Clocking out is always possible. Draft stays allowed.
5. **The five `ws1-` controls** stand on short tests of their own (`whole-shops-amounts` unit, `whole-shops-bills`, `whole-shops-exchange`), same broken line, same reason. The whole shops stay as tests, but no control shows any more that they themselves notice the slip; no limit was raised, no control dropped.

## "The work is over", exactly (review, B1)
Read from what the owner said, never guessed: a stage only cancelling actions lead to, or a last stage marked **Success** (or Blocked, which ends it as cancelled). Moves an engine makes count as leading on. A neutral, "Needs attention" or unmarked last stage takes time as before: 0:30 at Ready for pick-up is 32.00 at 64.00 an hour. The first stage is never over, though an action cancels by going back to it. One function (`stageIsOver`) answers for what Customize offers and what the database accepts, so Customize now offers such an unmarked last stage too.

## A refusal that can stop work done today
Whoever clocks late work on a job at a last stage marked as finished is refused. The sentence says: take the job back, or make a new one. What the owner can do: add an action that leads on from that stage. The mark of a stage that exists cannot be changed in Customize. Somebody named for it can still add time by hand.

## Numbers and shared files
- **Migration 0307** restates `time_still_due`, `require_record_archivable` and `time_stage_allows` from 0303, and adds `time_approved`, which nobody may call directly. No table, no grant. `db/schema.snapshot.json` was regenerated; the base's had no 0303 yet, so its diff holds that too.
- Twelve older controls follow: eleven to the restated text in 0307, one to a changed line in `role-reads.ts`; what each breaks is unchanged. Their names: `booking-archive-check-unscoped`, `be-merge-takes-a-held-unit`, `be-merge-forgets-a-finished-holder`, `clock-fix-stage-of-the-record`, `clock-fix-merge-asks-what-is-due`, `booking-class-archive-member`, `merge-unit-still-out`, `merge-customer-link-open`, `merge-credit-still-expected`, `merge-clocked-time-lost`, `merge-asset-in-the-books`, and `read-scope-together-they-tell-the-cost`.
- **Company B** (`company-rule-pins.json`, both texts compared): one sentence of the assistant's guide to "where a clock may start" ("an empty list lets a clock start again at every stage at which the work is not over"). Release, prompt, forms and approver's text: the same bytes.
- Three older tests held yesterday's answer (a clock started on a closed job): `merge-clocked-time`, `line-host`, `record-facts-linked`. They now start the clock before the closing, or expect the refusal.

## Controls (`LOOSE-ENDS-271.expected-red.json`, ten; `WHOLE-SHOPS-1`, five)
Each was applied in a copy of the tree, its test run once, and the set of red tests and their words compared with what is declared; the green half is the plain run below. The repository's own runner was used only to validate all 7,207 entries, not to run them.
- **Ten of this packet, all red as declared:** `le271-clock-on-a-finished-job`, `-clock-on-a-line-of-a-closed-job`, `-over-is-guessed`, `-first-stage-not-told`, `-merge-waits-for-ever`, `-merge-loses-billable-time`, `-review-names-no-way-out`, `-old-mark-up-read`, `-new-record-of-somebody-else`, `-new-line-of-somebody-else`. Two were first declared wrongly and corrected. `-first-stage-not-told` got a name pattern after its run.
- **The five `ws1-`:** red as declared. Two take half a minute, three under 5 minutes here for one run (before: 33 to 41 for both halves on GitHub).
- **The twelve that follow:** red as declared. `merge-clocked-time-lost` now names its own test, as the new tests beside it turn red with it too.

## Gates
PostgreSQL 16 (en_US.UTF-8), Node 22.22.2, the machine's Chromium; on the code of round 2, passed/failed.
- **New or changed files:** `clock-over` 7/0, `merge-clocked-time` 5/0, `role-reads-approvals` 8/0, `mark-up-unseen` 5/0, `loose-ends-clicks` 1/0 (the clicked journey), `whole-shops-bills` 2/0, `whole-shops-exchange` 1/0, `line-host` 11/0, `record-facts-linked` 6/0.
- **Every other file that starts a clock, merges or shows such a price:** `line-host-clicks`, `-automation`, `clock-stages`, `clock-fix-clicks`, `clock-corrections`, `time-clock`, `time-billing`, `-invoice-type`, `has-now`, `-finish`, `workflow-happened-clock`, `record-facts`, `three-in-one-line-hours`, `agent-tasks`, `pairs-fix`, `role-shown-prices`, `bill-taken-drafts`, `merge-running-time`, `merge-records`, `booking-edges-holds`: 0 failed. On round 1's code only: `labour-cost`, `has-now-lists`, `bill-stages`, `time-totals`, `work-plan`, `customer-own-rate`, `role-reads`: 0 failed.
- **Long clicked journeys:** `owner-clicks-repair`, `owner-clicks-add-boxes`, `returned-unit-repair`, `three-in-one-together`: 1/0 each. A first try beside other suites failed on this machine's memory and time limits.
- **On the joined trees of BATCH-271:** `clock-over` 6, `loose-ends-clicks` 1, `mark-up-unseen` 5, `merge-clocked-time` 5, `time-billing` 12, `line-host` 11, `record-facts-linked` 6, `whole-shops-bills` 2, `whole-shops-exchange` 1. None red.
- **Unit parts 1 to 5** 5,862/8, compiler 239/0, integration 477/1, walkthroughs 499/0, agent 110/0. The nine red are the base's (see "For the join"). **Architecture** 430/6: they need a real Docker or a user other than root, as in CLOCK-FIX-1.
- `tsc`, eslint and prettier on touched files, `regen-shared --check`, shards `--check`, schema snapshot, expected-red `validate`: green.
- **Not verified:** full CI; the two whole shops themselves; every other PostgreSQL file.

## For the join
- PROOF-2's test "TODAY WRONG S21" (`clockAnywhere` in `proof2-repair-hours-days.ts`) turns red with this cure: expected is then done on the Draft, `timeClock.recordOver` on the Cancelled and the Closed job.
- Red on the base already, same words there: `merge-points-at` (`changeHistories`), `learn-tour`, `steps-that-stay` (`MODULE_STARTING_VALUE_REFUSED`), `fixed-asset-depreciation`, `customization-ai-draft-slice2`, `surface-data-binding` (goldens), and `part-pairs`: "every two parts" compared on the base too; "role.own, then step.agree" and its parent were not run there, but no line of that refusal is changed here.
- `require_record_archivable` has an eighth reason (`timeUnapproved`): a lane that adds one takes the next place in the list.

## Limits
- Whether a stage lets a record be approved again is read from the actions alone, not from who may press them or what guards them.
- A last stage without the mark of finished work still takes a clock (a line's stages carry no mark at all). The owner can leave it out by choosing the stages.
- On the page a stage reached only by cancelling that leads on, and has no mark, keeps the button; the database refuses the press.
- A first stage marked Blocked, to which a cancelling action returns, shows no button on the page, though the database would allow the clock.
- Time settled by hand is not known to the button.

## Test it yourself
1. Close a job whose time is billed once approved. Its page offers no clock and says why.
2. As the person named for it, correct an entry to half an hour more. Before the yes you read that no button bills it. Confirm, press the billing button: it says "bill that time by hand".
3. Merge the job's customer into another: the job no longer stands in the way.
4. Tick a price for a role, with an older mark-up table that role cannot read: the price shows. Give the role that table: it is gone.
