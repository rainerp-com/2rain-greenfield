# BATCH-298 — the assistant answers about the books, and acts

Status: BUILDING
CI tier: pull request
Branch `packet/BATCH-298` from `packet/BATCH-294` at 0a51e8a756. Integrator lane: no new feature. Critical: money, rights, company separation, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens the shared catalogues of sources and steps (its own record says how); the join adds no page, block or button.

## For the owner: NOT approved yet, everything new
"The pages" is the program that answers a person's browser. Compared with batch 294 by the picture of the database, this is all: 3 tables, 4 functions a login can call, 4 that none can, 4 said anew, 9 guards new and 1 said anew, 2 columns. **No new login, role, tick, clock, and no right on a table.**
| New | What it is, in plain words |
|---|---|
| Tables `agent_trail`, `agent_trail_contents`, `agent_trail_ties` | What the assistant answered and did, for whom and under whose yes; what it had looked up, with the values of then; which change belongs to which act. No login can open them. |
| `agent_trail_write` (the pages alone) | Writes such a proof down, for the person signed in. |
| `agent_trail_rows` (the pages alone) | Lists a person's own answers, and the acts on records of types they may read. An act about no record is told to its own person alone. |
| `agent_trail_contents_of` (the pages alone) | Reads what an answer or an act rested on. |
| `person_tell` (the pages alone) | Puts one message into the list of one colleague of the same company, once; says who there is to write to; says yes or no to whoever asks whether their own message went. |
| Said anew: `person_asks`, `person_ask_answer`, `agent_limit_add`, `agent_limits_of` | Same logins as before. They also know messages, "Read", and a limit with a number ("above 3"). |
| Inner: `agent_trail_person`, `agent_trail_tie`, `agent_trail_kept`, `agent_trail_emptied` | Who is asking; ties an act to its proof; nobody changes a proof; who erases a chat empties its answers. |
| Guards | On the three tables: nothing is changed or deleted, and no robot stands there as a person. On every receipt: an act of the assistant is tied to its proof or stopped; a person's own press is not touched. On questions: neither who gets nor who sends one is a robot. |
| Columns `told_by`, `above_many` | Who sent a message; "more than so many" on a limit. |

**Closed in the real sign-in**, as the pieces left it: dividing an amount, the acts "turn back" and "repeat", messages (in the database as well), kept chats, large changes, files. New buttons stand under `kind=engineAction`, which is closed there as a whole; no ready form got a new part, so `staff_member_closed_part`, `staff_part_waits` and `onNoForm` are as in the base.
**Open there from the first day: the owner's yes of 30 December 2026, to exactly three parts:** answers from the reports and lists the person may read; putting a payment on bills and taking it off again; naming the bank account. A person's yes stands before every change, and every answer and act leaves its proof. They stand in one list, `OPEN_PARTS` in `apps/api/src/staff-chat.ts`: `false` closes one.

## The pieces, each a merge of its own
| Piece, taken at | Migration |
|---|---|
| BOOKS-READ-1 `bcc8c77336`, with BOOKS-ASK-1 `157364665e` and BOOKS-HANDS-1 `e012b682fb` | 0443 `agent_trail` |
| SAY-ENTRY-1 `99562d1a74` | none |
| AI-SEND-1 `64d1282908`, which brings BOOKS-ASK-1 up to `3c77403a71` | 0444 `person_tells` |
| BATCH-295 `e91e67b544`, with 293 and 294 | 0434 to 0437 |
| BATCH-297 `33c4ec226d` | 0438 to 0442 |
| OUTSIDE-1-B2 `3e4796b1f8` | none |

298's own stand after those of 297, so nothing of 297 changes if it lands first.

