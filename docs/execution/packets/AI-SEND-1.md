# AI-SEND-1, slice 1: the AI tells a colleague something by itself

Status: CODE FINAL (slice 1; one security read is owed, and your yes to the list below)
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

## FOR THE OWNER: everything new in slice 1
Nothing lands before your yes. "The pages" is the program that answers a person's browser. **No new table, login or role, and no right on a table.**

| New or changed | In plain words: what it does, who can use it, what it can never do |
|---|---|
| New column `workflow_proposals.told_by` | Who sent a message; it is always the signed-in person, never a machine. |
| New column `agent_limits.above_many` | A limit may say "more than so many"; it stands in place of an amount, never beside one. |
| New function `person_tell` | The pages alone can use it, for the signed-in person: it puts one message into the list of one colleague of the same company, once, and says before that who there is to write to, by name (at most 50 at a time). It can never write to a machine, to somebody who left, to another company or in somebody else's name, and never says "the AI wrote it" unless that AI had begun it. |
| Changed function `person_asks` | The pages alone, as before: a person also sees the messages that were sent to them, and still nothing of anybody else. |
| Changed function `person_ask_answer` | The pages alone, as before: who got a message can mark it as read, and nothing else can be said to it or follows from it. |
| Changed function `agent_limit_add` | An owner of the business alone, as before: a limit may have a number; it still only takes away. |
| Changed function `agent_limits_of` | The pages and the worker, as before: it also reads that number. |
| Changed guard `standing_never_a_person` on the questions | It acts by itself: neither who gets something nor who sends it can be a robot. |
| Changed rule of `workflow_proposals`, two new rules of `agent_limits` | They hold by themselves: a message has a sender, another person who gets it and words, and only that person can have read it; a number is 1 or more, and never stands beside an amount. |

**What is different for people**
- **The AI tells colleagues something without asking first**, when the person it works for wants it. No limit is there by default and no cap of any kind. An owner can add one: ask first, never, only when nobody is in the chat, or above a number.
- **Every person of a company can see the names of its other people** when they write a message. Until now only their AI knew them.
- **A company can put a button "Send a message"** on any list or record. Without it no page changes.
- **Nobody gets a signal.** A message is seen when its reader opens their list. The number in the menu is a packet of its own.
- **A message cannot be taken back**, and erasing the chat does not erase it.
- **The limit "Asking another person something" is now called "Asking or telling a colleague something"**, so one that a company set already holds for messages too.
- **The button to add a limit asks one thing more**, so one that a company placed before has to be put there again.

**Closed behind the real sign-in**: all of it, in the database as well. No email, no real AI service.

This list was held against the difference of the database picture between 4145047e5d and this head: 2 columns, 1 new function, 4 changed ones, 1 changed guard, 1 changed and 2 new rules, and no right but to run `person_tell` and the new form of `agent_limit_add`. All stand above; nothing else differs.

## What ran (Node 22.22.2, PostgreSQL 16, the machine's Chromium)
| What | Result |
|---|---|
| `person-tell` (new): killed at each of 8 moments, one message; who may be written to; whose name; what Ben may not see; four people; "more than 3", "never"; ten times one; a limit set after the plan; the real sign-in | 12 of 12 |
| `person-tell-clicks` (new), Chromium at 390 points: the form of a limit, the plan card, "Not read" with its count, the button on a list and on a record, without scripts, two "Read" at once, forged receivers | 6 of 6 |
| `send-step` (new, unit) | 8 of 8 |
| Controls, by the official runner, each red as declared and restored: `tell-once`, `tell-number-adds-up`, `tell-own-company`, `tell-own-name`; and two of ASK-PERSON-1 that quote a function 0409 writes anew: `ask-only-the-asked`, `ask-right-gone-meanwhile` | 6 of 6 |
| AI-BASE-1, ASK-PERSON-1, BULK-1 on PostgreSQL: `agent-limits-amount`, `ai-limits-button`, `agent-run-worker`, `agent-run-store`, `person-ask`, `ai-five-together`, `bulk-agent`, `bulk-jobs`, `bulk-rest` | 9 files, 140 tests, 0 red at the end |
| Buttons, lists, workflows, rights on PostgreSQL: 22 more files, with `source-rights-everywhere`, `application-grants`, `standing-authority` | 21 green, one red, below |
| Unit, agent and integration files that touch what changed: 56 | 943 tests, 0 red at the end |
| The whole `test/architecture`: 56 files | red at the end only the five tests that need a real Docker or a user who is not root, as in AI-JOIN-1 |
| Types (both projects), eslint, prettier, `check:schema`, `check:boundaries`, `regen-shared --check`, `check-expected-red`, the compiled release | clean |

**What a customer without rules is offered** was pinned again; compared line by line with 4145047e5d only these moved: the act `send` on each page, the one ask more of a limit, and the kind "Message" of the list. The picture of a replayed company names none of it and does not change.

**Every red seen, and its cause**
- **Older than this lane, not cured: `workflow-proposals-clicks`, "the owner takes the workflow off again by clicking".** It is red at the same line on 4145047e5d: since ASK-PERSON-1 the source of questions is there without a workflow, so its part stays on a record's page, empty, after the workflow is gone. For the orchestrator: shall such a part go, or the test change?
- Older, cured here: `standing-authority` asked no robot whether it works in a company (`person_works_in`, 0407). It does now, and a robot tells nobody.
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
