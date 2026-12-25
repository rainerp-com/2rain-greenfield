-- SEVERAL-UNITS-1: one order holds several units, each billed by its own line, by the one
-- Generate charges of the order.
--
-- 1. billing_used_units: which booked things a line's charges are for, the first handed over
--    first, so that each line of an invoice says which unit it bills. It names records only,
--    for whoever may see the prices of that Generate charges in that company.
-- 2. billing_prepare_runs, 0291's text (its last), with one condition: a press that drafts the
--    lines of a record has dealt with that record too, whose charges are kept by line.
-- 3. staff_member_closed_part (0324's text) and staff_part_waits (0320's), each its last: a price
--    on a line stays closed for a signed-in owner until its own review. STAFF_PARTS_CLOSED and
--    `onNoForm` in staff-review-kinds.ts hold the same.
-- 4. booking_projection (0091) and booking_usage_owner (0291), each its last text, read the released
--    design once where they read it twice: a record with sixty units asks for each of them.
-- No table, no grant beyond the one of the new read. CREATE OR REPLACE keeps the others.
CREATE FUNCTION platform.billing_used_units(released uuid, company uuid, generate text, billed uuid[])
RETURNS TABLE (record uuid, unit_type text, unit uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT north_star_internal.prepared_bills_readable(released, company, generate) THEN RAISE insufficient_privilege; END IF;
  IF billed IS NULL OR cardinality(billed) > 200 THEN RAISE EXCEPTION 'BILLING_UNITS_INVALID'; END IF;
  RETURN QUERY WITH slots AS (
    SELECT DISTINCT q->>'sourceEntityId' AS subject, p #>> '{bindings,arrearsSource,subjectId}' AS slot
      FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'billingPlans') p,
        jsonb_array_elements(north_star_internal.billing_projection(released,'query-catalog')->'queries') q
     WHERE p #>> '{bindings,drafts,generateOperationId}' = generate AND q->>'queryId' = p #>> '{bindings,evidenceQueryId}'
       AND p #>> '{bindings,arrearsSource,kind}' = 'evidenceQuery')
  SELECT used.record_id, used.entity_id, used.unit_id FROM (
    SELECT o.record_id, d.entity_id, d.record_id AS unit_id, min(u.effective_start) AS first_out
      FROM slots s
      JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.entity_id, o.company_id) = (t, e, s.subject, company)
        AND o.record_id = ANY (billed)
      JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.owner_key, f.slot_id) = (t, e, o.owner_key, s.slot)
        AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
      CROSS JOIN LATERAL north_star_internal.booking_current_evidence(f) u
      JOIN platform.booking_resources d ON (d.tenant_id, d.environment_id, d.resource_key) = (t, e, u.resource_key)
     WHERE u.evidence_kind = 'use' AND NOT u.voided
     GROUP BY o.record_id, d.entity_id, d.record_id) used
   ORDER BY used.record_id, used.first_out, used.unit_id; END $$;
REVOKE ALL ON FUNCTION platform.billing_used_units(uuid,uuid,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.billing_used_units(uuid,uuid,text,uuid[]) TO north_star_runtime;

-- The daily run of one Generate charges, for whoever may see its prices: each
-- schedule with its last day, and the records whose last item ended without a draft.
CREATE OR REPLACE FUNCTION platform.billing_prepare_runs(released uuid, company uuid, generate text)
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
          -- SEVERAL-UNITS-1: nor one whose lines a later press drafted: that press names the record.
          AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents c
            JOIN platform.billing_charge_sets cs USING (tenant_id, environment_id, invocation_id)
            WHERE (c.tenant_id, c.environment_id, c.record_id) = (t, e, last.record_id::text)
              AND cs.legal_entity_id = company AND cs.created_at > last.finished_at)
        ORDER BY last.finished_at DESC LIMIT 50) f)); END $$;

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
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime" || @.kind == "correctedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_projection(t uuid,e uuid,r uuid,payload_kind text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  -- OFFSET 0 keeps the text from being read again for each mention of `doc`.
  SELECT (SELECT doc FROM (SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb AS doc FROM platform.tenant_release_chunk_links c
    JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash
      AND b.artifact_kind='projectionChunk'
    WHERE (c.tenant_id,c.environment_id,c.release_id)=(t,e,r)
      AND p.projection_family_id=CASE payload_kind WHEN 'queryCatalogPayload' THEN 'northstar.compiler:projection-family.query-catalog'
        WHEN 'storageTargetPayload' THEN 'northstar.compiler:projection-family.storage-target'
        WHEN 'operationCatalogPayload' THEN 'northstar.compiler:projection-family.operation-catalog' END OFFSET 0) payload
    WHERE doc->>'kind'=payload_kind)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_usage_owner(r uuid,fence_number bigint,qid text,id uuid)
RETURNS platform.booking_owner_cursors LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; usage_query jsonb; owner_query jsonb; owner_row platform.booking_owner_cursors; company uuid; BEGIN
  IF principal IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  catalog:=north_star_internal.booking_projection(t,e,r,'queryCatalogPayload');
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
