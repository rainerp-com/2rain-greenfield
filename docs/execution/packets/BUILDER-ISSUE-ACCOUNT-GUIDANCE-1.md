# BUILDER-ISSUE-ACCOUNT-GUIDANCE-1 — Explain ambiguous account assignments before posting

Status: Merged in [PR #338](https://github.com/rainerp-com/2rain-greenfield/pull/338) at `9fbc8fb72`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50113609504).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232

## Claims

A posting review that finds several eligible accounts for one role now explains the setup problem without exposing identifiers. Existing permission checks stay in place.

## Decisions

Use the published operations. The fixture supplies initial access. No change to production authority.

## Slices

[Implementation at `b52bcd766`](https://github.com/rainerp-com/2rain-greenfield/commit/b52bcd766437d652fdddfe879cd23ef1a1008715). Focused checks passed for [refund-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50094269582/job/154448671683) and [deposit-settlement](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50094269582/job/154448671655).

## Controls

A second cash account caused [the earlier signed-in preview](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50092141315) to return 403. Both refund configurations must now receive 422 with account guidance, no confirmation grant and unchanged drafts, credits, applications and journals. Unit checks cover unrelated error messages and codes.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50099101441) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50102550232) passed at `c6d982db3`.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-settlement.test.ts test/postgres/staff-deposit-settlement.test.ts test/unit/reverse-on-surface.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-ISSUE-ACCOUNT-GUIDANCE-1","base":"dca165301a0d99d00ab3f86216e91ee8ecac5cd1","head":"b52bcd766437d652fdddfe879cd23ef1a1008715","changedPaths":["apps/web/src/ledger-refusals.ts","apps/web/src/surface-runtime.ts","test/helpers/staff-target-choice.ts","test/unit/reverse-on-surface.test.ts"],"symbols":[]}
```
