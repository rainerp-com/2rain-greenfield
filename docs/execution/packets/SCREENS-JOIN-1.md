# SCREENS-JOIN-1 — the screens upgrade on the code of batch 283

Status: BUILT (gates green in lane; the full run is GitHub's)
CI tier: pull request
Branch `packet/SCREENS-JOIN-1` from `packet/SCREENS-UPGRADE-1` ec1bd8592; `packet/BATCH-283` d11d42a25 (`f892124e8`), b3fdd18bc (`ca247a1a5`), 3f1957ef6 (`516eac5b4`), 229fb6a5a (tests only) and, by the orchestrator, 14abdf95c with CI-ONCE-2 (`e37a436c1`) merged. No new feature, no migration, no new right.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** The blocks of the two branches: looks and rules, form layouts, lists, reports, timelines, boards. Yes, on any record type; the tests stand on "Kiln load", "Mooring" and "Berth", which the code never names.

## Where this stands
Accepted at `b4c58c484` (fourth read); the join and the two filed points were read at `a092315f5`. `packet/BATCH-283` is merged at `14abdf95c`. Left: `origin/main` once more when batch 283 is on it, the lists by the scripts. At 18:45Z it is not: run 52342550661 ended at 17:56Z with one red, "Customization browser runner" (a going live waited longer than its 180 s at `customize-journey-screens:143`), and nobody has repeated it; the same journey is green on this tree.

## The join
- 32 files clashed; both sides are kept. The readers of the upgrade are 277 to 282, in the order timeline, bar, chart grid, company look, waiting fields, page look.
- A company's button that starts an engine's act is drawn by `rowButtonsHtml`, beside lines and beside the rows of a part: what fits is in sight, the rest in the row's one "…". The rows of a part have one column "Actions" instead of one for each button. On its page such a button can be coloured, greyed out, named in a drop-down and moved; on rows it stands by its own place.
- The company's look of a page holds on a page with parts too.
- `change-kinds.json` gained `declareCompanyLook` alone. The golden pages moved by the style sheet's name, the light-or-dark choice and the mark on a zero count; nothing else. Of the company-rule pins only the four of the assistant's words moved.

- The second merge (`b3fdd18bc`), by hand: `package.json` (batch 283's side, the lint line of this branch, the rest derived again), `test/fixtures/company-rule-pins.json` (this branch's three pins of words; "targets" taken again, for batch 283's `ledgerFile` names its record now and this branch has its own words), `surface-runtime.ts` ("Show prices" keeps the general cure of the style sheet; batch 283's paragraph around it is not needed: `pause-rent-clicks` 5 of 5). Nothing else clashed; no migration of this branch.

- The third merge (`3f1957ef6`), by hand: `package.json` (batch 283's side, the lint line of this branch) and `test/helpers/reachability-producers.ts` (batch 283's side); the scripts placed this branch's files again and no file is lost.

## One language of conditions
- A rule of a page or list and a form field that waits for an answer hold a condition of `condition.ts`: judged by `conditionTruth`, checked by `conditionProblem`, asked for in the rows of a saved view (`customize-condition.ts`), and drafted by the assistant as the same node.
- The first writing of a waiting field (`on`, `values`) is still read and goes live with its own digest. The stored form of a colour rule was a part of the language already: no byte changes.
- One form for the page and one for each line table, so a rule of a line cannot be given a value of the record.
- Decision — a look cannot go by today: a page is drawn without the company's day. It is refused in words. A follow-up, not an accident.
- Decision — a waiting field follows one or several answers of one other field, the only thing a form can follow while somebody fills it in; every other condition is refused in words.

## The code review (REVISE at ec1bd8592), answered
- **A, blocking.** `refusedForm` draws every refused form (blank required field, date and time, a rule): the record in the address, the update operation, the revision that was posted. A change made meanwhile is said on the page and refused at the next save. A typed row keeps its way back, also for Cancel. `refused-edit-keeps-record`: through the form's own `action`, spaces and a rule, from the form and from a row, a second person in between; three records before, three after.
- **B.** An address goes only when all of it was emptied; with parts left its one line is made of them.
- **C.** 2: an emptied required number, day or choice is named. 3: the typed row is posted for real, stale too. 4: if a day of the record is greyed out a bar proposes nothing and says so. 9: "which is archived".

## The second read (REVISE at 67a2dd90d), answered
- **A2.** An edit refused as agreed, or by a rule of a linked record, goes through `refusedForm` too (`refused-edit-agreed`, form and row). A step or a board move stays on the page where it was pressed.
- **A3.** "Back" after a refused edit leads to the edit form of that record.
- What an update gets at every way out: a blank required field, an unread address, date and time, a company's rule, `moveRefusalOf`: the same form again. A frozen value, a posting rule and every other worded refusal, a rule the press itself broke, a change made meanwhile: a page with the sentence and "Back" to the record's form. No right, or a code without words: the general page, with no form and no link. Approval, linked steps, issue, review and board are ways of an action, never of an update.
- An address of spaces is refused at its field, with what was typed. A Gantt whose last row was archived starts again. Without the "waits for" link the bars stand and say no more: it is asked by itself.

## The third read (REVISE at 8abec6a52), answered
- **A4.** The form of a type with lines is the line editor, which cannot show a row typed in a list. A refused edit of such a type gets a plain page: the sentence, naming the field where there is one, what was typed, and "Back" to the posted list, or to the record's edit form where there was none (`refused-edit-agreed`: agreed work, a blank name, a stale revision; amounts and number of records unchanged).
- **A5.** "Cancel" on the page of what an edit also changes, and "Try again" when the app went live meanwhile, lead to the edit of that record (`surface-data-binding`, `app-being-updated`).
- **A6.** Three controls of `UI-CUSTOM-1-s1.expected-red.json` went, for the code they broke is gone: `presentation-edit-in-place`, `presentation-diff-condition`, `presentation-redraft-after-remove`. `bs1-lock-page-only` of BOOKED-STAGES-1 was given the new wording of the line it breaks. New: `sj1-waits-for-asked-by-itself`, `sj1-withheld-is-not-empty`.

## The fourth read (ACCEPT at b4c58c484), its filed points
1, cured: the page that says a record was changed meanwhile says what was typed too. 2, cured: only fields of the form are named there, whatever a request posts. Both in `refused-edit-agreed`. 3, open: a company's rule on an optional text that is empty says "Enter a value for ..." and not its own sentence. 4, open: after "Back" the row shows the stored values, and what was typed is typed once more.

## Small faults
Reports name the company, not its code. Figures of charts and report tables have thousands separators. Gantt rows stand in the order of their own list, over pages too; a list without one: by name. A field kept back from a person gives no order. The separate process that checks a change (compile, workflow, calculation): one that never comes up is stopped after a third of its limit and started once more, with the whole limit; before, a person waited 90 s and read a refusal (batch 283's run 52342550661). Its limits, rights and environment are as they were.

## Rights
`screens-keep-back`: one person reads moorings and not berths. A chart says "Restricted", a grouped table says that berths are not shown, a Gantt says it is not available, a board card names none; no page holds a name or an ID of a berth.

## Point 74(d) of batch 283
"Show prices" stood in one of twelve narrow columns, so its words lay over the buttons beside it (`pause-rent-clicks` 5 of 5; nothing lies over anything in light, dark, 1366 and 390 wide). What stands between the slots of a page has a row of its own now, on every record page.

## Filed (one line each)
- Review 5, 6, 7, 8, 10, 11, 12: as the review words them. Of 11, the Gantt's row order adds one window over the type of the rows. The approver's text words a colour rule by `describeCondition` still, not by `conditionWords`.
- A list grouped by a name that was later kept back from the person is refused until the grouping is taken off; the browser may remember it.
- Third read 3, older: the line editor says agreed work in general words. 4, older: a Gantt bar of a type with lines opens the editor without the dates it was moved to. 6: "This is no address yet" could name its field.
- The general blocks' list (`general-blocks.baseline.json`) gained ten addresses of the list, timeline and look blocks and the kind `declareCompanyLook`, under `general`.

## Test it yourself
1. A list, "Edit rows": type only spaces in a required text and save: the same record comes back, naming the field. Correct it and save: you are back in the list, and nothing is there twice.
2. Customize, "Looks and rules", "Choose its looks": say when in the rows you know from a saved view.
3. A type with lines, "Edit rows" in its list, on an agreed record: the page says it stays as agreed, what you typed, and "Back" leads to the row.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- On `a092315f5`, the joined tree: all 716 unit, compiler, integration and architecture files ran (`language-conformance-ledger` alone, 24 of 24). Red: `dependency-boundaries` (3 cases) and `repository-hygiene` (1) ask a real `docker ps`, `test-lock-observability` (2) a user that is not root; the same as in batch 282. `performance-budget` refuses to measure on a busy machine: 7 of 7, three times, on a quiet one. `step-catalog` is green now.
- Types in both halves, eslint, format, production build, `check:app-release`, `check:demo-release`, `check:boundaries`, `check:expected-red` (8,538), `regen-shared --check`, names against b3fdd18bc: green. `preflight` on `ba39a2b42`: green but for `general-block`, which compares with main and names batch 283's own words, and the two cases of `test-lock-observability` above. The roll-up of language coverage and reachability over a full run is GitHub's.
- Browser files of the upgrade on `b4c58c484`: `dispatch-day`, `look`, `surface-data-binding`, `ui-alignment`, green. On `e37a436c1`: all 45 journeys of the composed application and of Customize, with `stage-total` and `order-pricing`, green.
- PostgreSQL, 59 files: the lane's own three, lists, boards, charts, timelines and parts, and every file of batch 283 with "clicks" in its name. Three were red and are cured in `1e1aff102` and after: two buttons of Customize were both called "Choose page" (the one under "Looks and rules" says "Choose its looks" now), and `step-buttons-clicks` and `record-parts-made-up` open the row's "…" before they press a button that no longer fits beside the others.
- Controls, red and restored in the sandbox: `sj1-waits-for-asked-by-itself`, `sj1-withheld-is-not-empty`, `presentation-withheld-operand`, `bs1-lock-page-only`.
- Not verified: GitHub's full run and the other PostgreSQL files. No test holds that a field kept back gives no order to Gantt rows.
- On the third merge `516eac5b4`: types, eslint, format, production build, `regen-shared --check`, all 52 architecture files (the same six cases red as above), `customization-upgrade` 145 of 145, `customer-link-days` 10 of 10, `made-unit-clicks`, `unit-parts` green.

## Times of the long jobs (GitHub, run 52304295097, batch 283 without this branch)
- Unit parts 1 to 9: 1045, 1150, 1134, 941, 909, 584, 927, 793, 1047 of 1500 s; the scripts pack them now at about 2,075 s of file time each, 68 files at most. Unit walkthroughs 1173 of 1500, and 1422 in the next run: batch 283 has given the upgrade replays a job of their own since. Long architecture tests 1184 of 2100. Shard 610: 1499 of 1800 (83 percent), the longest.
- One job was over 85 percent: "Browser runner", 1066 of 1200 s (89). `stage-total.spec.ts` (210 s of file time) moved to "Surfaces browser runner" (685 of 1200): by its share about 930 and 825 s, 78 and 69 percent; on the slower run 52316942180 (1076 and 880 s) about 81 and 82. Every spec is in one job still (`test-reachability` asks it).
- That run has one red, shard 593, by chance: `result-report` looks for the digits 333 in a page, and the page was read at 14:01:54.300333. No amount of another company is in it. Batch 283 cured it (`d941fb5b0`).
