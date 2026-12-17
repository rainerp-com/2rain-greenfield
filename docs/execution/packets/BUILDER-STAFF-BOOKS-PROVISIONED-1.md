# BUILDER-STAFF-BOOKS-PROVISIONED-1 — Start books and create three accounts through signed-in operations

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

A staff owner with company-specific configuration access started the books and created inventory, receipt clearing and cost of sales accounts. Eight submissions used four approvals.

## Decisions

The test provisions the role, grant and scoped membership. It uses the staff gateway for the writes. It does not prove that an owner can provision access, assign stock accounts or use the browser form.

## Slices

[Implementation at `e8167cea5`](https://github.com/rainerp-com/2rain-greenfield/commit/e8167cea556ba5b687acc69ae9205a0bce769874). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49858473315/job/153638309346).

## Controls

The second company and revoked membership refuse. The original refusal without a configuration role remains. The test checks persisted account IDs, codes, labels and approvals on each retry.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STAFF-BOOKS-PROVISIONED-1","base":"1a3208346fce0f667caa627f2ab2b2a94eb5c353","head":"e8167cea556ba5b687acc69ae9205a0bce769874","changedPaths":["test/helpers/staff-books-start.ts","test/postgres/staff-books-start.test.ts"],"symbols":[]}
```
