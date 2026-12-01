-- A consumed approval is the immutable posting header. The terminal source key
-- is independent of the operation, release, request, revision and line set.
ALTER TABLE platform.semantic_operation_receipts DROP CONSTRAINT semantic_operation_receipts_input_digest_version;
ALTER TABLE platform.semantic_operation_receipts ADD CONSTRAINT semantic_operation_receipts_input_digest_version
  CHECK (input_digest_version IN (1, 2, 3, 4, 5, 6, 7));

CREATE TABLE platform.inventory_document_grants (
  grant_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  principal_id uuid NOT NULL, human_id uuid NOT NULL, release_id uuid NOT NULL, fence bigint NOT NULL,
  operation_id text NOT NULL, source_entity_id text NOT NULL, source_record_id uuid NOT NULL,
  source_revision bigint NOT NULL CHECK (source_revision > 0),
  line_digest text NOT NULL CHECK (line_digest ~ '^[0-9a-f]{64}$'),
  reviewed jsonb NOT NULL CHECK (jsonb_typeof(reviewed->'lines')='array'),
  channel text NOT NULL, attested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  invocation_id uuid UNIQUE, transaction_id uuid, consumed_at timestamptz,
  CHECK ((invocation_id IS NULL) = (consumed_at IS NULL) AND (transaction_id IS NULL) = (consumed_at IS NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE UNIQUE INDEX inventory_document_terminal_source ON platform.inventory_document_grants
  (tenant_id,environment_id,company_id,source_entity_id,source_record_id) WHERE consumed_at IS NOT NULL;
CREATE TABLE platform.inventory_movement_facts (
  version smallint NOT NULL DEFAULT 1 CHECK (version=1),
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, movement_id uuid NOT NULL,
  transaction_id uuid NOT NULL, operation_id text NOT NULL, source_entity_id text NOT NULL, source_record_id uuid NOT NULL,
  source_line_entity_id text NOT NULL, source_line_id uuid NOT NULL, source_revision bigint NOT NULL,
  effect text NOT NULL CHECK (effect='issue'), disposition text NOT NULL CHECK (disposition='quantityOnly'),
  cost_object_entity_id text, cost_object_record_id uuid,
  item_id uuid NOT NULL, location_id uuid NOT NULL, base_unit_id text NOT NULL, quantity_delta numeric(38,18) NOT NULL,
  effective_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL, business_day date NOT NULL,
  reversal_of_movement_id uuid, basis_digest text,
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id),
  UNIQUE (tenant_id,environment_id,company_id,transaction_id,source_line_id),
  CHECK ((cost_object_entity_id IS NULL) = (cost_object_record_id IS NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
ALTER TABLE platform.inventory_document_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.inventory_document_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.inventory_movement_facts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.inventory_movement_facts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.inventory_document_grants,platform.inventory_movement_facts FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE FUNCTION north_star_internal.inventory_document_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME='inventory_document_grants' AND TG_OP='UPDATE' THEN
    IF OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND
       (to_jsonb(NEW)-'invocation_id'-'transaction_id'-'consumed_at')=(to_jsonb(OLD)-'invocation_id'-'transaction_id'-'consumed_at')
       THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'inventory.documentImmutable'; END $$;
CREATE TRIGGER inventory_grant_immutable BEFORE UPDATE OR DELETE ON platform.inventory_document_grants
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER inventory_grant_no_truncate BEFORE TRUNCATE ON platform.inventory_document_grants
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER inventory_fact_immutable BEFORE UPDATE OR DELETE ON platform.inventory_movement_facts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER inventory_fact_no_truncate BEFORE TRUNCATE ON platform.inventory_movement_facts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

CREATE FUNCTION platform.inventory_attest_document(g uuid,t uuid,e uuid,p uuid,h uuid,r uuid,f bigint,op text,
  c uuid,entity text,record uuid,revision bigint,digest text,ch text,image jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
    operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed)
    VALUES(g,t,e,p,h,r,f,op,c,entity,record,revision,digest,ch,image) ON CONFLICT(grant_id) DO NOTHING
$$;

-- A natural replay can encounter its already spent grant. Only a fresh source
-- takes the grant row lock. Stock identities and the request key are held.
CREATE FUNCTION platform.inventory_lock_document_grant(g uuid,r uuid,f bigint,op text,c uuid,entity text,
  record uuid,revision bigint,digest text,ch text,h uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM FROM platform.inventory_document_grants a WHERE
    (a.grant_id,a.tenant_id,a.environment_id,a.principal_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest,a.channel,a.human_id)=
    (g,north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,r,f,op,c,entity,record,revision,digest,ch,h);
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_document_grants spent WHERE
    (spent.tenant_id,spent.environment_id,spent.company_id,spent.source_entity_id,spent.source_record_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record) AND spent.consumed_at IS NOT NULL)
  THEN PERFORM FROM platform.inventory_document_grants a WHERE a.grant_id=g FOR UPDATE; END IF; END $$;

CREATE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE movement jsonb; cols jsonb; matched bigint; stored bigint; role_option text; BEGIN
  -- Match each caller-supplied fact to BOTH the issuer's reviewed source line
  -- and its actual append-only stock row, resolved from this release's plan.
  SELECT entity INTO STRICT movement FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
    CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes,'UTF8')::jsonb->'entities') entity
    JOIN platform.active_release_pointers p ON (p.tenant_id,p.environment_id,p.release_id,p.fence)=(a.tenant_id,a.environment_id,a.release_id,a.fence)
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(a.tenant_id,a.environment_id,a.release_id)
    AND projection.projection_family_id='northstar.compiler:projection-family.storage-target' AND entity ? 'factStorage';
  cols := movement#>'{factStorage,fieldColumns}';
  SELECT o INTO STRICT role_option FROM jsonb_array_elements(movement->'columns') col
    CROSS JOIN LATERAL jsonb_array_elements_text(col#>'{fieldContract,enumOptionIds}') o
    WHERE col->>'physicalName'=cols->>'postingRole' AND right(o,6)='_issue';
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND x.quantity_delta=-(l->>''quantity'')::numeric AND x.quantity_delta<0
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole')
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,role_option;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $$;

CREATE FUNCTION platform.inventory_finish_document(g uuid,inv uuid,tx uuid,facts jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF NOT north_star_internal.inventory_reviewed_movements(a,tx,facts) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,'issue','quantityOnly',x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day
    FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    WHERE x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL AND x.quantity_delta<0; END $$;

-- Return a comparison only. Every projected column is checked on the fresh and
-- replay paths, including the full set (no omitted or additional movement).
CREATE FUNCTION platform.inventory_document_matches(inv uuid, tx uuid, r uuid, f bigint, op text,c uuid,entity text,
  record uuid,revision bigint,digest text,facts jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE
    (a.tenant_id,a.environment_id,a.principal_id,a.invocation_id,a.transaction_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,inv,tx,r,f,op,c,entity,record,revision,digest)
    AND north_star_internal.inventory_reviewed_movements(a,tx,facts)
    AND jsonb_array_length(facts)>0
    AND (SELECT count(*) FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,c,tx))=jsonb_array_length(facts)
    AND NOT EXISTS (SELECT FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_entity_id text,source_line_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz,business_day date) WHERE NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,
        m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision,m.version,m.effect,m.disposition,m.movement_id,
        m.source_line_entity_id,m.source_line_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.location_id,
        m.base_unit_id,m.quantity_delta,m.effective_at,m.recorded_at,m.business_day)=
        (a.tenant_id,a.environment_id,c,tx,op,entity,record,revision,1,'issue','quantityOnly',x.movement_id,x.source_line_entity_id,
        x.source_line_id,x.cost_object_entity_id,x.cost_object_record_id,x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,
        x.effective_at,x.recorded_at,x.business_day) AND m.reversal_of_movement_id IS NULL AND m.basis_digest IS NULL)))
$$;

CREATE FUNCTION north_star_internal.inventory_document_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.semantic_operation_receipts s
    JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    JOIN platform.trust_business_change_documents d USING (tenant_id,environment_id,invocation_id)
    WHERE (s.tenant_id,s.environment_id,s.invocation_id,s.action_id,s.principal_id,s.release_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.invocation_id,NEW.operation_id,NEW.principal_id,NEW.release_id)
    AND s.input_digest_version=7 AND s.mutation_result->>'transactionId'=NEW.transaction_id::text
    AND i.action_id=NEW.operation_id AND i.outcome='SUCCEEDED' AND i.execution_principal_id=NEW.principal_id
    AND i.channel=NEW.channel AND NEW.human_id=coalesce(i.approving_human_id,
      CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
    AND d.record_type=NEW.source_entity_id AND d.record_id=NEW.source_record_id::text AND d.revision=NEW.source_revision+1
    AND EXISTS (SELECT FROM platform.record_creation_occurrences o JOIN platform.record_creation_batches b
      USING (tenant_id,environment_id,writer_xid,request_id,action_id) WHERE
      (o.tenant_id,o.environment_id,o.company_id,o.action_id,o.record_type,o.record_id,o.kind,b.outbox_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.operation_id,NEW.source_entity_id,NEW.source_record_id,'transitioned',s.outbox_id))
    AND jsonb_array_length(s.mutation_result->'movements')>0
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(s.mutation_result->'movements') v WHERE NOT EXISTS
      (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.movement_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id,(v->>'movementId')::uuid))))
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER inventory_document_receipt AFTER UPDATE ON platform.inventory_document_grants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.inventory_document_receipt();

REVOKE ALL ON FUNCTION north_star_internal.inventory_reviewed_movements(platform.inventory_document_grants,uuid,jsonb),
  north_star_internal.inventory_document_immutable(),north_star_internal.inventory_document_receipt(),
  platform.inventory_attest_document(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,text,jsonb),
  platform.inventory_lock_document_grant(uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,text,uuid),
  platform.inventory_finish_document(uuid,uuid,uuid,jsonb),
  platform.inventory_document_matches(uuid,uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.inventory_attest_document(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,text,jsonb)
  TO north_star_approval_issuer;
GRANT EXECUTE ON FUNCTION platform.inventory_lock_document_grant(uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,text,uuid),
  platform.inventory_finish_document(uuid,uuid,uuid,jsonb),
  platform.inventory_document_matches(uuid,uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,jsonb) TO north_star_runtime;
