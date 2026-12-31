Verdict: REVISE
fb0e0ae4d392820575d2fd162703742e8cf7cafc

Read: 33b5af0ba6..fb0e0ae4d3 (first to 83d979ca2d, then the two commits after it, which do not touch the must), by git only; nothing was run. General blocks only: yes, no type or page is known by name. One must; the other cures hold.

## Must

**1. A message can be opened and not marked as read any more, and the opposite draft of "no bill yet" refuses its own yes** (`step-engines.ts`, the two rules in `reading`). The order cures a copy and breaks buttons where a question that MUST be answered is closed by the engine.

The digest of a yes holds the answers as they are, so "" and "not there" are two different yeses. With a closed question that is required:
- The look (nothing typed): the older rule goes first now and writes every question as "". Its review is signed over these.
- The yes (the same "" sent back): it counts as filled in, `problemOf` misses the required answer, so the engine is read unfilled and answers with `closed`. The older rule does not apply (something was typed), the rule of AI-SEND-1 does, and it takes the closed answers OFF. The digest is over nothing: "Something changed since you looked", every time.

A copy passes because its required question is filled in by the company and the other two are not required: its yes never comes to the second rule.

Where it happens, both shipped:
- `answerAsk` with a message (`person-asks.ts`, `message`): all six questions closed, `how` is required, and the ready-made list asks all of them. At 33b5af0ba6 it worked, for both sides took them off. By reading, `person-tell-clicks.test.ts` is red now, at "It is marked as read." It is not among the files of the run on b9e23896dd that I saw; `person-tell.test.ts` is, and does not press this button.
- `draftNoBillYet` where the paper came in the same month (`opposite`): `account` and `cost` closed, `account` required. Its tests send answers at the look, so none of them sees it.

Nothing wrong is written: it is refused. But the press can never succeed.

**Cure:** both rules leave the same answers. In the rule of AI-SEND-1, in place of taking the closed ones off, write what the older rule writes: `answers = { ...answers, ...taken(button, {}) }`. All open questions are closed there, so what a form sent for them is still thrown away, and what the company filled in stays on both sides. The order can stay as it is now.
**Tests:** `person-tell-clicks` and `record-copy` together on the cured commit; and one that opens the opposite draft with nothing typed and gives its yes.

## The four questions
1. **Two rules.** Besides the must: no yes goes through that was refused for a good reason. Right, problem, `agreed` and digest are compared as before. A question from a list this person may not see is left out by both rules. A link is held out of both (it is always typed, and `linked`). A button of a row goes the same way as one of a record. `send` with its two questions open comes to neither rule. `bookPayment` with all three closed has none that is required, and is right with the new order.
2. **`previewMoveWarnings`.** Right. It is the same way the gateway itself finds the type of such an act (`actedOn`). Were the type another one than the record's, the function finds no row and nothing is said. It is asked only after the right to press was asked, and says no more than the page of the record.
3. **Settings of the ledger's reads.** They can change no result: they end with the transaction, and hold only how PostgreSQL plans. In a shared snapshot they stay for the reads after them; `books-source-read` does the same since EXPLAIN-1. A read there that calls a function many times plans it each time. No harm that I can name.
4. **The two tests.** Both still prove what their names say. The payment abroad asks for the sentence and that no entry was made, now in an open month, so it is refused for the gain or loss and not for the month. The guest's list drops only lines `binary_upgrade_*` that this PostgreSQL has no function for; every other right is compared both ways.

## The two later commits
- **`role-choices.ts`:** right. The form leaves out for an app exactly the three that `staff_choice_grants` leaves out since 0469 (`readBank`, `seeCompany`, `closeMonth`), and every grant in the function goes through the same `has`. It only takes away.
- **`test-lock-observability`:** the same answers. The pattern keeps no state between calls, files do not change while it runs, and what a file calls and names does not depend on who asks. No check is weaker.

## Should
- The record says "A button that asks nothing refused its own yes ... The older one goes first": put it right with the cure, both rules leave the same answers.

## For the owner
Nothing new: no right, login, table or function in this difference.
