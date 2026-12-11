VERDICT: FIX

Reviewed origin/packet/X5-DOCGEN-3 at 99f363c7a (record-claim head 0c8645850; the two later commits touch only the
record). Base note: the branch is stacked on X5-DOCGEN-2, which origin/packet/TRAIN-3 does not carry today, so the
TRAIN-3 diff (58 files) includes all of X5-DOCGEN-2. Only this packet's own range 05582c04d..tip (35 files) was
reviewed. Read by git archive; nothing was run (no PostgreSQL suite, no pnpm), so every finding is from reading code.
Findings 1-2 are the reason for FIX; 3-6 are small and can ride the same fix commit; 7-8 are notes to file.

1. A retried purchase order press is refused instead of replayed (P5 regression, 3b).
   packages/postgres-provider/src/docgen-capability-executor.ts:492, 504-505, 555;
   packages/postgres-provider/src/trust/postgres-trust-service.ts:245-249.
   The stamped order date is `ctx.currentInstant()` (`new Date().toISOString()`, serving-gateways.ts:332), taken on
   every execute and written into the create input, so it is part of `inputDigest`. The press's only receipt is the
   inner create's (action purchase_order_create, key = the press key; the gateway keeps none of its own). A retry
   carries a new millisecond, so the receipt is found with a different digest and the trust service throws
   SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT.
   Example: MR-1 pressed with key K succeeds, the response is lost, the client retries with K -> "idempotency key is
   already bound to different canonical input", although the PO exists. Slice 1 pins "P5: a retry of a made press
   replays its receipt, never a refusal" (test/postgres/docgen-raise.test.ts:409) and the design note §Batch says "a
   retry replays the receipt". Nothing doubles, but the claim is false for every built-in target.
   Fix: keep the stamp out of the digest (digest the input without `stampFieldIds`, or bind the receipt to the press's
   own input digest `r.inputDigest`), and add the P5 case for the PO press.

2. A retried per-line press is refused instead of replayed (P5 regression, 3a).
   packages/postgres-provider/src/docgen-capability-executor.ts:467-485 (plan), 563-584 (first record = receipt).
   The plan (which lines are un-raised) is computed, and can refuse, BEFORE the receipt lookup inside `raisedCreate`.
   Example A: INS-30 with 3 findings pressed with key K succeeds; retry with K -> the plan finds no open line ->
   "Raise work tickets: nothing new to raise on this record." Example B: 26 findings, press K raises 25; retry K ->
   the plan is now line 26, so the first record ID and input differ under the same key -> idempotency conflict.
   Design §Batch: "Record IDs come from (operation, request key, source line), so a retry replays the receipt." No
   test presses a per-line button twice with one key.
   Fix: bind the receipt to the press's own input digest (as in 1) and make the plan's "nothing new to raise" refusal
   run only on a receipt miss (move it under the key in `serialize`, or look the receipt up before planning). If the
   route chosen is "the store already has rows for this request key", note that `platform.docgen_raised_for` returns
   no `request_key`, so 0142 needs that column in its result. Add the per-line P5 test for both examples.

