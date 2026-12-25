-- RETURN-PART-1 (slice 1): put back part of an issue.
--
-- A return with its own lines (documentStock/v7) names lines of the original
-- issue and a quantity each; item, place, unit, company, cost record and cost
-- come from the original movement. Whole returns (v2, v3) keep their exact copy.
--
-- 1. One rule for every return, of every version and from every writer: what is
--    back never exceeds what went out. It replaces "one return per movement". The
--    original row is locked, then summed, so two at once are judged in turn.
-- 2. One cents formula: cents due for everything back so far, half up, less the
--    cents already back. The last part takes exactly the rest.
-- 3. A part's journal is new lines on the accounts and the record its issue used,
--    for its own frozen cents: never a copy of the whole issue, never a receipt.
-- No table, role, permission, table grant or EXECUTE grant. The seven functions
-- replaced whole below keep the privileges they have.

DROP INDEX platform.inventory_one_movement_return;
CREATE INDEX inventory_movement_returns ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,reversal_of_movement_id) WHERE effect='return';
DROP INDEX platform.inventory_full_return_source;
CREATE UNIQUE INDEX inventory_full_return_source ON platform.inventory_document_grants
  (tenant_id,environment_id,company_id,((reviewed->>'originalTransaction')::uuid))
  WHERE consumed_at IS NOT NULL AND reviewed ? 'originalTransaction' AND NOT reviewed ? 'partReturn';

-- The issue a part return puts stock back from. Never beside `mirror_of`, which
-- stays the one exact copy.
ALTER TABLE platform.stock_accounting_outcomes ADD COLUMN returns_of uuid,
  ADD CONSTRAINT stock_outcome_part_or_mirror CHECK (returns_of IS NULL OR mirror_of IS NULL),
  ADD CONSTRAINT stock_outcome_returns_of FOREIGN KEY (tenant_id,environment_id,company_id,returns_of)
    REFERENCES platform.stock_accounting_outcomes;

-- What is back of one movement so far, by the effects that bring it back. With
-- `before`, only what stands earlier in book order: a repeat of an older return
-- reads the same answer after a later one.
CREATE FUNCTION north_star_internal.stock_returned(t uuid,e uuid,c uuid,issued uuid,effects text[],
  before_effective timestamptz DEFAULT NULL,before_recorded timestamptz DEFAULT NULL,before_tx uuid DEFAULT NULL)
RETURNS TABLE(quantity numeric) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(sum(m.quantity_delta),0) FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)=(t,e,c,issued) AND m.effect=ANY(effects)
      AND (before_tx IS NULL OR (m.effective_at,m.recorded_at,m.transaction_id)<(before_effective,before_recorded,before_tx))
$$;

