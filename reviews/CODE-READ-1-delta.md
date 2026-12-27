Verdict: ACCEPT
6bf116ab4fa80480ef1b25360278334e3500763f

Read: only 4b80e5a7d..6bf116ab4 (bfcaa2d6c1, 4822df9848, and the record in 6bf116ab4), without the merge 445f320624. By git alone; no test was run here. The counts in the record and CI are the lane's word, not checked. Neighbours read at SMART-LIST-1 37b660fd3, CODE-SCREEN-1 d835d669d, CODE-FLOW-1 c4eed04ae.

## Blocking

None.

## The three points of 5894208d8

| Point | Cured where | Test that fails without it |
|---|---|---|
| 1. A part read as the whole | The mark `WorkedOutMark` goes with the rows: company-code.ts:554, company-query-source.ts:42, engine-source-list.ts:582. Shown on the page (component-registry.ts:10538), on tiles, figures and first rows (surface-launcher.ts:191, 670, 698) and in the file's heading (list-declaration.ts:1223, surface-runtime.ts:12005) | company-query-own.test.ts:32 (Ben's own records carry `onlyOwn`, Ana's do not); company-query-screen.test.ts:200 (page, tile, first rows, card, file) |
| 2. A hidden currency, unit or name came along with an open column | `columnsHandedOn` and `engineRestsOf` (company-query.ts:305, 330) are one answer for the plan (:380, :406, :591) and for the question of rights (company-query-read.ts:489, :627); a column known only for shown rows is refused (:381) | company-query.test.ts:234 (`wood-unit-kept`, `wood-title-kept`: not shown to Ben, done for Ana); control `company-query-handed-on` |
| 3. A query stopped an upgrade or a release | upgrade-replay.ts:116 and logic-block-runtime.ts:585 pass over what gives way; Customize says it is idle (targets.ts:2712, customize-screen.ts:4425) | company-query-design.test.ts:308 (the upgrade goes through, the query is idle) and :367 (its failing example stops no release, a calculation's still does) |

## The questions

**Contract 3 for CODE-SCREEN-1: fits, with one line more.** `'draws'` in `GIVES_WAY_PARTS` opens both doors. `arranged` is a part of the CHANGE, not of the program (CODE-SCREEN-1 upgrade-replay.ts:116 and :1138): it stays as that lane's own line in upgrade-replay.

**Contract 3 for CODE-FLOW-1: not as its comment promises.** upgrade-replay.ts applies the list only inside `kind: 'saveLogicBlock'`, and `releaseLogicBlockIssues` walks only `logicBlocks`. A workflow comes in by `saveWorkflow` and stands elsewhere, so naming a part "here and nowhere else" (company-code.ts:109-116) does nothing for it. It does no harm: a workflow is refused too often, never too seldom. CODE-FLOW-1 has its own way to rest (`resting`, candidate.ts:301-315).

**Can something needed for money, permissions or signing give way by mistake? Not today.** What decides stands under `uses`, and the block's own check refuses `uses` beside `looksUp` (and, in CODE-SCREEN-1, beside `draws`). An ID outside the skipped part still counts as a conflict, and the exemption holds for that one kind of change. `givesWay` itself does not ask for this; see Filed 1.

**Points 36, 42, 43, 46.** 36: a kept unit, currency or name gives the same `notShown` as a kept column. 42: the rests of every column handed on are asked, for sources and figures. 43: an engine's amount brings its currency's rests; a record's amount names its currency field in the plan. 46: said on the page, tile, figure, first rows and file; one place is left, Filed 2.

**Anything new?** No wider read: the new questions about rights only refuse more. Longer run: a list's 5 s begin again once, after the query (engine-source-list.ts:214); the query keeps its own limit and no connection is held meanwhile, so it stays bounded. A word of the program as ours: only its label, in quotes and escaped; see Filed 3.

## Filed

1. company-code.ts:117: `givesWay` is true for any program with such a part, also one that decides. Let it be false when the program has `uses` (or whatever a flow's deciding part will be called), with one test, so that the safety does not hang on a refusal in another file.
2. surface-launcher.ts:310-345: the start page's "Recent documents" and "Due this week" take only the records and drop the coverage, so rows of a program would stand there without the mark, and "Nothing is due" could be said from one person's own records. No count or sum is shown there. Carry the mark, or leave lists over a source out. This is promise 9 (company-code.ts:49).
3. company-code.ts:554: a label may hold a closing quote and a sentence of its own, and would then read like ours. The approver sees it. Refusing “ and ” in the label of a query is enough.
4. company-code.ts:109-116: the comment should say that it holds for saved blocks, and that workflows rest by a rule of their own.
5. Still open from the first review and named in the record: whether a stored link leads nowhere is asked for everybody by the shared list engine (5b there).

## For the join

1. SMART-LIST-1 and this lane change the same places (component-registry.ts, surface-launcher.ts, list-declaration.ts, engine-source-list.ts, engine-source-reads.ts, list-behavior/index.ts). SMART-LIST-1 still has `const end` in engine-source-list.ts:204; the new start after `prepare` must survive, and so must `workedOut` in the coverage. Run company-query-own, company-query and company-query-screen after it.
2. One family of sentences (point 46): theirs, "Worked out for <day>" and "partly", and the mark here. Never two lines that say the same, and never neither.
3. The mark holds a time (point 45): it stands in the file's heading. Nothing that compares a yes, a file or a print may take it in.
4. CODE-SCREEN-1: put `'draws'` into `GIVES_WAY_PARTS`, take its `isDrawing` filter out of `releaseLogicBlockIssues`, keep `arranged` in upgrade-replay. A drawing over a query's rows must show the mark of those rows.
5. CODE-FLOW-1: its question (a), a workflow as the reader of a query, stays refused until it is ruled on; `reader` is only `person`. If it is opened, the journal keeps `about` (promise 7), and a proposal made from an `onlyOwn` answer says so.
6. The assistant's Today figure and list (operations-agent session.ts:1432 and :1516) never pass on a list's `source`. Not from this difference; check that it refuses such a list and does not count the records beneath it.
7. Before `saveLogicBlock` leaves `STAFF_KINDS_NEVER_OPENED`, the staff worker proves changed queries itself: since this difference the release check no longer does (logic-block-runtime.ts:573-574).
8. As before: the answers to a query's questions stay in the key of `once`; an act on ticked rows takes only the record and reads the rest again; one walk of the catalogue for each change; company code stays shut in the real sign-in until it runs in a process without logins; the derived files and the two pins are made anew.
