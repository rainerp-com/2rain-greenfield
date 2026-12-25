# BILLING-MANY-1 — a record type carries several named billing bindings, drafted by one button onto one invoice

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50964737678
Branch `packet/BILLING-MANY-1`, main (batch 249) merged in. Gap G10. Money: Critical. No migration, no new grant. One reader rung, surface 119.

## Scope
- Existed: `bindRatePlan` bound one plan to an owner-built type; a second was refused (R3). Coverage and the "never twice" key are kept per (record, plan) (0082); time is exact fractions, money rounded once.
- Built: an optional `binding` name on the one member, for the form and the AI drafter alike; one Generate per record type drafts every binding.
- Follow-ups: signed-in Builder form, price form, owner journey, G10 retirement; words on each line (L10); time on two tracked slots, with an unused slot said to be nothing due; a collect button beside a binding (still "bill it one way").

## Fix round 1 (review REVISE at 016ef8f5b)
- **D1** `billedTwiceProblem` (`billing-binding.ts`), asked by apply AND the drafter before the "name this binding" advice: time beside time, or the same meter stream, is refused in words (at bind time; across a rollback only since round 2, B1). "Put both rates in one plan" is proved by a unit case (two time rates, one plan, 210.00 + 28.00).
- **D2, preferred fix.** The record type's one Generate drafts every binding in one transaction, plan ID ascending, all or nothing, one invoice. A named binding joins it: no action, page Task or Generate grant of its own. A binding that cannot draft stops all: "Nothing was drafted. The charges under rate plan “agreement-fees” cannot be drafted: no price is published for it yet." Same single posting path; the caller needs every binding's quote grant (nothing widened). First binding's bytes unchanged but for that action text (unit). The compiler refuses two Generates, two customers or two currencies for plans drafting one type onto one invoice type.
- **D3** Every binding's coverage row is locked, in that order, before any coverage is read. No 40P01 in any run.
- **L1, L2, L3, L4, L6, L9** fixed: drafter rule; preview names the binding, the real buttons, the other plan, the shared invoice and the held-back rule for advance charges; "Publish fees prices"; names of at most 23 characters; design note.
- **L5, ruled.** An agreed start and no end bills each finished period (ten-day start: one week 210.00 and the fee). No agreed start bills nothing and says so (new `billing.startNotAgreed`). Both tested for time and fee.
- **L7, L8 gone with D2:** one press re-drafts both after an edit (PG "the agreement changed"); no fees Generate grant exists (unit: only quote and publish grants added).
- **L10 listed, not done:** needs a declared description field on the line type and quantity and rate carried from the quote; not one additive change.

## Fix round 2 (review REVISE at e9d6df7bf)
- **B1, silent.** Reproduced red through the real path: release 1 lists the plan, release 2 binds it, 210.00 issued, the product's own rollback (accepted, not refused), another time plan bound, Generate: a second 210.00. Now coverage is known only under a plan this Generate drafts (batch 251, review r3 N4: a plan bound for quotes only does not count; PostgreSQL case and control `bm1-quote-only-plan-known`). That alone did not close it: a plan ID used again WITH the invoice, for a fee not due yet, still hid its old days and they were billed twice (batch 251L, review B1). Since then a live line whose component the drafted version does not have is refused too; a component ID used again for another kind of charge is refused since BILLING-FOLLOWUPS-1, when a drafted plan would bill the same work or days again. The refusal names the old plan, says nothing was drafted, and the way out: void that invoice (issue it first if a draft). An old draft whose record was edited since can be neither issued nor voided: its way out is to roll the new binding back and bind the old plan again (review r3, N1). Tested for an issued and a drafted week, the way out, and a record the old plan never billed. Design note 5.3, door 2 and R3b corrected.
- **B2, option (a).** Time beside time is refused whatever the slots, in apply and the drafter. The unit case that accepted two slots, and the matching line in the double-billing check, are turned around because the ruling withdrew the exception: with one slot unused, nothing could ever be drafted. No other test was turned (one recorded sentence changed, see Decisions).
- **No hand-over** has its own sentence. PostgreSQL: possession time beside a fee drafts nothing before the hand-over, both after the return.
- **N1.** A second fixed fee under a component ID already bound is refused; its own ID is accepted. One-off fees too: ADR-0083 says "service and charge component" with no kind excepted.
- **N2** "no published price applies on the date it needs one". **N3** one preview sentence: older records get the new charges too. **N4** only errors known to be billing answers are worded, so a lost connection or pool timeout passes unchanged. **N5** a period that ends before it starts, and dates off the charged periods, say so. **N6** "onto a draft": the action text of a single binding changed too, so a release rebuilt from its changes differs from main in that one string (published releases keep theirs).
- **Round 1 statements this corrects:** D1 held only while the first binding stayed live; the two-slot exception bound but could not be billed; "names that binding and why" was not true for a unit never handed over or an invalid period.

## Controls (`test/evidence/BILLING-MANY-1.expected-red.json`, all 11 run red and restored on the final product code, 7ea69ce83)
- Silent harm: `bm1-time-billed-twice` (D1, B2, 4 unit), `bm1-fee-billed-twice` (N1, 3 unit), `bm1-rolled-back-plan-known` (B1, 3 PG), `bm1-other-binding-not-drafted` (D2, 9 PG), `bm1-refused-binding-skipped` (all or nothing, 2 PG), `bm1-sibling-drafts-not-offered` (a binding added later, 1 PG), `bm1-started-day-prorated` (existing engine, 1 PG).
- D3: `bm1-coverage-read-before-lock` (1 PG). Without the queue the second press is refused aloud by the unique supply key, so it shows the queue, not a silent double bill.
- Re-described as the review asked: `bm1-binding-name-not-in-ids` (distinct IDs), `bm1-stale-lines-kept` and `bm1-line-role-from-other-binding` (test-strength mutations).
- Re-pointed in round 1 and re-run red on the same code: `bb1a-generate-confirmation-none`, `bb1b2-use-cursor-fence-removed`.

