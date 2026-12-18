# BATCH-245 status

- 2026-12-18 22:55 UTC: started. origin/main = 0c290775e (no main merge needed). All lane SHAs match the brief.
- gh: REST works (gh auth status misreports). Workflow dispatch: not yet tried.
- Node 22.22.2 installed in sandbox.
- 23:40 UTC: merges 1-4 done (OWNER-SEAT-1, OWNER-ACTIVATION-3, ROLE-PUBLISH-SIGNED-1, RESOURCE-ALLOCATION-1); claude/batch-245 @ 35ea2b75. Not yet verified (no tests run).
  - staff_role_catalog hazard: 0197 (RA) re-creates 0192's staff_selected_grants + booking_explicit_permissions in its explicit set, and no longer replaces staff_role_catalog. Controls retargeted to 0197 (allocation-overbook-explicit-only, stock-setup-explicit-only, x42-s2-field-approval).
  - New PostgreSQL shard 133 (staff-owner-activation-recovery, 360 s) wired in ci.yml/run-matrix/package.json/producers/lock-observability.
- 00:40 UTC (12-19): all 11 lane merges done (steps 1-10, incl. RATED-SOURCES-1/2), plus coverage decisions and shard rebalance. claude/batch-245 @ 6690fc3c. Typecheck clean. Not yet: release/pins/snapshots regen, tests, CI.
  - Migrations: 0192 owner_seat, 0193 stock_account_setup, 0194 staff_activation_settings, 0195 staff_review_without_storage, 0196 booking_release_guard, 0197 booking_resource_plan, 0198 ledger_recognition, 0199 bank_reconciliation.
  - ledger_grant_immutable: 0199 carries recognition + bank capability lists; DR control revrec-ai-pin retargeted to 0199.
  - Rungs: RA 131/132, DR 133, UC1 calc 134, UC2 link-read 135, collect/rated surface 117/118 (BUILTIN-LINKS-2 surface 116 kept).
  - Language coverage: finishes under 3 GB (1.5 GB heap, ~8 s ledger) -> step 10 kept. New decision files for RA, DR, RATED-SOURCES-1 obligation kinds.
  - New shards 133-139.
