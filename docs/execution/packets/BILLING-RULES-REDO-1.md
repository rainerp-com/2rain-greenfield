# BILLING-RULES-REDO-1 — pricing rules on owner-built priced lines: no charge, percent off, amount off; half-even; posted exactly

Status: Built (merged at a0467518e); integrated batch-241 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50240439658
Lane 2026-12-18, `packet/BILLING-RULES-REDO-1` from `claude/batch-239` at `357561176`. Tier Critical (money); no §4 Critical path touched.
No migration. Operation reader rung 128 (`LINE_PRICING_OPERATION_READER`; 127 on its base, renumbered at the batch-241 merge because LINKED-MOVE-REDO-1 also took 127).
Redo of PR #259 (design PR #240), which is not merged. #259 hung rules on the X5 Bill button with its own v6 key and migration; this redo adds one
optional member to the existing stored derived value, so it works on any owner-built document with priced lines, purchase or sale, with no new key or migration.

## Claims
1. `addDerivedValue` "derived" takes an optional `pricing` member { noChargeFieldId, percentOffFieldId, amountOffFieldId } on a line's money amount.
   The expression is the gross, for example quantity x unit price (`line-pricing.ts`, `priceLine`).
2. Order: no charge (ticked = 0), then percent off (0..100), then amount off. Computed exactly from the unrounded gross and rounded once,
   half to even (`roundHalfEven`), to the amount's scale. The binder requires that scale to equal the currency's minor unit (`bindingMinorUnit`).
3. A percent outside 0..100, a negative amount off, a negative gross or a discount larger than the line leaves the amount blank. It is never
   clamped. Issue then refuses `openItem.lineAmountMissing`, so a guessed amount never posts.
4. The binder refuses by name a no-charge field that is not yes/no, a percent field with money or a unit, an amount off in another currency, a rule reading
   the amount itself or a computed field, no rule at all, and half-even without pricing (or pricing without it) (`pricingRefusal`).
5. Stored, pinned in `derivedFields` (`pricing`, `rounding: halfEven`) and evaluated on every line write by the existing interpreter path
   (`evaluateDerivedField`). An input change re-prices (`derivedOperandsChanged`). Issue and posting read the stored amounts, so stored lines,
   document total and journal agree to the cent.
6. A rule never changes an issued document. The open-item core freezes lines at issue (draft-only header guard; the edit is refused). A changed rule is a changed
   stored computation, refused while the line type holds records (`changedStoredComputations` compares the whole entry, `pricing` included).
7. A release declaring pricing takes rung 128 (`declaresLinePricing` in `postingOperationReaderFloors`). An older runtime refuses it instead of ignoring the rules.
8. One path for AI and Customize: the scripted drafter emits the same `addDerivedValue` change the manual path records (same schema and guidance). The
   preview names every rule, the rounding and "Documents already issued keep their amounts." Draft, approve and activate go through the
   Customize service, including release verification.

## Decisions
- Extended `derivedDecimals` rather than porting #259's `billingRuleSets`: one evaluation site, existing pins, admission and freeze; no new AI exception.
- Half-even (brief) replaces #259's half-up; half-even is admitted only on a priced line, so every existing derived value keeps its rounding byte for byte.
- An invalid input blanks the amount instead of refusing the save. Release verification writes arbitrary probe values, and a refusal would fail verification.
- Rule inputs must be entered fields (not derived), so evaluation order needs no new edges; the pricing operands join the order check anyway.

## Slices
S1 (this): percent and fixed discount and no charge, preview/approve/activate, exact posting on one purchase (payable bill) and one sale (receivable invoice).
Follow-ups (not built): header or customer-level percent (a rule reading the header or counterparty); conditional rules; amending a rule on a line
type that already has records (needs the derived backfill, owed since X12); a separate discount journal leg; rules on X5 Bill-generated lines; a Customize screen panel.

