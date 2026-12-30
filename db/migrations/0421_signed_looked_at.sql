-- OUTSIDE-1-A2: north_star_internal.transition_guard_signature, 0349's text and one branch. An action
-- that waits for a signature holds the signature still while it is judged; a page that only shows
-- what the action still needs asks the same function in a transaction that may write nothing, and
-- there it reads without the lock. No table, role, right, grant or new function.

CREATE OR REPLACE FUNCTION north_star_internal.transition_guard_signature(
  entity text, scope text, record_key uuid, field text
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  o platform.signature_obligations; source jsonb; storage jsonb; q jsonb; relation jsonb; child jsonb; live jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR scope IS NULL OR NOT pg_input_is_valid(scope, 'uuid') THEN RETURN false; END IF;
  SELECT * INTO o FROM platform.signature_obligations x
    WHERE (x.tenant_id, x.environment_id, x.entity_id, x.record_id, x.field_id) = (t, e, entity, record_key, field)
      AND x.company_id = scope::uuid;
  IF NOT FOUND THEN RETURN false; END IF;
  -- A page that asks what is still missing may write nothing, so it holds nothing.
  IF current_setting('transaction_read_only') <> 'on' THEN
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id = o.obligation_id FOR UPDATE; END IF;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Read after the lock: a void made while we waited is seen here.
  IF NOT EXISTS (SELECT FROM platform.signature_outcomes s
      WHERE s.obligation_id = o.obligation_id AND s.pointer_revision = o.pointer_revision AND s.kind = 'signed'
        AND (s.version_id, s.digest) = (o.version_id, o.digest)
        AND o.status = 'complete' AND NOT EXISTS (SELECT FROM platform.signature_outcomes v WHERE v.voids = s.outcome_id))
  THEN RETURN false; END IF;
  SELECT v.generated_source INTO source FROM platform.document_versions v
    WHERE (v.tenant_id, v.environment_id, v.version_id, v.digest, v.owner_scope, v.entity_id, v.record_id) =
      (t, e, o.version_id, o.digest, o.company_id::text, o.entity_id, o.record_id);
  -- A paper that says less than its record can hold nothing to it.
  IF source ? 'leftOut' THEN RETURN false; END IF;
  IF source IS NULL OR source #>> '{queries,0,rows,0,recordId}' IS DISTINCT FROM record_key::text
    OR source #>> '{queries,0,parentRelationId}' IS NOT NULL THEN RETURN false; END IF;
  storage := platform.document_storage(t, e);
  IF platform.document_record_revision(t, e, storage, entity, o.company_id::text, record_key)
    IS DISTINCT FROM (source #>> '{queries,0,rows,0,revision}')::bigint THEN RETURN false; END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(source->'queries') WITH ORDINALITY x(value, n) WHERE n > 1 LOOP
    IF q ? 'path' THEN
      IF NOT platform.document_path_unchanged(t, e, storage, q, o.company_id::text, record_key, false) THEN RETURN false; END IF;
      CONTINUE; END IF;
    SELECT value INTO relation FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId' = q->>'parentRelationId' AND value->>'sourceEntityId' = q->>'entityId'
        AND value->>'targetEntityId' = entity AND value->>'ownership' = 'parentScopedChild';
    SELECT value INTO child FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = q->>'entityId' AND value->>'lifecycle' = 'active'
        AND value->>'storageClass' = 'dedicatedTable' AND value ? 'legalEntity';
    IF relation IS NULL OR child IS NULL THEN RETURN false; END IF;
    -- As document_source_allowed (0060) compares them, one past the print limit.
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''recordId'', id::text, ''revision'', revision) ORDER BY id), ''[]''::jsonb)
      FROM (SELECT %I AS id, %I AS revision FROM north_star_module.%I
        WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL AND %I = $4 ORDER BY %I LIMIT 301) rows',
      child #>> '{recordIdentity,column}', child #>> '{optimisticRevision,column}', child->>'physicalTableName',
      relation #>> '{relationColumn,physicalName}', child #>> '{archive,archivedAtColumn}',
      child #>> '{legalEntity,column}', child #>> '{recordIdentity,column}')
      INTO live USING t, e, record_key, o.company_id;
    IF live IS DISTINCT FROM (SELECT coalesce(jsonb_agg(value ORDER BY value->>'recordId' COLLATE "C"), '[]'::jsonb)
      FROM jsonb_array_elements(q->'rows')) THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;
