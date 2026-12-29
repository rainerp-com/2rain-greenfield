Verdict: REVISE
056a7c1d443656c479149038709c3965fb447f0f

Second read, 29 December 2026: the change 8415f85a69..056a7c1d44 alone. Read with git; nothing was run.
B1, B2, B3 and the sum are right. Two faults are left, both with small cures. Nothing else blocks.
## F1. "Money, stock and postings" does not hold for a step that posts to the books
A company builds its own type "Expense claim" and gives it a posting rule: the step "Approve" writes a journal entry.
The owner sets: the AI never does it, "Money, stock and postings". The AI presses "Approve": nobody is asked, the entry is in the books.
Why: the kind comes from `confirmationClassOf` (`risk.ts` 222), which says money only for tier `o1`. A stage move is always `o0`
(`customization/src/apply/lifecycle.ts` 414 and 863), also when a posting rule stands on it. The entry is written right after the move
(`record-move-after.ts`, `engines`). Neither `requiresIssueReview` nor the gateway keeps such a move from the AI.
It was so at 8415f85a69 too; my first read missed it. Found by reading; no test shows it yet. It is wider than what the lane filed: no amount is needed.
The cure, and the answer to question 4. Of the two proposals I advise the wider one, read from what the design declares:
a deed is ALSO of the kind money when one of these is true.
- Its tier is `o1`. That is so today, and I found no other operation by which the AI can take or move stock.
- Its operation declares `effect.approval.amount`. Take the declaration, not the value: an amount that cannot be read still counts.
- It is the post or reverse step of a posting rule. `postingRuleWriteOf` (`posting-rule-step.ts` 45) already answers that: `post` or `reverse`.
The narrow proposal (the amount alone) leaves the case above open.
Where: as an added kind in `#factsOf`, through `kindsOf`, so the plan, the deed, `moves` and the sum all get it.
NOT in `confirmationClassOf`. An AI employee's own settings read that one, and a move would leave "Adding and changing". An owner
who set "changes: ask, money: run" would then no longer be asked.
What it breaks:
- A limit that stands: only in the demo; `agent_limits` is not on main. The same limit then asks or forbids more, as its words say.
- The words: none change. A limit on "Adding and changing" still holds for the same move. One limit counts a deed once.
- An AI employee's list: nothing, if it is done as above. Its own settings have the same gap (a posting move is "changes"): file it.
- A routine: a move with a readable amount asks only when the sum is over. A step that posts by a rule and declares no amount
  asks every time under "above 5,000", also for 12.00, as stock documents do today; the form says so. Reading the amount from the rule: file it.
- An order released at 3,000.00 and its invoice of 3,000.00 in one chat are 6,000.00 for a money limit. Say it in the record.
One sentence on the form is needed beside it. "Place order" on the shipped Purchase order (`purchase_order_release`) is `o0`, posts nothing
and declares no amount until the company sets approval by amount. So the limit in the lane's own test, "Asks first, Money, stock and
postings, Purchase order, above 5,000.00 CAD", is not asked when the AI places an order of 8,000.00, before or after the cure. For example:
"Placing an order, or another step that posts nothing, moves no stock and has no amount set for its approval, is 'Adding and changing records'."
Tests: "never, money" and a step with a posting rule; "above" and a move that declares an amount, under and over; the sentence on the form.
## F2. The card says that an amount is not known when it is
`limit-words.ts` 87: whenever there is no total, the card says "How much this comes to is not known before it is done. Your yes covers it,
whatever it is." There is no total in two more cases: the deed is in another currency, or an earlier deed had no amount.
An invoice of 8,000.00 USD under a limit in CAD: the amount is known and stands on the card. The yes does not cover "whatever it is"
either: if it rises to 9,000.00 USD the deed is refused and asked again (`deedMay`). The deed is safe; the sentence is not true.
Cure: three sentences. In another currency: "This is 8,000.00 USD, which cannot be compared with that." With an earlier unknown:
"How much was done before is not known; this one is ...". Only when this deed's own amount is unknown: today's words. One unit test each.
## 1. The three cures
- B1 cured. `#factsNow` reads the declared amount in the view of the deed, for the kept chat and the AI employee, right before it is
  written down. A plan says "not known" when an earlier step writes the record or its lines, at any depth. More than the card showed is
  refused and planned again. Issuing makes its review anew and compares all of it. A limit on a type covers its lines.
- B2 cured. The AI employee asks `planMay` at the plan and `deedMay` before each deed, and no setting answers a limit that asks.
  If the limits cannot be read, nothing is written.
- B3 cured. One function, a minute, only the person's own chat, by the chat that the page shows. A closed panel, a hidden page, another
  person, a restart: nobody is there. A helper of a watched chat counts as alone unless it is shown itself; that asks more, never less.
- Each test would be red without its cure, by reading: the line that comes before or during the plan, the setting that allows it, the page closed.
## 2. The sum
- One plan, and one chat with its helpers: right. Many small deeds add up; sizes count, nothing is netted.
- Refused or failed: not counted. Undone: still counted. Tried again: once, under its number. Waits for a yes: counted when it begins.
  End not known: counted.
- Two helpers at once: the lead is locked, then all are read, then it is written. The second sees the first; the test holds the lock.
- Another currency, or an amount nobody declared: asks, never 0. Under "never" that refuses it.
- A yes clears only the limits its card showed, up to the steps it counted. A yes to something else clears nothing.
- A chat that ended and is taken up again keeps its sum. A new chat begins at 0, and the form says so.
## 3. Migration 0398
No wider right, no new function. `agent_run_append` is stricter (the labels `said`, `undo`, `erased`). `agent_run_erase` takes one more state,
as ordered: a chat that rests, if all its helpers have ended; it stays locked and only the person's own. The index holds titles only.
The owner's table is true: nine tables, seventeen and eight functions.
## 5. At the join
All three take the new text of 0398 (blob faca3416); each still has the old one (ea14deb8), ASK-PERSON-1 under the number 0403.
- BULK-1: hand over ONE deed: `bulk`, the kinds from `kindsOf` (with F1), the types with what they are part of, and all records together
  as one amount; `null` if one is unknown or there are two currencies. It goes through `begin`, so it is in the sum before the job starts;
  a job that was stopped counts whole. Before each piece use `deedMay`, and keep the amount and the limits that the card showed: today a yes
  of the person also answers a limit with an amount that was set later.
- ASK-PERSON-1: in `answered` keep both, `givenAt` and `cleared`. `#forget` must empty its questions too. RUN_STATE_VERSION stays 2. A question moves no amount: leave limits with an amount out for `askPerson`, or
  "Everything, above 5,000" asks for a yes before each question.
- CHAT-BLOCK-1: the panel's `follows` line falls away with the old file. The new page sends the chat it shows as `follows` with each `list`,
  only while it can be seen (the server side is one handler). Else a person who only looks counts as gone after a minute. Its card shows
  every reason: the sum stands there.
## Not read
The generated `ci.yml`, `package.json` and schema snapshot; the browser specs. Read whole, no fault: `run-sum.ts`, `turn.ts`, `metering.ts`,
`task-list.ts`, the end of the panel. That the tests are green is the lane's word; the whole suite was not run by anybody yet.