-- Half up on exact numerics, as roundHalfUp in costing/rational.ts.
CREATE FUNCTION north_star_internal.stock_part_minor(cost numeric,issued numeric,before numeric,this numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN cost>=0 AND issued>0 AND before>=0 AND this>=0 THEN
    div(2*cost*(before+this)+issued,2*issued)-div(2*cost*before+issued,2*issued) END
$$;

-- A stored rational times part/whole, reduced.
CREATE FUNCTION north_star_internal.stock_rational_part(v jsonb,part numeric,whole numeric) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('n',div(n,gcd(n,d))::text,'d',div(d,gcd(n,d))::text) FROM (SELECT
    (v->>'n')::numeric*trunc(part*1000000000000000000) AS n,(v->>'d')::numeric*trunc(whole*1000000000000000000) AS d) r
$$;

CREATE FUNCTION north_star_internal.stock_return_within_issue() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE src platform.inventory_movement_facts; back numeric; BEGIN
  -- An older snapshot would sum without the return it waited for.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  SELECT * INTO src FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=
    (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of_movement_id) FOR NO KEY UPDATE;
  IF src.effect IS DISTINCT FROM 'issue'
    OR (src.item_id,src.location_id,src.base_unit_id,src.cost_object_entity_id,src.cost_object_record_id,src.source_line_entity_id,src.source_line_id)
      IS DISTINCT FROM (NEW.item_id,NEW.location_id,NEW.base_unit_id,NEW.cost_object_entity_id,NEW.cost_object_record_id,
        NEW.source_line_entity_id,NEW.source_line_id) THEN RAISE EXCEPTION 'inventory.returnMismatch'; END IF;
  SELECT r.quantity INTO back FROM north_star_internal.stock_returned(NEW.tenant_id,NEW.environment_id,NEW.company_id,
    NEW.reversal_of_movement_id,ARRAY['return']) r;
  IF back+NEW.quantity_delta>-src.quantity_delta THEN RAISE EXCEPTION 'inventory.returnExceedsIssue'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER stock_return_within_issue BEFORE INSERT ON platform.inventory_movement_facts
  FOR EACH ROW WHEN (NEW.effect='return') EXECUTE FUNCTION north_star_internal.stock_return_within_issue();

-- A part return's movements against the issue: chosen lines once each, no more
-- than the line took, everything but the quantity its own, and the cost it went
-- out at, to the cent and in every currency.
CREATE FUNCTION north_star_internal.inventory_part_return_matches(a platform.inventory_document_grants,tx uuid,basis jsonb,facts jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT count(*)>0 AND count(*)=count(DISTINCT x.reversal_of_movement_id) AND count(*)=count(src.movement_id)
    AND bool_and(a.book_plan IS NULL OR a.book_plan::jsonb->x.source_line_id::text=(
      SELECT jsonb_build_object('disposition',m.disposition,'coverageReason',m.coverage_reason,
        'unvaluedQuantityDelta',north_star_internal.stock_rational_part(m.unvalued_quantity_delta,-x.quantity_delta,-m.quantity_delta),
        'components',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',v.currency,'minorScale',v.minor_scale,
            'minorDelta',north_star_internal.stock_part_minor(-v.minor_delta,-m.quantity_delta,back.quantity,x.quantity_delta)::text,
            'coveredQuantityDelta',north_star_internal.stock_rational_part(v.covered_quantity_delta,-x.quantity_delta,-m.quantity_delta),
            'unitCost',v.unit_cost,'valueDelta',north_star_internal.stock_rational_part(v.value_delta,-x.quantity_delta,-m.quantity_delta))
            ORDER BY v.currency COLLATE "C") FROM platform.inventory_cost_components v
          WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)),'[]'))
      FROM platform.inventory_movement_facts m CROSS JOIN LATERAL north_star_internal.stock_returned(m.tenant_id,m.environment_id,
        m.company_id,m.movement_id,ARRAY['return'],x.effective_at,x.recorded_at,tx) back
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(a.tenant_id,a.environment_id,a.company_id,src.movement_id)) IS TRUE)
  FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,
      location_id uuid,cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz)
    LEFT JOIN jsonb_to_recordset(basis) src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
    ON src.transaction_id=(a.reviewed->>'originalTransaction')::uuid
      AND (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,x.base_unit_id)=
        (src.movement_id,src.source_line_id,src.item_id,src.location_id,src.cost_object_entity_id,src.cost_object_record_id,src.base_unit_id)
      AND x.quantity_delta>0 AND x.quantity_delta<=-src.quantity_delta
      AND (x.effective_at,x.recorded_at,tx,x.source_line_id,'return'::text COLLATE "C",x.movement_id)>
        (src.effective_at,src.recorded_at,src.transaction_id,src.source_line_id,'issue'::text COLLATE "C",src.movement_id)
$$;

