# BUILDER-RESERVE-BIND-1 — Resolve released order lines

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Bind owner-selected line fields to the compiled operation and its storage.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `e9f8d84f6`](https://github.com/rainerp-com/2rain-greenfield/commit/e9f8d84f6e805ba23938ba60899f9f7ff51c8fb2). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[15 mutation checks](../../../test/evidence/BUILDER-RESERVE-BIND-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/reservation-order-line.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-BIND-1","base":"7547fbfc5f0f25b729984045c5768fd5e35b4bc1","head":"e9f8d84f6e805ba23938ba60899f9f7ff51c8fb2","changedPaths":["package.json","packages/postgres-provider/src/reservation-order-line.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILDER-RESERVE-BIND-1.expected-red.json","test/helpers/reachability-producers.ts","test/unit/reservation-order-line.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/reservation-order-line.ts","name":"resolveReservationOrderLine"}]}
```
