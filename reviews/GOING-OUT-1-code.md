Verdict: REVISE
d2ac7ae66cd5be6878e14f6618de3ae441c12f88

First full code review, range 462244ce2..d2ac7ae66. Read with git only; nothing was run.

## Blocking (1)

**B1. A thing goes out unpaid through an ordinary action, once that action shares the stage of the one that lets go.**
- Where: `packages/canonical-model/src/bills-paid.ts:169`, `letThroughStages` (the stages of the `warn` actions, less those of the `refuse` actions); `packages/customization/src/bills-paid-draft.ts:92`, `applyBillsPaid` (only `requires.atOut && into(through)` is refused); used by `packages/postgres-provider/src/going-out.ts:152`, `askRules` (`letThroughStateIds.includes(row.state)` then `continue`).
- What is wrong: the exemption at the hand-over and at the slip hangs on the STAGE alone. An action WITHOUT the rule that leads into the same stage is never looked at: not when the rule is added, not when it is compiled, not when such an action is added later (`apply/lifecycle.ts` gives a new action no condition). "A stage of its own" is only checked against the stage of the chosen action.
- Case: a made-up type with Draft, Ready, On site. "Make ready" Draft to Ready, paid, asked again at the hand-over. "Let go unpaid" Draft to On site, with its own right and a reason. "Go on site" Ready to On site, an everyday action. Customize accepts all of it without a word.
  1. The bill of CAD 180.00 is paid, "Make ready" goes.
  2. The payment is taken back; 180.00 is owed again.
  3. Somebody without the right to let go presses "Go on site": it asks nothing.
  4. "Hand over": the record stands in On site, so nothing is asked. The tent is out, 180.00 unpaid, no reason and no yes to any figure. The same with a slip: the stock leaves.
  With an everyday action Draft to On site it does not even need the payment to be taken back.
- It is also the opposite of what the approver reads (`billsPaidSentence`): asked "whoever or whatever does it; not while it stands where "Let go unpaid" brought it".
- Smallest cure, both halves: (a) `letThroughStages` keeps a stage only when EVERY active action into it is a `warn` one of this rule, and it is not the first stage, so an action added later closes the exemption by itself; (b) `applyBillsPaid` with `atOut` refuses in words when another action leads to the stage of the one that lets go, as it does today for the chosen stage. One unit test for each, and one on PostgreSQL: such a record at the hand-over is refused.

## Needs a word from the orchestrator (not blocking: the brief's own ruling was followed)

**O1. A damage deposit counts as payment of the bill.** `packages/postgres-provider/src/bills-paid-fact.ts:215`, `priced.length ? priced : kinds`. The platform's own guidance (`change-kinds/declare-held-money.ts`) says to leave the mark "part of the price" OFF for a security that comes back. A company whose only held money is such a deposit: rent 180.00 billed and unpaid, deposit 500.00 held, and the hire goes out as "paid". The brief says "money held in advance on the record counts as paid", and form and approver text name the kind, so it is not hidden; but the company has no way to say "not this kind". Proposed: a tick on the rule for whether held money counts, or only marked kinds. Decide before the rule is opened in the real sign-in; today it is closed there.

## Filed

- Exchange of what is out, and `recordExisting`, are not asked (the record says so). No change in Customize makes a `recordExisting` action, so that door is not open to a company. An exchange puts a second unit out for one whose payment was taken back since; the approver text "whoever or whatever does it" should name it.
- A record that was let go and then moves on to a further stage is asked again and refused at the hand-over, although somebody with the right said yes. The way out is to hand over from that stage, or to pay.
- The share cannot be changed and the rule cannot be taken off in Customize ("already looks at whether its bills are paid"). The same as every older rule on an action, so not from this lane; it weighs more here because it stops hand-overs.
- `slotLateSentence` says the price is "worked out for all the days, exactly as when the end is changed first"; what is charged counts from the hand-over (test: booked -3 to -1, out today until +2, two or three days at 90.00, not five). The figure on the review and on the bill agree; the approver's sentence should say what is charged.
- A bill that is credited whole, with nothing billed again, comes to 0.00 and lets the record go. Consistent: a credit that says "bill it again" frees the lines (0333), and then "Nothing is billed yet" refuses.
- A bill that covers several records counts whole for each (decided in the record): refused until all of it is paid, never the other way.
- A second press with the same key after the hand-over is done and the payment was taken back since reads "Nothing was handed over", though it was, by the first press. Nothing changes in the data.
- The comment of `trial` in `UnitTransferRequest` and that of `previewUnitStock` now stand above the new members.

## What I found right

- What is paid: total less credits less the bill's own balance, by currency, own company only, void left out, a draft or no bill refused, half a cent up. Held money counts total less balance, so it is not counted twice once it is used on a bill.
- Under the lock: bills and held money `FOR SHARE NOWAIT` before the credits are read, in the transaction that writes; a busy row refuses in words and nothing is kept.
- Doors that do ask: the hand-over's own button, a unit that is stock (`within`, before commit), kits, sets and kinds (same executor), a workflow and the assistant (same executor), a slip by its button and as a step of a list, a hand-over as a step of another record's action. Letting go needs the figures that were read, so no linked move, no ticked rows and no other page can do it.
- Late hand-over: both rights, the stage limit of the change of dates, only the end and only later, only one named unit outside a group, 31 days by the company's calendar; the new days meet the same exclusion and the same check of the plan; end, hand-over, stock and the record's dates in one transaction. Two at once: one goes.
- Leaks: who may not read every bill type and the held money reads no figure, no name, not even whether it is a draft; the links to bills are left out too. A role that sees only its own records cannot be made for a bill type (`ACTION_KEYS`), so the sums give nothing away there.
- 0393: compared line by line with the last text (`booking_apply` 0356, `booking_may_go_out_late` 0292, `staff_member_closed_part` 0392). Nothing lost; only the marked lines are new. `booking_apply` stays SECURITY DEFINER with its search_path and time zone; the other two were and are not.
- Closed in the real sign-in, in SQL and in the worker: `billsPaid`, `late`; `declareFarDates` as a whole.
- Far dates: keeps all that was typed, goes on with the same button, says nothing of a date that stood there, never refuses.
- RULE ZERO: both rules, the late choice and the distance are choices in Customize on any type; no type or page is named in what ships; tests stand on made-up types.
- Older tests: the three click tests read the new sentence and press again; no assertion was taken away. The controls that moved break the same thing as before, by their text.
- A company that chose nothing: no new refusal found. It also gets the repaired price of planned dates and the look at who is in the way beyond 400 days.

## New grants or rights
None. No GRANT, REVOKE, role, permission or table in 0393. `lateEnd` lengthens to 31 days how long a booking may go out late, only where a company chose it.

## Not read
The assistant's draft code and prompt texts beyond their schema, `render.ts`, `targets.ts`, `scripts/`, `ci.yml`, shard lists and `part-pairs.json`; the stock kernel outside the changed lines; the SQL of kits, sets and kinds. The controls were read, not run; no test was run.
