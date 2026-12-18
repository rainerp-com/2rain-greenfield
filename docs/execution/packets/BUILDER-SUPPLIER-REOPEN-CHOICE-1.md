# BUILDER-SUPPLIER-REOPEN-CHOICE-1 — Reconstruct the editable terms of a saved supplier design

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461

## Claims

The reader returns the editable supplier terms only when replay of the complete design reproduces the saved object, including both posting pins. This batch does not yet display those terms.

## Decisions

Use the existing permission and confirmation checks. Keep approval independent from drafting and storage preparation.

## Slices

[Implementation at `280926ffe`](https://github.com/rainerp-com/2rain-greenfield/commit/280926ffeeeb136ec5cc3c356443b74b5c98affa). The following focused jobs passed for [test/unit/customization.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50212188460/job/154859266739) and [test/unit/customer-credit-refund-parity.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50212188460/job/154859266715).

## Controls

Two supplier mappings round-trip. The edited application, reordered members, missing posting pins, other change kinds and malformed input do not return editable choices.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215282931) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461) passed at `857b13708`.

## Test it yourself

Run `node --import tsx --test test/unit/customization.test.ts test/unit/customer-credit-refund-parity.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUPPLIER-REOPEN-CHOICE-1","base":"3037687e63aac15689714b1572157325d89996ea","head":"280926ffeeeb136ec5cc3c356443b74b5c98affa","changedPaths":["packages/customization/src/linked-document-draft.ts","test/unit/customization.test.ts"],"symbols":[]}
```
