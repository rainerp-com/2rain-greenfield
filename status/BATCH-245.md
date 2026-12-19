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
- 01:40 UTC: pins re-derived (commit 8b7fb073): release, schema snapshot, X9 root, booking-slot v1/v2, goldens, combined/compile-perf/census/learn-tour counts, PINNED_UNCLASSIFIED, AI-COVERAGE row, application-grants.tsv (+4 lines, below).
  - CRITICAL READ OWED (grant SQL): application-grants.tsv lines added, each declared by OWNER-ACTIVATION-3's own 0194_staff_activation_settings.sql lines 117-118:
    north_star_activation_verifier platform.staff_activation_waits INSERT/SELECT/UPDATE *
    north_star_runtime platform.staff_activation_waits SELECT *
  - gh workflow dispatch WORKS. Hosted preflight on 8b7fb073: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50410356453
- 02:30 UTC: claude/batch-245 @ f59756ae — fixes after preflight #1 (50410356453, FAILED: declarations TS2742, expected-red drift x3, tenant manifest staff_role_narrowings, surface SURF001/no-SQL scan). All fixed locally; preflight #2 on 5170e118: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50412247263 (running). Later commits: ai-builder-parity matrix rows, unit walkthroughs move.
  - Decisions to read: (a) surface-runtime-seam allowlist gains customize-formula.ts and customize-collect-form.ts (parts of the local-demo Customize screen, imported only by it); (b) customize-screen addField template split before "Pick from" so the no-SQL regex does not read `<select ...> ... from` as SQL; (c) tenant manifest: staff_role_narrowings tenant-scoped (ROLE-PUBLISH-SIGNED-1 never classified it); (d) link registry: openItemPostings[].counterRole.recognition.creditsRelationId = never; (e) ai-builder-parity: 'screen declareResourceBlock' unmeasured (count 9->10), saveStaffRole NO_BUILDER_FORM; (f) AI-COVERAGE row for bookkeeping_stock_setup (o1/humanRequired yes x4 — copied from sibling ledger rows, not measured).
  - Local verification so far: typecheck, declarations emit, prettier (all), eslint (changed files), regen --check, expected-red static OK (4160 entries), architecture suite (only sandbox fake-docker `docker ps` tests fail), release checks, all release pins re-derived and passing, lane unit files pass.
- 03:05 UTC: preflight #2 on 5170e118 GREEN (50412247263). Head now f59756ae (two test-only commits: ai-builder-parity rows; unit walkthroughs move of resource-allocation + language-coverage-recursion). Preflight #3 on f59756ae: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50413817290
  - Expected-red controls run (123 controls: every entry of OWNER-SEAT-1, STOCK-ACCOUNT-SETUP-1, ROLE-PUBLISH-SIGNED-1, RESOURCE-ALLOCATION-1, DEFERRED-REVENUE-1, BANK-RECONCILIATION-1, INVENTORY-FOR-CUSTOM-APPS-2, plus retargeted/hazard controls x42-s2-field-approval, x42-s2-unverified-release, delegated-ledger-grant-identity, builder-stock-bill-side, supplier-confirm-other-author, intercompany-2-wider-grant, booking-class-outage-overlap, unit-exclusion) on f59756ae: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50413844530
  - Not run as controls: UC1/UC2/BILLABLE/RATED/BUILTIN-LINKS-2/COVERAGE-RECURSION/OWNER-ACTIVATION-3 lane manifests (verified on their branches; the merges did not move their targets per the static check).
  - Local PostgreSQL: application-grants and bank-receipt-ai-provider now pass; others in progress.
- 03:30 UTC: preflight #3 on f59756ae GREEN: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50413817290
  - FULL CI #1 dispatched on claude/batch-245 expected_head=f59756ae: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50414908233
