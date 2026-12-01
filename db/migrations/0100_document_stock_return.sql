-- The consumed grant identifies the whole posting. A different return document,
-- operation, revision or idempotency key still competes for this original.
CREATE UNIQUE INDEX inventory_full_return_source ON platform.inventory_document_grants
  (tenant_id,environment_id,company_id,((reviewed->>'originalTransaction')::uuid))
  WHERE consumed_at IS NOT NULL AND reviewed ? 'originalTransaction';

ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT inventory_movement_facts_effect_check;
ALTER TABLE platform.inventory_movement_facts ADD CONSTRAINT inventory_movement_facts_effect_check CHECK (
  (effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0) OR
  (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0));
ALTER TABLE platform.inventory_movement_facts ADD FOREIGN KEY (tenant_id,environment_id,company_id,reversal_of_movement_id)
  REFERENCES platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id);

CREATE FUNCTION north_star_internal.inventory_stock_plan(t uuid,e uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb FROM platform.tenant_release_projection_links projection
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
    WHERE (projection.tenant_id,projection.environment_id,projection.release_id)=(t,e,r)
    AND projection.projection_family_id='northstar.compiler:projection-family.storage-target'
    AND convert_from(blob.canonical_bytes,'UTF8')::jsonb ? 'documentStock'
$$;

-- Private: only a fully committed issue with its complete physical rows, receipt
-- and frozen facts supplies a basis. Use its own release to interpret its rows.
CREATE FUNCTION north_star_internal.inventory_issue_basis(t uuid,e uuid,c uuid,op text,entity text,record uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.inventory_document_grants; facts jsonb; receipt jsonb; BEGIN
  SELECT g.* INTO a FROM platform.inventory_document_grants g WHERE
    (g.tenant_id,g.environment_id,g.company_id,g.operation_id,g.source_entity_id,g.source_record_id)=(t,e,c,op,entity,record)
    AND g.consumed_at IS NOT NULL AND NOT g.reviewed ? 'originalTransaction';
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT s.mutation_result INTO receipt FROM platform.semantic_operation_receipts s WHERE
    (s.tenant_id,s.environment_id,s.invocation_id,s.action_id)=(t,e,a.invocation_id,a.operation_id) LIMIT 1;
  SELECT jsonb_agg(to_jsonb(m) ORDER BY m.movement_id) INTO facts FROM platform.inventory_movement_facts m WHERE
    (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision)=
    (t,e,c,a.transaction_id,op,entity,record,a.source_revision)
    AND m.effect='issue' AND m.disposition='quantityOnly' AND m.cost_object_record_id IS NOT NULL;
  IF facts IS NULL OR receipt IS NULL OR receipt->>'transactionId' IS DISTINCT FROM a.transaction_id::text
    OR jsonb_array_length(facts)<>jsonb_array_length(receipt->'movements')
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) f WHERE NOT EXISTS (
      SELECT FROM jsonb_array_elements(receipt->'movements') m WHERE m->>'movementId'=f->>'movement_id'))
    OR NOT north_star_internal.inventory_reviewed_movements(a,a.transaction_id,facts) THEN RETURN NULL; END IF;
  RETURN facts; END $$;

