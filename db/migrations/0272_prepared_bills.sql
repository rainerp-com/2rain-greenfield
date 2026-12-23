-- REPEAT-BILL-1 (docs/execution/packets/REPEAT-BILL-1.md; ADR-0073 "One step that
-- needs a person"): the daily run may draft the charges of a record type whose
-- release says so. No table, role, permission or grant of a permission is made.
--
--   1. `billing_has_grant` also answers for a run, with what 0245 already says of it:
--      the holder's live rights, cut to the signed list and to the one company, while
--      its work is leased. An entry that names an operation answers only for that
--      operation, so publishing a price is never answered here.
--   2. `prepared` is left out of the plan a price is published for: the same prices
--      stand whoever presses Generate charges.
--   3. Three reads: the day a run's draft is dated, the drafts a run made, and what a
--      run could not do. The last two ask the reader's own rights, in one company.

CREATE OR REPLACE FUNCTION north_star_internal.billing_has_grant(company uuid,permission text,resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE m.tenant_id=north_star_internal.trusted_tenant_id() AND m.environment_id=north_star_internal.trusted_environment_id()
      AND m.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company)
      AND (g.permission_id,g.resource_id)=(permission,resource))
  OR (nullif(current_setting('north_star.standing_authority_id',true),'') IS NOT NULL
    AND EXISTS (SELECT FROM north_star_internal.standing_open_here(false) a, jsonb_array_elements(a.allowed) x
      WHERE a.company_id=company AND x->>'operation' IS NULL
        AND (x->>'permission',x->>'resource')=(permission,resource)
        AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,
          a.holder_principal_id,company,permission,resource))))
$$;

