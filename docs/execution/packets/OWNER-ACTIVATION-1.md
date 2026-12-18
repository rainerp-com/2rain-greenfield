# OWNER-ACTIVATION-1 — An approved design goes live without a publishing-service call

Status: STOP (in progress; design chosen, build not yet green)

## Choice (written before building)

1. Shape: automatic. One worker tick, `runApprovedActivations`, picks up every approved staff attempt in its realm that has no outcome yet.
2. It needs no request from the signed-in owner, so no permission is read, added or widened, and no ERP request gains a database role.
3. Discovery runs on the existing verifier login (`north_star_activation_verifier`), the same login that already records staff approvals.
4. If the attempt still needs storage, the existing materializer login runs the unchanged `executeApprovedAttempt` for that attempt's own preparation.
5. The worker re-checks the approval itself (`module_storage_read_approved_attempt`), so a wrong attempt id cannot be prepared.
6. Activation is the unchanged `activateDecisionAttempt`: lineage check, `awaitsStorage`, then the kernel's `activate` and verification.
7. Without the materializer the tick only reports `STORAGE_NOT_READY` and leaves the approval usable, as today.
8. A signed-in "Make it live" action was rejected: it adds a form, a permission question and a request record for the same end state.
9. Production runs it as `staff activations` with the two existing logins; no migration, no grant, no Critical file edited.
10. The tick takes no attempt id from a caller; replay finds an outcome and does nothing.
