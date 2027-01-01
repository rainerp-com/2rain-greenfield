-- CHANGE-RULE-THEN-1. What a record was posted from stays as it was for as
-- long as its entry stands, whatever the design says since. 0558 checks the
-- amounts of an edit that reaches the kernel. It cannot see a line, a price
-- or a quantity that today's rule does not read any more: after a rule was
-- replaced, after a step back to a release with another rule or none, or
-- after the calculation of the posted amount ended.
--
-- These three reads let the one guard before every write (the module role's,
-- `refuseFrozenValueWrite`) ask what the release that posted had frozen.
-- They answer about the trusted tenant and environment alone, with record
-- types, record IDs, releases and design. No amount, account, day or person.

-- The record writer asks them as the module role, and as the login that
-- answers an outside program (0469). That login is told nothing but while a
-- call of it is live, and of the entries only those of that call's company
-- (`part_scope`, 0528). Without a live call it is refused, never told "none".

-- Which record types an entry of a posting rule was ever made for: one step
-- of ledger_entries_posting_rule_key for each, never a walk through the journal.
CREATE FUNCTION north_star_internal.posting_rule_types()
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE known text[]; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.part_scope()) THEN
    RAISE EXCEPTION 'program.notCalling' USING ERRCODE='42501'; END IF;
  WITH RECURSIVE books AS (
    SELECT c.tenant_id,c.environment_id,c.company_id FROM platform.ledger_companies c
     WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
  ), made AS (
    SELECT b.*,NULL::text AS type,0 AS step FROM books b
    UNION ALL
    SELECT m.tenant_id,m.environment_id,m.company_id,(
        SELECT min(x.source_type_id) FROM platform.ledger_entries x
         WHERE (x.tenant_id,x.environment_id,x.company_id)=(m.tenant_id,m.environment_id,m.company_id)
           AND x.entry_kind='posting' AND x.reason_code IN ('postingRule.post','postingRule.reverse')
           AND x.source_type_id>coalesce(m.type,'')),m.step+1
      FROM made m WHERE m.step=0 OR m.type IS NOT NULL
  ) SELECT coalesce(array_agg(DISTINCT type) FILTER (WHERE type IS NOT NULL),'{}') INTO known FROM made;
  RETURN known; END $$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_types() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.posting_rule_types() TO north_star_module_runtime,north_star_program;

-- The entries that stand for these records, one row for each rule that holds
-- one, and the release each was posted under. "Stands" is the rule of
-- posting_rule_last_entry (0210). The release is found as in 0558: by the
-- one receipt of the writing transaction. NULL: it cannot be proved, and the
-- caller holds the record whole. An entry of this same transaction was made
-- under the release in force and has no receipt yet, so it is left to the
-- guard of today. A company that is not known is asked of them all.
CREATE FUNCTION north_star_internal.posting_rule_standing(company uuid, entities text[], records uuid[])
RETURNS TABLE(entity text, record uuid, released uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT held.source_type_id, held.record_id,
         (SELECT CASE WHEN count(*)=1 THEN (array_agg(d.release_id))[1] END
            FROM platform.trust_business_change_documents d
           WHERE (d.tenant_id,d.environment_id,d.writer_xid)=(held.tenant_id,held.environment_id,held.written_xact)
             AND (d.record_type,d.record_id,d.revision)=(held.source_type_id,held.record_id::text,held.source_header_revision)
             AND d.invocation_outcome='SUCCEEDED')
    FROM (
      SELECT DISTINCT ON (x.company_id,x.source_type_id,x.record_id,x.rule_id) x.*
        FROM north_star_internal.part_scope() s
        JOIN platform.ledger_companies c ON (c.tenant_id,c.environment_id)=(s.t,s.e)
        JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id)
       WHERE (s.only_in IS NULL OR c.company_id=s.only_in)
         AND (posting_rule_standing.company IS NULL OR c.company_id=posting_rule_standing.company)
         AND x.source_type_id=ANY(entities) AND x.record_id=ANY(records)
         AND x.entry_kind='posting' AND x.reason_code IN ('postingRule.post','postingRule.reverse')
       ORDER BY x.company_id,x.source_type_id,x.record_id,x.rule_id,x.source_line_set_version DESC
    ) held
   WHERE held.reason_code='postingRule.post'
     AND held.written_xact IS DISTINCT FROM pg_current_xact_id_if_assigned()
$$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_standing(uuid,text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.posting_rule_standing(uuid,text[],uuid[]) TO north_star_module_runtime,north_star_program;

-- What that release read to post this record type: its rule, and everything a
-- number is worked out from there (stored formulas and totals as they were
-- compiled, and the calculations in use). Who asks already reads the same of
-- the release in force. NULL where the release had no rule in force
-- on the type, which proves nothing about the entry.
CREATE FUNCTION north_star_internal.posting_rule_then(released uuid, entity text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH rule AS (
    SELECT r FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')#>'{postingRules,rules}') r
     WHERE r->>'sourceTypeId'=entity AND NOT coalesce((r->>'retired')::boolean,false)
  ), formulas AS (
    SELECT DISTINCT op#>'{effect,entity,targetId}' AS type, op#>'{inputContract,derivedFields}' AS fields
      FROM jsonb_array_elements(north_star_internal.booking_projection(
        north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        released,'operationCatalogPayload')->'operations') op
     WHERE jsonb_typeof(op#>'{inputContract,derivedFields}')='array'
       AND jsonb_typeof(op#>'{effect,entity,targetId}')='string'
  ), design AS (
    SELECT convert_from(v.desired_state,'UTF8')::jsonb->'logicBlocks' AS blocks
      FROM platform.tenant_releases t
      JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(t.tenant_id,t.app_package_revision_id)
     WHERE (t.tenant_id,t.environment_id,t.release_id)=
       (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)
  )
  SELECT jsonb_build_object(
      'rules',(SELECT jsonb_agg(r) FROM rule),
      'formulas',coalesce((SELECT jsonb_agg(jsonb_build_object('type',type,'fields',fields)) FROM formulas),'[]'),
      'uses',coalesce((SELECT jsonb_agg(jsonb_build_object('entityId',u->'entityId','inputs',u->'inputs','sets',coalesce(u->'sets','[]')))
          FROM design, jsonb_array_elements(CASE WHEN jsonb_typeof(blocks)='array' THEN blocks ELSE '[]' END) b,
               jsonb_array_elements(CASE WHEN jsonb_typeof(b->'uses')='array' THEN b->'uses' ELSE '[]' END) u),'[]'))
    FROM design WHERE EXISTS (SELECT FROM rule) AND EXISTS (SELECT FROM north_star_internal.part_scope())
$$;
REVOKE ALL ON FUNCTION north_star_internal.posting_rule_then(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.posting_rule_then(uuid,text) TO north_star_module_runtime,north_star_program;
