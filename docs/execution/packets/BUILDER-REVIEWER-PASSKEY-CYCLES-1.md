# BUILDER-REVIEWER-PASSKEY-CYCLES-1 — Use an invited reviewer for each published design

Status: Merged in [PR #339](https://github.com/rainerp-com/2rain-greenfield/pull/339) at `9e57e223d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50132127940).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782

## Claims

The owner invites another person. That reviewer enrolls a separate passkey, signs in and confirms each design on the decisions page. Approval eligibility and membership remain operator steps. The service activates the change.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `7ce5ac180`](https://github.com/rainerp-com/2rain-greenfield/commit/7ce5ac180ac8cd58ad2be35cdc0bfa1a241e2b15). Focused checks passed for [receipt-payable](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50109287176/job/154501759858) and [refund-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50109287176/job/154501759956) and [deposit-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50109287176/job/154501759800).

## Controls

The reviewer sees no choice before provisioning. A replay returns the original attempt and the competing proof has no receipt. The three cases check four, three and four approvals. Each design uses one browser confirmation. The competing proof is a service control.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50118283520) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782) passed at `7408ced8c`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts test/postgres/staff-refund-settlement.test.ts test/postgres/staff-deposit-settlement.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REVIEWER-PASSKEY-CYCLES-1","base":"f55db3bac283d7262230cc014760edda05bd4a9d","head":"7ce5ac180ac8cd58ad2be35cdc0bfa1a241e2b15","changedPaths":["test/helpers/staff-browser-fixture.ts","test/helpers/staff-decision-checks.ts","test/helpers/staff-passkey-review.ts","test/helpers/staff-planning-session.ts","test/postgres/staff-deposit-settlement.test.ts","test/postgres/staff-receipt-payable.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
