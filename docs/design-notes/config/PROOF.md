# CONFIG-1: can a whole configuration be checked?

**For the owner.** Yes, for everything between blocks. For what a block asks inside, only as far as the block says it. And a company's own code does not have to be read for it.

- **How.** Each kind of block states, as data, what it needs, shows and fills in, who may do it and in which stage. One check walks the whole design and asks of each need: does it exist, who can give it, where, when, and does it wait for itself? It knows no block, trade or field by name.
- **Three answers.** *Holds*, *does not hold* (with a short story and a cure), *not known* (and why). "Not known" is never shown as good.
- **Can it be trusted?** We set it against the real application: a script did everything the check calls possible, as the person it names, in ten designs we already had and ten small new ones. 845 presses, none refused. The first runs were refused in places: the application found eight things the check did not know. They are in now.
- **What is wrong today.** In 122 designs of our own tests the check finds 50 different faults, in 60 designs. 40 are the one you described: *something is needed, and no box says so.*
  1. "Take unit in" on a job is refused with "This record isn't linked to a fleet units". The form showed that box and did not say it would be needed.
  2. Somebody who works alone can ask for the approval of "Agree" and nobody can ever give it. The same happens when the last approver loses the role: today no word is said about it.
  3. A calculation of a company that never ends stops every save of that record, for the owner too. There is no way round it.
  4. A calculation can leave a must empty: it was stored. A person who does the same is refused.
- **What the compiler lets through.** We put 31 faults into copies. The check names all of them. Today's compiler accepts 17.
- **Own code.** Nobody can say what any program will do, so we do not try. The program states what it may answer and each reason for a no. The platform holds it to that at every run. And somebody named by role can always go on without it. Then the design holds, whatever the program does. We let programs misbehave in 12 ways: each was found before approval or caught at the run.
- **What it cannot promise.** That a design is wise. That a person will do what they can do. What hangs on two stored values ("may happen"). The inside of our engines: that is the sister lane, BEHAVE-1. So today no design as a whole gets "holds", for each has an engine; its single record types do: 904 of 2,096 hold, 138 do not, 1,054 are not known.
- **How far it is.** Of 115 kinds of change in Customize, 56 state themselves completely from what they declare today, 8 more but for their engine, 40 need a hand, 11 were not tried.

**One example to follow.** A trip links to a boat, and the link may stay empty. "Leave" also casts off the boat. The check says: *Somebody makes a Trip. It is Planned now. "Leave": "Boat" has to be filled in, because the action also does something there. The box in "New Trip" may stay empty, and does not say that it is needed for "Leave". Cure: let the link be a must when the record is made, or take the step off the action.* In the application the trip is saved without a word, and "Leave" is refused.

**When something does not hold, what then?** See “The cure”, at the end.

**For you to decide:** (a) whether "needed, and no box says so" stops an approval or only warns; (b) your earlier ruling that a must of own code may hang on a box that may stay empty (`logic-block-use.ts:43`) goes against your new wish: reported, nothing changed; (c) who may go on without a program.

---

Marks: `RAN` (command beside it), `READ` (`file:line`), `NOT CHECKED`. `T` = `node --import tsx --test`, `H` = `node --import tsx`. PostgreSQL commands need the `fakebin` path of BEHAVE-1 section 1. Node was 22.24.0, not 22.22.2. No existing file was changed. `origin/claude/behave-1` was not there when this began. I read its contract only at the end (`fc0ab4ae8d`), so mine was made from its orders; the two were compared by reading and never ran together.

## 1. The files
| File | What |
|---|---|
| `canonical-model/src/config-contract.ts` | what a block states; the registry |
| `config-blocks.ts` | the statements of today's blocks, 31 entries |
| `config-condition.ts` | what a condition can still be, exactly |
| `config-check.ts` | the walk; `checkConfig`, `configChange`, `unstated` |
| `code-ring.ts`, `test/helpers/code-ring-run.ts` | the ring around own code |
| `test/helpers/config-*.ts` | designs, faults, people, the driver on PostgreSQL |
| `test/unit/config-*.test.ts`, `code-ring.test.ts`, `test/architecture/config-statements.test.ts` | 63 tests, about ten seconds but for the last file; 49 more for the cure, 45 seconds |
| `test/postgres/config-*.proof.ts` | run by hand; no shard carries them |

