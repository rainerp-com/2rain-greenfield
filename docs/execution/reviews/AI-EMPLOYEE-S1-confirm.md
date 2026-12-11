VERDICT: MERGE
Confirming read of packet/AI-EMPLOYEE-S1 at 61fbf5937 (fix round vs c2f4c2f2c; main-merge content ignored). Read-only; nothing executed.
All seven ruling items are really fixed. No new silent harm found. Six notes below, none blocking, none reachable through S1's five tools.

RULING ITEMS
R1 fixed. db/migrations/0141_ai_employee_accounts.sql:494-507 rewrites the requester of an AI submission to the issuance's person, so the
   existing "requester cannot decide" bar (0119:77, :262, :313) stops that person approving it; an AI with no open issuance named by the host
   is refused (fails closed). 0141:473 bars an AI deciding a workflow retry; 0141:511-522 bars staff decision authority (same body as 0055:112
   plus the AI line; attributes and grants unchanged; no later redefinition exists). Host names the issuance at
   packages/postgres-provider/src/request-context.ts:993-1007. Requester cannot be changed afterwards (0119:99-110).
R2 fixed. packages/operations-agent/src/risk.ts:256-263 asks when ANY class in the plan is "ask"; session.ts:1931-1947 passes every step's class.
R3 fixed in the record (claim 7 says the three classes are stored, not yet reached; enforced from S7/S11).
R4 fixed. (a) 0141:412-415 refuses an AI named as initiating, approving or delegating person before the kind branch. (b) 0141:422-424 locks
   the account row FOR SHARE; the table policy is FOR ALL, so the lock sees the same row the read did (no fail-open at :427).
R5 fixed. Tests at test/postgres/ai-employee.test.ts:549-806 cover every listed case; controls exist for the decider bar, company and ended issuance.
R6 fixed. Record claims 5-7 now say what the code does; change documents got a guard (0141:477-488).
R7 fixed. apps/api/src/assistant-endpoint.ts:195-214 reports a failed end (issuance id only); stale issuances on restart listed under Deferred.

CONTROLS (18 entries; 9 new)
Each "original" occurs exactly once on head and each kill names one existing test and one existing message. On reading, every new mutation
leaves valid code and reds its declared assertion for the intended reason (missing refusal or wrong requester), with no other test in the
named file affected. The re-pointed "never recorded as a person" control still bites: its row names Rae only as executor (test :273-288, initiating person left as the buyer).

NOTES (not blocking)
1. The merge 71e4ed891 kept one of two parallel fix pushes; the dropped one (4db7579b6) was slightly stronger in two places: it also locked
   the issuance row (so an "end" waits for a write in flight) and refused a submission from a stopped AI inside SQL. Head locks only the
   account (issuance read at 0141:428-430 is unlocked), which is all the ruling asked; a write already past the check can still commit just after an end.
2. No test or control for the AI-decider bar on workflow_pending_approvals (0141:471); claim 3 names it. Record-move and retry are covered.
3. The new change-document guard (0141:477-488) has a test (ai-employee.test.ts:656-668, executor-as-HUMAN branch only) but no control.
4. Fix 2 is proven at function level (test/agent/business-map.test.ts, settingsRunPlan); no session-level test with a non-monotone setting,
   so the wiring at session.ts:1947 is confirmed by reading only. The older "ask must ask" control still covers the single-class case.
5. The fix 1 test sets the issuance setting by hand and inserts the request row directly; the real path (host setting -> move_approval_request
   -> person's decide answers selfRefused) is not exercised end to end. If the host line were lost the AI's request is refused, not mis-recorded.
6. ai_requester_is_the_person (0141:497-500) accepts any open issuance of that AI named by the host and does not compare the issuance's
   company with the request's company; the policy gateway does that binding.

VERIFIED
- CI full run 48732627037: success on 97addbec9; head 61fbf5937 differs from it only in the packet record.
- Counts: manifest 18 entries, 15 migration-targeted; main CLASSIFIED 693 + 15 = 708 (expected-red-live-target.test.ts:811). 10 tests in the file.
- Record claim base c42d0f106 equals the merge base with main.

NOT VERIFIED
- The 18-control replay: last run on 0cc1bc7a8, before the migration was renumbered 0138 -> 0141 and before two main merges. CI's
  check:expected-red only validates manifest text (no replay); file content of the migration is unchanged apart from the name.
- Nothing was executed by me: tests, controls and migration replay are assessed by reading.
- Whether another main migration now also touches staff_require_decision_authority after 0141 (none found by grep on this branch).

## Orchestrator ruling (2026-12-11)
MERGE on the Fable confirm read. All of R1-R7 are fixed.
Integrator items (the train lane does these; each needs a test and a control):
(1) Restore the issuance-row lock from 4db7579b6, which merge 71e4ed891 dropped. A write past the check must not commit after an issuance ends.
(2) Add a test and a control for the AI-decider bar on workflow_pending_approvals (0141:471).
(3) Add a control for the change-document guard (0141:477-488).
(6) ai_requester_is_the_person also compares the issuance's company with the request's company.
The integrator re-runs the 18 controls on the train tree, after the renumber.
(4)-(5) Owed in hardening: session-level and end-to-end request-then-decide tests.
