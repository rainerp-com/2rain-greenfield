# BATCH-247A — integration of three accepted packets on batch 246b

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)

Branch `packet/BATCH-247A` from `origin/claude/batch-246b` at `f835d1172`. No new feature: three merges, the named fixes, evidence. HOLD-WRITERS-1 is not merged (the orchestrator brings the final 246b in).

## What is in it (merge commits, in order)

1. `ba0ef7402` ACCOUNTING-WIRING-2 at `5d4166341` (contains ACCOUNTING-WIRING-1). Migration `0200_bank_completion_review` is now **0204**: **0203 is left free for HOLD-WRITERS-1**. The 21 manifest entries naming it (AW-1 3, AW-2 11, BANK-RECONCILIATION-1 7) are re-pointed. The release is rebuilt once on the batch's lineage (`generate-app-authored`, `compile-app-release`: new `73af7596…`; packet files `4b9b7513…`, `e74102ef…` dropped). X9 composed root re-pinned `01e92d0c…`.
2. `a67df374d` PUBLISH-SET-1 at `e44be8b90`. Shards: `publish-set` **154** (shard 119 would reach 570 s), `combined-business-publish-set-1..3` **155..157**.
3. `3f8e90d5c` SHARED-RECORD-TYPE-1 at `39cec0f9c`. `shared-record-type` on shard **158** (119 would reach 560 s).

Shared files take the batch side plus each packet's rows, then `node scripts/regen-shared.mjs` (CLASSIFIED 1370 → 1385). `ci.yml`, `run-matrix.sh`, `package.json`, the producers and the lock-observability pin gain shards 154 to 158.

## Hand-merged functions (what survives from each side)

- `patch.ts` `changeSet`: PUBLISH-SET's cap of 100 and its doc; SRT's `min(1)` + `superRefine` (one member only with `reuse` or `reuseReport`), both keys. `parseCustomizationPatch`'s member loop walks `patches` only, so it never treats `reuseReport` as a member and accepts a one-member set.
- `#draft`: SRT's reuse resolution right after the staleness check, so PUBLISH-SET's member checks (`memberWhere`), `oversizedChange(provisional)` and the per-member preview all run on the **resolved** change. `change` stays `let` for SANDBOXED-LOGIC's compiled block.
- `oversizedChange`: unchanged limit. When the payload carries a sharing report, the message says so and suggests sharing fewer types.
- `DraftOutcome` (service and screen): both `changeSet` and `reuse`.
- `reviewChange`: SRT's report and binding, plus the change set's member sections. `#reproduce` builds them when asked (new optional argument). The reload and status-list route now shows what the draft page showed.
- `renderDraft`: `reuseSummary`, `changeSetEffects`, the diff, `changeSetMembers`.
- Bound text: `withReuseReport` at draft, `reviewChange` and approve, unchanged. PUBLISH-SET does not change the rendered text of a set, so the three agree.

## Named fixes

- a. F1 (`record-type-reuse.ts` `planRules`): "already there" counts only when the identical existing rule is the last one of its key, the one in force. An approval or linked step that was taken off later becomes a question. Test `F1 (BATCH-247A)`, control `reuse-reversed-rule-already-there`. F2: the report says who chose (`chosen in this draft by the person who drafted it` / `… by the AI assistant`; the service passes the channel). The existing H3 pin of "(the owner's choice)" moves to the new words.
- b. N1 (`bank-completion-review.ts`): the not-completable refusal now comes before the page-reference checks. A new assertion in `bank-reconciliation.test.ts` opens page 2 with a difference: it lists items 51 and up and offers no Confirm.
- c. The screen reads `NO_EFFECT_DETECTED`, so there is one copy of the sentence. The assistant's set sentence (`changeSetEffectsSentence`) lists at most 10 effects and says how many more. Two unit tests.
- Found at integration: `intercompany-review.ts` (AW-2) imported the capability ID from the bookkeeping domain module. Press law PRESS013 refuses that, and the baseline is never raised. It now imports the same string from `ledger-capability-executor.ts`.

## Decisions

- Owner ruling 2 of SRT taken as recommended: a sharing change may hold up to 100 members. No test pinned 16.
- The migration runner requires a contiguous stream, so the tree **does not migrate until HOLD-WRITERS-1's 0203 lands**. Sandbox runs used an uncommitted no-op `0203_local_placeholder.sql`.
- F1 applies to keyless repeated rules too. An earlier identical one is asked about, never dropped (fails closed).

## Gates (Node 22.22.2, sandbox PostgreSQL 16)

- Typecheck green; ESLint and Prettier clean on every touched file; `regen-shared --check` current; `check:app-release` and `check:schema` pass (204 migrations); both schema snapshots regenerated locally, byte-identical.
- Unit: the 10 files the three touch, 173/173 (customization, publish-set, publish-set-review, record-type-reuse, combined-business-compose, customization-ai-draft-gates, bank-completion-review, intercompany-review, inventory-definition, signature-slot-consent-plan).
- PostgreSQL (8 files, all pass): bank-reconciliation 30/30 (re-run after the last fix), bank-reconciliation-product 6/6, ledger-intercompany-gateway 10/10 (re-run after the import fix), publish-set 1/1, combined-business-publish-set-1..3 1/1 each (223, 246, 284 s), shared-record-type 1/1 (284 s).
- Controls, red and restored: AW-1 3/3, AW-2 16/16, BANK-RECONCILIATION-1's 7 re-pointed, PUBLISH-SET-1 17/17, SHARED-RECORD-TYPE-1 14/14, BATCH-247A 1/1 (58). AW-1, BR-1 and PS-1 ran at `3f0f09794`; later commits touch none of their files except one assertion that was split. Two existing entries changed. SRT `rule-dropped-unlisted` now declares the new F1/F2 tests as kills (they fail under its mutation, correctly). AW-2 `bank-review-every-page` is unchanged: the N1 range check carries its message.
- Architecture: 36 files, 364/371. The 7 failures need the sandbox's missing pieces: real Docker (252, 309), a non-root user (317, 329), and HOLD-WRITERS-1's shard 153 (339, "numbered 1..N without a gap", by design until it lands). Two more (97, 143, press law) were real and are fixed. `dependency-boundaries` alone with the fake docker: 22/25; the 3 failures need `docker ps`.
- Not run: full CI, browser suites, `compile-perf-combined`, hosted shard timings, a migration run with the real 0203.

## Test it yourself

1. Customize → bring in a set that shares Invoice with an existing one, where the existing Invoice once had an approval on Issue that was later taken off. The draft does not say "already there" for that approval. It asks you to leave it out.
2. Bank → Complete reconciliation with 55 outstanding cheques and a difference: type page 2. The page lists items 51 to 55 and offers no Confirm.
3. Ask the assistant to draft a large set: it lists 10 effects and says "and N more effects, listed on the Customize review page".
4. Draft a set, reload it from the status list ("Review sharing"): the member sections appear as on the draft page.
