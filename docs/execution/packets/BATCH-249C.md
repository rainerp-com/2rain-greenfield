# BATCH-249C — posting rules finished, joined with the intercompany asset fix, on batch 248

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50675249833
Branch `packet/BATCH-249C` from `packet/POSTING-RULES-3` (fe18d23aa); then INTERCOMPANY-REVERSAL-ASSET-1 (f7c411bc4), BATCH-248B (3f1ca0002) and BATCH-247 (80fd6713b, carries 5ff507414; 80fd adds record citations only) merged in. Critical (money, one grant).

## Start (what existed, what was missing, the slice)
- Existed: the kernel's held read inline in `platform.posting_rule_step` (0207, now 0210); the freeze `postedRuleOf` (interpreter) held every record in an ended rule's posted state (POSTING-RULES-3 STOP); ICRA's 0207 re-created the two register functions from 0191/0206, POSTING-RULES-2's 0208 from the same.
- Missing: the ruled grant and the narrowing; one migration defining the register functions last; batch 248's base.
- Slice: one helper, one boolean read, the freeze asks only for an ended rule; the join by ICRA's recipe plus review M-1; the two merges. No permission, role or table change; the one grant is the ruled one.

## What changed
- `north_star_internal.posting_rule_last_entry(company, entity, record, rule)` (0210, invoker, revoked from PUBLIC): the kernel's "what the rule holds", defined once; `posting_rule_step` now reads it (`held := ...`, the inline SELECT removed).
- `north_star_internal.posting_rule_holds(company uuid, entity text, record uuid, rule text) RETURNS boolean`: SECURITY DEFINER, STABLE, `search_path = pg_catalog, pg_temp`, keyed by `trusted_tenant_id()`, `trusted_environment_id()` and the named company (another tenant's, environment's or company's record answers false, never an error); EXECUTE to `north_star_module_runtime` only, revoked from PUBLIC. Held = the rule's last entry for the record is a post.
- Freeze (`endedRuleHolds`, interpreter): an ended rule (`retired`, now carried with `ruleId` on `PostedAmountRule`) holds a record in its posted state only when `posting_rule_holds` answers true. Both derive sites and the frozen-value check go through `postedRuleOf`, so all three agree.
- Cost: an active rule, a document posting or an open item returns before any statement (`rule.retired !== true`); an ended rule costs nothing unless the record stands in its posted state; then one statement (header: one SELECT over the record's own row, company from the stored row; line: one SELECT, the company already read).
- Join (hand-merged functions, `0212_intercompany_reversal_asset.sql`, ordered after `0211_posting_rule_mirror_guards.sql`): `fixed_asset_entry_stands` = 0211's body + `OR intercompany_entry_undone(x)`; `fixed_asset_source_guard` = 0211's body + `stepped`, `'intercompany.reversal'` in the early exit, `OR x.entry_id = stepped`, ICRA's RAISE sentence (diff counted: nothing else differs).
- Migrations on this tree (provisional): 0207-0209 are 248B's staff migrations; 0210 posting_rule_step, 0211 posting_rule_mirror_guards, 0212 intercompany_reversal_asset. Shards: posted-freeze and posting-rule-mirror-guards on 170 (165 is 248B's 600 s file), customize-form 200 s on 161, intercompany-reversal-asset 90 s on 156 (shard 4 was 540 s, over its 480 s budget). Schema snapshot regenerated (212 migrations); CLASSIFIED regenerated. POSTED-FREEZE-1 is 612054721 on both sides; POSTING-RULES-2's M-b assertion kept.
- Review L-2 closed: the mirror-guard fixture gains an asset sale whose rule credits a fixed asset; its mirror debits it and is refused by the register.
- POSTING-RULES-3's record: Status BUILT, naming this packet.
- Reds the merged tree showed, fixed minimally: `link-set-dependents` classifies the rule's `postingRules[].lineRelationId` and `legs[].dimensionRelationId` as `never` (red on POSTING-RULES-3 itself); `customize-posting-rule.ts` joins the Customize screen's local-demo SURF001 exception beside `customize-formula.ts` (`packages/dev-tooling/src/surface-runtime-seam.ts`); 248B's Withdraw button listed in `learn-tour.test.ts` (red on 248B's tip); three declared reds escape their parentheses (`expected` is a RegExp).

## Tests (the brief's list)
- Took the step after the rule ended: customize-form (Deposit D, Amount edit recalculates) and mirror-guards (ticket line move, total 30 to 35).
- Posted, reversed, then rule ended: B re-takes Forfeit (posts nothing), Kept and Amount edits succeed. Posted and rule ended: A stays held (Kept, Amount refused) until Restore.
- Zero amount: Z held by the active rule, free once it ended. Another company's / tenant's record: `posting_rule_holds` as the module role answers false; privileges: module role yes, `north_star_runtime` and PUBLIC no, `posting_rule_last_entry` no.

