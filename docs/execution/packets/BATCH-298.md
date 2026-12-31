# BATCH-298 — the assistant answers about the books, and acts

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-298`, on 293 to 297. Integrator lane: no new feature. Critical: money, rights, company separation, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens the shared catalogues of sources and steps (its own record says how); the join adds no page, block or button.

## For the owner: everything new beside batches 296 and 297, checked against the picture of the database
"The pages" is the program that answers a person's browser. **No new table, login, role, tick or clock, and no right on a table.** What 295, 296 and 297 bring stands in their records (the three tables of the proof are 296's).
| New | What it is, in plain words |
|---|---|
| `person_tell` (the pages alone) | Puts one message into the list of one colleague of the same company, once; says who there is to write to, and whether one's own message went. |
| Said anew: `person_asks`, `person_ask_answer`, `agent_limit_add`, `agent_limits_of` | Same logins as before. They also know messages, "Read", and a limit with a number ("above 3"). |
| Said anew: `agent_trail_rows` (the pages alone) | An act about no record is told to its own person alone. |
| Said anew, inner: `agent_trail_tie` | A file the assistant brings in belongs to its proof too. |
| Guards | On questions: neither who gets nor who sends one is a robot; a message, an app's question and a workflow's keep to their own columns. New on `bank_account_holders`, said anew on `row_rule_looks` (both of 296): no robot stands there as a person. |
| Columns `told_by`, `above_many` | Who sent a message; "more than so many" on a limit. |

**Open in the real sign-in's chat from the first day, by the owner's yes of 30 and 31 December 2026, exactly three parts:** (1) answers from the reports and lists the person may read; (2) putting a payment on papers and taking it off again, BOTH ways: a supplier's bills and a customer's payment on invoices; (3) naming the bank account. A person's yes stands before every change, every answer and act leaves its proof, and the card says what a press waits for. One list, `OPEN_PARTS` in `apps/api/src/staff-chat.ts`: `false` closes one. The chat itself is off until a company switches it on, as before.
**Closed there:** dividing an amount, "turn back", "repeat", messages (in the database as well), kept chats, large changes, files, every button of an engine, and all that 295, 296 and 297 closed: their lists stand as one in 0451, `staff_part_waits` and `staff_member_closed_part` have every row of each. Everything of apps and outside pages is closed.

## The pieces, each a merge of its own
| Piece, taken at | Migration |
|---|---|
| BOOKS-READ-1 `bcc8c77336`, BOOKS-ASK-1 `157364665e`, BOOKS-HANDS-1 `e012b682fb`, SAY-ENTRY-1 `99562d1a74`, AI-SEND-1 `64d1282908` | 0452 `person_tells`, after all others |
| BATCH-295 `e91e67b544` | 0434 to 0437 |
| BATCH-296 `a9c5e3fc58` | 0438 to 0446 |
| BATCH-297 `33c4ec226d`; OUTSIDE-1-B2 `3e4796b1f8` | 0447 to 0451; none |

Readers: operations 324, pages 322. 296 gets one more commit after `a9c5e3fc58` (its guard on `row_rule_looks`, which 0452 has here as well): not named when this was closed, not in.

## The join, by meaning
- **ONE way to do an act: the gateway of SAY-ENTRY-1 (`assistant-acts.ts`); that of AI-SEND-1 is gone.** It stays because there the design says which acts a record has, the right to their operations is asked, and the engine is asked by its key whether it was done. From AI-SEND-1 it took: a name stands for an ID, what a colleague may not see is looked for before the plan and again right before, a limit with a number, the chat it is said in, an act about no record. One mark in the catalogue, `byAssistant`: `withYes` (turn back, repeat) always waits for a yes; `alone` (send) goes under the limits. Done `alone`, an act runs under the key written down for it: by that the database knows the assistant's own.
- **The word `act` of the plan** was a list of one, "send", which would have shut out the two acts of the books. Open now where those are.
- **Every act has its proof.** Three had none and git saw nothing: a record made with its lines at once (LINES-AT-ONCE-1), a file the assistant brings in or takes back (EXCEL-IN-1, written as a file), and "repeat", of which the ledger leaves no receipt (it has one now, in the same transaction, where the assistant does it). For the file one line of the guard `agent_trail_tie` is wider than in the piece: with a proof named, what is written as a file or a press belongs to it too.
- **A record made with its lines at once** is asked what an entry is asked: both sides, the accounts, the cost that would count twice. Its lines are the assistant's own word, a limit with a number counts them, and its currency goes by what it rests on. The lines take the currency their record says.
- **The marks of a posted line** (shop, place) came twice. REPORT-TWO-1's stay (0417, with name and code); 0412 of BOOKS-ASK-1 stated the same function and is not taken. A condition on a mark asks its name ("mark.shop.title").
- **A report with two lists** is answered whole (296); its marks to go on are of 298's one kind, else the second page would be refused.
- **What a plan is missing** (SAY-ENTRY-1) names fields of the design; told only to who may use the operation (the rule of BOOKS-READ-1).
- **A long plan:** a group that the host wrote out is told by its step numbers; every other plan that is too long is refused, "make two plans".
- **Limits on "repeat"** saw only its first operation after the merge; `done` in `#factsOf` holds all of them.
- **A row that is the record** (BOOKS-ASK-1) does not say its own name in a second column (REPORT-TWO-1).
- `agent.noProof` and `agent.proofKept` once each; the list of words has `lines`, `file`, `into`, `reading`, `each`, `steps`, `act`, `answers`; `#moneyStep` goes over `ofTheDesign()`; the walk over the acts of the books: 15 done, 69 a person's, 64 not yet.
- **The assistant's first call:** 16,355 bytes, 29 under the limit of 16,384, by shorter words.

