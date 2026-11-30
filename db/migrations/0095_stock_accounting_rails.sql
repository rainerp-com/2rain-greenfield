-- A release declares routes. A company separately designates its two accounts.
CREATE TABLE platform.stock_accounting_companies (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  asset_account uuid NOT NULL, clearing_account uuid NOT NULL, release_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id), CHECK (asset_account <> clearing_account),
  FOREIGN KEY (tenant_id,environment_id,company_id,asset_account) REFERENCES platform.ledger_origin_accounts,
  FOREIGN KEY (tenant_id,environment_id,company_id,clearing_account) REFERENCES platform.ledger_origin_accounts
);
CREATE TABLE platform.inventory_legacy_grants (
  grant_id uuid PRIMARY KEY, tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  principal_id uuid NOT NULL, human_id uuid NOT NULL, release_id uuid NOT NULL, fence bigint NOT NULL,
  operation_id text NOT NULL, channel text NOT NULL, reviewed jsonb NOT NULL,
  attested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  UNIQUE (tenant_id,environment_id,company_id,grant_id)
);
-- Consumption is an insert. The issuer cannot update a review and runtime cannot issue one.
CREATE TABLE platform.inventory_legacy_posts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  movement_table name NOT NULL, action_id text NOT NULL, grant_id uuid NOT NULL UNIQUE, invocation_id uuid NOT NULL UNIQUE, written_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  PRIMARY KEY (tenant_id,environment_id,company_id,transaction_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,grant_id) REFERENCES platform.inventory_legacy_grants(tenant_id,environment_id,company_id,grant_id)
);
CREATE TABLE platform.stock_accounting_obligations (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,transaction_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies
);
CREATE TABLE platform.stock_accounting_outcomes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  disposition text NOT NULL CHECK(disposition='neutralTransfer'),
  PRIMARY KEY (tenant_id,environment_id,company_id,transaction_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,transaction_id) REFERENCES platform.stock_accounting_obligations
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['stock_accounting_companies','inventory_legacy_grants','inventory_legacy_posts',
    'stock_accounting_obligations','stock_accounting_outcomes'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;

-- Legacy compensation can refer to a physical movement that predates facts, and can be partial.
-- X9 full returns retain their own scoped FK and single-use constraint.
ALTER TABLE platform.inventory_movement_facts
  DROP CONSTRAINT inventory_movement_facts_effect_check,
  DROP CONSTRAINT inventory_movement_facts_tenant_id_environment_id_company__fkey,
  DROP CONSTRAINT inventory_movement_facts_tenant_id_environment_id_company_i_key,
  ADD COLUMN document_reversal_id uuid GENERATED ALWAYS AS
    (CASE WHEN effect='return' THEN reversal_of_movement_id END) STORED,
  ADD FOREIGN KEY (tenant_id,environment_id,company_id,document_reversal_id) REFERENCES platform.inventory_movement_facts,
  ADD UNIQUE (tenant_id,environment_id,company_id,transaction_id,source_line_id,effect),
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect IN ('receipt','shipment','adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));
-- A transfer alone has two effects on the same source line. Preserve the original
-- source-line uniqueness for documents and for each other legacy family.
CREATE UNIQUE INDEX inventory_one_source_line ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,transaction_id,source_line_id) WHERE effect<>'transferIn';
DROP INDEX platform.inventory_one_movement_return;
CREATE UNIQUE INDEX inventory_one_movement_return ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,reversal_of_movement_id) WHERE effect='return';

