# BILLING-RULES-S1 — billing rules on Bill: no charge and percent off, netted once, fenced, voidable at 0.00

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48612746465

Cloud lane, 2026-12-10, `packet/BILLING-RULES-S1`, stacked on `packet/X5-DOCGEN-2` (merged at its confirmed tip
`fc8ab2d06`, ruling MERGE). Design `docs/design-notes/BILLING-RULES.md` (A1-A12) slice 1. **Tier Critical (money)**:
migration `0139_open_item_supplied_adjustments.sql` (right after X5's 0138; planned 0143 at integration), executor void
and issue fence, `.github/workflows/ci.yml` (shard 89). Surface rung `BILLING_RULE_SET_SURFACE_READER` 108.

## Claims

1. `declareBillingRules` (v6 `billingRuleSets`, one per billed type): `noCharge` (zeroLine | omit) and `percentOff`
   (literal, header field or customer field) over all lines, roles or a line choice; three-valued conditions (blank
   never matches). One binder for the rule member at apply and compile (C14); plain-sentence refusals.
2. The stage: no charge first, then percents compound on the exact gross, rounded once, half up (C1); steps sum to
   gross − net. A bad percent in a field refuses the press even when its rule would not apply (fail closed).
3. Bill runs the stage between gross and draft: a rule-zeroed line is drafted at 0.00 and consumed (R10); omit drafts
   nothing (an all-omit press ends "Nothing new to bill"); a line whose own amount is 0 is still skipped (N6).
4. Every header and customer field a rule reads joins `header_fence` (customer cells read on the customer, held FOR
   SHARE as the last row lock); the rules digest joins the Bill digest, so a rule edit re-drafts on the next press (C5).
5. Evidence (0139) `adjustments {grossCents, steps, netCents, companionOf}`: keys required, net ≤ gross, ≤ 12 steps,
   immutable; issue and posting never read it; issue posts nets, no discount leg.
6. A1: void accepts a settled item whose total is 0 with nothing applied, whether issued before or after books start
   (0139 replaces 0102's `north_star_internal.open_item_post` with that one change); it posts nothing and releases
   the rows (C15). A settled item paid in full refuses `notOpen`.
7. A7: the fence is never sliced; both members' applies count both members' cells; the press refuses `fenceOverflow`.
8. A6: the approval preview names, for every field a rule reads, the staff roles that can write it: create/update
   operations, Raise buttons onto the record or its lines, and gated capability writes naming the field (C17).

## Decisions

- The pure stage is in `canonical-model` (PRESS013 refuses generic code importing `packages/domain`).
- Conditions: checked, choiceIn, all. `billingRules.percentBlank` names any unusable percent; blank does not apply.
- Slice-1 scope cut (orchestrator acceptance owed): no screen panel and no drafter (`DRAFTER_EXCEPTIONS`, slice 2);
  the member is reachable as change JSON only; no press preview digest of steps.

## Fix round 1 (review `docs/execution/reviews/BILLING-RULES-S1-review.md`, ruling 2026-12-10T12:57Z)

Merge: X5 `fc8ab2d06` in `35a85ccdf` (header tax fence threaded through `billFenceWithRules`). Code: `0bf6c522d`.
1. Raise writers: `ruleSetFieldWriters` counts Raise and gated capability writes; empty list reads "no staff role
   today". Test: billing-rules.test.ts "C17, fix round 1 item 1"; control `billing-rules-raise-writers`.
2. CHECK `adjustments ?& array[grossCents, netCents, steps]`; non-object refused. Test: billing-rules-bill
   "fix round 1, item 2" (direct inserts, positive control); control `billing-rules-adjustments-keys`.
3. Pre-books 0.00 void widened to any total-0 document. Test: billing-rules-bill "A1 (fix round 1, item 3)";
   control `billing-rules-prebooks-void`.
4. Gaps: half-up pinned (item 4, control `billing-rules-half-up`); paid-in-full void refuses notOpen, open-items.test.ts
   (item 5, control `billing-rules-paid-void-not-open`); C17 exact roles with one that must not appear (item 7);
   omit, zeroed beside charged, 100% from a header field, blank customer Discount through the press (item 9).
   Not closed, why: item 6, a customer moved between read and lock is still caught at issue by its fence cell
   (C4), so the recheck guards a race with no silent harm, and a control needs injection between two statements;
   item 8, the press overflow is unreachable through any apply (both binders refuse it), and the button half calls
   the binder the button's apply runs; item 9 archived customer and item 10 a percent literal (C5 already shows
   any digest move re-drafts); item 11, `db/schema.snapshot.json` now carries `adjustments` and its CHECK (the
   fresh-tenant replay snapshot holds no platform tables); item 12, 79-88 are the orchestrator's allocation.
CodeQL: `billingRuleId` trims in linear time (`d991250f7`, same IDs); live-target gate pins the CHECK control (`4a63d6433`). Unit CI red: the rental walkthrough's isolated compile hit the 90 s sandbox limit. Not this branch: locally the
compile is 40.6 s here and 40.8 s on X5's tip; X5's green CI ran it at 84 s, the same runner-bound margin.

## Controls
`test/evidence/BILLING-RULES-S1.expected-red.json` (12): round once, half up, zero consumed, zero void, pre-books void,
paid void not open, adjustments keys, customer fence, rules digest, fence cap, writers, Raise writers.
All 12 reproduced locally with exactly their declared kills and restored (`expected-red.mjs run`, PostgreSQL 16 shim)
on the committed tree `4f42d939a`.

## Gates
- Local (Node 22, PostgreSQL 16 shim): typecheck, build typecheck, eslint, prettier; unit 1411/1414 before commit
  (the frozen-tree check, green once committed; the sandbox timeout above); PostgreSQL billing-rules-bill 7/7,
  open-items 17/17, docgen-bill 19/19.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize apply X5-DOCGEN-2's work order
   and invoice, add *Warranty* (yes/no) to Work order and *Discount* (decimal, 4 places) to Client, then the change in
   `test/postgres/billing-rules-bill.test.ts` `ruleSet()`. The preview lists the rules and who can write each field.
2. Acme Discount 10; Bill RP-4 (Hose 85.00, Labour 135.00): 76.50, 121.50; issue at 207.90. Tick Warranty on an
   Open order, Bill: 0.00 lines; issue at 0.00 (Settled, no entry); untick, void, Bill again: billed.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-RULES-S1","base":"fc8ab2d06a9f2e42cc57bf83c433701559a667cd","head":"4f42d939a0216116080187c68e1bb5076b415be9","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","db/migrations/0139_open_item_supplied_adjustments.sql","db/schema.snapshot.json","docs/execution/packets/BILLING-RULES-S1.md","docs/execution/reviews/BILLING-RULES-S1-review.md","package.json","packages/canonical-model/src/billing-rule-set-schema.ts","packages/canonical-model/src/billing-rule-set.ts","packages/canonical-model/src/billing-rule-stage.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/billing-rules.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/billing-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/BILLING-RULES-S1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BILLING-RULES-S1.json","test/helpers/reachability-producers.ts","test/postgres/billing-rules-bill.test.ts","test/postgres/open-items.test.ts","test/unit/billing-rules.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts"],"symbols":[{"path":"packages/canonical-model/src/billing-rule-stage.ts","name":"applyBillingRules"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"billingRuleSetProblem"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"billFenceProblem"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"ruleSetFieldWriters"},{"path":"packages/postgres-provider/src/docgen-bill.ts","name":"executeBill"},{"path":"packages/customization/src/apply/billing-rules.ts","name":"declareBillingRules"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"billFenceWithRules"}]}
```
