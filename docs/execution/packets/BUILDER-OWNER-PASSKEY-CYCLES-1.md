# BUILDER-OWNER-PASSKEY-CYCLES-1 — Sign the owner in before the three publication journeys

Status: Merged in [PR #339](https://github.com/rainerp-com/2rain-greenfield/pull/339) at `9e57e223d`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50132127940).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782

## Claims

The owner enrolls a virtual passkey and signs in through Chromium for a purchase and two refund tests. The test uses the issued application session to continue over HTTPS. Initial grants are still supplied.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `f55db3bac`](https://github.com/rainerp-com/2rain-greenfield/commit/f55db3bac283d7262230cc014760edda05bd4a9d). Focused checks passed for [receipt-payable](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50101847600/job/154475420142) and [refund-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50101847600/job/154475420098) and [deposit-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50101847600/job/154475420375).

## Controls

A local check of the original fixture login found no enrolled credential. The new login produced one for the active author and opened the Builder. The next packet also changes the reviewer login in these tests.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50118283520) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50121521782) passed at `7408ced8c`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-receipt-payable.test.ts test/postgres/staff-refund-settlement.test.ts test/postgres/staff-deposit-settlement.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-OWNER-PASSKEY-CYCLES-1","base":"c6d982db325e5fbab85f2237e4207aefe737bfa6","head":"f55db3bac283d7262230cc014760edda05bd4a9d","changedPaths":["test/helpers/staff-customer-credit.ts","test/helpers/staff-planning-session.ts","test/postgres/staff-deposit-settlement.test.ts","test/postgres/staff-receipt-payable.test.ts","test/postgres/staff-refund-settlement.test.ts"],"symbols":[]}
```
