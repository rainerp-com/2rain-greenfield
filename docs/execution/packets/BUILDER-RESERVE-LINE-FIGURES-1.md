# BUILDER-RESERVE-LINE-FIGURES-1 — Calculate shipments and returns on a released line

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Reject incomplete and overlapping pages before computing net shipments.

## Decisions

An owner-defined order line still needs a supported reservation link before it can hold stock.

## Slices

[Implementation at `3822f8d98`](https://github.com/rainerp-com/2rain-greenfield/commit/3822f8d98087506b7abd27effae33dee036173d1). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[24 mutation checks](../../../test/evidence/BUILDER-RESERVE-LINE-FIGURES-1.expected-red.json) pair each changed condition with its detecting assertion.

## Gates

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/unit/reservation-line-figures.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-RESERVE-LINE-FIGURES-1","base":"6473e5f32ceff10988a17b0a3c8f5e5f26d575a3","head":"3822f8d98087506b7abd27effae33dee036173d1","changedPaths":[".github/workflows/ci.yml","package.json","packages/postgres-provider/src/reservation-line-figures.ts","packages/postgres-provider/src/reservation-place-figures.ts","packages/postgres-provider/src/staff-field-preview.ts","packages/postgres-provider/src/staff-refund-draft.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/BUILDER-REFUND-DRAFT-1.expected-red.json","test/evidence/BUILDER-RESERVE-LINE-FIGURES-1.expected-red.json","test/evidence/BUILDER-RESERVE-PLACE-1.expected-red.json","test/helpers/reachability-producers.ts","test/postgres/staff-refund-draft.test.ts","test/unit/reservation-line-figures.test.ts","test/unit/reservation-place-figures.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/reservation-line-figures.ts","name":"readReservationLineFigures"}]}
```