## Controls (silent-harm claims; `test/evidence/BATCH-249C.expected-red.json`)
- `prh-answer-forced-true`, `prh-answer-forced-false`, `prh-company-guard-removed`, `prh-tenant-guard-removed`, `prh-active-rule-asks-kernel`, `prs2-l2-rule-credit-mirror-stands`.
- Review M-1, every control on the two shared functions now on 0212: `prs2-asset-stands-rule-mirror`, `prs2-asset-guard-rule-mirror` (original now `OR x.entry_id = ruled` + newline), `icra-reversed-not-registered`, `icra-reversal-refused`, `icra-race-guard-lock`, `fa-voided-source`, `fa-reversed-source`, `fa-source-void-guard` (ICRA's RAISE text). `icra-race-register-lock` stays on 0206.
- Re-pointed: `prs2-freeze-reads-rules` (its mirror-guards kill asserted the over-strict hold the ruling removes; now killed in customize-form by the active-rule stored formula); `prs2-posted-rules-rule-state` (same mutation on the new line).
- Run red in lane: see Evidence. To run on GitHub (files mode): `test/postgres/posting-rule-customize-form.test.ts`, `posting-rule-mirror-guards.test.ts`, `intercompany-reversal-asset.test.ts`, `fixed-assets.test.ts` with the entries above.

## Review of POSTING-RULES-2, item by item (step 4)
- B1 closed (POSTING-RULES-3, control red). M-1 closed (plain sentences on the page; the mirror-guards page assertions pass with ICRA's longer RAISE text). M-2 closed (run-time refusal, control, pin). M-3 (1) closed here; (2) closed (rule sentence); (3) a formula that reads the state field would freeze the state field: loud, listed below. M-4 closed by ICRA, joined here.
- L-1 closed (A: posted under an active rule, rule ended, edits refused). L-2 closed here. L-3 closed (exact sentences and codes). L-4 listed (one control covers both deposit clauses). L-5 done (renumbered; literal names moved). L-6 accepted (one keyed read). L-7 listed (over-strict, loud). L-8 closed (sentence). Answer 9 (a)-(d) done here; (e) record-state-writers passes on the merged materializer.

## Evidence (sandbox PostgreSQL 16, Node 22.22.2)
- PostgreSQL, each file whole: posting-rule-customize-form 1/1 (264 s loaded), posting-rule-step 3/3, posting-rule-mirror-guards 1/1 (again 1/1 with L-2), posted-freeze 1/1, universal-calculations-2-posted 8/8, linked-step 14/14, intercompany-reversal-asset 7/7, fixed-assets 22/22, fixed-assets-product 19/19, ledger-intercompany 11/11, migrations 10/10. Not run here: 248B's staff-* files (no file of theirs changed in the merge).
- Typecheck exit 0; `pnpm lint` exit 0; architecture 392/398 (the 6 are the sandbox's fake docker and root lease: matrix guard x3, matrix lock wait, two lease refusals; the same 6 fail on 248B's tip); unit compile-perf 5/5, core 2701/2703 then both fixed (learn-tour pin, 248B's red; record-import-task only red on an uncommitted tree), walkthroughs 479/479; `test:compiler` 235/236 + 1 skipped; `test:integration` 465/467 + 2 skipped; `expected-red validate` OK (4587 entries); `regen-shared --check` current. `check-records.sh` cannot run in this shallow clone.
- Controls, `expected-red.mjs run`, each MUTATION_RED and restored: at 5ed26a460 (code as the head) `prh-answer-forced-true`, `-forced-false`, `prh-company-guard-removed`, `prh-tenant-guard-removed`, `prh-active-rule-asks-kernel` (1 killed each); at 4b0e8807d "OK (14 expected red(s) reproduced and restored)": `prs2-l2-rule-credit-mirror-stands` 1, `icra-reversed-not-registered` 3, `icra-reversal-refused` 3, `icra-race-guard-lock` 2, `icra-race-register-lock` 2, `posting-rule-lock-not-enforced` 1, `prs2-asset-stands-rule-mirror` 1, `prs2-asset-guard-rule-mirror` 1, `prs2-freeze-reads-rules` 1, `prs2-posted-rules-rule-state` 1, `posting-rule-ended-rule-releases-posted-record` 1, `fa-voided-source` 1, `fa-reversed-source` 1, `fa-source-void-guard` 1.

## Test it yourself (about 10 minutes)
1. Customize → "When Deposit posts to the books": Forfeit / Restore, Debit Other current liability · Kept, Credit Other income · Kept. Publish (another person approves).
2. Deposit A, Kept 150: Forfeit (journal 2300 D 150 / 4900 C 150). Deposit B: Forfeit, then Restore.
3. End the rule from the same place; publish. A: change Amount → "This record is posted… stored formulas…". B: Forfeit again (nothing posts), change Kept → saved.
4. New deposit C: Forfeit (nothing posts), change Amount → saved, Returned follows.
5. Restore A: the exact opposite posts; A is free again.

## Decisions (one line each)
- No new migration for the grant: 0210 (unlanded posting_rule_step) gains the helper, the read and the grant, so "held" stays in one file.
- The module role gets only the boolean; `posting_rule_last_entry` stays revoked from it.
- An ended rule's hold on a record whose type has no company column answers "not held" (the kernel posts only for company-owned types).
- Merged BATCH-247's head 80fd6713b (5ff507414 plus record citations), not 5ff507414 alone.

## Filed (listed, not fixed)
- M-3 (3): a formula that reads a ruled type's state field would freeze it (every step refused; loud). L-4, L-7 as POSTING-RULES-2's review says.
- ICRA L-1: an asset already registered from a step reversed before this migration stays in service (no tenant; nothing to repair). ICRA L-2, L-3 as its review says.

## Not verified
- Full CI (no workflow dispatched); browser specs; `check:app-release`; the fresh-tenant replay snapshot was not regenerated (the sandbox generator stops at its data-size probe; no module table changed).
