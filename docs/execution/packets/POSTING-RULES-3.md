# POSTING-RULES-3 — Posting rules finished: the review's points, and the Customize form an owner uses without the assistant

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50639313586
Finished by BATCH-249C: the ruled grant (`posting_rule_holds`, EXECUTE to the module role only) narrows an ended rule's hold; see docs/execution/packets/BATCH-249C.md.
Branch `packet/POSTING-RULES-3` from `packet/POSTING-RULES-2` (c3b1f1ad6). Critical (money). No migration. Shard: new file on postgres-161 (provisional). Lands with POSTING-RULES-2.

## Start (what exists, what was missing, the slice)
- Exists: `addPostingRule`/`endPostingRule` (patch.ts, drafter `member(...)`), kernel 0207/0208, lock `requirePostingRuleUnlocked`, freeze `posted-amounts.ts`, review lines `render.ts` 747, `postingRuleTargetsOf` (targets.ts, IDs only, read by the drafter prompt).
- Missing: review B1 (dead control), M-1 (raw bank/asset refusals; the page showed no posting-rule sentence at all), M-2 (no run-time refusal in `#runLinkedMove`), M-3 ruling, a Customize form (`NO_BUILDER_FORM` exception).
- Slice: Part 1 as its own commits; then one form per postable type on the existing form helpers and `service.draft`, the existing change kinds, a labelled screen-only target (`postingRuleForms`) built from the same choices so the drafter prompt is byte-identical. Generic only; no permission or grant changed.

## What changed
- B1 (run first, as it stood): `posting-rule-lock-not-enforced` → `SURVIVOR — the mutation stayed green`. Added the one assertion only the lock answers (zero-posted deposit, Recheck refused "Only its reverse step…"); `expected` points at it; now `MUTATION_RED … 1 killed`.
- M-1: `postRuleStep` translates `bank.*`/`fixedAsset.*`: "This record's money is in a bank deposit. Void the deposit first, then take this step." / "This record's cost is registered as a fixed asset. Dispose of or withdraw the asset first, then take this step." No deposit or asset is named (the person reversing may not see the books; naming the deposit number would need a migration). `plain-refusals.ts` now shows every `MODULE_POSTING_RULE_REFUSED` sentence (fixed table) on the page. Proof presses Cancel on the record page and asserts the exact text.
- M-2: `#runLinkedMove` refuses before its write (`linkedMoveBypassesRule`: post/reverse step, or into/out of the posted state, ended rules too). `postingRule.linkedStep` has its sentence (L-8). Pin: every `executeMutationOnClient(` caller named with how it meets a rule (`record-state-writers.test.ts`).
- M-3 ruling, built part: at both derive sites a posted record's stored formula refusal says "This record is posted. Take its reverse step before changing it. (Its posting rule keeps its stored formulas as they were when it posted.)" (code `MODULE_POSTING_RULE_REFUSED`, on the page). A record that really posted stays held after its rule is ended (test + control).
- M-3 ruling, STOPPED part: an ended rule still holds every record standing in its posted state, including one that took the step after the rule ended (over-strict, loud, unchanged from POSTING-RULES-2). See STOP.
- Part 2: `apps/web/src/customize-posting-rule.ts`. "When <record> posts to the books": step that posts, step that reverses (or none), date, currency, four lines (Debit/Credit or not used, account role, amount: a field, total of a line field, each line's field, or what the other lines leave, optional cost dimension). Only offered values pass; each refusal names its field (`data-posting-rule-field`). Preview on the draft page and the same sentence on the review card (`postingRuleSentence`): "On Forfeit: debit Other current liability, credit Other income, both the Kept amount. Restore writes the exact opposite." "End the posting rule of <record>" from the same place; with a rule the form replaces it (`replace`). Parity: `NO_BUILDER_FORM` entries removed, two `member` rows (the screen drafts the drafter's own input). No new AI exception.

## STOP (exactly which grant and why)
- Needed: `GRANT EXECUTE ON FUNCTION north_star_internal.posting_rule_holds(company uuid, entity text, record uuid, rule text) TO north_star_module_runtime`, a new SECURITY DEFINER boolean read (the kernel's own `held` query: the rule's last entry for the record is an un-mirrored post).
- Why: the freeze (`postedRuleOf`) runs in the shared mutation preparation under `north_star_module_runtime`, which cannot read `platform.ledger_entries`. The one runtime-granted reader, `platform.posting_rule_step`, is the posting writer (plans an entry, granted to `north_star_runtime` only). Switching role mid-preparation was rejected: it would weaken the module role boundary. With the grant: in `postedRuleOf`, a retired posting rule matches only when `posting_rule_holds` answers true (about 15 lines + migration 0209).

