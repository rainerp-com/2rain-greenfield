-- CHANGE-FILL-3. The closed demonstration's approved rows. Never a queue,
-- a way of finding a person's work or a writer of business records. The
-- confirmation issuer (0213) alone binds the ordered selection and terms.
-- The bearer secret is never stored here. Its one-way FK cannot authorize
-- a turn. The existing confirmation sweep erases this short-lived state.
CREATE TABLE platform.older_fill_runs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  owner_principal_id uuid NOT NULL, company_id uuid NOT NULL,
  grant_ref bytea NOT NULL UNIQUE REFERENCES platform.confirmation_grants(token_digest) ON DELETE CASCADE,
  approved text NOT NULL CHECK (approved ~ '^[0-9a-f]{64}$'),
  terms text NOT NULL CHECK (terms ~ '^[0-9a-f]{64}$'),
  pointer_id uuid NOT NULL, release_id uuid NOT NULL,
  release_hash text NOT NULL, fence bigint NOT NULL, epoch text NOT NULL,
  list_id text NOT NULL, list_permission text NOT NULL, list_resource text NOT NULL,
  action_id text NOT NULL, edit_permission text NOT NULL, edit_resource text NOT NULL,
  entity_id text NOT NULL, field_id text NOT NULL, answer_hash text NOT NULL,
  source_table name NOT NULL, source_column name NOT NULL,
  total integer NOT NULL CHECK (total > 0),
  applied integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0, active_xid xid8,
  CHECK (applied >= 0 AND skipped >= 0 AND applied + skipped <= total),
  PRIMARY KEY (tenant_id, environment_id, run_id),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);
CREATE TABLE platform.older_fill_rows (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, run_id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal > 0), record_id uuid NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0), child_key uuid NOT NULL,
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','skipped','applied')),
  invocation_id uuid,
  CHECK ((state = 'applied') = (invocation_id IS NOT NULL)),
  PRIMARY KEY (tenant_id, environment_id, run_id, ordinal),
  UNIQUE (tenant_id, environment_id, run_id, record_id),
  UNIQUE (tenant_id, environment_id, child_key),
  UNIQUE (tenant_id, environment_id, invocation_id),
  FOREIGN KEY (tenant_id, environment_id, invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id, environment_id, invocation_id),
  FOREIGN KEY (tenant_id, environment_id, run_id)
    REFERENCES platform.older_fill_runs (tenant_id, environment_id, run_id) ON DELETE CASCADE
);
ALTER TABLE platform.older_fill_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.older_fill_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.older_fill_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.older_fill_rows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.older_fill_runs, platform.older_fill_rows FROM PUBLIC,
  north_star_runtime, north_star_workflow_worker, north_star_approval_issuer, north_star_module_runtime;
-- The approval's sweep removes all the digests together. These temporary
-- references hold no record against erasure. A missing record stops work.
SELECT north_star_internal.erasing_answer('older_fill_runs',NULL,false,
  'one temporary approval and the released identifiers it names, without labels or answers',
  '','approved terms answer_hash','','grant_ref release_hash epoch list_id list_permission list_resource action_id edit_permission edit_resource entity_id field_id');
SELECT north_star_internal.erasing_answer('older_fill_rows',NULL,false,
  'temporary record references and whether an ordinary edit happened, without values',
  '','input_digest','','state');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF owner_principal_id ON platform.older_fill_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('owner_principal_id');

-- The only delete is the cascade from the approval, never a customer's
-- records or their ordinary receipts. No pending take can be committed
-- without its mark, even by issuing the runtime functions directly.
CREATE FUNCTION north_star_internal.older_fill_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='DELETE' AND pg_trigger_depth()>1 THEN RETURN OLD; END IF;
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='older_fill_runs' THEN
      IF to_jsonb(OLD)-ARRAY['active_xid','applied','skipped'] = to_jsonb(NEW)-ARRAY['active_xid','applied','skipped']
       AND NEW.applied>=OLD.applied AND NEW.skipped>=OLD.skipped
       AND NEW.applied+NEW.skipped<=OLD.applied+OLD.skipped+1 THEN RETURN NEW; END IF; END IF;
    IF TG_TABLE_NAME='older_fill_rows' THEN
      IF to_jsonb(OLD)-ARRAY['state','invocation_id'] = to_jsonb(NEW)-ARRAY['state','invocation_id']
         AND OLD.state='waiting' AND NEW.state IN ('applied','skipped') THEN RETURN NEW; END IF; END IF; END IF;
  RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_kept() FROM PUBLIC;
