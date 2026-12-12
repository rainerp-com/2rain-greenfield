VERDICT: FIX
(The Fable reviewer returned this as its final report; the orchestrator transcribed it. Reviewed b5599b4c9; the packet's own diff is e8a1b1586..b5599b4c9. Read only; nothing was run.)
Holds by reading: one connection and one COMMIT in the coordinator; the kernel's four COMMITs and its finally handled in enlisted mode; receipt-first lookup; slip ids from the step key; the nothing and adopt plans; the Take-alone refusal.
1. session.ts:2507-2512 and :3627-3645: the agent says "Nothing was changed" on TASK_COMMIT_UNCERTAIN. It needs an unknown outcome ("could not confirm it was saved; call again with the same key or verify") and a unit test.
2. document-stock-executor.ts:59-78 (refuseConfirmOutsideTask) has no test or control; test (h) only calls take. Extend (h) to confirm a waiting slip alone. Add control atomic-confirm-alone-on-move-record.
3. atomic-task.ts:103-113: sqlState() ignores InventoryPostingError details.sqlstate, so kernel lock timeouts and deadlocks are not retried, and the web shows no Retry. Read details.sqlstate in both places. Add a real lock-holding test.
4. semantic-operation-gateway.ts:2039-2077: the reviewed-set comparison has no test or control, and acceptance (f) is missing (a line edited after review). Add (f) and control atomic-reviewed-take-set-unchecked. Compare the host line too, or record the deviation.
5. Read items 5 and 8 are not fully delivered:
   - the atomic-refused-outcome-commits control is filed instead of built (the ignoreRefusedOutcome seam ships untested);
   - there is no TASK_KEY_REUSED control;
   - the kernel's replay throws (:1607, :1716, :2103) are untested;
   - there is no guard-refusal case in (b) and no parts-already-taken case in (g);
   - ta[REDACTED-TOKEN-SHAPED] is dead code.
6. The ADR-0026 amendment and the design note are not on this branch. Merge ATOMIC-TASK-DESIGN into S1.
7. atomic-task.ts:336-345: a COMMIT error with class 08 or 57P0x, no SQLSTATE, or a broken flag is ambiguous and must be Ta[REDACTED-TOKEN-SHAPED].
8. TASK_KEY_REUSED is worded "not done... Nothing was changed" (surface-composition.ts:4479-4480; session.ts:3641-3644). Reword it.
9. surface-composition.ts:4013-4017: a together session can fall through to COMPOSITION_UNCERTAIN ("Earlier steps may have committed"). Add a browser or contract test for the web runner and agent tools.
10. Smaller items:
   - the approval card shows raw UUIDs;
   - the receipt hardcodes host revision 1 (atomic-task.ts:290);
   - the join check runs at run time, not at activation;
   - the hold time was not measured.
Controls: 14 checked by reading; originals match once.

## Orchestrator ruling (2026-12-11)
FIX, one round. All of items 1-10, each with a test, and controls where named. Then one Fable confirm read.
No waivers: build the item-5 control; do not delete the seam to avoid it.
Merge origin/packet/ATOMIC-TASK-DESIGN into S1, so the ADR-0026 amendment and the note land with the kernel change.
Add the activation-time join check (10). Measure the hold time.
Not launched now (usage line). The next orchestrator charters ATOMIC-TASK-S1-FIX, based on packet/ATOMIC-TASK-S1.
