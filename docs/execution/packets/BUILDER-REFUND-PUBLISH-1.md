# BUILDER-REFUND-PUBLISH-1 — Publish two independent refund designs

Status: Merged in [PR #326](https://github.com/rainerp-com/2rain-greenfield/pull/326) at `3e6f71dce`. [Queue checks passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49745037688).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030

## Claims

Verify the final release retains separate receipt and deposit sources, each with its own cash refund.

## Decisions

A refund definition does not move cash. Payment, retry and reversal still need an operational test.

## Slices

[Implementation at `31e9e39ec`](https://github.com/rainerp-com/2rain-greenfield/commit/31e9e39ec59463d71c06ab9a4dc703177fb0cf25). The declared range includes any parallel changes merged between the first and last commits.

## Controls

[The executable checks](../../../test/postgres/staff-refund-publication.test.ts) observe the result directly. See the integrated test run below.

## Gates

[Both sources survived publication](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49734099943/job/153207273732) using fixture grants and an independent fixture approver.

The [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49739116030) checks these changes together at `239099f01`. The 14 local checks passed on that tree.

## Test it yourself

Run `node --import tsx --test test/postgres/staff-refund-publication.test.ts` on the combined checkout.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-REFUND-PUBLISH-1","base":"38166cf380eb134751be212bb6067359fff99d78","head":"31e9e39ec59463d71c06ab9a4dc703177fb0cf25","changedPaths":["test/postgres/staff-refund-draft.test.ts"],"symbols":[]}
```
