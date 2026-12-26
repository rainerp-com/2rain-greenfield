-- LINK-SET-LATER-S3 (docs/execution/packets/LINK-SET-LATER-S3.md): what stands on a record before one of
-- its links goes to another one. Kinds and the record each stands in; never a figure, a name or a person:
-- who may read more reads it through the reads that decide that.
--
-- It reads the same tables as press_touched (0340) with the opposite question: not "did anything ever
-- happen" but "does it stand now". A voided bill, a cancelled or archived record made from it, a reversed
-- entry, goods that all came back, a booking that was cancelled and a hold past its deadline stand no
-- longer. Something that was booked and used does: whoever had it owes for it.
-- 'from' is the record this one was made from by a button. 'waits' and 'agreed' are told, not refused:
-- an approval not used yet, and one that was used. 'counted' is a row of a document that counts this
-- record's lines (a delivery, a receipt), with the link it counts by and how much: the caller knows
-- which of them give back.
-- Tenant and environment come from the trusted request; the company and the records from the writer, which
-- holds the record. It only reads. No table, no right, no role.
CREATE FUNCTION north_star_internal.link_rests(company uuid, entities text[], records uuid[])
RETURNS TABLE (what text, entity text, record text, amount text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR cardinality(entities) IS DISTINCT FROM cardinality(records)
    OR coalesce(cardinality(records), 0) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'linkRests.unbound'; END IF;
  RETURN QUERY WITH asked AS MATERIALIZED (
    SELECT DISTINCT a.kind, a.id FROM unnest(entities, records) a(kind, id)),
  raised AS (
    SELECT DISTINCT d.target_entity_id AS kind, d.target_record_id AS id FROM asked a
      JOIN platform.docgen_raised_records d ON (d.tenant_id, d.environment_id) = (t, e)
       AND a.id IN (d.source_record_id, d.source_line_id)
     WHERE d.released_at IS NULL AND d.legal_entity_id IS NOT DISTINCT FROM company
       AND d.target_record_id <> ALL (records)),
  ended AS (
    SELECT r.kind, north_star_internal.docgen_raised_over(r.kind, array_agg(r.id)) AS ids FROM raised r GROUP BY r.kind)
  SELECT 'made', r.kind, r.id::text, NULL::text FROM raised r JOIN ended o ON o.kind = r.kind WHERE r.id <> ALL (o.ids)
  UNION SELECT 'from', d.source_entity_id, d.source_record_id::text, NULL FROM asked a
    JOIN platform.docgen_raised_records d ON (d.tenant_id, d.environment_id, d.target_entity_id, d.target_record_id) = (t, e, a.kind, a.id)
   WHERE d.legal_entity_id IS NOT DISTINCT FROM company
  -- On a bill: drafted, or issued and not voided. The bill's type is asked by the caller, which reads whether it stands.
  UNION SELECT CASE WHEN s.issued_at IS NULL THEN 'drafted' ELSE 'billed' END, NULL, s.item_id::text, NULL
    FROM asked a JOIN platform.open_item_supplied_lines s ON (s.tenant_id, s.environment_id) = (t, e) AND s.released_at IS NULL
     AND s.sources @> jsonb_build_array(jsonb_build_object('entityId', a.kind, 'recordId', a.id::text))
  UNION SELECT 'posted', a.kind, a.id::text, NULL FROM asked a
    JOIN platform.ledger_entries l ON (l.tenant_id, l.environment_id, l.company_id, l.record_id) = (t, e, company, a.id)
   WHERE l.reverses_entry_id IS NULL AND NOT EXISTS (SELECT FROM platform.ledger_entries b
     WHERE (b.tenant_id, b.environment_id, b.company_id, b.reverses_entry_id) = (t, e, company, l.entry_id))
  -- An email that went, or may have gone.
  UNION SELECT 'sent', a.kind, a.id::text, NULL FROM asked a
   WHERE north_star_internal.document_emails_gone(t, e, a.kind, a.id) > 0
  UNION SELECT 'signed', a.kind, a.id::text, NULL FROM asked a
    JOIN platform.contact_decisions d ON (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (t, e, a.kind, a.id)
   WHERE d.outcome = 'approve'
  UNION SELECT 'signed', a.kind, a.id::text, NULL FROM asked a
    JOIN platform.signature_obligations s ON (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, a.kind, a.id)
   WHERE s.status = 'complete'
  UNION SELECT CASE WHEN b.state = 'inUse' THEN 'out' WHEN b.state IN ('returned', 'completed', 'noShow') THEN 'used' ELSE 'booked' END,
         a.kind, a.id::text, NULL
    FROM asked a JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.entity_id, o.record_id) = (t, e, a.kind, a.id)
    JOIN platform.booking_commitments b ON (b.tenant_id, b.environment_id, b.owner_key) = (t, e, o.owner_key)
   WHERE b.parent_id IS NULL AND b.state <> 'cancelled'
     AND NOT (b.state = 'hold' AND b.deadline <= north_star_internal.booking_now())
  UNION SELECT 'held', h.held_entity, h.held_id::text, NULL FROM asked a
    JOIN platform.record_holds h ON (h.tenant_id, h.environment_id, h.holder_entity, h.holder_id) = (t, e, a.kind, a.id)
   WHERE h.let_go_at IS NULL
  -- Goods that went out or came in for it and are not all back: under its own name, or under another
  -- document that says they are for it.
  UNION SELECT 'stock', m.source_entity_id, m.source_record_id::text, NULL FROM asked a
    JOIN platform.inventory_movement_facts m ON (m.tenant_id, m.environment_id, m.company_id) = (t, e, company)
     AND ((m.source_record_id, m.source_entity_id) = (a.id, a.kind)
       OR (m.cost_object_record_id, m.cost_object_entity_id) = (a.id, a.kind))
   WHERE m.reversal_of_movement_id IS NULL
     AND m.quantity_delta + coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
       WHERE (b.tenant_id, b.environment_id, b.company_id, b.reversal_of_movement_id) = (t, e, company, m.movement_id)), 0) <> 0
  -- What another document counts of its lines, but for what was taken back: one sum for each way of
  -- counting, line and document (a UNION drops equal rows, and 6 and 6 on one delivery are 12). What a
  -- document gives back is stored below zero (0149).
  UNION SELECT 'counted', c.link_id || ' ' || c.measure_id || ' ' || c.source_line_id, c.target_header_id::text, sum(c.quantity)::text
    FROM platform.progress_allocations c
   WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
     AND (c.source_line_id = ANY (records) OR c.source_parent_id = ANY (records)) AND c.compensates IS NULL
     AND NOT EXISTS (SELECT FROM platform.progress_allocations b WHERE b.compensates = c.allocation_id)
   GROUP BY c.link_id, c.measure_id, c.source_line_id, c.target_header_id
  -- The action an approval was used for; the caller knows which stage it leads to.
  UNION SELECT 'agreed', p.transition_id, a.id::text, NULL FROM asked a
    JOIN platform.record_move_approvals p ON (p.tenant_id, p.environment_id, p.record_type, p.record_id) = (t, e, a.kind, a.id)
   WHERE p.approval_kind = 'move' AND p.status = 'CONSUMED'
  UNION SELECT 'waits', p.approval_kind, p.approval_id::text, NULL FROM asked a
    JOIN platform.record_move_approvals p ON (p.tenant_id, p.environment_id, p.record_type, p.record_id) = (t, e, a.kind, a.id)
   WHERE p.status = 'PENDING' OR (p.approval_kind = 'move' AND p.status = 'APPROVED')
   ORDER BY 1, 2, 3, 4; END $$;