-- The journal of a part return. For each line with cents: credit cost of sales
-- (2k-1), debit stock (2k), each copied from the issue's own line but for the
-- side and the amount, so account, qualifier and record are the issue's. No
-- original entry is named: the writer checks it as a new posting, so an inactive
-- account or an archived record refuses.
CREATE FUNCTION north_star_internal.stock_books_return_part(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); legs jsonb; prov jsonb; BEGIN
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  WITH back AS (
    SELECT m.reversal_of_movement_id AS issued,m.source_line_id,k.minor_delta FROM platform.inventory_movement_facts m
      JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.effect,k.currency)=(t,e,c,tx,'return',cur) AND k.minor_delta<>0
  ), issued AS (
    SELECT m.movement_id,2*row_number() OVER (ORDER BY m.source_line_id) AS asset_line FROM platform.inventory_movement_facts m
      JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,k.currency)=(t,e,c,cur) AND k.minor_delta<>0 AND m.transaction_id=(
        SELECT DISTINCT i.transaction_id FROM back b JOIN platform.inventory_movement_facts i
          ON (i.tenant_id,i.environment_id,i.company_id,i.movement_id)=(t,e,c,b.issued))
  )
  SELECT CASE WHEN count(*)=2*(SELECT count(*) FROM back) AND count(*) FILTER (WHERE
      (l.role_id,l.side) IN (('northstar.ledger:role.inventory_asset','C'),('northstar.ledger:role.cost_of_sales','D')))=count(*)
    THEN jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',b.minor_delta::bigint) ||
      CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
      ORDER BY b.source_line_id,l.line_number) END INTO legs
    FROM back b JOIN issued i ON i.movement_id=b.issued
    JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur)
      AND l.line_number IN (i.asset_line-1,i.asset_line)
    LEFT JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id);
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,r,NULL,north_star_internal.ledger_entry_digest(c,'posting',cur,
      north_star_internal.ledger_business_day(c,instant),legs,prov));
  RETURN north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',
    to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),cur,legs,prov,NULL); END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_returned(uuid,uuid,uuid,uuid,text[],timestamptz,timestamptz,uuid),
  north_star_internal.stock_part_minor(numeric,numeric,numeric,numeric),
  north_star_internal.stock_rational_part(jsonb,numeric,numeric),
  north_star_internal.stock_return_within_issue(),
  north_star_internal.inventory_part_return_matches(platform.inventory_document_grants,uuid,jsonb,jsonb),
  north_star_internal.stock_books_return_part(uuid,uuid,uuid,text,timestamptz,uuid,text,bigint)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 0100 whole, plus the branch of a return with its own lines.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_return_basis(op text,c uuid,record uuid,return_record uuid) RETURNS jsonb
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
  -- RETURN-PART-1: a return with its own lines reads what is back so far beside
  -- each movement. Its own posted quantity is stated apart, so a retry after a
  -- later return reads exactly what this return posted.
  IF route#>>'{block,bindingVersion}'='documentStock/v7' THEN
    RETURN (SELECT jsonb_agg(f||jsonb_build_object('returned_quantity',back.quantity,'own_quantity',(
        SELECT m.quantity_delta FROM platform.inventory_movement_facts m JOIN platform.inventory_document_grants own
          USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id,m.effect)=(t,e,c,(f->>'movement_id')::uuid,'return')
          AND own.consumed_at IS NOT NULL AND (own.source_entity_id,own.source_record_id)=(route#>>'{block,header,entity}',return_record))) ORDER BY n)
      FROM jsonb_array_elements(basis) WITH ORDINALITY x(f,n)
      CROSS JOIN LATERAL north_star_internal.stock_returned(t,e,c,(f->>'movement_id')::uuid,ARRAY['return']) back); END IF;
  -- The locked re-read authorizes replay of this return, and withholds a second
  -- return document. The unique source index also protects direct writes.
  IF EXISTS (SELECT FROM platform.inventory_document_grants prior WHERE
    (prior.tenant_id,prior.environment_id,prior.company_id)=(t,e,c) AND prior.consumed_at IS NOT NULL
    AND prior.reviewed ? 'originalTransaction' AND (prior.reviewed->>'originalTransaction')::uuid=(basis#>>'{0,transaction_id}')::uuid
    AND (prior.source_entity_id,prior.source_record_id) IS DISTINCT FROM (route#>>'{block,header,entity}',return_record))
    THEN RETURN NULL; END IF;
  RETURN basis; END $$;

-- 0221 whole, plus the part return's own comparison.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants, tx uuid, facts jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; matched bigint; stored bigint;
  effect text; role_option text; reversal_column text; basis jsonb; part boolean; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  effect:=route#>>'{block,effect}';
  -- UNIT-STOCK-1: a transfer, and only a transfer, carries its booking.
  IF (effect='transfer') IS DISTINCT FROM (a.reviewed ? 'custody') THEN RETURN false; END IF;
  IF effect='transfer' THEN RETURN north_star_internal.inventory_custody_movements(a,plan,route,tx,facts); END IF;
  IF effect IS NULL OR (effect='return')<>(a.reviewed ? 'originalTransaction') THEN RETURN false; END IF;
  -- RETURN-PART-1: only a return with its own lines carries the part marker.
  part:=route#>>'{block,bindingVersion}'='documentStock/v7';
  IF (a.reviewed ? 'partReturn') IS DISTINCT FROM part OR (part AND a.reviewed->'partReturn' IS DISTINCT FROM 'true'::jsonb)
    THEN RETURN false; END IF;
  -- Only a fresh receive may carry this review marker. Previously issued
  -- grants do not have it. Never derive the direction from an input sign.
  IF effect='receive' THEN
    IF route#>>'{block,bindingVersion}'='documentStock/v5' THEN
      IF route#>>'{block,costing}' IS DISTINCT FROM 'actual'
        OR north_star_internal.inventory_actual_receipt_matches(a,plan,route) IS DISTINCT FROM true
        OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE
          x->>'basis_digest' IS DISTINCT FROM a.reviewed->>'costDigest'
          OR (x ? 'cost_plan' AND x->>'cost_plan' IS DISTINCT FROM a.book_plan))
        THEN RETURN false; END IF;
    ELSIF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v4'
      OR route#>>'{block,costing}' IS DISTINCT FROM 'quantityOnly'
      OR a.reviewed ?| ARRAY['costDigest','figuresDigest'] OR a.book_plan IS NOT NULL
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'cost_plan' IS NOT NULL OR x->>'basis_digest' IS NOT NULL)
      THEN RETURN false; END IF;
    IF a.reviewed ? 'originalRecord'
      OR (a.reviewed ? 'stockJournal' AND
        (route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v5'
          OR a.reviewed->'stockJournal' IS DISTINCT FROM 'true'::jsonb))
      OR a.reviewed->>'effect' IS DISTINCT FROM 'receive'
      OR plan#>>'{documentStock,members,reversalField}' IS NULL
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') parent
        WHERE parent->>'relationId'=route#>>'{block,lines,relation}' AND parent->>'ownership'='parentScopedChild'
          AND parent->>'sourceEntityId'=a.reviewed->>'lineEntity' AND parent->>'targetEntityId'=a.source_entity_id)
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') cost
        WHERE cost->>'relationId'=route#>>'{block,roles,costObject}' AND cost->>'ownership'='reference'
          AND cost->>'sourceEntityId' IN (a.source_entity_id,a.reviewed->>'lineEntity')
          AND cost->>'targetEntityId'=a.reviewed->>'costEntity')
      OR EXISTS (SELECT FROM jsonb_array_elements(facts) x WHERE x->>'reversal_of_movement_id' IS NOT NULL)
      OR EXISTS (SELECT FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l ? 'originalMovementId')
      -- Count equality alone could match one input twice and miss a line.
      OR (SELECT count(DISTINCT l->>'id') FROM jsonb_array_elements(a.reviewed->'lines') l)
        <> jsonb_array_length(a.reviewed->'lines')
      OR (SELECT count(DISTINCT (x->>'source_line_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      OR (SELECT count(DISTINCT (x->>'movement_id')::uuid) FROM jsonb_array_elements(facts) x) <> jsonb_array_length(facts)
      THEN RETURN false; END IF;
  ELSIF effect NOT IN ('issue','return') OR a.reviewed ? 'effect' THEN RETURN false; END IF;
  IF (route#>>'{block,costing}' IN ('movingAverage','actual')) IS DISTINCT FROM (a.reviewed ? 'costDigest') THEN RETURN false; END IF;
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
    IF part THEN
      IF basis IS NULL OR north_star_internal.inventory_part_return_matches(a,tx,basis,facts) IS NOT TRUE THEN RETURN false; END IF;
    ELSIF basis IS NULL OR jsonb_array_length(basis)<>jsonb_array_length(facts) OR EXISTS (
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
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,role_option,(CASE WHEN effect IN ('return','receive') THEN 1 ELSE -1 END);
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $function$;

-- 0224 whole, plus the part return. A whole return stays an exact copy.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=a.source_revision+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[];
  asset_account uuid; counter_account uuid; part boolean:=a.reviewed ? 'partReturn'; incoming boolean:=coalesce(a.reviewed->>'effect'='receive',false); BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN
    IF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    RETURN; END IF;
  -- A unit's transfer moves no value: one neutral decision and no journal. Its pair
  -- was compared with the review and the stored rows by inventory_reviewed_movements.
  IF a.reviewed ? 'custody' THEN
    IF a.book_plan IS NOT NULL OR a.reviewed ? 'stockJournal'
      OR (SELECT count(*)=2 AND count(DISTINCT m.effect)=2 AND count(DISTINCT m.item_id)=1 AND sum(m.quantity_delta)=0
          AND bool_and(m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND m.basis_digest IS NULL
            AND m.operation_id=a.operation_id AND m.source_record_id=a.source_record_id)
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- As a legacy location transfer (0164): not before the company's books start.
    IF (SELECT bool_and(north_star_internal.ledger_business_day(c,m.effective_at)>=l.books_start)
        FROM platform.inventory_movement_facts m JOIN platform.ledger_companies l USING(tenant_id,environment_id,company_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
      VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,c,tx,'neutralTransfer');
    RETURN; END IF;
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}'
      OR north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(t,e,c,a.release_id,a.operation_id))
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  IF incoming THEN
    counter_account:=b.clearing_account;
  ELSE
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (m.disposition<>'complete' OR m.operation_id<>a.operation_id OR m.source_record_id<>a.source_record_id
          OR m.effect<>CASE WHEN incoming THEN 'receive' WHEN a.reviewed ? 'originalTransaction' THEN 'return' ELSE 'issue' END
          OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE
          OR (SELECT count(*) FROM platform.inventory_cost_components k
            WHERE (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,m.movement_id))<>1))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  IF a.reviewed ? 'originalTransaction' THEN
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE
      (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,(a.reviewed->>'originalTransaction')::uuid);
    IF NOT FOUND OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    IF source.disposition='held' AND original IS NULL THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF part THEN
      -- Chosen lines at the cost they went out at: each part's exact share, and
      -- its cents by the one formula, were compared with the original by
      -- inventory_reviewed_movements. Here: one posted issue, in one currency.
      IF source.mirror_of IS NOT NULL OR source.returns_of IS NOT NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
            AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts issued
              WHERE (issued.tenant_id,issued.environment_id,issued.company_id,issued.movement_id)=(t,e,c,m.reversal_of_movement_id)
                AND issued.transaction_id=source.transaction_id AND issued.effect='issue' AND k.currency=cur
                AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)))
        THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
    -- The full movement bijection, original issue and opposite quantities
    -- were checked by inventory_reviewed_movements. Mirror each frozen cent.
    IF NOT part AND EXISTS (SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
          AND NOT EXISTS (SELECT FROM platform.inventory_cost_components v JOIN platform.inventory_movement_facts issued
              USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.reversal_of_movement_id,cur)
              AND issued.transaction_id=source.transaction_id AND issued.effect='issue'
              AND k.currency=v.currency AND k.minor_scale=v.minor_scale AND k.minor_delta=-v.minor_delta
              AND k.unit_cost=v.unit_cost AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
              AND k.value_delta=jsonb_build_object('n',(-(v.value_delta->>'n')::numeric)::text,'d',v.value_delta->>'d')))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
  ELSIF incoming THEN
    -- inventory_actual_receipt_matches has already reconciled the grant to
    -- the posted fields. Require the stored components in that one currency.
    cur:=a.reviewed#>>'{lines,0,currency}';
    IF cur IS NULL OR EXISTS (
      SELECT FROM platform.inventory_movement_facts m
        JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (k.currency<>cur OR k.minor_delta<0 OR m.quantity_delta<=0))
      THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  ELSE
    cur:=north_star_internal.stock_ship_relief(t,e,c,tx); END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,returns_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids);
    RETURN; END IF;
  -- A part goes back to the accounts its issue used, not to today's settings.
  asset_account:=b.asset_account;
  IF part THEN
    SELECT min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.inventory_asset')::uuid,
        min(l.account_id::text) FILTER (WHERE l.role_id='northstar.ledger:role.cost_of_sales')::uuid INTO asset_account,counter_account
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur);
    IF asset_account IS NULL OR counter_account IS NULL THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  -- A mirror can legally use a retired account in the general writer.
  -- Freeze both mappings in writer order before deciding whether to hold.
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset_account,counter_account) ORDER BY account_id FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL AND part THEN
    entry:=north_star_internal.stock_books_return_part(a.release_id,c,tx,cur,instant,original,'stock.shipmentPartReturn',revision);
  ELSIF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN incoming THEN 'stock.receipt' WHEN original IS NULL THEN 'stock.shipment' ELSE 'stock.shipmentMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,returns_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,
      CASE WHEN NOT part THEN source.transaction_id END,CASE WHEN part THEN source.transaction_id END,ids); END $$;

