# ROLE-LINE-1 — a rule on a line reads the shared record the line links to by the tick that lets the role see it

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/ROLE-LINE-1` from `packet/BATCH-277` 13bc904ac; code final at cfbf32653. Critical: rights. Cures F1 of TASKS-REPAIR, F4 of TASKS-BOOKS and A of TASKS-MAKING. No migration, right, role, permission, account or tax rule. No question to the owner. **Joined in BATCH-281: no migration; batch 278 now asks its rules the same way, `rulesRead` is gone.**
Review (`claude/review-ROLE-LINE-1`, 7efcafeb0): **ACCEPT** at 96ed1e1c0, no new round; its one small commit is cfbf32653.

## Claims
1. **The unit of an item** is read for the rule of whoever may write the line, with or without the tick (ruling 1): 2 EA is saved, BOX and a quantity of 0 are refused with today's words.
2. **The tick lets a rule read** the linked item, contact or location: held in the company of the record that is written, and only a field the tick shows. A tick in company A reads nothing for a record of B, also where a role of B names the read of items. The value is read inside the write, for the one linked record.
3. **What the person may not see is not read:** no tick, a field the company added to items, a shared list no tick knows, a price that is withheld from them. The save is refused with: “This needs “Item name” of the linked “Product”, which you may not see. Nothing was saved. Ask somebody who may see it.” The words are the same whether what was typed is right or wrong. A value that could not be read never passes.
4. **Every door:** form (beside the field), edit, import, a button's lines, a linked step, an automation (its own role and its approver's), the assistant as the person.
5. **“Taken and still owed”** (ruling 2) is shown with the tick and says “Not shown to you.” without it. This held already; it is now tested by clicking. “Still to order” asks the same read of the item (read in the code, no test of its own).
6. **Ruling 3:** the clicked test uses a role published live and given by the owner's signed decision, which names one company.

## Found on the way, and cured
- Lines that a **button or a template** makes were judged with no reads at all, so even the owner was refused. They are judged by the reads of who presses. So are lines that follow their record, by hand or through a linked step, also for a rule that only a calculation brings in.
- A rule told a person a **price withheld from them** (one that starts from a cost): “saved” or “refused” gave it away.

## Decisions
- Hidden fields and own records (READ-SCOPE-1): Customize and the compiler refuse a rule that would read either, in both orders (tested), so the save has no second check for own records. Costs and withheld prices are checked in the save.
- A **move** that waits for a record of one company keeps the owner's own words (test X3 holds them); on a move the new sentence is for shared records only.
- An AI employee and work under a signed authority get no answer from a tick, as in the lists: refused, in these words.
- The code of the refusal stays `MODULE_VALIDATION_OPERAND_UNREADABLE`; the detail `notSeen` marks the new sentence.

## What changed
- `module-runtime-interpreter.ts`: `#ruleFieldsRead`, `#askRuleReads`, `#preparing`, `rulePathsOf`, `loadFormulaPaths`, `requireFormulaValidation`. `current-policy.ts`: one input kind, `linkedRuleReadPolicyInput`; it allows nothing by itself. `workflow-gateway.ts`: the tick of both sides, for that kind only.
- `shared-names.ts` (`isUnitOfItem`), `refusal-sentences.ts`, `plain-refusals.ts`, `validation-refusal.ts`, `opened-record-run.ts`; `page-labels.ts` is moved text of `pick-list-read.ts`. `item-flow.ts` is unchanged: its sentence is right for a wrong unit.

## For the join
- As the review lists. Above all LINK-SET-LATER-S3: keep `ASK_RULE_READS` with `#preparing`, drop its own `rulesRead`; the type checker does not show it.
- ROLE-PDF-1 and ONE-SHOP-ROLE-1 meet this only in `role-choices.ts`, untouched here: their ticks stay out of `SHARED_LISTS`. Shards 729 to 733 are provisional.

## Controls (`test/evidence/ROLE-LINE-1.expected-red.json`), all red and restored on cfbf32653
`role-line-not-seen-not-read`, `-tick-of-the-company`, `-only-shown-fields`, `-withheld-not-read`, `-approver-too`.
Older: `logic-block-site-rederive` follows the new text, red and restored; `hold-writers-linked-move-rederives` run again, red and restored. `workflow-revoked-automation-grant` follows the new text and names one kill fewer: “R3” survives its mutation on 13bc904ac too, because a second check refuses a revoked grant; red and restored on 96ed1e1c0. The test R3 stays.

## Gates (sandbox: PostgreSQL 16, en_US.UTF-8)
- On cfbf32653: typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (8080 entries): green.
- PostgreSQL on cfbf32653 (Node 22.24.0), 21 files green: `role-line` 10/10, `-clicks`, `-automation`, `-import`, `-linked-step` 1/1 each; `x3-guarded-moves` 9, `guard-move` 7, `g16-linked-reads` 6, `stock-finish` 3, `hold-writers` 9, `logic-block-rederive`, `-move`, `-record` 1 each, `held-session` 6, `docgen-raise` 27, `customization-formulas` 1, `linked-step-move` 14, `link-set-later` 17, `item-flow` 7, `pick-sheet` 15, `starting-values-rights` 2.
- Green before the last commit, not run again: `builtin-links-2` 6, `filtered-aggregates` 6, `docgen-bill` 21, `role-choices` 12, `-links` 7, `-stock` 10, `role-reads` 12, `role-shown-prices` 9, `pick-sheet-booked` 6, `record-import`, `line-fill`, `link-start-import`, `logic-block-template-lines` 1 each, `starting-values-links` 3, `current-policy` 2, `customization-validation-record-button` 2, `workflow-consumer` 24 (its control's unchanged run).
- Unit, compiler, integration and agent, one run while the last commits were made: 8214 of 8227, 3 skipped, 10 not ok (one is the parent of another). None is a fault of the product: 4 want Node 22.22.2, 2 met an unfinished tree, 4 are time limits on a busy machine. Each passes on cfbf32653 with Node 22.22.2, alone; the compile budget when the machine was idle.
- Architecture, all files, Node 22.22.2, on cfbf32653: 451 passed, 6 red, as before: they need Docker or a user who is not root. For the orchestrator: the three `matrix pre-lock guard` and `recent planted container` tests, `matrix lock and legacy-process waits fail busy`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.

## Filed
- A rule that compares with a **unique** field of the linked record (customer number, place code) cannot go live: the go-live check makes two examples with one value (`MODULE_UNIQUE_VIOLATION`).
- A total that a rule reads and the person may not (G13) still answers with the words of the rule.
- A role with neither the names nor the tick of the lists cannot open the form of an arrival at all; as before.
- A link set later to a shared record asks for the read of the whole list, not for the tick.

## Not verified
Hosted CI; the join with the neighbours; the assistant with a real model.

## Test it yourself
1. Give a colleague a role with Goods receipts and the tick Items; as them, add a line of 2 EA to an arrival: saved. Type BOX: “Enter a positive quantity in the selected item's base unit.”
2. Add a rule that compares a text with the item's name, take the tick away, and save such a record as them: the sentence of claim 3.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/role-line.test.ts` (about 3 minutes).
