# SIGNED-MOVE-1 — a move can wait for the customer's signature

Status: PARTIAL (review round 1 fixed; gates still running)
CI tier: pending
Lane 2026-12-22, `packet/SIGNED-MOVE-1`, from `origin/packet/BATCH-251L` cacd284d7; round 254 joined `origin/packet/BATCH-253` 3fe4ec9f6 and `origin/claude/older-controls-254`. Design: RENTAL-JOURNEY-1, P4. Tier: Critical (migration, grant SQL, release reading).
Migration: this packet's number is **0237**. The loader refuses a gap, so on this branch the file is `0231_signed_move_guard`, the next one after 0230; the integrator renames it. Operation reader rung 144 is provisional.

## Start (what exists, what is missing, the slice)
- Exists: X3 move guards read on the stored row; `guardMove` in Customize, form and assistant, waiting for a linked record only; signature slots, requests, signing and voids (0130, 0138).
- Missing: nothing could make a move wait for a signature.
- Slice: `guardMove` widened with `requires: { kind: 'signed', field }`. No new change kind, permission, grant or assistant exception.

## Claims
1. A move that waits for a signature is refused until the record's own slot is signed, not voided, on a document made from the record as it is stored now: its header revision and every printed line. All moves into the same state wait.
2. The guard reads the signature; it never moves a record. A person presses the action, and signing leaves the record's revision alone.
3. A void beside the move is safe: the move waits for it, then refuses.
4. `transition_guard_signature` answers yes or no, for the caller's own tenant and the moved record's company. EXECUTE: `north_star_module_runtime` only.
5. A signature slot alone changes nothing about editing. The rule that waits for it stops edits in the stage the move reaches and every stage after it; a stage that leads back into the waiting move, and is reached without it, stays editable. An edit rule the record has for another reason (lines, a customer decision) is kept.
6. A slot may be named by that one kind of rule and by nothing else. Retiring the slot takes its rules with it, each named in the change, and lifts the edit limit; a rule left out is refused.
7. A program older than rung 144 refuses such a release instead of serving it.
8. "Record changed since" on the Signatures section means the terms changed; pure moves are looked past.
9. A record type, its stages, document, slot, contact link and guard compile in ONE change set.

## Review round 1 (reviews/SIGNED-MOVE-1.md): what changed
- B1: fixed as ruled (claims 5 and 6). The approver's text and the rule's preview page name the stages where records can no longer be edited, "records already there" included, and the approver's text says where they can be again. Said only when it changes, also when a customer decision causes it. Tested with records already past their first stage.
- N1: the refusal now ends "If it was signed before the last change or move, void that signature, make a new PDF and ask again." The Signatures section itself is unchanged. An owner's own sentence replaces all of it; the form says so.
- N2: the sentence says what asks for a new signature: a change to the record itself, to lines the document prints, or another action on the record.
- Missing slot-key control added. The guard and its SQL are unchanged.

## For CONTRACT-DRAFT-1 and BOOKED-STAGES-1 (merge this tip again)
Member: `{ kind: 'guardMove', entity, action, requires: { kind: 'signed', field }, message? }`, inside a change set after the slot. "Can be edited only in the first stage" is no longer true for a type without lines. `retireSignatureSlot` has a new optional `retireRules`. `signedMoveLockSentence` and `firstState` are gone; use `signedTerms` of the listed move.

## Owner may change
- A signature counts once stored and not voided; it does not wait for the seal.
- Any later revision of the record asks for a new signature, a move included, even with no edit between.
- N3: a LATER action that fills in fields itself, or a staff-approved change in a later stage, can still change a signed record.
- N4: voiding after the move leaves the record in its stage; nothing is moved back.
- N5: a signature given under an older design, template or consent revision still counts for an unchanged record.
- Retiring a slot opens the actions that waited for it; there is no separate way to take only the rule off.

## Decisions
- The limit is stored as "any of these stages"; other edit rules are one plain comparison, so the shape says whose limit it is.
- Two very long names (over the 240 characters of a rule's sentence) drop the way out from the refusal.
- The company name printed on the document is not compared: it is not the record.
- Edits in files other topics own: `customize-screen.ts` (two forms), `ai-draft.ts`, `ai-draft-kinds.ts`, `module-runtime-interpreter.ts` (one branch), `apply/lifecycle.ts` (one call).

## Not built (listed)
- The signed-in staff form for this rule is P3/P2. No way exists to take a rule that waits for a LINKED record off an action.
- The assistant does not offer retiring a slot (older exception, SIGN-SLOT-CUSTOMIZE slice 4).

## Controls
`test/evidence/SIGNED-MOVE-1.expected-red.json` (13): runs in progress.
Re-pointed to this migration, text unchanged, run red and restored in round 0, not again: sign-slot-issuer-authority (S2), sign-slot-wrong-signer (S3).

## Gates
Runs in progress.

## Test it yourself
1. `node --import tsx --test test/unit/signed-move.test.ts` (10 seconds): the rule, its sentences, the forms, the assistant and the refusals.
2. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/signed-move.test.ts` (about 6 minutes).
3. In Customize, on a record type with stages and a document: "Ask a contact to sign", publish: records edit as before. Then "Rule on an action: ... waits for “Customer signature”": the review names the stages that can no longer be edited. Publish, press the action on a record: refused, with the way out. Sign the PDF, press again: done. "Retire" the slot: the review says the action no longer waits and where records can be edited again.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SIGNED-MOVE-1","base":"cacd284d75e0714d6a2b90c84a9d6dff62f288b3","head":"5749ead77da383c0cbd5a9edd43c6a355587fffc","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","db/migrations/0231_signed_move_guard.sql","db/schema.snapshot.json","docs/execution/packets/SIGNED-MOVE-1.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/formula-validation-bindings.ts","packages/canonical-model/src/formula-validation-projection.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/documents.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/document.ts","packages/customization/src/authoring-rules.ts","packages/customization/src/change-member.ts","packages/customization/src/guard-move.ts","packages/customization/src/patch.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/SIGN-SLOT-CUSTOMIZE-S2.expected-red.json","test/evidence/SIGN-SLOT-CUSTOMIZE-S3.expected-red.json","test/evidence/SIGNED-MOVE-1.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/signed-record.ts","test/postgres/signed-move.test.ts","test/unit/signed-move.test.ts"],"symbols":[]}
```
