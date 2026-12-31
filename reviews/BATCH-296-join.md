Verdict: ACCEPT
b20d36da9c0b83c9f8ec2d58e14bea5b199b07e8

Read with git only: each merge against what git alone would have made of it, the commits that are no merge, both pictures of the database side by side by script (base e91e67b544), the 14 changed functions line by line, each migration of a piece against its joined form, all controls by script, and trial merges with 298, 299, 300, 301 and 302. Nothing was run. I found no way in which the joined program books money without a yes, twice or in the wrong amount, or in which a right that was taken away lives on.

## Musts
None in the program or the database. The record is not finished (should 1); fill it before the queue.

## Shoulds
1. **The record says BUILT and its proof is a blank.** `docs/execution/packets/BATCH-296.md:53` still holds the word `@@CHECKS@@` where "Checked in the lane" should stand, and there is no "JOINED BATCH-296" commit yet. Whoever reads the record cannot tell what was run on this tree. Cure: write what ran, on which commit, and what was red before; then the closing commit.
2. **In the real sign-in the assistant's proof is not kept.** `apps/api/src/pilot-composition-root.ts` hands the chat four things and not `agentTrail`, and `session.ts` (`#proveAct`, and where an answer is given) then goes on without a word. Case: a deployment switches the chat on (`STAFF_ERP_CHAT`), a person lets it change a record: the database writes a row that says only "its proof was not written down", and of an answer nothing is kept. The record of BOOKS-PROOF-1 tells the owner that the proof is kept there too. The chat is off by itself, so nobody is harmed today. Cure: `agentTrail: new AgentTrail(pool)` there and in the type of `staff-chat.ts`, as 298 has it already; or the sentence in the record, and the chat stays off until 298.
3. **The owner's table leaves out two things.** (a) `bank_apply_statement` has two new acts, `sayHolder` and `unsayHolder`: who may match says whose card an account is, and from that day that person sees its lines. The table only says "know whose it is". (b) Fifteen older parts that were closed alone and open inside a set are closed there now (tax code on a button and in prices, going out late, five of a paper, priced lines, stock before approval, three of an approval and others). That is a change from the first day, though only a closing. Words for both are below.
4. **Two sentences of the record are not exact.** `alone` and `explain` do not stand in `staff_part_waits` or `onNoForm` (rightly: their kinds are no kinds of a ready form, such a set is judged part by part), but the record says that all four pieces' lines stand in both. And that no condition can stand on the Post of a journal is asserted in `test/unit/ai-warns.test.ts:152`, not in `batch-296-warned`.
5. **A guard was passed by another name.** Commit 57651a4025 writes `fulfillmentTable as tableOf` in `docgen-bill.ts`, and `partyCalled` for `partyName`, because shared code named a document more often than main. The meaning is the same and nothing is hidden from a company, but the count of `general-blocks.test.ts` no longer sees these places. Cure, some day: give the helper itself a general name, everywhere.
6. **"Asked once in a request" is keyed by the request and the version of the policy, not by who was asked.** `everyReadOf` in `packages/runtime/src/item-costs.ts`. Today each request asks through one gateway only (a workflow makes a request view of its own for each call), so the answer is right. If a request is ever asked through two, a wide one and a narrowed one, the answer of the first serves the second. Cure: the gateway in the key as well, one line.
7. `packages/postgres-provider/src/agent-trail.ts:2` says migration 0413; it is 0441.

## Answers

