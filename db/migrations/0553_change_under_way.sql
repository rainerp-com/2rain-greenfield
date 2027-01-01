-- CHANGE-COUNT-1. Private evidence only. No login, preview, release check
-- or ending can call this on another person's authority. An eventual caller
-- must first prove that the person may see the whole scope, and count again
-- inside the switch. Never treat NULL as zero or add results across scopes.
--
-- The release identifies the rule or field. Its previous work predates it,
-- so the work itself is not restricted to this one release. Keep the fence
-- as well as the ID, including when an earlier release is live again.
CREATE FUNCTION north_star_internal.change_under_way(
  t uuid, e uuid, co uuid, released uuid, generation bigint,
  what text, entity text, part text
) RETURNS bigint LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE definitions jsonb; many bigint; BEGIN
  IF btrim(entity)='' OR btrim(part)='' OR NOT EXISTS (
      SELECT FROM platform.active_release_pointers a
       WHERE (a.tenant_id,a.environment_id,a.release_id,a.fence)=(t,e,released,generation)
  ) THEN RETURN NULL; END IF;

  IF what='posted' THEN
    -- With row filtering, a count of visible rows proves no total. Refuse
    -- a company with no books or an unknown or ambiguous rule as well.
    IF pg_catalog.row_security_active('platform.ledger_entries'::regclass)
       OR NOT EXISTS (SELECT FROM platform.ledger_companies c
                       WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,co))
    THEN RETURN NULL; END IF;
    definitions:=north_star_internal.booking_projection(t,e,released,'queryCatalogPayload')#>'{postingRules,rules}';
    IF jsonb_typeof(definitions) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(definitions) r
         WHERE r->>'sourceTypeId'=entity AND r->>'ruleId'=part)<>1 THEN RETURN NULL; END IF;
    -- Same ordering and reasons as posting_rule_last_entry (0210), over
    -- all records in one scope. The ledger key makes that order unique.
    SELECT count(*) INTO many FROM (
        SELECT DISTINCT ON (x.record_id) x.reason_code
          FROM platform.ledger_entries x
         WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,co)
           AND (x.source_type_id,x.rule_id)=(entity,part)
           AND x.entry_kind='posting' AND x.reason_code IN ('postingRule.post','postingRule.reverse')
         ORDER BY x.record_id,x.source_line_set_version DESC
    ) latest WHERE latest.reason_code='postingRule.post';
    RETURN many; END IF;

  IF what='openSignature' THEN
    -- An obligation is counted once, even when the link was replaced or
    -- expired. It says nothing about whether a link may be used to sign.
    -- This narrow proof needs a company evidenced by its contact records.
    IF pg_catalog.row_security_active('platform.signature_obligations'::regclass)
       OR NOT EXISTS (SELECT FROM platform.contact_accounts c
                       WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,co))
    THEN RETURN NULL; END IF;
    definitions:=platform.document_app(t,e,released)->'documentFields';
    IF jsonb_typeof(definitions) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
    IF (SELECT count(*) FROM jsonb_array_elements(definitions) f
         WHERE f->>'type'='signature' AND f->>'entityId'=entity AND f->>'fieldId'=part)<>1
    THEN RETURN NULL; END IF;
    SELECT count(*) INTO many FROM platform.signature_obligations o
     WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,co)
       AND (o.entity_id,o.field_id)=(entity,part) AND o.status='open';
    RETURN many; END IF;

  -- No count has been proved for a different kind of work.
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.change_under_way(uuid,uuid,uuid,uuid,bigint,text,text,text) FROM PUBLIC;