CREATE OR REPLACE FUNCTION north_star_internal.billing_projection(released uuid,family text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH projection(payload) AS (
    SELECT (SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb FROM platform.tenant_release_chunk_links l
    JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    JOIN platform.active_release_pointers a USING (tenant_id,environment_id,release_id)
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)
      AND p.projection_family_id='northstar.compiler:projection-family.'||family)
  )
  SELECT CASE WHEN family='surface-manifest' AND payload ? 'billingPlans' THEN
    jsonb_set(payload, '{billingPlans}', (
      SELECT coalesce(jsonb_agg(plan #- '{bindings,drafts,lines}' #- '{bindings,drafts,prepared}' ORDER BY ordinal), '[]'::jsonb)
      FROM jsonb_array_elements(payload->'billingPlans') WITH ORDINALITY AS plans(plan,ordinal)
    ))
    ELSE payload END
  FROM projection
$$;

-- The company's own day at one instant, for the run that is at work there.
CREATE FUNCTION platform.billing_run_day(company uuid, at timestamptz) RETURNS date
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE day date; BEGIN
  IF (north_star_internal.standing_open_here(false)).company_id IS DISTINCT FROM company THEN RAISE insufficient_privilege; END IF;
  SELECT north_star_internal.business_day_of(v.time_zone, v.business_day_boundary, at) INTO day
    FROM north_star_internal.business_calendar_at(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, at) v;
  IF day IS NULL THEN RAISE EXCEPTION 'calendar.undeclared'; END IF;
  RETURN day; END $$;

-- Whether the caller may read one company here, and hold the Generate charges (or the
-- read of the invoices) this names, by the active release itself.
CREATE FUNCTION north_star_internal.prepared_bills_readable(released uuid, company uuid, generate text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans') p,
        jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
      WHERE p->'bindings'->'drafts'->>'generateOperationId'=generate
        AND q->>'queryId'=p->'bindings'->>'quoteQueryId'
        AND north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId'))
$$;

-- The charges that stand on the drafts of some Generate charges, oldest draft first;
-- `by_run` tells what a run drafted from what a person did. With a record: every
-- draft of that record. Without: only drafts a run made a line of, a page at a time.
CREATE FUNCTION platform.billing_prepared_lines(released uuid, company uuid, generate text, record uuid, lim integer, skip integer)
RETURNS TABLE (document uuid, total bigint, service_entity text, service_record uuid, plan text, component text, line uuid,
  period_start timestamptz, period_end timestamptz, cents bigint, currency text, earned text,
  drafted_at timestamptz, by_run boolean, holder text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.prepared_bills_readable(released, company, generate) THEN RAISE insufficient_privilege; END IF;
  IF lim IS NULL OR lim NOT BETWEEN 1 AND 100 OR skip IS NULL OR skip < 0 THEN RAISE EXCEPTION 'BILLING_PREPARED_INVALID'; END IF;
  RETURN QUERY WITH standing AS (
    SELECT s.item_id, s.line_id, s.earned_through, cs.service_entity, cs.service_record, cs.plan_id, l.component_id,
        l.period_start, l.period_end, l.cents, l.currency, cs.created_at,
        i.execution_principal_kind = 'AUTOMATION' AND i.delegation_id IS NOT NULL AS run, i.initiating_human_id
      FROM platform.open_item_supplied_lines s
      JOIN platform.billing_charge_lines l USING (tenant_id, environment_id, line_id)
      JOIN platform.billing_charge_sets cs USING (tenant_id, environment_id, charge_set_id)
      JOIN platform.trust_action_invocations i ON (i.tenant_id, i.environment_id, i.invocation_id) = (t, e, cs.invocation_id)
     WHERE (s.tenant_id, s.environment_id, cs.legal_entity_id) = (t, e, company)
       AND s.issued_at IS NULL AND s.released_at IS NULL AND i.action_id = generate
       AND (record IS NULL OR cs.service_record = record)
  ), documents AS (
    SELECT item_id, min(created_at) AS made, count(*) OVER () AS total FROM standing
     GROUP BY item_id HAVING record IS NOT NULL OR bool_or(run)
     ORDER BY min(created_at), item_id LIMIT lim OFFSET skip
  )
  SELECT x.item_id, d.total, x.service_entity, x.service_record, x.plan_id, x.component_id, x.line_id, x.period_start, x.period_end,
      x.cents, x.currency::text, x.earned_through::text, x.created_at, x.run,
      CASE WHEN x.run THEN (SELECT a.display_name FROM platform.staff_accounts a
        WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, x.initiating_human_id)) END
    FROM documents d JOIN standing x USING (item_id) ORDER BY d.made, d.item_id, x.period_start, x.component_id; END $$;

-- The daily run of one Generate charges, for whoever may see its prices: each
-- schedule with its last day, and the records whose last item ended without a draft.
CREATE FUNCTION platform.billing_prepare_runs(released uuid, company uuid, generate text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.prepared_bills_readable(released, company, generate) THEN RAISE insufficient_privilege; END IF;
  RETURN jsonb_build_object(
    'now', clock_timestamp(),
    'today', (SELECT north_star_internal.business_day_of(v.time_zone, v.business_day_boundary, clock_timestamp())
      FROM north_star_internal.business_calendar_at(t, e, company, clock_timestamp()) v),
    'schedules', (SELECT coalesce(jsonb_agg(jsonb_build_object('state', s.state, 'nextKey', s.next_key, 'nextDueAt', s.next_due_at,
        'holder', (SELECT a.display_name FROM platform.staff_accounts a
          WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, s.owner_principal_id)),
        'authority', (SELECT jsonb_build_object('state', y.state, 'reason', y.stop_reason, 'current', y.schedule_revision = s.revision)
          FROM platform.standing_authorities y WHERE (y.tenant_id, y.environment_id, y.schedule_id) = (t, e, s.schedule_id)
          AND y.state <> 'prepared' ORDER BY y.granted_at DESC LIMIT 1),
        'days', (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o."occurrenceKey" DESC), '[]'::jsonb) FROM (
          SELECT x.occurrence_key AS "occurrenceKey", x.state, x.skip_reason AS "skipReason", x.outcome
            FROM platform.schedule_occurrences x WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (t, e, s.schedule_id)
           ORDER BY x.occurrence_key DESC LIMIT 5) o)) ORDER BY s.created_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM platform.schedules s WHERE (s.tenant_id, s.environment_id, s.company_id, s.kind) = (t, e, company, 'billing.prepare')
        AND s.payload->>'generateOperationId' = generate ORDER BY s.created_at DESC LIMIT 5) s),
    'left', (SELECT coalesce(jsonb_agg(jsonb_build_object('recordId', f.record_id, 'state', f.state, 'reason', f.reason, 'day', f.occurrence_key)
        ORDER BY f.finished_at DESC), '[]'::jsonb)
      FROM (SELECT * FROM (SELECT DISTINCT ON (i.record_id) i.* FROM platform.daily_items i
          WHERE (i.tenant_id, i.environment_id, i.company_id, i.step) = (t, e, company, generate) AND i.finished_at IS NOT NULL
            AND i.listed_at > clock_timestamp() - interval '40 days'
          ORDER BY i.record_id, i.finished_at DESC) last
        WHERE last.state IN ('failed','stopped')
          -- A person who drafted its charges since has dealt with it.
          AND NOT EXISTS (SELECT FROM platform.billing_charge_sets cs WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id,
            cs.service_record) = (t, e, company, last.record_id) AND cs.created_at > last.finished_at)
        ORDER BY last.finished_at DESC LIMIT 50) f)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.prepared_bills_readable(uuid,uuid,text),
  platform.billing_run_day(uuid,timestamptz),
  platform.billing_prepared_lines(uuid,uuid,text,uuid,integer,integer),
  platform.billing_prepare_runs(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_run_day(uuid,timestamptz),
  platform.billing_prepared_lines(uuid,uuid,text,uuid,integer,integer),
  platform.billing_prepare_runs(uuid,uuid,text) TO north_star_runtime;
