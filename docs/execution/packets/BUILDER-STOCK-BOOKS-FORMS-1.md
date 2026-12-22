# BUILDER-STOCK-BOOKS-FORMS-1 — Use the company forms before receiving and selling stock

Status: Merged in [PR #331](https://github.com/rainerp-com/2rain-greenfield/pull/331) at `f4fc85482`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49890772441).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467

## Claims

The signed-in owner starts with no accounts or start date. The owner confirms the date and enters each stock account on the company page. The sale also sets up receivable, revenue, cash and funds to deposit. The posted flows use those account IDs.

## Decisions

The test provisions the scoped role and stock designations. The page is served through signed-in HTTP with one pilot instance per task. This check does not exercise browser JavaScript or company creation.

## Slices

[Implementation at `eac7fee50`](https://github.com/rainerp-com/2rain-greenfield/commit/eac7fee50b8759b3ecbe79ec5c875f9cce64197e). [Test evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49872274353/job/153685562406).

## Controls

[Purchase](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49872274353/job/153685562466) and [sale](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49872274353/job/153685562315) verified the empty state and typed inputs against stored rows, approval counts and retries. The existing gateway refusal checks still run.

## Gates

All 15 [preflight steps](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49876780458) passed. The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49877761467) checks the integrated tree at `e5fa0443e`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-books-start.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-STOCK-BOOKS-FORMS-1","base":"e505b46ab4d92d621d5e119a3d5e4215009b2343","head":"eac7fee50b8759b3ecbe79ec5c875f9cce64197e","changedPaths":["test/helpers/staff-books-form.ts","test/helpers/staff-books-start.ts","test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-stored-receipt.ts","test/postgres/staff-books-start.test.ts"],"symbols":[]}
```