-- 0169 whole, plus the release of a held part.
CREATE OR REPLACE FUNCTION north_star_internal.stock_release_hold(c uuid,tx uuid,at timestamptz) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  o platform.stock_accounting_outcomes; original uuid; r uuid; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- X22 A8/A13: the obligation, then the writer's closed-through row inside ledger_write_entry.
  PERFORM FROM platform.stock_accounting_obligations WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) FOR UPDATE;
  SELECT * INTO o FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx);
  IF o.disposition IS DISTINCT FROM 'held' OR EXISTS (SELECT FROM platform.stock_accounting_releases
      WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)) THEN RAISE EXCEPTION 'stockAccounting.notHeld'; END IF;
  -- A held document receipt cannot mint a clearing credit for a damaged
  -- amount. Verify every frozen line against the approval before release.
  IF EXISTS (SELECT FROM platform.inventory_document_grants a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,tx) AND a.reviewed->>'effect'='receive')
    AND (SELECT o.mirror_of IS NULL AND count(k.movement_id)=cardinality(o.movement_ids)
        AND sum(k.minor_delta)=o.known_minor
        AND bool_and((m.effect='receive' AND m.movement_id=ANY(o.movement_ids)
          AND k.currency=o.currency_code
          AND north_star_internal.stock_receipt_line_matches(a,m) IS TRUE
          AND north_star_internal.inventory_cost_matches(a,m)) IS TRUE)
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k
        USING(tenant_id,environment_id,company_id,movement_id)
      LEFT JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
    THEN RAISE EXCEPTION 'stockAccounting.damagedReceipt'; END IF;
  -- No journal dated before the goods arrived: the release day is the receipt's business day or later.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      AND north_star_internal.ledger_business_day(c,at)<north_star_internal.ledger_business_day(c,m.effective_at))
    THEN RAISE EXCEPTION 'stockAccounting.releaseBeforeReceipt'; END IF;
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF coalesce(o.mirror_of,o.returns_of) IS NOT NULL THEN
    SELECT coalesce(s.entry_id,x.entry_id) INTO original FROM platform.stock_accounting_outcomes s
      LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.transaction_id)=(t,e,c,coalesce(o.mirror_of,o.returns_of));
    IF original IS NULL THEN RAISE EXCEPTION 'stockAccounting.notHeld'; END IF;
    -- X22 A8: the retired entitlements FOR UPDATE, ascending, before the writer's closed-through row.
    PERFORM FROM platform.stock_clearing_entitlements q JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx) ORDER BY q.movement_id FOR UPDATE OF q; END IF;
  -- RETURN-PART-1: a held part releases its own frozen cents, never the whole issue.
  IF o.returns_of IS NOT NULL THEN
    -- As for a held receipt: every frozen line against its approval first.
    IF (SELECT count(k.movement_id)=cardinality(o.movement_ids) AND sum(k.minor_delta)=o.known_minor
        AND bool_and((m.effect='return' AND m.movement_id=ANY(o.movement_ids) AND k.currency=o.currency_code
          AND north_star_internal.inventory_cost_matches(a,m)) IS TRUE)
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
      LEFT JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) IS NOT TRUE
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    entry:=north_star_internal.stock_books_return_part(r,c,tx,o.currency_code,at,original,'stock.release',1);
  ELSE
    entry:=north_star_internal.stock_books_write(r,c,tx,o.currency_code,at,original,'stock.release',1); END IF;
  INSERT INTO platform.stock_accounting_releases(tenant_id,environment_id,company_id,transaction_id,currency_code,entry_id,accounting_instant)
    VALUES(t,e,c,tx,o.currency_code,entry,at);
  RETURN entry; END $$;

