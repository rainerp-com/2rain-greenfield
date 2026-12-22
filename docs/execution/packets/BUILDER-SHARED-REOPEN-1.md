# BUILDER-SHARED-REOPEN-1 — Open a saved proposal with its choices filled in

Status: Merged in [PR #329](https://github.com/rainerp-com/2rain-greenfield/pull/329) at `3222d12b1`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49844344377).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197

## Claims

Customize fills the four refund choices from the author’s saved proposal. Replay rebuilds the change against the active parent and checks current read permissions. A changed choice requires a new preview. Confirming the original submits it for independent review.

## Decisions

The lookup considers the eight most recent eligible-channel change sets by this author and parent. Replay compares parsed content and checks the stored digest. Submission verifies the exact rebuilt bytes. [The visual draft case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49817483775) checks the empty form before saving and the selected credit and labels after reopening. The AI test uses scripted guidance.

## Slices

[Integrated implementation at `640d8d98e`](https://github.com/rainerp-com/2rain-greenfield/commit/640d8d98e73374ee79c2a5b06cb268f575cec478). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49811113497/job/153468314046).

The integrated range includes the companion bill and role changes. The [first declaration build](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49823142357/job/153511072491) exposed a dependency on an internal type. The provider now returns the four editable strings explicitly. The declaration writer emitted the public shape locally.

## Controls

[Four controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49811130659) check replay, posting pins, prefill and the rendered fields.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49835694593) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49836876197) checks the integrated tree at `640d8d98e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-guided-refund-review.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SHARED-REOPEN-1","base":"b3b3f99667f57e68883b6ee6bc1f63b620bf3541","head":"640d8d98e73374ee79c2a5b06cb268f575cec478","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/staff-refund-screen.ts","apps/web/src/surface-runtime.ts","db/migrations/0181_bill_issue_exact.sql","db/schema.snapshot.json","packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/architecture/expected-red-live-target.test.ts","test/evidence/BILL-CLAIM-ISSUE-EXACT-1.expected-red.json","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/evidence/BUILDER-STAFF-ASSIGN-1.expected-red.json","test/evidence/BUILDER-STOCK-BILL-REVIEW-1.expected-red.json","test/helpers/staff-stored-charge.ts","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-published-assignment.test.ts","test/postgres/staff-receipt-payable.test.ts","test/postgres/staff-refund-draft.test.ts","test/postgres/staff-stored-charge.test.ts"],"symbols":[]}
```
