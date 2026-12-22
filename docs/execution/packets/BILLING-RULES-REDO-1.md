# BILLING-RULES-REDO-1 — pricing rules on owner-built priced lines: no charge, percent off, amount off; half-even; posted exactly

Status: Built (merged at 13dea37ff); integrated batch-244 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Lane 2026-12-18, `packet/BILLING-RULES-REDO-1` from `claude/batch-239` at `357561176`; fix lane 2026-12-18 (review items 1-6). Tier Critical (money). The fix lane touches one §4 Critical path, `release-verification-service.ts` (`derivedOperandValues`: pricing inputs get values that always price, so verification of a priced release is not refused); a Critical read is owed before queueing.
No migration. Operation reader rung 128 (`LINE_PRICING_OPERATION_READER`; 127 on its base, renumbered at the batch-241 merge because LINKED-MOVE-REDO-1 also took 127).
Redo of PR #259 (design PR #240), which is not merged. #259 hung rules on the X5 Bill button with its own v6 key and migration; this redo adds one
optional member to the existing stored derived value, so it works on any owner-built document with priced lines, purchase or sale, with no new key or migration.

## Claims
1. `addDerivedValue` "derived" takes an optional `pricing` member { noChargeFieldId, percentOffFieldId, amountOffFieldId } on a line's money
   amount; the expression is the gross (`line-pricing.ts`, `priceLine`). Order: no charge (ticked = 0), percent off (0..100), amount off.
2. Rounded once, half to even, at the currency's minor unit (`roundRatioHalfEven`, the one rounding site; the binder pins the scale). A gross
   that divides is carried as an exact ratio into pricing (`evaluateDerivedField`): 100.05 / 2 at 50% off stores 25.01, never 25.02.
3. A credit line (negative gross) keeps its sign; the discounts reduce its size and rounding is symmetric (-10.35 at 50% is -5.18).
   An open item still refuses a negative line at issue (`openItem.lineNegative`, unchanged); a document that is not issued stores it.
4. A percent outside 0..100, a negative amount off or a discount larger than the line refuses the save or edit on every document with
   `MODULE_DERIVED_PRICING_INVALID` "The line cannot be priced: <reason>" (`PRICING_INVALID`); never stored blank, never clamped.
5. The binder refuses by name a no-charge field that is not yes/no, a percent with money or a unit, an amount off in another currency,
   a rule reading the amount itself or a computed field, no rule, and half-even without pricing or the reverse (`pricingRefusal`).
6. Stored lines, total and journal agree to the cent: issue and posting read the stored amounts (bill and invoice, PostgreSQL).
7. Freeze, every document: pricing cannot be added or changed while the line type holds records. Refused at draft, approve and
   `service.activate` (kernel swap check, now tested through the service on an order that is never issued) and by the stored-computation
   comparison (whole entry, `pricing` included). Open items also lock lines at issue. The preview says exactly this.
8. Suppliers that write amounts directly never run the rules, so they refuse a priced line type by name (`PRICED_LINES_NOT_SUPPLIED`):
   X5 Bill (`billProblem`), billing-plan drafts in Customize (`billing-binding.ts`) and the compiler (`billingDraftProblem`). Raise uses
   the line create path and is priced. Release verification writes rule inputs that always price (percent 1..9.9, amount off 0).
9. Rung 128 floors any release declaring pricing. AI and Customize record the same `addDerivedValue` change (same schema and guidance).

## Decisions
- Fix lane: exact ratio (preferred option) instead of refusing a divide; the quotient's own declared rounding applies only without pricing.
- Fix lane: credit lines supported rather than refused, because a blank was the defect and issue already refuses negatives by name.
- Fix lane: an invalid input refuses the write (the earlier "blank" decision is reversed); verification probes were made pricing-valid.
- Extended `derivedDecimals` rather than porting #259's `billingRuleSets`; half-even only on a priced line, so others keep their bytes.

## Slices
S1 (this): no charge, percent and amount off, preview/approve/activate, exact posting on one purchase (bill) and one sale (invoice).
Follow-ups (not built): header or customer-level percent; conditional rules; amending a rule on a line type that has records (needs the
derived backfill owed since X12); a separate discount journal leg; pricing supplied (Bill / plan) lines; a Customize screen panel.

