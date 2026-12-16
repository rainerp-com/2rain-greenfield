# BUILDER-BOOKS-FACTS-1 — Read current stock accounting setup

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Scope existing mappings and enabled routes to the verified release and company.

## Decisions

These reads neither select accounts nor change the books. Owner confirmation remains open.

## Slices

[Implementation at `6628582e0`](https://github.com/rainerp-com/2rain-greenfield/commit/6628582e02740c6a8ffbcc1e0e3073b8b21d224e). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[7 mutation checks](../../../test/evidence/BUILDER-BOOKS-FACTS-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/published-stock-books-facts.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-BOOKS-FACTS-1","base":"6cd51b0aef5ba3dc21323a06c6373f638ba37f72","head":"6628582e02740c6a8ffbcc1e0e3073b8b21d224e","changedPaths":["package.json","packages/postgres-provider/src/published-stock-books-facts.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-BOOKS-FACTS-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/published-stock-books-facts.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/published-stock-books-facts.ts","name":"readPublishedStockBooksFacts"}]}
```
