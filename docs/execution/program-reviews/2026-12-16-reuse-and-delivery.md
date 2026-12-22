# How to make the second workflow cheaper

**Decision for the owner · 16 December 2026**

Keep reusable business operations, a compiler and one controlled publication process. Change how we deliver a new workflow. Let AI write more ordinary engineering code, then require the second implementation to use the same published operations through configuration. Give the visual builder and the AI the same choices, preview, draft and submission path.

This is a targeted architecture assessment with Astra at [merged revision 3527a3fb3](https://github.com/rainerp-com/2rain-greenfield/tree/3527a3fb33c70e83279dd0413bbc857353558901). It also considers explicitly identified candidate changes. It does not certify the whole application or estimate equivalence from a feature count.

## Decision after the Claude Code consultation

The owner requested Mythos 5.2. Claude Code reported both Mythos 5.2 and Fable 5.2 in the run. We adopted the [revised sequence](../current-plan.md#active-delivery-plan-for-purchase-and-sale). Complete the approved purchase route first and prove repeatable authoring on refunds alongside it. Delay the reservation contract expansion. A second name tests coexistence. A different mapping with no new platform code is the stronger reuse test. No speed multiplier has been established.

## Where time is going

| Priority | Evidence | Engineering decision |
|---|---|---|
| 1. Finish one complete purchase | [The receipt claim](https://github.com/rainerp-com/2rain-greenfield/blob/3527a3fb3/db/migrations/0179_bill_stage_issue_splits.sql) can allocate CAD 8 and CAD 12 against one receipt. It relies on its caller for approval and the journal. The [agent session](https://github.com/rainerp-com/2rain-greenfield/blob/3527a3fb3/packages/operations-agent/src/session.ts#L3272) preserves committed steps on interruption. | Keep allocation and journal posting in one approved transaction. Make the engine prove rollback, retry and reversal. Then settle the supplier balance. Chaining separate AI actions cannot guarantee that outcome. |
| 2. Make existing engines usable on custom records | The [sales definition](https://github.com/rainerp-com/2rain-greenfield/blob/3527a3fb3/packages/domain/src/sales/definition.ts#L872) fixes the reservation link to the supplied line. [The owner-line investigation](https://github.com/rainerp-com/2rain-greenfield/blob/7509e9e60/docs/execution/audits/BUILDER-RESERVE-LINK-1-boundary.md) explains why a second link alone cannot work. | Give the engine a verified way to select exactly one eligible demand line, with the same inventory, shipment and release rules. Test both a supplied and an owner-created order. |
| 3. Stop writing the same workflow twice | [Refund submission](https://github.com/rainerp-com/2rain-greenfield/compare/b30808b1f...c8466aa10) touched six production files plus tests. [Six documented exceptions](https://github.com/rainerp-com/2rain-greenfield/blob/3527a3fb3/packages/customization/src/ai-draft-kinds.ts#L580) show where a customization change lacks a matching AI draft. | Describe inputs, eligible choices, preview and resulting changes once. Generate ordinary forms and AI choices from it. Keep each decision under the live user's permissions. Pilot this on refunds before extracting more abstractions. |
| 4. Reduce waiting | Three [branch](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49710898717), [pull request](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49717965360) and [workflow](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49721200727) runs took 26–38 minutes each from first job step to final completion. The slowest inventory posting job took 28 minutes 47 seconds. | [Eight long files now have independent jobs on a branch](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49727327091). Compare full elapsed time and queue waits. Keep the full integrated checks. |

## What AI should be allowed to do

| Approach | Benefit | Cost and decision |
|---|---|---|
| Assemble only the existing blocks | Changes are inspectable and editable in the builder. | Use by default when the capability already exists. A missing business operation still requires engineering. |
| Let AI generate unrestricted tenant code | A first demonstration may be fast. | The builder cannot reliably edit arbitrary code. Permissions, upgrades, rollback and partial writes would need separate controls. Avoid this as the normal execution path. |
| Let AI write reviewed components and generate editable definitions | AI can implement a missing capability once, automate the repetitive connections and generate complete starting configurations. | Recommended. Keep stock, ledger, permissions and release decisions in the trusted platform. Require generated components to use the same tested contracts. |
| A constrained language for calculations and rules | Useful for conditions and derived display values that vary by customer. | Use existing expressions first. Add syntax only for a demonstrated gap. No independent posting or authority. |

Oracle also supports both [file-based custom objects and scripts](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/chapter_4702622163.html) and [custom actions in workflows](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_N2752089.html). That is evidence that both techniques can coexist. It is not evidence that this implementation has comparable depth.

## Test the recommendation before expanding it

1. Finish one refund design through a separate reviewer, publication, disbursement, application, correction and reconciled balances. Use the saved signed-in design as the starting point. The draft and review request have passed focused branch tests.
2. Give a second company a differently named credit source, different fields and a different role. Have the owner and the AI each build the variant using the same published operations. Require zero new core branches, routes or AI tools.
3. Compare the resulting definitions and persisted effects. Exercise a wrong credit, an excessive amount, a retry, a revoked permission and a reversal. A failure must leave the expected balances intact.
4. Record engineering time, review, retries, setup, CI waits and core edits separately. Compare the median for repeat builds against a matched hand-built baseline. The [project's productivity gate](../../greenfield-north-star-erp-platform-plan.md#157-module-building-productivity-gate) targets one-third of the effort. That target has yet to be demonstrated.

The owner dashboard should count a business process only after it works from an empty company without direct fixture setup. Keep an independent count of how many variants reuse it. A template is useful when every choice remains editable. It must not conceal custom code or manual setup.