-- Also serialize a raw INSERT that bypassed the stock kernel, including while books are being provisioned.
CREATE FUNCTION north_star_internal.stock_cutover_key(t uuid,e uuid,c uuid) RETURNS bigint
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT hashtextextended('stock-accounting/'||t::text||'/'||e::text||'/'||c::text,0)
$$;
-- Setup authority only. Resolve both physical relations from the active, pinned storage plan.
CREATE FUNCTION north_star_internal.stock_enrol_company(c uuid,asset uuid,clearing uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; storage jsonb; period_table text; movement_table text; movement_rel regclass; locked uuid; used boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'lifecycle'='active' AND op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1')
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  storage:=north_star_internal.ledger_release_projection(r,'northstar.compiler:projection-family.storage-target');
  SELECT ent->>'physicalTableName' INTO STRICT period_table FROM jsonb_array_elements(storage->'entities') ent WHERE ent ? 'periodLock';
  SELECT ent->>'physicalTableName' INTO STRICT movement_table FROM jsonb_array_elements(storage->'entities') ent WHERE ent ? 'factStorage';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
    AND archived_at IS NULL FOR UPDATE',period_table) INTO locked USING t,e,c;
  IF locked IS NULL THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND books_start IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE
    (b.tenant_id,b.environment_id,b.company_id,b.asset_account,b.clearing_account)=(t,e,c,asset,clearing)) THEN RETURN; END IF;
  -- The current release and the reservation triggers identify writable families independently
  -- of the completeness constraint. Check both parents and their writable partitions.
  FOR movement_rel IN SELECT format('north_star_module.%I',movement_table)::regclass
    UNION SELECT tr.tgrelid FROM pg_trigger tr JOIN pg_class cl ON cl.oid=tr.tgrelid
      WHERE tr.tgfoid IN ('north_star_internal.reserve_inventory_movement_effect()'::regprocedure,
                           'north_star_internal.stock_movement_complete()'::regprocedure)
        AND NOT cl.relispartition AND cl.relnamespace='north_star_module'::regnamespace LOOP
    IF EXISTS (SELECT FROM (SELECT movement_rel AS relid UNION SELECT relid FROM pg_partition_tree(movement_rel)) family
      WHERE NOT EXISTS (SELECT FROM pg_trigger tr WHERE tr.tgrelid=family.relid
        AND tr.tgfoid='north_star_internal.stock_movement_complete()'::regprocedure AND tr.tgtype=5 AND tr.tgqual IS NULL
        AND tr.tgdeferrable AND tr.tginitdeferred AND tr.tgenabled IN ('O','A')))
      THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3))',
      movement_rel) INTO used USING t,e,c;
    IF used THEN RAISE EXCEPTION 'stockAccounting.nonEmpty'; END IF; END LOOP;
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset,clearing) ORDER BY account_id FOR SHARE;
  IF (SELECT count(*) FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,c)
    AND a.active AND (a.account_id,a.kind_role_id) IN ((asset,'northstar.ledger:role.inventory_asset'),(clearing,'northstar.ledger:role.accrued_liability')))<>2
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_balances b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
    AND b.account_id IN (asset,clearing) GROUP BY b.account_id,b.currency_code HAVING sum(b.debit_total)<>sum(b.credit_total))
    THEN RAISE EXCEPTION 'stockAccounting.nonEmpty'; END IF;
  -- Only the durable issue/void pair proves an entry has been mirrored. Opposite manual entries do not.
  IF EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c)
    AND l.account_id IN (asset,clearing) AND NOT EXISTS (
      SELECT FROM platform.open_item_post_dispositions i JOIN platform.open_item_post_dispositions v
      USING(tenant_id,environment_id,company_id,entity_id,record_id,currency_code)
      WHERE (i.tenant_id,i.environment_id,i.company_id)=(t,e,c) AND i.reason_code='openItem.issue' AND v.reason_code='openItem.void'
      AND i.entry_id IS NOT NULL AND v.entry_id IS NOT NULL AND l.entry_id IN (i.entry_id,v.entry_id)))
    THEN RAISE EXCEPTION 'stockAccounting.liveEntry'; END IF;
  INSERT INTO platform.ledger_origin_accounts VALUES(t,e,c,asset),(t,e,c,clearing);
  INSERT INTO platform.stock_accounting_companies VALUES(t,e,c,asset,clearing,r);
  -- A lock alone is invisible to a writer on an older repeatable snapshot.
  UPDATE platform.ledger_companies SET books_start=books_start WHERE (tenant_id,environment_id,company_id)=(t,e,c); END $$;

