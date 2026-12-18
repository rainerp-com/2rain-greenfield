# BUILDER-SUPPLIER-SELECTION-1 — Draft supplier payments through the same builder as Customize

Status: Integrated branch verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461

## Claims

A scripted drafting model selects one readable reference and the labels and prefixes. The manual builder reconstructs the bill, payment and allocation. The live provider does not offer this new choice yet.

## Decisions

Use the existing permission and confirmation checks. Keep approval independent from drafting and storage preparation.

## Slices

[Implementation at `ec3b3124b`](https://github.com/rainerp-com/2rain-greenfield/commit/ec3b3124baadc0bed5be35ed1e859aa57840726b). The following focused jobs passed for [test/unit/customer-credit-refund-parity.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50210669938/job/154854172120) and [test/unit/customer-credit-refund.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50210669938/job/154854172205) and [test/unit/customization-ai-draft-gates.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50210669938/job/154854172222) and [test/unit/customization-ai-draft-slice2.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50210669938/job/154854172261) and [test/unit/customization-ai-draft.test.ts](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50210669938/job/154854172187).

## Controls

Two field mappings produce the same recorded changes as their manual equivalents. Missing and stale choices, extra fields and mixed member input are refused. Mutations that removed the readable list filter, allowed indistinguishable names or trusted supplied refund choices each failed their focused test and passed again on restoration.

## Gates

[Preflight](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50215282931) and the [combined matrix](https://github.com/rainerp-com/2rain-greenfield/actions/runs/50216063461) passed at `857b13708`.

## Test it yourself

Run `node --import tsx --test test/unit/customer-credit-refund-parity.test.ts test/unit/customer-credit-refund.test.ts test/unit/customization-ai-draft-gates.test.ts test/unit/customization-ai-draft-slice2.test.ts test/unit/customization-ai-draft.test.ts` on the combined checkout with test dependencies installed.

## Filed

See the [delivery plan](../current-plan.md#active-delivery-plan-for-purchase-and-sale) for the remaining setup work.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILDER-SUPPLIER-SELECTION-1","base":"e9b501c9f9e1504aa31837d23b5f6353d64136fb","head":"ec3b3124baadc0bed5be35ed1e859aa57840726b","changedPaths":["packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/targets.ts","test/evidence/BUILDER-REFUND-PARITY-1.expected-red.json","test/evidence/BUILDER-SUPPLIER-SELECTION-1.expected-red.json","test/unit/customer-credit-refund-parity.test.ts"],"symbols":[]}
```
