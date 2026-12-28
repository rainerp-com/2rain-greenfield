# BATCH-284 — a company's own code: queries, view-only screens, workflows

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/BATCH-284` from `packet/BATCH-283` d11d42a25. Integrator lane: no new feature. Critical: rights, sandbox walls, workflows. Into the queue only after the OWNER's yes; the owner is told of all the grants below.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The logic block (a query, a drawing), the saved view, the workflow, the part and the button, each over the shared catalogues; yes. `company-code-together-clicks` does it by clicking, on a type no code names.

## Where this stands
The code is accepted at `883dce1d7` (join review and three reads after it: B1 to B5, F1 to F13). Batch 283 is on main (`9e079f1bc`) and merged from there; only `package.json` was derived again. SCREENS-JOIN-1 is not on main yet.

## Pieces, and what each means for the owner
| Piece | Joined at | Migration, reader | In plain words |
|---|---|---|---|
| CODE-READ-1 `4f2150d89` | `a6743a4eb` | none | A company asks its own question of its own records, and the answer stands in lists, parts and reports like any other list. Every page says that the company's own program worked it out, and from whose records. |
| CODE-SCREEN-1 `880d3aaf5` | `41d45ca7e` | none | A company draws a list its own way, such as a plan of the yard, and each shape opens its record. A drawing can change nothing, and the table is one press away. |
| CODE-FLOW-1 `9ee71b4fe` | `08c2ac507` | 0394, pages 277 | A company's own workflow looks things up, asks a person, waits and goes on with the answer. Nothing it asks for is done before that person's own yes. |

## What the join changed (product code that no lane wrote)
- **What engines declare stands in no release since 283.** A workflow reads it from the live design (`engines-in-use.ts`, `pinnedReads`), and a release that is checked works it out from its own stored design (`release-verification-service.ts`): without that no workflow over a query went live.
- **One rule for what a company's code is handed whole** (`readsWhole`, `figureReadsWhole`), for queries and workflows: known now, the same for everybody, on one snapshot. A source worked out in a step of its own says so (`ownStep`) and is refused in words; before, a query over one broke.
- **Two gaps closed, rights.** A query hands on EVERY member of what stands under it (`restsTogether`; one left out does not compile): "Who owes us" told a customer's name, and gave the yes, to who may not read customers. A workflow that reads a list THROUGH a query or an engine is held to the roles that are kept from that list; it named only the query, and could have passed a hidden value on.
- **It refuses once and rests afterwards.** Only the workflow itself, or the role's own entry, is refused, when it is saved (`workflowBesideRoleProblem`). After any other change, and after an upgrade, the workflow rests, says why, does nothing, and starts again with the release in which the cause is gone.
- **Old words are judged twice** (`workflow-read-then.ts`): by what the read rested on in the release of the run, and by today. Where the first is not known any more, no word is told. A read of one record or a sum is asked as it is asked today, and its fields of then must still be there. 30 old releases cost 1.0 to 1.5 s once for each process, under load; only their lists and fields are kept.
- **The mark** goes into parts and reports too; its time is no part of what a report's file is compared by. A drawing says also that a part is missing, and writes an engine's values as the list does.
- **An amount goes with its currency** in a drawing over records as well (`currencyKept`), judged for the person who looks. An engine that says no is "not shown to you" for a query.
- An upgrade asks `givesWay` itself, so a program that decides never does. "Nobody can answer yet" no longer goes away for a list of what is asked: its rows have no yes of their own. A drawing is begun only on a list that is there. The browser reads the pattern of the ID field again.

## The notes
**1:** one place, `company-code.ts`; `arranged` in upgrade-replay, the workflow's parts beside it; `company-code-gives-way` has all three in one company, an upgrade and a later change. **2:** `workflow-company-query`, and the gap above. **3:** in the lanes. **4:** `notWhole`, one family, for tiles, cards and the two lists of the start page. **5:** kept, also for a part. **6, 8:** `drawing-over-query` (121 rows, one run); a hidden record gives no link. **7:** closed parts, below. **9:** the three grants. **10:** not in. **11:** open runs stop, as today. **12:** green since 283. **43:** one test in `company-code-joined`. **54:** `oneListAway` over a query and over what workflows ask; `engine-one-list-away` knows both.
**Closed parts:** no lane has a row that `0392` lacks, so its text stays the last; `closed-parts-kept` names each lane's rows, and that `saveLogicBlock`, `removeCompanyRule` and `saveWorkflow` are never opened, by our list and by the database.
**Grants of 0394, ALL of them, told to the owner.** The workflow worker: SELECT on six columns of `workflow_proposals` (not the plan, the words or who answered), on `workflow_waits` and on `workflow_record_waits`; EXECUTE on six functions: `workflow_open_proposal`, `_withdraw_proposal`, `_begin_wait`, `_end_wait`, `_wait_day`, `_wake_waits`. The application: EXECUTE on eleven: `workflow_take_proposal`, `_decline_proposal`, `_stop_run`, `_try_again`; `_proposal_rows`, `_run_rows`, `_asked_rows`, `_waiting_rows`, `_unanswerable`, `_may_stop`, `_held_by_nobody`. No role of a company, no person and not PUBLIC gains a right; each asks for a person, not a robot (`standing-authority`).
**What customer B is offered** (`company-rule-pins`): `targets` moves with batch 283's file of the ledger and the lanes' new lists; `prompt`, `schema` and `words` because the assistant's texts for a block, a view and a workflow now say what a query, a drawing and a proposal are. Nothing of B's own changed: its release and its definition keep their pins.
**Change kinds:** none is new. The assistant's first call is under its limit of 16,384 bytes.

## Hand-made pages
Gone (1): Approvals. Left (17), each with its successor in `general-blocks.baseline.json`. One list of what waits is made, named and in the menu by clicking; its rows open the record, where the button stands.

## Speed
10,000 made-up kilns on the lane's machine, under load: a list over a query that gives 481 rows 0.6 s; its drawing 1.2 s (170 KB), the page around it 0.6 s; a query that asks for all 10,000 is refused in words in 0.6 s (2,000 rows a read is the limit); the ordinary list of 10,000 2.4 s. A company's program keeps a time limit of its own (`engine-source-list.ts`: the clock starts again only after a program, so batch 283's links have none, note 77).

## Text that is neither side's: read these first
`git diff-tree -c -r --name-only` on the three merges lists all. By hand, in `packages/`: canonical-model `company-code`, `company-query`, `engine-sources`, `engines-in-use`, `popup-actions`, `step-catalog`, `workflow-rests`, `workflow-sources`, `workflows` and one line in seven sources; compiler `projections`, `workflows`; customization `ai-draft-kinds`, `apply/workflow`, `candidate`, `render`, `targets`, `upgrade-replay`; postgres-provider `company-query-engines`, `-read`, `composed-application-runtime`, `customization-service`, `engine-readers`, `engine-source-list`, `-reads`, `module-runtime-interpreter`, `release-verification-service`, `serving-gateways`, `source-report-run`, `workflow-answers`, `workflow-engine-reads`, `workflow-execution`; runtime `list-behavior`, `source-report`. In `apps/`: `composition-root`, `app-server`, `component-registry`, `customize-screen`, `list-declaration`, `page-part-answers`, `surface-launcher`, `surface-runtime`. After the merges: `role-reads`, `workflow-read-then` (new), `drawings`, `apply`, `workflow-rests`. **Merge of batch 283** (`89d0949b7`), by hand: `package.json` (its type check in two halves, my suites), `expected-red-live-target` (2598), `company-rule-pins`; `engine-source-list.ts` as said under Speed. `384217779` (283 at `09d5fc805`): the same count, the unit parts and their seconds from 283 and derived again. `47f5537ca` (283 at `3f1957ef6`): nothing by hand.

## Controls for GitHub
Ran red here and went back: BATCH-284's nine (`company-code-hidden-read-through`, `-own-read-through`, `-grown-read-rests`, `-query-tells-names`, `-told-as-read`, `-record-asked-today`, `-gone-read-untold`, `-currency-kept`, `-judged-not-whole`), every unit and integration control of the three lanes, `code-flow-own-records-only`, `first-page-late-not-all`.
To run on GitHub, each more than 10 minutes: CODE-READ-1 `company-query-hidden-field`, `-own-records`; CODE-SCREEN-1 `drawing-only-own-said`; CODE-FLOW-1 `code-flow-empty-yes`, `-stop-right`, `-other-company`, `-changed-at-commit`, `-told-by-right`, `-written-unseen`, `-made-unseen`, `-design-approver-stops-none`, `-signed-in-rows-closed`, `-total-of-others`, `-runs-ask-the-act`, `-made-lines-unseen`; the moved ones of BATCH-250A, READ-SCOPE-1, COMPANY-RULES-1, SANDBOXED-LOGIC-1 and -2. Under 10: `company-query-robot-answered` (a second kill is declared).
No control went: `ci-speed-3-guard-integration` (CI-SPEED-3) stands on another line of the same test.

## Gates in the lane
On `47f5537ca` (batch 283 at `3f1957ef6` in it): type check, both halves, 0; production build 0; `regen-shared --check` current; expected-red validate OK, 8,590 entries in 703 manifests; architecture suite, all files, green but for the six this machine cannot pass (below); schema snapshot written anew at 394 migrations, no difference; page budget (SPEED-1) green, no ceiling moved.
Before it, on the joined trees since `aa3f578ec`: all unit, compiler, walkthrough and integration files (672), `compile-perf-combined` with them (318 s); browser `drawing`, `customize-inspection`, `message-catalog`, and on the tree with main the Customize journeys, rules and formulas (11 of 13 tests; two rules tests did not run). The files a later fix or merge touched ran again after it.
PostgreSQL, about 60 files: every one of the three lanes and of the notes, `role-reads`, `role-reads-approvals`, `standing-authority`, `application-grants`, `first-page`, `source-lists`, `record-parts-rows`, `general-blocks-together-clicks`, `step-buttons-clicks`, `customer-link-days`, `made-unit-clicks`, `written-at-apply-upgrade`, `staff-workflow-decision`; new: `company-code-together-clicks` (all by clicking, 6 steps), `workflow-query-told`, `workflow-words-kept`.
Above 70 % of their own limit, here and under load, GitHub is about twice as fast: `workflow-proposals-design` 798 of 900 s, `company-code-together-clicks` 975 and `workflow-company-query` 968 and `workflow-query-told` 933 of 1,200 s.
Time on GitHub, by its own seconds: nine unit parts, about 2,100 s of files each, three at a time: 700 of 1,500 s, 47 %. 843 shards in four matrix jobs, none above 250. The longest shard of this batch: 600 s estimated, of 1,800. No limit was raised and no test weakened.

## Not verified, and open
- A list over a source has no buttons on its rows yet; its rows open the record.
- What a source rests on is worked out by today's code when a release is loaded, resting only at a compile: after a new version of ours in which a source grows, a workflow runs on until the company's next release. Its reads still ask the robot and the approver for everything, and its words the reader (F10). The same code works out what an older run's read rested on: were we to let a source rest on less, old words would be judged by the less (F12).
- A field or a list that is gone since closes the words of older runs for everybody, also the owner.
- A role kept to its own records and a workflow that names the same type directly still exclude each other, as before this batch.
- What the workflow's robot and its approver may read is given by whoever runs the platform; no page of Customize does it.
- The browser tests ran on this machine's Chromium, not the pinned one; `message-catalog` "the slot renderer" is red on it alone (that browser asks the test's own server for `/favicon.ico`).
- `dependency-boundaries` 17 to 19 need Docker; `repository-hygiene` 10 and `test-lock-observability` 8 and 20 fail for the root user of this machine.
- The owner's answer on runs that are open when a design changes (they stop, as today).
