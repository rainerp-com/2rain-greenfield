# WORKFLOW-ACTIONS-1 — one generic automation rule: a trigger, then ordered published operations

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base `3071170a5` (claude/batch-240) · Critical paths touched: none · no migration, no rung, no grant, no new AI exception · stops: none.

## Inventory (what exists, what is missing, this slice, follow-ups)
- Exists: code-body workflows (`canonical-model/src/schemas.ts` WorkflowDefinitionSchema: trigger + bodyDigest + granted operations), run in QuickJS with a journal, receipts and pending approvals (`postgres-provider/src/workflow-execution.ts`, `workflow-gateway.ts`).
- Exists: five trigger members: record created, record transitioned, engine fact, date relative to a field (`scheduledOnField`), condition turning true; linked steps (`addLinkedStep`, one atomic step on a linked record); move guards (`guardMove`).
- Missing: a rule an owner configures without code; an action list chosen from published operations with input mapping; atomic vs step-by-step choice; authority of the person who caused the trigger (workflows run as an automation principal intersected with the approving human); a compile-time loop check across rules.
- This slice: rule shape + catalog-checked compiler with loop refusal (`packages/customization/src/automation-rule.ts`); a runner with authority, replay, atomic/step, approval and audit rules over ports (`packages/runtime/src/automation-rule-runner.ts`); the catalog reader over registered operation definitions; two unrelated apps in unit tests.
- Follow-ups (listed, not built): (F1) persist `saveAutomationRule` as a release member and add it to CUSTOMIZATION_PATCH_KINDS, apply, render and upgrade replay; (F2) the PostgreSQL ports: units as transactions, `dispatch` through SemanticOperationGateway with the trigger person's TrustedRequestContext, run, decision and audit tables (a migration), trigger feeds from the existing occurrence and schedule tables; (F3) the Customize screen form; (F4) register the kind in `ai-draft-kinds.ts` with `automationRuleDrafterJsonSchema()`; (F5) a decision inbox entry for pending role decisions.

## Claims
1. One rule shape: trigger (step entered, record created, field changed, date relative to a date field, condition true, started by another rule; the five existing members reused unchanged) → 1-16 ordered actions (any published operation, set a field, ask a role to decide, start another rule), each input mapped from the triggering record, an earlier step's result or a value.
2. Compile refuses in one sentence each: unknown or retired operation, unknown or missing input, wrong value type, a step reading a later step, unknown field, state or role, set a field without exactly one update operation, an approval inside an atomic unit that is not its first step, an unknown or non-startable rule.
3. Authority: a person-caused trigger runs as that person; only a date trigger runs as a service role, and only one the owner explicitly assigned (unassigned → refused). A service role on a person-caused trigger is refused at compile time and at start, so no person can start a run with more authority than their own.
4. Every operation step is authorized for the run's principal before dispatch; a refused step fails the run (atomic: nothing kept).
5. One run per (rule, occurrence): a trigger delivered twice runs once; each step dispatches with a key derived from (rule, occurrence, step), so a retry replays the operation's receipt.
6. Atomic: every operation step up to the next approval runs in one unit; a failing step aborts it and the failure is recorded on its own. Step by step: each step commits with its progress; `retry` resumes at the failed step.
7. Approval: a pending decision for a role; only a holder decides; the decider is recorded; declined stops the run.
8. Loops (A triggers B triggers A, or a rule starting itself) are refused at compile time with the path.
9. Every start, step, refusal, decision, retry and completion is an audit entry on the triggering record.
10. The form and the drafter produce the same `saveAutomationRule` object from one schema; the drafter's JSON schema is generated from it.

## Controls (`test/evidence/workflow-actions-1.expected-red.json`)
| Entry | Claim | Mutation → red |
|---|---|---|
| automation-step-without-actor-permission | 4 | skip the authorize check → `ran without the permission` |
| automation-date-trigger-twice | 5 | drop the occurrence lookup → `date trigger fired twice`, `occurrence ran twice` |
| automation-rule-loop-accepted | 8 | skip the loop check → `rule loop accepted` |
| automation-atomic-partial-result | 6 | run atomic rules step by step → `atomic rule left a partial result` (2 tests) |

## Gates (local, Node 22.23.5)
- typecheck (NODE_OPTIONS=--max-old-space-size=5120): 0 errors. eslint and prettier on the 4 touched source and test files: clean.
- `test/unit/automation-rules.test.ts`: 11/11 pass. expected-red: 4/4 reproduced and restored (6 kills); `expected-red.mjs validate`: OK (3882 entries, 336 manifests).
- `node scripts/regen-shared.mjs --check`: current. `repository-hygiene` + `expected-red-live-target`: 25/26; the one red (`matrix lock and legacy-process waits fail busy at their bounded deadline`) also fails on the base commit in this sandbox.
- Architecture: canonical-contracts-purity 5/5, compiler-hermeticity 2/2, customization-sandbox-boundary 1/1, record-state-writers 10/10, record-creation-writers 2/2. In dependency-boundaries, the repository boundary check (test 1) and tests 2-10 pass. Tests 11-12, the Docker leak harness, fail with no Docker in this sandbox.
- No PostgreSQL test added or touched. Full CI not run (rides the orchestrator batch).

## Test it yourself
1. `node --import tsx --test test/unit/automation-rules.test.ts` → 11 pass. The test names read as the claims.
2. The service desk rule: when a Job is approved, reserve parts, order missing parts and assign a technician as one unit. If the order step is refused, no reservation is kept and the run shows FAILED at `order`.
3. Remove the clerk's permission for "Assign a technician". The same rule fails at `assign` and applies nothing. The owner's run completes and every operation is recorded as the owner's.
4. The hire desk rule waits for a Manager. A clerk's decision is refused. The manager's approval is recorded, the invoice is raised, a refused stamp step is retried and the invoice is not raised twice.
5. `node test/helpers/expected-red.mjs run automation-rule-loop-accepted` → the loop control turns red and is restored.

## Decisions
- New authoring shape in customization (not a canonical member yet): no language or reader-rung change in this slice. Persistence is F1.
- Runner in `packages/runtime` behind ports, so the PostgreSQL binding (F2) reuses the semantic operation gateway and grants, which do not change.
- "Set a field" resolves to the type's single published update operation that takes only the record and that field. It is never a direct write.
- A text value in a mapping may stand for a date, choice or record ID. The operation's own input contract validates it when the step runs.
- Loop edges are conservative: a condition trigger links to any create or transition on its type, and to updates of fields it names.
- `fieldChanged` and `ruleStarted` are rule-level triggers only until F1/F2 add their feeds.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"WORKFLOW-ACTIONS-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"9e3e40f6180fbc739fe0ec2073ce5f575f4f68d9","changedPaths":["package.json","packages/customization/src/automation-rule.ts","packages/runtime/src/automation-rule-runner.ts","test/architecture/repository-hygiene.test.ts","test/evidence/workflow-actions-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/automation-rules.test.ts"],"symbols":[{"path":"packages/customization/src/automation-rule.ts","name":"compileAutomationRules"},{"path":"packages/customization/src/automation-rule.ts","name":"automationRuleLoops"},{"path":"packages/runtime/src/automation-rule-runner.ts","name":"AutomationRuleRunner"},{"path":"packages/runtime/src/automation-rule-runner.ts","name":"automationCatalogOperations"}]}
```