REVOKE ALL ON FUNCTION north_star_internal.link_rests(uuid,text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.link_rests(uuid,text[],uuid[]) TO north_star_runtime, north_star_module_runtime;

-- A paper names the customer it was made for, with his prices. When a link that says who that is goes to
-- another one, the change says so in its own document (paper.ended), and no paper from before it is
-- offered or opened through a customer's link again. Inside the company it stays readable. An email wants
-- the paper of the record as it is now, so it never took an older one.
CREATE FUNCTION platform.contact_paper_ended(v platform.document_versions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.trust_business_change_documents c WHERE
    (c.tenant_id,c.environment_id,c.record_type,c.record_id)=(v.tenant_id,v.environment_id,v.entity_id,v.record_id::text)
    AND c.revision>v.record_revision AND c.invocation_outcome='SUCCEEDED' AND c.changes @> '[{"fieldId":"paper.ended"}]')
$$;
REVOKE ALL ON FUNCTION platform.contact_paper_ended(platform.document_versions) FROM PUBLIC;

-- A link by which somebody sends files shows no paper; sent before such a change it ends with it as well.
CREATE FUNCTION platform.contact_link_ended(g platform.contact_grants) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.trust_business_change_documents c WHERE
    (c.tenant_id,c.environment_id,c.record_type,c.record_id)=(g.tenant_id,g.environment_id,g.entity_id,g.record_id::text)
    AND c.recorded_at>g.issued_at AND c.invocation_outcome='SUCCEEDED' AND c.changes @> '[{"fieldId":"paper.ended"}]')
$$;
REVOKE ALL ON FUNCTION platform.contact_link_ended(platform.contact_grants) FROM PUBLIC;

