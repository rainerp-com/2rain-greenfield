-- CHARGE-FAST-1: the use of all records of a page in one question.
--
-- booking_owner_usage and booking_owner_live read the release's query list, storage plan
-- and (live) operations anew for every record, which took nearly all of their time. Here
-- 1. what is the same for all records of a question is read once (booking_usage_shared),
--    and what is asked for EACH record stays asked for each (booking_usage_owner_of): it
--    is there, its company, both rights of the person, its cursor;
-- 2. each answer is one internal text for one record and for a page: 0062's and 0293's,
--    whole. The five parts of the live answer (0282, 0293, 0304) take the operations
--    instead of the release, so they are read once for a record too;
-- 3. booking_owner_page answers up to 50 records of one query. A record that is refused
--    comes back as its own refusal, in the same words, and stops no other.
-- 4. five texts that these reads and the prices ask no longer do the same work again
--    (first below).
-- No role, permission or table. The page is granted as the two reads it stands beside.

-- 0126 whole, in the language that keeps its plan: it is asked for every step of every
-- booking, and was planned anew each time.
CREATE OR REPLACE FUNCTION north_star_internal.booking_usage_terms(body jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE STRICT SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$ BEGIN
  RETURN jsonb_build_object('bookingId',body->'booking_id','revision',body->'revision','slotId',body->'slot_id',
    'groupId',body->'group_id','groupKind',body->'group_kind','state',body->'state','fulfilmentMode',body->'fulfilment_mode',
    'requestedTarget',jsonb_build_object('kind',body->'kind','key',coalesce(body->>'requested_resource_key',body->>'resource_key')),
    'assignedUnitKey',body->'assigned_unit_key','agreed',jsonb_build_object('start',lower((body->>'agreed_interval')::tstzrange),
      'end',upper((body->>'agreed_interval')::tstzrange),'entered',body->'entered_interval','calendar',body->'calendar'),
    'occupied',jsonb_build_object('start',lower((body->>'occupied_interval')::tstzrange),'end',upper((body->>'occupied_interval')::tstzrange)),
    'quantity',body->>'quantity','unit',body->'unit') ||
    -- The resource is the booking's current diary, so a swap shows the replacement under its own read grant.
    coalesce(CASE WHEN body->'binding' ? 'exactSet' THEN (
      SELECT jsonb_build_object('set',body#>'{binding,exactSet}','resourceId',d.record_id) FROM platform.booking_resources d
      JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id)=(d.tenant_id,d.environment_id)
      JOIN platform.current_policy_roles r ON (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
      JOIN platform.current_policy_permission_grants g ON (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
      WHERE (d.tenant_id,d.environment_id,d.resource_key)=((body->>'tenant_id')::uuid,(body->>'environment_id')::uuid,(body->>'resource_key')::uuid)
        AND m.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND (m.legal_entity_id IS NULL OR m.legal_entity_id=d.company_id)
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
        AND (g.permission_id,g.resource_id)=(body#>>'{binding,resourceReadPermission}',d.entity_id)
      LIMIT 1) END,'{}'::jsonb); END $$;

-- 0291 whole. Of the surface manifest every reader wants the price rules alone, so the
-- rest of it is no longer put together again around them; OFFSET 0 keeps the text from
-- being read again for each mention of `payload`.
CREATE OR REPLACE FUNCTION north_star_internal.billing_projection(released uuid,family text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH projection(payload) AS (
    SELECT (SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb FROM platform.tenant_release_chunk_links l
    JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    JOIN platform.active_release_pointers a USING (tenant_id,environment_id,release_id)
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)
      AND p.projection_family_id='northstar.compiler:projection-family.'||family) OFFSET 0
  )
  SELECT CASE WHEN family='surface-manifest' AND payload ? 'billingPlans' THEN
    jsonb_build_object('billingPlans', (
      SELECT coalesce(jsonb_agg(plan #- '{bindings,drafts,lines}' #- '{bindings,drafts,prepared}' ORDER BY ordinal), '[]'::jsonb)
      FROM jsonb_array_elements(payload->'billingPlans') WITH ORDINALITY AS plans(plan,ordinal)
    ))
    ELSE payload END
  FROM projection
$$;

-- 0290 whole, all three. The right to read is asked of the rule's own two queries, and no
-- longer of every query of the release first: the same two rights, and the same refusal.
CREATE OR REPLACE FUNCTION platform.billing_quote_terms(released uuid,company uuid,canonical_plan text,customer text)
RETURNS TABLE(tables jsonb[],assignments jsonb[],as_of timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  permitted integer; BEGIN
  -- Resolve both read grants from the actual plan in the pinned release.
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE CASE WHEN q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      THEN north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId') END;
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  -- PRICE-KIND-1: this read knows only the customer. Of a rule that prices by something it
  -- would leave the closest price out without a word, so it refuses.
  IF plan->'bindings' ? 'pricedBy' THEN RAISE EXCEPTION 'BILLING_TERMS_PRICED_BY'; END IF;
  RETURN QUERY WITH lists AS (
    SELECT l.list_id,l.body || jsonb_build_object('publishedAt',to_char(l.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
    FROM platform.billing_list_assignments l WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,customer)
    ORDER BY l.effective_from,l.revision_id LIMIT 129
  ), prices AS (
    SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
    FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
      AND (p.selector->>'kind'='base' OR (p.selector->>'kind'='customer' AND p.selector->>'customerId'=customer)
        OR (p.selector->>'kind'='priceList' AND p.selector->>'listId' IN (SELECT list_id FROM lists)))
    ORDER BY p.effective_from,p.version_id LIMIT 257
  ) SELECT ARRAY(SELECT entry FROM prices),ARRAY(SELECT entry FROM lists),statement_timestamp(); END $$;

CREATE OR REPLACE FUNCTION platform.billing_quote_terms_page(released uuid,company uuid,canonical_plan text,customers text[])
RETURNS TABLE(customer text,tables jsonb[],assignments jsonb[],as_of timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  permitted integer; BEGIN
  -- billing_quote_terms' verification, verbatim: both read grants from the
  -- actual plan in the pinned release, and the company read scope.
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE CASE WHEN q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      THEN north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId') END;
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF customers IS NULL OR cardinality(customers) > 50 THEN RAISE EXCEPTION 'BILLING_TERMS_PAGE_INVALID'; END IF;
  -- PRICE-KIND-1: this read knows only the customer. Of a rule that prices by something it
  -- would leave the closest price out without a word, so it refuses.
  IF plan->'bindings' ? 'pricedBy' THEN RAISE EXCEPTION 'BILLING_TERMS_PRICED_BY'; END IF;
  RETURN QUERY SELECT c.customer,
    ARRAY(SELECT prices.entry FROM (
      SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
        AND (p.selector->>'kind'='base' OR (p.selector->>'kind'='customer' AND p.selector->>'customerId'=c.customer)
          OR (p.selector->>'kind'='priceList' AND p.selector->>'listId' IN (
            SELECT lists.list_id FROM (
              SELECT l.list_id FROM platform.billing_list_assignments l
              WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
              ORDER BY l.effective_from,l.revision_id LIMIT 129) lists)))
      ORDER BY p.effective_from,p.version_id LIMIT 257) prices),
    ARRAY(SELECT lists.entry FROM (
      SELECT l.body || jsonb_build_object('publishedAt',to_char(l.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_list_assignments l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
      ORDER BY l.effective_from,l.revision_id LIMIT 129) lists),
    statement_timestamp()
  FROM (SELECT DISTINCT u AS customer FROM unnest(customers) u) c; END $$;

CREATE OR REPLACE FUNCTION platform.billing_quote_terms_for(released uuid, company uuid, canonical_plan text, billed uuid[], customers text[], starts timestamptz[])
RETURNS TABLE(record uuid, tables jsonb[], assignments jsonb[], as_of timestamptz, item uuid, item_group uuid, handed_over timestamptz, frozen_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  plan jsonb := canonical_plan::jsonb;
  plan_hash text := north_star_internal.billing_digest(canonical_plan);
  permitted integer; subject text; BEGIN
  WITH bound AS (
    SELECT value AS p FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans')
      WHERE value=plan
  )
  SELECT count(DISTINCT q->>'queryId') INTO permitted FROM bound,jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
    WHERE CASE WHEN q->>'queryId' IN (p->'bindings'->>'quoteQueryId',p->'bindings'->>'evidenceQueryId')
      THEN north_star_internal.billing_has_grant(company,q->>'permissionId',q->>'sourceEntityId') END;
  IF permitted <> 2 OR NOT north_star_internal.billing_has_grant(company,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity') THEN RAISE insufficient_privilege; END IF;
  IF NOT coalesce(plan->'bindings' ? 'pricedBy', false) OR billed IS NULL OR customers IS NULL
    OR cardinality(billed) > 50 OR cardinality(billed) <> cardinality(customers)
    OR cardinality(billed) IS DISTINCT FROM cardinality(starts) THEN RAISE EXCEPTION 'BILLING_TERMS_PAGE_INVALID'; END IF;
  SELECT value->>'sourceEntityId' INTO STRICT subject FROM jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries')
    WHERE value->>'queryId' = plan #>> '{bindings,evidenceQueryId}';
  RETURN QUERY SELECT c.id,
    ARRAY(SELECT prices.entry FROM (
      SELECT p.body || jsonb_build_object('publishedAt',to_char(p.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_rate_tables p WHERE (p.tenant_id,p.environment_id,p.company_id,p.plan_digest)=(t,e,company,plan_hash)
        AND (p.selector->>'kind'='base'
          OR (p.selector->>'kind'='record' AND p.selector->>'recordId'=c.id::text)
          OR (p.selector->>'kind' IN ('item','customerItem') AND p.selector->>'itemId'=x.item::text
            AND coalesce(p.selector->>'customerId',c.customer)=c.customer)
          OR (p.selector->>'kind' IN ('group','customerGroup') AND p.selector->>'groupId'=x.item_group::text
            AND coalesce(p.selector->>'customerId',c.customer)=c.customer)
          OR ((p.selector->>'kind'='priceList' OR (p.selector->>'kind'='listGroup' AND p.selector->>'groupId'=x.item_group::text)) AND p.selector->>'listId' IN (
            SELECT lists.list_id FROM (
              SELECT l.list_id FROM platform.billing_list_assignments l
              WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
              ORDER BY l.effective_from,l.revision_id LIMIT 129) lists))
          OR p.version_id IN (SELECT v FROM platform.billing_service_coverage b
            CROSS JOIN LATERAL jsonb_array_elements(b.term_pins) pin
            CROSS JOIN LATERAL regexp_split_to_table(pin->>'version','[+]') v
            WHERE (b.tenant_id,b.environment_id,b.legal_entity_id,b.service_entity,b.service_record,b.plan_id)=(t,e,company,subject,c.id,plan->>'id')
              AND b.pins_customer=c.customer))
      ORDER BY p.effective_from,p.version_id LIMIT 257) prices),
    ARRAY(SELECT lists.entry FROM (
      SELECT l.body || jsonb_build_object('publishedAt',to_char(l.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS entry
      FROM platform.billing_list_assignments l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.plan_digest,l.customer_id)=(t,e,company,plan_hash,c.customer)
      ORDER BY l.effective_from,l.revision_id LIMIT 129) lists),
    statement_timestamp(), x.item, x.item_group, x.handed_over, x.frozen_at
  FROM (SELECT DISTINCT u.id, u.customer, u.start FROM unnest(billed,customers,starts) u(id,customer,start)) c
    CROSS JOIN LATERAL north_star_internal.billing_priced(released,company,plan,c.id,c.start) x; END $$;

CREATE FUNCTION north_star_internal.booking_usage_shared(r uuid,fence_number bigint,qid text,OUT usage_query jsonb,OUT owner_query jsonb,OUT storage jsonb)
RETURNS record LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  catalog jsonb; BEGIN
  IF nullif(current_setting('north_star.principal_id',true),'') IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  catalog:=north_star_internal.booking_projection(t,e,r,'queryCatalogPayload');
  SELECT value INTO STRICT usage_query FROM jsonb_array_elements(catalog->'queries') WHERE value->>'queryId'=qid AND value->>'lifecycle'='active'
    AND value->>'queryType'='get' AND value->>'tier'='q2' AND value->'readModel'->'capability'->>'targetId'='northstar.booking:capability.owner_usage'
    AND value->'readModel'->>'binding'='northstar.booking:protocol.owner_usage_v1';
  SELECT value INTO STRICT owner_query FROM jsonb_array_elements(catalog->'queries') WHERE
    value->>'queryId'=usage_query#>>'{readModel,queries,owner,targetId}' AND value->>'lifecycle'='active' AND value->>'queryType'='get'
    AND value->>'tier'='q0' AND value->>'sourceEntityId'=usage_query->>'sourceEntityId' AND NOT (value ? 'readModel')
    AND value->>'permissionId'<>usage_query->>'permissionId';
  -- Only what booking_endpoint asks of it: it is walked for every record.
  SELECT jsonb_build_object(
      'entities',(SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('entityId',x->'entityId','lifecycle',x->'lifecycle',
        'physicalTableName',x->'physicalTableName','legalEntity',CASE WHEN x ? 'legalEntity' THEN true END))) FROM jsonb_array_elements(plan.doc->'entities') x),
      'relations',coalesce((SELECT jsonb_agg(x) FROM jsonb_array_elements(plan.doc->'relations') x WHERE x->>'ownership'='parentScopedChild'),'[]'))
    INTO storage FROM (SELECT north_star_internal.booking_projection(t,e,r,'storageTargetPayload') AS doc OFFSET 0) plan;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- Asked for every record, also on a page.
CREATE FUNCTION north_star_internal.booking_usage_owner_of(usage_query jsonb,owner_query jsonb,storage jsonb,id uuid)
RETURNS platform.booking_owner_cursors LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  owner_row platform.booking_owner_cursors; company uuid; BEGIN
  company:=north_star_internal.booking_endpoint(t,e,storage,owner_query->>'sourceEntityId',id,false);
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

CREATE OR REPLACE FUNCTION north_star_internal.booking_usage_owner(r uuid,fence_number bigint,qid text,id uuid)
RETURNS platform.booking_owner_cursors LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE shared record; BEGIN
  shared:=north_star_internal.booking_usage_shared(r,fence_number,qid);
  RETURN north_star_internal.booking_usage_owner_of(shared.usage_query,shared.owner_query,shared.storage,id); END $$;

-- 0062 whole, of an owner that was checked.
CREATE FUNCTION north_star_internal.booking_usage_answer(own platform.booking_owner_cursors,from_time timestamptz,until_time timestamptz,
  after_cursor bigint,high_water bigint,page_size integer,as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  pinned bigint; delivered bigint; changes jsonb; bookings jsonb; use_rows jsonb;
  horizon tstzrange; BEGIN
  pinned:=coalesce(high_water,own.cursor_value);
  IF until_time IS NULL OR from_time IS NULL OR NOT isfinite(until_time) OR NOT isfinite(from_time) OR until_time<=from_time
    OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 128 OR pinned NOT BETWEEN 0 AND own.cursor_value OR after_cursor NOT BETWEEN 0 AND pinned
    THEN RAISE EXCEPTION 'booking.invalidUsageWindow'; END IF;
  horizon:=tstzrange(from_time,until_time,'[)');
  -- Incremental corrections are delivered even when both boundaries precede the horizon.
  IF after_cursor IS NOT NULL THEN
    WITH page AS (SELECT DISTINCT h.cursor_value FROM platform.booking_history h WHERE h.owner_key=own.owner_key
      AND h.cursor_value>after_cursor AND h.cursor_value<=pinned ORDER BY h.cursor_value LIMIT page_size),
    events AS (SELECT h.* FROM platform.booking_history h JOIN page USING (cursor_value) WHERE h.owner_key=own.owner_key)
    SELECT coalesce(jsonb_agg(jsonb_build_object('cursor',h.cursor_value::text,'operation',h.operation,'receiptId',h.receipt_id,
      'before',north_star_internal.booking_usage_terms(h.before_fact),'after',north_star_internal.booking_usage_terms(h.after_fact),
      'effectiveAt',h.effective_at,'recordedAt',h.recorded_at,'evidence',coalesce((
        SELECT jsonb_agg(jsonb_build_object('before',north_star_internal.booking_usage_evidence(prev),
          'after',north_star_internal.booking_usage_evidence(ev)) ORDER BY ev.evidence_id) FROM platform.booking_use_revisions ev
        LEFT JOIN platform.booking_use_revisions prev ON (prev.tenant_id,prev.environment_id,prev.booking_id,prev.evidence_id,prev.revision)=
          (ev.tenant_id,ev.environment_id,ev.booking_id,ev.evidence_id,ev.supersedes)
        WHERE (ev.tenant_id,ev.environment_id,ev.booking_id,ev.booking_revision)=(h.tenant_id,h.environment_id,h.booking_id,h.revision)
      ),'[]'::jsonb)) ORDER BY h.cursor_value,h.booking_id),'[]'::jsonb),coalesce(max(h.cursor_value),after_cursor)
      INTO changes,delivered FROM events h;
  ELSE
    delivered:=pinned;
    IF (SELECT count(*) FROM (SELECT FROM platform.booking_history h WHERE h.owner_key=own.owner_key
        AND h.cursor_value<=pinned LIMIT 4097) bounded)>4096 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
    -- Read immutable revisions at the high water. An open leg extends into the
    -- requested horizon even when the booking's finite agreement has ended.
    WITH history AS MATERIALIZED (SELECT h.* FROM platform.booking_history h WHERE h.owner_key=own.owner_key AND h.cursor_value<=pinned),
    evidence AS MATERIALIZED (SELECT DISTINCT ON (ev.booking_id,ev.evidence_id) ev.* FROM platform.booking_use_revisions ev
      JOIN history h ON (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(ev.tenant_id,ev.environment_id,ev.booking_id,ev.booking_revision)
      ORDER BY ev.booking_id,ev.evidence_id,ev.revision DESC),
    visible_evidence AS (SELECT * FROM evidence WHERE evidence_kind<>'attendance' OR NOT voided),
    relevant AS (SELECT booking_id FROM history WHERE (after_fact->>'agreed_interval')::tstzrange && horizon OR
      (after_fact->>'occupied_interval')::tstzrange && horizon UNION SELECT booking_id FROM visible_evidence
      WHERE tstzrange(effective_start,effective_end,'[)') && horizon OR horizon @> effective_start),
    latest AS (SELECT DISTINCT ON (h.booking_id) h.* FROM history h JOIN relevant USING (booking_id) ORDER BY h.booking_id,h.revision DESC)
    SELECT (SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(l.after_fact)||jsonb_build_object('terms',(
      SELECT jsonb_agg(jsonb_build_object('terms',north_star_internal.booking_usage_terms(h.after_fact),'effectiveAt',h.effective_at,
        'recordedAt',h.recorded_at) ORDER BY h.revision) FROM history h WHERE h.booking_id=l.booking_id)) ORDER BY l.booking_id),'[]'::jsonb) FROM latest l),
      (SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_evidence(ev) ORDER BY ev.booking_id,ev.evidence_id),'[]'::jsonb)
       FROM visible_evidence ev JOIN relevant USING (booking_id)) INTO bookings,use_rows;
    changes:='[]'; END IF;
  IF octet_length((coalesce(bookings,'[]')||coalesce(use_rows,'[]')||changes)::text)>1048576 OR jsonb_array_length(coalesce(bookings,'[]'))>512
    THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  RETURN jsonb_build_object('schemaVersion','booking.ownerUsage/v1','asOf',as_of,'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'cursor',delivered::text,'highWater',pinned::text,'hasMore',delivered<pinned,'changes',changes,
    'bookings',coalesce(bookings,'[]'),'evidence',coalesce(use_rows,'[]')); END $$;

CREATE OR REPLACE FUNCTION platform.booking_owner_usage(r uuid,fence_number bigint,qid text,id uuid,from_time timestamptz,until_time timestamptz,
  after_cursor bigint,high_water bigint,page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$ BEGIN
  RETURN north_star_internal.booking_usage_answer(north_star_internal.booking_usage_owner(r,fence_number,qid,id),
    from_time,until_time,after_cursor,high_water,page_size,statement_timestamp()); END $$;

-- The parts of the live answer, whole, of the operations that were read.
DROP FUNCTION north_star_internal.booking_owner_pauses(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_owner_corrections(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_owner_stock(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_owner_undone(platform.booking_owner_cursors,uuid),
  north_star_internal.booking_owner_corrected(platform.booking_owner_cursors,uuid);

CREATE FUNCTION north_star_internal.booking_owner_pauses(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  WITH roles AS (SELECT DISTINCT op#>>'{booking,slotId}' AS slot_id
      FROM jsonb_array_elements(operations) op
      WHERE op->>'lifecycle'='active' AND op#>'{booking,records}' IS NOT NULL AND op#>>'{booking,ownerEntity}'=own.entity_id),
    latest AS (SELECT DISTINCT ON (f.slot_id) f.* FROM platform.booking_commitments f JOIN roles USING (slot_id)
      WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL
        AND f.state IN ('inUse','returned')
      ORDER BY f.slot_id,(f.state='inUse') DESC,lower(f.agreed_interval) DESC,f.booking_id)
  SELECT CASE WHEN EXISTS (SELECT FROM roles) THEN coalesce((SELECT jsonb_agg(jsonb_build_object('slotId',f.slot_id,'bookingId',f.booking_id,
      'revision',f.revision,'state',f.state,'now',north_star_internal.booking_now(),'times',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.evidence_id,'revision',u.revision,
          'start',u.effective_start,'end',u.effective_end,'reason',u.reason) ORDER BY u.effective_start,u.evidence_id)
        FROM platform.booking_commitments b CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) u
        WHERE (b.tenant_id,b.environment_id,b.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND u.evidence_kind='pause' AND NOT u.voided),'[]'::jsonb)) ORDER BY f.slot_id) FROM latest f),'[]'::jsonb) END
$$;

CREATE FUNCTION north_star_internal.booking_owner_corrections(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('slotId',b.slot_id,'bookingId',b.booking_id,'revision',b.revision,'state',b.state,
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(b)),'evidenceId',u.evidence_id,'evidenceRevision',u.revision,
      'handedOver',u.effective_start,'returned',u.effective_end,'exchanged',u.legs>1,
      -- The press that recorded a return: a record it opened is found by it.
      'pressed',(SELECT receipt.request_key FROM platform.booking_history h JOIN platform.booking_receipts receipt USING (tenant_id,environment_id,receipt_id)
        WHERE (h.tenant_id,h.environment_id,h.booking_id)=(b.tenant_id,b.environment_id,b.booking_id) AND b.state='returned'
          AND north_star_internal.booking_is_return(h) ORDER BY h.revision DESC LIMIT 1),
      -- Down time recorded in it, which goes with it or moves with its return.
      'paused',(SELECT count(*) FROM north_star_internal.booking_current_evidence(b) p WHERE p.evidence_kind='pause' AND NOT p.voided),
      -- A planned stop of the charge that its return took off, which counts again once it was back later.
      'stop',(SELECT min(p.effective_start) FROM north_star_internal.booking_current_evidence(b) p WHERE north_star_internal.booking_stop_passed(p)),
      -- Who else had the same one while a correction can still reach, each named only to a person who may read it.
      'others',(SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('start',x.effective_start,'end',x.effective_end,
          'by',CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(b.tenant_id,b.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
                AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=o.company_id)
                AND (g.permission_id,g.resource_id)=(f.binding->>'ownerReadPermission',o.entity_id))
            THEN jsonb_build_object('entityId',o.entity_id,'recordId',o.record_id) END)) ORDER BY x.effective_start),'[]')
        FROM (SELECT DISTINCT ON (y.booking_id,y.evidence_id) y.* FROM platform.booking_use_revisions y WHERE y.resource_key=b.resource_key AND y.evidence_kind='use'
            AND y.booking_id<>b.booking_id ORDER BY y.booking_id,y.evidence_id,y.revision DESC) x
          JOIN platform.booking_commitments f ON f.booking_id=x.booking_id JOIN platform.booking_owner_cursors o ON o.owner_key=f.owner_key
        WHERE NOT x.voided AND coalesce(x.effective_end,'infinity')>u.effective_start-make_interval(days=>(op#>>'{booking,maxCorrectionAgeDays}')::integer)),
      'agreed',jsonb_build_object('start',lower(b.agreed_interval),'end',upper(b.agreed_interval))) ORDER BY b.slot_id)
    FROM jsonb_array_elements(operations) op
    CROSS JOIN LATERAL (SELECT f.* FROM platform.booking_commitments f WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=
        (own.tenant_id,own.environment_id,own.owner_key,op#>>'{booking,slotId}') AND f.parent_id IS NULL AND f.group_id IS NULL AND f.state IN ('inUse','returned')
      ORDER BY (f.state='inUse') DESC,(SELECT max(h.recorded_at) FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)) DESC,f.booking_id LIMIT 1) b
    CROSS JOIN LATERAL (SELECT ev.*,count(*) OVER () AS legs FROM north_star_internal.booking_current_evidence(b) ev WHERE ev.evidence_kind='use' AND NOT ev.voided
      ORDER BY ev.effective_start DESC LIMIT 1) u
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,kind}'='unit' AND op#>>'{booking,ownerEntity}'=own.entity_id
$$;

CREATE FUNCTION north_star_internal.booking_owner_stock(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('bookingId',f.booking_id,'corrected',s.corrected,'steps',s.steps,
      'uses',(SELECT coalesce(jsonb_agg(jsonb_build_object('evidenceId',u.evidence_id,'start',u.effective_start,'end',u.effective_end) ORDER BY u.effective_start),'[]')
        FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided AND u.resource_key=f.resource_key)) ORDER BY f.booking_id)
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('out',x.is_out,'at',x.at) ORDER BY x.nth) AS steps,
        EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
          AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(f.tenant_id,f.environment_id,f.booking_id::text)
          AND (a.source_entity_id,a.source_record_id)=(d.entity_id,d.record_id)
          AND (a.reviewed->'custody' ? 'corrects' OR EXISTS (SELECT FROM platform.booking_use_revisions v WHERE
            (v.tenant_id,v.environment_id,v.booking_id)=(f.tenant_id,f.environment_id,f.booking_id) AND v.evidence_kind='use' AND v.voided))) AS corrected
      FROM north_star_internal.booking_stock_steps(f.tenant_id,f.environment_id,f.booking_id) x WHERE (x.entity_id,x.record_id)=(d.entity_id,d.record_id)) s
    WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL AND f.group_id IS NULL
      -- HIRE-FAULTS-2: one the clock marked when its hours were over still goes out.
      AND f.state IN ('confirmed','noShow','inUse','returned') AND s.steps IS NOT NULL
      AND EXISTS (SELECT FROM jsonb_array_elements(operations) op
        WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op->'booking' ? 'stock'
          AND op#>>'{booking,slotId}'=f.slot_id AND op#>>'{booking,ownerEntity}'=own.entity_id)
$$;

CREATE FUNCTION north_star_internal.booking_owner_undone(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(slot.id ORDER BY slot.id) FROM (SELECT DISTINCT op#>>'{booking,slotId}' AS id
      FROM jsonb_array_elements(operations) op
      WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,ownerEntity}'=own.entity_id) slot
    WHERE (SELECT bool_and(u.voided) FROM platform.booking_commitments f CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
      WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=(own.tenant_id,own.environment_id,own.owner_key,slot.id) AND u.evidence_kind='use')
$$;

CREATE FUNCTION north_star_internal.booking_owner_corrected(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('slotId',slot.id,'since',told.since,'again',told.again,'booking',told.booking)) ||
      jsonb_build_object('earlier',coalesce(told.earlier,'[]'),'changed',coalesce(told.changed,false)) ORDER BY slot.id)
    FROM (SELECT DISTINCT op#>>'{booking,slotId}' AS id
      FROM jsonb_array_elements(operations) op
      WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,ownerEntity}'=own.entity_id) slot
    CROSS JOIN LATERAL (WITH uses AS MATERIALIZED (SELECT f.booking_id,h.cursor_value,
          -- Taken back, or the same use of the same unit said anew.
          (h.before_fact->>'state',h.after_fact->>'state') IN (('returned','inUse'),('inUse','confirmed')) OR v.supersedes IS NOT NULL
            AND (h.before_fact->>'state',h.before_fact->>'resource_key')=(h.after_fact->>'state',h.after_fact->>'resource_key') AS corrects,
          (h.before_fact->>'state',h.after_fact->>'state')=('inUse','confirmed') AS undone,
          EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided) AS stands
        FROM platform.booking_commitments f
        JOIN platform.booking_use_revisions v USING (tenant_id,environment_id,booking_id)
        JOIN platform.booking_history h ON (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(v.tenant_id,v.environment_id,v.booking_id,v.booking_revision)
        WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=(own.tenant_id,own.environment_id,own.owner_key,slot.id) AND v.evidence_kind='use'),
      begun AS (SELECT min(cursor_value) AS at FROM uses WHERE stands)
      SELECT (SELECT b.at::text FROM begun b WHERE EXISTS (SELECT FROM uses e WHERE e.cursor_value<b.at)) AS since,
        (SELECT max(u.cursor_value)::text FROM uses u WHERE u.stands AND u.undone AND NOT EXISTS (SELECT FROM uses e
          WHERE e.stands AND e.booking_id<>u.booking_id AND e.cursor_value<u.cursor_value)) AS again,
        (SELECT u.booking_id FROM uses u WHERE u.stands ORDER BY u.cursor_value DESC LIMIT 1) AS booking,
        (SELECT jsonb_agg(DISTINCT u.booking_id) FROM uses u WHERE NOT u.stands) AS earlier,
        (SELECT bool_or(u.corrects) FROM uses u WHERE u.stands) AS changed) told
    WHERE told.changed OR told.earlier IS NOT NULL
$$;

-- 0293 whole, of an owner that was checked.
CREATE FUNCTION north_star_internal.booking_live_answer(own platform.booking_owner_cursors,operations jsonb,as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE bookings jsonb; exchanged jsonb; lapsed jsonb; down jsonb; corrections jsonb; stock jsonb; undone jsonb; corrected jsonb; zone text; BEGIN
  SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id,f.booking_id),'[]'::jsonb)
    INTO bookings FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key
      AND f.state IN ('hold','confirmed','inUse') AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  -- Bounded by the roles on the owner (one live booking per role); kept as a guard.
  IF jsonb_array_length(bookings)>512 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  SELECT c.time_zone INTO zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id;
  exchanged:=north_star_internal.booking_owner_exchanges(own);
  -- HIRE-RIGHT-1: the last booking of a role that ended without a hand-over, while the role
  -- still takes a hand-over that late and nothing else is booked in it.
  SELECT jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id) INTO lapsed
    FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key AND f.state='noShow'
      AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now());
  corrections:=north_star_internal.booking_owner_corrections(own,operations);
  stock:=north_star_internal.booking_owner_stock(own,operations); undone:=north_star_internal.booking_owner_undone(own,operations);
  corrected:=north_star_internal.booking_owner_corrected(own,operations);
  down:=north_star_internal.booking_owner_pauses(own,operations);
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings)
    ||CASE WHEN exchanged IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchanged',exchanged) END
    ||CASE WHEN lapsed IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('lapsed',lapsed) END
    ||CASE WHEN down IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pauses',down) END
    ||CASE WHEN corrections IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('corrections',corrections) END
    ||CASE WHEN stock IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('stock',stock) END
    ||CASE WHEN undone IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('undone',undone) END
    ||CASE WHEN corrected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('corrected',corrected) END; END $$;

-- The operations those parts look among: the bookings of this record type.
CREATE FUNCTION north_star_internal.booking_live_operations(r uuid,entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(op),'[]') FROM jsonb_array_elements(north_star_internal.booking_projection(
      north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),r,'operationCatalogPayload')->'operations') op
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,ownerEntity}'=entity
$$;

CREATE OR REPLACE FUNCTION platform.booking_owner_live(r uuid,fence_number bigint,qid text,id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE own platform.booking_owner_cursors; BEGIN
  own:=north_star_internal.booking_usage_owner(r,fence_number,qid,id);
  RETURN north_star_internal.booking_live_answer(own,north_star_internal.booking_live_operations(r,own.entity_id),statement_timestamp()); END $$;

-- One question for a page: the use between two moments, or, without them, the live answer.
CREATE FUNCTION platform.booking_owner_page(r uuid,fence_number bigint,qid text,ids uuid[],from_time timestamptz,until_time timestamptz)
RETURNS TABLE(record uuid,answer jsonb,refused text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  shared record; own platform.booking_owner_cursors; operations jsonb;
  live boolean:=from_time IS NULL AND until_time IS NULL; as_of timestamptz:=statement_timestamp(); BEGIN
  IF ids IS NULL OR cardinality(ids) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'booking.invalidUsagePage'; END IF;
  shared:=north_star_internal.booking_usage_shared(r,fence_number,qid);
  IF live THEN operations:=north_star_internal.booking_live_operations(r,shared.owner_query->>'sourceEntityId'); END IF;
  FOR record IN SELECT DISTINCT asked.id FROM unnest(ids) asked(id) ORDER BY 1 LOOP
    answer:=NULL; refused:=NULL;
    -- What one record is refused for is that record's alone.
    <<of_record>> BEGIN
      own:=north_star_internal.booking_usage_owner_of(shared.usage_query,shared.owner_query,shared.storage,record);
      IF live THEN answer:=north_star_internal.booking_live_answer(own,operations,as_of);
      ELSE answer:=north_star_internal.booking_usage_answer(own,from_time,until_time,NULL,NULL,64,as_of); END IF;
    EXCEPTION WHEN raise_exception THEN refused:=SQLERRM; END;
    RETURN NEXT; END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.booking_usage_shared(uuid,bigint,text),
  north_star_internal.booking_usage_owner_of(jsonb,jsonb,jsonb,uuid),
  north_star_internal.booking_usage_answer(platform.booking_owner_cursors,timestamptz,timestamptz,bigint,bigint,integer,timestamptz),
  north_star_internal.booking_live_answer(platform.booking_owner_cursors,jsonb,timestamptz),
  north_star_internal.booking_live_operations(uuid,text),
  north_star_internal.booking_owner_pauses(platform.booking_owner_cursors,jsonb),
  north_star_internal.booking_owner_corrections(platform.booking_owner_cursors,jsonb),
  north_star_internal.booking_owner_stock(platform.booking_owner_cursors,jsonb),
  north_star_internal.booking_owner_undone(platform.booking_owner_cursors,jsonb),
  north_star_internal.booking_owner_corrected(platform.booking_owner_cursors,jsonb),
  platform.booking_owner_page(uuid,bigint,text,uuid[],timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_owner_page(uuid,bigint,text,uuid[],timestamptz,timestamptz) TO north_star_runtime;
