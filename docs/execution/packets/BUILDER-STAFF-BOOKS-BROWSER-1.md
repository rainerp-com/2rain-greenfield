# BUILDER-STAFF-BOOKS-BROWSER-1 — Start the books in a signed-in browser

Status: Merged in [PR #334](https://github.com/rainerp-com/2rain-greenfield/pull/334) at `8e92ac211`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49982481257).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095

## Claims

The owner enrolled a passkey, set the books date and entered account 1340 through the company page. The assignment test uses the same browser sign-in helper.

## Decisions

The fixture granted and revoked the company permission. This does not establish self-provisioning or general confirmation routing.

## Slices

[Implementation at `98c9905f0`](https://github.com/rainerp-com/2rain-greenfield/commit/98c9905f01f65c97b51c14f0b84f278eabd91196). [Related run](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49970010155).

## Controls

The database started empty. After each step the test checked the exact stored values and one consumed approval for the signed-in principal.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49975511211) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49976223095) checks the integrated tree at `b2d4ae83b`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-BOOKS-BROWSER-1","base":"3e3db4e4fc8ec5a2b5430637092ed48ae28601a1","head":"98c9905f01f65c97b51c14f0b84f278eabd91196","changedPaths":["test/helpers/staff-books-browser.ts","test/helpers/staff-browser-sign-in.ts","test/postgres/staff-books-start.test.ts","test/postgres/staff-published-assignment.test.ts"],"symbols":[]}
```