-- 0128's check of a link by which somebody sends files, without those.
CREATE OR REPLACE FUNCTION platform.contact_upload_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.version_id IS NULL AND g.digest IS NULL AND link #>> '{purpose,kind}'='submitFiles'
    -- Sent to the one this record named before.
    AND NOT platform.contact_link_ended(g)
    AND jsonb_array_length(link #> '{purpose,categoryIds}')>0
    AND EXISTS(SELECT FROM platform.document_fields(g.company_id::text,g.entity_id,'upload',g.release_id) live
      WHERE live->'fields' @> jsonb_build_array(jsonb_build_object('fieldId',link #>> '{purpose,fieldId}'))
        AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(link #> '{purpose,categoryIds}') wanted(category)
          WHERE NOT (live->'categories') @> jsonb_build_array(jsonb_build_object('categoryId',wanted.category,
            'fieldId',link #>> '{purpose,fieldId}','entityId',g.entity_id,'visibility','customer'))))
$$;

-- 0349's check of what a customer's link shows, the names of linked records included, without those papers.
CREATE OR REPLACE FUNCTION platform.contact_version_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_versions v WHERE
    (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
    AND (v.scan_policy_version<>'northstar.document-scanner.local-demo/v1' OR
      NOT EXISTS(SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot'))
    AND v.generated_source IS NOT NULL AND v.generated_source->>'templateId'=link #>> '{purpose,templateId}'
    -- A paper with parts left out is for use inside the company.
    AND NOT v.generated_source ? 'leftOut'
    AND v.generated_source->>'revisionId'=link #>> '{purpose,revisionId}'
    -- Made for the one this record named before: his figures, and his name.
    AND NOT platform.contact_paper_ended(v)
    AND link #> '{purpose,includeCompanyName}'='true'::jsonb
    AND platform.document_fields(g.company_id::text,g.entity_id,'download',g.release_id) IS NOT NULL
    AND platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,false)
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') || coalesce(v.generated_source->'linkedNames','[]')) q,
      jsonb_array_elements(q->'fields') f WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? (f->>'fieldId')))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') ||
      coalesce(v.generated_source->'linkedNames','[]') || jsonb_build_array(v.generated_source->'companyBrandSource')) q,jsonb_array_elements(q->'fields') f
      WHERE NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(f->>'fieldId'),f->>'fieldId'))
    -- A figure the record works out is disclosed as a printed field is.
    AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(coalesce(v.generated_source #> '{queries,0,worked}','[]')) figure
      WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? figure)
        OR NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(figure),figure)))
$$;

-- 0324's list of what can be sent through a link, without them.
CREATE OR REPLACE FUNCTION platform.contact_publications(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(version_id uuid,file_name text,issued_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.version_id,v.file_name,v.created_at FROM platform.document_identity() i
    JOIN platform.document_versions v USING(tenant_id,environment_id),
    jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
    WHERE d->>'definitionId'=definition AND d->>'entityId'=entity
      AND (v.owner_scope,v.record_id,v.entity_id)=(co::text,record_key,entity)
      AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
      AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'
      AND NOT v.generated_source ? 'leftOut'
      AND NOT platform.contact_paper_ended(v)
      AND platform.document_fields(co::text,entity,'download') IS NOT NULL
      AND platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
      AND platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
    ORDER BY v.created_at DESC,v.version_id LIMIT 20
$$;

-- What a change of such a link stops: every customer's link of the record that is open now, and the papers
-- that could go out by one. Two numbers, for whoever
-- changes it; counted as contact_open_link_count (0140) counts.
CREATE FUNCTION platform.contact_change_stops(co uuid,entity text,record_key uuid)
RETURNS TABLE(links integer,papers integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT (SELECT count(*)::integer FROM platform.active_release_pointers p
      JOIN platform.contact_grants g USING(tenant_id,environment_id,release_id,fence)
      JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
      JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation)
      WHERE (p.tenant_id,p.environment_id,g.company_id,g.entity_id,g.record_id)=(i.tenant_id,i.environment_id,co,entity,record_key)
        AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
        AND NOT platform.contact_link_ended(g)
        AND NOT EXISTS(SELECT FROM platform.document_versions v WHERE
          (v.tenant_id,v.environment_id,v.version_id)=(g.tenant_id,g.environment_id,g.version_id) AND platform.contact_paper_ended(v))),
    (SELECT count(*)::integer FROM platform.document_versions v
      WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.record_id,v.entity_id)=(i.tenant_id,i.environment_id,co::text,record_key,entity)
        AND v.generated_source IS NOT NULL AND NOT v.generated_source ? 'leftOut'
        AND NOT platform.contact_paper_ended(v)
        AND EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(i.tenant_id,i.environment_id)->'customerLinks') d
          WHERE d->>'entityId'=entity AND v.generated_source->>'templateId'=d #>> '{purpose,templateId}'
            AND v.generated_source->>'revisionId'=d #>> '{purpose,revisionId}'))
  FROM platform.document_identity() i
  WHERE EXISTS(SELECT FROM platform.current_policy_memberships m WHERE
    (m.tenant_id,m.environment_id,m.principal_id)=(i.tenant_id,i.environment_id,i.principal_id)
    AND m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=co))
$$;
REVOKE ALL ON FUNCTION platform.contact_change_stops(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_change_stops(uuid,text,uuid) TO north_star_runtime;
