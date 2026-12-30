# Workflow: what its ten actions can refuse (LIST-FLOW-1)
**For the owner**
1. A workflow does things by itself, so when a value is missing there is mostly nobody to ask. Then it stands still. Of the ten actions, four have a person in front of them who can put it right (yes, no, press, decline), three have one who can only stop it or let it go on, and **three have nobody: the start, a step, and waiting**.
2. **Worst, tried in the real program:** a workflow proposes "Cool" for a kettle, and "Cool" asks for a reason. Whoever presses "Say yes" gets no box for the reason and is refused, every time, for good. If the reason may stay empty, the yes is offered without it and nobody is told.
3. **Also tried:** a workflow waits "until 3 January" in a company without a calendar. It waits for ever, and it is in no list of what failed.
4. When a step fails because a box is empty, the program knows which box, throws the name away and tells you "Its program failed".
5. Any change you make in Customize stops every open run, also one that has nothing to do with it, and nobody is told. The way back is to put the old version live again.
6. In a store where people sign in, nobody can answer a proposal, stop a run or let a failed one go on. A proposal says "not open in this company yet", and no page opens it.
7. The script that finds refusals sees only 177 of these 327: the others are not errors but a run that stops, or a plain "no". Those are listed by hand.

Marks: `RAN` (`probes/flow-workflow.proof.ts`), `READ`, `NOT CHECKED`. Each refusal with its line and note: `workflow/*.tsv`; each opened once: `workflow/opened.txt`; made with `flow-list.mjs`. Base f8fca1f721.

## The acts
| Act | Refusals (unseen by the script) | must / set-up / moment / guard | Anybody there? | Who may | What it does | Ends in |
|---|---|---|---|---|---|---|
| say yes to a question | 48 (25) | 2 / 3 / 17 / 26 | yes | who may approve releases and has the right to the act in this company (0418:674, 705); in a signed-in store with a signature | gives the workflow leave; money and rights: what the step then does | the run goes on; **do a step** makes the record |
| say no | 35 (21) | 1 / 3 / 11 / 20 | yes | the same | nothing | the run goes on |
| press what it proposes | 41 (24) | 4 / 3 / 14 / 20 | yes | who has the right to the act, may read the record and all it rests on (`workflow-answers.ts:697`) | all that the act does | **the act itself**, through the ordinary door (`workflow-answers.ts:762`) |
| decline it | 22 (14) | 0 / 3 / 8 / 11 | yes | the same; it need not read all | nothing | the run goes on |
| stop a run | 17 (10) | 1 / 1 / 5 / 10 | yes | who may approve releases; of a failed one also whose it is | what it did stays | ends |
| let it go on | 30 (19) | 1 / 3 / 10 / 16 | yes | the same; in a signed-in store by a signed "Retry", after a changed design alone | the run goes on | **do a step** |
| start | 83 (37) | 7 / 17 / 21 / 38 | **nobody** | nobody presses; a clock needs a person who may have one | a run | **do a step** |
| do a step | 141 (29) | 47 / 6 / 20 / 68 | **nobody** | the robot, within what the approver may today; by the clock the person's rights | makes a record; money, stock and rights are the act's | **the create of that type** (`workflow-gateway.ts:709`) |
| wait and wake | 97 (15) | 31 / 3 / 10 / 53 | **nobody** | the server | nothing | **do a step** |
| remedy | 24 (10) | 1 / 1 / 7 / 15 | nothing in the application calls it (`workflow-execution.ts:838`); tests alone | who may approve releases | as let go on, stop | **do a step** |

All 31 musts of "wait and wake" are also those of "do a step": one admission reads every call. Only the ticket and what it waits for (`workflow-sdk.ts:278`, `workflow-run.ts:205`) and the limits belong to a wait.

## Musts and set-ups
| Value | When | Who gives it | Code, and what a person reads |
|---|---|---|---|
| all that the act asks a person for (boxes of the move, `requiredWhen`, checks) | press | **nobody**: the program may leave it out (`workflow-sdk.ts:666`), "Say yes" asks nothing (`step-catalog.ts:2506`) | the act's own code: `MODULE_REQUIRED_FIELD_MISSING`, "required move argument is missing" |
| what was read (digest) | yes, press | the page | `changed`: "Something changed since you looked" |
| what should happen | a failed run | marked box, starts filled | "Choose what should happen." |
| required boxes and links of the new record | a step that makes one, or asks a yes for it | the program (`workflow-sdk.ts:302, 354`) | `permanent-guest-failure`: "Its program failed." The names are lost |
| what the record's checks and "one of a kind" ask | as above | the program; may be empty on the record it reads | the act's code, kept; read as "A step was refused by the record or the list it was for" |
| the company, and it is this run's | read, make, ask | the program | `query-`, `operation-company-scope-refused`, `approval-action-or-company-refused` |
| links of the new record: only to the record that began the run | make | the program | `operation-receipt-link-refused` |
| an act that needs no yes: making a new record | make | the program | `confirmation-required`: "... that a person has to do" |
| acts and lists stated in Customize | all | Customize | `definition-grant-refused` |
| the record of a proposal or a read | propose, read | the program; an empty link gives none | `permanent-guest-failure` |
| words: of a proposal (1 line, 500), of a question (1 line), to search | propose, ask, search | the program | the same |
| a real day; 1 to 8 things; at most 90 days; a ticket of this run; at most 8 open | wait, propose | the program | the same |
| at most 64 calls, 128 KB, 16 KB an answer, 100 ms a step | every step | the program | the same, `oversized-effect-result`, `cpu-limit-exceeded`, or `kept-failing` |
| the day the start stands on | start by a day | a box of the record, not marked | kept as `no-value`; **told to nobody** |
| the company of the record | start by a record | the record | `INELIGIBLE`; told to nobody |
| *set-up:* calendar of the company | wait for a day; start by a day | page "Calendar", who may set it | **none**; kept as `calendar.undeclared` for a start |
| *set-up:* somebody who may decide; a second person when a clock began it | question | staff page, the owner | none for the first; the second is told when the clock is set |
| *set-up:* rights of robot, approver, or whose clock it is | read, make, look for records | staff page, the owner | `current-policy-refused`, `clock-person-no-right`, `noRight` on the list of clocks |
| *set-up:* whose clock it is, in the company | start, step, go on | staff page, or somebody else sets the clock | `holder` on the list of clocks |
| *set-up:* workflow, view, clock | start by the clock | Customize; "Set the clock" | `workflowGone`, `viewGone` on the list of clocks |
| *set-up:* the very version the run began in | go on after a changed design | Customize | "Your design changed while it was open." |
| *set-up:* a query of the company that gives rows | read | "Your calculations and queries" | `company-query-gave-no-rows`; says where |
| *set-up:* answers open in the store; decisions opened (`0276:38`) | yes, no, stop, go on | **no page** | `closed`: "not open in this company yet"; stop, go on: "Something changed" |

