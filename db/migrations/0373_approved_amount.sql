-- APPROVED-AMOUNT-1: an approved amount changes only after the approval is taken back.
--
-- 1. record_creation_occurrences gets the order in which one record's moves were named. The writer
--    of a move holds the record's row lock when it names it, so for one record this order is the
--    order of its moves; a transaction number is not (it is taken at a transaction's first write).
-- 2. move_approval_standing: for the moves of a record type that are approved by amount, whether
--    this record went through each and has not been back since in the stage it starts from, and
--    what was approved then, by whom. It only reads, in the trusted tenant and environment and the
--    company the server names. What it answers is shown to a person only by the caller, who asks
--    first whether they may read the amount. No table, right, role or grant to a person.
ALTER TABLE platform.record_creation_occurrences
  ADD COLUMN occurrence_order bigint GENERATED ALWAYS AS IDENTITY;
CREATE INDEX record_creation_occurrences_moves_idx ON platform.record_creation_occurrences
  (tenant_id, environment_id, record_id, occurrence_order) WHERE kind = 'transitioned';

-- p_moves: [{operation, transition, from}]. `went`: true or false for a record of a company, whose
-- moves are named; NULL for a shared one, whose moves are not. `approved`: a yes was used by that
-- passage. Amount and currency are absent for a yes that was given before the move went by amount.
CREATE FUNCTION north_star_internal.move_approval_standing(
  p_record_type text, p_record uuid, p_company uuid, p_moves jsonb
) RETURNS TABLE (operation text, went boolean, approved boolean, amount text, currency text, names jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e)
  SELECT m.operation,
         CASE WHEN p_company IS NOT NULL THEN last.at IS NOT NULL AND NOT EXISTS (
           SELECT FROM platform.record_creation_occurrences back
            WHERE (back.tenant_id, back.environment_id, back.record_id) = (scope.t, scope.e, p_record)
              AND back.kind = 'transitioned' AND back.record_type = p_record_type
              AND back.company_id = p_company AND back.to_state = m."from"
              AND back.occurrence_order > last.at) END,
         used.names IS NOT NULL, used.amount, used.currency, coalesce(used.names, '[]'::jsonb)
    FROM scope
    CROSS JOIN jsonb_to_recordset(p_moves) AS m(operation text, transition text, "from" text)
    LEFT JOIN LATERAL (
      SELECT o.occurrence_order AS at, o.writer_xid FROM platform.record_creation_occurrences o
       WHERE (o.tenant_id, o.environment_id, o.record_id) = (scope.t, scope.e, p_record)
         AND o.kind = 'transitioned' AND o.record_type = p_record_type
         AND o.company_id = p_company AND o.action_id = m.operation AND o.from_state = m."from"
       ORDER BY o.occurrence_order DESC LIMIT 1) last ON true
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(s.display_name ORDER BY north_star_internal.move_approval_step(a)) AS names,
             max(a.staged_input#>>'{approvalStep,amount}') AS amount,
             max(a.staged_input#>>'{approvalStep,currency}') AS currency
        FROM platform.record_move_approvals a
        LEFT JOIN platform.staff_accounts s
          ON (s.tenant_id, s.environment_id, s.principal_id) = (a.tenant_id, a.environment_id, a.decided_by)
       WHERE (a.tenant_id, a.environment_id) = (scope.t, scope.e)
         AND a.approval_kind = 'move' AND a.status = 'CONSUMED'
         AND a.record_type = p_record_type AND a.record_id = p_record
         AND a.legal_entity_id IS NOT DISTINCT FROM p_company
         AND a.operation_id = m.operation AND a.transition_id = m.transition
         AND a.consumed_xact = CASE WHEN p_company IS NOT NULL THEN last.writer_xid ELSE (
           SELECT c.consumed_xact FROM platform.record_move_approvals c
            WHERE (c.tenant_id, c.environment_id) = (scope.t, scope.e)
              AND c.approval_kind = 'move' AND c.status = 'CONSUMED'
              AND c.record_type = p_record_type AND c.record_id = p_record AND c.legal_entity_id IS NULL
              AND c.operation_id = m.operation AND c.transition_id = m.transition
            ORDER BY c.consumed_at DESC LIMIT 1) END) used
$$;
REVOKE ALL ON FUNCTION north_star_internal.move_approval_standing(text, uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approval_standing(text, uuid, uuid, jsonb)
  TO north_star_runtime, north_star_module_runtime;