**1. Money: sound.**
- *A rule for rows with a warning.* `make` collects the warnings of every step it does. At one row the words stand before the yes and the yes is compared with them again behind the locks; for many rows and in a run of the AI the row stays, with the words; the undo does the same. The list "ready before" of batch 295 refuses inside the writer, so no rule passes it.
- *By itself.* The database asks for a live rule that may go alone, an open run of the same person, that somebody looked at what the rule would have done, and that nobody took this row back before. Whatever did not come from a press counts as by itself.
- *Cards with rules.* A paper and a line that would both bring the cost in are refused, whichever comes first (two guards in the database, on the match and on every entry). A line something was made of is held: not withdrawn, not replaced, its match not let go. The match form puts the entry of the line's own paper first. A request for a slip is no way of booking, so no rule is learnt from it.
- *Two equal payments of a connection stay two:* `bank_lines_plan` is the text of 0433 with the two lines of BANK-RULES-1.
- *A bill with a customer on each line:* closed, one draft for each customer, all or nothing. Nothing in the join touches its sums.
- *Missing bills and the Post of a journal:* the question sits in the one action that posts a journal (`DOCUMENT_POST`), so it is asked on every road: by hand, by a rule, by the assistant, over many. The reversal that the clock posts is rightly not asked.
- *Amounts written in one place (ONE-COPY-1):* no resolution of a conflict there; what git joined stands as the piece has it.

**2. Closed in the real sign-in: yes, everything a company would use.** `declareRowRule`, `declareOddRule` and `declareNoBillYet` whole; `alone`, `eachCustomer`, the five of A5 and `explain` as parts, in the program and in `staff_member_closed_part`; those of kinds a ready form writes also in `staff_part_waits` and `onNoForm`. Buttons of an engine and lists over a source are closed as before.
- *Going by itself:* `bookRowsItself` and `matchItself` are handed on in `serving-gateways.ts` and `composed-application-runtime.ts` and called by nothing: no page, clock, worker or tool.
- *What a person meets from the first day:* a Collect button that already stands says which work can be billed and no press finds; the fifteen older parts wait inside a set; the assistant, where it is switched on, can add up reports and leaves a row for each act (should 2). No sum changes.

**3. Rights: the table is complete, the counts are exact.** 9 new tables, all held to the company or closed whole, and none open to a login. 54 new functions: 19 a login may call (17 the pages, 2 the lists), 35 nobody can call. All 19 run with the owner's rights and a fixed search path, none is open to PUBLIC. 14 changed functions. No new login, role, tick or clock; no grant of an old function changed; no function, guard, index, policy or limit is gone. (CARD-1's own index was left out rightly: `bank_lines_replacing` of 0433 is the same.)

**4. The speed cures give the same answer.**
- `bank_shown` (0446): the same entries, named first instead of "this one or one of that list"; the same company, the same live deposit, the same comparison.
- `ledger_source_lines` and `_balances`: a setting only.
- The right to costs is asked live each time; only the long list of every right to read is remembered, for one request and one version of the policy, which was read just before. A right that is taken makes another version. An answer that failed is not kept.

**5. Tests and controls: not weakened.**
- 9,394 controls (9,203 in the base). Each quotes text that stands exactly once, and every file it names is there. None of the base is gone; 67 older ones follow their text to its last place, with the same claim. None of a piece's own controls was lost.
- 79 new test files, none gone. One case of the base has another name because it asks something else: a choice of one answer is allowed now (TOGETHER-1, read there). No case is newly skipped.
- No limit was raised: the first call of the assistant is 16,355 of 16,384 bytes. One is looser: `card-asked` lets 500 lines take more than 5 seconds where the same press without cards takes long as well. Beside it now stands a stronger one, how many lines of the books are looked at.
- The branch has moved on by one commit, f720bf30f1, tests only: days in one zone, more reasons, and one control less (`b296-equal-payments-of-a-connection`). `rows-second-equal-payment` still proves the same. I did not read the rest of that commit as part of this verdict.

**6. Functions stated whole by two pieces: no line of either is lost**, compared by script.

