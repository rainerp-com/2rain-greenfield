# WORKFLOW-ACTIONS-1 — one generic automation rule: a trigger, then ordered published operations

Status: STOP (review fixes done and gates green in lane; the owner cannot yet author and run a rule end to end in PostgreSQL: that needs a migration, one-transaction dispatch and an independent approver on the owner path, F1-F5)
CI tier: pending full
Base `3071170a5` (claude/batch-240) + merge of origin/packet/DOCUMENT-FROM-SOURCE-1 (`5b2207c`) · no migration, no rung, no grant, no new AI exception · Critical paths touched: none.

## What exists, what is missing, this slice
- Exists (code): the rule shape, compiler and loop check (`packages/customization/src/automation-rule.ts`); the runner over ports (`packages/runtime/src/automation-rule-runner.ts`); proven on two hand-built catalogs (service desk, hire desk) with in-memory transactional ports. Nothing outside the unit test imports them yet.
- This round: every silent defect of review REVISE 241a878b fixed with a test and a red control; the announced issues fixed; the loop check reads capability creations from the release (`automationCapabilityInserts` over canonical-model `capabilityInserts`).
- Missing (STOP list (a)/(d)), each needing an owner call before a lane builds it:
  - F1: `automationRules` as a v6 release member (a canonical language change and a reader rung), plus `saveAutomationRule` in CUSTOMIZATION_PATCH_KINDS, apply, render, upgrade replay, `DRAFTER_KINDS` (no exception), the AI-COVERAGE row and a form in `customize-screen.ts`.
  - F2: durable runs need migration 0184 (Critical): run, decision and audit tables with UNIQUE(rule_id, event_id). An atomic rule needs several gateway dispatches in ONE transaction. Today `PostgresModuleRuntimeInterpreter` opens a transaction for every execute (`withTrustedRequestTransaction`), so this needs a runtime change.
  - F3: trigger feeds. Transition and creation can use `record_creation_occurrences`, the date trigger `workflow_date_registrations`, the condition trigger `workflow_condition_states`. Today each of these is claimed once per occurrence, by code workflows. No feed exists yet for a field change: it would read `trust_business_change_documents`, carrying `chainDepth`.
  - F4: independent approval. The owner Customize path approves as a configured service identity (`customization-service.ts` `approve`). An author ≠ approver check exists only on the staff decision path (0055/0092 `staff_release_target`).
  - F5: a decision inbox and a "service role assignment" store. Neither exists; the runner's `serviceRolePrincipal` port is the only consumer.

## Review items → what changed
1. Interrupted run lost → `start` resumes a RUNNING run (`resumed`). A non-refusal error is recorded FAILED `infrastructure: …` in its own unit and rethrown. `retry` also resumes a RUNNING run.
2. Capability ops invisible to the loop check → an effect kind `unknown` fires every trigger. Capability creations come from `capabilityInserts` (docgen: target and lines). A transition writes its input fields. Run-time backstop: `chainDepth` on the occurrence and on every dispatch, refused past `AUTOMATION_MAX_CHAIN_DEPTH` (8), with an audit row.
3. Unit/currency ignored → catalog fields and inputs carry `scale`, `baseUnit` and currency (fixed or stored). Mapping uses docgen's pair rules (`automationValuePairProblem`). A field's bare decimal no longer widens into a quantity or amount that has a unit. Literals: decimals are strings and a JS number must be a safe integer; date, time, record-ID and choice formats are checked at compile time.
4. Started rule lost / silent refusal → the child run is inserted in the starting step's unit, keyed `(rule, parentRun:step)`, and inherits the starter's principal. A refused start fails the step on the record.
5. Snapshot inputs → each unit re-reads the triggering record as the run's principal (`readRecord`). If the record is gone, the step fails with `record-not-found`.
6. Uniqueness unstated → the `AutomationUnit` contract says `insertRun` raises `AutomationRunConflict`, and `start` treats a conflict as a replay. The memory port enforces this; there are blind-race and `Promise.all` tests.
7. Decision outside the unit → the run read, `holdsRole` (moved onto the unit) and the checks all happen inside the deciding unit.
8. Refused starts unaudited → one `startRefused` entry per (rule, event), with `runId` null.
- Announced: `cancel(runId, by)` works after a rule change. An empty value for an optional input is omitted. Text literals are checked at compile time. The preview says a later declined decision keeps earlier steps. No one decides their own approval (decider ≠ principal or causer). Correction: four existing workflow trigger members are reused; `engineFactChanged` is not offered.