## Gates (round 2, lane, Node 22.22.2, sandbox PostgreSQL 16)
- typecheck, eslint and prettier on touched files clean; `regen-shared --check` current; `expected-red validate` OK.
- PostgreSQL: `billing-binding-rollback` 6/6 (new), `billing-many-possession` 1/1 (new), `billing-many-bindings` 12/12, `billing-binding-button` 5/5, `billing-binding-interval` 4/4, `billing-binding-possession` 15/15, `billing-drafts` 8/8, `billing-supply-posting` 3/3, `billing-supply-tax` 5/5, `billing-terms-compiler` 14/14, `rental-invoice-journey` 5/5.
- Unit, integration, compiler, architecture: the 165 files that touch billing, Customize or the shared lists; all pass except three architecture cases that fail the same on untouched main a90d7caec in this sandbox (`repository-hygiene` "matrix lock", two "cannot record its lease" in `test-lock-observability`).
- **Time zones.** The lane's runs gave the sandbox's PostgreSQL a UTC-7 rule for America/Edmonton, because Node's own zone data was older. Batch 250 carries the zone data (`zone-data/`), so that rule is dropped: batch 251's runs use both sides' real data.

## Not verified
- Full CI. The signed-in owner journey (next packet). A price that starts too late, and a lost connection, on PostgreSQL (unit only). A binding refused for a missing quote grant (code only).

## Decisions
- A reader rung: an older reader would draft the first plan only, without a word.
- Bindings that draft must share one currency (one invoice has one); refused in words.
- The packet's own two-button assertions were replaced, because the ruling removed the second button.
- `logistics-discovery`: L13b still refuses; its sentence now names the repeated fee (N1). L13c (this packet's case) repeated the first sheet's pickup fee, so its extra fee got its own ID; it still applies and compiles.
- The packet's three PostgreSQL files moved to a new shard (185 in batch 251): 130 was already over its time budget.
- A used binding name is refused before the double-billing check, so an existing case keeps its sentence.
- With one binding only, a unit never handed over still shows the engine's own text, as on main.
- The customer-changed case re-points the link in SQL: no released action does.
- Edited outside my topic: `customize-screen.ts` (name length), `billing-quote.ts` (two refusals said plainly).

## Test it yourself
1. `node --import tsx --test test/unit/billing-many-bindings.test.ts` (seconds).
2. With PostgreSQL: `node --import tsx --test test/postgres/billing-many-bindings.test.ts` (about a minute).
3. In Customize: bind a daily plan to a record type with an invoice, then a one-off fee plan named "fees". Publish both prices. Press Generate charges once: one draft invoice, two lines. Press again: nothing new. Try a second daily plan: it is refused.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILLING-MANY-1", "base": "a90d7caece7e5efa2e98f49c2f746c1adbc59818", "head": "a484d758f4bc77efaa2bda0bc32ffc17962b4419", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "docs/design-notes/BILLING-1-s3b.md", "docs/design-notes/BILLING-BINDINGS.md", "package.json", "packages/canonical-model/src/billing-charge-set.ts", "packages/canonical-model/src/billing-evidence.ts", "packages/canonical-model/src/billing.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/compiler/src/billing.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/billing-binding.ts", "packages/customization/src/authoring-rules.ts", "packages/customization/src/billing-binding-draft.ts", "packages/customization/src/billing-binding.ts", "packages/customization/src/render.ts", "packages/domain/src/billing/service-use.ts", "packages/postgres-provider/src/billing-generate.ts", "packages/postgres-provider/src/billing-quote.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILLING-BINDINGS-1A.expected-red.json", "test/evidence/BILLING-BINDINGS-1B2.expected-red.json", "test/evidence/BILLING-MANY-1.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/billing-binding-rollback.test.ts", "test/postgres/billing-many-bindings.test.ts", "test/postgres/billing-many-possession.test.ts", "test/unit/billing-many-bindings.test.ts", "test/unit/logistics-discovery.test.ts"], "symbols": [{"path": "packages/customization/src/billing-binding.ts", "name": "BindingNameSchema"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingStem"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingWords"}, {"path": "packages/customization/src/billing-binding.ts", "name": "deriveBindingIds"}, {"path": "packages/customization/src/apply/billing-binding.ts", "name": "bindRatePlan"}, {"path": "packages/customization/src/billing-binding-draft.ts", "name": "ratePlanBindingTargets"}, {"path": "packages/customization/src/billing-binding-draft.ts", "name": "draftRatePlanBinding"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "BILLING_GENERATE_FACTORY"}, {"path": "packages/customization/src/billing-binding.ts", "name": "billedTwiceProblem"}, {"path": "packages/customization/src/billing-binding.ts", "name": "billedWork"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingNameOf"}, {"path": "packages/canonical-model/src/billing.ts", "name": "BILLING_SHARED_GENERATE_READER"}, {"path": "packages/canonical-model/src/billing.ts", "name": "hasSharedBillingGenerate"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "bindingRefused"}]}
```
