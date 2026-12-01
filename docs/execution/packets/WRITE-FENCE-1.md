# WRITE-FENCE-1 · No business write commits under a release that is no longer live (X12-check B1)

Status: BUILT (pre-tenant). Branch `packet/WRITE-FENCE-1` on main `b3b23c0cc`. Critical paths include the posting kernel, trust, release verification, and migration `0111_business_write_fence.sql`.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46697125031
PR: #180 https://github.com/rainerp-com/2rain-greenfield/pull/180

## Claims

1. Fresh business writes hold the exact pointer, release and fence until commit. A release swap waits for the writer or the writer refuses with no committed business effect.
2. The shared fence works with the pilot runtime grants. Activation keeps its lock order and uses fresh READ COMMITTED evidence after waiting.
3. A lost acknowledgment resolves from the committed swap and verification receipts for the same generation.

## Decisions

- Ruled change of an existing refusal. A measured-entry writer that loses to a release swap returns `MODULE_WRITE_RELEASE_MOVED`. The UI asks the user to save again and the agent replans. A live write with a missing conversion returns `UNIT_CONVERSION_UNAVAILABLE`. The regression checks the same generation before and after and verifies that no record or receipt was saved.
- Custody takes the exact-generation fence through its trust binding. Measured entries check their policy epoch under that fence. Import locks its job scope through the same definer, and its child writes share the host transaction.
- Orchestrator-ruled budget change (A1). Confirm is pinned at 302 statements and 19 repeats for the fence's definer call in both transaction owners. Dedicated commit `f85d697fe`.
- On combine/DB-4, Prepare and Recover in `0117_hosted_card_collection.sql` also pass the issued generation to the same definer. The collection row serializes recovery with decisions and settlement. Authorized replays return before the fence.
- Confirm measured 301 statements and 18 repeats against the 302/19 ceiling on combine/DB-4. [Hosted measurement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46695616943/job/142814786860)
- Module runtime fixtures make the prepared candidate live before business writes and issue a fresh write view after reactivation. Pinned read and replay assertions remain in place.
- The main merge preserves the operation reader registration and brings line fill, document stock and reviewed legacy stock through the shared definer. Reviewed stock replays keep their generation and policy checks.
- Alphabetic generated search witnesses avoid accidental matches on one-digit excluded date-maths values. The positive and negative search assertions still run.
- The PostgreSQL file assignments fit the existing shard bounds. On the WRITE-FENCE-1 branch, migration 0110 followed main’s 0109. In the combined branch the write fence is migration 0111. No reader rung was added.

## Evidence

- Refusal coverage from `rg -n 'MODULE_WRITE_RELEASE_MOVED|UNIT_CONVERSION_UNAVAILABLE|WRITE_FENCE_REFUSAL_CODE|OPERATION_RELEASE_MOVED' test apps/*/test`.
- PostgreSQL tests under `test/postgres/`: `measured-entry.test.ts` (missing rule, same-generation subtest, indistinguishable unavailable conversions and swap race), `write-fence.test.ts` (generic writer), `write-fence-world.test.ts` (capability, inventory and pilot), `agent-tasks.test.ts` (agent recovery).
- Other matches: `test/unit/commercial-amounts.test.ts` (missing conversion), `test/architecture/write-fence-placement.test.ts` (posting refusal constant), `apps/web/test/surface-runtime-contract.test.ts` (interpreter and posting mapping), `apps/web/test/browser/message-catalog.spec.ts` (mapped message coverage). The matching manifests are `test/evidence/{WRITE-FENCE-1,X39-UNITS-S1}.expected-red.json`.
- Full CI passed at `db939e42a9e0ad16b06b91847478191b5e48e728`. Confirm measured 302 statements and 19 repeats. [Full run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46571146369)
- Both downloaded CI schema snapshots matched the committed files at `db939e42a`. [Snapshots](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46570373391)
- All 16 controls previously reproduced their expected failures. The merged posting fence also killed its control. [All controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46352894646) · [Posting control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46549443436)
- After merging #178, all 19 live-target and fence-placement checks passed.

## Test it yourself

Run `node --import tsx --test test/architecture/expected-red-live-target.test.ts test/architecture/write-fence-placement.test.ts`. The live SQL targets and fence placement checks should pass.

## Owed before first tenant