- (times above are approximate; real clock: full CI #1 started ~23:55 UTC 12-18)
- FULL CI #1 (50414908233) on f59756ae: FAILED. Root causes (all fixed in 01151d03):
  1. shard 1/3/40 SchemaDriftError: sandbox en_US initdb ordered attest_booking_approval overloads differently; snapshot regenerated on C-locale PG (proven: C-locale regen of base == committed base). CI snapshots-mode run 50415614921 itself failed (runner out of disk in the replay generator).
  2. OWNER-SEAT-1 pre-licenses the owner as approver: staff-published-assignment, staff-owner-activation, staff-supplier-confirm-negatives (preview-author role gone), browser staff journey (recovery-cover case) adapted; same refusals asserted.
  3. BANK withholds 3 perms from demo full role: learn-guide + page-budget copy 5 grants (was 2).
  4. ledger-journal-core: TRUNCATE ledger_lines CASCADE (bank FK to lines), as entries already did.
  5. fixed-asset-depreciation: bank.depositVoid added to known mirror reasons with asserted justification (cash/undeposited roles only; cost lines need role.fixed_asset). CRITICAL READ OWED: fixed_asset_entry_stands NOT extended.
  6. handyman H31 refusal text re-recorded (UC1 parses conditionals).
  - Controls run 50413844530: 3 ROLE-PUBLISH controls failed only because staff-published-assignment was red on the restored tree (cause 2); to re-run after fix.
- Preflight #4 on 01151d03: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50417901473
- Preflight #4 on 01151d03 GREEN (50417901473). Then found (local run of staff-owner-seat-boundaries) a merge-1 gap: platform.capability_engine_grants + CAPABILITY_ENGINE_GRANTS lacked 15 rows (INTERCOMPANY-2 x5 from base, recognition x2, bank x8) -> roles/owner seat got no engine grants for them (fails closed). Fixed in 1a097693 (rows added to 0192/0198/0199 + mirror, exactly as executors declare). CRITICAL READ OWED (grant data in migrations).
- Preflight #5 on 1a097693: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50419143301
- Preflight #5 on 1a097693 GREEN (50419143301). FULL CI #2 dispatched expected_head=1a097693: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50420172837
  - Controls re-run on 1a097693 (3 failed ROLE-PUBLISH + 5 key hazard controls): https://github.com/rainerp-com/2rain-greenfield/actions/runs/50420175740
  - First controls run 50413844530 (on f59756ae): see conclusion below once read.
  - Controls run 1 (50413844530, f59756ae): 110 green, 14 red — all 14 "restored suite is not wholly green" (staff-published-assignment / staff-supplier-confirm-negatives were red on the unmutated tree; fixed). Re-runs on 1a097693: 50420175740 (8) and 50420240506 (11).
- FULL CI #2 (50420172837) on 1a097693: FAILED, 4 real jobs (161 green): composed (same-profile successor: DB passed the default 256 MB tmpfs -> LINEAGE_INSTALL_VOLUME, diagnosed via files run 50422277109), shard 3 (staff-signin staff_ table count 14->16, OA-3), shard 85 learn-guide + commercial page-budget (engine grants now make Admin hold ledger intercompany_post/bank_* engine perms; tests copy 9 grants). Unit core ran ~16.6 min (994 s of tests) in run #1.
  - Fixes: 01b..9ce80f93..2a0b1d54. Preflight #6: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50424036431 ; files run (composed, learn-guide, page-budget): https://github.com/rainerp-com/2rain-greenfield/actions/runs/50424039258
  - Controls re-runs 50420175740 (8) and 50420240506 (11) on 1a097693: ALL GREEN. With run 1's 110 green, every one of the 123 selected controls is red-under-mutation and restored green (incl. allocation-overbook-explicit-only, stock-setup-explicit-only, x42-s2-field-approval, x42-s2-unverified-release, revrec-ai-pin, bank-ai-pin, delegated-ledger-grant-identity, builder-stock-bill-side, supplier-confirm-other-author, intercompany-2-wider-grant).
- Preflight #6 on 2a0b1d54 GREEN (50424036431); files run 50424039258 GREEN (composed-application-verification, learn-guide, page-budget).
- FULL CI #3 dispatched expected_head=2a0b1d54: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50425538548
  - CI #3: "Inventory browser runner" failed at 01:31 on INFRASTRUCTURE: apt `packages.microsoft.com ... InRelease 403 Forbidden` while installing Playwright browser deps (no test ran). Waiting for the rest of run #3.
- FULL CI #3 (50425538548) on 2a0b1d54: 164 jobs green; RED only "Inventory browser runner" = infrastructure (apt 403 from packages.microsoft.com installing Playwright deps, no test ran) + its downstream Executed-file reachability and CI gate. Unit core job 24:38 of 25 min (1400 s tests; run #1 994 s) -> customization-upgrade moved to unit walkthroughs (ff09e226). Walkthroughs 10:09.
- Preflight #7 on ff09e226: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50428547262 ; then the FINAL (4th) full CI.
- Preflight #7 on ff09e226 GREEN (50428547262). origin/main still 0c290775e (no main merge needed). FULL CI #4 (final) dispatched expected_head=ff09e226: https://github.com/rainerp-com/2rain-greenfield/actions/runs/50429204238
  - CI #4 at 02:14: shard 131 FAILED: combined-business-publish-13 "test timed out after 470000ms" (the per-test timeout; NOT raised). Same file passed in run #3 at 372.5 s (estimate 400 s) on an equivalent tree (only a unit-job file move between), so runner speed variance on a test near its limit; the batch's larger release likely moved it closer. Waiting for the rest of run #4.