CREATE FUNCTION north_star_internal.stock_route_permitted(r uuid,op jsonb,c uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,
    'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE (q->>'queryId',q->>'sourceEntityId')=(op->>'readBackQueryId',op#>>'{stockBinding,familyId}')
      AND NOT EXISTS (SELECT FROM unnest(ARRAY[q->>'permissionId',op->>'permissionId']) need WHERE NOT EXISTS (
        SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles role USING(tenant_id,environment_id,role_id)
        JOIN platform.current_policy_permission_grants g USING(tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
          nullif(current_setting('north_star.principal_id',true),'')::uuid) AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c)
          AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (g.permission_id,g.resource_id)=(need,op#>>'{stockBinding,familyId}'))))
$$;
CREATE FUNCTION north_star_internal.stock_check_fresh(c uuid,effect text,grant_key uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(b.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op ? 'stockBinding'
      AND north_star_internal.stock_route_permitted(b.release_id,op,c))) THEN
    IF effect IS DISTINCT FROM 'transfer' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF; END IF; END $$;

CREATE FUNCTION north_star_internal.stock_movement_complete() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE ent->>'physicalTableName'=p.movement_table AND ent ? 'factStorage'
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND p.written_xact=pg_current_xact_id() AND m.effect IN ('transferIn','transferOut')
        AND m.disposition='quantityOnly')
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;
-- Install on already materialized parents. PostgreSQL clones row triggers to their partitions.
DO $$ DECLARE rel regclass; BEGIN
  FOR rel IN SELECT tr.tgrelid FROM pg_trigger tr JOIN pg_class cl ON cl.oid=tr.tgrelid
    WHERE tr.tgfoid='north_star_internal.reserve_inventory_movement_effect()'::regprocedure
      AND NOT cl.relispartition AND cl.relnamespace='north_star_module'::regnamespace LOOP
    EXECUTE format('CREATE CONSTRAINT TRIGGER stock_movement_complete AFTER INSERT ON %s DEFERRABLE INITIALLY DEFERRED
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_movement_complete()',rel); END LOOP; END $$;

CREATE FUNCTION platform.stock_attest_legacy(g uuid,t uuid,e uuid,c uuid,p uuid,h uuid,r uuid,f bigint,op text,ch text,image jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.inventory_legacy_grants(grant_id,tenant_id,environment_id,company_id,principal_id,human_id,
    release_id,fence,operation_id,channel,reviewed) VALUES(g,t,e,c,p,h,r,f,op,ch,image) ON CONFLICT(grant_id) DO NOTHING
$$;

CREATE FUNCTION platform.stock_finish_legacy(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; route jsonb; storage jsonb; ent jsonb; cols jsonb; row_image jsonb;
  header_table text; source_live boolean; image jsonb; line jsonb; source_key text; effect text; n integer:=0; enrolled boolean; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT op INTO route FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
      AND op->>'lifecycle'='active' AND op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      AND op#>>'{stockBinding,effect}'=image->>'effect' AND op#>>'{stockBinding,familyId}'=image->>'entity'
      AND op#>>'{effect,capability,targetId}'=current_setting('north_star.creation_action',true);
  IF route IS NULL OR NOT north_star_internal.stock_route_permitted(a.release_id,route,a.company_id) OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  effect:=route#>>'{stockBinding,effect}';
  PERFORM north_star_internal.stock_check_fresh(a.company_id,effect,g);
  SELECT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,a.company_id)) INTO enrolled;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=route#>>'{stockBinding,familyId}';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',route#>>'{effect,capability,targetId}',g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=image->'lines'->source_key;
    IF line IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,
       row_image->>(cols->>'postingRole'),row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),
       (row_image->>(cols->>'quantityDelta'))::numeric,(row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,
       row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',
       line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,line->>'transactionLine',line->>'reversal')
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id)
    VALUES(t,e,a.company_id,(row_image->>'record_id')::uuid,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,
      CASE WHEN effect<>'transfer' THEN effect WHEN (line->>'quantity')::numeric<0 THEN 'transferOut' ELSE 'transferIn' END,
      'quantityOnly',(line->>'item')::uuid,(line->>'location')::uuid,line->>'unit',(line->>'quantity')::numeric,
      (image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid);
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF enrolled THEN
    IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,a.company_id)
      AND north_star_internal.ledger_business_day(a.company_id,(image->>'effectiveAt')::timestamptz)>=c.books_start)
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    IF effect<>'transfer' OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,a.company_id,tx)
      GROUP BY m.source_line_id,m.item_id,m.base_unit_id HAVING count(*)<>2 OR sum(m.quantity_delta)<>0
        OR count(DISTINCT m.location_id)<>2 OR count(m.reversal_of_movement_id)<>0)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.stock_accounting_obligations VALUES(t,e,a.company_id,tx);
    INSERT INTO platform.stock_accounting_outcomes VALUES(t,e,a.company_id,tx,'neutralTransfer'); END IF; END $$;

