# SIGNED-MOVE-1 — a move can wait for the customer's signature

Status: PARTIAL (built; the last gates are still running, see Gates)
CI tier: pending
Lane 2026-12-22, `packet/SIGNED-MOVE-1` from `origin/packet/BATCH-251L` cacd284d7. Design: RENTAL-JOURNEY-1, P4. Tier: Critical (migration, grant SQL, release reading).
Migration `0223_signed_move_guard` and operation reader rung 144 are provisional. The brief said 0226, but the loader refuses a gap in the numbers, so on this branch it takes the next contiguous one; integration renumbers it.

## Start (what exists, what is missing, the slice)
- Exists: X3 move guards (TRUE-only, read on the stored row, `formula-validation-bindings.ts`); `guardMove` in Customize, form and assistant, waiting for a linked record only (`guard-move.ts`); signature slots, requests, signing and voids (0130, 0138).
- Missing: nothing could make a move wait for a signature. The compiler refused any rule naming a slot (`documents.ts`), and a signed record stayed editable in every state.
- Slice: `guardMove` widened with `requires: { kind: 'signed', field }`. No new change kind, no new permission, no assistant exception.
- Follow-ups are listed below, not built.

## Claims
1. A move that waits for a signature is refused until the record's own slot is signed, not voided, on a document made from the record as it is stored now: its header revision and every printed line. All moves into the same state wait.
2. The guard reads the signature; it never moves a record. A person presses the action, and signing leaves the record's revision alone.
3. A void beside the move is safe: the move waits for it, then refuses.
4. `transition_guard_signature` answers yes or no, for the caller's own tenant and the moved record's company. EXECUTE: `north_star_module_runtime` only.
5. A signature slot limits the record's edits to its first state. A release whose signed move changes fields itself, or lands where the record or its lines can be edited, is refused.
6. A slot may be named by that one kind of rule and by nothing else; a slot a move waits for cannot be retired.
7. A program older than rung 144 refuses such a release instead of serving it.
8. "Record changed since" on the Signatures section now means the terms changed. Pure moves are looked past; any other write still says it.
9. A record type, its stages, document, slot, contact link and guard compile in ONE change set. This settles the first open question of the design (P3).

## For P3 and P2
Member: `{ kind: 'guardMove', entity, action, requires: { kind: 'signed', field }, message? }`, allowed inside a change set after the slot. A guard that waits for a linked record still needs its own draft, as before.
Refusal: "Contract waits for the customer's signature on this version." The word for the signer is the slot's signer label.

## Owner may change
- A signature counts once stored and not voided; it does not wait for the seal.
- Any change of the record's revision after the document was made asks for a new signature, a move included: Offer, sign, Revise, Offer again needs a new one, even with no edit between.
- The edit lock comes with the slot itself, not only with the guard.

## Decisions
- Existing chains that add a slot to a type with stages change: pre-tenant, a re-baseline (ADR-0066). The shipped app has no slot.
- An edit rule the record already has is kept; the compiler then checks the landing state.
- The guard does not ask whether the mover may read documents: it would refuse with a wrong reason.
- The company name printed on the document is not compared: it is not the record.
- `test/helpers/signed-record.ts` holds the request, sign and void steps for the next tests.
- Edits in files other topics own: `customize-screen.ts` (one form), `ai-draft.ts` and `ai-draft-kinds.ts` (one optional key), `module-runtime-interpreter.ts` (one branch).

## Not built (listed)
- The signed-in staff form for this rule is P3/P2; today the form is on the Customize screen and in the assistant.
- Stages added after a slot, with no guard, do not get the edit lock; the guard adds it.
- A staff-approved change (`changeApproval`) in a state after the signed move can still edit the record; the landing state itself is refused.
- No way to remove a rule on an action exists, for this kind or the older one.

## Controls
`test/evidence/SIGNED-MOVE-1.expected-red.json` (8): signed-move-void-counts, signed-move-any-revision, signed-move-any-lines, signed-move-any-company, signed-move-changed-terms-hidden, signed-move-terms-unlocked, signed-move-editable-target, signed-move-old-reader.

## Gates
Running; this section is completed when they finish.

## Test it yourself
1. `node --import tsx --test test/unit/signed-move.test.ts` (10 seconds): the rule, its sentences, the form, the assistant and the refusals.
2. With PostgreSQL: `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/signed-move.test.ts` (about 4 minutes): Accept is refused, the customer signs, Accept works; then the voided, revised, added-line and other-company cases.
3. In Customize, on a record type with stages, a document and a signature slot: "Rule on an action: ... waits for “Customer signature”". Choose the action, add, approve, publish. Press the action on a record: refused with the sentence. Generate the PDF, have it signed, press again: done.
