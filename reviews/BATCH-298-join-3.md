Verdict: ACCEPT
9738c28a3d7880f3266e90dd17ee09263816acab

Third part: `67350ef081..9738c28a3d`. Read with git only: the merges with 296 (`f5de69363`, `d202f1afe`) and with 301 (`2332d0e32`, `a9caaf324`, `c8ea55e24`) against what git alone would have made, each commit between them, four pictures of the database side by side by script, and all 9,861 controls by script. 296 and 301 themselves were not read again. Nothing was run.

## Musts
None.

## Shoulds
1. **Only an owner should end a connection for payments.** `platform.pay_connection_end` (0465) asks `connection_guard(company,'manage')`. Every other kind is ended by the owner alone: `connection_may_turn` lets a manager only pause, a mailbox asks `mail_owner`, a feed asks `outside_mine`. An end cannot be taken back, stops customers' payments, and has a `knowingly` that its own text calls the owner's. 0469 says of "a connection of any kind" that a manager may turn one off, "not end it", which is not true for this kind.
   - It does no harm today: no page has it, the record says it under "For the short look", and 301 was accepted with it.
   - Cure, before a page gets the button: one line in the list of exchanged questions of 0469 (`connection_owner(company)` in `pay_connection_end`), with the test of a manager who is refused. The review of the end may stay with managers. Pausing stays with them too.
2. **Two tests of the note `open-for-BATCH-298` are not cured at this commit.** By reading, both are red. They are about the tests, not the program:
   - `test/postgres/query-filter-lowering.test.ts`: the list of policies of a record table leaves out the reader of the pages outside, but not `program_reads` of `north_star_program`.
   - `test/postgres/currency-settle.test.ts`, "the assistant uses no payment itself": it sends `{target, amount}` without `lines` and waits for words that are gone. It has to send `{"lines": [...]}`, look the bill up first, and expect "also books a gain or a loss". Its payment and its bill are both of today, so check that they differ in rate: at one rate the assistant may do it, and that is right.

## Answers
**1. What opens.** Exactly the three parts.
- `OPEN_PARTS` has `answers`, `moneyOnPapers` and `moneyAccount`, and is the only place.
- The real sign-in's chat gets six things of the program: proof, entry, two gateways, the reading side and `readyBefore` (should 2 of my last read, cured). It gets no acts of engines, no large changes and no files.
- `byAssistant` stands on three entries, as before the merges: turn back, repeat, send. No act of 296 or 301 got it.
- The test has a payment on two bills, off one again, and a customer's payment on an invoice. Each waits for the press, and each has its proof under the yes.
- A list the company did not add has no answer. One whose right is taken away in the middle is kept back.

**2. Another currency.**
- The gain or loss is asked in `#moneyStep` at the plan, for putting on and for taking off, and again right before the act is written down and done. Is there one, nothing is planned or done, and the person is sent to the page of the payment.
- The question is that of the page itself (`reviewUse`, `open_item_settle_preview`), so both say the same.
- The test holds the case where it comes only after the card. Each of the two places has a control.
- At one rate there is nothing to read, and it is done as in the money of the books.
- The sentence names no figure. That is right: the figure is read on the page.

**3. Rights.**
- Making a connection asks the owner for all four kinds. Ending one for payments: should 1. It is said in the record, not to the owner: see the end.
- No app closes a month: `role_press_held` asks `is_not_a_person`, and `staff_choice_grants` gives none of the three boxes of 300 to a role for an app.
- No app starts a ready-made set: only `whoActs` = person may, and its login has no right to those functions.
- No key of a program for a connection that takes payments.
- All 30 new tables of 301 have `program_never_writes`.

**4. The database, by script** (296 as the base, this batch before 301, 301, the join):
- Columns, constraints, indexes, policies, relations and all rights are exactly the sum of the two sides. None is lost, none is new.
- Triggers: the 30 guards are added. Seven are gone with the seven `card_` tables, which 301 took away.
- Nine functions differ from a plain sum, and each is right:
  - `connection_staff_terms` and `connection_consume` are ours over 301's, which stand whole as `..._any`;
  - `staff_member_closed_part` and `staff_part_waits` have every row of both;
  - `role_press_held` and `staff_choice_grants` are 301's text with our exchanged words;
  - `connection_key_put` has the line on payments.
- No function that came with 301 asks only "is it an AI employee".
- The traps of my last read are kept: 296's 0441 makes the tables of the proof; 0471 restates only `agent_trail_tie` and `agent_trail_rows`; `program_guard_tables()` comes last.

**5. `272d47b6dc` is the same rule in the new words.** Before, a claim of a run was asked; now `whoActs(...).kind === 'scheduledRun'`, which reads that very claim. An app falls through to the ordinary question and learns no more than a person without the right. The count in `who-acts` went from 4 to 5 with its reason.

**6. RULE ZERO.** The join adds no page, block, button or private wire. `untriedOf` goes by what the design can make, not by a name. The name of a bank account without its currency goes by the currency the engine gives.

**The merges by hand.**
- For the 42 program files that both sides changed since 296, I compared by script what each side had added. What is missing was exchanged on purpose: numbers, sentences, and the general refusal of 299 that the question above replaces.
- `session.ts` writes one proof for a record with its lines, and keeps the warnings of 296 in the loop over `ofTheDesign()`.
- `source-report-body.ts` has one parameter `also`.

**Nothing weakened.**
- Every text that a control quotes stands exactly once, and every test file named is there.
- The controls gone are the 42 of the card connection, with 301, and the two of accepted 297. Six are new.
- No test file of 301 is missing.

## For the owner
- **Open in the real sign-in with this batch, as you said yes to:** answers from reports and lists a person may read; a payment put on bills or on a customer's invoices, and taken off; naming the bank account. Every change waits for a yes and leaves a proof.
- **In another currency** the assistant does not put a payment on a paper where that gains or loses money. It sends the person to the page that says how much.
- **Only you connect anything**, payments too. Until should 1 is done, somebody who manages connections could also end one for payments. No page offers it today.

## What I could not check
No test was run: green runs, red controls and the 16,351 bytes of the first call are the lane's word. The early check was still going when I read. `packet/NEW-YEAR-1`, which the desk asks for before the pull request, is not in this commit and not read.
