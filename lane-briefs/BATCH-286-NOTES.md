# BATCH-286: notes of the orchestrator (binding; read again after each piece)

1. READY: TIME-RULES-1 at df1bfd1f5. Grant: north_star_runtime EXECUTE on platform.time_periods(uuid,text,uuid,date,date).
2. READY: SOURCES-MORE-1 at 30c0d169c. Grants: north_star_module_runtime EXECUTE on north_star_internal.move_approval_rows, move_approval_told, open_item_sends_read, time_entries_read, time_spans_of, workflow_approval_rows, workflow_plan_answered.
3. READY: BUTTON-ACTS-2 at 6b924bbc0. Grants: north_star_runtime EXECUTE on platform.stock_lot_date_set, stock_expired_allow, stock_lot_form_did.
4. Not ready yet: ROLE-SHARED-2, BOOKS-GAPS-1 (both accepted; their long gates run), SCAN-1 (being built). Each gets a line here with its SHA and grants when it is ready.
5. A test never searches a page or an answer for bare digits ("333") without leaving out IDs and the moment it was read: batch 283 lost a queue run to one.
