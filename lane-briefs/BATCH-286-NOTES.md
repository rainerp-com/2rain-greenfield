# BATCH-286: notes of the orchestrator (binding; read again after each piece)

1. READY: TIME-RULES-1 at df1bfd1f5. Grant: north_star_runtime EXECUTE on platform.time_periods(uuid,text,uuid,date,date).
2. READY: SOURCES-MORE-1 at 30c0d169c. Grants: north_star_module_runtime EXECUTE on north_star_internal.move_approval_rows, move_approval_told, open_item_sends_read, time_entries_read, time_spans_of, workflow_approval_rows, workflow_plan_answered.
3. READY: BUTTON-ACTS-2 at 6b924bbc0. Grants: north_star_runtime EXECUTE on platform.stock_lot_date_set, stock_expired_allow, stock_lot_form_did.
4. Not ready yet: BOOKS-GAPS-1 (accepted; its long gates run), SCAN-1 (being built). Each gets a line here with its SHA and grants when it is ready.
5. A test never searches a page or an answer for bare digits ("333") without leaving out IDs and the moment it was read: batch 283 lost a queue run to one.
6. READY: ROLE-SHARED-2 at cd306d9b8. Grants: EXECUTE on platform.role_shared_press and platform.role_shared_offer, to the login its record names. Its two questions to the owner stay open: keep the narrower answer (contacts only; a field a company added stays closed).
7. packet/BATCH-283 has a new CI job, `unit-upgrade`, with a producer and a script of its own (customization-upgrade.test.ts runs alone). Take it with the merge; it stays in every list that names `unit-walkthroughs`.
8. READY, CODE FINAL: BOOKS-GAPS-1 at 502ed376d (code as at bc6107e3e, only the record after it). Grants: north_star_runtime EXECUTE on platform.ledger_turn_back_review, ledger_turned_back, ledger_apply_turn_back, ledger_own_money, open_item_write_off_refusal; north_star_module_runtime EXECUTE on north_star_internal.bank_source_not_matched, stock_source_beside_books. Its long gates still run in its own lane: join this SHA now, do not wait; when it says CODE FINAL, merge its last small difference as a second merge before 'all pieces joined'.
9. packet/BATCH-283 is at 309b48101 now: CI-ONCE-1 (the queue does not repeat what passed; ci.yml, .github/scripts, their tests, AGENTS.md, CLAUDE.md) and `unit-upgrade`. Take it with your next merge of 283 or of main. Read CI-RULES-1227.md again, its last section.