## Where a must gets lost on the way to the next act
- **Proposal to act (M6, M9).** Handed over: act, record, what the program filled in, its words. Not handed over: what the act still asks. The check has to ask every need of the proposed act of the program, or "Say yes" has to show the act's boxes.
- **Step to create (M5).** Handed over: company, values, links, one key. Every must, check and "one of a kind" of the new type has to be asked of the values, also of a box that is read and may be empty.
- **Question to step.** After the yes the step is asked again for the right of whoever said yes (signed-in store) and for the same input; nothing else.

## Choices
**In the code:** how it starts (receipt, new record, stage, fact, day with days before or after, condition once or each time, clock); by the clock for each record of a view, once or again; if the last one still runs: leave out, wait, beside; propose, ask a yes, or do; what it waits for. All are choices of the program or of Customize. **Guards:** whose clock it is does not answer; no robot decides; no workflow starts itself; approved versions only. **Nothing:** the old SDK, how rows are paged. **A setting nobody can set:** the store mode; 200 at work, 600 and 120 an hour, 500 open; ten tries.
**Not there:** *very small:* one person who may answer their own clock; an answer by phone or mail; a run that goes on over a change that does not touch it; a reminder. *Very large:* another person after some days; a deputy; two yeses; who may say yes by amount or by department; a reason that is a must for a no; limits for each company.

## Faults of today
| | Fault, and one example | Where | |
|---|---|---|---|
| F1 | **Dead end.** The yes to a proposed "Cool" that asks for a reason is refused for good; the run waits on. A reason that may stay empty is not asked: the review offers the yes without it | `workflow-sdk.ts:666`, `step-catalog.ts:2506` | RAN; of the empty one the review |
| F2 | **Hidden set-up.** "Wait until 2 January" without a calendar: three years later it still waits. A start by a day never comes | `0394:299`, `workflow-execution.ts:716`, `workflow-schedule.ts:299` | RAN; the start READ |
| F3 | A question that nobody may answer waits for ever; only proposals are looked at by "nobody can answer this" | `0394:570` | READ |
| F4 | The name of the missing box is known and thrown away. "Make a probe" without its name: "Its program failed" | `workflow-execution.ts:1183`, `run-ends.ts:59` | READ |
| F5 | Signed-in store: proposals are never answered, no run is stopped, a failed one never goes on | `0394:196`, `0418:1046, 1076`, `0418:757` | READ |
| F6 | A record saved just before a new design goes live starts nothing, and nobody is told | `workflow-consumer.ts:544` | READ |
| F7 | A type all companies share (customers): a workflow may be given its list and its acts. Reading stops the run ("It tried to read another company"); a proposal is told as `lapsed` | `workflow-gateway.ts:600`, `0394:144`, `compiler/src/workflows.ts:62` | READ |
| F8 | A new record with a required link to anything but the record that began the run can never be made; its examples pass, because they do not ask | `workflow-gateway.ts:668` | READ |
| F9 | Any new version stops all open runs, and "known" means told to nobody | `workflow-execution.ts:379`, `run-ends.ts:37` | READ; `workflow-flow-walls.ts:819` tests it |
| F10 | A run that asks again every day ends at the 64th call: "Its program failed" | `workflow-run.ts:191` | READ |
| F17 | **Useless box.** "Say no" to a question shows "Reason"; it is kept nowhere, and says so only afterwards | `workflow-acts.ts:380` | READ |

**Wishes for `refusals.mjs`:** see `setStatus(..., reason)`, `RETURN false`, `RETURN 'word'`, a missing row and `{ status: 'refused' }` as refusals; find an entry that is a property (`stop: async () =>`); keep a refusal handed over as a function; honour `fixed` in a `switch`; a kind `set-up`; sort by line. **Seeing that it is right:** 30 drawn with seed 20261230: 2 sorted otherwise (both "closed"), all of that sort put right. Codes and sentences in the tests of the engine: found, but for those of Customize and of "Set the clock", which are not of these ten.
