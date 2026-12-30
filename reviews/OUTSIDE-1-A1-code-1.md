Verdict: REVISE
1674b1d40a012935561970fd4237cda8f50b4246

Read with git only, against main f8fca1f721. Nothing was run. Three musts; each is small. The core (one reader, unknown is asked, judged under the row's lock after the action has written, asked again at the end of the act) holds on reading.

## Musts

### 1. "Nobody is clocked in", asked only of some, switches the built-in clock check off for all the others
`packages/postgres-provider/src/record-finish.ts:477-481` (not touched by the branch).

A finishing action is refused by itself while somebody is clocked in. That built-in check steps aside when the action carries the owner's own `clocksStopped` rule, because that rule then asks the same. The test looks only at `kind` and `otherwise`, not at `askedWhen`. So where the rule is left out, nobody asks.

Case: Finish on a job, "refused until nobody is clocked in", asked only when Total is more than CAD 1,000. A job of CAD 500, Ann clocked in since 08:00.
- Without any rule: Finish is refused, somebody is still clocked in.
- With this rule: it is not asked (500 is under 1,000), and the built-in check gives way to it. The job is finished and Ann's clock runs on, on a finished job. An owner who adds a rule gets less than one who added none.

Cure: `&& one.askedWhen === undefined` in that test (the built-in check then also asks where the rule does; it refuses the same). One PostgreSQL case with the figures above, beside the unconditional case in `test/unit/record-finish-lists.test.ts:236-242`, and one control.

### 2. A wider rule of some records silently replaces the older rule of all records
`packages/customization/src/guard-move.ts:1405-1419` (`addMoveCondition`), reached from `applyGuardMove` (733-790); the approver's lines at 1771-1782.

"Nothing has it" (`notBooked` with `nobodyHas`) takes the place of an older "not booked" on the same action. That was right while both were asked of every record. With `askedWhen` on the new one, the older one is gone also for the records the new one leaves out.

Case: Sell on a machine is refused while it is booked, for every machine. The owner adds "nothing has it, asked only when Worth is more than CAD 50,000". A machine of CAD 20,000 with a confirmed booking for 5 to 9 January: refused before, now sold without a word. The approver does not read it either: "Until now it was asked of every record" is found by the same rule without `askedWhen` (`asIt`), and `notBooked` with `nobodyHas` is another rule than `notBooked` without. The record says "The approver reads what it was and what it is": not here.

Cure: do not replace when the new one carries `askedWhen`; let both stand (the older of all, the wider of some). If two `notBooked` cannot stand on one action, refuse in words: "This action already asks this of every record. Take that off first." One test, one control.

### 3. Inside a set of changes it is open in the database, and in the program's own lock
Order, point 5: closed alone AND in a set, in the program AND in the database. Two of the four are missing:
- database: `db/migrations/0420_asked_when_closed.sql:149` adds the row to `staff_member_closed_part` only. A set is judged by `staff_change_admitted` (0289:46) through `staff_part_waits` and `staff_form_set_member` (0348:1313), which does not ask `staff_member_closed_part`;
- program: `onNoForm`, `packages/postgres-provider/src/staff-review-kinds.ts:619`, has no branch for `guardMove`.

Case: `{"kind":"changeSet","patches":[{"kind":"guardMove","entity":...,"action":"Hand over","requires":{"kind":"signed","field":...},"askedWhen":{... Total more than CAD 1,000 ...}},{"kind":"addField",...}]}`. `staff_form_set_member` says yes (it looks at `requires.kind = 'signed'`), `staff_part_waits` says nothing, so the database admits it for a signed-in member with nothing opened, and `partWaits` says it does not wait. The signature is then left out below CAD 1,000. Today only the reader of the set stops it (`askedWhen: z.never()`, `guard-move.ts:241`). That is one lock where two are promised, and the record's line 10 ("in the worker and in the database ... a set of a ready form cannot hold it at all") is not true of the database.

A5's walker would NOT find this. `closed-in-sets.ts:18-20` (9fd1701639) builds every `guardMove` part as `requires: { kind: 'notBooked', ...part }`, with the words "What waits for a signature has room for nothing else". `askedWhen` stands beside `requires`, so now there is room, and the check stays green over the hole.

Cure:
- one line in `staff_part_waits`: any member of kind `guardMove` that carries `askedWhen` at any depth waits;
- one branch in `onNoForm`: `(one.kind === 'guardMove' && carries(one, 'askedWhen'))`;
- a test of the set above against both, and a control for each;
- when joined on A5: `holding('guardMove', 'askedWhen', ...)` must build `{ kind, requires: { kind: 'signed', field: 'x' }, askedWhen: ... }`;
- correct line 10 of the record.

## Shoulds

1. `packages/postgres-provider/src/billed-stands.ts:198-205` drops a wait that carries `askedWhen`. So what follows from it (the linked work may not be called off once billed) is lost for every record of that action, also those that were asked. Example: an order of CAD 5,000 was let on because its job was done, and it is billed; calling off the job is no longer refused. The record says it in passing. Say it in the sentence the approver reads, or keep it for the records that were asked.
2. Credit limit asked only above CAD 1,000: an order of CAD 500 goes on, but a later edit that raises it is held against the limit all the same (`credit-limit-kept.ts`). That is the safe side, but the rule's sentence should say so.
3. A second action into the same stage, added after the rule: the actions the rule stands on no longer match, so saying it again with a condition is not seen as the same rule. A condition is then refused with "already looks at this"; a guard on a linked record gets a second rule while the old one is still asked of all. Stricter, never looser, but not what was said. Refuse in words.
4. No test signs a paper with `askedWhen` (the record admits it), and none runs it by a workflow, by the clock or by many records at once. By reading they all pass one place (`prepareMutationOnClient` and `transitionRecordState`). One PostgreSQL case for the signature is worth having, since signing is why this piece is critical.
5. The page's hint before the press does not know a value the action itself will write. The press judges rightly; the hint may say less. Leave it to A2, but write it in the record.
6. No control stands on the database's lock (`aw-closed` covers the program's list only). Must 3 asks for one of the set; add one for the row alone.

