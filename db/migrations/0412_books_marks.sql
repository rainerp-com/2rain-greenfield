-- BOOKS-ASK-1: the posted lines, as any report, list or question reads them, say which marks a line has: the shop,
-- the place, whatever a company named a kind of (0326). It is 0387's function with one column more, `marks`: by the
-- kind, the ID of the record, or `hidden` where this person may not read its type in this company. Nothing else of
-- it changes: the same gate, the same rows, the same reader. It is dropped and made again because a function
-- cannot be given a column; the one right it had is given back as it was. No table, role or new right.
DROP FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date);
CREATE FUNCTION north_star_internal.ledger_source_lines(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date)
RETURNS TABLE (row_id text, entry text, day date, code text, account text, kind text, class text, currency text,
  debit numeric, credit numeric, net numeric, how text, takes_back text,
  from_type text, from_record uuid, job_type text, job_record uuid, marks jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; seen text[]; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog');
  -- The one plain read of a type, as the drill of the general ledger finds it (ledger_visible_source, 0106).
  SELECT coalesce(array_agg(r.type_id), '{}') INTO seen FROM (
    SELECT q->>'sourceEntityId' AS type_id FROM jsonb_array_elements(catalog->'queries') q
      WHERE q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
        AND q#>>'{legalEntityScope,cardinality}' = 'exactlyOne' AND q#>>'{filter,kind}' = 'booleanPredicate' AND q#>>'{filter,value}' = 'true'
        AND q->>'sourceEntityId' IN (
          SELECT x.source_type_id FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
            AND x.accounting_date BETWEEN since_day AND through_day AND x.source_type_id IS NOT NULL
          UNION SELECT m->>'entityId' FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
            WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company))
      GROUP BY 1 HAVING count(*) = 1 AND bool_and(north_star_internal.ledger_may(company, q->>'permissionId', q->>'sourceEntityId'))) r;
  RETURN QUERY
    SELECT x.entry_number || '/' || l.line_number, x.entry_number::text, x.accounting_date, a.account_code, a.account_code || ' ' || a.label,
        split_part(a.kind_role_id, ':role.', 2), k.role_class, l.currency_code, d.debit, d.credit, d.debit - d.credit, x.entry_kind,
        CASE WHEN x.reverses_entry_id IS NOT NULL OR coalesce(x.reason_code, '') IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse')
          THEN 'yes' ELSE 'no' END,
        CASE WHEN x.source_type_id = ANY (seen) THEN x.source_type_id WHEN x.source_type_id IS NOT NULL THEN 'hidden' END,
        CASE WHEN x.source_type_id = ANY (seen) THEN x.record_id END,
        CASE WHEN j.type_id = ANY (seen) THEN j.type_id WHEN j.type_id IS NOT NULL THEN 'hidden' END,
        CASE WHEN j.type_id = ANY (seen) THEN j.record_id END, z.marks
      FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      CROSS JOIN LATERAL (SELECT
        round(CASE l.side WHEN 'D' THEN l.amount ELSE 0 END / 10::numeric ^ u.minor_unit, u.minor_unit) AS debit,
        round(CASE l.side WHEN 'C' THEN l.amount ELSE 0 END / 10::numeric ^ u.minor_unit, u.minor_unit) AS credit) d
      LEFT JOIN LATERAL (SELECT m->>'entityId' AS type_id, (m->>'recordId')::uuid AS record_id
        FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (t, e, company, l.dimension_set_id)
          AND m->>'dimensionId' = 'costObject' LIMIT 1) j ON true
      LEFT JOIN LATERAL (SELECT jsonb_object_agg(m->>'dimensionId', CASE WHEN m->>'entityId' = ANY (seen) THEN m->>'recordId' ELSE 'hidden' END) AS marks
        FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (t, e, company, l.dimension_set_id)
          AND m->>'dimensionId' <> 'costObject') z ON true
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date BETWEEN since_day AND through_day; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date) TO north_star_module_runtime;