`repository-hygiene.test.ts` is red on this branch in tests 3 and 4: the new test files are in no suite of `package.json`, which I did not touch. Test 10 (a lock's deadline) is red too; whether it is on the base here is NOT CHECKED.

## 2. How a block states its needs and gives
An **act** (`config-contract.ts`) has: the record type, by whom (rights; roles it is taken from; or a step of the platform), the stages it can be done in and the one it leads to, the boxes it `shows` (and whether each is `marked`), what it `fills`, its `needs`, and what it does `also` on another record.
A **need** has: *where* (the own record, the linked one, all that link here), *want*, refuse or warn, its words and its cure. *Want* is a closed list: `filled`, `stage`, `answer`, `some`, `none`, `holds` (a condition), `settled` (by one of these acts), `yes` (of somebody else), `right`, `never`, `open` (not known, and why).
**Beside BEHAVE-1's contract** (`act-behavior.ts` on its branch, READ):

| Word | BEHAVE-1 | Here |
|---|---|---|
| needs | a value, and the code of the refusal | *where* and *want*, words and cure; no refusal code |
| shows | `must`, and what an empty box means | `marked`, the same as `must`; what empty means is **missing here** |
| fills | with what; `whenEmpty` | the field alone; both are **missing here** |
| refuses | a value that is taken from nobody | **missing here**: a value given in vain is not found |
| `when`, `choices`, `impossible` | the answers inside one act | **missing here**: an act is stated as this design has it |
| fault `unmarked must` | the same as `marked` here | |

What I had to add, because it lies between blocks: **who, from which stage to which, on which record, what else it does, what starts by itself, and "not known"**.

A kind of block registers one function from the design to statements. A condition of an action is one entry in `CONDITION_ASKS`; without it the file does not compile. A section, a key or a condition that no block claims is "not known" in every design that has it (`unstated`), and red in the test (RAN `T test/architecture/config-statements.test.ts`: a made-up section, key and condition).

## 3. The walk
1. *Free round*: every stage that a move leads to counts as reached. A need that cannot be met even here is a fault by itself: WHAT, WHO, WHERE, WHEN.
2. *Real round*: a stage counts only when acts lead there whose own needs are met by what was reached before (a least fixed point). Met in the first round and never in the second: it waits for itself, ORDER.
3. On every way, not only on a good one: a value has to be givable in the stage where it is asked, or in one that every way there passes.
4. `marked`: a needed value whose every box may stay empty and does not say so. Also where a check before an action can never pass while the value is empty.
5. The whole: each stage reached, a way on from each that is no end, workflows that start each other, names of what was taken off.
6. `mutualWaits` (`record-hold.ts:342`), the walk there was, is asked as it is, for two records of a pair. Mine works on types and cannot see pairs. It is not written a second time.

A fault is told once, at its root; what waits for it is listed in `waiting`, and those record types do not hold either. Every other record is taken to help as much as it can, so "does not hold" is no guess.
**People** are an input. Without them one owner is taken for granted and as many people for each role as are needed, and the report says so (`takes`). A tick that lets a role use a shared record (`role-choices.ts`) is not read yet: without an owner the check may then name too few people.

**Conditions.** Exact for: sets of choices, filled or empty, yes/no, stages, and numbers, dates, texts and text lengths against fixed values. Each value is cut into every case the condition can tell apart (each fixed value, one step to each side, empty), and the one evaluator there is (`inspectValidation`) answers each. All checks of an act are asked together, with the checks at every save. **"May happen"** where two stored values are compared, a formula is asked, or amounts are in two currencies. Up to 200,000 cases, that is six values with two bounds each (0.5 s); beyond that it is "not known".

**How "not known" is reached today**: engines' insides, unstated places, workflows that wait (for how long stands in their code), workflows that start each other. The platform ends such a round after three (`workflow-consumer.ts:38`, READ).

## 4. The kinds of block
RAN `H test/helpers/config-kinds.ts` (32 s): each of the 190 parts of `part-pairs-parts.ts` is added to a company, and the new places that nobody states are counted.

| | Kinds |
|---|---|
| state themselves from what they declare today | 56 |
| but for the inside of their engine: bookings (4), stock by lines, labour cost, time corrections, day clock | 8 |
| by hand | 40 |
| not tried: no part exists (`NO_PART` says why) | 11 |

"States itself" may mean "asks nothing": 23 sections of a design ask nobody for anything, each by a decision (`ASKS_NOTHING`).
**Hard**: money owed and price rules (what Issue and Generate ask inside); counts (`progressLinks`: a line may not take more than is left, an amount); what a role does not see (`roleReads`: it cannot fill in what it does not see); a record that follows another; what a customer does over a link (time, not a person of ours). **Easy**: copy, line fill, import, files and signatures, meter, deadlines: each is one act or one need.
Proved on more than eight that differ, on made-up types (`config-made-up.ts`, `config-faults.ts`): must, link, move with a condition (five of sixteen), approval, linked step, button, check at a save, own code, lines and locked stages. A workflow with a wait and a paper that is sent: offline alone, not on PostgreSQL.

## 5. Real designs
RAN `H test/helpers/config-designs.ts <folder>`, then `H test/helpers/config-run.ts <folder>`: 129 designs, 121 different (the shipped application, the ready-made company with every step, and every helper of the repository that makes a whole design by itself; 36 exports cannot stand alone and are named). Median 20 ms, longest 78 ms. (CONFIG-2 ran it again: 122 different, 50 findings; the four more are links that a button leaves empty and nobody can fill in later. Why there is one design more is NOT CHECKED.)

| | First run | Now |
|---|---|---|
| different findings "does not hold" | 210 | 46 |
| of them true | 6 | 46 (see below) |

**False alarms at first: 204**, and what cured each kind: totals and signatures are defined in sections of their own (names that seemed gone); stages an engine offers and nobody asked for, such as "Paid" without payments (now silent until something waits for them); values copied from linked records. All are cured by a better statement, none by an exception in the walk. The 40 that were added later came from the question `marked`.

**The 46, each opened**: 40 `marked` (16 steps over a link, 10 reasons or numbers an action asks for, 8 checks before an action, 4 buttons that copy an optional value into a must, 2 credit limits without a customer). 5 are one test design that takes a list away on purpose. 1 is "Correct time", a right that is given by name alone and that no role names. I judged them by reading the design. Pressed in the application were one real one and one made-up one of each kind but the credit limit (section 6). For a company of one person, five approvals are added.
190 more designs, one for each part: 7 findings of the same kinds, and one action that waits for paid bills in a design without payments (READ, not pressed).

**Met as a person meets them**, RAN `T test/postgres/config-true-faults.proof.ts` and `config-people.proof.ts`:
- "Take unit in": the page says "Take unit in unavailable. This record isn't linked to a fleet units."
- "Agree" by an owner alone: the owner's own yes gives `selfRefused`, the press gives "This action needs an approval".
- Own code: "The calculation ran longer than allowed and was stopped", at every save, for the owner too. `""` stored in a must; a person gets `MODULE_REQUIRED_FIELD_MISSING`. The cause: `logic-block-binding.ts:197` takes any text that is not too long.
- The role taken from both approvers: what the owner reads before the yes names neither approvals nor "Send"; after it "Send" can be asked for and nobody can say yes.

## 6. The check against the application
RAN `T test/postgres/config-check.proof.ts` (236 presses) and `config-real-designs.proof.ts` (609 presses in ten designs of ours, 66 record types of which the check says "holds"). Each act, in each stage, by each person named, all pressed through the ordinary gateway with real staff roles. **0 refused.**
The other way round, RAN `config-faults-met.proof.ts`: four findings of made-up types are refused by the application.

What the application taught the check, in the order it was found:
1. Archive is refused while anything links to the record, its own lines too (so a finished document with lines can never be archived).
2. Restore is there only where Archive was possible.
3. **A role is held in one company, so it gives nobody a record that every company shares**; only the owner can write those (`idle-role-rights.ts:29` knows it already).
4. A credit limit cannot be asked without the link to the customer.
5. What an action asks and what every save asks have to hold together.
6. An act of an engine without a mark of its own was not told as "not known".

7. (CONFIG-2) An edit never takes a link (`module-runtime-interpreter.ts:31533`). A link may change later only where the owner says so, and only by somebody who can open the other record.
8. (CONFIG-2) A check before an action reads the record as it stood. What the action itself asks for comes too late for it.

Not pressed: engines' acts, workflows, papers, files.

**31 faults on purpose**, RAN `T test/unit/config-check.test.ts`: all noticed by the right name. Of the first 29, five were missed at first: four because an action that was taken off was taken for an engine's, one because two rings were told apart wrongly. RAN `H test/helpers/config-compiler.ts`: 17 pass the compiler of today. It does find some already, two in good words (an approver without the right, `move-approvals.ts:264`; two records that wait for each other) and one in words no owner reads ("could not prove both a satisfying and violating create example", `formula-validation-plan.ts:585`). Some of the 14 are refused for their broken form, not for the fault.

## 7. A company's own code
**What stands today** (READ):

| Use | Held to what it states | When it fails |
|---|---|---|
| Calculation on a save | reads only its inputs; shape, type, length, bounds (`logic-block-binding.ts:252`) | the save is refused, for everybody: **no way on** (`module-runtime-interpreter.ts:13516`) |
| Company rule | yes or no to bound steps alone (`company-rule.ts:122`) | **the person goes on without its steps** (`company-rule-press.ts:283`) |
| Own query | declared columns; 16 closed reasons (`company-code.ts:606`) | an answer in words; nothing hangs on it |
| Workflow | granted acts alone; an open question at its end is an error (`workflow-flow.ts:306`) | it rests; its wait for an answer has no declared end |
| Drawing | a closed form | the table stands in its place (`drawings.ts:313`) |
| Code room, `packet/BATCH-291` | walls around the process, not around the meaning | "no room" is an error of its own; nothing blames the program |

**Missing**: a stated list of answers; stated reasons and what helps; a way on for the calculation; a must left empty; an end of a wait that the design can see.

**What was built** for one calculation and one rule (`code-ring.ts`): answers (a list, bounds, yes/no), reasons with a help (change one of these fields; do this act), and `without`: whose right it is to go on without the program. Checked in the design: the answers can pass the other checks, one by one; the help is possible; it changes a field the program reads, for otherwise the answer stays the same; somebody holds `without`; a step a rule may say yes to can be done.
**Why this is enough**: whatever a program does ends as a stated answer, a stated no, or something it was caught at. Each has a way on that does not hang on the program. A *help* is only a hint, for whether it helps is the program's to say. The promise is `without`. A ring without it proves nothing.

RAN `T test/unit/code-ring.test.ts`, real isolate:

| It does | Found |
|---|---|
| always no | before approval, by its own example (a test); else caught |
| no, for a reason it never stated | at the run |
| an answer outside its list | at the run |
| empties a must | at the run (today: stored) |
| never ends | at the run |
| another answer the second time | at the run; asking for chance: at drafting |
| asks for a field that was taken off | before approval; and at the run |
| no, until something nobody can do | before approval |
| names a help that cannot help | before approval |
| may answer what a check never lets pass | before approval |
| breaks, or gives what it never declared | at the run |
| nobody may go on without it | before approval |

**Tests are no proof.** Its examples show that it can say yes. Inputs drawn at the bounds of each field find what goes wrong at the edges. RAN: a program that hangs above 90,000 passes its examples and is found by drawing; one that hangs at 4,711 alone is found by neither, and the ring catches it. A trial on copies of the company's own records would show how often it says no and what people will meet; not built.
The ring lives beside the design in this proof (`codeRings`), and `applyInRing` calls today's host. In a build it is a part of `applyLogicBlockUses`: a second caller is rightly red in `logic-block-authority.test.ts`.

## 8. Every road by which a design changes
| Road | Where it meets the check |
|---|---|
| Customize, assistant, ready-made set, import of a set | one funnel: `candidate.ts:205` (READ). The check belongs after it, at draft and again at approval (`customization-service.ts:6106`) |
| Upgrade | the same funnel, by `replayCustomizationPatches` |
| Putting a part away | on this base no such change exists (`packet/BOOKS-PARTS-1`); it will be a change like the others |
| Going back | **past the funnel**: an older release goes live as it was (`customization-service.ts:7208`). It was good for the people of then, not of now |
| A role taken away; a person who leaves | **no design changes, and nothing is asked.** To be asked in the review of the staff decision, before the yes, and shown to the owner until it is cured |

RAN `T test/unit/config-roads.test.ts`: for each but going back, on made-up types and with the functions behind the road, not through the pages. `configChange` tells only what this change brings, so nobody is stopped by an old fault when they change something else. A change that breaks something is to be told to whoever approves it; I would refuse only WHAT, WHO, ORDER, and warn on the rest.

## 9. Does it make sense?
**A rule can decide**, beside section 3: a condition that is always or never true (built; the hint "it checks nothing" came up in no design of ours, and the compiler refuses such a check at a save already); two rules that ask the same (the same cases let through); a rule that another one makes needless; an approval step whose limit can never be passed after an earlier one; an approval that whoever asks may give (`alone`, and no role named); a stage reached only by cancelling; a stage with one way in and out and no need between; a reminder that comes after a stage nobody waits in; a program's answer that nothing reads; a role whose ticks do nothing (`idle-role-rights.ts` does that). Built: the first. The others are READ from the statements and NOT BUILT.
These are facts, and still only hints: somebody may want an approval everybody passes, for the record of it.

**Only an opinion**, which an assistant may give and never as "holds": too many stages; names that mislead; an approval that will hold up the shop; one person with too many rights; a must that people will fill with a dot; a check that comes too late in the day; a step that a trade always has and this design lacks. An assistant should give the reason and say that it is an opinion. It must not turn a "does not hold" into a hint, nor a hint into a stop.
**The line between them**: a rule answers from the design alone, the same each time, with a story that somebody can follow by pressing. If it needs to know the trade or the people's habits, it is an opinion.

## 10. Size and time
RAN `H test/helpers/config-size.ts <design>`: the company with the largest file (60 record types, 340 actions) and copies of its own types beside it. Middle of seven, or three from ten times on.

| | types | actions | questions | time |
|---|---|---|---|---|
| once | 60 | 340 | 885 | 0.06 s |
| 5 times | 212 | 1,272 | 3,777 | 0.36 s |
| 10 times | 402 | 2,437 | 7,392 | 0.94 s |
| 20 times | 782 | 4,767 | 14,622 | 3.8 s |

It grows a little faster than the design. Work is counted, not timed (`MAX_CONFIG_WORK`), so every server gives the same answer. Past the count the answer is "not known: too large to follow", and nothing is called possible (tested with a low limit).
Compiling the same designs takes seconds, so the check costs nothing beside it.

**Minutes of this lane** (`LOG.md`): reading 7; contract and walk 8; first presses, faults 15; ring 4; true faults on PostgreSQL 15; ten real designs 20; kinds 5; roads and size 6; the rest is this paper. The work of an agent with four processors, not of a person.

## 11. The recipe: the next kind of block
1. **Find its place.** `H test/helpers/config-kinds.ts` names the places it writes that nobody states. *Seen:* the list is not empty.
2. **List its refusals** (BEHAVE-1's script). Sort: a must, a moment, a guard. Only musts and rights are needs; a guard is none. *Seen:* each refusal has one of the three words.
3. **State it** beside its definition: `registerConfigBlock`, with the keys it reads. Say who, from, to, shows, fills, needs, also. Use a want that is there; a new one is the last way out. What it cannot say is `open`, with the reason. *Seen:* the place is gone from the list, and `BY_HAND` has one line less.
4. **Words and cure** in whole sentences, without IDs.
5. **Two designs on made-up types**: one that holds, one with a fault for each need. *Seen:* noticed by the right question.
6. **Run all designs** (`config-run.ts`) and open each new finding by hand. A false alarm is cured in the statement, never in the walk.
7. **Press it**: `ConfigDriver.everything` on both types and one real design. *Seen:* 0 refused, and the fault refused. **Do not leave this out**: all eight errors of section 6 were found here and nowhere else.

Side by side: any kinds that write different places. One after the other: whoever adds a want or changes the walk. Before all: BEHAVE-1's contract and this one become one.

**How they would join** (NOT BUILT): keep its `needs`, `shows`, `fills`, `refuses` as they are for the inside of an act, and put who, from, to, where and also around them. For one company its choices are answered; what is left of the act is then an ordinary act here, each need a `filled` with its refusal code, each fault of `checkAct` a `never`. That takes the place of today's `open` for that engine. Its `ownBehaviors` and my statement of own code say the same thing about a must on a box that may stay empty: one of them goes.

**In a build, first**: the statements next to their blocks; the check after `candidate.ts:205`, warning only; the people's road; then `marked` shown on the forms, for that cures most of what was found. Then the ring in `applyLogicBlockUses`; and at once, without waiting for any of this, the must that a program can empty.

## The cure
**For the owner.** Yes: when something does not hold, the platform can propose what is needed and carry it out.
- **How.** It tries the changes Customize already has on a copy, runs the whole check and the compiler again, and offers only what cures the fault and breaks nothing.
- **What goes in by itself:** a cure that only adds, gives nobody a right, touches no money or stock and closes no way that was open. All others are asked, by name.
- **Best before you approve.** An open change can be written better: all 48 faults we could try that way got a cure, 19 of them alone. A live design can only be added to: 27 of its 50 findings get none, because no change in Customize makes a live box a must or takes a rule off.
- **Nothing you stored changes,** and a cure that went in as one change is taken back as one. We did both on a running company.
- **It stops** after 24 tries for one fault and says so. It never guesses.
- **One example to follow.** You add to Trip: "Drop" needs a "Reason". No box says so. The cure: *"Drop" asks for "Reason" itself, when somebody presses it.* It goes in with your change. Without it the form is silent and "Drop" is refused; with it the action takes the reason and goes.

**For you to decide:** (a) should Customize learn to make a live box a must for new records, and to take a rule off an action? Most of the 27 wait for that. (b) May a cure go in without a question, or do you want to read each?

### The counts
RAN `H test/helpers/config-cure-run.ts` (faults on purpose, 40 s) and `H test/helpers/config-cure-designs.ts <found.json> <designs> <part> <of>` (ready-made designs; `found.json` is what `config-run.ts` writes). Every cure that is counted was compiled.

| | cured alone | a choice | needs a yes | no cure |
|---|---|---|---|---|
| 31 faults on purpose, live | 2 | 0 | 14 | 15 |
| 9 of them, as an open change | 3 | 2 | 4 | 0 |
| 50 findings of ready-made designs, live | 1 | 0 | 22 | 27 |
| 39 of them, as the open steps of their set | 16 | 5 | 18 | 0 |

The other 11 findings are in designs that are not made of steps; five of them are the one that takes a list away on purpose. Of the 15 faults on purpose without a cure, the compiler refuses 10 as they stand, so an owner cannot get there.

### How it is found
| File in `packages/customization/src` | What |
|---|---|
| `config-cure.ts` | `cureOf` (one fault), `cureAll` (one after another), the ways |
| `config-cure-changes.ts` | what a cure really changes, read from the two designs |
| `config-cure-code.ts` | what a program states |

`config-check.ts` stays the only check. There are eleven ways, each from what is asked (`Want`), where and by whom, to ordinary changes. None knows a block or a record type; a test brings a block nobody knows, and it gets its cure.

| Question | Ways |
|---|---|
| WHAT | the missing answer or stage; a new box for a program; another step in the place of one that is gone |
| WHO | a role gets the right; another approver; the right is put back; whoever asks may approve |
| WHERE, `marked` | the box becomes a must; the button is shown only when the value is there |
| WHEN | the action asks itself; the link may be filled in later; one more stage is open for editing; a way to the stage |
| ORDER | one of two is no must any more. To turn a wait round: NOT BUILT |
| last of all | the step, rule, check, workflow or approval goes |

Two roads: an **open** change is written better (a member is changed, put elsewhere or left out); a **live** design only gets changes behind it. A box that no form shows has no cure: no change in Customize puts it back.

### Which may go in alone
Read from the two designs, never from the words of the cure (`readChanges`):
- `drops`: a need, a step, a workflow or a value that fills itself is gone, or a new action goes round what an old one asks. `gives`: a role holds a right it did not hold. `money`: a money or stock section names the record type. `returns`: something somebody took off comes back. Any of these: **a yes**.
- `closes`: a record that could be made and finished without the value no longer can, or the value is asked for before anybody knows it: **a choice**. Two that are equally small: also a choice.
- None of these, and one is the smallest: **alone**.

**Never offered** (`storedProblem`, tested with eight changes on purpose): a cure by which something live is gone or kept in another way, an action takes another right, a read no longer asks which company, or records change company. Nor one that brings a new fault, makes an act impossible that was possible, or that the compiler refuses. Who approves a design change is untouched.

### On PostgreSQL
RAN `T test/postgres/config-cure-open.proof.ts`, `config-cure-link.proof.ts`, `config-cure-yes.proof.ts` (80 s each, side by side; through the gateways, not through the pages). Seven acts that were refused go with the cure:
1. "Leave" (its boat is a must now); 2. "Drop" (takes the reason); 3. "Stand down" (the crew is a must); 4. saving a Wick with its own calculation;
5. "It came" on an order without a place, which is filled in on the saved order; 6. "Leave" without the step on the boat; 7. "Send" by an owner who works alone.

For 5 to 7 the records were there before, and the cure was published through Customize's own service. All 426 tables were compared: no row that names these records had changed. Then it was rolled back: the rows stayed, and new records were refused as before.

**What this found:**
- The application refused my first cure of "Stand down": the check had taken it for good. Points 7 and 8 of section 6 come from this work.
- A second step back is refused (`customization-service.ts:7341`). So a cure of several parts goes in as ONE change; otherwise an approval would be off for a moment, too. Where Customize takes no such set (a role, a program, a rule) the parts stay separate, and only the last can be taken back.
- The page on which an action asks for a value puts no star at it (`surface-runtime.ts:24588`, READ) and cannot ask for a number (`move-questions.ts:20`, READ), so that is not offered for numbers.
- The check's advice was wrong in one place: a step cannot be "left out when the link is empty". Customize has no such choice.

### Own code
What a program **states** can be cured: a no it never named, a help that names a box which is gone (`cureStatement`, tested). Who may go on without it is never filled in, for that gives a right. What it may answer only its author knows.
A change **of the program** is written anew. What exists (READ): the assistant drafts one as `saveLogicBlock` (`ai-draft-kinds.ts:716`); its examples run at the draft, at approval and at release (`logic-block-runtime.ts:94`); a refused draft goes back to the assistant at most twice (`customization-service.ts:2777`). Missing: this check's finding as the reason for such a new try. NOT BUILT.

### How it ends
At most 24 proposals for one fault and 32 faults in one go (`MAX_CURE_TRIES`, `MAX_CURE_ROUNDS`). Each cure that goes in takes a fault away and brings none, so it cannot go in circles. After that the person gets the fault, what was tried, and why each was not enough. One fault takes about 1 s in the middle and 44 s at most, on the longest set of steps with other work on the machine.

### What it does not promise
- That the smallest cure is the one you want. "Alone" means nothing is lost by it, not that it is wise.
- The page for the question and the yes is NOT BUILT; it would be the ordinary "read it and say yes" step.
- That a new must for a program's box is right for old records, which lack it: NOT CHECKED.

**In a build:** ask `cureAll` where the check stands (after `candidate.ts:205`); put what goes in alone into the same draft, told in one line; put the rest before whoever drafts.
