# OPEN-ITEM-TARGET-REVIEW-1 — Review, post and apply a credit in one transaction

Status: Merged in [PR #332](https://github.com/rainerp-com/2rain-greenfield/pull/332) at `7444d0c41`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49954748030).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870

## Claims

The owner can choose a receipt or a deposit. Guided edits and Customize share the choice. Staff select an existing visible credit and confirm a posting that also applies the amount. The journal, open items, application and grants commit together. Correction and retry use the existing operations.

## Decisions

This record covers the integrated posting changes, including the provider, database, binding, compiler, agent, picker, authored changes, signed-in tests and the public image fallback. A signed-in HTTP test does not prove browser behavior. The first role and stock setup still use fixtures. The standalone payout in earlier releases keeps its existing behavior.

## Slices

[Implementation at `833bf1ccc`](https://github.com/rainerp-com/2rain-greenfield/commit/833bf1ccc24affa311dd4fe8fb3c0adeedf507e6). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49908472385).

## Controls

The [database tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890413755/job/153749732542) exercised rollback, occupied identifiers and contention. [Receipt](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49898421061/job/153778361924) and [deposit](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49898421061/job/153778361786) tests refused CAD 50.01 against CAD 50 and CAD 20.01 after paying CAD 30. [The return test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49900287308/job/153785190643) reconciled CAD 33.06. Controls cover [choices](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49903701243), [review amount](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49903222055/job/153796144876), [posting terms](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49909638966) and [read terms and conditions](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49908472385). These are focused observations across revisions.

The [first matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49910604833) found a gateway vocabulary violation, an unclassified table and an unlisted Review button. The domain binding now projects the credit terms for both policy checks. The tenant manifest includes the stored credit snapshot. The [follow-up preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49916390238) reran all three checks.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49916390238) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870) checks the integrated tree at `37fa78b7a`.

The [previous verification](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49917708992) hit a browser timeout. On the second attempt all test jobs passed, but the coverage check correctly refused a shard report from the first attempt. The new run uses the same commit and a fresh set of reports.

## Test it yourself

Run `node --import tsx --test test/postgres/open-item-issue-apply.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"OPEN-ITEM-TARGET-REVIEW-1","base":"f4fc8548230ab939ca57d92eaefe4d49af3c7a53","head":"833bf1ccc24affa311dd4fe8fb3c0adeedf507e6","changedPaths":["apps/web/src/surface-runtime.ts","db/migrations/0183_open_item_target_issue.sql","db/schema.snapshot.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/engine-transition-moves.ts","packages/canonical-model/src/open-item-schema.ts","packages/canonical-model/src/open-item.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/document-posting-admission.ts","packages/customization/src/customer-credit-refund.ts","packages/customization/src/open-item-role.ts","packages/operations-agent/src/session.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/runtime/src/semantic-operation-gateway.ts","test/agent/operations-agent.test.ts","test/architecture/dependency-boundaries.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/ACCT-DOC-CORE.expected-red.json","test/evidence/BUILDER-REFUND-STAFF-1.expected-red.json","test/evidence/CI-POSTGRES-IMAGE-1.expected-red.json","test/evidence/OPEN-ITEM-1-s1.expected-red.json","test/evidence/OPEN-ITEM-1-s2.expected-red.json","test/evidence/OPEN-ITEM-TARGET-REVIEW-1.expected-red.json","test/evidence/STOCK-COUNTS-fixes.expected-red.json","test/evidence/X9-S2-RETURN.expected-red.json","test/evidence/auth.expected-red.json","test/evidence/scoped-create-operand-impl.expected-red.json","test/fixtures/g2/language-conformance/decisions/OPEN-ITEM-TARGET-CONTRACT-1.json","test/helpers/open-item-fixture.ts","test/helpers/postgres.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-refund-settlement.ts","test/helpers/staff-return-refund.ts","test/helpers/staff-stock-choices.ts","test/helpers/staff-stored-receipt.ts","test/postgres/open-item-issue-apply.test.ts","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-refund-publication.test.ts","test/unit/customer-credit-refund.test.ts","test/unit/open-item-issue-apply.test.ts"],"symbols":[]}
```
