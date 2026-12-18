# POSTING-RULES-1 — Declarative posting rules by account role for owner-built documents (slice 1)

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/POSTING-RULES-1` from `claude/batch-240` at `3071170a5`. Critical (money). No migration, no SQL, no grant or permission, no rung, no web form.

## Before: what existed, what was missing, what this slice builds
- Exists: owner documents post only through fixed engine shapes: the `documentPosting` engines (`packages/canonical-model/src/document-posting-engines.ts`: manual journal by account code, stock families) and open-item issue postings (`declareOpenItemPosting`, counter role only, `packages/customization/src/open-item-posting.ts`).
- Exists: the company account map (`platform.ledger_account_bindings`, role to account per company, 0093) and the one writer `ledger_write_entry` (closed period, exact mirror via `original_entry`).
- Exists only as a reserved slot: `postingRules` (`open-item.ts`, `targets.ts` exclusivity checks); ADR-0093 §2 names the member `addPostingRule`.
- Missing: any rule an owner attaches to an arbitrary record type that debits and credits by role from stored amounts.
- Built (smallest generic slice): the `postingRules` v6 key, the compiler's proof, the `addPostingRule` Customize member, the same kind in the AI drafter, and the pure run-time planner (difference from what is held, mirror, replay, refusals) with the journal preview.
- Left (follow-ups): see Filed.

## Claims
1. A rule names account roles only (core ADR-0093 roles less inventory asset, cost of sales, tax and opening balance); no rule field can carry an account (`posting-rule-schema.ts`, strict).
2. The compiler refuses a rule that is not balanced for every input: per amount term equal debit and credit reads, or one `balance` leg (`postingRuleBalances`, `postingRuleProblem`, called from `documentPostingReleaseProblem`).
3. The compiler refuses: non-stored or non-exact amounts (precision > 18, scale > 4), amounts from another record type, a line leg without a company-scoped parent-child line table, a source type that is not company owned, a subledger role without `openItem` and a required stored party link (and `openItem` on any other role), a dimension on a non-income/expense role or an undeclared dimension type, a posted state outside the type's lifecycle or equal to its initial state, a type already posted by an open item, open-item posting or document-posting block.
4. The planner resolves a role only through the document company's own designation; another company's designation is invisible (`roleUnmapped`), a designation pointing at another company's account refuses (`foreignAccount`), as do inactive accounts, missing designations (never a default), ambiguous ones and a company mismatch.
5. The plan is the desired position (legs while in a posted state, else nothing) minus what is held: a replay of a posted version plans nothing; an edit plans only the difference; leaving the posted states plans the exact mirror (same accounts, amounts, parties, dimensions; every side flipped).
6. Amounts convert to whole minor units exactly or refuse (`fractionalMinorUnit`); negative amounts post on the opposite side; a closed date, a date before books start and an unknown currency refuse; the result is re-checked balanced before it is returned.
7. The Customize member and the drafter produce the identical recorded patch (`draftPatchFromRequest` test); upgrade replay admits the kind and names a retired type `RETIRED_TARGET`.

## Decisions
- ADR-0093 §2 shape over the brief's wording where they differ: state-held position (difference posting) instead of an event per step; amounts only stored values (no calculated displays). Recorded here.
- Posted states are lifecycle state IDs (the machine stores state, not a field); the initial state is refused so a named step reaches every posted state.
- Slice 1 rules bind nothing into a release (like P2P-1's match rule): a compile-time "pending" refusal broke the rule that every Customize kind replays and compiles, and the runtime has no projection to refuse from. Pre-tenant (ADR-0066), so no tenant depends on them; slice 2 is the gate.
- One rule per record type (added rules, successors and `endPostingRule` are ADR-0093 follow-ups).
- Rule ID derived from the type (`<ns>:posting.custom_rule_<sha256/32>`), version 1; the request key is one per (document version, rule version).

## Controls (`test/evidence/POSTING-RULES-1.expected-red.json`, all killed in lane)
- `posting-rule-unbalanced-admitted` -> claim 2 (killed: unbalanced rule refused on apply and at compile).
- `posting-rule-foreign-company-account` -> claim 4 (killed: never resolves another company's account).
- `posting-rule-replay-posts-twice` -> claim 5 replay (killed: replay plans nothing; edit posts only the difference).
- `posting-rule-reversal-not-mirror` -> claim 5 mirror (killed: exact mirror; edit difference).

## Gates (lane)
Typecheck green; eslint and prettier clean on touched files; `regen-shared --check` current; language coverage obligations declared (`decisions/POSTING-RULES-1.json`). Unit: `posting-rule` 11/11. Neighbours (customization-upgrade, three ai-draft files, two-stage draft, ai-coverage, compiler document-posting, open-item posting and customize, document-tax customize, reader-rung registry, normalization, customization): 306/316 in one run, the 10 red all `customization.test.ts` fixtures reading commit `9853af4f` absent from the shallow clone; fetched, that file passed 78/78. No PostgreSQL file added or touched. Full CI rides the batch.

## Test it yourself
```
node --import tsx --test test/unit/posting-rule.test.ts
node test/helpers/expected-red.mjs run --manifest test/evidence/POSTING-RULES-1.expected-red.json
```
In plain terms: the test builds a Deposit type (Held, Forfeited, Returned) and a Cost transfer type with lines in Customize, attaches "while Forfeited: debit customer deposits (the client's), credit other income, both the Kept amount", and shows the compiler accepts it, refuses an unbalanced version, and that a forfeited 150.00 deposit plans Dr 2300 150.00 / Cr 4900 150.00, plans nothing on replay and the exact mirror when restored to Held.

## Filed (follow-ups, slice 2 first)
- Slice 2 (kernel admission): project the rule into the operation catalog with its reader rung; a SQL plan that reads the document under lock, resolves roles from `ledger_account_bindings` and the held position from `ledger_lines`, calls `ledger_write_entry` (kind `posting`, document key backstop) in the transition's transaction under `journal_post` for the stored company; open-item rows for subledger legs; the review card showing `postingRulePreview` with its digest.
- Customize screen form for `addPostingRule`; drafter targets listing lifecycle state IDs; added rules, successors, `endPostingRule`.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "POSTING-RULES-1",
  "base": "3071170a5acda7a1bd0b53bcec4081c6be1a32cc",
  "head": "8e62991a84d64026b3fbc997e773843c2772fc1b",
  "changedPaths": ["docs/execution/audits/AI-COVERAGE.md", "package.json", "packages/canonical-model/src/index.ts", "packages/canonical-model/src/normalize.ts", "packages/canonical-model/src/posting-rule-schema.ts", "packages/canonical-model/src/posting-rule.ts", "packages/canonical-model/src/schemas.ts", "packages/compiler/src/document-posting-admission.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply.ts", "packages/customization/src/apply/posting-rule.ts", "packages/customization/src/patch.ts", "packages/customization/src/upgrade-diagnostics.ts", "packages/customization/src/upgrade-replay.ts", "test/agent/build-eval-cases.ts", "test/agent/build-eval.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/POSTING-RULES-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/POSTING-RULES-1.json", "test/helpers/posting-rule-fixture.ts", "test/helpers/reachability-producers.ts", "test/unit/customization-upgrade.test.ts", "test/unit/posting-rule.test.ts"],
  "symbols": [{"path": "packages/canonical-model/src/posting-rule.ts", "name": "postingRuleProblem"}, {"path": "packages/canonical-model/src/posting-rule.ts", "name": "postingRuleBalances"}, {"path": "packages/canonical-model/src/posting-rule.ts", "name": "planPostingRuleEntry"}, {"path": "packages/canonical-model/src/posting-rule.ts", "name": "postingRulePreview"}, {"path": "packages/customization/src/apply/posting-rule.ts", "name": "addPostingRule"}]
}
```
