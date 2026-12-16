# BUILDER-SHARED-REVIEW-1 — Confirm a guided refund design in Customize

Status: Merged in [PR #328](https://github.com/rainerp-com/2rain-greenfield/pull/328) at `46b45ec01`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49814564041).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49798651903

## Claims

The author previews the same choices in Customize and explicitly submits the saved change. Only a fresh server confirmation bound to that author, policy, version and exact change can open review. Publication requires separate approval.

## Decisions

Scripted guidance and a test approver exercise the release path. The author re-enters the choices. A live chat handoff, initial grants and owner-led activation from blank are still open.

## Slices

[Implementation at `87d0ee04f`](https://github.com/rainerp-com/2rain-greenfield/commit/87d0ee04f9f7d91a1fe5f3ea8fc8f0009f7133f7). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49793794282/job/153408016904).

## Controls

[Seven mutation checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49793802323) cover the author, version, direct submission, confirmation, authenticity, exact change and signed-in submission. The screen test also rejects modified choices and a stale policy epoch.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49793784924) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49798651903) checks the integrated tree at `87d0ee04f`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-guided-refund-review.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SHARED-REVIEW-1","base":"e378c625dab2db540d8a862fd084a7d7c7c8f585","head":"87d0ee04f9f7d91a1fe5f3ea8fc8f0009f7133f7","changedPaths":["packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/postgres/staff-guided-refund-review.test.ts"],"symbols":[]}
```
