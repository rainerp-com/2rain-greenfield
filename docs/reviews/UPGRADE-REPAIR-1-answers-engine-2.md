# Second read of the answers to upgrade clashes, the engine, at a529997bc4, by the same reader

ACCEPT WITH MUSTS. Read: a529997bc4 against 5d39788abe.

By reading only (one fetch, as asked; nothing run). CS = packages/postgres-provider/src/customization-service.ts, C = packages/customization/src. E1, E1b, E2 and E3's order are cured. Two musts: one in E4, one in what E3 left at the start.

**MUSTS**

M1 (E4). A step out of an old stage that came back stops every later version of ours, and the questions can never be worked out.
- Example: "Oven" has the stages Cold and Hot. V3 comes and the company leaves the stages out. Later it declares stages again (Cold, Done). `stagesComeBack` brings Hot back, because ovens stand at it. The company adds the step "Cool", from Hot to Done, which is what the comment at C/put-away.ts:179-183 invites. Then V4 comes and touches none of this.
- Why it fails:
  - The replay on V4 passes over the first stages. At that place it puts back only what `keepChoices` finds in a machine that still exists (C/upgrade-replay.ts:1404-1415). The retired stage field is added only at the very end, by `putAway` in candidate.ts:247-254.
  - So when the stages are declared again in the replay, `stagesComeBack` finds nothing put away (put-away.ts:189) and the machine has only Cold and Done.
  - "Cool" is then refused: "Both ends of every new action must be a state of this lifecycle" (C/apply/lifecycle.ts:269).
  - The same happens in the replay on the company's own version. `liveDesign` throws "the live design does not stand on its own version" (C/upgrade-asks.ts:223, 379), and nothing catches it in the worker any more (C/sandbox-chain.ts:168). The page says "not ready yet" for ever.
- For whom: a company that did exactly what E4 makes possible stays on V3. Nothing is lost.
- Cure: bring the old stages in at the place where they are declared again. For example, after a change is applied in a replay with answers, run `keepChoices(trial, original)`; `original` has Hot, because its stored parent has the retired field.
- Test: `upgrade-left-out-stays`, one step further: stages again, a step out of the old stage, then one more version. Today's test ends at the first compile.

M2 (E3). The application does not open its door until the questions are worked out, at every start.
- `#prepareUpgrade` ends with `return given ? result : this.#withQuestions(...)` (CS:2665). The start awaits it (composed-application-runtime.ts:724), and `listen` comes after that (apps/api/src/composition-root.ts:198, 515).
- Each start first writes the report without the questions over the one that had them (upgrade-refusal.ts:20). The memory of the questions is empty after a start, so they are worked out anew every time.
- Example: a company with 60 changes and 13 conflicts restarts. By the record's own numbers it is away about 33 s longer, and up to the 90 s limit with more conflicts. This also hits companies in the real sign-in, where nobody can answer yet, so it does not end.
- Cure: do not wait for it at the start (record the report, open, work the questions out behind it), and keep questions that stand there for the same report.

**SHOULDS**
- S1. "Another part" a second time: V3's answer led the link "Goes to" to Furnace, and a later change names `goes_to_furnace`. V4 takes Furnace away and they choose Boiler. `moved` holds only the first ID (C/upgrade-replay.ts:251), so the later change does not follow and the answer is refused; only leaving out fits. Cure: map the parts of the earlier answers too.
- S2. A place first changed to fit and later left out keeps the name it was first drafted with: `staysOf(recorded)`, upgrade-replay.ts:1406. The choice "Rush", answered "Express", reads "Rush" or "Rush (before)" afterwards. Cure: take the change as it stands by the live answers.
- S3. 0449 also refuses answers that are live already. If a company answered in the demo sign-in and gets staff accounts later, its next version carries the live answers, the insert is refused, and it reads "could not be prepared" with no report. A row prepared with answers before the first staff account can still be approved. Cure: let through answers that the live version already has, and ask at the approval as well.
- S4. A, B, A: "pressed last" stands in the refusal row, and `recordUpgradeRefusal` replaces that whole value (upgrade-refusal.ts:20). After one refused start B is offered again. Cure: keep `pressed` when overwriting.
- S5. 13 s for 3 and 33 s for 13 questions is about 2 s each, so near 40 questions the 90 s limit is reached and every press ends the same way (my extrapolation). Two presses start two processes. Cure: share the running request.
- S6. Control `answers-closed-in-the-sign-in`: the test copies a row that exists, so without the gate the insert should fail on the unique key of 0390, not be "written". It goes red, but does not show that a row would get in. Use another candidate.
- S7 (suspicion). A change that is answered itself and also follows a moved part does not keep its identities (`patch !== answeredAs`, upgrade-replay.ts:1596). If it makes a field, that field could begin empty.

