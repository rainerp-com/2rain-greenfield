# BUILDER-VOID-FORM-1 — Submit the declared open item void arguments

Status: Merged in [PR #330](https://github.com/rainerp-com/2rain-greenfield/pull/330) at `807dcf69c`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49870228689).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627

## Claims

The open item void command carries an explicit empty argument object through review and confirmation. The form still uses the published capability, approval and expected revision.

## Decisions

At this step the first form submission worked, but a retry reached a different server. BILL-CLAIM-ISSUE-CUT-1 aligns the test with the approving instance. The linked evidence covers both changes. No confirmation keys are shared.

## Slices

[Implementation at `f21fb7700`](https://github.com/rainerp-com/2rain-greenfield/commit/f21fb7700402a2e6fc51d8eee8ff2642a6a19c59). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49846131157/job/153592676276).

## Controls

The [form control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49849166082) removes the required arguments and detects the failed submission. An altered revision is refused on the original instance.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49854428428) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49855590627) checks the integrated tree at `605b48b89`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-VOID-FORM-1","base":"7bf1afa9310d36ccaca38a805e795a6f522d19c1","head":"f21fb7700402a2e6fc51d8eee8ff2642a6a19c59","changedPaths":["apps/web/src/surface-runtime.ts","test/evidence/BUILDER-VOID-FORM-1.expected-red.json","test/postgres/staff-receipt-payable.test.ts"],"symbols":[]}
```