- WF1-check2 N1: a connection drop between the swap and its verification ends UNVERIFIED and clears only through `recover`; the web form's `expected` refuses a never-verified swap, so it needs the CLI `recover`.
- WF1-check2 N2: the early return at `customization-service.ts:2298` reports a superseded patch as activated with its own release id and root without reading its receipt; the CLI prints "Live: release <that root>" although a successor is live (`customize-cli.ts:111`).
- WF1-check2 N3: stale comment at `inventory-posting-service.ts:946` (the stock serializer no longer runs immediately after BEGIN).
- WF1-check2 N4: the G1 control's reproduction is cited only through the round-two record link.
- WF1-check2 N5: posting's `lock_timeout` also bounds the staff-session wait, so a slow same-session request can time out a posting before it reaches stock.
- WF1-check N: passkey decisions lock the policy epoch before the pointer; staff activation can wait on the staff-clock advisory lock under the pointer when the approver has `decisions_after` set (named exceptions in the design note's lock-order section).
- WF1-review N1: tax review reads the generation without locking it, so an R1 review row can commit after R2 activates; confirmation rechecks the fence (`0072_tax_catalog.sql:372`).
- WF1-review N2: geocoding can spend quota and send an address to the provider, and an attachment can reach the scanner, before a later fence refuses completion.
- WF1-review N3: ledger, open-item and booking executors attest approval on a separate connection; a replay with a newly issued confirmation can store a grant although it returns the original receipt.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "WRITE-FENCE-1",
  "base": "b3b23c0ccf2c637c86d1d32c068e31a8a893ea2d",
  "head": "db939e42a9e0ad16b06b91847478191b5e48e728",
  "changedPaths": [
    "apps/api/src/composition-root.ts", "apps/web/src/gateway-error-codes.ts", "apps/web/src/message-catalog.ts", "apps/web/test/browser/composed-application.spec.ts", "apps/web/test/browser/message-catalog.spec.ts",
    "apps/web/test/surface-runtime-contract.test.ts", "db/migrations/0110_business_write_fence.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/decisions/ADR-0094-derived-stored-decimals-create-only-fields-and-line-rollups.md",
    "docs/design-notes/WRITE-FENCE-1.md", "docs/execution/packets/WRITE-FENCE-1.md", "docs/execution/packets/X12-DERIVED-CHAINS.md", "packages/operations-agent/src/session.ts", "packages/platform-runtime/src/trust/contracts.ts",
    "packages/postgres-provider/src/address-geocodes.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-terms.ts", "packages/postgres-provider/src/custody-capability-executor.ts", "packages/postgres-provider/src/customization-service.ts",
    "packages/postgres-provider/src/derived-value-admission.ts", "packages/postgres-provider/src/document-attachments.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/fulfillment-capability-executor.ts", "packages/postgres-provider/src/fulfillment-lifecycle.ts",
    "packages/postgres-provider/src/inventory-posting-capability-executor.ts", "packages/postgres-provider/src/inventory-posting-error.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/ledger-capability-executor.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts",
    "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/purchase-order-approval-executor.ts", "packages/postgres-provider/src/receiving-capability-executor.ts", "packages/postgres-provider/src/receiving-order-capability.ts", "packages/postgres-provider/src/record-import-jobs.ts",
    "packages/postgres-provider/src/release-activation-service.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/postgres-provider/src/request-context.ts", "packages/postgres-provider/src/saved-filter-executor.ts", "packages/postgres-provider/src/settlement-capability-executor.ts",
    "packages/postgres-provider/src/stock-count-route.ts", "packages/postgres-provider/src/stock-serializer.ts", "packages/postgres-provider/src/trust/postgres-trust-service.ts", "packages/postgres-provider/src/write-fence.ts", "test/agent/agent-world.ts",
    "test/architecture/repository-hygiene.test.ts", "test/architecture/write-fence-placement.test.ts", "test/evidence/SALES-PARITY.expected-red.json", "test/evidence/WRITE-FENCE-1.expected-red.json", "test/fixtures/g2/saved-filter/runtime-harness.ts",
    "test/helpers/posting-admission.ts", "test/helpers/staff-decision-checks.ts", "test/helpers/write-fence-race.ts", "test/performance/page-budgets.ts", "test/postgres/address-connector.test.ts",
    "test/postgres/agent-tasks.test.ts", "test/postgres/custody-events.test.ts", "test/postgres/customization-validation-literal.test.ts", "test/postgres/date-maths.test.ts", "test/postgres/document-numbering.test.ts",
    "test/postgres/fulfillment.test.ts", "test/postgres/inventory-backdate-policy.test.ts", "test/postgres/inventory-backup-restore.test.ts", "test/postgres/inventory-posting.test.ts", "test/postgres/inventory-reconciliation.test.ts",
    "test/postgres/inventory-stock-count.test.ts", "test/postgres/inventory-terminal-state.test.ts", "test/postgres/measured-entry.test.ts", "test/postgres/module-runtime.test.ts", "test/postgres/trust-substrate.test.ts",
    "test/postgres/write-fence-swap.test.ts", "test/postgres/write-fence-world.test.ts", "test/postgres/write-fence.test.ts"
  ],
  "symbols": [
    {"path": "packages/postgres-provider/src/write-fence.ts", "name": "holdBusinessWriteFence"},
    {"path": "packages/postgres-provider/src/inventory-posting-service.ts", "name": "PostgresInventoryPostingService"},
    {"path": "packages/postgres-provider/src/release-activation-service.ts", "name": "PostgresReleaseActivationService"}
  ]
}
```