## Read and found good

- One reader. Approvals, the action, the hand-over, warnings, the credit figures and the refusal in advance all go through the same offered values, the same reading and the same judgement. The move of APPROVAL-STEPS-1's reader changes no approval answer: same offered list and order, same compiled form, same reads, same "gone" and "failed". The wider options are off unless asked for; an approval still refuses a question about lines.
- An empty value, another currency, an archived or unreadable linked record, a missing row, an unknown day: asked. Only a plain "no" leaves it out. One line over the value among many asks, and one and the same line must meet all parts. A record without lines is plainly not asked; an archived line does not count.
- What the action or its own steps write: judged after the write, under the row's lock; what was left out is asked again at the end of the act, and a refusal there undoes everything. A change by somebody else meanwhile waits for the lock or fails on the revision.
- A `warn` on a credit limit or on paid bills cannot carry it. "Stays so afterwards" and "asked at each save" with it are refused in words.
- Older designs get no byte more. A design with `askedWhen`, or with more than four things on an action, declares the higher reader number, so an older program refuses it.
- Rights: a refusal says what is missing and tells no figure of the condition. The count in the draft ("Of the last 100 ...") is not told to signed-in staff. The records read are bound to the company.
- RULE ZERO: no type, field or trade is named in shipped code.
- Controls: all 9,023 entries in `test/evidence` that name a file and a text find that text exactly once at this SHA, the eight new ones included. The changed older ones only follow moved text or the newer migration.

## The owner's list

No table, role, login, grant or new function. One existing function restated (`staff_member_closed_part`, one more closed row); with must 3 a second one (`staff_part_waits`, one more closed line). Nothing opens.

## What I could not check

- I ran nothing: not that the tests pass, nor that each control reddens, or for its own reason.
- The figures of time and size in the record; the page by clicking.
- What a stored release with `askedWhen` does in the database's own verification; I read only the compiled form.
- Must 2: whether two `notBooked` rules on one action pass every later check if both stay. Hence the second cure.
- The joins below come from `git merge-tree` against each branch singly, not one on top of the other.

## For the joiner

Musts 1 to 3 come first. Then:

