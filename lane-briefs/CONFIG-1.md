# CONFIG-1: prove that a whole configuration can be checked: everything it asks for can really be done

A PROOF on a branch, closed to every customer, never merged. An honest "this part cannot be checked, because" is worth as much as a yes. Sister lane: BEHAVE-1 (`lane-briefs/BEHAVE-1.md`, branch `claude/behave-1`) does the inside of engines. You do everything BETWEEN blocks: workflows, stages, conditions, approvals, rights, forms, links, papers, automations and a company's own code.

**The owner's words, 30 December 2026.** "this may extend beyond engine work, but all configurations must be checked for being self consistent and making sense, like if a workflow is added that requires something we must make sure it is possible to add that thing (but how would that work with general blocks, what about custom AI code in a sandbox)??? is that even possible". And before: "one behavior is selected that should never still show empty fields or have requirements that need filling somewhere else, this needs to be deterministic check".

## 1. Before you start
Setup, PostgreSQL recipe and clock as in BEHAVE-1 section 1, with your own branch: `git switch -c claude/config-1 412a72fd2054fd4f9db5a28e8af2fe3ae4aad9b8`, and your own `docs/design-notes/config/LOG.md`. Read `AGENTS.md` (RULE ZERO), `test/helpers/block-pairs.ts` (all blocks), then what exists already: `packages/canonical-model/src/record-hold.ts`, `record-wait-ring.ts`, `record-wait-states.ts` (records that wait for each other for good), `workflow-flow.ts`, `workflow-dependencies.ts`, `workflow-rests.ts`, `move-condition.ts`, `logic-block.ts`, `logic-block-use.ts`, `company-code.ts`, `company-rule.ts`, `packages/compiler/src/workflows.ts`, `packages/customization/src/verification.ts` if it is there. Widen what is right; never a second walk beside a good one. Look at `origin/claude/behave-1` when it has pushed its contract, and use its words and shape for needs, shows, fills, refuses. Where yours must say more, say what.

## 2. The question the check answers
For one company's complete design, before it is approved, and again at every change by anybody or anything: **is there, for every thing the design asks for, a person or a step that can give it, at a place they can reach, at a time when it is still open, without needing first what comes after it?** Every need is asked with five words:
- WHAT: the value, record, file, stage, yes, right or number that is asked for exists in this design.
- WHO: at least one role that somebody can hold has the right to give it (an approver who may not approve their own counts; a company with one person counts), or a named step fills it.
- WHERE: a form, button, import or step of this design sets it, and it is shown there and marked.
- WHEN: it can still be given in the stage in which it is asked for, or in one that comes before on every way there.
- ORDER: giving it does not itself wait for this.
And of the whole: every stage can be reached; every stage that is no end has a way on; every wait ends by an answer, a time or a person who may end it; an automation does not start itself without end; nothing refers to something that was taken off; nothing is asked for that nothing uses.
Three answers and no fourth: **holds**, **does not hold** (with the shortest story that shows it, in plain words, and what would cure it), **not known** (and exactly why). "Not known" is never shown as good.

## 3. General blocks
The check knows no block, type or trade by name. Each kind of block states its own needs and gives, beside its definition, as data. Find out by a script how many of the kinds in `block-pairs.ts` could state them today from what they already declare, and how many need a hand. A test fails when a new kind of block states nothing. Prove on at least eight kinds that differ (a must field, a link, a stage move with a condition, an approval, a linked step, a button that makes a record, a workflow with a wait, a paper that is sent), and on record types you made up.

Conditions compare values. Say what you can decide exactly (sets of choices, filled or empty, numbers and dates against fixed bounds) and where you must say "may happen" because it hangs on two stored values. Never a false "holds". Count false alarms on ready-made designs and say how each would be avoided.

## 4. A company's own code in the sandbox
Nobody can decide by reading what any program will do. So do not try. Prove instead that the RING around it is enough: the code states what it needs, what it may answer, and every way it may refuse, each with whom or what helps then; the platform holds it to that at every run (it cannot read, ask for or answer anything it did not state); and each stated answer, each refusal, "took too long" and "failed" has a way on in the design. Then the design holds whatever the code does inside.
- Say with `file:line` what of this stands today for each use of code (calculation on a save, company rule, own query, workflow, drawing, code room of `packet/BATCH-291`) and what is missing.
- Build the missing part for the proof for one calculation and one rule. Let code misbehave on purpose in at least eight ways (always no; no with a reason it did not state; an answer outside its list; empties a must; never ends; other answer the second time; asks for a field that was taken off; says no until something is done that nobody can do) and show for each: found before approval, or caught at the run with a way on for the person.
- What is left that only running can show: what do its own examples, drawn inputs at the bounds of each input, and a trial on copies of the company's records add? They are tests, no proof; keep the two words apart everywhere.
- Today a must of a code block may hang on a box that may stay empty (`logic-block-use.ts:44`, an earlier ruling of the owner). The new wish goes against it: report it, change nothing.