**WHAT YOU ASKED TO LOOK AT HARDEST**

1. New by their bytes, and "how many changes".
- `answersNew` is the one helper, used in `#askedAgain`, `answerUpgrade`, `#lastAnswers`, `#prepareReplay`, `#activate` and `#reproduceUpgrade`. I found no count or place comparison left.
- `changes` is the length of the chain at the press, and `earlier` keeps what stood there. I followed one place answered twice, with and without changes between, a step back, and leaving out after changing: each later change is read by the name it had then. An answer for an older design is only filled in, and only where place, change and findings are the same.
- I found no answer that lands on the wrong change without a word. S1 and S2 are the edges.

2. Report first, questions after.
- Built so: the report is recorded under the lock, the questions come in a request of their own without it.
- If the design moves in between, the live release is compared again and the update is bound to that source, that base and "not resolved": the old report stays and nothing is mixed.
- If it fails halfway, it is logged, the report stands, and the page says "not ready yet" with a button. Tested on PostgreSQL by taking the questions out of the row.
- The 60-change numbers are in the record. They are for the questions alone in one process, and the record says preparing was not measured again. I cannot confirm them.

3. Refused before, passes now, in the service.
- At the yes and at the go-live the questions are no longer worked out again. Only the role is asked (`#stillAsked`), then the design is made again and compared. For the same source, base and code only the roles can differ (`activeRoleKeys` is used at one place in the replay), so I found no harm. A row holding answers that nobody was asked for would now pass; only the service writes such rows.
- Where a version stands there but the company is asked again, a fresh answer is taken without "instead" (CS:2530). Right, and it needs an unresolved report with questions.
- For a replaced calculation or rule, the check for a changed operand type is left out; the compile still decides.
- Tighter than before: every door asks for the right to change the application, and no path writes a row with new answers unless a person pressed (CS:2954).

4. ci.yml. The list of PostgreSQL parts was dealt out anew over the same four jobs; nothing else changed. I compared both files as data: same jobs, same settings; 920 parts before, 921 now, none twice, none gone. New is 921 (`upgrade-answers-instead`). In package.json no test file fell out: two unit files are new, and `reworded-kinds-4` moved from part 11 to part 10. `run-matrix.sh` has 921 too.

**THE POINTS**
- E1 cured, tested up to live with a restart. E1b cured (form, title, fills, takenOff). E2 cured: filled in, never prepared by the service; whoever presses is the maker. E3 cured, except M2. E4 half cured (M1); the plain words about the first stage are there.
- "Another part in its place" on PostgreSQL shows a rule with another field, a link to another type, an earlier change that follows, the step back, and the old value there again. It does not show a further version after it.
- SQL gate: refuses the row itself; S3 is its edge.
- New controls: all 15 texts of the file stand exactly once, and no older control on the changed engine files lost its line. `approved-text-names-the-answers` certifies that a live version whose approved text names other answers is not trusted. `answers-of-another-design` now claims only the first of three locks, which is right. `answers-closed-in-the-sign-in`: see S6.

**NOT CHECKED**
P1 to P4 and the page beyond the calls I followed; whether the controls really go red; real times; the added lengths of the unit parts; the snapshot of the schema.
