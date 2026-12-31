# BATCH-298 — the assistant answers about the books, and acts

Status: BUILT
CI tier: pull request
Branch `packet/BATCH-298`, on 293 to 297 and on batch 301 (it holds 299, 300 and main with 296), which lands first. Integrator lane: no new feature. Critical: money, rights, company separation, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens the shared catalogues of sources and steps (its own record says how); the join adds no page, block or button.

## For the owner: everything new beside batches 296, 297 and 301, checked against the picture of the database
"The pages" is the program that answers a person's browser. **No new table, login, role, tick or clock, and no right on a table.** What 295, 296, 297 and 301 bring stands in their records (the three tables of the proof are 296's).
| New | What it is, in plain words |
|---|---|
| `person_tell` (the pages alone) | Puts one message into the list of one colleague of the same company, once; says who there is to write to, and whether one's own message went. |
| Said anew: `person_asks`, `person_ask_answer`, `agent_limit_add`, `agent_limits_of` | Same logins as before. They also know messages, "Read", and a limit with a number ("above 3"). |
| Said anew: `agent_trail_rows` (the pages alone) | An act about no record is told to its own person alone. |
| Said anew, inner: `agent_trail_tie` | A file the assistant brings in belongs to its proof too. |
| Guards | On questions: neither who gets nor who sends one is a robot; a message, an app's question and a workflow's keep to their own columns. New on `bank_account_holders` (of 296, which had left it out): no robot stands there as a person. |
| Columns `told_by`, `above_many` | Who sent a message; "more than so many" on a limit. |

**Open in the real sign-in's chat from the first day, by the owner's yes of 30 and 31 December 2026, exactly three parts:** (1) answers from the reports and lists the person may read; (2) putting a payment on papers and taking it off again, BOTH ways: a supplier's bills and a customer's payment on invoices; (3) naming the bank account. **In another currency than that of the books, a use that gains or loses is not the assistant's: it sends the person to the page of the payment, which says how much (299).** A person's yes stands before every change, every answer and act leaves its proof, and the card says what a press waits for. One list, `OPEN_PARTS` in `apps/api/src/staff-chat.ts`: `false` closes one. The chat itself is off until a company switches it on, as before.
**Closed there:** dividing an amount, "turn back", "repeat", messages (in the database as well), kept chats, large changes, files, every button of an engine, and all that 295, 296 and 297 closed: their lists stand as one in 0470, with the rows of 301, `staff_part_waits` and `staff_member_closed_part` have every row of each. Everything of apps and outside pages is closed.

## The pieces, each a merge of its own
| Piece, taken at | Migration |
|---|---|
| BOOKS-READ-1 `bcc8c77336`, BOOKS-ASK-1 `157364665e`, BOOKS-HANDS-1 `e012b682fb`, SAY-ENTRY-1 `99562d1a74`, AI-SEND-1 `64d1282908` | 0471 `person_tells`, after all others |
| BATCH-295 `e91e67b544` | 0434 to 0437 |
| BATCH-296 `2a3b66cb2a`, its last commit | 0438 to 0446 |
| BATCH-297 `33c4ec226d`; OUTSIDE-1-B2 `3e4796b1f8` | 0466 to 0470; none |
| BATCH-301 `981f10969d`, then `6e01a3eae1` and `a7c40bb549` | 0447 to 0465 |

Readers: operations 354, pages 326.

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
- `agent.noProof` and `agent.proofKept` once each; the list of words has `lines`, `file`, `into`, `reading`, `each`, `steps`, `act`, `answers`; `#moneyStep` goes over `ofTheDesign()`; the walk over the acts of the books: 15 done, 69 a person's, 64 not yet (108 a person's since 301).
- **The assistant's first call:** 16,351 bytes, 33 under the limit of 16,384, with 301 in.

## Found and cured here
- **The real sign-in's chat kept no proof at all** (`agentTrail` was not handed over), and its card did not say what a press waits for (`readyBefore`).
- **Eight closed parts of 296 would have opened:** 297 states the list of closed parts from an older text. 0470 has them all; test and control.
- **A company without the books could be refused a page with the list of what the assistant did** (or one over lines of the bank): the release tried out a journal that nothing there can make. `untriedOf`, test and control.
- Red at the heads of others, green here: 297 `design-writes`, `role-shared-tables`, `record-names`, `part-pairs`; 296 `standing-authority`, `books-ask`, `record-parts-budget`.
- The recorded pages have the script of CARD-1 and 13 more unit files their time. The site's process now loads one more plain text helper (`linear-text.ts`, by 296's `money-text.ts`), named in its list.
- **Of 296, before 301:** `record-parts-budget` at `2a3b66cb2a` says 213 transactions with every part placed, 2 before. Of five runs without `untriedOf` two were refused at publishing (a journal tried out) and three were not; why not always is not explained. The release of 296 does plan to try the journal, the one here does not.
- The warnings of 296 are read before a plan of the assistant in every way a paper is made; a price an app gives is marked "Typed over".

