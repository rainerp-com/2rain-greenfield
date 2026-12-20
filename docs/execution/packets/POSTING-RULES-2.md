# POSTING-RULES-2 — An owner's posting rules come back, safe beside linked steps, bank deposits and fixed assets

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/POSTING-RULES-2` from `claude/batch-247` (cac1fd58e) + `packet/POSTED-FREEZE-1` (612054721) + `packet/POSTING-RULES-1` (fe1cb256d). Critical (money). Migrations 0207 (POSTING-RULES-1's 0184, renumbered) and 0208 (new; provisional numbers). Shard 165 is new (posted-freeze moved off 153, which would pass 480 s).

## Start (what exists, what was missing, the slice)
- Exists: `addPostingRule`/`endPostingRule` (Customize and drafter, one patch), compile proof (`posting-rule.ts` `postingRuleProblem`), kernel `platform.posting_rule_step` (0207), posted-record lock (`posting-rule-step.ts`), the platform freeze of posted amounts (`posted-amounts.ts`, POSTED-FREEZE-1).
- Missing (batch-246 review): H1 a linked step could move a ruled record with no posting; H2 a rule's mirror unknown to the bank-deposit (0199) and fixed-asset (0191/0206) guards; M1 the freeze did not know rules (an ended rule's stored total could move); census of writers.
- Slice: compile refusal for H1 (both checks), migration 0208 for H2, rules inside the one freeze derivation for M1, a census gate, item 7. Generic only: no industry names in runtime code; no permission or grant changed.
- Follow-up POSTING-RULES-3: item 6, the Customize form and plain preview for a posting rule (the drafter already drafts `addPostingRule`; the form gap stays counted in `ai-builder-parity` `NO_BUILDER_FORM`, review L5).

## What changed
- H1 (ruling 1, refuse): `linkedStepBypassesRule` + reason `postingRule.linkedStep` (model) and `POSTING_RULE_LINKED_STEP_REFUSAL` in `linkedMoveProblem` (compiler), whichever was added first: a linked move on the post step, the reverse step, or any move into or out of the posted state. Drafter guidance says so.
- H2 (route 1, 0208): helpers `posting_rule_entry_undone` / `posting_rule_reversed_entry` (a rule's reverse is the post of the same company, type, record and rule at ordinal - 1). Replaced whole, one clause each: `fixed_asset_entry_stands`, `fixed_asset_source_guard`, trigger `bank_receipt_void_guard` (also `postingRule.reverse`), `bank_apply_deposit` (eligibility and the after-lock recheck), `bank_deposit_candidates`, `ledger_record_pl` (L3: a rule entry is a "document" source). Read and left: bank statement matching (a rule's reverse of a cash line behaves as an open-item void), bill clearing and stock setup (stock accounts a rule cannot post), recognition (open items only).
- Census regex widened to `Reverse|Reversal` (`fixed-asset-depreciation.test.ts`): six more codes, each classified. FOUND, pre-existing, not this topic: `intercompany.reversal` (any to-company account, a fixed-asset one included) is not known to the register; listed as `unguarded` in the test, follow-up.
- M1 (ruling 3, yes): `postedAmountRules` / `frozenValueIds` take the query catalog's rules (active and ended); a ruled record is posted in its post step's to-state until the reverse step; what a rule reads is classified in `POSTING_REFERENCE_CLASS` (`postingRuleReadIds`), closed over formulas and calculations. Refusal keeps the lock's sentence (`MODULE_POSTING_RULE_REFUSED`). The lock's field comparison is removed (the freeze runs first in the same preparation, stricter: ended rules, formula closure); the lock keeps leftPosted, archive, line set and link set, links from `postingRuleReadIds`. Cache keyed by the rules' content.
- M2: 3 controls on 0155 now on 0207, 13 on definitions 0208 replaces now on 0208. The live-target gate names all 16 on this tree, so on batch 246 it had not run on the merged tree.
- M3/M4: already repaired in batch 247 (431ac4f34; `readCompiledRelease`); the posting-rule sentences are now pinned.
- Item 7 (own commit): a calculation whose frozen value is kept on an issued record keeps every value it sets (fixpoint over shared outputs).
- Census (item 5): `POSTING_RULE_WRITER_CENSUS` in `record-state-writers.test.ts`, one line per writer, gate: a new writer without a line reds. Beyond the file writers: person's move, AI plan steps, approved requests (re-pressed, `record-state-move.ts:145`) and staged changes all go through the press (kernel call `module-runtime-interpreter.ts` postRuleStep); workflows and import create only (`workflow-gateway.ts:298`, `record-import-jobs.ts:156`); logic blocks set fields only, never a state field (`logic-block-use.ts:177`); progress writes allocations and its deferred source write meets the kernel's edit guard; line-stock hold moves hold rows only; booking writers read owner state only (0205); CANCEL-EFFECTS-1 moves nothing else; customer link and linked step refused at compile. Gap stated: no database trigger guards a ruled type's state column; protection is the press plus compile refusals.

## Evidence (sandbox PostgreSQL 16, Node 22.23.5)
- `posting-rule-mirror-guards.test.ts` (new, shard 165): one company, a rule beside a linked step (Return, posts nothing), a bank deposit and a fixed asset; scenarios A, B, C; an ended rule's stored total held until its reverse step; every balance and the projection asserted.
- PostgreSQL run in lane: `posting-rule-mirror-guards` 1/1, `posting-rule-step` 3/3, `posted-freeze` 1/1; `check:schema` PASS (208 migrations); full-replay snapshot regenerated (module tables only, unchanged).
- Controls: `test/evidence/POSTING-RULES-2.expected-red.json` 12/12 red (5 unit, 7 PostgreSQL); M2's three re-pointed controls red (`ledger-recognition`, `ledger-record-profitability` green before the mutation).
- Unit sweep of `test/unit/*.test.ts`: 3047/3055; the 8 failures (ai-coverage, booking-slot-ui digests, combined-business-compose, compile-perf-combined, fab-gaps-3-s1, g16-linked-reads-s2) fail the same way on untouched batch 247. Two test-lock tests and one hygiene matrix test fail only because the sandbox runs as root without docker.

## Test it yourself
1. In Customize, make a "Cash sale" with Post and Cancel; add a posting rule: on Post debit Undeposited funds, credit Revenue, both the Amount; Cancel reverses.
2. Post a sale, deposit it from the bank page, then press Cancel: refused ("deposited"). Void the deposit and Cancel works.
3. Post and cancel another sale: it is not offered on the deposit page.
4. Make an "Asset purchase" whose rule debits Fixed asset; approve, register the asset, press Cancel: refused.
5. Add a linked step that would press Post on a ruled record from another record: Customize refuses with the plain sentence.

## Not verified
- Full CI (no workflow dispatched); browser specs; `check:app-release`; L7 shard timing; the full replay snapshot was regenerated locally, not by CI.
- Deposit eligibility and its after-lock recheck each alone keep a reversed post out; one control covers their shared helper, not each.
- A rule and a line-stock take on the same step (one journal entry per transaction: loud, not traced).