## Controls (`test/evidence/BILLING-RULES-REDO-1.expected-red.json`)
- `line-pricing-discounted-amount-posts`: runtime ignores the pinned rules -> claim 5 (discounted amount posts un-discounted).
- `line-pricing-half-even-no-drift`: half-up in `roundHalfEven` -> claim 2 (rounding drift of one minor unit accepted).
- `line-pricing-rule-never-edits-posted`: admission compares formulas only -> claim 6 (rule edits a posted document).
All 3 reproduced with exactly their declared kills and restored (`expected-red.mjs run`, PostgreSQL 16 shim) at `5c3740644`
(first at `42942b361`, same entry). The half-even entry kills 3 unit tests and both PostgreSQL tests.

## Gates
Local (Node 22, PostgreSQL 16 shim), at `5c3740644`: typecheck and build typecheck clean; eslint and prettier clean on touched files; `regen-shared --check` current.
Unit core 2525/2525 (`test:unit:core` list; line-pricing 6/6 after the typing fix). PostgreSQL `line-pricing-posting` 2/2 (55 s + 93 s).
Architecture: 32 files green. Not green here, sandbox only (root user, no Docker, outside this diff): dependency-boundaries Docker lifecycle (4),
repository-hygiene matrix lock (docker ps), test-lock-observability unwritable lease (2). Language coverage: 4 new kinds decided (decisions/BILLING-RULES-REDO-1.json).
Not run: full CI, unit walkthroughs, browser suites, other PostgreSQL shards.

## Test it yourself
1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize, add a document type with a currency, an account link,
   a Draft-Open-Settled-Void lifecycle and lines with Quantity (decimal), Unit price (money), Percent off (decimal), Amount off (money),
   No charge (yes/no) and Amount (money). Make it an open item over its lines' Amount and give it a posting account (`test/helpers/line-pricing-fixture.ts`).
2. Compute Amount as Quantity x Unit price with pricing (the fixture's `pricingChange`). The preview reads "Prices “Amount” … 0 when “No charge” is
   ticked, then less the percent in “Percent off” (0 to 100), then less the amount in “Amount off”, rounded once half to even". Approve and activate.
3. Add lines: 1 x 10.25 at 50% gives 5.12 (half to even); 4 x 2.50 at 10% less 0.25 gives 8.75; tick No charge gives 0; Percent off 150 gives a blank amount, and Issue
   refuses until it is fixed. Issue: the journal posts the sum of the stored amounts. Try to edit an issued line: refused.

## Review

Review: ACCEPT with one medium defect, being fixed in a follow-up. A gross that contains a division is rounded twice, by at most one cent; the stored amount equals the posted amount. Reader rung after integration: line pricing 128.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BILLING-RULES-REDO-1","base":"357561176e49d9221cf1c4949e28b3ce22f8dc66","head":"5c374064484b764d7a901130e34751059b58f0df","changedPaths":["package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/line-pricing.ts","packages/canonical-model/src/line-totals-schema.ts","packages/canonical-model/src/line-totals.ts","packages/canonical-model/src/reader-rungs.ts","packages/customization/src/apply/derived-value.ts","packages/customization/src/derived-value.ts","packages/customization/src/render.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BILLING-RULES-REDO-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/BILLING-RULES-REDO-1.json","test/helpers/line-pricing-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/line-pricing-posting.test.ts","test/unit/line-pricing.test.ts"],"symbols":[{"path":"packages/canonical-model/src/line-pricing.ts","name":"priceLine"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"roundHalfEven"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"bindingMinorUnit"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"declaresLinePricing"},{"path":"packages/canonical-model/src/line-pricing.ts","name":"LINE_PRICING_OPERATION_READER"},{"path":"packages/canonical-model/src/line-totals.ts","name":"evaluateDerivedField"},{"path":"packages/canonical-model/src/line-totals.ts","name":"derivedOperandsChanged"},{"path":"packages/canonical-model/src/line-totals.ts","name":"parseCompiledDerivedFields"},{"path":"packages/canonical-model/src/line-totals.ts","name":"bindLineTotals"}]}
```
