Verdict: REVISE
ba3b2cf000138e38991e80054485aae7fc8ea089

Read with git only: `git diff 0a51e8a756 ba3b2cf000` against the three pieces, the three merges by their conflicts, the later test commits, the functions stated again and the two database pictures beside each other by script. Nothing was run. The join is good: I found no way in which the assistant gets more than its person. Two things break the orders; both are small, and neither needs the rest read again.

## Musts
1. **`#moneyStep` does not go over `ofTheDesign()`, and the record says it does.** `packages/operations-agent/src/session.ts:4972` is still `for (const [index, step] of steps.entries())`; every loop beside it was changed. The orders name this trap, and `docs/execution/packets/BATCH-298.md` ("The join, by meaning", the line on `agent.noProof`) says it was done. No harm today: `send` rests on no operation, and "turn back" and "repeat" rest on operations of journals, which have no list of papers. The first act that does rest on one would be refused with "The money has to be issued before it is put on documents". Cure: that one word. No control is asked, because nothing can go red by it today.
2. **Not everything lands closed in the real sign-in, so this batch may not go in under the standing yes for closed batches.** The orders say "Everything stays closed". The record itself lists what is "Open there from the first day": answers from reports and lists, names of linked records, the number of a journal, booking bills, payments and journals (new in it, by BOOKS-HANDS-1: putting money on papers and off, and naming the bank account), and the proof of every answer and act. The accepted pieces were built so, and each change there waits for a person's yes (`autoApproveReversible: !options.signedIn`, `apps/api/src/assistant-endpoint.ts:445`), so I see no harm in it. But opening is the owner's to say. Cure: ask the question at the end of this file before landing; or, if the answer is no, close those parts behind the real sign-in as dividing and the acts are, with a case in `staff-chat`.

## Shoulds
1. **Three guards of the sending have no control**, though the orders ask one for each guard of both ways: (a) what the receiver may not see, looked for before the plan (`session.ts:4943`; it has a test) and (b) once more right before it goes (`session.ts:7694`; I found neither test nor control); (c) an AI employee, or a chat that is not kept, plans no act that is done alone (`session.ts:5518`; neither). The piece had none either, but the code was moved here. Cure: a case and a control for (b) and (c), a control for (a).
2. **An act whose answer was lost is asked about in a narrower way than before.** `did` in `assistant-acts.ts:460` first looks whether the design still offers the act. If somebody takes "turn back" out in Customize in that very moment, a journal that was turned back is not known as done. Nothing is booked twice, since the books refuse a second turning back, but the chat says the wrong thing. Cure: where the design no longer offers it, look at the receipt by its key alone.

## Answers

**1. One way to do an act: yes, with the guards of both.** `assistant-acts.ts` stayed; the one of AI-SEND-1 is gone and nothing calls it.
- From SAY-ENTRY-1: only acts that the catalogue opens and the design has, the right to every operation of it, the engine's own right, "changed since you looked", done once by its key, always a yes, the limits on every type it writes.
- From AI-SEND-1: a name stands for one thing or it asks, unknown answers are refused, the two looks at what the receiver may not see, a limit with a number, the chat it is said in, a proof without the words.
- Pressed twice: the key is asked first, so nothing happens again. Stopped in the middle: the act and its proof are one transaction. Changed between the look and the yes: the reading is made again and compared, refused if it differs. Another company, an archived or withheld record: the engine reads as the person, in their company. A limit: asked at the plan and again at the act; "repeat" now tells the limits all its operations, and a record made with its lines counts them.

**2. Money, sending, opening.**
- A journal by hand, "turn back" and "repeat" always wait for a person's yes, also in a chat that goes on by itself and for an AI employee whose owner allows everything.
- The only sending is a message into the list of a colleague of the same company. No email, no address of a stranger, no way out of the company (`SEND_WAYS`).
- No value of an engine on a printed paper came in.

**3. The named traps.** `agent.noProof` and `agent.proofKept`: one of each. The branch for acts stands before the check for an unknown word. `#factsOf` has both sides. The list of words has `each`, `steps`, `act` and `answers`. `#moneyStep`: must 1.

**4. Functions stated again: nobody's line is lost.**
- 0434 is the piece's text with one line changed: with a proof named, what is written as a file or a press is tied to it too. A person's own press names no proof and is not touched.
- 0435 is the piece's text with numbers changed in comments. The four functions it states anew carry every line of 0422 and 0423; `agent_trail_rows` carries 0434's and one condition more.
- `staff_member_closed_part`, `staff_part_waits` and `onNoForm` are those of the base. That is right: no ready form got a new part.
- Leaving out 0412 is right; 0417 states the same function with more.

**5. Rights: the owner's table is complete.** The picture has exactly 3 tables, 4 new callable functions, 4 inner ones, 4 said anew, 9 new guards and 1 said anew, 2 columns. The callable ones go to the login of the pages alone. No login has a right on a table. No new login, role, tick or clock. The words are plain.

**6. Closed.** Dividing, the acts, messages, kept chats, large changes and files are closed in the real sign-in; `staff-chat` proves that the model is told of neither dividing nor acts and that both are refused, and messages are closed in the database too. The new buttons stand under `engineAction`, which the last list (0432) still closes. Nothing starts by itself. The rest: must 2.

**7. Tests and controls: not weakened.**
- All 9,218 controls quote text that stands exactly once. None of the base is gone. Those that were moved point at the line that decides now, and the mutant does the same harm.
- The two controls of the pieces that are missing were already gone in the base.
- Tests that differ from their piece follow a rule of another accepted piece: an unknown word is refused instead of said, and a mark is asked by its name.
- The walk's numbers (15, 34, 54) are those of the record.
- RULE ZERO: no page, type or trade is known by name in the new code.

## For the next merge
- `packet/BATCH-294` went on after 0a51e8a756, and 295 and 296 land first: numbers, suites and readers anew.
- **297 and 298 both write the rule `workflow_proposals_asker_check` whole** (0437 there, 0435 here), and git shows no conflict: written in turn, the second takes away the kind of the first. Whoever lands second writes it with all four kinds (`workflow`, `agent`, `app`, `tells`), and each kind forbids the columns of the others: `told_by` empty for `app`, the app's columns empty for `tells`. The guard `standing_never_a_person` needs nothing: 0437 states the function, 0435 only what it is asked of.
- The assistant's first call has 15 bytes left.

## What I could not check
No test was run. The green runs and red controls are the lane's word. The whole suites are the full run's to answer.

## For the owner
**Rights:** three new tables that nobody can open directly, which keep what the assistant answered and did, for whom and under whose yes. Four new functions for the pages alone: write such a proof, list it, read what it rested on, and put a message into a colleague's list. No new login, role or tick.

**One question: may this be open in the real sign-in from the first day?** The assistant answers from the reports and lists that the person may read. It can put a payment on bills and take it off again, and it can name the bank account. It asks for a yes before every change. Everything it did and answered is kept as proof. Dividing an amount, taking a journal back, a journal every month and messages to colleagues stay closed there.
