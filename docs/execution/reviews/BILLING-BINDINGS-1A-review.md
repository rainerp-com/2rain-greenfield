# BILLING-BINDINGS-1A critical review (Mythos, 2026-12-06)

```
VERDICT: FIX
The fix is the packet record only (DEFECT 1 and 2, two sentences). I found no code path that drafts a
wrong amount, widens a grant, crosses a company or runs a money action without a person. The code can
merge as it is once the record is true. Paths are repo-relative at tip 97111fb1f.

DEFECTS (record)
1. docs/execution/packets/BILLING-BINDINGS-1A.md:51 (Test it yourself, step 4) says adding `"ids": {}`
   is refused with "Billing IDs are assigned when the change is saved." By reading, it is not: `ids` is
   a strict object with required keys (packages/customization/src/billing-binding.ts:32-46), so `{}`
   fails the parser and draft() answers "the change is not well formed" before the R16 check
   (packages/postgres-provider/src/customization-service.ts:1747-1753, 1775). Still refused, so no
   harm, but the step is false. Fix: reword it, or show a complete `ids` object.
2. Same record :37 says `bb1a-quote-any-company -> A6 PostgreSQL`. The control kills the unit compile case
   (test/unit/billing-binding-customize.test.ts:154); the PostgreSQL South proof has no control. Fix: correct the line.

DEFECTS (evidence, not blocking; smallest fix named)
3. (a) The A1 oracle is partly made for this test. `bindPlan` got an `arrearsSource` argument that only
   the A1 test passes (billing-binding-customize.test.ts:113-121). The member always writes it
   (packages/customization/src/apply/billing-binding.ts:446), which moves the quote to the cycle-review
   path and accepts an empty end date (packages/postgres-provider/src/billing-quote.ts:295, 380); the
   older PostgreSQL suites run the header fixture without it. So a member-built quote-only binding
   compiles but its amounts are never run; the same holds for the example's shape (drafts, no timing).
   Fix: one PostgreSQL case that reads such a quote and asserts the amount.
4. (a) The preview never says when a charge bills. The member writes `timing` (advance or arrears,
   early-end refund or keep: apply/billing-binding.ts:511-520), but neither the binding sentence
   (packages/customization/src/render.ts:1431-1528) nor the rate plan lines (render.ts:199-271) mention
   it. An approver cannot see "billed in advance". Fix: one clause per timing entry.
5. (e) R16 is wired only in draft() (customization-service.ts:1775-1782) and no test drives it (the
   test calls the helper, :537-559); deleting it keeps every test green. Fix: one service-level case.

NOTES
6. (a) A3 is not circular. The hand fixture was edited here (two fields relaxed, humanRequired added:
   test/helpers/billing-drafts-fixture.ts:174-179, 196), but the older PostgreSQL billing suites still
   run it and are green. The new case proves 210.00, and South at 280.00 from South's table, in South.
7. (b) A role holds a permission only if it holds all or lists that ID
   (db/migrations/0118_staff_company_memberships.sql:45-46), and actions are checked by their own
   permission ID. The copies get new IDs, so a listed role with read, update or invoice-create gets no
   quote, publish or Generate. The preview's "who can use them" (render.ts:1513-1521) follows the same
   rule. Both reuse controls kill. (c) The quote copies the type's get, one company; its control kills.
8. (d) All four actions are tier o1 and humanRequired, written as literals (apply/billing-binding.ts:416,
   489), not taken from recorded `ids`, so replay cannot weaken them. The gateway demands a person's
   grant on every channel (packages/runtime/src/semantic-operation-gateway.ts:727-739, 1306); on
   PostgreSQL an AGENT-channel Generate without one is refused. The three price actions have a unit
   assertion and the byte oracle, no control. The assistant cannot draft the binding (ai-draft-kinds.ts:401-406).
9. (e) Recorded IDs replay verbatim (apply/billing-binding.ts:298; control kills). A taken ID refuses
   before anything is written, so a re-derived ID cannot rebind another plan. A retired invoice type appears
   to map to RETIRED_TARGET (packages/customization/src/upgrade-replay.ts:379-422); only the billed type is tested.
10. (f) "Name" means the invoice type's first field, whatever its label (apply/billing-binding.ts:459-473;
   apply/record-type.ts:73-75); the preview prints the real label. Only the drafts document type and
   its line table are touched. Binding onto a live invoice type fails at compile and saves nothing; the
   owner sees the compiler's retype message (owed, record :57).
11. (g) Run 47615431499: all eight controls killed as declared and restored (:154 and :199 share a body, so
   exactness rests on the name pattern). supply-seam-no-default still kills; draftLinesProblem moved byte for byte.
12. (h) Run 47615433184: success on ef27ee61a (checked); the tip adds one record-only commit. Design §12
   covers five businesses; 1a's tests name two. No first-party or brand names in the added code, by reading.

THE BUTTON
With 1a an owner cannot press "Generate charges" on a record page. The member adds no page action and
no label (record :58). It runs through the operation gateway, and per the record through the assistant,
each with a person's confirmation. Smallest piece for the walkthrough: when `drafts` is set, the member
also labels the Generate action and adds one record-page action on the billed type that calls it with
the record ID and revision, as apply/link.ts:195-214 and apply/lifecycle.ts:307-335 add page actions.
The web confirm step for humanRequired actions exists (apps/web/src/surface-runtime.ts:2900-2916).

COULD NOT VERIFY
- Nothing was run locally (no pnpm); DEFECT 1 is by reading the parser order.
- Whether a pop-up button (addPopupActionRevision) can already target Generate, which would need no code.
- The assistant session end to end; what name a person sees when confirming an unlabelled action.
- Quote amounts for DEFECT 3; the policy evaluator below the gateway; CI jobs beyond a non-green filter.
```

## Orchestrator ruling
- Fix DEFECTS 1-5 as the review says.
- THE BUTTON, owner rule 'building blocks: if the block exists use it, otherwise add it': do NOT hand-build a button. The block exists: addPopupActionRevision puts a command-bar button on a record page for any operation that has a single-step record Task on the surface (packages/canonical-model/src/popup-actions.ts:254-300). When drafts is set, bindRatePlan labels the Generate action ('Generate charges') and adds a single-step record Task on the billed type's record surface (recordId and expectedRevision bound from the record, as apply/link.ts:195-214 and apply/lifecycle.ts:307-335 add page actions), so popupOptions offers it. Test: popupOptions lists Generate for the billed type; an owner adds the button with addPopupActionRevision, it compiles, and pressing it (person-confirmed) drafts the invoice. Decide whether publish/override/assign prices also get labels/Tasks, say why in the record.
- Merge origin/main (PR #196 test D landed) and flip the BILLING-BINDINGS assertions in test/unit/rental-customize-discovery.test.ts and docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md (A13).
