# BILLING-MANY-1 — a record type carries several named billing bindings, drafted by one button onto one invoice

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILLING-MANY-1`, main (batch 249) merged in. Gap G10. Money: Critical. No migration, no new grant. One reader rung, 119 (provisional).

## Scope
- Existed: `bindRatePlan` bound one plan to an owner-built type; a second was refused (R3). Coverage and the "never twice" key are kept per (record, plan) (0082); time is exact fractions, money rounded once.
- Built: an optional `binding` name on the one member, for the form and the AI drafter alike; one Generate per record type drafts every binding.
- Follow-ups: signed-in Builder form, price form, owner journey, G10 retirement; words on each line (L10); a collect button beside a binding (still "bill it one way").

## Fix round 1 (review REVISE at 016ef8f5b)
- **D1** `billedTwiceProblem` (`billing-binding.ts`), asked by apply AND the drafter before the "name this binding" advice: time beside time, or the same meter stream, is refused in words. Exception: time possessed on two different slots. "Put both rates in one plan" is proved by a unit case (two time rates, one plan, 210.00 + 28.00).
- **D2, preferred fix.** The record type's one Generate drafts every binding in one transaction, plan ID ascending, all or nothing, one invoice. A named binding joins it: no action, page Task or Generate grant of its own. A binding that cannot draft stops all: "Nothing was drafted. The charges under rate plan “agreement-fees” cannot be drafted: no price is published for it yet." Same single posting path; the caller needs every binding's quote grant (nothing widened). First binding's bytes unchanged (unit). The compiler refuses two Generates, two customers or two currencies for plans drafting one type onto one invoice type.
- **D3** Every binding's coverage row is locked, in that order, before any coverage is read. No 40P01 in any run.
- **L1, L2, L3, L4, L6, L9** fixed: drafter rule; preview names the binding, the real buttons, the other plan, the shared invoice and the held-back rule for advance charges; "Publish fees prices"; names of at most 23 characters; design note.
- **L5, ruled.** An agreed start and no end bills each finished period (ten-day start: one week 210.00 and the fee). No agreed start bills nothing and says so (new `billing.startNotAgreed`). Both tested for time and fee.
- **L7, L8 gone with D2:** one press re-drafts both after an edit (PG "the agreement changed"); no fees Generate grant exists (unit: only quote and publish grants added).
- **L10 listed, not done:** needs a declared description field on the line type and quantity and rate carried from the quote; not one additive change.

## Controls (`test/evidence/BILLING-MANY-1.expected-red.json`, all 9 run red and restored)
- Silent harm: `bm1-time-billed-twice` (D1, 4 unit), `bm1-other-binding-not-drafted` (D2, 9 PG), `bm1-refused-binding-skipped` (all or nothing, 2 PG), `bm1-sibling-drafts-not-offered` (a binding added later, 1 PG), `bm1-started-day-prorated` (existing engine, 1 PG).
- D3: `bm1-coverage-read-before-lock` (1 PG). Without the queue the second press is refused aloud by the unique supply key, so it shows the queue, not a silent double bill.
- Re-described as the review asked: `bm1-binding-name-not-in-ids` (distinct IDs), `bm1-stale-lines-kept` and `bm1-line-role-from-other-binding` (test-strength mutations).
- Re-pointed, same mutation: `bb1a-generate-confirmation-none`, `bb1b2-use-cursor-fence-removed`. Both re-run red, with `bb1a-generate-grant-reuses-create` and `bb1a-generate-task-dropped`. `bm1-other-binding-not-drafted`, `bm1-refused-binding-skipped` and the fence control ran on the final code; the others one or two commits earlier (error mapping and wording changed since).

## Gates (lane, Node 22.22.2, sandbox PostgreSQL 16)
- typecheck, eslint and prettier on touched files clean; `regen-shared --check` current.
- Unit, compiler, integration, architecture: 16 files, one failure, `repository-hygiene` "matrix lock and legacy-process waits", which fails the same on untouched main a90d7caec.
- PostgreSQL: `billing-many-bindings` 12/12 (11 cases); `billing-binding-button` 5/5, `billing-binding-interval` 4/4, `billing-drafts` 8/8, `billing-supply-posting` 3/3, `billing-supply-tax` 5/5, `billing-terms-compiler` 14/14, `billing-terms-quote-gateways` 1/1, `billing-terms-cycle-journeys` 6/6; (tz) `rental-invoice-journey` 5/5, `billing-binding-possession` 15/15, `combined-business-rental` 3/3.
- **Sandbox time zones.** System tzdata 2026f puts America/Edmonton at UTC-6 since November; Node 22.22.2 bundles 2025c (UTC-7). Unaligned, `rental-invoice-journey` and `billing-binding-possession` fail, and fail on untouched main a90d7caec too. The runs marked (tz) gave PostgreSQL the UTC-7 rule. A deployment mixing such versions would move day boundaries by an hour: orchestrator to file.

## Not verified
- Full CI. The signed-in owner journey (next packet). Two slots billed on PostgreSQL (unit only). A binding refused for a missing quote grant (code only).

## Decisions
- A reader rung: an older reader would draft the first plan only, without a word.
- Bindings that draft must share one currency (one invoice has one); refused in words.
- The packet's own two-button assertions were replaced, because the ruling removed the second button; no older test changed.
- The customer-changed case re-points the link in SQL: no released action does.
- Edited outside my topic: `customize-screen.ts` (name length), `billing-quote.ts` (two refusals said plainly).

## Test it yourself
1. `node --import tsx --test test/unit/billing-many-bindings.test.ts` (seconds).
2. With PostgreSQL: `node --import tsx --test test/postgres/billing-many-bindings.test.ts` (about a minute).
3. In Customize: bind a daily plan to a record type with an invoice, then a one-off fee plan named "fees". Publish both prices. Press Generate charges once: one draft invoice, two lines. Press again: nothing new. Try a second daily plan: it is refused.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILLING-MANY-1", "base": "a90d7caece7e5efa2e98f49c2f746c1adbc59818", "head": "fca421f4ebf829033da25b453e9f8b74eaae5930", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "docs/design-notes/BILLING-BINDINGS.md", "package.json", "packages/canonical-model/src/billing-evidence.ts", "packages/canonical-model/src/billing.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/billing.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/billing-binding.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/billing-binding-draft.ts", "packages/customization/src/billing-binding.ts", "packages/customization/src/render.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILLING-BINDINGS-1A.expected-red.json", "test/evidence/BILLING-BINDINGS-1B2.expected-red.json", "test/evidence/BILLING-MANY-1.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/billing-many-bindings.test.ts", "test/unit/billing-many-bindings.test.ts", "test/unit/logistics-discovery.test.ts"], "symbols": [{"path": "packages/customization/src/billing-binding.ts", "name": "BindingNameSchema"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingStem"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingWords"}, {"path": "packages/customization/src/billing-binding.ts", "name": "deriveBindingIds"}, {"path": "packages/customization/src/apply/billing-binding.ts", "name": "bindRatePlan"}, {"path": "packages/customization/src/billing-binding-draft.ts", "name": "ratePlanBindingTargets"}, {"path": "packages/customization/src/billing-binding-draft.ts", "name": "draftRatePlanBinding"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "BILLING_GENERATE_FACTORY"}, {"path": "packages/customization/src/billing-binding.ts", "name": "billedTwiceProblem"}, {"path": "packages/customization/src/billing-binding.ts", "name": "billedWork"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingNameOf"}, {"path": "packages/canonical-model/src/billing.ts", "name": "BILLING_SHARED_GENERATE_READER"}, {"path": "packages/canonical-model/src/billing.ts", "name": "hasSharedBillingGenerate"}]}
```
