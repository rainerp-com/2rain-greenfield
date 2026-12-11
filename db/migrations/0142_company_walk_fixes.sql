-- ME-2a COMPANY-ACCESS-WALK fix round (review finding 5, orchestrator ruling
-- 2026-12-11): two walk hits that are company-boundary defects, fixed here. The
-- other two (staff_record_link_state, the caller-supplied permission of
-- time_entries_for_record / work_log_for_record) are permission defects, not
-- company ones, and move to ME-2b (docs/execution/packets/ME-2a.md).

-- 1. Review choices: a count bound taken across companies let one company's
-- volume push another company's choices out of the list (design note §5
-- invariant 1 names a count signal). Every bound is now per company, and a
-- choice in a company the person holds no live membership in is dropped before
-- the list's own bound. The readers carry no bound of their own; the candidates
-- function bounds each reader per company.
CREATE OR REPLACE FUNCTION north_star_internal.staff_retry_choices(t uuid,e uuid)
RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.run_id,i.legal_entity_id,r.created_at FROM platform.workflow_runs r JOIN platform.workflow_instances i
    USING(tenant_id,environment_id,instance_id,workflow_id) WHERE r.tenant_id=t AND r.environment_id=e AND r.status='SUSPENDED'
$$;
CREATE OR REPLACE FUNCTION north_star_internal.card_merchant_choices(t uuid,e uuid) RETURNS TABLE(id uuid,company uuid,created_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT installation,company_id,created_at FROM platform.card_merchants WHERE (tenant_id,environment_id)=(t,e) AND enabled_by IS NULL
$$;
CREATE OR REPLACE FUNCTION north_star_internal.card_collection_choices(t uuid,e uuid) RETURNS TABLE(id uuid,company uuid,created_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT occurrence,company_id,created_at FROM platform.card_collections WHERE (tenant_id,environment_id)=(t,e) AND status='draft'
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_decision_candidates(t uuid,e uuid)
RETURNS TABLE (kind text,id uuid,company uuid,created_at timestamptz,answer text)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE k platform.staff_decision_kinds; BEGIN
  FOR k IN SELECT * FROM platform.staff_decision_kinds WHERE choices_reader IS NOT NULL LOOP
    RETURN QUERY EXECUTE format('SELECT $3,c.id,c.company,c.created_at,$4 FROM (SELECT r.id,r.company,r.created_at,
        row_number() OVER (PARTITION BY r.company ORDER BY r.created_at DESC,r.id) AS n
      FROM north_star_internal.%I($1,$2) r) c WHERE c.n<=64',k.choices_reader) USING t,e,k.kind,k.outcomes[1]; END LOOP; END $$;

CREATE OR REPLACE FUNCTION platform.staff_review_choices(t uuid,e uuid,identity_key bytea)
RETURNS TABLE (kind text,target uuid,company uuid,label text) LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; choice record; facts jsonb; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  FOR choice IN
    SELECT c.* FROM north_star_internal.staff_decision_candidates(t,e) c
    WHERE c.company IS NULL OR EXISTS (SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles r ON (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,s.principal_id) AND m.revoked_at IS NULL AND r.revoked_at IS NULL
        AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c.company))
    ORDER BY c.created_at DESC,c.id,c.kind LIMIT 64
  LOOP BEGIN
    facts := north_star_internal.staff_decision_terms(t,e,s.principal_id,choice.company,choice.kind,ARRAY[choice.id],choice.answer);
    kind := choice.kind; target := choice.id; company := choice.company;
    label := left(coalesce(facts #>> '{targets,0,label}',facts #>> '{targets,0,diff}',facts #>> '{targets,0,workflow}'),160);
    RETURN NEXT;
  EXCEPTION WHEN raise_exception THEN NULL; END; END LOOP; END $$;

-- 2. The person's own open entries (TIME-CLOCK A1 keeps them listed so the
-- person can always clock out): the entry's company is returned only while the
-- person holds a live membership (membership and role unrevoked) that is
-- unscoped or scoped to it. Without one, the company is withheld and the page
-- titles nothing (time-clock.ts titleOf reads no company-scoped record without it).
CREATE OR REPLACE FUNCTION platform.time_my_open_entries(r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  at_now := north_star_internal.time_now();
  RETURN jsonb_build_object(
    'name',(SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)),
    'flagOpenAfterHours',(rules->>'flagOpenAfterHours')::integer,
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'revision',h.revision,'entityId',h.entity_id,
        'recordId',h.record_id,'blockId',h.block_id,
        'companyId',CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m
            JOIN platform.current_policy_roles o ON (o.tenant_id,o.environment_id,o.role_id)=(m.tenant_id,m.environment_id,m.role_id)
          WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.revoked_at IS NULL AND o.revoked_at IS NULL
            AND (m.legal_entity_id IS NULL OR m.legal_entity_id=h.company_id)) THEN h.company_id END,
        'startedAt',h.started_at,'zone',c.time_zone,
        'stale',rules IS NOT NULL AND at_now-h.started_at > make_interval(hours=>(rules->>'flagOpenAfterHours')::integer))
        ORDER BY h.started_at,h.entry_id)
      FROM platform.time_entry_heads h
      JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
      LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
      WHERE (h.tenant_id,h.environment_id,h.principal_id,h.state)=(t,e,p,'open')),'[]'::jsonb)); END $$;
