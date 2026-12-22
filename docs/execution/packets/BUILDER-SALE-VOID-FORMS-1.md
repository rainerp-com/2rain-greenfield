# BUILDER-SALE-VOID-FORMS-1 — Reverse a customer receipt and invoice using published forms

Status: Merged in [PR #341](https://github.com/rainerp-com/2rain-greenfield/pull/341) at `32f0ef154`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50208771039).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254

## Claims

After the service removes a payment application, the signed-in owner uses the void form twice. Chromium reads the form with page scripts disabled. The signed-in session submits it.

## Decisions

Keep role selection separate from access grants. Require existing authorization and approval for a payment application.

## Slices

[Implementation at `83bbcdde8`](https://github.com/rainerp-com/2rain-greenfield/commit/83bbcdde82628214acd705d87a27898450acba4f). The following focused jobs passed for [test/postgres/staff-stock-cycle.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50136355947/job/154597011775) and [test/postgres/staff-return-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50136355947/job/154597011802) and [test/postgres/staff-stock-planning.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50136355947/job/154597012030).

## Controls

Changing the revision fails. Check the reversed headers, mirrored entries, unrelated postings and archived allocation after review, refusal, confirmation and retry. The returned sale keeps its separate refund path.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50164265355) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50166505254) passed at `4ef08b558`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-stock-cycle.test.ts test/postgres/staff-return-refund.test.ts test/postgres/staff-stock-planning.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SALE-VOID-FORMS-1","base":"a6577a5047c0381449dd37a253a50d4ed171090e","head":"83bbcdde82628214acd705d87a27898450acba4f","changedPaths":["test/helpers/staff-applied-receipt.ts"],"symbols":[]}
```
