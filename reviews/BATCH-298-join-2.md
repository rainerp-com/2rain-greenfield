Verdict: ACCEPT
67350ef0811ab4b053511798483f858c01b1d8d3

Second part: `ba3b2cf000..67350ef081`. Read with git only: the merges of 295, 297 and OUTSIDE-1-B2 against what git alone would have made, the commit with the cures, five pictures of the database side by side by script, all 9,449 controls by script, and trial merges with 296 (b3aa83431d) and 301 (5ef4720009). Nothing was run. The accepted pieces were not read again.

## Musts
None at this commit. The two groups under "Traps" are musts of the next two merges.

## Shoulds
1. **The record tells an older story.** `docs/execution/packets/BATCH-298.md` still says:
   - that 0435 has the text of 0434, and that nobody after 0423 states `workflow_proposals_asker_check`. It is 0443 and 0444 now, and 0441 and 0444 both state that check;
   - that the walk counts 15, 34 and 54 (now 15, 59 and 63), and that there are 9,218 controls (now 9,449);
   - "as in the base" of batch 294 alone, also in the owner's table.

   It does not say what the notes ordered: the musts for the merges with 296 and 301, and shoulds 1 and 4 of B2 (its time was not measured; errors go to the log) as conditions before the word `asks` opens. Cure: write it before JOINED.
2. **The card in the real sign-in does not say what a press waits for.** `pilot-composition-root.ts` hands the chat no `readyBefore` (the "ready before" lists of 295), though that program has it. Case: a person asks the assistant to do a move that a list still holds back. The card says nothing, the person says yes, and only then does the press refuse, in words. Nothing wrong is written. Cure: hand it over there and in the type of `staff-chat.ts`.

## Answers
**1. My musts and shoulds are cured, all in `7b33052097`.**
- Must 1: the loop goes over `ofTheDesign()`. It has no control and needs none.
- Must 2: the owner's yes is in the record, and `OPEN_PARTS` in `apps/api/src/staff-chat.ts` holds it in one place. One case turns all three parts off and gets refusals in words. One case in the real sign-in has figures, the bank account named, and a payment put on two bills and taken off one. Each change waits for the press and has its proof.
- Should 1: cases and the controls `b298-tell-looked-for-first`, `b298-tell-looked-again`, `b298-alone-needs-its-person`.
- Should 2: `didOnce`, a case and `b298-taken-out-is-done`.
- The lane also found what my first read missed: the chat of the real sign-in kept no proof. It does now (`new AgentTrail(pool)`, control `b298-signed-in-proof`).

**2. `OPEN_PARTS` opens exactly the three parts.**
- The real sign-in's chat gets no `assistantActs`, no large changes, no files and no engine that sends. Dividing, turning back, every month and sending are refused, with a test.
- No act of 295 or 297 carries `byAssistant`, so the assistant can neither connect an app nor make a key, choose a role or end an app.
- What it can reach of 297 is reading: "Connected apps", "What apps did" and the like, for a person who may open those lists. The database asks that for each row, and no key is stored or shown.
- `autoApproveReversible` is off there, so every change waits for a yes. Each act is tied to its proof.

**3. Functions compared by script.**
- No function was changed by two sides, none lost a line, none is missing. Rights, policies, indexes and columns are exactly the sum of the sides.
- The only addition is the guard `program_never_writes` on eight tables of 295 and 298, which is right.
- `workflow_proposals_asker_check` in 0444 has all four kinds, and each forbids the columns of the others. A test covers every pair, with two new controls beside the two of 297.
- `staff_member_closed_part` and `staff_part_waits` are 297's text, complete here.
- `connection_staff_terms`, `role_press_held` and `staff_choice_grants` are 297's; they matter for 301.

**4. B2: the bill and the answer still share one calculation.** `letGoOnPage` is in `workedOut`, the reads by sets are kept, nothing was added to `readService`. Both cures are in, each with a test and a control: a customer's number in capitals gets no price and a word at that field; too many says why.

**5. Nothing weakened.** Every text a control quotes stands exactly once, and every file named is there. Two controls are gone with accepted 297 (`int1a-authority-resource`, `int1a-authority-company`); three were moved to the new text; ten are new. No limit was raised and no case dropped. The assistant's first call is still held under 16,384 bytes.

