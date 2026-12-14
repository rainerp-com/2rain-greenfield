-- An optional progress link can require the chosen source header and a
-- reference on each of its lines to agree with the consuming document.
-- Keep the public entry point, its grants and both allocation algorithms.
CREATE OR REPLACE FUNCTION platform.progress_apply(released uuid, operation text, request_key uuid, target uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  auth record; binding jsonb; link jsonb; measure jsonb; choice jsonb;
  storage jsonb; header jsonb; child jsonb; source jsonb; parent jsonb;
  selected jsonb; source_ref jsonb; target_ref jsonb; subject jsonb; matched boolean;
BEGIN
  IF north_star_internal.progress_chain_release(released) THEN
    PERFORM north_star_internal.progress_chain_change(released,operation,request_key,target,'apply');
  ELSE
    PERFORM north_star_internal.progress_change(released,operation,request_key,target,'apply');
  END IF;

  -- The header, source parents and both sets of lines are still locked.
  -- A mismatch aborts this very transition and every allocation it made.
  SELECT * INTO auth FROM north_star_internal.progress_operation(released,operation,request_key,target,'apply');
  FOR binding IN SELECT value FROM jsonb_array_elements(auth.op#>'{progress,links}')
    WHERE (value->'link') ? 'referenceMatch' LOOP
    link := binding->'link';
    measure := binding->'measure';
    choice := link->'referenceMatch';
    IF storage IS NULL THEN
      storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
      header := north_star_internal.progress_entity(storage,auth.op#>>'{effect,entity,targetId}');
    END IF;
    child := north_star_internal.progress_entity(storage,link->>'targetLineType');
    source := north_star_internal.progress_entity(storage,measure->>'sourceLineType');
    parent := north_star_internal.progress_relation(storage,measure->>'sourceParentRelation');
    selected := north_star_internal.progress_relation(storage,choice->>'headerRelation');

    -- The shared reference may be tenant-wide. Its two links must name the
    -- same entity before the stored record IDs can be compared.
    SELECT r INTO source_ref FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId'=choice->>'sourceReference' AND r->>'ownership'='reference'
        AND r->>'sourceEntityId'=source->>'entityId' AND r#>>'{relationColumn,nullable}'='false';
    SELECT r INTO target_ref FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId'=choice->>'targetReference' AND r->>'ownership'='reference'
        AND r->>'sourceEntityId'=child->>'entityId' AND r#>>'{relationColumn,nullable}'='false'
        AND r->>'targetEntityId'=source_ref->>'targetEntityId';
    SELECT e INTO subject FROM jsonb_array_elements(storage->'entities') e
      WHERE e->>'entityId'=target_ref->>'targetEntityId';
    IF subject IS NULL OR (header->>'entityId'=link->>'targetHeaderType'
      AND selected->>'ownership'='reference' AND selected#>>'{relationColumn,nullable}'='false'
      AND selected->>'sourceEntityId'=header->>'entityId'
      AND selected->>'targetEntityId'=parent->>'targetEntityId') IS NOT TRUE
      THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;

    -- Start with every live line, including any with a missing allocation.
    -- The original-revision index admits at most one original per line.
    -- LEFT JOIN and coalesce keep missing endpoints from disappearing
    -- through either an inner join or bool_and's handling of NULL.
    EXECUTE format(
      'SELECT bool_and(coalesce(h.%I=a.source_parent_id AND l.%I=s.%I AND r.record_id IS NOT NULL,false))'
      ' FROM north_star_module.%I h JOIN north_star_module.%I l'
      ' ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)'
      ' AND l.archived_at IS NULL'
      ' LEFT JOIN platform.progress_allocations a'
      ' ON (a.tenant_id,a.environment_id,a.company_id,a.link_id,a.target_line_id,a.header_revision)'
      ' = (h.tenant_id,h.environment_id,h.legal_entity_id,$5,l.record_id,h.revision)'
      ' AND a.target_header_id=h.record_id AND a.invocation_id=$6 AND a.release_id=$7'
      ' AND a.measure_id=$8 AND a.compensates IS NULL AND a.source_line_id=l.%I'
      ' LEFT JOIN north_star_module.%I s'
      ' ON (s.tenant_id,s.environment_id,s.legal_entity_id,s.record_id,s.%I)'
      ' = (a.tenant_id,a.environment_id,a.company_id,a.source_line_id,a.source_parent_id) AND s.archived_at IS NULL'
      ' LEFT JOIN north_star_module.%I r'
      ' ON (r.tenant_id,r.environment_id,r.record_id)=(s.tenant_id,s.environment_id,s.%I)'
      ' AND r.archived_at IS NULL %s'
      ' WHERE (h.tenant_id,h.environment_id,h.record_id,h.revision)=($1,$2,$3,$4) AND h.archived_at IS NULL',
      selected#>>'{relationColumn,physicalName}',target_ref#>>'{relationColumn,physicalName}',source_ref#>>'{relationColumn,physicalName}',
      header->>'physicalTableName',child->>'physicalTableName',
      north_star_internal.progress_relation(storage,link->>'lineParentRelation')#>>'{relationColumn,physicalName}',
      north_star_internal.progress_relation(storage,link->>'sourceRelation')#>>'{relationColumn,physicalName}',
      source->>'physicalTableName',parent#>>'{relationColumn,physicalName}',subject->>'physicalTableName',
      source_ref#>>'{relationColumn,physicalName}',
      CASE WHEN subject ? 'legalEntity' THEN 'AND r.legal_entity_id=s.legal_entity_id' ELSE '' END)
      INTO matched USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        target,auth.revision,link->>'id',auth.invocation,released,measure->>'id';
    IF matched IS NOT TRUE THEN RAISE EXCEPTION 'PROGRESS_ENDPOINT_UNAVAILABLE'; END IF;
  END LOOP;
END $$;