1. **Migration.** `0420` is taken on main (`0420_count_speed.sql`). A5 also brings a `0420_button_lists_closed.sql`. Batch 293 goes to 0425, 294 to 0433 and 295 to 0429 (294 and 295 overlap each other). Take the first free number, after A5's.
2. **`staff_member_closed_part` is a whole restatement in A1.** Never carry A1's text over: it would take away the rows of others. Write it again from the LAST text plus the one row `('guardMove','$.**.askedWhen')`. The last text is A5's on top of 294's `0432_files_made.sql` (which already follows `0428_bank_match_papers.sql` and `0429_bank_match_own_money.sql`). 293 and 295 do not restate it.
3. **`staff_part_waits`** (must 3) likewise from its last text: 0416, changed in place by 0419, by 294's `0429_bank_match_own_money.sql:447` and `0432_files_made.sql:357`, and by A5. The in-place changes check the text they find and stop if it is another one, so the order matters.
4. **A5's walker** (`closed-in-sets.ts`, `closed-parts-kept`, `closed-parts-in-sets`): the `guardMove` shape of must 3; `askedWhen` belongs neither in `OPEN_IN_A_SET` nor in `OPENS_BY_NAME`. Add its row wherever closed parts are listed per lane.
5. **Reader number.** A1's 309 is taken: on main by `MENU_COUNT_SURFACE_READER`, in A5 by `DOCGEN_LISTS_SURFACE_READER`; 293 uses to 312, 294 to 316, 295 to 314. Take the first free one after all of them, for `ASKED_WHEN_OPERATION_READER` (`asked-when-schema.ts:16`), and look for the number in tests and fixtures.
6. **PostgreSQL shards.** 878 to 880 are taken on main; 293 goes to 888, 294 and 295 to 891. Renumber in `package.json`, `.github/workflows/ci.yml` and `scripts/run-matrix.sh`.
7. **Conditions of batch 294** (the one conflict that needs thought). A1 moved the shapes from `move-condition.ts` to `move-condition-schema.ts`; 294 adds `bankMatched` and `unchangedFor` to the old place. Carry both into the new file, authored and compiled, each with A1's `askedWhen` part (`...asked`, `...compiledAsked`), and let their `compile` pass on what `whatItAsks` gives, not `{ ...c }`; otherwise the condition is lost or refused. `unchangedFor` may also stand on the act by which an engine issues a document (`STANDS_ON_ISSUE`): that path does not judge `askedWhen`. Either judge it there or refuse `askedWhen` there in words. It must never be dropped in silence.
8. **`MAX_MOVE_CONDITIONS`** is 4 in 294 and 295 and 12 here: keep 12, and the higher reader number above 4.
9. **Batch 295**: `move-conditions.ts` and `record-facts.ts` widen `CompiledMoveCondition` to `CompiledFact` and add `listEmpty`. They join by text, but A1 judges `askedWhen` before `unmetFacts`: look that a `CompiledFact` from the ready list does not come by that way without it. `customization-service.ts` conflicts by text.
10. **Reader of approvals**: A1 moved it from `approval-steps.ts` and `approval-steps-read.ts` to `record-known.ts` and `record-known-read.ts`. 293 to 295 do not change those two files; 294 changes `approval-amount.ts` and `move-approval-draft.ts`, so look once at their imports. Any new kind of `Condition` needs a branch for `someLine`.
11. **Controls that name the last migration of the closed parts.** A1 and A5 both repoint them, so nearly all conflict: BATCH-266, 268, 271, BILL-PRICE-1, BUDGET-CHARTS-1, BUTTON-ACTS-1, FACTS-OF-DATES-1, FEE-AT-28-1, GOING-OUT-1, JOB-GAPS-276, LINES-FOLLOW-1, MADE-PLAN-1, MOVE-IN-BOOKS-1, PAPER-NAMES-1, PAPERS-LINKED-1, PARTS-BY-SECTION-1, PRICE-LIST-ANY-1, RECORD-PARTS-1, REPORT-OPENS-1, SELL-HOME-1, SMALL-GAPS-275. Point them all, with A5's own and those of 294, to the last file. Moved by text in A1: BOOKING-EDGES-1, FACTS-1, X3-GUARDED-MOVES, X30-APPROVAL-BLOCK. Afterwards count every text once over the whole folder.
12. **Text conflicts, by `git merge-tree` with 1674b1d40a:**
    - main b8ffbb94cf: `ci.yml`, `package.json`, `test/fixtures/company-rule-pins.json`, `test/helpers/reachability-producers.ts`;
    - A5 (9fd1701639): `package.json`, `run-matrix.sh`, the pins, the producers, and the controls of point 11;
    - 293 (b43708edd1): the four of main, `run-matrix.sh`, `test/architecture/repository-hygiene.test.ts`;
    - 294 (5134fcf74d): those six, and `db/schema.snapshot.json`, `move-condition.ts`, `reader-rungs.ts`, `packages/compiler/src/projections.ts`, `test/helpers/staff-kind-fields.json`;
    - 295 (f4d19fcf52): the six of 293, and `customization-service.ts`.
13. **Make anew, never by hand:** `db/schema.snapshot.json`, the pins of `customerBWords`, `staff-kind-fields.json`, the release lineage. Keep the test lists of `package.json` in the order of the producers (`unit-10`).
14. **Join by text, look once:** `staff-review-kinds.ts` (A5 and A1 both add closed parts), `link-set-dependents.ts` and its test, `line-host.test.ts`, `patch.ts`, `render.ts`, `ai-draft.ts`, `module-runtime-interpreter.ts`.