3. I2 (all or nothing) has a test but no expected-red control, and the refusal does not name the line.
   test/evidence/X5-DOCGEN-3.expected-red.json (14 entries, none kills the I2 partial-commit test);
   test/postgres/docgen-raise.test.ts:823-858; packages/postgres-provider/src/module-runtime-interpreter.ts:2473-2499.
   The design note's control list has "one refused line commits none (commit per line -> partial)". The test asserts
   only a bare `assert.rejects(pressTickets(ins))`. The note's I2 says "a refusal names the line or the change"; from
   reading, a refusing further record surfaces the ticket create's own refusal with no finding named among up to 25
   (the test checks no message, so this is not pinned either way).
   Fix: assert the refusal text, prefix it with the line's number, and add a control on the further-record loop whose
   declared red is the test's ticket-count assertion ("all or none: no ticket is made when one refuses"), not the
   bare rejection (a control that removes a refusal reds with node's missing-rejection message).

4. The compiler-side admission refusal has no test and no control (claim 7 says "binder and compiler").
   packages/compiler/src/compiler.ts:671-708. Its rule sentence ("Only a built-in, company-owned record type's own
   create can be offered to a button.") appears in no file under test/. The one admission test
   (test/unit/docgen-customize.test.ts:618, case "a tenant type carrying the admission") is answered by the binder
   (packages/canonical-model/src/document-generation.ts:424-425), and control `docgen3b-tenant-admission` mutates the
   binder only. The binder runs only when a button targets the type, so this block is the sole refusal of
   (a) `generationTarget` forged onto a tenant create that no button targets and (b) an admission on a built-in type
   that is not company-owned, which is the I4 pin the record's Decisions section relies on.
   Fix: one unit test compiling (a) and (b), each expecting the rule sentence, plus a control on the block.

5. The record says a line "archived between plan and key" refuses; only an edit is tested.
   docs/execution/packets/X5-DOCGEN-3.md:19 (claim 3); test/postgres/docgen-raise.test.ts:861-890; design note §Batch
   ("Red: a line archived between plan and lock refuses and commits nothing"). The code handles it
   (docgen-capability-executor.ts:618-629: an archived line is missing from the re-read), but no test archives a
   finding while the key is held.
   Fix: add the archive step as a second case in the same test; control `docgen3-line-reread-skipped` then kills both.

6. No control for the per-line once-store path, and the retired slice-1 control leaves a branch unpinned.
   test/evidence/X5-DOCGEN-3.expected-red.json: `docgen3b-store-write-dropped` replaces `once` with `once && perLine`,
   so it controls only the header/PO row. Nothing declared kills (a) the per-line store write
   (docgen-capability-executor.ts:703-721), (b) the plan's un-raised filter (:474-479) or (c) the under-key re-check
   (:668-676); the design note lists "repeat press raises nothing new" as a control. With `docgen1-once-dropped`
   retired, the back-link fallback for a record "raised before the store" (:679-694) is killed by nothing.
   Fix: add the per-line store-write control (`once && !perLine`, killing the 3a I1 test at :737), and either a test
   with a pre-store raised record for the fallback or delete the fallback (no tenant has pre-store rows).

7. Note, to file: restoring an archived raised record gives two live records for one line.
   packages/postgres-provider/src/docgen-capability-executor.ts:655-662; db/migrations/0143_docgen_raised_records.sql
   (docgen_release_raised, lines 93-108); tenant types get a restore operation
   (packages/customization/src/apply/record-type.ts:362). Ticket T1 archived -> next press releases its row and
   raises T2 -> T1 restored: two live tickets for one finding, one live store row. I1 as worded ("at most one live
   raised record") does not hold across restore. Same shape as slice 1's back-link check and not in the design note;
   from reading, not run.

8. Note, to file: `docgen_release_raised` does not tie `target_table` to `target_entity`.
   db/migrations/0143_docgen_raised_records.sql:93-108. It proves "archived" in whichever module table the caller
   names. Only the runtime role can execute it and the executor passes the target's own table
   (docgen-capability-executor.ts:659-662), so no person reaches it today; pin it before the store gets a second caller.

Disclosures. Money: this packet does no money arithmetic (values are copied as stored decimal strings; unit price is
refused at apply), so there is nothing to round or place. Scope: nothing outside 3a/3b; the other touched tests are a
classified-count bump (694 -> 697), the new table's tenant-completeness row, one re-pinned digest, two link-registry
rows, and controls re-pointed at re-indented text. Controls: all 1939 manifest entries' `original` text occurs exactly
once in its file at the tip (checked by script); none was run red here. Record-claim `changedPaths` equals
`git diff --name-only 4a8ab095a 0c8645850`. Secret scan: no secret-shaped literal added; the one long hex added to a
test is a re-pinned content digest at test/unit/inventory-definition.test.ts:317.

For the owner:
The new buttons do what was promised and never make a record twice, but if a press succeeds and the reply is lost, the automatic retry shows an error instead of "done", for both the per-line button and the purchase order button.
That and a few missing safety tests need one small fix round before this merges; nothing here touches money or lets anyone create a record they should not.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-6; 7 and 8 are fixed here too, since they are small.
(1) A retried press with the same key replays. The stamped order date is taken once and stored with the key; it is never re-read from the clock in the digested input.
(2) A retried per-line press looks up the receipt before planning, and replays.
(3)-(6) Add the missing controls and tests. The all-or-nothing refusal names the line.
(7) Restoring an archived raised record refuses while its line has a live re-raise.
(8) docgen_release_raised ties target_table to target_entity.
Reviewer: Fable 5.2.