## For the next merge
Git shows no conflict for these, or none at the place that matters.
- **299, 300 and 301: `bank_match_undo`. The most important one.** Their 0438 states it whole from the old text, without the line "what was made of a line is let go only by the undo of the booking". Standing after 296 it takes that line away. Case: a rule booked the rent of 850.00 from its line; somebody takes the match back; the record stays posted, the line is free and is matched with another paper: the rent stands twice. The control still finds its text in 0439, so it says nothing; `row-make.test.ts` and `row-make-beside.test.ts` turn red. If 296 comes after them, its 0439 takes away `currency_takes_back` instead. Whoever is second states both lines.
- **299, 300 and 301: the two readers of the books.** Their 0440 drops and makes them again without `enable_nestloop = off`; reports then take 2 seconds again, by chance. Set it once more at the end.
- **299, 300 and 301: a rule books in another currency at a rate nobody read.** CURRENCY-1 wants every press to say what an amount is worth at home before the yes. For a journal with marks it writes that into the `summary` of the review. `make` in `row-make.ts` (`stepOf`) takes the input and the yes of that review and shows its `warnings` only. Case: a line of USD 500.00, a rule for it: one press, or "Book what the rules know" over many, books it at the rate of that day, and no page has said the rate or the amount at home. A move that a posting rule books, and a journal without marks, should be refused instead, by reading: safe, but such rows can then not be booked there. Whoever is second gives `row-make.ts` the worth: said at one row and compared again; over many rows and in a run of the AI the row stays with the words. With a test in US dollars and a control.
- **299, 300 and 301: the Post of a journal.** Keep `review: reviewNoBillYetDraft` on `DOCUMENT_POST` beside what they put there (git shows a conflict close by, not at this line).
- **300 and 298: what is closed opens again.** 300 states `staff_member_closed_part` whole in 0447 and 0449 and `staff_part_waits` whole in 0447 and 0448; 298 states the first in 0442. Without 296's lines, eight parts open in the first (`alone`, `eachCustomer`, `moreLines`, `only`, `answers` twice, `addresses`, `explain`) and all of A5's in the second. State both from the last text. The walk through sets does not find `alone` and `explain`.
- **298 has the assistant's proof a second time.** Its 0443 makes the three tables that 0441 makes here. Keep 0441, and let 0443 state only what is new in it: `agent_trail_tie` (files brought in) and `agent_trail_rows` (acts about no record). Call `program_guard_tables()` after the last new table: if 296 comes after 298, its nine tables have no guard against a program's login.
- **298: keep `agentTrail` in `pilot-composition-root.ts` and `staff-chat.ts`** (should 2).
- **302 stands on this join before AI-WARNS-1 came in.** Its two lists of closed parts hold every line of 296 and its own. Its rule "asked only when" and the warnings before a rule for rows meet for the first time: one test, a warning that is asked only of some records, booked by a rule.
- **Numbers.** 298, 299, 300 and 301 all begin at 0438, so two files with one number stand side by side. The numbers of the PostgreSQL suites (895 to 909) are used twice in the first lines of the tests; `package.json` shows it, the tests do not. Readers do not clash.
- **The assistant's first call has 29 bytes left.** The next new kind of change does not fit.

## For the owner
**New rights: none.** No new login, no new tick, no table open to anybody. Nine tables, 19 functions the program may call.

**What is new, all closed until you open it:** rules that book a row; whose card an account is and which slip belongs to a line; bills that are expected and not here; several companies as one; "say what changed"; odd entries; a button with several lists; a proof of what the assistant read and did.

**Worth knowing before cards are opened:** who may match bank lines says whose card an account is. From that day that person sees the lines of that card: day, words and amount, never a balance.

**From the first day in the real sign-in, three small things.** Collect says when work can be billed but no press finds it, for example hours without a day. Fifteen older parts of the design can no longer slip through inside a set of changes. Where the assistant is switched on, it can add up reports for a person, only what that person may read; each act leaves a row in the database for ever. Its full proof is not written there yet (should 2).

Nothing opens by itself, so the batch may go in as a closed one, once its record is finished.

## What I could not check
No test was run; green runs, red controls and the measured times are the lane's word, and the record does not name them yet. That the two speed cures are fast on a large company I can only read, not measure. The trial merges show conflicts of text and lines that are lost, not whether the joined programs work. The heads of the other batches may move; I looked at 330a532b89 (298), cf8c30fab1 (299), f9dc48f27f (300), 86b755dc32 (301) and f9ce473dd9 (302).
