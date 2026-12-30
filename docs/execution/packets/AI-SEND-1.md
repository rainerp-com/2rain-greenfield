# AI-SEND-1, slice 1: the AI tells a colleague something by itself

Status: BUILT (gates green in lane; the full CI rides the orchestrator's batch)
CI tier: pull request
Branch `packet/AI-SEND-1` on the accepted join of the AI pieces 24ca2bebca. Built after the read of the design (REVISE at 4145047e5d; all seven cures and the shoulds are in [the design](AI-SEND-1-design.md), first commit b92a291fbd). Slices 2a, 2b and 3 (email) are not begun; nothing of MAIL-1 is here. Critical: rights, company separation, once only.

**RULE ZERO. Which blocks make this, and can a company build the same without us?** The step `send` of the step catalogue behind a button on any list or record ("Send a message"), the list "Asked of you" with a view "Not read", and the list and form of limits. Yes: in Customize a company puts the button on a type it made itself, words it, fixes who receives, moves it and takes it off. The AI presses the same block by its name; there is no wire from it to a list or a message. No type, page, list or role is named. The proof stands on two made-up types, Barrels and Moorings.

## What was built
- **`send`** in `step-catalog.ts`, with `send-ways.ts` as the one list of ways (one today: in the program, to a person of the company) and its engine half `send-step.ts`. It knows no way by name.
- **One new form of a plan step** (`step-acts.ts`, twice): an entry of the catalogue by its name, only one that says `aiMay`. The host has the engine read it, so the plan card is the review that a person gets. The same `run` does it, under the key of the step, after it was read again.
- **`person_tell`** and the row kind `tells` with `told_by`. It holds no chat up and outlives it; its only answer is "Read". From the AI it reads "The AI, for Ana Birch".
- **What is kept from the receiver** is looked for before anything is planned, by what ASK-PERSON-1 has, for all receivers at once; amounts once more right before it goes.
- **`above_many`**: a limit with a number for every kind of deed. Records count once each, a job all of its own, and of messages and questions the people. Added up over the chat and those it opened, from one yes to the next.
- **"Not read"** with the count that views of a list have. "Waiting for an answer" now holds what does wait for one.
- **ADR-0088 and ADR-0095** are amended on the owner's words of 29 December 2026.
- **Widened for all**: a button's page opens at once where of that very row nothing is asked; an engine may say what the yes to it is called.

Decided on the way, one line each: a message names the record it is about, and who may not open that record reads "A record that you cannot open". Whoever the AI works for sees each message in the chat ("Sent to Ben Cole"). A question to a colleague counts in the number too. Two rows of the design's table were made exact: `person_tell` also says who there is to write to, and the guard on questions was widened in place of a second one.

![The plan card in the panel](../evidence/AI-SEND-1/plan-card-phone.png)
![Asked of you, with a message](../evidence/AI-SEND-1/asked-of-you-phone.png)

## On the join
`packet/AI-JOIN-1` 293d33724d is merged in 567ccbddd6, and **`packet/BOOKS-ASK-1` at 157364665e, its accepted head,** in 0a760e90ee: the three things of point (a) stand on its proof and could not be built without it. Its three later commits, up to its accepted head 3c77403a71, came in with f41508a28f (see “After the read of the join”). The parts below this one tell of slice 1 alone at 87e501ec12, but for the owner's part, which is of today.

**What clashed (six files), and what was kept**
| File | Kept |
|---|---|
| `step-catalog.ts` | the steps of both |
| `ci.yml`, `package.json`, the number in `expected-red-live-target.test.ts` | those of the join, made anew by `regen-shared.mjs --after-merge`; compared: only the shards 862 and 863, `send-step.test.ts` and three controls more; no job stands there twice |
| `ASK-PERSON-1.expected-red.json` | the join's; its two controls on a function that slice 1 writes anew point at 0414 |
| `company-rule-pins.json` | taken again, compared with the join as text: the act `send` on each page, one ask more of a limit, the kind "Message", "What it says" |
| The second merge: `session.ts`, `design-writes.test.ts` | the lines of both |
| The second merge: `company-rule-pins.json` | taken again; as text, what slice 1 changes on BOOKS-ASK-1 is line by line what it changes on AI-JOIN-1 |

**The migration** is `0414_person_tells.sql`, provisional, right after 0413 of BOOKS-ASK-1. 0412 and 0413 have the bytes that were accepted; `agent_trail_rows` is written anew in 0414, so **whoever changes it in 0413 has to change it there too**, and two controls of BOOKS-PROOF-1 point there. `person_asks`, `person_ask_answer`, `agent_limits_of` and `agent_limit_add` were compared with the join: the four AI migrations there have the very bytes slice 1 was written on, and no other migration writes these functions, so no line of anybody is lost.
**Looked at, and right:** no test of slice 1 stands on a built-in order; a message names no record in its row, so it makes no part on a record's page; the new acts of main are pressed by a person alone, so none enters the sum with a number.

**The four points**
- **(a) The proof.** A message leaves the ordinary receipt of an act, in the transaction in which it is written (`act-receipt.ts`): who, when, by which step (`northstar.steps:act.send`), about which record, to how many people, and `AGENT` where the AI did it. Neither the words nor who got it are in it, only a digest. The step hands its way that transaction, so a later way of sending has the proof too. No new function, right or table. Proved: the connection cut between message and receipt leaves neither.
- **Where it meets the proof of BOOKS-ASK-1, all three things are done:** (1) the act branch of `session.ts` writes the proof first, under the key of the act, with the type and record it is about, the limits looked at and to how many people; never the answers, which hold the words and who gets them. The act then runs under that proof, so the guard ties the two in one transaction. (2) An act about no record has no type, and `agent_trail_rows` gives it to the person it was done for and nobody else, as it does an answer. (3) The row says "Send a message", from the catalogue, and of taking it back "No press takes this back". No step is named in any of it.
- **(b) The look under a key** answers whoever sent the message, also without a role, and says only whether it went. Proved by a test in which the last role goes right after the message was written: the worker finds "done", the chat goes to rest, no trouble; without the cure it is red (`agent.unavailable`).
- **(c)** A value of a row may say that the row is only opened, and by which word (`opens` of an option in `engine-sources.ts`). The button beside a message says "Open" where its company left it the word of the step; a button that a company worded stays. Tested with one worded "See to it". The column is called "What it says", with a workflow too.
- **(d)** The picture of the list is new.

**What ran** (Node 22.22.2, PostgreSQL 16, the machine's Chromium)
| On | What | Result |
|---|---|---|
| 567ccbddd6, the merge | types, both projects; `check-expected-red`; `regen-shared --check`; `company-rule`; `person-tell`, `person-tell-clicks`, `standing-authority` | green |
| c2d33e0669, all four points | types of all but the PostgreSQL tests; eslint on what changed | green |
| c2d33e0669 | PostgreSQL, 16 files: `person-tell` 15, `person-tell-clicks` 7, `person-ask` 17, `ai-five-together` 7, `agent-limits-amount` 29, `ai-limits-button` 7, `agent-run-worker` 25, `agent-run-store` 12, `workflow-proposals-clicks` 8, `workflow-proposals-design` 4, `source-rights-everywhere` 2, `standing-authority` 15, `application-grants` 4, `company-code-together-clicks` 7, `clock-corrections` 16, `step-buttons-clicks` 8 | 0 red |
| c2d33e0669 and ae2833660d (one test differs) | 72 unit, agent and integration files that use what changed, with `design-writes`, `role-shared-tables`, `company-rule` | 0 red |
| ae2833660d | `bulk-agent` | 12 of 12 |
| ae2833660d | `test/architecture`, 55 of 56 files | red are only four tests that need a real Docker or a user who is not root: `dependency-boundaries` 17 to 19, `repository-hygiene` 10 |
| ae2833660d | controls `ask-only-the-asked`, `ask-right-gone-meanwhile` | red as declared, restored |
| aa10db6dd8 | controls `tell-own-company`, `tell-own-name` | red as declared, restored |
| 0a760e90ee, the second merge and the three things | PostgreSQL, 17 files: `person-tell-clicks` 7, `person-ask` 17, `ai-five-together` 7, `agent-run-worker` 25, `agent-run-store` 12, `agent-limits-amount` 29, `ai-limits-button` 7, `bulk-agent` 12, `bulk-jobs` 16, `books-proof` 12, `books-proof-own` 1, `books-proof-back` 5, `books-ask` 33, `books-ask-rights` 11, `books-gaps-money` 8, `standing-authority` 15, `application-grants` 4; and `source-rights-everywhere` 2 | 0 red |
| the last commit but the record | `person-tell`, with the new test of the list | 16 of 16 |
| 0a760e90ee | ten controls: the four `tell-` of before, the new `tell-proof-own` and `tell-proof-no-words`; `bp1-answer-for-all`, `bp1-other-company`, `ask-only-the-asked`, `ask-right-gone-meanwhile` | red as declared, restored (`tell-once` at 99bac57fac) |
| the same | types, both projects; eslint; prettier; `check:schema` (414 applied, no drift); `check:boundaries`; `check-expected-red`; `regen-shared --check`; all of `test/agent`; `send-step`, `company-rule`, `design-writes`, `step-buttons`, `source-ask`, `trail-black-out`, `engine-buttons-stored` | green |
| the same | `test/architecture`, 56 files | red are only the tests that need a real Docker or a user who is not root: `dependency-boundaries` 17 to 19, `repository-hygiene` 10, `test-lock-observability` "the matrix refuses to run when it cannot record its lease" and "the wrapper refuses when it cannot record its own lease" (this one is red on 293d33724d too). That file ran in parts, without the stand-in for Docker in the path; two of its tests take five minutes each here, as on 293d33724d |

**Every red, and its cause**
- `bulk-agent`, "a status with money": the test dated its bills by UTC, a day ahead of the company after midnight there. A test of the join; dated a day back now.
- **The control `tell-once`**: "killed at each moment" stays green under it, because the receipt under the same key holds back the second message by itself; it was taken out. The new test of the list hangs on the key too and is declared; the control then ran red as declared.
- **`refusal-words`, brought in by BOOKS-ASK-1**: its refusals `agent.noProof` and `agent.proofKept` had no sentence. Cured with the very sentences that BOOKS-READ-1 has. **BOOKS-ASK-1 at 3c77403a71 still lacks them**, so it is red there.
- `workflow-proposals-clicks` was red in slice 1; the join cured it, green now.

**What comes next:** the orchestrator looks at the lines of the part below; no new read. Nothing of slices 2 and 3 is begun.

**What a reader reads now** (only what is new since 87e501ec12)
1. `packages/postgres-provider/src/act-receipt.ts`, whole, and its use in `send-step.ts` (`run`, `WayHalf.send`, `tellPerson`).
2. In 0414, `person_tell`: the look under a key, now before the question who works here; and `agent_trail_rows`, one condition more than in 0413.
3. `opens` in `engine-sources.ts` and `workflow-sources.ts`, and `rowStepButtons` in `surface-runtime.ts`.
4. `catalogueActId` in `step-catalog.ts`: the same name as before in a plan, a limit and now the receipt.
5. In `person-tell.test.ts`: "stopped between the message and its proof", "her last role goes"; the control `tell-once`.
6. `#runAct` and `#proveAct` in `session.ts`; `rowsFor` in `agent-trail-read.ts`; `actOf` and `backWords` in `agent-trail-words.ts`; in `person-tell.test.ts` "in the list of what the assistant did".

## After the read of the join (ACCEPT at 71b0e89598, no musts)
- **The number of a limit stands in the proof** (da3394095b). `#proveAct` in `session.ts` wrote down an amount only, so "ask above 3" read "Asks first, always" beside "By itself: no limit asked first". It now reads "Asks first, always, above 3 in one chat", for every act, in the words of the limit itself (`manyInChat` in `limit-words.ts`). Tested in `person-tell`, "in the list of what the assistant did", with a limit above 3 that did not ask: red without the cure, for that very text.
- **`packet/BOOKS-ASK-1` at 3c77403a71 is merged** (f41508a28f), without a clash. No migration, function, right or table came with it or with the cure, so the owner's list below stays as it is.
- Not done: the second should of the read (a test that the look from a second company says "none"); the order did not ask for it.

**What ran on f41508a28f** (Node 22.22.2, PostgreSQL 16, the machine's Chromium), 0 red:
- PostgreSQL, 14 files: `person-tell` 16, `person-tell-clicks` 7, `person-ask` 17, `ai-five-together` 7, `agent-limits-amount` 29, `ai-limits-button` 7, `agent-run-worker` 25, `bulk-agent` 12, `books-proof` 13, `books-proof-own` 1, `books-proof-back` 5, `books-ask` 33, `books-ask-rights` 11, `books-gaps-money` 8.
- Without a database: `send-step`, `source-ask`, `agent-run-rights`, `agent-run-talk`, `trail-black-out`, `refusal-words` (60 tests); all of `test/agent` (111).
- Types, both projects; eslint and prettier on what changed; `check:boundaries`; `check-expected-red`; `regen-shared --check`.
- Not run: no control was run red again, because the cure touches none of their lines (`check-expected-red` finds each one's text), and `bp1-other-question` ran red on BOOKS-ASK-1; `test/architecture` was not run again; the full CI is the orchestrator's.

## FOR THE OWNER: everything new in slice 1
Nothing lands before your yes. "The pages" is the program that answers a person's browser. **No new table, login or role, and no right on a table.**

| New or changed | In plain words: what it does, who can use it, what it can never do |
|---|---|
| New column `workflow_proposals.told_by` | Who sent a message; it is always the signed-in person, never a machine. |
| New column `agent_limits.above_many` | A limit may say "more than so many"; it stands in place of an amount, never beside one. |
| New function `person_tell` | The pages alone can use it, for the signed-in person: it puts one message into the list of one colleague of the same company, once, and says before that who there is to write to, by name (at most 50 at a time). Who sent a message can also ask whether it went, even after they left the company; that says yes or no and nothing else. It can never write to a machine, to somebody who left, to another company or in somebody else's name, and never says "the AI wrote it" unless that AI had begun it. |
| Changed function `person_asks` | The pages alone, as before: a person also sees the messages that were sent to them, and still nothing of anybody else. |
| Changed function `person_ask_answer` | The pages alone, as before: who got a message can mark it as read, and nothing else can be said to it or follows from it. |
| Changed function `agent_limit_add` | An owner of the business alone, as before: a limit may have a number; it still only takes away. |
| Changed function `agent_limits_of` | The pages and the worker, as before: it also reads that number. |
| Changed function `agent_trail_rows` (new with BOOKS-ASK-1) | The pages alone, as there: a person's list of what the assistant did also holds what it did for them about no record, such as a message. Nobody else is told of those. |
| Changed guard `standing_never_a_person` on the questions | It acts by itself: neither who gets something nor who sends it can be a robot. |
| Changed rule of `workflow_proposals`, two new rules of `agent_limits` | They hold by themselves: a message has a sender, another person who gets it and words, and only that person can have read it; a number is 1 or more, and never stands beside an amount. |

**What is different for people**
- **Each message leaves a receipt**, as every other act does: who sent it, when, about which record and to how many people. It never holds the words or who got it.
- **A message stands in the list "What the assistant did"**, where a company has placed it: with its record for everybody who may open that record, and without one for the person it was sent for alone.
- **The AI tells colleagues something without asking first**, when the person it works for wants it. No limit is there by default and no cap of any kind. An owner can add one: ask first, never, only when nobody is in the chat, or above a number.
- **Every person of a company can see the names of its other people** when they write a message. Until now only their AI knew them.
- **A company can put a button "Send a message"** on any list or record. Without it no page changes.
- **Nobody gets a signal.** A message is seen when its reader opens their list. The number in the menu is a packet of its own.
- **A message cannot be taken back**, and erasing the chat does not erase it.
- **The limit "Asking another person something" is now called "Asking or telling a colleague something"**, so one that a company set already holds for messages too.
- **The button to add a limit asks one thing more**, so one that a company placed before has to be put there again.

**Closed behind the real sign-in**: all of it, in the database as well. No email, no real AI service.

This list was held against the difference of the database picture between 157364665e and this branch (what BOOKS-ASK-1 brings is listed in its own records): 2 columns, 1 new function, 5 changed ones, 1 changed guard, 1 changed and 2 new rules, and no right but to run `person_tell` and the new form of `agent_limit_add`. All stand above; nothing else differs. The receipt uses tables and rights that were there.

## What ran in slice 1 alone, at 87e501ec12 (Node 22.22.2, PostgreSQL 16, the machine's Chromium)
| What | Result |
|---|---|
| `person-tell` (new): killed at each of 8 moments, one message; who may be written to; whose name; what Ben may not see; four people; "more than 3", "never"; ten times one; a limit set after the plan; the real sign-in | 12 of 12 |
| `person-tell-clicks` (new), Chromium at 390 points: the form of a limit, the plan card, "Not read" with its count, the button on a list and on a record, without scripts, two "Read" at once, forged receivers | 6 of 6 |
| `send-step` (new, unit) | 8 of 8 |
| Controls, by the official runner, each red as declared and restored: `tell-once`, `tell-number-adds-up`, `tell-own-company`, `tell-own-name`; and two of ASK-PERSON-1 that quote a function 0412 writes anew: `ask-only-the-asked`, `ask-right-gone-meanwhile` | 6 of 6 |
| AI-BASE-1, ASK-PERSON-1, BULK-1 on PostgreSQL: `agent-limits-amount`, `ai-limits-button`, `agent-run-worker`, `agent-run-store`, `person-ask`, `ai-five-together`, `bulk-agent`, `bulk-jobs`, `bulk-rest` | 9 files, 140 tests, 0 red at the end |
| Buttons, lists, workflows, rights on PostgreSQL: 22 more files, with `source-rights-everywhere`, `application-grants`, `standing-authority` | 21 green, one red, below |
| Unit, agent and integration files that touch what changed: 56 | 943 tests, 0 red at the end |
| The whole `test/architecture`: 56 files | red at the end only the five tests that need a real Docker or a user who is not root, as in AI-JOIN-1 |
| Types (both projects), eslint, prettier, `check:schema`, `check:boundaries`, `regen-shared --check`, `check-expected-red`, the compiled release | clean |

**What a customer without rules is offered** was pinned again; compared line by line with 4145047e5d only these moved: the act `send` on each page, the one ask more of a limit, and the kind "Message" of the list. The picture of a replayed company names none of it and does not change.

**Every red seen, and its cause**
- **Older than this lane, cured by the join since: `workflow-proposals-clicks`, "the owner takes the workflow off again by clicking".** It is red at the same line on 4145047e5d: since ASK-PERSON-1 the source of questions is there without a workflow, so its part stays on a record's page, empty, after the workflow is gone.
- Older, cured here: `standing-authority` asked no robot whether it works in a company (`person_works_in`, 0410). It does now, and a robot tells nobody.
- Mine, cured: `agent-run-worker` called the function that adds a limit with eleven answers; a refusal without a sentence, the list of who reads a name, the count of acts on a type, "On: Record without a name" on the card (seen in the picture), and a yes to "Read" that did not fit its own look.
- Four long workflow files ran out of a time limit of my own beside other runs, and ran again without it. One run of the types was killed for lack of memory and ran again.
- For a machine with a real Docker, or a user who is not root: `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"; `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline"; `test-lock-observability` "the matrix refuses to run when it cannot record its lease".

## Limits, and what is not proven
- **The same said in other words is not stopped**, as for questions: copies of amounts are caught, not meaning.
- **A step that fails stops the plan**, as everywhere: if the second of four has left since the plan was made, the third and fourth are not told; the AI hears it and plans them again.
- **A message is about a record that is there**, not one that an earlier step of the same plan makes.
- **The button needs a page with a company**: on the page of a thing that all companies share it is not shown.
- **Two chats that ask questions at the very same moment** may pass a number by one; messages and all other deeds are counted under a lock.
- More than 500 unread messages of one person are named as "not read", not shown; the questions stay.
- No real AI: whether one writes to colleagues too often, or words it well, is not known. Not run: the full CI, other browsers, a real phone, a screen reader, the real sign-in.

## Test it yourself (local demo, ten minutes)
1. In Customize add the list "Asked of you", and on a list of your own the button "Send a message".
2. In the panel: "Tell Ben that the pump is ready." It goes at once, and the chat shows it.
3. As Ben open "Asked of you", "Not read"; open the message and press "Read".
4. On the page of your company, "Hold the AI back": "Asking or telling a colleague something", above 1. Ask the AI to tell two people: now it asks.
