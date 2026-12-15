# BUILDER-STOCK-BILL-1 — Bind stock columns to a payable posting through Customize

Status: Merged in [PR #318](https://github.com/rainerp-com/2rain-greenfield/pull/318) at `e3ba15bca`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49520189350).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49491545022

## Claims

A structured customization can identify the product, receipt and quantity on a payable bill for the existing stock accounting rule. The approval names all three columns and explains the expense restriction.

## Decisions

Allow a single Expense role on this opt-in debit payable. Check the required product link against the product type on the selected priced receipt. Require the stored quantity on the same table. Include the three IDs in the pinned rule while retaining ordinary posting IDs. Keep the AI role picker unchanged.

## Slices

The test created a payable and compiled its stock posting rule. Replaying the pinned change worked. Removing the binding failed. Choosing another product type, a price as quantity, a different table or a request as receipt also failed.

## Controls

Band A. [Controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49490273430) exercise the rule, binding, replay and approval. The [existing stock accounting regression](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49490265787/job/152355117966) exercises the separate database refusal.

## Gates

Astra accepted `921426eaf`. All 14 local checks and the focused declaration test passed.

## Test it yourself

Run `node --import tsx --test --test-name-pattern="a payable posting can bind" test/unit/document-match-customize.test.ts`.

## Filed

Structured authoring only. The existing database fixture is separate from the new declaration test. No new control in the signed-in builder, issue authorization, payment, receipt claim or journal entry.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-BILL-1","base":"8779d5be562235c48ef0160573dfa29891806518","head":"921426eaf1a3ed9963b533889b9b0faaa41f4b62","changedPaths":["packages/customization/src/apply/open-item-posting.ts","packages/customization/src/open-item-posting.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","test/evidence/BUILDER-STOCK-BILL-1.expected-red.json","test/helpers/builder-incoming-match.ts","test/unit/document-match-customize.test.ts"],"symbols":[{"path":"packages/customization/src/apply/open-item-posting.ts","name":"declareOpenItemPosting"},{"path":"packages/customization/src/open-item-posting.ts","name":"postingRuleId"},{"path":"packages/customization/src/render.ts","name":"renderReleaseDiff"}]}
```
