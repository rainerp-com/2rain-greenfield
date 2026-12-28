Verdict: REVISE
45f1e09729a9a4dbf4a7e2e13c5571e20372f9cc

Read with git only; nothing was run. Range: 63a256f65..45f1e0972 (code: 84741d6bd and 06f804347; the two merges bring only notes). B1, B2, F1, F3 and F6 are cured. One blocking point is left. These commits did not open it: it stood at 63a256f65 and I missed it there. It breaks the ruling on B2 ("what it proposed before is not told to somebody who may not read it").

## Blocking
### B3. What a run said is judged by what its source rests on TODAY, not by what it read then
`packages/postgres-provider/src/workflow-answers.ts`: `readShown`, asked by `mayReadRests`, and `runs()`, which hands on only the ID of each read. `mayReadEngine` then looks that ID up in the live design. `platform.workflow_run_rows` (0393:451) gives runs of every release, and no release with them.
B2 was about a source that grows. A source can also shrink, and then old words open up.
- Case 1: "Who owes us" reads Open documents, with shared customers. On 3 December "Call them" proposes on call record 12: "Tidewater Ltd owes 4,200.00". Ben may read calls, not customers: no words. On 10 December the owner saves "Who owes us" again so that it reads only calls (a query may be saved again under its ID, `apply/workflow.ts`, `saveLogicBlock`). Ben opens the runs on record 12 and reads "Tidewater Ltd owes 4,200.00".
- Case 2, without company code changing: a workflow reads "Due by a day" and said something of an outing. The due day on Outings is taken off. Whoever may not read outings, but may read the record the run stands on, is told the words.
The yes stays closed (`workflow_run_stands` wants the live release). Only words, notes, what was made and the wait are told. It is closed in the real sign-in, as all of this is.
Tried to disprove: a query that is taken off altogether is closed (unknown ID); a list named directly always stands for its own type; no text in the code or the record rules this case.
Cure: judge a read of an engine by what it rested on when it was read. Either keep `restsTogether` of the source with the read and ask that as well as today's, or hand out the run's release and tell no words where the source rests on something else now. One test: the query narrowed after a run; Ben is still told nothing. One control (permissions).

## Asked, and the answer
- **Every member by construction: yes.** `restsTogether` (`engine-sources.ts`) is held to `Required<EngineRests>` by `satisfies`: a new member that is not merged does not compile. `planOf` spreads the rest of each part; name fields become fields (stricter, as before). `listsTold` is written out by hand: a new member that names lists would not be noticed there. Filed.
- **Ben and "Who owes us": told nothing, no yes.** `readQueryIds` now reaches the published part, so the list, the drawing and `mayReadEngine` all refuse. Tests: `workflow-query-told` (by the query and by the engine) and `drawing-over-query` (the list, and the picture by its address).
- **When it rests:** at every compile, when an act it proposes cannot be proposed, a read is not there or not readable, or a list under a read belongs to a type of which a role is kept from a field or from other people's records; or, as before, its start is gone or its examples fail.
- **While it rests:** it has no definition in the release, so nothing starts it, and it reads and proposes nothing. Open runs do not stand in the new release: no yes and no going on. Old words are judged as above (B3).
- **Waking:** not on its own; it is worked out anew at each release, and the approver reads "no longer rests: it starts again". It passes its examples again first.
- **Keeping a hidden read alive by resting: no.** Every compile asks again, for every role. Saving the workflow is refused even while it rests; an entry of a role passes beside one that rests, and it rests on.
- **Refusal still there: yes,** where the workflow or the role's entry is saved, alone or in a set (`apply.ts`, `workflowBesideRoleProblem`); not in a recorded change or an upgrade.
- **An upgrade never fails for what a source rests on: right.** `roleReadsProblem` no longer asks what stands under a source. A list named directly in `grants.queries` is still refused at every compile, as before this batch; it cannot grow by itself.
- **The sentence is not quite true:** it says "What it reads tells “Hours used” of Outings". The workflow reads a source that rests on the list of outings; "Due by a day" does not give that field. "May tell" would be true. Filed.

## Filed
- F7 The sentence above; and whoever SAVES such a workflow in Customize is told "It goes on by itself when that is not so any more" (`#workflowReview` throws the resting sentence before the better one of `apply.ts` is reached), though nothing was saved.
- F8 `test/postgres/workflow-query-told.test.ts`: the comment says that what it proposed before "is told to nobody and cannot be answered"; the test asks only that the manager's yes is not `done`. Nothing asks who is told.
- F9 `listsTold` by hand, as above.
- F10 Resting is worked out at a compile, but what a source rests on is worked out by today's code whenever a release is loaded. After we deploy a version in which a source grows, a workflow runs on until the company's next release. Its reads still ask the robot and the approver for everything, and its words the reader.
- Still open from the first read: F2, F4 and F5; the record did not change in this range.

## Tests
The unit test of the refusal became three (refused where one of the two is saved; a source that grows; an upgrade), and the two older controls name the new places. Nothing weakened. F1 is proven through the real wiring in `drawing-rights`. F6 is said by name to the assistant and to the person.

## Not read
Batch 283's final code (not merged). `workflow-flow-kept` and `standing-authority` only as diffs. The browser's side of the runs part. The controls were read, not run; no test was run.
