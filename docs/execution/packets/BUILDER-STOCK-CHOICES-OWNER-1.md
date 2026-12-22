# BUILDER-STOCK-CHOICES-OWNER-1 — Check published stock account choices against the accounts the owner created

Status: Merged in [PR #332](https://github.com/rainerp-com/2rain-greenfield/pull/332) at `7444d0c41`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49954748030).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870

## Claims

The purchase, issue and return previews offered the owner-created accounts before assignment and showed those same accounts as fixed afterwards.

## Decisions

The preview runs inside a test transaction with trusted scope. A fixture still assigns the accounts. The owner does not yet have an assignment screen.

## Slices

[Implementation at `05c98bf6f`](https://github.com/rainerp-com/2rain-greenfield/commit/05c98bf6f82c2f28152b91179c335906fba4f5dc). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49907098542).

## Controls

The test compares the complete required slots, companies and roles and checks the stored mapping before and after the preview. Run the [purchase and stock sale tests](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49907098542) to exercise this helper.

## Gates

All 16 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49916390238) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49926978870) checks the integrated tree at `37fa78b7a`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts test/postgres/staff-stock-cycle.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-CHOICES-OWNER-1","base":"67442a176e3b8f55b658121d5f1a5393252f0c17","head":"05c98bf6f82c2f28152b91179c335906fba4f5dc","changedPaths":["test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-stock-choices.ts","test/helpers/staff-stored-receipt.ts"],"symbols":[]}
```