## The join, by meaning
- **ONE way to do an act: the gateway of SAY-ENTRY-1 (`assistant-acts.ts`); that of AI-SEND-1 is gone.** It stays because there the design says which acts a record has, the right to their operations is asked, and the engine is asked by its key whether it was done. From AI-SEND-1 it took: a name stands for an ID, what a colleague may not see is looked for before the plan and again right before, a limit with a number, the chat it is said in, an act about no record. One mark in the catalogue, `byAssistant`: `withYes` (turn back, repeat) always waits for a yes; `alone` (send) goes under the limits. Done `alone`, an act runs under the key written down for it: by that the database knows the assistant's own.
- **The word `act` of the plan** was a list of one, "send", which would have shut out the two acts of the books. Open now where those are.
- **Every act has its proof.** Three had none and git saw nothing: a record made with its lines at once (LINES-AT-ONCE-1), a file the assistant brings in or takes back (EXCEL-IN-1, written as a file), and "repeat", of which the ledger leaves no receipt (it has one now, in the same transaction, where the assistant does it). For the file one line of the guard `agent_trail_tie` is wider than in the piece: with a proof named, what is written as a file or a press belongs to it too.
- **A record made with its lines at once** is asked what an entry is asked: both sides, the accounts, the cost that would count twice. Its lines are the assistant's own word, a limit with a number counts them, and its currency goes by what it rests on. The lines take the currency their record says.
- **The marks of a posted line** (shop, place) came twice. REPORT-TWO-1's stay (0417, with name and code); 0412 of BOOKS-ASK-1 stated the same function and is not taken. A condition on a mark asks its name ("mark.shop.title").
- **A report with two sides** would have been answered with one of them. It is refused in words, and both its lists can be asked. Open: to answer it whole.
- **What a plan is missing** (SAY-ENTRY-1) names fields of the design; told only to who may use the operation (the rule of BOOKS-READ-1).
- **A long plan:** a group that the host wrote out is told by its step numbers; every other plan that is too long is refused, "make two plans".
- **Limits on "repeat"** saw only its first operation after the merge; `done` in `#factsOf` holds all of them.
- **A row that is the record** (BOOKS-ASK-1) does not say its own name in a second column (REPORT-TWO-1).
- `agent.noProof` and `agent.proofKept` once each; the list of words has `lines`, `file`, `into`, `reading`, `each`, `steps`, `act`, `answers`; `#moneyStep` goes over `ofTheDesign()`; 25 new acts of batches 291 to 294 have their answer in the walk: 15 done, 34 a person's, 54 not yet.
- **The assistant's first call:** 16,369 bytes before and after (limit 16,384). No new kind.

### Functions that two pieces state in full
`person_asks`, `person_ask_answer` (0423), `agent_limits_of`, `agent_limit_add` (0422): their last texts in the base are, byte for byte, those AI-SEND-1 was written on. `agent_trail_rows`: 0435 has 0434's text and one condition more. The guard `standing_never_a_person` and the rule `workflow_proposals_asker_check`: stated by nobody after 0423.

## Checked in the lane (no GitHub run was started)
- Both type projects, the build with its declarations, eslint and prettier on what changed, boundaries, names of new documents, `regen-shared --check`, the quoted lines of all controls (9,218), the shipped release, the lineage, the demo, the picture of the database made anew.
- **PostgreSQL, all green at the end.** After the last merge: `person-tell`, `person-tell-clicks`, `person-ask`, `books-proof`, `books-read`, `books-hands-walk`, `books-ask`, `say-entry`, `say-entry-limits`, `say-entry-card`, `record-with-lines-assistant`, `file-jobs-assistant`, `bulk-agent`, `agent-run-worker`, `standing-authority`, `application-grants`, `workflow-proposals-clicks`, `cash-flow`, and the page budget `own-pages-speed`. Before it, after the merge that brought them: `books-ask-rights`, `books-hands`, `books-hands-choices`, `books-read-proof`, `agent-limits-amount`, `say-entry-spread`, `staff-chat`.
- **Without a database:** all of `test/agent`, the lists of the tree, and the unit files of what both sides changed. `own-pages-speed` holds its number of questions.
- **Pins** of a customer without rules: `targets` and `prompt`, compared as text with the base: the act "Send a message" on each page, the kind and the words of a message, one ask more of a limit, the two lists of the proof, the paper behind a posted line. Kinds and their words did not move.
- **Controls run red and restored:** the ten of the join (`b298-…`), and those whose lines moved: `b293-limit-forgets-the-lines`, `se1-word-is-proof`, `se1-act-not-listed`, `tell-proof-no-words`, `tell-once`.
- `preflight`: 18 steps green; its last, `lock-observability`, had not ended when this was written, as in the lanes of the pieces: it wants a real Docker. Red for the same want: `repository-hygiene` (1).
- **Not run, for the full run to answer:** the whole PostgreSQL, unit, browser and architecture suites, and the other controls.

## To know
- `packet/BATCH-294` went on after 0a51e8a756 (among it js-yaml 4.3.3, without which the audit is red). Not merged here: the brief names that commit, and a note is to say when.
- In a company with two currencies, a link given by name in a record made with its lines says nothing of its currency; the assistant is told to ask.

## Test it yourself (local demo)
1. "Rent 850.00 from the bank, 60 % shop, 40 % office." Read 510.00 and 340.00, say yes, then "Post it". "Take back the one from today", yes.
2. "Tell Ben that it is posted." It goes at once. Place the list "What the assistant did and answered": all of it stands there, each with whose yes.

## Next
One read of the join. For it: `assistant-acts.ts`; `#actStep`, `#aloneStep`, `#doAct`, `#withItsLines` and `#makeTogether` in `session.ts`; the one line of `agent_trail_tie`.
