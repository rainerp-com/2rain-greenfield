# BUILDER-UNAPPLY-FORM-1 — Release one applied amount on the payment page

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461

## Claims

The operator can review one application and confirm its release through the published payment form. The supplier journey uses a signed-in HTTP session with an explicit allocation archive grant. Customer correction in this batch still uses the service.

## Decisions

Use the existing permission and confirmation checks. Keep approval independent from drafting and storage preparation.

## Slices

[Implementation at `11058477c`](https://github.com/rainerp-com/2rain-greenfield/commit/11058477c070a9a21476d8a6a4176bd4000983d4). The following focused jobs passed for [test/postgres/staff-supplier-settlement.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50213415826/job/154863298461) and [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50213415826/job/154863298438) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50213415826/job/154863298424) and [test/unit/learn-tour.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50213415826/job/154863298430) and [test/unit/open-item-issue-apply.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50213415826/job/154863298428).

## Controls

The form excludes paired refunds and refuses unknown or mismatched applications. The supplier test checks missing permission, stale revision, changed confirmation, a supplied retry key and identical replay. One approval was consumed, both balances reopened, the application was archived and the journal stayed unchanged. The final version builds the operation request outside the submission handler under ADR-0051.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215282931) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461) passed at `857b13708`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-supplier-settlement.test.ts test/postgres/staff-stock-cycle.test.ts test/postgres/staff-return-refund.test.ts test/unit/learn-tour.test.ts test/unit/open-item-issue-apply.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-UNAPPLY-FORM-1","base":"ec3b3124baadc0bed5be35ed1e859aa57840726b","head":"11058477c070a9a21476d8a6a4176bd4000983d4","changedPaths":["apps/web/src/surface-contract.ts","apps/web/src/surface-runtime.ts","test/helpers/staff-supplier-settlement.ts","test/postgres/staff-supplier-settlement.test.ts","test/unit/learn-tour.test.ts","test/unit/open-item-issue-apply.test.ts"],"symbols":[]}
```
