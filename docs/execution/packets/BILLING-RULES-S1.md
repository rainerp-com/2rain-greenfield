# BILLING-RULES-S1 — billing rules on Bill: no charge and percent off, netted once, fenced, voidable at 0.00

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48505096042

Cloud lane, 2026-12-10, `packet/BILLING-RULES-S1` from `origin/packet/X5-DOCGEN-2` `5a07d238` (slice 1 needs X5's
`docgen-bill.ts`, 0139 and the issue fence; merge `origin/main` once X5-DOCGEN-2 lands; nothing pushed to X5).
Design `docs/design-notes/BILLING-RULES.md` (AMENDED, A1-A12) slice 1. **Tier Critical (money)**: migration
`0139_open_item_supplied_adjustments.sql` (next after main 0137 and X5 0138), executor void
and issue fence (`open-item-capability-executor.ts`), `.github/workflows/ci.yml` (shard 89). Surface rung
`BILLING_RULE_SET_SURFACE_READER` 108 (renumber-rungs: follows origin/main). PostgreSQL shard 89. Stop taken: (c), an inherited CI red (Gates).

## Claims

1. `declareBillingRules` (Customize member, v6 key `billingRuleSets`, one per billed type, a second replaces it):
   `noCharge` (zeroLine | omit) and `percentOff` (literal, header field or customer field) over `allLines`, `roles` or a
   line `choice`; conditions `checked` / `choiceIn` / `all` on header, line or customer, three-valued (blank never
   matches). One binder for apply and compiler (C14); refusals in plain sentences.
2. The rules stage (`canonical-model/src/billing-rule-set.ts` binder, `billing-rule-stage.ts` pure stage): no charge
   first, then percents compound on the exact gross and the line is rounded once, half up (C1); steps sum to gross − net.
3. Bill runs the stage between the line's gross and the draft: a rule-zeroed line is drafted at 0.00 and consumed
   (door R10; a line whose own amount is 0 is still skipped, N6); `omit` drafts nothing; the press names each effect.
4. Every header and customer field a rule reads joins the row's `header_fence` (customer cells on the customer record,
   held FOR SHARE last, after X5's locks); the issue fence reads a tenant-wide cell (C4). The rules digest joins the
   Bill declaration digest, so a rule edit re-drafts drafts and never touches issued rows (C5).
5. Evidence (0139): `open_item_supplied_lines.adjustments {grossCents, steps, netCents, companionOf}`, CHECK net ≤ gross,
   ≤ 12 steps, in the immutability comparison; issue and posting never read it. Issue posts nets; no discount leg (R1).
6. A1: void accepts a `settled` item whose total is 0 with nothing applied: it posts nothing (0083 zeroTotal branch),
   releases the supplied rows, and the next press bills them (C15). Any other settled item still refuses `notOpen`.
7. A7: `billFenceKeys` no longer slices; the binder counts the Bill button's cells and the rule set's at either member's
   apply (C16), and the press refuses `billingRules.fenceOverflow` rather than slicing.
8. A6: the approval preview lists, for every field a rule reads, the staff roles that can write it today (C17).

## Decisions

- The pure stage lives in `canonical-model` (not `packages/domain/src/billing/rules.ts` as §2 named): the press law
  refuses generic code importing `packages/domain` (PRESS013).
- Conditions are a closed subset of the validation predicate (checked, choiceIn, all); widening is additive.
- Rule IDs are derived from the source and the rule name (`billing_rule.custom_<type>_<name>`), replayed verbatim.
- A percent field of 0 applies as no change (no step); > 100 or > 4 places refuses `billingRules.percentBlank`.
- Drafter: not in slice 1 (`DRAFTER_EXCEPTIONS.declareBillingRules`, owner slice 2); C13 holds (nothing is drafted).

## Controls

`test/evidence/BILLING-RULES-S1.expected-red.json` (7): round once (C1), zero consumed (C2), zero void (C15, A1),
customer fence (C4), rules digest (C5), fence cap over both members (C16, A7), writers listed (C17, A6). All 7 reproduced locally with exactly their declared kills and were restored
(`expected-red.mjs run`, PostgreSQL 16 through a local docker shim, a local uncommitted no-op 0138). Evidence run:
https://github.com/rainerp-com/2rain-greenfield/actions/runs/48482935752

## Gates

- Local: tsc (both configs), eslint and prettier on changed files, renumber-rungs --check, expected-red validate,
  module press law 75/75; unit 1403/1404 (the one red is the expected-red frozen-tree check, green once committed);
  PostgreSQL `billing-rules-bill` 5/5 and X5's `docgen-bill` 12/12 with 0140.
- Full CI on `42c273b5` (run above): red. Every database and browser job fails
  `migration stream must be contiguous: expected 0138, found 0139_open_item_consumed_once.sql` — X5-DOCGEN-2's own
  blocker, inherited by branching from it. Not fixable inside this slice without stacking another lane (refused).
- The one red of this slice's own making (language coverage, new `billingRuleSets` obligation kinds) is fixed in
  `76be8ee0` (`decisions/BILLING-RULES-S1.json`); X5's `documentGenerations[].target.lines.lock` kind is still owed by X5.
- To resume: once #233 and X5-DOCGEN-2 land, merge `origin/main`, renumber 0140, re-dispatch full CI.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize, apply X5-DOCGEN-2's work order
   and invoice (its record, steps 1-2), add *Warranty* (yes/no) to Work order and *Discount* (decimal, 4 places) to
   Client, then the change `test/postgres/billing-rules-bill.test.ts` `ruleSet()`; approve and activate. The preview
   lists the rules in order and who can write *Warranty* and *Discount*.