-- 0169 whole, plus part returns: own lines, and the shared cents of each issue.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,o.returns_of,m.movement_id,
      m.effect='receive' AS actual_receipt,m.quantity_delta,m.item_id,m.base_unit_id,m.source_record_id,m.source_entity_id,
      CASE WHEN m.effect='receive' THEN
        o.mirror_of IS NOT NULL OR m.movement_id<>ALL(o.movement_ids) OR k.currency IS DISTINCT FROM o.currency_code OR NOT EXISTS (
          SELECT FROM platform.inventory_document_grants a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,m.transaction_id)
            AND north_star_internal.stock_receipt_line_matches(a,m)
            AND north_star_internal.inventory_cost_matches(a,m))
        ELSE false END AS changed_cost,
      CASE WHEN m.effect IN ('issue','return') THEN 'shipment' WHEN m.effect='receive' THEN 'receipt' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN (SELECT y.* FROM platform.stock_accounting_outcomes y WHERE y.currency_code IS NOT NULL) o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  -- Mirrors copy the original ledger ordering, even when their own line
  -- identifiers sort differently. Zero-value lines never have journal pairs.
  issued AS (SELECT f.movement_id,f.entry,f.minor,
      2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.effect='shipment' AND f.reverses IS NULL AND f.minor<>0),
  -- RETURN-PART-1: a part return has its own lines, in its own order.
  parts AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.returns_of IS NOT NULL AND f.minor<>0),
  -- What came back of one issued movement is worth its share of the issue's cents.
  unshared AS (SELECT i.movement_id FROM facts i JOIN facts back ON back.reverses=i.movement_id AND back.code=i.code
    WHERE i.effect='shipment' AND i.reverses IS NULL GROUP BY i.movement_id,i.minor,i.quantity_delta
    HAVING bool_or(back.returns_of IS NOT NULL) AND sum(back.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(-i.minor,-i.quantity_delta,0,sum(back.quantity_delta))),
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  -- A held component contributes to both the fact and the held amount.
  -- Compare against the independent decision even before a journal exists.
  document_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect='shipment' OR f.actual_receipt GROUP BY f.transaction_id,f.entry,f.code),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (NOT f.actual_receipt OR (r.quantity=f.quantity_delta
          AND (r.transaction_id,r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id)=
            (f.transaction_id,f.source_entity_id,f.source_record_id,f.source_line_id,f.item_id,f.base_unit_id)))
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.changed_cost OR (f.effect='shipment' AND f.minor IS NULL)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.returns_of IS NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM issued i CROSS JOIN platform.stock_accounting_companies b
      JOIN platform.stock_cost_of_sales_accounts s USING(tenant_id,environment_id,company_id)
      JOIN platform.stock_books_claims claim USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines a USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines x USING(tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND i.movement_id=coalesce(f.reverses,f.movement_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN i.entry END
        AND i.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.entry_id,a.currency_code,a.line_number,a.account_id,a.amount)=(f.entry,f.code,i.asset_line,b.asset_account,abs(f.minor))
        AND a.role_id='northstar.ledger:role.inventory_asset' AND a.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND (x.line_number,x.account_id,x.amount)=(i.asset_line-1,s.cost_account,abs(f.minor))
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    -- A booked part: debit stock, credit cost of sales, on the accounts and the
    -- record of the line it puts back, for its own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.returns_of IS NOT NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM parts p JOIN issued i ON i.movement_id=f.reverses
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NULL
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line-1)
      JOIN platform.ledger_lines oa ON (oa.tenant_id,oa.environment_id,oa.company_id,oa.entry_id,oa.currency_code,oa.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line)
      JOIN platform.ledger_lines ox ON (ox.tenant_id,ox.environment_id,ox.company_id,ox.entry_id,ox.currency_code,ox.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line-1)
      WHERE p.movement_id=f.movement_id AND (a.side,a.amount,x.side,x.amount)=('D',f.minor,'C',f.minor)
        AND (a.account_id,a.role_id,x.account_id,x.role_id)=(oa.account_id,oa.role_id,ox.account_id,ox.role_id)
        AND x.dimension_set_id IS NOT DISTINCT FROM ox.dimension_set_id)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f JOIN unshared u ON u.movement_id=f.movement_id),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN document_totals z ON z.transaction_id=f.transaction_id
    WHERE (z.damaged OR (z.entry IS NOT NULL AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,z.entry,z.code))))
      AND NOT EXISTS (SELECT FROM wrong w JOIN facts related ON related.movement_id=w.movement_id
        WHERE related.transaction_id=f.transaction_id)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM problems w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $$;