CREATE TRIGGER fill_kept BEFORE UPDATE OR DELETE ON platform.older_fill_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.older_fill_kept();
CREATE TRIGGER fill_rows_kept BEFORE UPDATE OR DELETE ON platform.older_fill_rows
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.older_fill_kept();
CREATE TRIGGER fill_not_truncated BEFORE TRUNCATE ON platform.older_fill_runs
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.older_fill_kept();
CREATE TRIGGER fill_rows_not_truncated BEFORE TRUNCATE ON platform.older_fill_rows
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.older_fill_kept();

CREATE FUNCTION north_star_internal.older_fill_marked() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.older_fill_runs j WHERE
    (j.tenant_id,j.environment_id,j.run_id)=(NEW.tenant_id,NEW.environment_id,NEW.run_id) AND j.active_xid IS NOT NULL)
    THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_marked() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER fill_marked AFTER UPDATE ON platform.older_fill_runs
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.active_xid IS NOT NULL)
  EXECUTE FUNCTION north_star_internal.older_fill_marked();

-- The service is composed only for a local demonstration with no staff
-- session. A session-bound confirmation cannot be used without its session.
CREATE FUNCTION north_star_internal.older_fill_authorized(j platform.older_fill_runs, secret bytea) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid:=north_star_internal.agent_caller(j.company_id); BEGIN
  PERFORM north_star_internal.agent_may_lock();
  IF actor IS NULL OR actor IS DISTINCT FROM j.owner_principal_id
     OR (j.tenant_id,j.environment_id) IS DISTINCT FROM
       (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     OR j.grant_ref IS DISTINCT FROM sha256(secret) OR octet_length(secret)<>32
     OR platform.hold_business_write_fence(j.pointer_id,j.release_id,j.fence) IS NOT TRUE
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  IF j.epoch IS DISTINCT FROM ('northstar.current-policy/'||platform.lock_current_policy_epoch(j.tenant_id,j.environment_id))
     OR NOT EXISTS (SELECT FROM platform.confirmation_grant_read(j.grant_ref,j.tenant_id,j.environment_id,actor,NULL) g
       WHERE (g.operation_id,g.target_record_id,g.single_use_id,g.input_digest,g.release_id,g.release_content_hash,g.fence)=
        ('northstar.runtime:approval.older_fill_v1',j.run_id::text,j.run_id,j.approved,j.release_id,j.release_hash,j.fence)
         AND g.expected_revision IS NULL AND g.reviewed_input IS NULL)
     OR NOT EXISTS (SELECT FROM north_star_internal.standing_live_grants(j.tenant_id,j.environment_id,actor,j.company_id,j.list_permission,j.list_resource))
     OR NOT EXISTS (SELECT FROM north_star_internal.standing_live_grants(j.tenant_id,j.environment_id,actor,j.company_id,j.edit_permission,j.edit_resource))
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_authorized(platform.older_fill_runs,bytea) FROM PUBLIC;

-- Confirm only the issuer's exact compact arrays of strings. The header
-- binds the operation marker, run/start key, company, pointer, epoch, list
-- and edit with their permission and resource, type and field, hashes of
-- answer, scope and review. Each ordered row binds ID, revision, child key
-- and ordinary input digest. The server never supplies a table or column.
CREATE FUNCTION platform.older_fill_start(secret bytea,h text[],selection text[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  j platform.older_fill_runs; storage jsonb; entity jsonb; col jsonb; n integer:=array_length(selection,1);
  g record; BEGIN
  IF array_dims(h) IS DISTINCT FROM '[1:16]' OR h[1] IS DISTINCT FROM 'northstar.runtime:approval.older_fill_v1'
     OR n IS NULL OR array_dims(selection) IS DISTINCT FROM ('[1:'||n||'][1:4]')
     OR array_position(h,NULL) IS NOT NULL OR octet_length(secret) IS DISTINCT FROM 32
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  j.tenant_id:=t; j.environment_id:=e; j.run_id:=h[2]::uuid; j.company_id:=h[3]::uuid;
  j.pointer_id:=h[4]::uuid; j.epoch:=h[5]; j.list_id:=h[6]; j.list_permission:=h[7]; j.list_resource:=h[8];
  j.action_id:=h[9]; j.edit_permission:=h[10]; j.edit_resource:=h[11]; j.entity_id:=h[12];
  j.field_id:=h[13]; j.answer_hash:=h[14]; j.terms:=h[15]; j.total:=n; j.applied:=0; j.skipped:=0;
  j.owner_principal_id:=north_star_internal.agent_caller(j.company_id); j.grant_ref:=sha256(secret);
  j.approved:=encode(sha256(convert_to('['||array_to_json(h)::text||','||array_to_json(selection)::text||']','UTF8')),'hex');
  SELECT * INTO g FROM platform.confirmation_grant_read(j.grant_ref,t,e,j.owner_principal_id,NULL);
  IF g.input_digest IS DISTINCT FROM j.approved OR g.operation_id IS DISTINCT FROM h[1] OR g.single_use_id IS DISTINCT FROM j.run_id
     OR NOT EXISTS (SELECT FROM platform.tenant_releases x
       WHERE (x.tenant_id,x.environment_id,x.release_id,x.content_hash)=(t,e,g.release_id,g.release_content_hash))
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  j.release_id:=g.release_id; j.release_hash:=g.release_content_hash; j.fence:=g.fence;
  PERFORM north_star_internal.older_fill_authorized(j,secret);

  -- Resolve once from this immutable release under its fence. Only the
  -- dedicated, owned text storage emitted by the compiler is understood.
  storage:=north_star_internal.erasing_storage(t,e,j.release_id);
  SELECT x INTO STRICT entity FROM jsonb_array_elements(storage->'entities') x WHERE x->>'entityId'=j.entity_id;
  SELECT x INTO STRICT col FROM jsonb_array_elements(entity->'columns') x WHERE x->>'canonicalFieldId'=j.field_id;
  IF (storage @> '{"kind":"storageTargetPayload","providerAbi":{"managedSchema":"north_star_module","runtimeRole":"north_star_module_runtime"}}'
     AND entity @> '{"lifecycle":"active","storageClass":"dedicatedTable",
       "recordIdentity":{"column":"record_id","postgresqlType":"uuid"},
       "legalEntity":{"column":"legal_entity_id","postgresqlType":"uuid","familyClassification":"entityOwned","nullable":false,"immutableAfterCreate":true},
       "optimisticRevision":{"column":"revision","postgresqlType":"bigint"},
       "archive":{"archivedAtColumn":"archived_at","representation":"nullableTimestamp"}}'
     AND entity->'scopeKeyColumns'='["tenant_id","environment_id"]'::jsonb
     AND col @> '{"nullable":true,"fieldContract":{"fieldKind":"textFieldType","writable":true}}'
     AND col->>'postgresqlType' ~ '^varchar\([1-9][0-9]*\)$'
     AND EXISTS (SELECT FROM jsonb_array_elements(entity->'asksNew') a
       WHERE a->>'id'=j.field_id AND a->>'physicalName'=col->>'physicalName' AND a->>'whenEdited'='true')
     AND octet_length(entity->>'physicalTableName') BETWEEN 1 AND 63
     AND octet_length(col->>'physicalName') BETWEEN 1 AND 63) IS NOT TRUE
    THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  j.source_table:=north_star_internal.outside_stored(storage,j.entity_id,NULL);
  j.source_column:=north_star_internal.outside_stored(storage,j.entity_id,j.field_id);
  INSERT INTO platform.older_fill_runs SELECT j.* ON CONFLICT (tenant_id,environment_id,run_id) DO NOTHING;
  IF NOT FOUND THEN
    IF EXISTS (SELECT FROM platform.older_fill_runs r
      WHERE (r.tenant_id,r.environment_id,r.run_id,r.grant_ref,r.approved)=(t,e,j.run_id,j.grant_ref,j.approved))
      THEN RETURN; END IF;
    RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO platform.older_fill_rows(tenant_id,environment_id,run_id,ordinal,record_id,revision,child_key,input_digest)
    SELECT t,e,j.run_id,i,selection[i][1]::uuid,selection[i][2]::bigint,selection[i][3]::uuid,selection[i][4]
      FROM generate_series(1,n) i; END $$;
REVOKE ALL ON FUNCTION platform.older_fill_start(bytea,text[],text[]) FROM PUBLIC;

-- Admission order matches the ordinary writer. Check authority again
-- after waiting on a competing turn, including the original expiry.
CREATE FUNCTION north_star_internal.older_fill_locked(secret bytea,job uuid,scope_hash text)
RETURNS platform.older_fill_runs LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.older_fill_runs; BEGIN
  SELECT * INTO j FROM platform.older_fill_runs r
    WHERE (r.tenant_id,r.environment_id,r.run_id,r.grant_ref,r.terms)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,sha256(secret),scope_hash);
  IF NOT FOUND THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  PERFORM north_star_internal.older_fill_authorized(j,secret);
  SELECT * INTO j FROM platform.older_fill_runs r
    WHERE (r.tenant_id,r.environment_id,r.run_id,r.grant_ref,r.terms)=
      (j.tenant_id,j.environment_id,job,j.grant_ref,scope_hash) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  PERFORM north_star_internal.older_fill_authorized(j,secret);
  RETURN j; END $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_locked(bytea,uuid,text) FROM PUBLIC;

CREATE FUNCTION north_star_internal.older_fill_progress(j platform.older_fill_runs) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('applied',j.applied,'skipped',j.skipped,'total',j.total) $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_progress(platform.older_fill_runs) FROM PUBLIC;

-- A runtime receipt alone names no company. Read the locked company row
-- on both sides of the write. Missing rows and unknown storage stop here.
-- ECMAScript trim includes Unicode whitespace and the byte order mark.
CREATE FUNCTION north_star_internal.older_fill_actual(j platform.older_fill_runs,s platform.older_fill_rows,
  OUT rev bigint,OUT archived boolean,OUT blank boolean,OUT same boolean)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE present text; BEGIN
  EXECUTE format('SELECT x.revision,x.archived_at IS NOT NULL,x.%I::text FROM north_star_module.%I x
                   WHERE (x.tenant_id,x.environment_id,x.legal_entity_id,x.record_id)=($1,$2,$3,$4) FOR UPDATE',
                 j.source_column,j.source_table) INTO rev,archived,present
    USING j.tenant_id,j.environment_id,j.company_id,s.record_id;
  IF rev IS NULL OR rev<s.revision THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  blank:=present IS NULL OR btrim(present,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')='';
  same:=NOT blank AND encode(sha256(convert_to(present,'UTF8')),'hex')=j.answer_hash; END $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_actual(platform.older_fill_runs,platform.older_fill_rows) FROM PUBLIC;

CREATE FUNCTION north_star_internal.older_fill_commit(j platform.older_fill_runs) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.record_writer_attempts a
    WHERE (a.transaction_id,a.mode,a.tenant_id,a.environment_id,a.principal_id)=
      (pg_current_xact_id(),'commit',j.tenant_id,j.environment_id,j.owner_principal_id)) $$;
REVOKE ALL ON FUNCTION north_star_internal.older_fill_commit(platform.older_fill_runs) FROM PUBLIC;

-- Zero is just a status read. Retrying a finished turn cannot accidentally
-- take its successor. Only positive evidence of a changed record can skip.
CREATE FUNCTION platform.older_fill_take(secret bytea,job uuid,scope_hash text,wanted integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.older_fill_runs:=north_star_internal.older_fill_locked(secret,job,scope_hash);
  s platform.older_fill_rows; at_row record; BEGIN
  IF wanted BETWEEN 0 AND j.applied+j.skipped THEN RETURN north_star_internal.older_fill_progress(j); END IF;
  IF wanted IS DISTINCT FROM j.applied+j.skipped+1 OR j.active_xid IS NOT NULL
     OR NOT north_star_internal.older_fill_commit(j)
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO s FROM platform.older_fill_rows x WHERE
    (x.tenant_id,x.environment_id,x.run_id,x.ordinal,x.state)=(j.tenant_id,j.environment_id,j.run_id,wanted,'waiting') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO at_row FROM north_star_internal.older_fill_actual(j,s);
  PERFORM north_star_internal.older_fill_authorized(j,secret);
  IF at_row.rev<>s.revision OR at_row.archived OR NOT at_row.blank THEN
    UPDATE platform.older_fill_rows x SET state='skipped'
      WHERE (x.tenant_id,x.environment_id,x.run_id,x.ordinal)=(j.tenant_id,j.environment_id,j.run_id,wanted);
    UPDATE platform.older_fill_runs x SET skipped=x.skipped+1
      WHERE (x.tenant_id,x.environment_id,x.run_id)=(j.tenant_id,j.environment_id,j.run_id) RETURNING * INTO j;
    RETURN north_star_internal.older_fill_progress(j); END IF;
  UPDATE platform.older_fill_runs x SET active_xid=pg_current_xact_id()
    WHERE (x.tenant_id,x.environment_id,x.run_id)=(j.tenant_id,j.environment_id,j.run_id);
  RETURN jsonb_build_object('match',encode(sha256(convert_to(
    array_to_json(ARRAY[j.run_id::text,s.record_id::text,s.revision::text])::text,'UTF8')),'hex')); END $$;
REVOKE ALL ON FUNCTION platform.older_fill_take(bytea,uuid,text,integer) FROM PUBLIC;

-- The exact child result, invocation and change document must agree. The
-- document's writer_xid is assigned by a trigger, never by the caller.
CREATE FUNCTION platform.older_fill_mark(secret bytea,job uuid,scope_hash text,wanted integer,invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.older_fill_runs:=north_star_internal.older_fill_locked(secret,job,scope_hash);
  s platform.older_fill_rows; at_row record; BEGIN
  IF wanted IS DISTINCT FROM j.applied+j.skipped+1 OR j.active_xid IS DISTINCT FROM pg_current_xact_id()
     OR NOT north_star_internal.older_fill_commit(j)
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO s FROM platform.older_fill_rows x WHERE
    (x.tenant_id,x.environment_id,x.run_id,x.ordinal,x.state)=(j.tenant_id,j.environment_id,j.run_id,wanted,'waiting');
  IF NOT FOUND THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (
    SELECT FROM platform.semantic_operation_receipts r
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
    WHERE (r.tenant_id,r.environment_id,r.principal_id,r.release_id,r.release_content_hash,r.action_id,
           r.idempotency_key,r.input_digest,r.invocation_id)=
          (j.tenant_id,j.environment_id,j.owner_principal_id,j.release_id,j.release_hash,j.action_id,
           s.child_key,s.input_digest,invocation)
      AND (i.channel,i.outcome,i.policy_decision,i.execution_principal_kind,i.execution_principal_id)=
          ('UI','SUCCEEDED','ALLOW','HUMAN',j.owner_principal_id)
      AND (i.action_id,i.release_id,i.release_content_hash,i.correlation_id,i.change_document_id,i.domain_event_id,i.outbox_id)=
          (r.action_id,r.release_id,r.release_content_hash,r.correlation_id,r.change_document_id,r.domain_event_id,r.outbox_id)
      AND (d.action_id,d.release_id,d.release_content_hash,d.correlation_id,d.change_document_id,d.domain_event_id,d.outbox_id)=
          (r.action_id,r.release_id,r.release_content_hash,r.correlation_id,r.change_document_id,r.domain_event_id,r.outbox_id)
      AND (d.invocation_outcome,d.execution_principal_kind,d.execution_principal_id,d.request_id,d.writer_xid)=
          ('SUCCEEDED','HUMAN',j.owner_principal_id,i.request_id,pg_current_xact_id())
      AND (d.record_type,d.record_id,d.revision)=(j.entity_id,s.record_id::text,s.revision+1)
      AND r.mutation_result @> jsonb_build_object('recordId',s.record_id,'entityId',j.entity_id,'revision',s.revision+1,'archived',false)
      AND encode(sha256(convert_to(r.mutation_result->'values'->>j.field_id,'UTF8')),'hex')=j.answer_hash)
    THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  SELECT * INTO at_row FROM north_star_internal.older_fill_actual(j,s);
  IF at_row.rev IS DISTINCT FROM s.revision+1 OR at_row.archived OR at_row.same IS NOT TRUE
     THEN RAISE EXCEPTION 'olderFill.unavailable' USING ERRCODE='42501'; END IF;
  UPDATE platform.older_fill_rows x SET state='applied',invocation_id=invocation
    WHERE (x.tenant_id,x.environment_id,x.run_id,x.ordinal)=(j.tenant_id,j.environment_id,j.run_id,wanted);
  UPDATE platform.older_fill_runs x SET applied=x.applied+1,active_xid=NULL
    WHERE (x.tenant_id,x.environment_id,x.run_id)=(j.tenant_id,j.environment_id,j.run_id) RETURNING * INTO j;
  RETURN north_star_internal.older_fill_progress(j); END $$;
REVOKE ALL ON FUNCTION platform.older_fill_mark(bytea,uuid,text,integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.older_fill_start(bytea,text[],text[]),
  platform.older_fill_take(bytea,uuid,text,integer), platform.older_fill_mark(bytea,uuid,text,integer,uuid)
  TO north_star_runtime;
-- 0469: the login that answers a program writes neither of these tables.
SELECT north_star_internal.program_guard_tables();