CREATE FUNCTION north_star_internal.stock_legacy_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.inventory_legacy_grants a JOIN platform.semantic_operation_receipts s
      USING (tenant_id,environment_id,principal_id,release_id) JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
    WHERE (a.grant_id,s.invocation_id,s.action_id,s.mutation_result->>'transactionId')=
      (NEW.grant_id,NEW.invocation_id,NEW.action_id,NEW.transaction_id::text)
      AND EXISTS (SELECT FROM platform.trust_business_change_documents d WHERE
        (d.tenant_id,d.environment_id,d.invocation_id,d.record_id,d.revision)=(a.tenant_id,a.environment_id,s.invocation_id,
          a.reviewed->>'record',(a.reviewed->>'revision')::bigint+1))
      AND i.action_id=s.action_id AND i.outcome='SUCCEEDED' AND i.channel=a.channel AND i.execution_principal_id=a.principal_id AND a.human_id=
        coalesce(i.approving_human_id,CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END)
      AND (SELECT array_agg(m.movement_id ORDER BY m.movement_id) FROM platform.inventory_movement_facts m WHERE
        (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id))
        =(SELECT array_agg((v->>'movementId')::uuid ORDER BY (v->>'movementId')::uuid) FROM jsonb_array_elements(s.mutation_result->'movements') v))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER stock_legacy_receipt AFTER INSERT ON platform.inventory_legacy_posts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_legacy_receipt();

CREATE OR REPLACE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); answer jsonb; BEGIN
  IF north_star_internal.inventory_valued_route(op,c,r) IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(CASE WHEN m.effect IN ('issue','return') THEN
      a.grant_id IS NULL OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
    ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR m.disposition<>'quantityOnly' END) THEN NULL ELSE
    coalesce(jsonb_object_agg(m.movement_id,CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END),'{}') END
    INTO answer FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c);
  RETURN CASE WHEN answer IS NOT NULL THEN jsonb_build_object('facts',answer,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)) END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_route_permitted(uuid,jsonb,uuid),north_star_internal.stock_cutover_key(uuid,uuid,uuid),north_star_internal.stock_enrol_company(uuid,uuid,uuid),
  north_star_internal.stock_movement_complete(),north_star_internal.stock_legacy_receipt(),north_star_internal.stock_check_fresh(uuid,text,uuid),
  platform.stock_attest_legacy(uuid,uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,text,jsonb),platform.stock_finish_legacy(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_movement_complete() TO north_star_module_materializer;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_check_fresh(uuid,text,uuid) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.stock_finish_legacy(uuid,uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.stock_attest_legacy(uuid,uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,text,jsonb) TO north_star_approval_issuer;