## Controls (`test/evidence/workflow-actions-1.expected-red.json`, 16 entries, all red)
Kept: step-without-actor-permission, atomic-partial-result, rule-loop-accepted (now also kills review 2). Re-pointed: date-trigger-twice now mutates the stored occurrence key, because the old lookup mutation is caught by the new unique insert. New: interrupted-run-lost, infrastructure-failure-unrecorded, capability-effects-unknown-ignored, docgen-creations-ignored, chain-unbounded, unit-mismatch-accepted, started-rule-lost, refused-start-silent, stale-trigger-snapshot, concurrent-delivery-twice, own-approval, refused-start-unaudited. All are evidence about the runner and compiler over fake ports, not about PostgreSQL.

## Gates (local, Node 22.23.5)
- Typecheck (NODE_OPTIONS=--max-old-space-size=5120): 0 errors. eslint and prettier are clean on the touched files.
- `test/unit/automation-rules.test.ts`: 21/21 pass. The merged docgen unit tests (document-from-source, customize-forms, docgen-customize, sales-definition): 84/84 pass.
- `expected-red.mjs run` on this manifest: 16/16 reproduced and restored. `validate`: OK (3898 entries, 337 manifests). `regen-shared --check`: current.
- Architecture: purity, hermeticity, sandbox boundary, state writers, creation writers and hygiene pass 32/33. The one red (`matrix lock and legacy-process waits fail busy`) fails on the base in this sandbox too.
- No PostgreSQL test was added or touched. Full CI was not run.

## Test it yourself
1. `node --import tsx --test test/unit/automation-rules.test.ts` → 21 pass. The `review N:` names map to the items above.
2. `node test/helpers/expected-red.mjs run --manifest test/evidence/workflow-actions-1.expected-red.json` → 16 reds, restored.
3. Read review 1: the process dies after the run is stored, and redelivery completes the three steps exactly once.

## Decisions
- A started rule inherits its starter's principal, which is stored on the run and never re-resolved (review option 4b).
- An error seen after a step committed is recorded as FAILED, and `retry` continues from the committed `nextStep`.
- `cancel` is open to the run's principal, the person who caused it, or a holder of its service role. Owner-wide cancel is follow-up F5.
- The record-claim head is the last code commit. The record commit after it touches only this file.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"WORKFLOW-ACTIONS-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"682174b3c5d7f328f8cea4c0caac903a5ea7bd7f","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/customize-screen.ts","docs/execution/packets/DOCUMENT-FROM-SOURCE-1.md","docs/execution/packets/WORKFLOW-ACTIONS-1.md","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/automation-rule.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/domain/src/sales/definition.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/runtime/src/automation-rule-runner.ts","test/architecture/repository-hygiene.test.ts","test/evidence/DOCUMENT-FROM-SOURCE-1.expected-red.json","test/evidence/workflow-actions-1.expected-red.json","test/helpers/document-from-source-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/document-from-source.test.ts","test/unit/automation-rules.test.ts","test/unit/customize-forms.test.ts","test/unit/docgen-customize.test.ts","test/unit/document-from-source.test.ts","test/unit/sales-definition.test.ts"],"symbols":[{"path":"packages/customization/src/automation-rule.ts","name":"compileAutomationRules"},{"path":"packages/customization/src/automation-rule.ts","name":"automationValuePairProblem"},{"path":"packages/customization/src/automation-rule.ts","name":"automationCapabilityInserts"},{"path":"packages/runtime/src/automation-rule-runner.ts","name":"AutomationRuleRunner"},{"path":"packages/runtime/src/automation-rule-runner.ts","name":"automationCatalogOperations"}]}
```
