# G13 final check of fix round 3 (Codex gpt-6.2-astra, read-only, tip 62e2aeabe)

FIX

- **B3 remains open in the terminal agent.** On the same tenant and release as a server that narrows visit reads, the CLI opens a separate runtime that states `none`. A manager with the required grants can approve a work-order create with hour limit `0`. The rule passes on zero recent hours where serving returns `MODULE_VALIDATION_OPERAND_UNREADABLE`. `apps/api/src/agent-cli.ts:89` · `packages/postgres-provider/src/serving-gateways.ts:145`
- Serving and its in-process agent share the configured narrowing. The workflow worker leaves narrowing unstated, so its rule read fails closed. The test helper that explicitly states `none` is local to the test. `packages/postgres-provider/src/workflow-worker.ts:33` · `test/postgres/filtered-aggregates.test.ts:557`
- **The new B3 test fails before reaching the rule.** It invokes `WORKFLOW` without a `workflowRunId`. The fence raises `WORKFLOW_RUN_NOT_RUNNABLE` before either narrowing case can establish its expected result. `test/postgres/filtered-aggregates.test.ts:607` · `packages/postgres-provider/src/module-runtime-interpreter.ts:3451`
- **B6 is closed.** The binder follows reverse relations of every ownership kind to a fixed point. Moving amendments to Catalog still leaves their count refused. `packages/canonical-model/src/filtered-aggregates.ts:212`
- **N, pre-existing verifier exception.** `verificationSentinel` authorizes the aggregate before checking narrowing, so a satisfying create witness can pass on zero with the hook unstated. `packages/postgres-provider/src/release-verification-service.ts:427` · `packages/postgres-provider/src/module-runtime-interpreter.ts:1541`

## LEAD-C ruling (2026-11-29): round 4, two items, no new mechanism
- Narrowing default: when the composition is given no narrowing configuration, it leaves the narrowing UNSTATED (fail closed); it never states "none" by default. "none" is stated only when the deployment configuration explicitly says there is no narrowing. Then the terminal agent can never state "none" on a deployment the server narrows.
- Test validity: the new B3 test must reach the rule. Use a real runnable workflow run (or the dispatch path with a valid workflowRunId), and assert the EXACT code: MODULE_VALIDATION_OPERAND_UNREADABLE under narrowing, success under a stated none. A test that passes on WORKFLOW_RUN_NOT_RUNNABLE certifies nothing.