2. Set Acme's Discount to 10. Bill RP-4 (Hose 85.00, Labour 135.00): lines 76.50 and 121.50, "Customer discount";
   issue at 207.90: Cr revenue 76.50, Cr other income 121.50, Cr GST 9.90, Dr receivable 207.90.
3. On a new work order in Open tick Warranty and Bill: both lines 0.00; issue at 0.00: Settled, no journal entry.
   Untick Warranty: Bill says nothing new. Void the 0.00 invoice (no entry), Bill again: 121.50 and 76.50.
4. Draft another, change Acme's Discount to 20: Issue refuses (line source changed); Bill again re-drafts at 20%.

## Owed

- The "Billing rules" screen panel (§6), the drafter (slice 2), slices 2-6; a read after merge (Critical paths above).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-RULES-S1","base":"5a07d2385be530354669aa71df2c41298934ae0b","head":"76be8ee012d1632590e2f3aff41f994a5cc2f9b7","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","db/migrations/0140_open_item_supplied_adjustments.sql","docs/execution/packets/BILLING-RULES-S1.md","docs/execution/packets/X5-DOCGEN-2.md","package.json","packages/canonical-model/src/billing-rule-set-schema.ts","packages/canonical-model/src/billing-rule-set.ts","packages/canonical-model/src/billing-rule-stage.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/billing-rules.ts","packages/customization/src/apply/shared.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/billing-rules.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-diagnostics.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/BILLING-RULES-S1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BILLING-RULES-S1.json","test/helpers/reachability-producers.ts","test/postgres/billing-rules-bill.test.ts","test/unit/billing-rules.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts"],"symbols":[{"path":"packages/canonical-model/src/billing-rule-stage.ts","name":"applyBillingRules"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"billingRuleSetProblem"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"billFenceProblem"},{"path":"packages/canonical-model/src/billing-rule-set.ts","name":"ruleSetFieldWriters"},{"path":"packages/postgres-provider/src/docgen-bill.ts","name":"executeBill"},{"path":"packages/customization/src/apply/billing-rules.ts","name":"declareBillingRules"}]}
```

Resolved note (2026-12-10): the earlier STOP ("full CI cannot go green on this base: X5-DOCGEN-2's 0139 needs 0138 (LINK-SET-LATER-S2, #233, draft) on main") is resolved. X5-DOCGEN-2 renumbered 0139 -> 0138 (contiguous on main 0137); this packet merged the new `origin/packet/X5-DOCGEN-2` and renumbered 0140 -> 0139. Rungs follow main. Local: typecheck, build typecheck, eslint, prettier clean; billing-rules, customization-upgrade, ai-draft-gates and rental-discovery unit files 169/169; the shard 89 PostgreSQL file timed out locally on the fake-docker shim and is left to CI.

CI round 1 (run 48500325266, cancelled) ran before the schema snapshot was regenerated; snapshot regenerated for 0138+0139 and CI re-dispatched.

## Fix round 1 (review FIX, orchestrator rulings; no wrong-cents defect found)

1. A6: `ruleSetFieldWriters` also counts capability buttons that copy into a rule field (X5 Raise header and line
   mappings) and names each with its holders; the preview never prints "every role that can edit it" and says
   "No role can write this field today." when nothing writes. Test: a Technician holding only Raise is listed via it.
2. 0139 (was 0140, edited in place): CHECK requires `?& grossCents, netCents, steps` and an object; the supplier
   function stores a present `adjustments` as sent, so a non-object or JSON null is refused (23514), never NULL.
3. A1 pre-books: 0139 replaces 0102's `north_star_internal.open_item_post` with one widening: a void of an item whose
   total is 0 with nothing applied (`open_item_nothing_applied`) is not refused `voidBeforeBooks`, whatever the issue
   disposition. PostgreSQL: warranty Hose 85.00 + Labour 135.00 billed 0.00 before books start, books start, void
   posts nothing (`zeroTotal`), Bill drafts 220.00; a non-zero pre-books item still raises `voidBeforeBooks`.
4. Item 13: every Customize change re-checks the live rule sets at apply (`billingRuleSetsAfterChange`), not only the
   compiler; test: an unrelated change over a broken rule set is refused in the rule set's own sentence.
5. Test gaps: half up pinned at exactly .5 cent and just above (floor and half-even controls); claim 6 negative
   (a settled 94.50 item refuses `notOpen`); the customer FOR SHARE recheck raced through a held row lock; C17 asserts
   exact roles; `fenceOverflow` exercised through `executeBill` itself; omit, a 100%-from-field zero beside a charged
   line on one issued invoice, and a percent literal edited by a shipped change; reserved shards one per line;
   `db/schema.snapshot.json` regenerated (adjustments, header_fence, the new functions; the fresh-tenant snapshot
   reads only `north_star_module` and is unchanged).
6. Controls: 9 new (half-up ×2, writers-buttons, press-fence-overflow, prebooks-void, adjustments-keys,
   adjustments-not-coerced, settled-not-open, customer-lock-recheck); kills added to writers, zero-consumed,
   zero-void and digest. All 16 entries reproduced locally with exactly their declared kills, before the renumber
   (`expected-red.mjs run`, PostgreSQL 16 through the docker shim); `validate` OK after it.
7. Local: tsc both configs, eslint and prettier on changed files, unit 1408/1408, PostgreSQL `billing-rules-bill` 10/10.