## 5. Does it make sense?
Consistent is not the same as wise. Say in one page what a rule can decide beside section 2 (a condition that is always or never true; two rules that say the same; an approval that everybody passes; a reminder after the end; a step nobody can ever reach) and what is only an opinion an assistant may give as a hint, never as a "holds".

## 6. Prove it on real designs
1. Every ready-made set and starter on main, and the walks of the repository that build an app with Customize: run the check, list every finding, open each by hand and say true or false alarm. On PostgreSQL show at least three true ones as a person meets them.
2. Twenty faults on purpose, spread over section 2 and over the eight kinds, put into copies: all must be noticed by the right name. Say which were missed at first.
3. The other way round: for ten designs that hold, let a script do every act the check calls possible, as the person it names, on PostgreSQL. Each must go. This is the test that matters most: it sets the check against the application, not against itself.
4. Every road by which a design changes must meet the check: Customize, the assistant, an import, an upgrade, putting a part away, taking a role from the last person who has it, a person who leaves. For the last two the design did not change, but it no longer holds: say where that is seen and by whom.
5. Time of the check on the largest design you find, and at ten times its size; what it does when it is too large.

## 6b. When it does not hold: propose the cure, and carry it out
**The owner, 30 December 2026:** "if it fails, could it also auto propose what is needed and then implement it, like removing a requirement or adding a field etc".
- A cure is made of the ordinary changes Customize already has (`packages/customization/src/change-kinds/`, `patch.ts`), never a new way to write a design and never a hand-made page. Each of the five words has its general cures: WHAT: add the field, or drop the need. WHO: give the right to a role, or name another person. WHERE: put the box on the form. WHEN: allow it in this stage, or ask for it later. ORDER: turn the wait round, or drop one of two. Find them from the finding itself; no list by block or document type.
- Every cure is tried on a copy of the design and the whole check runs again; one that brings a new fault is not offered. Prefer the smallest, and one that keeps what the person asked for: adding what is missing comes before dropping a requirement. Say what each changes, in one plain sentence.
- Sort by rule, not by feeling: (a) one cure is clearly smallest, only adds, and gives nobody a right: it can go in together with the change that needed it; (b) several cures mean different things for the business: one question with the choices; (c) it drops a requirement or approval, gives a right, or touches money or stock: it is said by name and needs a yes. A guard (BEHAVE-1 section 2) is never dropped as a cure. Which person has to approve a design change stays as it is today; you open nothing.
- For own code: a missing input, an undeclared refusal or an unmarked box can be cured in what the code states and in the design around it. A change of the code itself is written anew by the drafter from the finding, with its examples run again; describe that road and what exists of it, do not build it.
- Prove it: take the twenty faults of section 6 and every true finding of the ready-made sets, let the cure be found and applied on a copy, compile it, run the check again, and on PostgreSQL do the act that was impossible before for at least five. Count: cured alone, needed a choice, needed a yes, no cure found. A cure may not change anything stored; show that by comparing, and that it can be taken back.
- Say how it ends: after how many tries it stops and tells the person instead.

## 7. What you hand in, on `claude/config-1`
Code in new files, its tests, `docs/design-notes/config/PROOF.md` (at most 300 lines) and `LOG.md`. The first 30 lines are for the owner, who is no programmer: is it possible, what was found wrong today, what about own code, what it cannot promise, one example to follow. Then for builders: how a block states needs and gives, the walk, the ring around code, the measurements (command beside each number), **"the recipe"** to bring in the next kind of block, how many kinds are left and which are hard. Mark every statement `RAN`, `READ` with `file:line`, or `NOT CHECKED`.

## 8. Limits
Push only to `claude/config-1`, after every section, never with force. All limits of BEHAVE-1 section 8 bind you too (public repository, invented names only, no pull request, no migrations, no `packet/*`, no full suite, nothing said to work that you did not run). The last commit has the subject `DONE CONFIG-1`, or `STOPPED CONFIG-1: <plain reason>` with what you know so far.