## Found and cured here
- **The real sign-in's chat kept no proof at all** (`agentTrail` was not handed over), and its card did not say what a press waits for (`readyBefore`).
- **Eight closed parts of 296 would have opened:** 297 states the list of closed parts from an older text. 0451 has them all; test and control.
- **A company without the books could not publish a page with the list of what the assistant did** (or one over lines of the bank): the release tried out a journal that nothing there can make. In 296 as well; `untriedOf`, test and control.
- Red at the heads of others, green here: 297 `design-writes`, `role-shared-tables`, `record-names`, `part-pairs`; 296 `standing-authority`, `books-ask`, `record-parts-budget`.
- From the board's list of traps, cured as in 296's own cure (`check/BATCH-296-cure`, not merged: its number is not named yet): the recorded pages have the script of CARD-1, 41 unit files their time, a design that is null asks for no words. The site's process now loads one more plain text helper (`linear-text.ts`, by 296's `money-text.ts`), named in its list.
- **For 296:** its cure of `record-parts-budget` places the two lists of the proof too; at `a9c5e3fc58` that is refused at publishing, and once published costs 211 transactions. It needs `untriedOf` and the separate budget from here.
- The warnings of 296 are read before a plan of the assistant in every way a paper is made; a price an app gives is marked "Typed over".

## Checked in the lane (no GitHub run was started)
- Both type projects, declarations, eslint, prettier, boundaries, names of documents, `regen-shared --check`, the quoted lines of all controls, shipped release, lineage, demo, the picture of the database made anew and compared with 296 and 297: nothing lost.
- **PostgreSQL, green:** 43 files, what the merge of 296 touches again after it, among them `staff-chat` (both ways of a payment), `books-hands-walk`, `books-ask`, `person-tell`, `books-proof`, `standing-authority`, `program-door`, `outside-door`, `batch-296-joined`, `batch-297-closed`, `row-make`, `together-reports`, `own-pages-speed`.
- **Controls run red and restored:** all `b298-…` (ten of them in the first part of this lane, not again), and those of others whose lines moved.
- **Not run here, for GitHub:** the whole PostgreSQL, unit, agent, browser and architecture suites, and the other controls. Red here only for want of a real Docker or of history: `repository-hygiene`, `dependency-boundaries`, `g16-linked-reads-s2`, `check-records.sh`.

## Open
- **Slow:** each of the two lists of the assistant's proof (296) asks the right to every record type by itself: about 105 transactions and 0.1 to 0.2 s more on a page where a company places it. `record-parts-budget` holds that number; every other part costs nothing.
- **Before the word `asks` opens** (OUTSIDE-1-B2): long questions are not measured: give way between lines, measure 25 lines over five years, test the patience; write the kind of a program's error to the log.
- **Before the door opens to apps:** an app MAY type a price in a draft where the owner signed that field (kept closed, ruled); the yes to an app's line says the record's number beside its name (297, should 1).
- In a company with two currencies, a link given by name in a record made with its lines says nothing of its currency; the assistant is told to ask.

## Musts for the merge with 301 (it holds 299 and 300 and lands before this)
- One way to send: the email becomes a way in `SEND_WAYS` with `leaves: true`, through `document_email_apply`; `senderOf` per company stays, `NO_MAIL_SERVICE` goes. No new act gets `byAssistant`.
- No program key for a connection that takes payments: `takes_payments_in IS NULL` wherever `connection_kind_of_another_login` is asked. `connection_staff_terms` as here over 301's text; `_any` and `_general` are 301's. Sign a mailbox, a feed, a payment service and an app once each.
- `staff_member_closed_part` and `staff_part_waits` keep the rows of every side; `bank_match_undo` keeps 296's line and 301's; 0450 exchanges words in standing functions and stops loudly; `program_guard_tables()` once more after the last table.
- `role_press_held` and `staff_choice_grants`: our text over 300's lines, so that no app closes a month (`closes_month`) or reaches the other new boxes; with a test.
- "Answers" reaches the new lists of 296 and 301: a test with a closed list and one with a list the person may not open. `agentTrail`, `readyBefore` and `senderOf` all stay in `pilot-composition-root.ts`.

## Test it yourself (local demo)
1. "Rent 850.00 from the bank, 60 % shop, 40 % office." Read 510.00 and 340.00, say yes, then "Post it". "Take back the one from today", yes.
2. "Tell Ben that it is posted." It goes at once. Place the list "What the assistant did and answered": all of it stands there, each with whose yes.
