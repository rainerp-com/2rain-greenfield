-- ENGINE-GRANTS-EXPLICIT-1 (INTERCOMPANY-2 ruling 5, BANK-RECONCILIATION-1;
-- final ruling of the batch-245 integration review). 0192's intercompany rows
-- and 0199's eight bank rows were seeded without explicit_only, so
-- staff_selected_grants (0197) gave every "all" role, the shipped Admin
-- included, intercompany_post, bank_deposit, bank_reconcile and
-- bank_unreconcile with their app permissions. They become explicit-only, as
-- stock setup is (0193): never implied by "all", held by the owner seat (which
-- names every permission) and by a role only when it names the permission.
-- A role that names a permission is unaffected: staff_selected_grants admits a
-- named permission before it consults the explicit set. The two recognition
-- rows (0198) stay implied (DEFERRED-REVENUE-1 ruling 8).
DO $$
DECLARE flagged integer; BEGIN
  UPDATE platform.capability_engine_grants SET explicit_only = true
   WHERE binding = '' AND NOT explicit_only AND capability_id IN (
     'northstar.ledger:capability.ledger_intercompany_post',
     'northstar.ledger:capability.ledger_intercompany_reverse',
     'northstar.ledger:capability.bank_deposit',
     'northstar.ledger:capability.bank_deposit_void',
     'northstar.ledger:capability.bank_statement',
     'northstar.ledger:capability.bank_match',
     'northstar.ledger:capability.bank_line_post',
     'northstar.ledger:capability.bank_complete',
     'northstar.ledger:capability.bank_reopen',
     'northstar.ledger:capability.bank_discard');
  GET DIAGNOSTICS flagged = ROW_COUNT;
  -- Intercompany post (2 rows), reverse (1) and the eight bank rows.
  IF flagged <> 11 THEN
    RAISE EXCEPTION 'expected 11 engine grant rows to become explicit-only, found %', flagged;
  END IF;
END $$;