-- 0165 whole: a receipt is in use while part of what it funded is still out.
CREATE OR REPLACE FUNCTION north_star_internal.stock_require_receipt_returnable(t uuid,e uuid,c uuid,src uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (
    SELECT FROM platform.inventory_movement_facts x
    JOIN platform.inventory_cost_components k USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,item_id)
    JOIN platform.inventory_cost_components v
      ON (v.tenant_id,v.environment_id,v.company_id,v.movement_id,v.currency)=(t,e,c,m.movement_id,k.currency)
    JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,src)
      AND ((o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases r
             WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,m.transaction_id)))
        OR (m.effect IN ('shipment','issue') AND m.reversal_of_movement_id IS NULL
          AND (m.effective_at,m.recorded_at,
          (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
          (CASE WHEN m.effect IN ('issue','return') THEN m.transaction_id ELSE m.source_record_id END),m.source_line_id,m.effect COLLATE "C",m.movement_id)>
          (x.effective_at,x.recorded_at,
          (CASE WHEN x.effect='receipt' THEN 'goodsReceipt' WHEN x.effect IN ('issue','return') THEN 'documentStock' ELSE x.effect END) COLLATE "C",
          (CASE WHEN x.effect IN ('issue','return') THEN x.transaction_id ELSE x.source_record_id END),x.source_line_id,x.effect COLLATE "C",x.movement_id)
          -- RETURN-PART-1: still out until everything taken is back.
          AND coalesce((SELECT sum(back.quantity_delta) FROM platform.inventory_movement_facts back
            WHERE (back.tenant_id,back.environment_id,back.company_id,back.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta)))
    THEN RAISE EXCEPTION 'stockAccounting.receiptInUse'; END IF; END $$;

-- 0215 whole: a take partly put back is still partly out.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; target_sql text; visible boolean; complete boolean; tied boolean; cutover timestamptz;
  member jsonb := jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record_id::text));
  posting_cap constant integer := 200; answer jsonb; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN RETURN NULL; END IF;
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(catalog->'types') d WHERE d->>'entityId'=entity AND d#>>'{read,queryId}'=query_id)
    THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,entity);
  IF target_sql IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO visible USING t,e,company,record_id;
  IF NOT visible THEN RETURN NULL; END IF;
  SELECT NOT EXISTS (SELECT FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      LEFT JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') INTO complete;
  IF NOT complete THEN RETURN jsonb_build_object('status','withheld'); END IF;
  WITH touched AS (
    SELECT DISTINCT l.account_id,l.currency_code FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
  ), summed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN touched USING (account_id,currency_code)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total AS debits,b.credit_total AS credits
      FROM platform.ledger_balances b JOIN touched USING (account_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING (account_id,currency_code,month)
    WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debits,balances.credits)) INTO tied;
  IF NOT tied THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  -- One pass over this record's lines (amount keeps ledger_lines' bigint).
  WITH rl AS MATERIALIZED (
    SELECT l.entry_id,l.line_number,x.entry_number,x.accounting_date,x.entry_kind,x.reason_code,x.record_id AS source_record,
      CASE WHEN x.reason_code LIKE 'openItem.%' OR x.reason_code LIKE 'postingRule.%' THEN 'document'
        WHEN x.reason_code LIKE 'stock.%' THEN 'stock' ELSE 'journal' END AS source,
      l.currency_code,c.minor_unit,
      a.account_code,a.label AS account_label,a.kind_role_id AS role_id,r.role_class,l.side,l.amount,
      CASE WHEN (r.role_class='income') = (l.side='C') THEN l.amount ELSE -l.amount END AS signed
      FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=l.currency_code
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IN ('income','expense')
  )
  SELECT jsonb_build_object('status','available','cutover',cutover,
    -- COST-OBJECT-SOURCES-2 (review L1): parts still out on this record
    -- whose cost is not among these lines: issue lines naming it that put
    -- backs have not fully reversed (RETURN-PART-1), with stock accounting off, a take not recording its
    -- record, or a held journal. A zero-value take is included (it has no
    -- cost to post); a take that was put back is not counted.
    'partsNotIncluded',(SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,company,entity,record_id)
        AND m.effect='issue'
        AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,company,m.movement_id)),0)<-m.quantity_delta
        AND NOT EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=m.transaction_id)
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))),
    -- Put backs of a take whose cost is among these lines, waiting to post
    -- (held): the figures still show the take's cost.
    'putBacksWaiting',(SELECT count(*) FROM platform.inventory_movement_facts m
      JOIN platform.inventory_movement_facts i ON (i.tenant_id,i.environment_id,i.company_id,i.movement_id)=
        (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,company,entity,record_id)
        AND m.effect='return'
        AND EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=i.transaction_id)
        AND NOT EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=m.transaction_id)
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))),
    'months',(SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency_code,
        'income',round(income / power(10::numeric,minor_unit),minor_unit)::text,
        'expense',round(expense / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY month,currency_code),'[]')
      FROM (SELECT accounting_date-(extract(day FROM accounting_date)::int-1) AS month,currency_code,minor_unit,
          sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS income,
          sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS expense FROM rl GROUP BY 1,2,3) m),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'class',role_class,'group',role_id,
        'accountCode',account_code,'accountLabel',account_label,
        'amount',round(minor / power(10::numeric,minor_unit),minor_unit)::text)
        ORDER BY currency_code,role_class DESC,role_id,account_code),'[]')
      FROM (SELECT currency_code,minor_unit,role_class,role_id,account_code,account_label,sum(signed) AS minor
        FROM rl GROUP BY 1,2,3,4,5,6) g),
    -- Parts are the cost lines of stock postings; other cost is every other
    -- cost line. Each line is in exactly one, so parts + other = cost.
    'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,
        'revenue',round(revenue / power(10::numeric,minor_unit),minor_unit)::text,
        'parts',round(parts / power(10::numeric,minor_unit),minor_unit)::text,
        'otherCost',round((cost - parts) / power(10::numeric,minor_unit),minor_unit)::text,
        'cost',round(cost / power(10::numeric,minor_unit),minor_unit)::text,
        'margin',round((revenue - cost) / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY currency_code),'[]')
      FROM (SELECT currency_code,minor_unit,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
        sum(CASE WHEN role_class='expense' AND source='stock' THEN signed ELSE 0 END) AS parts,
        sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM rl GROUP BY 1,2) g),
    'postings',(SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',entry_id,'entryNumber',entry_number::text,'line',line_number,
        'day',accounting_date,'kind',entry_kind,'source',source,'accountCode',account_code,'currency',currency_code,
        'side',CASE side WHEN 'D' THEN 'debit' ELSE 'credit' END,
        'amount',round(amount / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY entry_number,line_number),'[]')
      FROM (SELECT * FROM rl ORDER BY entry_number,line_number LIMIT posting_cap) p),
    'postingsTruncated',(SELECT count(*) FROM rl) > posting_cap,
    -- What the figures are made of: 'document' for invoice and bill postings
    -- (open-item issue and void) and an owner's posting rule (post and
    -- reverse), 'stock' for stock taken (issue, return, held release),
    -- 'journal' for everything else.
    'sources',(SELECT coalesce(jsonb_agg(DISTINCT source),'[]') FROM rl))
    INTO answer;
  RETURN answer; END $$;
