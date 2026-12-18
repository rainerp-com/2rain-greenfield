# BATCH-245 status

- 2026-12-18 22:55 UTC: started. origin/main = 0c290775e (no main merge needed). All lane SHAs match the brief.
- gh: REST works (gh auth status misreports). Workflow dispatch: not yet tried.
- Node 22.22.2 installed in sandbox.
- 23:40 UTC: merges 1-4 done (OWNER-SEAT-1, OWNER-ACTIVATION-3, ROLE-PUBLISH-SIGNED-1, RESOURCE-ALLOCATION-1); claude/batch-245 @ 35ea2b75. Not yet verified (no tests run).
  - staff_role_catalog hazard: 0197 (RA) re-creates 0192's staff_selected_grants + booking_explicit_permissions in its explicit set, and no longer replaces staff_role_catalog. Controls retargeted to 0197 (allocation-overbook-explicit-only, stock-setup-explicit-only, x42-s2-field-approval).
  - New PostgreSQL shard 133 (staff-owner-activation-recovery, 360 s) wired in ci.yml/run-matrix/package.json/producers/lock-observability.
