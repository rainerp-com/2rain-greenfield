# BUILDER-SHARED-REOPEN-1 — Open a saved proposal with its choices filled in

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49823142357

## Claims

Customize fills the four refund choices from the author’s saved proposal. Replay rebuilds the change against the active parent and checks current read permissions. A changed choice requires a new preview. Confirming the original submits it for independent review.

## Decisions

The lookup considers the eight most recent eligible-channel change sets by this author and parent. Replay compares parsed content and checks the stored digest. Submission verifies the exact rebuilt bytes. [The visual draft case](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49817483775) checks the empty form before saving and the selected credit and labels after reopening. The AI test uses scripted guidance.

## Slices

[Implementation at `8c59b9e54`](https://github.com/rainerp-com/2rain-greenfield/commit/8c59b9e547ddb80af704e54ef3417dc643d86bd5). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49811113497/job/153468314046).

## Controls

[Four controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49811130659) check replay, posting pins, prefill and the rendered fields.

## Gates

All 14 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49821962259) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49823142357) checks the integrated tree at `da06137bb`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-guided-refund-review.test.ts` on the combined checkout with the test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SHARED-REOPEN-1","base":"b3b3f99667f57e68883b6ee6bc1f63b620bf3541","head":"8c59b9e547ddb80af704e54ef3417dc643d86bd5","changedPaths":["apps/web/src/component-registry.ts","apps/web/src/staff-refund-screen.ts","apps/web/src/surface-runtime.ts","packages/customization/src/customer-credit-refund.ts","packages/customization/src/index.ts","packages/postgres-provider/src/staff-refund-draft.ts","test/evidence/BUILDER-AI-REVIEW-1.expected-red.json","test/postgres/staff-guided-refund-review.test.ts","test/postgres/staff-refund-draft.test.ts"],"symbols":[]}
```
