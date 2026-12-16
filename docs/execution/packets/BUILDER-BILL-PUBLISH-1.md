# BUILDER-BILL-PUBLISH-1 — Publish an owner-designed supplier bill against priced receipts

Status: Merged in [PR #321](https://github.com/rainerp-com/2rain-greenfield/pull/321) at `45dbec3bc`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49604542942).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49575952383

## Claims

An owner can use Customize to add a payable to an existing priced receipt and order. A blank prefix keeps the ordinary editable charge. A valid prefix requires an explicit product and an account type referenced by the order.

## Decisions

Reuse the signed charge proposal, the payable lifecycle and the existing pinned stock roles. Check the saved change against a complete reconstruction. Keep the stock expense refusal and show it on review. No change to posting authorization.

## Slices

The [signed-in test](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49560544315/job/152598898779) published a new supply plan and priced receipt, received five units and published a bill with separate approval. Staff saved the linked draft. The internal comparison found the original CAD 20 credit and the CAD 20 charge on the same line. Test setup supplied permissions, accounts and a proposed comparison rule.

## Controls

Band A. [Five controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49575110847) cover replay of compiled posting details, the prefix on decisions, the Expense warning, a mandatory product and the signed prefix. The test also refused a different supplier type and a change to an ordinary editable draft.

## Gates

Astra accepted `ea6606267`. All 14 local checks and the full branch matrix passed. Focused publication and controls passed on 2c9d03da8. The final revision registered dedicated PostgreSQL shard 93 and inlined a unit assertion. The production and publication test bytes stayed identical. The five controls ran again on the final revision.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts`.

## Filed

The author sees the prefix at both decisions. The approver sees the stock roles and posting restriction. The number field in the approval summary omits the prefix. The linked draft has no published matching rule. Issuing, clearing, paying and reversing require further work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BILL-PUBLISH-1","base":"dce984748cbec282d7347ef7063deffc3eb36408","head":"ea6606267ae66cc6decde4ef951f3c1b5271021c","changedPaths":[".github/workflows/ci.yml","apps/web/src/app-server.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","package.json","packages/customization/src/linked-document-draft.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-BILL-PUBLISH-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-receipt-payable.test.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/linked-document-draft.ts","name":"matchesLinkedDocument"},{"path":"apps/web/src/app-server.ts","name":"previewCharge"},{"path":"packages/postgres-provider/src/staff-field-preview.ts","name":"staffFieldPreview"}]}
```
