-- LINK-SET-LATER-S3 (docs/execution/packets/LINK-SET-LATER-S3.md): what stands on a record before one of
-- its links goes to another one. Kinds and the record each stands in; never a figure, a name or a person:
-- who may read more reads it through the reads that decide that.
--
-- It reads the same tables as press_touched (0340) with the opposite question: not "did anything ever
-- happen" but "does it stand now". A voided bill, a cancelled or archived record made from it, a reversed
-- entry, goods that all came back and a booking that was cancelled stand no longer. Something that was
-- out and came back does: it was used by the one it was booked for, and is billed to him.
-- 'waits' is told, not refused: an approval that was asked for or given and not used yet.
-- Tenant and environment come from the trusted request; the company and the records from the writer, which
-- holds the record. It only reads. No table, no right, no role.
CREATE FUNCTION north_star_internal.link_rests(company uuid, entities text[], records uuid[])
RETURNS TABLE (what text, entity text, record text)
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
  SELECT 'made', r.kind, r.id::text FROM raised r JOIN ended o ON o.kind = r.kind WHERE r.id <> ALL (o.ids)
  -- On a bill: drafted, or issued and not voided. The bill's type is asked by the caller, which reads whether it stands.
  UNION SELECT CASE WHEN s.issued_at IS NULL THEN 'drafted' ELSE 'billed' END, NULL, s.item_id::text
    FROM asked a JOIN platform.open_item_supplied_lines s ON (s.tenant_id, s.environment_id) = (t, e) AND s.released_at IS NULL
     AND s.sources @> jsonb_build_array(jsonb_build_object('entityId', a.kind, 'recordId', a.id::text))
  UNION SELECT 'posted', a.kind, a.id::text FROM asked a
    JOIN platform.ledger_entries l ON (l.tenant_id, l.environment_id, l.company_id, l.record_id) = (t, e, company, a.id)
   WHERE l.reverses_entry_id IS NULL AND NOT EXISTS (SELECT FROM platform.ledger_entries b
     WHERE (b.tenant_id, b.environment_id, b.company_id, b.reverses_entry_id) = (t, e, company, l.entry_id))
  -- An email that went, or may have gone.
  UNION SELECT 'sent', a.kind, a.id::text FROM asked a
   WHERE north_star_internal.document_emails_gone(t, e, a.kind, a.id) > 0
  UNION SELECT 'signed', a.kind, a.id::text FROM asked a
    JOIN platform.contact_decisions d ON (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (t, e, a.kind, a.id)
   WHERE d.outcome = 'approve'
  UNION SELECT 'signed', a.kind, a.id::text FROM asked a
    JOIN platform.signature_obligations s ON (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, a.kind, a.id)
   WHERE s.status = 'complete'
  UNION SELECT CASE b.state WHEN 'inUse' THEN 'out' WHEN 'returned' THEN 'returned' WHEN 'completed' THEN 'returned' ELSE 'booked' END,
         a.kind, a.id::text
    FROM asked a JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.entity_id, o.record_id) = (t, e, a.kind, a.id)
    JOIN platform.booking_commitments b ON (b.tenant_id, b.environment_id, b.owner_key) = (t, e, o.owner_key)
   WHERE b.parent_id IS NULL AND b.state NOT IN ('cancelled', 'noShow')
  UNION SELECT 'held', h.held_entity, h.held_id::text FROM asked a
    JOIN platform.record_holds h ON (h.tenant_id, h.environment_id, h.holder_entity, h.holder_id) = (t, e, a.kind, a.id)
   WHERE h.let_go_at IS NULL
  -- Goods that went out or came in for it and are not all back.
  UNION SELECT 'stock', a.kind, a.id::text FROM asked a
   WHERE EXISTS (SELECT FROM platform.inventory_movement_facts m
     WHERE (m.tenant_id, m.environment_id, m.company_id, m.source_record_id, m.source_entity_id) = (t, e, company, a.id, a.kind)
       AND m.reversal_of_movement_id IS NULL
       AND m.quantity_delta + coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
         WHERE (b.tenant_id, b.environment_id, b.company_id, b.reversal_of_movement_id) = (t, e, company, m.movement_id)), 0) <> 0)
  -- The action an approval was used for; the caller knows which stage it leads to.
  UNION SELECT 'agreed', p.transition_id, a.id::text FROM asked a
    JOIN platform.record_move_approvals p ON (p.tenant_id, p.environment_id, p.record_type, p.record_id) = (t, e, a.kind, a.id)
   WHERE p.approval_kind = 'move' AND p.status = 'CONSUMED'
  UNION SELECT 'waits', p.approval_kind, p.approval_id::text FROM asked a
    JOIN platform.record_move_approvals p ON (p.tenant_id, p.environment_id, p.record_type, p.record_id) = (t, e, a.kind, a.id)
   WHERE p.status = 'PENDING' OR (p.approval_kind = 'move' AND p.status = 'APPROVED')
   ORDER BY 1, 2, 3; END $$;
REVOKE ALL ON FUNCTION north_star_internal.link_rests(uuid,text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.link_rests(uuid,text[],uuid[]) TO north_star_runtime, north_star_module_runtime;