-- Called during discovery and again under the stock and source locks. Resolve
-- the issue operation and all required read grants from the current program.
CREATE FUNCTION north_star_internal.inventory_return_basis(op text,c uuid,record uuid,return_record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb; route jsonb; issue jsonb; basis jsonb; BEGIN
  SELECT north_star_internal.inventory_stock_plan(t,e,release_id) INTO plan FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=op
    AND v#>>'{block,effect}'='return';
  SELECT v INTO issue FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE v->>'operationId'=route#>>'{block,issueOperation}' AND v#>>'{block,effect}'='issue';
  IF issue IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  basis:=north_star_internal.inventory_issue_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record);
  -- The locked re-read authorizes replay of this return, and withholds a second
  -- return document. The unique source index also protects direct writes.
  IF EXISTS (SELECT FROM platform.inventory_document_grants prior WHERE
    (prior.tenant_id,prior.environment_id,prior.company_id)=(t,e,c) AND prior.consumed_at IS NOT NULL
    AND prior.reviewed ? 'originalTransaction' AND (prior.reviewed->>'originalTransaction')::uuid=(basis#>>'{0,transaction_id}')::uuid
    AND (prior.source_entity_id,prior.source_record_id) IS DISTINCT FROM (route#>>'{block,header,entity}',return_record))
    THEN RETURN NULL; END IF;
  RETURN basis; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; matched bigint; stored bigint;
  effect text; role_option text; reversal_column text; basis jsonb; ns text; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  effect:=route#>>'{block,effect}';
  IF effect IS NULL OR (effect='return')<>(a.reviewed ? 'originalTransaction') THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent
    WHERE ent ? 'factStorage' AND CASE WHEN plan#>'{documentStock,members}' IS NULL
      THEN split_part(ent->>'entityId',':',2)='entity.inventory_movement'
      ELSE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}' END;
  ns:=split_part(movement->>'entityId',':',1);
  cols:=movement#>'{factStorage,fieldColumns}';
  -- v1 catalogs predate the explicit member map. Their canonical pins are fixed.
  SELECT o INTO STRICT role_option FROM jsonb_array_elements(movement->'columns') col
    CROSS JOIN LATERAL jsonb_array_elements_text(col#>'{fieldContract,enumOptionIds}') o
    WHERE col->>'physicalName'=cols->>'postingRole' AND o=coalesce(plan#>>ARRAY['documentStock','members','movement',effect],
      ns||':option.inventory_posting_role_issue');
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=ns||':field.inventory_movement_reversal_of_movement_id';
  IF effect='return' THEN
    basis:=north_star_internal.inventory_issue_basis(a.tenant_id,a.environment_id,a.company_id,route#>>'{block,issueOperation}',
      (SELECT v#>>'{block,header,entity}' FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
        v->>'operationId'=route#>>'{block,issueOperation}'),(a.reviewed->>'originalRecord')::uuid);
    IF basis IS NULL OR jsonb_array_length(basis)<>jsonb_array_length(facts) OR EXISTS (
      SELECT FROM jsonb_to_recordset(basis) src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
        cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
      WHERE src.transaction_id IS DISTINCT FROM (a.reviewed->>'originalTransaction')::uuid OR NOT EXISTS (
        SELECT FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,
          location_id uuid,cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,
          effective_at timestamptz,recorded_at timestamptz)
        WHERE (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,
          x.base_unit_id,x.quantity_delta)=(src.movement_id,src.source_line_id,src.item_id,src.location_id,src.cost_object_entity_id,
          src.cost_object_record_id,src.base_unit_id,-src.quantity_delta)
        AND (x.effective_at,x.recorded_at,tx,x.source_line_id,'return'::text COLLATE "C",x.movement_id)>
          (src.effective_at,src.recorded_at,src.transaction_id,src.source_line_id,'issue'::text COLLATE "C",src.movement_id)))
      THEN RETURN false; END IF; END IF;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8 AND m.%I::uuid IS NOT DISTINCT FROM x.reversal_of_movement_id
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric * $9
      AND x.reversal_of_movement_id::text IS NOT DISTINCT FROM (l->>''originalMovementId'')
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,role_option,(CASE WHEN effect='return' THEN 1 ELSE -1 END);
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $$;

CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid,inv uuid,tx uuid,facts jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(inventory_document_grants.tenant_id,inventory_document_grants.environment_id,inventory_document_grants.release_id,inventory_document_grants.fence))
    AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF NOT north_star_internal.inventory_reviewed_movements(a,tx,facts) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,'quantityOnly',x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    WHERE x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL; END $$;

-- Return a comparison only. Every projected column is checked on the fresh and
-- replay paths, including the full set (no omitted or additional movement).
CREATE OR REPLACE FUNCTION platform.inventory_document_matches(inv uuid, tx uuid, r uuid, f bigint, op text,c uuid,entity text,
  record uuid,revision bigint,digest text,facts jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE
    (a.tenant_id,a.environment_id,a.principal_id,a.invocation_id,a.transaction_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,inv,tx,r,f,op,c,entity,record,revision,digest)
    AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(a.tenant_id,a.environment_id,a.release_id,a.fence))
    AND north_star_internal.inventory_reviewed_movements(a,tx,facts)
    AND jsonb_array_length(facts)>0
    AND (SELECT count(*) FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,c,tx))=jsonb_array_length(facts)
    AND NOT EXISTS (SELECT FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz,business_day date) WHERE NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,
        m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision,m.version,m.effect,m.disposition,m.movement_id,
        m.source_line_entity_id,m.source_line_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.location_id,
        m.base_unit_id,m.quantity_delta,m.effective_at,m.recorded_at,m.business_day)=
        (a.tenant_id,a.environment_id,c,tx,op,entity,record,revision,1,CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,'quantityOnly',x.movement_id,x.source_line_entity_id,
        x.source_line_id,x.cost_object_entity_id,x.cost_object_record_id,x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,
        x.effective_at,x.recorded_at,x.business_day) AND m.reversal_of_movement_id IS NOT DISTINCT FROM x.reversal_of_movement_id AND m.basis_digest IS NULL)))
$$;

REVOKE ALL ON FUNCTION north_star_internal.inventory_stock_plan(uuid,uuid,uuid),
  north_star_internal.inventory_issue_basis(uuid,uuid,uuid,text,text,uuid),
  north_star_internal.inventory_return_basis(text,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_return_basis(text,uuid,uuid,uuid) TO north_star_module_runtime;