## Checked in the lane (no GitHub run was started)
- **After 301, as `agreement-early-check` asks:** the compiler, integration, agent (120) and contract suites and all architecture tests (531 green, five red for the reasons below); both type projects, declarations, eslint, prettier, boundaries, names of documents, language coverage, the quoted lines of all 9,861 controls, shipped release, lineage, demo, shards; both pictures of the database. 85 unit files that either side changed.
- **PostgreSQL, green after 301:** all 35 files of this batch's own, and those nearest to both, among them `standing-authority`, `closed-words-301`, `look-only-walk`, `online-payment-door`, `online-payments`, `mailbox-outbox`, `mailbox-reading`, `currency-said`, `batch-301-rules-abroad`, `connection-core`, `outside-rows-walls`, `role-choices-role`, `ready-set-clicks`, `books-ask`, `own-pages-speed`.
- **Controls run red and restored after 301:** the six new ones (a gain nobody read, twice; a key for payments; an app that closes a month, and its box; a dollar account by its name) and three older ones whose lines moved.
- **Red here only for want of a real Docker, of the whole history or of another user than root:** three of `dependency-boundaries`, one of `repository-hygiene`, one of `ci-checkout`, `check-records.sh`; the rooms for sandbox code (`code-room`) pass with the Node of the machine, not with one kept under root's folder.
- **Not run here, for GitHub:** the whole PostgreSQL and browser suites, the other unit files and controls.

## Open
- **The assistant and a journal in another currency:** the ledger refuses to post it before a person read its worth on its page; the assistant hears that only as the step runs, not at the plan. A payment in dollars through an account in CAD likewise needs the bank's own figure, typed on the page of the payment.
- **Before the word `asks` opens** (OUTSIDE-1-B2): long questions are not measured: give way between lines, measure 25 lines over five years, test the patience; write the kind of a program's error to the log.
- **Before the door opens to apps:** an app MAY type a price in a draft where the owner signed that field (kept closed, ruled); the yes to an app's line says the record's number beside its name (297, should 1).
- In a company with two currencies, a link given by name in a record made with its lines says nothing of its currency; the assistant is told to ask.

## Joined with 301 (299, 300)
- **299 had shut what this batch opens:** no payment on papers by the assistant, because the card had no list and no gain or loss. The list it has now. The gain or loss is asked at the plan and once more at the run (`reviewUse`); is there one, nothing is planned or done. Two controls.
- **Only an owner makes a connection, of any kind** (the ruling of 297), so one for payments too; 301 let whoever manages connections make one. Its tests say so now. **For the short look:** whoever manages connections may still END one for payments (`pay_connection_end`), which 297 leaves to the owner for the others. No page has either.
- No key of a program for a connection that takes payments. A mailbox, a feed, a payment service and an app are signed once each, each with its own words (`program-door`).
- **No app closes a month** or gets one of the three boxes of 300: refused by the form, by `role_press_held`, and now by `staff_choice_grants` (0469). Whoever starts a ready-made set has to be a person: an app is none.
- `connection_staff_terms` and `connection_consume` are ours over 301's; `staff_member_closed_part` has all 151 rows of both; no other function is stated by both. Compared by script with both pictures: nothing is lost, and all 30 new tables of 301 refuse an app.
- "Answers": in the real sign-in a list that the company did not add has no answer, and one whose right is gone is kept back (`staff-chat`).
- **One way to send mail: `document_email_apply`, 301's.** `SEND_WAYS` gets no line for it: email by the assistant is not built, and a line without its engine would promise it. A test holds that nothing there leaves the company.
- **A bank account that says its currency is "1020 US bank (USD)" since 301:** the assistant still finds it by the name a person says.
- Two sentences on the proof stood twice in the list of refusals; what an app writes was in neither list of writers. Found by the architecture suite, which had not run on this batch before.

## Found by the first full run (at 33b5af0ba6), cured
- **A Return, and putting a made unit into stock, broke at their review.** `previewMoveWarnings` asks whether an app wrote the record and nobody looked since (DOOR-2). It took the type from `effect.entity`, which an act of an engine does not have. The type comes from the read-back of the act now, so the warning stands there too.
- **A button that asks nothing refused its own yes** ("Something changed since you looked"), a copy without a question among them. Two rules stand for that case, and that of AI-SEND-1 took off answers that the yes sends again. Both leave the same answers now: every question, and no answer. The first cure, their order alone, broke a message that is only read and the opposite of a "no bill yet"; the read found it.
- **The income statement over 200,000 lines was cut off by its own limit, by chance.** After five readings on one connection PostgreSQL took a general plan. The reads of `ledger-report-read-model` are planned each time and not compiled, as in `books-source-read`.
- **The form still counted three rights for an app that the database refuses it** (the bank lists, the page of the company, closing its month): `roleChoiceGrants` leaves them out as `staff_choice_grants` does since 0469. Nobody had them.
- The long architecture tests ran out of their 35 minutes: two of them worked out the same thing for every script, some 14 minutes in all. Each command and file is worked out once now: 4 seconds, with the same answers.
- Two tests: the guest's list of rights is compared by `rightsListed`, as its sisters are; the assistant's payment abroad stands before the month is closed.

## Test it yourself (local demo)
1. "Rent 850.00 from the bank, 60 % shop, 40 % office." Read 510.00 and 340.00, say yes, then "Post it". "Take back the one from today", yes.
2. "Tell Ben that it is posted." It goes at once. Place the list "What the assistant did and answered": all of it stands there, each with whose yes.
