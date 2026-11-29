-- Book values belong to immutable cost evidence, beside the quantity movement.
CREATE UNIQUE INDEX inventory_one_movement_return ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,reversal_of_movement_id) WHERE reversal_of_movement_id IS NOT NULL;
CREATE INDEX inventory_item_book_order ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,item_id,effective_at,recorded_at) WHERE basis_digest IS NOT NULL;

CREATE FUNCTION north_star_internal.stock_rational(v jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_typeof(v)='object' AND v ?& ARRAY['n','d'] AND jsonb_typeof(v->'n')='string' AND jsonb_typeof(v->'d')='string'
    AND v->>'n' ~ '^(0|-?[1-9][0-9]*)$' AND v->>'d' ~ '^[1-9][0-9]*$'
    AND gcd((v->>'n')::numeric,(v->>'d')::numeric)=1
$$;
ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT inventory_movement_facts_disposition_check,
  ADD COLUMN unvalued_quantity_delta jsonb, ADD COLUMN coverage_reason text,
  ADD CHECK (disposition IN ('quantityOnly','complete','partial','unknown')),
  ADD CHECK ((disposition='quantityOnly')=(basis_digest IS NULL) AND (basis_digest IS NULL)=(unvalued_quantity_delta IS NULL)),
  ADD CHECK (basis_digest ~ '^[0-9a-f]{64}$' AND north_star_internal.stock_rational(unvalued_quantity_delta)),
  ADD CHECK ((disposition IN ('partial','unknown'))=(coverage_reason IS NOT NULL)),
  ADD CHECK (disposition<>'complete' OR unvalued_quantity_delta->>'n'='0');
CREATE TABLE platform.inventory_cost_components (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, movement_id uuid NOT NULL,
  currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'), minor_scale smallint NOT NULL CHECK(minor_scale BETWEEN 0 AND 6),
  minor_delta numeric NOT NULL CHECK(minor_delta=trunc(minor_delta) AND minor_delta::text ~ '^-?[0-9]+$'),
  covered_quantity_delta jsonb NOT NULL CHECK(north_star_internal.stock_rational(covered_quantity_delta)),
  unit_cost jsonb NOT NULL CHECK(north_star_internal.stock_rational(unit_cost)),
  value_delta jsonb NOT NULL CHECK(north_star_internal.stock_rational(value_delta)),
  PRIMARY KEY(tenant_id,environment_id,company_id,movement_id,currency),
  FOREIGN KEY(tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts
);
ALTER TABLE platform.inventory_cost_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.inventory_cost_components FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.inventory_cost_components FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER inventory_component_immutable BEFORE UPDATE OR DELETE ON platform.inventory_cost_components
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER inventory_component_no_truncate BEFORE TRUNCATE ON platform.inventory_cost_components
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();

-- The issuer attests two short hashes. At consumption the kernel supplies the
-- canonical figures preimage, which stays available to verify historical replays.
ALTER TABLE platform.inventory_document_grants ADD COLUMN book_plan text,
  ADD CHECK ((reviewed ? 'costDigest')=(reviewed ? 'figuresDigest')
    AND (NOT reviewed ? 'costDigest' OR (reviewed->>'costDigest' ~ '^[0-9a-f]{64}$' AND reviewed->>'figuresDigest' ~ '^[0-9a-f]{64}$'))
    AND ((reviewed ? 'costDigest' AND consumed_at IS NOT NULL)=(book_plan IS NOT NULL))
    AND (book_plan IS NULL OR encode(sha256(convert_to(book_plan,'UTF8')),'hex')=reviewed->>'figuresDigest'));
CREATE OR REPLACE FUNCTION north_star_internal.inventory_document_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME='inventory_document_grants' AND TG_OP='UPDATE' THEN
    IF OLD.consumed_at IS NULL AND NEW.consumed_at IS NOT NULL AND
       (to_jsonb(NEW)-'invocation_id'-'transaction_id'-'consumed_at'-'book_plan')=(to_jsonb(OLD)-'invocation_id'-'transaction_id'-'consumed_at'-'book_plan')
       THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'inventory.documentImmutable'; END $$;

CREATE FUNCTION north_star_internal.inventory_frozen_cost(m platform.inventory_movement_facts) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('disposition',m.disposition,'coverageReason',m.coverage_reason,'unvaluedQuantityDelta',m.unvalued_quantity_delta,
    'components',coalesce(jsonb_agg(jsonb_build_object('currency',c.currency,'minorScale',c.minor_scale,'minorDelta',c.minor_delta::text,
      'coveredQuantityDelta',c.covered_quantity_delta,'unitCost',c.unit_cost,'valueDelta',c.value_delta) ORDER BY c.currency COLLATE "C"),'[]'))
    FROM platform.inventory_cost_components c WHERE (c.tenant_id,c.environment_id,c.company_id,c.movement_id)=
      (m.tenant_id,m.environment_id,m.company_id,m.movement_id)
$$;
CREATE FUNCTION north_star_internal.inventory_cost_matches(a platform.inventory_document_grants,m platform.inventory_movement_facts) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.basis_digest IS NOT DISTINCT FROM (a.reviewed->>'costDigest') AND
    CASE WHEN m.disposition='quantityOnly' THEN a.book_plan IS NULL AND NOT EXISTS (
      SELECT FROM platform.inventory_cost_components c WHERE (c.tenant_id,c.environment_id,c.company_id,c.movement_id)=
      (m.tenant_id,m.environment_id,m.company_id,m.movement_id))
    ELSE a.book_plan::jsonb->m.source_line_id::text IS NOT DISTINCT FROM north_star_internal.inventory_frozen_cost(m) END
$$;

-- The current valued route and its concrete read grants authorize this company.
-- A missing or damaged input withholds the snapshot, including explicit zeroes.
CREATE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND v#>>'{block,costing}'='movingAverage';
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  RETURN route; END $$;

CREATE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; BEGIN
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(a.grant_id IS NULL OR NOT north_star_internal.inventory_cost_matches(a,m)) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_frozen_cost(platform.inventory_movement_facts),
  north_star_internal.inventory_cost_matches(platform.inventory_document_grants,platform.inventory_movement_facts),
  north_star_internal.inventory_book_history(text,uuid,uuid),north_star_internal.stock_rational(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_book_history(text,uuid,uuid) TO north_star_module_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.inventory_issue_basis(t uuid,e uuid,c uuid,op text,entity text,record uuid)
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
    AND m.effect='issue' AND north_star_internal.inventory_cost_matches(a,m) AND m.cost_object_record_id IS NOT NULL;
  IF facts IS NULL OR receipt IS NULL OR receipt->>'transactionId' IS DISTINCT FROM a.transaction_id::text
    OR jsonb_array_length(facts)<>jsonb_array_length(receipt->'movements')
    OR EXISTS (SELECT FROM jsonb_array_elements(facts) f WHERE NOT EXISTS (
      SELECT FROM jsonb_array_elements(receipt->'movements') m WHERE m->>'movementId'=f->>'movement_id'))
    OR NOT north_star_internal.inventory_reviewed_movements(a,a.transaction_id,facts) THEN RETURN NULL; END IF;
  RETURN facts; END $$;

-- Frozen v1/v2 catalogs predate the reversal member. Keep their decoder.
ALTER FUNCTION north_star_internal.inventory_reviewed_movements(platform.inventory_document_grants,uuid,jsonb) RENAME TO inventory_legacy_reviewed_movements;
CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants,tx uuid,facts jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; matched bigint; stored bigint;
  effect text; role_option text; reversal_column text; basis jsonb; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  effect:=route#>>'{block,effect}';
  IF effect IS NULL OR (effect='return')<>(a.reviewed ? 'originalTransaction') THEN RETURN false; END IF;
  IF (route#>>'{block,costing}'='movingAverage') IS DISTINCT FROM (a.reviewed ? 'costDigest') THEN RETURN false; END IF;
  IF effect='return' AND EXISTS (SELECT FROM platform.inventory_movement_facts src WHERE
    (src.tenant_id,src.environment_id,src.company_id,src.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,(a.reviewed->>'originalTransaction')::uuid)
    AND (src.disposition='quantityOnly') IS DISTINCT FROM (a.book_plan IS NULL)) THEN RETURN false; END IF;
  IF plan#>>'{documentStock,members,reversalField}' IS NULL THEN
    RETURN north_star_internal.inventory_legacy_reviewed_movements(a,tx,facts); END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  role_option:=plan#>>ARRAY['documentStock','members','movement',effect];
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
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
REVOKE ALL ON FUNCTION north_star_internal.inventory_reviewed_movements(platform.inventory_document_grants,uuid,jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION platform.inventory_finish_document(g uuid,inv uuid,tx uuid,facts jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.inventory_document_grants; BEGIN
  UPDATE platform.inventory_document_grants SET book_plan=facts#>>'{0,cost_plan}', consumed_at=clock_timestamp(),invocation_id=inv,transaction_id=tx
    WHERE grant_id=g AND consumed_at IS NULL AND attested_at>=clock_timestamp()-interval '15 minutes'
      AND tenant_id=north_star_internal.trusted_tenant_id() AND environment_id=north_star_internal.trusted_environment_id()
      AND principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(inventory_document_grants.tenant_id,inventory_document_grants.environment_id,inventory_document_grants.release_id,inventory_document_grants.fence))
    AND operation_id=current_setting('north_star.creation_action',true) RETURNING * INTO a;
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF coalesce(jsonb_array_length(facts),0)=0
    THEN RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE (x->>'basis_digest') IS DISTINCT FROM (a.reviewed->>'costDigest'))
    OR NOT north_star_internal.inventory_reviewed_movements(a,tx,facts) THEN
    RAISE EXCEPTION 'inventory.documentIncomplete'; END IF;
  IF a.book_plan IS NOT NULL AND EXISTS (SELECT FROM jsonb_to_recordset(facts) x(item_id uuid,effective_at timestamptz,
      recorded_at timestamptz,source_line_id uuid,movement_id uuid) JOIN platform.inventory_movement_facts m ON
      (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(a.tenant_id,a.environment_id,a.company_id,x.item_id) AND m.basis_digest IS NOT NULL
      WHERE (m.effective_at,m.recorded_at,m.transaction_id,m.source_line_id,m.effect COLLATE "C",m.movement_id)>
        (x.effective_at,x.recorded_at,tx,x.source_line_id,(CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END) COLLATE "C",x.movement_id))
    THEN RAISE EXCEPTION 'inventory.documentCostOrder'; END IF;
  INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,
    operation_id,source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,
    cost_object_entity_id,cost_object_record_id,item_id,location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,coverage_reason,unvalued_quantity_delta)
  SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,tx,a.operation_id,a.source_entity_id,a.source_record_id,
    x.source_line_entity_id,x.source_line_id,a.source_revision,CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,CASE WHEN a.book_plan IS NULL THEN 'quantityOnly' ELSE cost->>'disposition' END,x.cost_object_entity_id,x.cost_object_record_id,
    x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,x.effective_at,x.recorded_at,x.business_day,x.reversal_of_movement_id,
    a.reviewed->>'costDigest',cost->>'coverageReason',cost->'unvaluedQuantityDelta'
    FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date)
    CROSS JOIN LATERAL (SELECT a.book_plan::jsonb->x.source_line_id::text AS cost) plan
    WHERE x.cost_object_entity_id IS NOT NULL AND x.cost_object_record_id IS NOT NULL;
  INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
    minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT a.tenant_id,a.environment_id,a.company_id,x.movement_id,c.currency,c."minorScale",c."minorDelta",
      c."coveredQuantityDelta",c."unitCost",c."valueDelta" FROM jsonb_to_recordset(facts) x(movement_id uuid,source_line_id uuid)
      CROSS JOIN LATERAL jsonb_to_recordset(a.book_plan::jsonb->x.source_line_id::text->'components')
        c(currency text,"minorScale" smallint,"minorDelta" numeric,"coveredQuantityDelta" jsonb,"unitCost" jsonb,"valueDelta" jsonb); END $$;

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
    AND NOT EXISTS (SELECT FROM jsonb_to_recordset(facts) x(basis_digest text,movement_id uuid,reversal_of_movement_id uuid,source_line_entity_id text,source_line_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz,business_day date) WHERE NOT EXISTS (
      SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,
        m.operation_id,m.source_entity_id,m.source_record_id,m.source_revision,m.version,m.effect,m.movement_id,
        m.source_line_entity_id,m.source_line_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.location_id,
        m.base_unit_id,m.quantity_delta,m.effective_at,m.recorded_at,m.business_day)=
        (a.tenant_id,a.environment_id,c,tx,op,entity,record,revision,1,CASE WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END,x.movement_id,x.source_line_entity_id,
        x.source_line_id,x.cost_object_entity_id,x.cost_object_record_id,x.item_id,x.location_id,x.base_unit_id,x.quantity_delta,
        x.effective_at,x.recorded_at,x.business_day) AND m.reversal_of_movement_id IS NOT DISTINCT FROM x.reversal_of_movement_id AND north_star_internal.inventory_cost_matches(a,m) AND m.basis_digest IS NOT DISTINCT FROM x.basis_digest)))
$$;

-- The record get has already authorized this header. Independently rebind the
-- release, the concrete get and every dependency before disclosing cost facts.
CREATE FUNCTION north_star_internal.inventory_document_cost_read(entity text,c uuid,r uuid,q text,record uuid,revision bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_document_grants; route jsonb; result jsonb; BEGIN
  SELECT * INTO a FROM platform.inventory_document_grants g WHERE
    (g.tenant_id,g.environment_id,g.company_id,g.source_entity_id,g.source_record_id)=(t,e,c,entity,record)
    AND g.consumed_at IS NOT NULL AND g.source_revision<$6;
  IF NOT FOUND THEN RETURN NULL; END IF;
  route:=north_star_internal.inventory_valued_route(a.operation_id,c,r);
  IF (route->>'factReadQueryId') IS DISTINCT FROM q OR q IS NULL OR route#>>'{block,header,entity}' IS DISTINCT FROM entity THEN RETURN NULL; END IF;
  SELECT CASE WHEN count(*)=jsonb_array_length(a.reviewed->'lines') AND bool_and(north_star_internal.inventory_cost_matches(a,m))
    THEN jsonb_agg(to_jsonb(m)||jsonb_build_object('quantity_delta',trim_scale(m.quantity_delta)::text,'source_revision',m.source_revision::text,
      'components',north_star_internal.inventory_frozen_cost(m)->'components') ORDER BY m.source_line_id) END INTO result
    FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id);
  RETURN result; END $$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_valued_route(text,uuid,uuid),
  north_star_internal.inventory_document_cost_read(text,uuid,uuid,text,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_document_cost_read(text,uuid,uuid,text,uuid,bigint) TO north_star_module_runtime;