## Controls (`test/evidence/BILLING-RULES-REDO-1.expected-red.json`), all 6 reproduced and restored at `d8481d9f1`
- `line-pricing-discounted-amount-posts`: runtime ignores the rules -> claim 6 (discounted amount posts un-discounted).
- `line-pricing-half-even-no-drift`: half-up -> claim 2 (one-cent drift); kills 4 unit tests and both PostgreSQL tests.
- `line-pricing-rule-never-edits-posted`: admission compares formulas only -> claim 7 (rule edits a posted document).
- `line-pricing-quotient-rounded-once`: pricing reads the pre-rounded quotient -> claim 2 (25.02 instead of 25.01).
- `line-pricing-invalid-input-refused`: the runtime stops refusing invalid inputs -> claim 4 (line silently left out of a total).
- `line-pricing-activation-refuses-on-records`: the kernel swap check skipped -> claim 7 through `service.activate`.

## Gates (Node 22, PostgreSQL 16 shim, at `d8481d9f1`)
Typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` and `run` OK (6/6).
Unit `line-pricing` 9/9. PostgreSQL `line-pricing-posting` 2/2. Unit core list 2421/2443 in the shallow clone: all 22 failures were
`git show` of history missing there; after `git fetch --unshallow` those 11 files pass 265/265. Not run: full CI, browser suites,
other PostgreSQL shards (verification, billing and X5 Bill PostgreSQL files touch changed code: release verification probe values,
supplier refusals), architecture suite.

## Test it yourself
1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize build a document type with a currency, lines with
   Quantity, Unit price (money), Percent off, Amount off (money), No charge (yes/no) and Amount (money) (`test/helpers/line-pricing-fixture.ts`).
2. Compute Amount as Quantity x Unit price with pricing (`pricingChange`). The preview names each rule, "rounded once half to even", the
   refusals, and that rules cannot be added or changed while lines exist. Approve and activate.
3. 1 x 10.25 at 50% gives 5.12; -1 x 10.35 at 50% gives -5.18; Percent off 150 is refused "The line cannot be priced: Percent off is a
   number from 0 to 100." On an open item, Issue posts the sum of the stored amounts and issued lines refuse edits.
4. Draft and approve pricing on a second document type, save a line on it, then activate: refused, the saved amount unchanged.

## Review

Review of the first part: ACCEPT with one medium defect (a gross containing a division rounded twice, by at most one cent); this fix lane closes it (claim 2). Reader rung after integration: line pricing 128.

## Integration (batch 244)

Batch-244 integrator: Critical (money): `release-verification-service.ts` is a Critical path; the Critical read stays owed. Its Customize PostgreSQL test uses the larger install volume preset (commit 1a731fb2d).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-RULES-REDO-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"d8481d9f10cac82cb000611f23ae41cdcbbc8ef1","changedPaths":["package.json","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-pricing.ts","packages/canonical-model/src/line-totals-schema.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/billing.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/derived-value.ts","packages/customization/src/derived-value.ts","packages/customization/src/render.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-verification-service.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILLING-RULES-REDO-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BILLING-RULES-REDO-1.json","test/helpers/line-pricing-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/line-pricing-posting.test.ts","test/unit/line-pricing.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-pricing.ts","name":"priceLine"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"roundHalfEven"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"bindingMinorUnit"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"declaresLinePricing"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"LINE_PRICING_OPERATION_READER"},{"path":"packages/canonical-model/src/line-totals.ts","name":"evaluateDerivedField"},{"path":"packages/canonical-model/src/line-totals.ts","name":"derivedOperandsChanged"},{"path":"packages/canonical-model/src/line-totals.ts","name":"parseCompiledDerivedFields"},{"path":"packages/canonical-model/src/line-totals.ts","name":"bindLineTotals"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"roundRatioHalfEven"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"pricedLineEntities"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"PRICED_LINES_NOT_SUPPLIED"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"PRICING_INVALID"}]}
```
