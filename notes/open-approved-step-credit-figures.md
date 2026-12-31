by READ-REAL-FAULTS-1, 2026-12-31T14:33Z

FREE, small, one piece. Found in the read of REAL-FAULTS-1 (3077e0618f); seen in the code, NOT tried.
An action that needs an approval and also lets a record through over its credit limit, or unpaid (condition creditLimit or billsPaid with otherwise 'warn'), can perhaps not be pressed after the yes. The page asks for the approval before figuresSeen is in the input (askApproval, apps/web/src/surface-runtime.ts), the press sends it, and approvalArgumentsDigest (packages/postgres-provider/src/move-approval.ts) binds it. It refuses and changes nothing.
First a red test on PostgreSQL: approve, then press. If red: leave FIGURES_SEEN out there as REAL-FAULTS-1 did with RULE_WORTH_SEEN; the press judges the figures by itself (throughRefusal). Look at billedRest and ruleInputs in the same test. Start from packet/REAL-FAULTS-1, which changes the same lines.
