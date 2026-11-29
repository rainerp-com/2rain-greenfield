# X12-DERIVED-CHAINS targeted check of the fix round (Codex gpt-6.2-astra, read-only, tip 511850b69)

FIX

**B1 — An ordinary UI write can cross the swap.** The pointer lock runs only for workflow writes. A UI create can compute 90.00 under the old rule, remain uncommitted while `beforeSwap` sees an empty table, then commit after the 85.00 rule goes live. Fence every fresh business write against its exact pointer, release and fence with `FOR SHARE` held through commit. Test this interleaving with two transactions. `packages/postgres-provider/src/module-runtime-interpreter.ts:865` · `packages/postgres-provider/src/trust/postgres-trust-service.ts:555`

**B2 — Staff activation skips the check.** The staff verifier activates an approved customization without supplying `beforeSwap`. A line saved after approval leaves the approval’s fence valid, so the verifier can swap over that committed line. Make the live-row check mandatory at the kernel swap for affected release pairs and run it through the swap transaction’s client. The current callback reads through the separate admin connection. `apps/api/src/staff-decisions.ts:128` · `packages/postgres-provider/src/release-activation-service.ts:768` · `packages/postgres-provider/src/customization-service.ts:2613`

**B3 — Rollback can hide a populated table from admission.** Create a record type with an editable net field, save 90.00, then roll it back. Reintroduce the same type and fields in one change set with net derived as 85.00. The guard skips the entity because the live release omits it, while the materializer reuses its populated table. Check physical tables named by either release and skip a candidate-only table only after confirming it does not exist. `packages/postgres-provider/src/derived-value-admission.ts:135` · `packages/postgres-provider/src/module-storage-materializer.ts:1663`

**B4 — Both operand refusals stop at the authored definition.** A hash-consistent query catalog can still default an absent subtotal to zero and show 25.00 freight as the grand total. An operation catalog can substitute `balance` for an approved operand, leaving the stored value stale after payment. At release admission, compare each get’s `derivedTotals` and each create/update’s `derivedFields` with the binder output for that entity. `packages/canonical-model/src/line-totals.ts:300` · `packages/canonical-model/src/line-totals.ts:200` · `packages/postgres-provider/src/release-repository.ts:999`

**N1 — The rung collision is closed.** All four ladders and the runtime maxima agree on operation 16 and query 9. The exact-name exception correctly classifies `OPEN_ITEM_POSTING_READER` as operation 15 and preserves the other families’ assignments for future packets. `scripts/renumber-rungs.mjs:65`

**N2 — The approval text now shows each absence default.** This was a read-only source check. I verified the rung classification in memory and did not run the test suite. `packages/customization/src/render.ts:477`


## LEAD-C rulings (2026-11-29)
- B2 IN ROUND 2: the live-row check must run in the kernel swap itself (release-activation-service), on the swap transaction's client, for every activate/rollback caller (staff verifier included), not as an optional caller `beforeSwap`.
- B3 IN ROUND 2: a table named by the candidate release (or by any release for that entity) that already exists in the database is checked for live rows; skip only after confirming the table does not exist.
- B4 IN ROUND 2, X12's own pins only: at release admission compare each get's `derivedTotals` and each create/update's `derivedFields` (incl. evaluation order and absence defaults) with the binder output for that entity, the same pattern as LINE_TRANSITION_PROJECTION_CONTRACT_MISMATCH (refuse by name).
- B1 NOT IN ROUND 2 (owed before first tenant): an uncommitted ordinary write racing the swap. The fix is a hot-path write fence; narrow the record's claim to "committed rows at the swap" and list the race under Owed before first tenant.
