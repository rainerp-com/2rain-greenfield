Verdict: ACCEPT
7be4529c24d4485fae19e3ca365a531003ec8fdb

Read: only `e8068e42c..7be4529c2` on origin/packet/SOURCES-MORE-1 (5bed60156, c08b4e1e0, b6798ab0e, 7be4529c2), with the code around it. Git only; nothing was run, wide tests were not awaited. No blocking finding. One part of order A was not done for plans, and the record is untouched: both stand first under Filed, for the orchestrator to weigh.

## A to D

**A. Approvals: cured. Plans: told at their address, not counted by their list.**
- The address (`surface-runtime.ts`, `renderListAddress`) asks the list's own read which requests it tells this person (`list-told.ts`, `rowsTold`), then names the rest. It redirects only when nothing is left to name and every request on an unreadable record is of the company it opens, or of none (the list counts those itself).
- The list's sentence comes from `outsideList` (`move-approval-service.ts`): the same `move_approval_worklist`, less the rows of this company and these parts. It is added in `engine-source-list.ts` `read`, after the rows, so page, page 2, tab, card, file and assistant all get it (`component-registry.ts:10379`, `surface-launcher.ts:194/494`, `surface-runtime.ts:9275`, `session.ts:1547`).
- What it tells: a number, and "in another company or on a record that no list of a company has". No name, type or company. Counted only where the person may answer, or is the owner who is told that nobody can. Somebody else's record is not counted for a person kept to their own (`mayTouch`, before the count).
- Address and sentence go by the same rule: I compared `waitsForReader` with `only_to_say`, `viewer_basis` and `lapsed` in 0381 and 0236. `selfRefused` is only ever one's own request, so the two do not part.

**B. Cured.** `plansOnList` asks the list in the company of each plan; the page drops only run IDs that came back. A list that fails, is refused or is over its limit gives none, so the plans stay on the page. A plan with hidden values that the list does tell is not lost: the list offers Send back and says why Approve is not there (`approval-answers.ts`, `planAnswerEngines`). For somebody kept to their own records, Customize refuses such an automation today; the test says so and the page holds without it.

**C. Cured.** `time_spans_of` asks `time_holds` on every type it is given, and an assistant's person too; no types, no company or no person is refused; same grants as before. Its only caller sends the types of the same statement. Time on a record every company shares cannot exist (`time-clock.ts:94`, tested). 500 waiting, by the lane's commit: page 260 ms, figure 309, address 899 (13,485 before).

**D. Cured in the code, not in the record.** `My time` is in the menu only where the list exists or can be made. In the real sign-in `staffMakesLists()` is false while `listLabel` is closed, so also after an upgrade without the list. A typed address says "Your application has no list of this" and where to look. "Record approvals" stays in the menu there and names what waits. Nothing was opened.

## Looked at hardest, and not a finding
- **A failed read told as "nothing there":** no. A failed count fails the list (`await besides`); a failed list at the address leaves everything named; a failed worklist fails the page.
- **Count against rows on page 2:** the count of rows is untouched; the sentence is worked out anew on each page, not from the cursor.
- **Speed of the owner's home page and menus:** the count is kept with the rights of a source and company for the life of a request, so several cards over one list ask once. A menu asks it only for a person who may read none of the parts, where it was asked before, more dearly. A design without the list asks nothing more.
- **What the page of plans asks now:** one read of the list for each company in which a plan waits (one for each tab where every tab has a condition), nothing without a list. Values are not read again.
- **RULE ZERO:** `list-told.ts`, `beside` and `elsewhere` know no list. A list is found by its source, never by a name.
- **Tests:** no older test was changed or taken out except the count of controls (2518 to 2519) and one name added in `standing-authority`. Both new PostgreSQL files carry tags that CI runs. The new types ("Tool kits", jobs) are named nowhere in the code.

## The two new controls: both can go red
- `sm1-spans-ask-for-the-right` hangs on "the times of another person are told without the right". Without the condition Ben gets Ana's row, the answer is "succeeded", and the comparison with `timeClock.readRefused` fails in those words.
- `sm1-outside-counts-only-ones-own` hangs on "a job that is not his is counted". Ben may decide (`role-reads-approvals.test.ts`: he approves `mine`), so without the question the job "Hers" in company B is counted. Not empty.

## Filed
1. **Ordered in A, not done: the list of plans is silent about plans elsewhere** (`automation-source.ts:70` declares no `elsewhere`; `serving-gateways.ts` `beside` has only approvals). Case: Rosa answers automations in Halden and Nordlys; one waits in Nordlys. Her Halden list and its card say 0 and nothing more. Not blocking: the page of plans names it, never redirects, and is linked from the assistant's panel as before. Cure: `elsewhere` there too, counted from the same worklist, with a test; or a ruling that the page is enough until batch 284.
2. **The record was not touched.** It has no "What is missing in the real sign-in" (ordered in D). Its ruling 2 and "Limits" still tell the old state, and the new times stand only in a commit. Before BUILT.
3. The address reads the list in every company the person has, one after the other, and each read counts what is beside it too (`renderListAddress`, the loop). The 899 ms was with two companies; my estimate is about 0.4 s more for each further one at 500 waiting. Cure: no count for these reads, and stop once everything of the worklist is told.
4. "One question for each type, however many wait" (comment at `outsideList`) is not so for a person kept to their own records: `mayTouch` is asked for each request they could answer outside the list, all at once, now on each list page and card. Measured only for Ana, who is not kept. Cure: ask for them in one statement, or measure it.
5. A company that asks a yes only on types every company shares has no such source (`approval-source.ts`, `types.length === 0`), yet where lists can be made the address says to add it in Customize, which does not offer it. The waiting requests are still named. Cure: say "add it" only where the source is there.
6. `staffMakesLists` looks at `listLabel` alone; the ready list of time also needs `conditions`. If only the first is opened, the menu leads to a press that is refused. Cure: ask for every part a ready list uses.
7. Not asked by a test: a request on an unreadable record in the other company (address stays, tells no name); a list that fails while the address or the page of plans asks it; the new sentence on page 2, a card, the file and the assistant (same path as the older sentence, which is tested); that the real sign-in's server gets `staffMakesLists()`.
8. `plans-beside-lists` puts a table in the place of `workflow_approval_rows` and of the worklist. It proves the page against the list, not the engine; `workflow-record-created-approval` has the real one.
9. The limits of 1,000 and 2,000 ms in `told-beside-lists` are clock time on a CI machine: a flake to watch.
10. Wording: the engine's sentence names the menu entry "Record approvals" (better the shell's words); "another company, or no list of a company has" is untrue where the first list is a narrowed one or the list just failed.

## Not read
The merged lanes; the lane before `e8068e42c` except where this difference rests on it; the browser specs; `resolveWorkspaceEntry` beyond its start; the order of the CI shards beyond "same set of tags"; wording in Customize; no test result or control run was seen, and the lane's times are its own.
