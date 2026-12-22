-- SIGNED-MOVE-1 (design RENTAL-JOURNEY-1, P4). A person's move can wait for a
-- signature on the record. The guard reads the signature; it moves nothing.
-- Number provisional: integration renumbers it.

-- TRUE only when the obligation of this tenant, company, record and slot is
-- complete, its signed outcome is at the current pointer and not voided, and
-- the document it signed was printed from the record as it is stored now (its
-- header revision, and every printed line table's exact rows and revisions).
-- The caller holds the record row; this locks the obligation next, the order
-- signing and voiding use (0130 signature_lock_record, then the obligation),
-- so a void cannot slip in beside the move. The move's own permission stays
-- the authority: the answer is yes or no, never a name, a file or a reason.
CREATE FUNCTION north_star_internal.transition_guard_signature(
  entity text, scope text, record_key uuid, field text
) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  o platform.signature_obligations; source jsonb; storage jsonb; q jsonb; relation jsonb; child jsonb; live jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR scope IS NULL OR NOT pg_input_is_valid(scope, 'uuid') THEN RETURN false; END IF;
  SELECT * INTO o FROM platform.signature_obligations x
    WHERE (x.tenant_id, x.environment_id, x.entity_id, x.record_id, x.field_id) = (t, e, entity, record_key, field)
      AND x.company_id = scope::uuid
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  -- Read after the lock: a void that committed while we waited is seen here.
  IF NOT EXISTS (SELECT FROM platform.signature_outcomes s
      WHERE s.obligation_id = o.obligation_id AND s.pointer_revision = o.pointer_revision AND s.kind = 'signed'
        AND (s.version_id, s.digest) = (o.version_id, o.digest)
        AND o.status = 'complete' AND NOT EXISTS (SELECT FROM platform.signature_outcomes v WHERE v.voids = s.outcome_id))
  THEN RETURN false; END IF;
  SELECT v.generated_source INTO source FROM platform.document_versions v
    WHERE (v.tenant_id, v.environment_id, v.version_id, v.digest, v.owner_scope, v.entity_id, v.record_id) =
      (t, e, o.version_id, o.digest, o.company_id::text, o.entity_id, o.record_id);
  IF source IS NULL OR source #>> '{queries,0,rows,0,recordId}' IS DISTINCT FROM record_key::text
    OR source #>> '{queries,0,parentRelationId}' IS NOT NULL THEN RETURN false; END IF;
  storage := platform.document_storage(t, e);
  IF platform.document_record_revision(t, e, storage, entity, o.company_id::text, record_key)
    IS DISTINCT FROM (source #>> '{queries,0,rows,0,revision}')::bigint THEN RETURN false; END IF;
  FOR q IN SELECT value FROM jsonb_array_elements(source->'queries') WITH ORDINALITY x(value, n) WHERE n > 1 LOOP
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
        WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3 AND %I IS NULL AND %I = $4 ORDER BY %I LIMIT 101) rows',
      child #>> '{recordIdentity,column}', child #>> '{optimisticRevision,column}', child->>'physicalTableName',
      relation #>> '{relationColumn,physicalName}', child #>> '{archive,archivedAtColumn}',
      child #>> '{legalEntity,column}', child #>> '{recordIdentity,column}')
      INTO live USING t, e, record_key, o.company_id;
    IF live IS DISTINCT FROM (SELECT coalesce(jsonb_agg(value ORDER BY value->>'recordId' COLLATE "C"), '[]'::jsonb)
      FROM jsonb_array_elements(q->'rows')) THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION north_star_internal.transition_guard_signature(text,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.transition_guard_signature(text,text,uuid,text)
  TO north_star_module_runtime;

-- The Signatures section said "record changed since" after any move, because a
-- move raises the header revision. This returns the printed source with its
-- header revision brought to the stored one when every revision between them
-- was a state move alone (its one change document changes the state field and
-- nothing else). Any other write, or a revision without such a document,
-- returns the source unchanged, so the section says "changed since" as before.
-- Display only: signing, voiding and the move guard never read it.
CREATE FUNCTION platform.signature_source_past_moves(t uuid, e uuid, source jsonb, scope text, entity text, record_key uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE printed bigint := (source #>> '{queries,0,rows,0,revision}')::bigint; stored bigint; states text[]; moved bigint; BEGIN
  stored := platform.document_record_revision(t, e, platform.document_storage(t, e), entity, scope, record_key);
  IF printed IS NULL OR stored IS NULL OR stored <= printed THEN RETURN source; END IF;
  -- The spelling the module writer stores (auditFieldId).
  SELECT array_agg(CASE WHEN length(name) <= 120 THEN regexp_replace(name, '[^A-Za-z0-9_.-]', '.', 'g')
      ELSE 'field.' || encode(sha256(convert_to(name, 'UTF8')), 'hex') END) INTO states
    FROM jsonb_array_elements(coalesce(platform.document_app(t, e)->'stateMachines', '[]'::jsonb)) m
    CROSS JOIN LATERAL (SELECT m #>> '{stateField,fieldId}' AS name) n
    WHERE m #>> '{entity,targetId}' = entity;
  SELECT count(DISTINCT d.revision) INTO moved FROM platform.trust_business_change_documents d
    WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, entity, record_key::text)
      AND d.revision > printed AND d.revision <= stored
      AND jsonb_array_length(d.changes) = 1 AND d.changes #>> '{0,fieldId}' = ANY (states);
  IF moved IS DISTINCT FROM stored - printed THEN RETURN source; END IF;
  RETURN jsonb_set(source, '{queries,0,rows,0,revision}', to_jsonb(stored));
END $$;
REVOKE ALL ON FUNCTION platform.signature_source_past_moves(uuid,uuid,jsonb,text,text,uuid) FROM PUBLIC;

-- 0138's reader, with one change: changed_since looks past moves.
CREATE OR REPLACE FUNCTION platform.signature_record_lines(co uuid,entity text,record_key uuid)
RETURNS TABLE(field_id text,definition_id text,status text,pointer_revision bigint,version_id uuid,file_name text,changed_since boolean,
  outcomes jsonb,can_download boolean,can_void boolean,consent_digest text,consent_revision integer,release_id uuid,fence bigint,
  invitation_live boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT o.field_id,o.definition_id,o.status,o.pointer_revision,o.version_id,v.file_name,
    NOT coalesce(platform.document_generated_allowed(
      platform.signature_source_past_moves(o.tenant_id,o.environment_id,v.generated_source,co::text,entity,record_key),v.release_id,co::text,entity,record_key,true),false),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('outcomeId',x.outcome_id,'kind',x.kind,'displayName',x.display_name,
      'occurredAt',platform.signature_time_text(x.occurred_at),'pointerRevision',x.pointer_revision,'versionId',x.version_id,
      'receiptSha256',x.receipt_sha256,'receipt',platform.signature_b64u(x.receipt),'voids',x.voids,'reason',x.reason,
      'seals',platform.signature_outcome_seals(x.outcome_id)) ORDER BY x.occurred_at,x.outcome_id),'[]')
      FROM platform.signature_outcomes x WHERE x.obligation_id=o.obligation_id),
    platform.document_granted(co::text,'northstar.documents:permission.download','northstar.documents:resource.attachments'),
    platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments'),
    o.consent_digest,c.revision,o.release_id,o.fence,
    coalesce(EXISTS(SELECT FROM platform.active_release_pointers p
      JOIN platform.contact_grants g ON g.grant_id=platform.signature_live_grant(o,clock.at)
      JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.account_id)
      JOIN platform.signature_recipient_peek(o.tenant_id,o.environment_id,o.company_id,o.definition_id,o.record_id) r
        ON (r.contact_type,r.contact_id)=(a.contact_type,a.contact_id)
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(o.tenant_id,o.environment_id,o.release_id,o.fence)),false)
    FROM platform.document_identity() i
    CROSS JOIN (SELECT platform.staff_observed_time() AS at) clock
    JOIN platform.signature_obligations o USING(tenant_id,environment_id)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.version_id)=(o.tenant_id,o.environment_id,o.version_id)
    JOIN platform.consent_text_revisions c ON (c.tenant_id,c.environment_id,c.consent_digest)=(o.tenant_id,o.environment_id,o.consent_digest)
    WHERE (o.company_id,o.entity_id,o.record_id)=(co,entity,record_key)
      AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      AND platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
    ORDER BY o.field_id
$$;
