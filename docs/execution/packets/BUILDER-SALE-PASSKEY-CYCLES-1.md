# BUILDER-SALE-PASSKEY-CYCLES-1 — Sign in separately to approve sale and return designs

Status: Merged in [PR #340](https://github.com/rainerp-com/2rain-greenfield/pull/340) at `7c66da8b5`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50157125162).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886

## Claims

An invited reviewer signs in and confirms four designs for the stock cycle and five for the return with refund. Activation and initial grants still use services.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `51c233ce7`](https://github.com/rainerp-com/2rain-greenfield/commit/51c233ce791998411b7707456cc4abbbabf671ff). Focused checks passed for [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50123928678/job/154553302964) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50123928678/job/154553303082) and [test/postgres/staff-stock-planning.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50123928678/job/154553303007).

## Controls

Each approval must have a distinct preparation and the same signer apart from the author. The first return run timed out at the fifth confirmation. The extra visibility check before provisioning uses the signed-in identity service on the five-design route. The stock sale still checks that refusal in the browser. The server limit is unchanged.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50145957451) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50146986886) passed at `ec2bcb2a0`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts test/postgres/staff-return-refund.test.ts test/postgres/staff-stock-planning.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SALE-PASSKEY-CYCLES-1","base":"fcc4147bd201de434e6fcdcdc63af29aed5e124a","head":"51c233ce791998411b7707456cc4abbbabf671ff","changedPaths":["test/helpers/staff-fulfilled-sale.ts","test/helpers/staff-passkey-review.ts","test/helpers/staff-planning-session.ts","test/postgres/staff-return-refund.test.ts","test/postgres/staff-stock-cycle.test.ts"],"symbols":[]}
```