## Traps for the next merges
**With 296. The lane's note of 4e894de20a has the main point; this is how it stands once.**
1. **Tables.** 296's `0441_agent_trail.sql` stays and makes the three tables. Git calls it a rename on both sides and leaves two files: delete 298's `0443_agent_trail.sql`. A new file after 296's last one states two functions whole:
   - `agent_trail_tie` as 298 has it (a file brought in or taken back is tied too: `named IS NULL OR coalesce(did,'') NOT IN ('IMPORT','UI')`);
   - `agent_trail_rows` as in 0444 (acts about no record).

   The other five functions, the tables and the checks are the same on both sides by script. State no table, right or trigger again.
2. **The guard.** `program_guard_tables()` at the end of the last migration that makes a table. 296 adds six beside the three of the proof: `bank_account_holders`, `bank_line_papers`, `no_bill_yet_takes`, `no_bill_yet_words`, `row_makes`, `row_rule_looks`.
3. **Controls.** Those that change a line of `agent_trail_tie` or `agent_trail_rows` must name the NEW file, `b298-file-without-proof` among them. If they name 0441, the later file writes over the change and the control proves nothing. Those on the tables name 0441.
4. **`session.ts`, a record with its lines: 298's side whole.** 296 writes the proof around `#makeTogether`, 298 inside it. Keeping both writes two proofs for one act, and only the inner one is tied.
5. **`session.ts`, warnings before the yes: both.** 296's `readByAPerson(step.issue?.review ?? {})` goes into 298's loop over `ofTheDesign()`. 298's line alone loses the warnings of an Issue; 296's alone brings my first must back.
6. **`source-report-body.ts`, no plain union.** Both sides add a parameter `also` at another place. Order the parameters once and check every caller: a wrong one leaves a column out of what is read.
7. **`agent-trail-read.ts` and `journal-turn-back.ts`:** 298's reading stays (reports with tables, linked names, a report's own right). 296 holds the older text of BOOKS-PROOF-1. The books-marks file is not needed on either side, 0417 has it.
8. **First call.** 296 measured 16,355 bytes, 298 16,369, of 16,384, with different words. Measure anew; shorten purposes, never the limit.
9. **Closed parts.** 298's 0442 has to be written from 296's last text, or eight parts of 296 open. The walk does not find `alone` and `explain`: ask those two by name.

**With 301 (holds 299 and 300). The lane's notes have: one way to send, no program key for a connection that takes payments, the closed parts, the month-end box, the guard on tables. Missing:**
1. **`connection_staff_terms` is not only an order.** 298's own text goes on top. The one it renames to `..._any` must be 301's, with the mailboxes, and `..._general` 301's, with `takes_payments_in`. That comes out by itself only if 298's files run after 301's and restate neither. Test: sign a mailbox, a feed of rows, a payment service and an app, each once.
2. **`connection_consume`** is the only other function both sides change. Both rename and wrap it; the same test shows that each yes is used once.
3. **0441 exchanges words in standing functions** and stops the installation when a word is not found. That is loud and right: cure the text, never take the line out.
4. **What the three open parts reach grows with every merge.** "Answers" covers every list and report a person may read, so 296's and 301's too: rules for rows, received mail, payouts. That is what the owner said yes to, but one test has to ask, in the real sign-in, a list that is closed there and a list the person may not open. No new act gets `byAssistant` by the merge; `OPEN_PARTS` stays at three.
5. **`pilot-composition-root.ts`:** `agentTrail` for the chat and 301's `senderOf` both stay. `NO_MAIL_SERVICE` goes in both composition roots, `serving-gateways.ts` and `send-paper.ts`.

## For the owner
- **Open in the real sign-in with this batch, as you said yes to:** answers from reports and lists a person may read; putting a payment on bills and taking it off; naming the bank account. Every change waits for a yes and leaves a proof.
- **"A payment on bills" also covers a customer's payment on invoices.** It is one and the same act.
- **An app may type a price itself in a draft**, if you signed that field for it and the record is one your company made. The draft then says "Typed over", with the price of the list beside it. An amount of money on our own records is never an app's to give. The review of batch 297 had taken this for refused. Roles for apps are closed today, so nothing can do it yet.

## What I could not check
No test was run: green runs, red controls and measured bytes are the lane's word. The two merges ahead were tried with git, which shows conflicts of text and not whether the joined program works. The branches of 296 and 301 may still move; I looked at the commits named at the top.
