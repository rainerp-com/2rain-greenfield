-- REPEAT-BILL-1 (docs/execution/packets/REPEAT-BILL-1.md; ADR-0073 "One step that
-- needs a person"): the daily run may draft the charges of a record type whose
-- release says so. No table, role, permission or grant of a permission is made.
--
--   1. `billing_has_grant` also answers for a run, with what 0245 already says of it:
--      the holder's live rights, cut to the signed list and to the one company, while
--      its work is leased. An entry that names an operation answers only for that
--      operation, so publishing a price is never answered here.
--      The read of a record's own bookings asks the same rule. Entering a price refuses
--      a run by name (`billing_publish` is 0284's, with that one refusal more).
--   2. `prepared` is left out of the plan a price is published for: the same prices
--      stand whoever presses Generate charges.
--   3. Three reads: the day a prepared draft is dated, the drafts a run made, and what a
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

-- 0068's text, with the refusal of a run in front.
CREATE OR REPLACE FUNCTION platform.billing_publish(action text, request_key uuid, canonical_body text,canonical_plan text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  plan jsonb; operation jsonb; entity jsonb; proposal_column text; matches boolean;
  publication record; body jsonb := canonical_body::jsonb; hash text := north_star_internal.billing_digest(canonical_body); BEGIN
  -- REPEAT-BILL-1: a price is a person's to enter. A run is refused by name, before
  -- its rights are asked at all.
  IF nullif(current_setting('north_star.standing_authority_id',true),'') IS NOT NULL
    OR platform.is_standing_robot(t, actor) THEN RAISE EXCEPTION 'standing.needsAPerson'; END IF;
  SELECT r.release_id,r.invocation_id,r.recorded_at,r.mutation_result->>'planDigest' AS plan,
    (i.metadata->'companyId'->>'value')::uuid AS company, v.event_type,c.record_type,c.record_id,c.revision
    INTO STRICT publication FROM platform.semantic_operation_receipts r
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id,action_id,release_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.invocation_id,c.change_document_id)=(r.tenant_id,r.environment_id,r.invocation_id,r.change_document_id)
    JOIN platform.trust_domain_events v ON (v.tenant_id,v.environment_id,v.invocation_id,v.domain_event_id)=(r.tenant_id,r.environment_id,r.invocation_id,r.domain_event_id)
    JOIN platform.trust_outbox o ON (o.tenant_id,o.environment_id,o.invocation_id,o.outbox_id)=(r.tenant_id,r.environment_id,r.invocation_id,r.outbox_id)
    WHERE (r.tenant_id,r.environment_id,r.principal_id,r.action_id,r.idempotency_key)=(t,e,actor,action,request_key)
      AND r.xmin=pg_current_xact_id()::xid AND i.execution_principal_id=actor AND i.policy_decision='ALLOW'
      AND i.metadata->'tableDigest'->>'value'=hash AND r.mutation_result->>'recordId'=c.record_id;
  SELECT value INTO STRICT plan FROM jsonb_array_elements(north_star_internal.billing_projection(publication.release_id,'surface-manifest')->'billingPlans')
    WHERE value=canonical_plan::jsonb AND publication.plan=north_star_internal.billing_digest(canonical_plan)
      AND value->'bindings'->>(CASE WHEN publication.event_type='northstar.billing:event.list_assigned' THEN 'assignmentOperationId'
        WHEN body->'selector'->>'kind' IN ('base','item','group') THEN 'publishOperationId' ELSE 'overrideOperationId' END)=action;
  SELECT value INTO STRICT operation FROM jsonb_array_elements(north_star_internal.billing_projection(publication.release_id,'operation-catalog')->'operations')
    WHERE value->>'operationId'=action AND value->>'readBackQueryId'=plan->'bindings'->>'termsQueryId'
      AND value->'effect'->'capability'->>'targetId'='northstar.billing:capability.terms';
  IF NOT north_star_internal.billing_has_grant(publication.company,operation->>'permissionId',publication.record_type)
    THEN RAISE insufficient_privilege; END IF;
  SELECT value INTO STRICT entity FROM jsonb_array_elements(north_star_internal.billing_projection(publication.release_id,'storage-target')->'entities')
    WHERE value->>'entityId'=publication.record_type;
  SELECT value->>'physicalName' INTO STRICT proposal_column FROM jsonb_array_elements(entity->'columns')
    WHERE value->>'canonicalFieldId'=plan->'bindings'->>'termsFieldId';
  EXECUTE format('SELECT %I::jsonb=$1 FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,revision,%I)=($2,$3,$4,$5,$6)
    AND archived_at IS NULL FOR SHARE',proposal_column,entity->>'physicalTableName',entity->'legalEntity'->>'column')
    INTO matches USING body,t,e,publication.record_id::uuid,publication.revision,publication.company;
  IF matches IS DISTINCT FROM true THEN RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF;
  -- PRICE-KIND-1: a price is for something this plan prices by, in this company.
  IF body ? 'selector' AND NOT north_star_internal.billing_selector_fits(publication.release_id,publication.company,plan,body->'selector')
    THEN RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF;
  -- One agreed on a record is that record's alone. Billed time keeps its price, so once something
  -- is billed it counts from no earlier than that ends. The coverage row is Generate's own lock.
  IF body->'selector'->>'kind'='record' THEN
    IF body->'selector'->>'recordId' IS DISTINCT FROM publication.record_id THEN RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF;
    PERFORM platform.billing_coverage_lock(publication.company,publication.record_type,publication.record_id::uuid,plan->>'id');
    PERFORM north_star_internal.billing_agreed_lock(publication.record_id::uuid);
    IF EXISTS (SELECT FROM jsonb_array_elements(platform.billing_coverage_state(publication.company,publication.record_type,publication.record_id::uuid,plan->>'id')->'lines') l
      WHERE (l->>'issued')::boolean AND NOT (l->>'released')::boolean AND (l->>'periodEnd')::timestamptz>(body->>'effectiveFrom')::timestamptz) THEN RAISE EXCEPTION 'BILLING_PRICE_ALREADY_BILLED'; END IF; END IF;
  IF publication.event_type='northstar.billing:event.list_assigned' AND body->>'schemaVersion'='northstar.billing-list-assignment/v1' THEN
    INSERT INTO platform.billing_list_assignments
      (tenant_id,environment_id,company_id,plan_digest,customer_id,list_id,revision_id,effective_from,content_digest,body,release_id,actor_id,published_at,invocation_id)
      VALUES(t,e,publication.company,publication.plan,body->>'customerId',body->>'listId',body->>'revision',(body->>'effectiveFrom')::timestamptz,
        hash,body,publication.release_id,actor,publication.recorded_at,publication.invocation_id);
  ELSIF publication.event_type='northstar.billing:event.rate_table_published' AND body->>'schemaVersion'='northstar.billing-rate-table/v1'
     AND body->>'planDigest'=publication.plan THEN
    INSERT INTO platform.billing_rate_tables
      (tenant_id,environment_id,company_id,plan_digest,version_id,selector,effective_from,content_digest,body,release_id,actor_id,published_at,invocation_id)
      VALUES(t,e,publication.company,publication.plan,body->>'version',body->'selector',(body->>'effectiveFrom')::timestamptz,
        hash,body,publication.release_id,actor,publication.recorded_at,publication.invocation_id);
  ELSE RAISE EXCEPTION 'BILLING_TERMS_INVALID'; END IF; END $$;

-- 0059's text: the read of one record's own bookings, which time billed from hand-over
-- to return is worked out from, answers a run by the same rule. The writes of a booking
-- ask `booking_require_permission`, which knows no run and stays as it is.
CREATE OR REPLACE FUNCTION north_star_internal.booking_usage_owner(r uuid,fence_number bigint,qid text,id uuid)
RETURNS platform.booking_owner_cursors LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; usage_query jsonb; owner_query jsonb; owner_row platform.booking_owner_cursors; company uuid; BEGIN
  IF principal IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb INTO STRICT catalog
    FROM platform.tenant_release_chunk_links c JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (c.tenant_id,c.environment_id,c.release_id)=(t,e,r) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload';
  SELECT value INTO STRICT usage_query FROM jsonb_array_elements(catalog->'queries') WHERE value->>'queryId'=qid AND value->>'lifecycle'='active'
    AND value->>'queryType'='get' AND value->>'tier'='q2' AND value->'readModel'->'capability'->>'targetId'='northstar.booking:capability.owner_usage'
    AND value->'readModel'->>'binding'='northstar.booking:protocol.owner_usage_v1';
  SELECT value INTO STRICT owner_query FROM jsonb_array_elements(catalog->'queries') WHERE
    value->>'queryId'=usage_query#>>'{readModel,queries,owner,targetId}' AND value->>'lifecycle'='active' AND value->>'queryType'='get'
    AND value->>'tier'='q0' AND value->>'sourceEntityId'=usage_query->>'sourceEntityId' AND NOT (value ? 'readModel')
    AND value->>'permissionId'<>usage_query->>'permissionId';
  company:=north_star_internal.booking_endpoint(t,e,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'),owner_query->>'sourceEntityId',id,false);
  IF nullif(current_setting('north_star.standing_authority_id',true),'') IS NOT NULL THEN
    IF NOT north_star_internal.billing_has_grant(company,owner_query->>'permissionId',owner_query->>'sourceEntityId')
      OR NOT north_star_internal.billing_has_grant(company,usage_query->>'permissionId',owner_query->>'sourceEntityId')
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  ELSE
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,owner_query->>'permissionId',owner_query->>'sourceEntityId');
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,usage_query->>'permissionId',owner_query->>'sourceEntityId'); END IF;
  SELECT * INTO owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,owner_query->>'sourceEntityId',id);
  IF FOUND THEN
    IF owner_row.company_id IS DISTINCT FROM company THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  ELSE
    owner_row.tenant_id:=t; owner_row.environment_id:=e; owner_row.entity_id:=owner_query->>'sourceEntityId';
    owner_row.company_id:=company; owner_row.record_id:=id; owner_row.cursor_value:=0; END IF;
  RETURN owner_row;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- The company's own day at one instant, for whoever drafts there.
CREATE FUNCTION platform.billing_draft_day(company uuid, at timestamptz) RETURNS date
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE day date; BEGIN
  IF NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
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
-- `prepared` tells what was drafted one invoice for each period, by a run (`by_run`)
-- or by "Prepare what is due", from what a person generated. With a record: every draft
-- of that record. Without: only drafts with a prepared line, a page at a time.
CREATE FUNCTION platform.billing_prepared_lines(released uuid, company uuid, generate text, record uuid, lim integer, skip integer)
RETURNS TABLE (document uuid, total bigint, service_entity text, service_record uuid, plan text, component text, line uuid,
  period_start timestamptz, period_end timestamptz, cents bigint, currency text, earned text,
  drafted_at timestamptz, prepared boolean, by_run boolean, person text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.prepared_bills_readable(released, company, generate) THEN RAISE insufficient_privilege; END IF;
  IF lim IS NULL OR lim NOT BETWEEN 1 AND 100 OR skip IS NULL OR skip < 0 THEN RAISE EXCEPTION 'BILLING_PREPARED_INVALID'; END IF;
  RETURN QUERY WITH standing AS (
    SELECT s.item_id, s.line_id, s.earned_through, cs.service_entity, cs.service_record, cs.plan_id, l.component_id,
        l.period_start, l.period_end, l.cents, l.currency, cs.created_at,
        i.execution_principal_kind = 'AUTOMATION' AND i.delegation_id IS NOT NULL AS run,
        i.metadata->'prepared'->>'value' IS NOT NULL AS ready, i.initiating_human_id
      FROM platform.open_item_supplied_lines s
      JOIN platform.billing_charge_lines l USING (tenant_id, environment_id, line_id)
      JOIN platform.billing_charge_sets cs USING (tenant_id, environment_id, charge_set_id)
      JOIN platform.trust_action_invocations i ON (i.tenant_id, i.environment_id, i.invocation_id) = (t, e, cs.invocation_id)
     WHERE (s.tenant_id, s.environment_id, cs.legal_entity_id) = (t, e, company)
       AND s.issued_at IS NULL AND s.released_at IS NULL AND i.action_id = generate
       AND (record IS NULL OR cs.service_record = record)
  ), documents AS (
    SELECT item_id, min(created_at) AS made, count(*) OVER () AS total FROM standing
     GROUP BY item_id HAVING record IS NOT NULL OR bool_or(ready)
     ORDER BY min(created_at), item_id LIMIT lim OFFSET skip
  )
  SELECT x.item_id, d.total, x.service_entity, x.service_record, x.plan_id, x.component_id, x.line_id, x.period_start, x.period_end,
      x.cents, x.currency::text, x.earned_through::text, x.created_at, x.ready, x.run,
      CASE WHEN x.ready THEN (SELECT a.display_name FROM platform.staff_accounts a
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
  platform.billing_draft_day(uuid,timestamptz),
  platform.billing_prepared_lines(uuid,uuid,text,uuid,integer,integer),
  platform.billing_prepare_runs(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_draft_day(uuid,timestamptz),
  platform.billing_prepared_lines(uuid,uuid,text,uuid,integer,integer),
  platform.billing_prepare_runs(uuid,uuid,text) TO north_star_runtime;

-- BATCH-268: a new part in two changes, closed for a signed-in owner until a full review of its own:
-- invoices prepared by themselves (STAFF_PARTS_CLOSED holds the same). 0283's body, its
-- last text, with these two rows. CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