## Evidence (sandbox PostgreSQL 16, Node 22.22.2)
- PostgreSQL, each file run whole: posting-rule-customize-form (new) 1/1 171 s; posting-rule-step 3/3; posting-rule-mirror-guards 1/1; posted-freeze 1/1; universal-calculations-2-posted 8/8; linked-step 14/14.
- Unit/architecture: posting-rule 27/27, customize-posting-rule (new) 3/3, ai-builder-parity 21/21, posted-freeze 6/6, ui-gaps-1 4/4, customize-screen 13/13, customize-forms 33/33, fixed-asset-depreciation 8/8, record-state-writers 12/12; integration surface-data-binding 168/169 (the one is pre-existing, below).
- Typecheck (NODE_OPTIONS=--max-old-space-size=5120) clean; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK.

## Controls (silent-harm claims; each run red in lane)
- `posting-rule-lock-not-enforced` (POSTING-RULES-1, re-pointed): a zero-posted record leaves its posted state only by its reverse step.
- `posting-rule-linked-move-runtime-backstop-off`: a linked move cannot take a rule's step at run time (killed by the unit test on a real compiled catalog).
- `posting-rule-ended-rule-releases-posted-record`: after the rule ends, a really posted record's stored formula is not recalculated (only the freeze answers; the kernel compares what the rule posted).

## Test it yourself (about 10 minutes)
1. Customize → Rules and permissions → "When Deposit posts to the books" (any company-owned type with a lifecycle, a required date and currency). Choose Forfeit / Restore, line 1 Debit · Other current liability · Kept, line 2 Credit · Other income · Kept. Review: the sentence above shows on the draft and in the change.
2. Leave "The step that posts" empty: "Choose the step that posts." names that field; nothing is recorded.
3. Have another person approve and publish. Designate the two roles in the books. Forfeit a deposit with Kept 150: the journal shows 2300 D 150 / 4900 C 150; Restore writes the exact opposite.
4. On a forfeited deposit change Amount: "This record is posted… stored formulas…". End the rule from the same place, publish: the forfeited deposit is still held until Restore.
5. Deposit a posted cash sale (bank page), then press Cancel on it: "This record's money is in a bank deposit. Void the deposit first, then take this step."

## Decisions (one line each)
- Account roles only, no named-account line: the rule language and kernel resolve roles (named accounts would widen schema and kernel; follow-up).
- The deposit and the asset are not named in the refusal (who may see them is unknown at the step; a number would need a migration).
- M-2 has no PostgreSQL proof: the compiler refuses such a release and the issued view is deep-frozen; unit test on a real compiled catalog + pin.
- Part 1's M-3 commit landed after Part 2's form (its proof uses the form's End path).
- The new PostgreSQL file joins postgres-161 (150 s there before), not a new shard.

## Filed (listed, not fixed)
- L-2 a rule that credits a fixed asset (mirror debits it) is not tested; L-4 one control covers both deposit clauses; L-5 literal migration names move at renumbering; L-6, L-7 as the review says; M-4 `intercompany.reversal` and the register (own packet).
- `surface-data-binding` SECTION-BLOCKS-s1 golden fails on the base too (pre-existing, not this packet).

## Not verified
- Full CI (no workflow dispatched); browser specs; `check:app-release`; the approver being a different person is the service's rule, not re-tested here.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "POSTING-RULES-3", "base": "c3b1f1ad6b94639ec483f7e7ac31ba6f5fcd1f4b", "head": "3809ebae9da834c17f0aa467303685b7f7205c0f", "changedPaths": ["apps/web/src/customize-posting-rule.ts", "apps/web/src/customize-screen.ts", "apps/web/src/plain-refusals.ts", "package.json", "packages/canonical-model/src/posting-rule.ts", "packages/customization/src/render.ts", "packages/customization/src/targets.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/posting-rule-step.ts", "test/architecture/record-state-writers.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/POSTING-RULES-1.expected-red.json", "test/evidence/POSTING-RULES-3.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/posting-rule-customize-form.test.ts", "test/postgres/posting-rule-mirror-guards.test.ts", "test/postgres/posting-rule-step.test.ts", "test/unit/ai-builder-parity.test.ts", "test/unit/customize-posting-rule.test.ts", "test/unit/posting-rule.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/posting-rule-step.ts", "name": "linkedMoveBypassesRule"}, {"path": "packages/postgres-provider/src/posting-rule-step.ts", "name": "postingRuleRefusalMessage"}, {"path": "packages/canonical-model/src/posting-rule.ts", "name": "postingRuleSentence"}, {"path": "packages/customization/src/targets.ts", "name": "PostingRuleFormTarget"}, {"path": "apps/web/src/customize-posting-rule.ts", "name": "postingRuleForms"}, {"path": "apps/web/src/customize-posting-rule.ts", "name": "postingRuleSubmission"}, {"path": "apps/web/src/plain-refusals.ts", "name": "plainRefusalSentence"}]}
```
