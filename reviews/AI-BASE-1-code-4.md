Verdict: REVISE
e407fbc87bf792f32890168987f18aa2d220b6b9

Part 2 (LIMIT-STEP): the change `555236cce4..41c9400368`, and the five lines after it (two older controls quote the new lines, their claims
are the same). Read with git; nothing was run.
The amounts, the steps and the database are right. One thing is left: a limit that names steps says nothing of a step that comes later.

## Blocks
**F1. A new step is silently outside a limit that names steps, and the owner is told nowhere.**
(`run-rights.ts` `isAbout`: `deed.steps.some((id) => steps.includes(id))`; `agent_limits.step_ids`; `ai-limits-action.ts`; `engine-answers/ai-limits.ts`)
- Dana sets "Never does Approve on requests", a type of her own. Months later somebody adds the action "Approve at once" in Customize, to the
  same stage. The AI takes it and nobody is asked. The page of the limits still shows "Approve", with no sign that there is a new step.
- The record files one narrow case of this (a new step under a name that a limit has). The form, its review and the page do not say it.
- What a limit does with each change of the design, by reading:
  - a new step: outside, silently;
  - a step with another name: still held, and the page shows the new name, because the limit goes by the ID;
  - a step that is gone: the page says "a step that is not there any more", which is right;
  - an amount that is gone: it asks every time, which is right;
  - a new record type: not held by a limit on one type, as its words say; "All records" covers it.
- **Cure.** Keep with the limit which steps the type had when it was set. A step that was not there then is not known, so the limit holds for
  it too. The page names it: "New since then, and held as well: Approve at once." If that is not meant, the owner lifts the limit and sets it
  again. One sentence of it on the review.
- **Tests:** a limit on one step, then a release with one step more: the limit holds at the new one, not at an old one that was left out, and
  the page names the new one. Red without the cure.

## The questions
1. **The sentence on the form is true now.** Placing a purchase order only changes its stage and is a change; closing, reopening and
   cancelling a placed one are money; "can be" and "'Everything it does' covers every step" are both right.
2. **Ways past a limit with steps and an amount.** Closed, by reading:
   - several records: each counts, and the sum goes over one chat and the chats it opens, for the plan and right before the step;
   - the same step on the same record counts once, by its larger amount; "not known" wins over any amount;
   - a draft changed after the yes: read again right before the step, and more than the card showed asks again;
   - an amount that is empty, in another currency, or not for this person to see is not known, so it asks; a negative one counts by its size;
   - a step that opens another record carries that record's steps too; a move that does a linked step beside it is refused to the AI;
   - an amount that the step writes itself counts as written; where the step may move a total, the amount is not known.
   What a company's own workflow does is not the AI's deed and no limit looks at it, as before. Left open: F1.
3. **Old limits.** One without steps and amount is stored, read and said as before. One difference, and it is right: a limit on money above an
   amount asked at every step that a posting rule books, because the amount was not known. It is known now, so 3,000.00 under a limit of
   5,000.00 runs. The record should say so where it says "unchanged".
4. **Database.** No new grant, function, role or reader. `agent_limit_add` takes two more answers and is still for an owner of the business
   only; `agent_limits_of` tells the same two readers two things more. The snapshot fits the file.
5. **RULE ZERO is kept.** `optional`, `after` and "Update the choices below" are general; the code names no type, step or amount. The tests use
   two made-up types. The new button also stands on "This is our own company", where Enter now updates the choices first.
6. **Words:** plain. See small 1.
7. **Tests.** Each new rule has one that is red without it, by reading. "changes: ask, money: run" asked before too; it is the test I asked for by
   name. Not tested: a step that is gone, and a step that opens another record.
8. **An AI employee's settings.** A step that posts, or names an amount for its approval, is now a change and also money, so "money: ask,
   changes: run" asks. It only ever asks more: a kind is added, none taken away, and a large plan counts as before. **But the record's "This
   holds behind the real sign-in too" is not so today:** the signed-in chat has no AI employees (`staff-chat.ts`), so nothing changes there
   until they are opened. Please correct the record.
9. F1.

## Small, none blocks
1. "Empty: only by an amount that the step itself names" leaves out what a posting rule books. Add "or books".
2. A limit on "Place order" is not about changing a quantity on an order that is placed: that is a step of the line. Worth a sentence on the form.

Not read: the browser pictures, and 0398, which did not change. That the tests and the two controls are as the record says is the lane's word.
