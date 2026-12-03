-- G12 slice 2. Company posting destinations and the earned period of supplied lines.
CREATE TABLE platform.ledger_account_maps (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  version bigint NOT NULL DEFAULT 0 CHECK (version >= 0),
  PRIMARY KEY (tenant_id, environment_id, company_id),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies
);
CREATE TABLE platform.ledger_account_bindings (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  role_id text NOT NULL REFERENCES platform.ledger_core_roles,
  qualifier text, currency_code text REFERENCES platform.ledger_currencies, account_id uuid NOT NULL,
  CHECK (qualifier IS NULL OR role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')),
  UNIQUE NULLS NOT DISTINCT (tenant_id, environment_id, company_id, role_id, qualifier, currency_code),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_account_maps,
  FOREIGN KEY (tenant_id, environment_id, qualifier) REFERENCES platform.tax_components,
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts
);
CREATE TABLE platform.ledger_account_map_receipts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, version bigint NOT NULL,
  grant_id uuid NOT NULL UNIQUE, role_id text NOT NULL, qualifier text, currency_code text,
  prior_account_id uuid, account_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, version),
  FOREIGN KEY (tenant_id, environment_id, grant_id) REFERENCES platform.ledger_approval_grants,
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_account_maps
);
CREATE TRIGGER ledger_account_map_receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ledger_account_map_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_number_immutable();
ALTER TABLE platform.ledger_account_maps ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_account_maps FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_account_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_account_bindings FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_account_map_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_account_map_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.ledger_account_maps, platform.ledger_account_bindings, platform.ledger_account_map_receipts FROM PUBLIC, north_star_runtime;

-- Only a newly provisioned ledger company creates a map. An existing company
-- with a missing map must fail before resolving accounts.
CREATE FUNCTION north_star_internal.ledger_create_company_map() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  INSERT INTO platform.ledger_account_maps(tenant_id, environment_id, company_id)
    VALUES (NEW.tenant_id, NEW.environment_id, NEW.company_id);
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_create_company_map() FROM PUBLIC;
CREATE TRIGGER ledger_companies_create_map AFTER INSERT ON platform.ledger_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_create_company_map();
INSERT INTO platform.ledger_account_maps(tenant_id, environment_id, company_id)
  SELECT tenant_id, environment_id, company_id FROM platform.ledger_companies;

CREATE FUNCTION platform.ledger_apply_map_put(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; access record; prior_version bigint;
  account platform.ledger_accounts; prior_account uuid; role_key text := args->>'roleId';
  component text := nullif(args->>'qualifier',''); currency text := nullif(args->>'currency',''); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF (jsonb_typeof(input) = 'object' AND input - 'recordId' - 'expectedRevision' - 'arguments' = '{}'
      AND jsonb_typeof(input->'expectedRevision') = 'number' AND input->>'expectedRevision' ~ '^[1-9][0-9]{0,17}$'
      AND pg_input_is_valid(input->>'recordId','uuid') AND jsonb_typeof(args) = 'object'
      AND args - 'roleId' - 'qualifier' - 'currency' - 'accountId' - 'expectedVersion' = '{}'
      AND pg_input_is_valid(args->>'accountId','uuid') AND role_key IS NOT NULL
      AND args->>'expectedVersion' ~ '^(0|[1-9][0-9]{0,17})$') IS NOT TRUE THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key,'northstar.ledger:capability.ledger_map_put',
    released,expected_fence,operation,request_key,input,channel);
  SELECT * INTO access FROM north_star_internal.ledger_operation_access(company,released,expected_fence,true);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || access.policy_epoch THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF access.revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company)
    AND c.books_start IS NOT NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  SELECT m.version INTO prior_version FROM platform.ledger_account_maps m
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF prior_version <> (args->>'expectedVersion')::bigint THEN RAISE EXCEPTION 'ledger.priorChanged'; END IF;
  SELECT * INTO account FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(args->>'accountId')::uuid) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  IF NOT account.active THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
  IF account.kind_role_id <> role_key THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF;
  IF component IS NOT NULL AND (role_key NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
      OR NOT EXISTS (SELECT FROM platform.tax_components c WHERE (c.tenant_id,c.environment_id,c.component_id)=(t,e,component))) THEN
    RAISE EXCEPTION 'ledger.invalidQualifier'; END IF;
  IF currency IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code=currency) THEN
    RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  SELECT b.account_id INTO prior_account FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,role_key)
      AND (b.qualifier,b.currency_code) IS NOT DISTINCT FROM (component,currency);
  INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
    VALUES (t,e,company,role_key,component,currency,account.account_id)
    ON CONFLICT (tenant_id,environment_id,company_id,role_id,qualifier,currency_code) DO UPDATE SET account_id=EXCLUDED.account_id;
  UPDATE platform.ledger_account_maps m SET version=prior_version+1 WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  INSERT INTO platform.ledger_account_map_receipts VALUES (t,e,company,prior_version+1,grant_key,role_key,component,currency,prior_account,account.account_id);
  RETURN jsonb_build_object('invocationId',invocation,'policyVersion',policy_version,'revision',access.revision,'changes',jsonb_build_array(
    jsonb_build_object('fact','accountId','old',prior_account,'new',account.account_id),
    jsonb_build_object('fact','mapVersion','old',prior_version::text,'new',(prior_version+1)::text))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_apply_map_put(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_map_put(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

ALTER TABLE platform.open_item_supplied_lines ADD COLUMN earned_through date CHECK (isfinite(earned_through));
CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;

CREATE OR REPLACE FUNCTION platform.open_item_supply_lines(supplier text, operation text, request_key uuid,
  rows jsonb, withdrawn uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key); changed integer; BEGIN
  IF invocation IS NULL OR supplier !~ '^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$'
     OR supplier LIKE 'northstar.openitem:%' THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)
        AND s.supplier = open_item_supply_lines.supplier AND s.released_at IS NULL AND s.issued_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> array_length(withdrawn, 1) THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF; END IF;
  <<supply>> BEGIN
    INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id, line_id,
        line_revision, counterparty_id, currency, supplier, supply_key, sources, use_fences, invocation_id, earned_through)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END; END $$;

-- Only identifiers from the active release enter the dynamic statements. JSON
-- member access permits optional declaration fields without interpolating values.
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; tax jsonb := binding->'tax'; posting jsonb := item->'posting';
  header jsonb; child jsonb; rel jsonb; fields jsonb; cells jsonb; children jsonb; facts jsonb; BEGIN
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') INTO fields FROM jsonb_array_elements(header->'columns') c;
  EXECUTE format('SELECT to_jsonb(h) || jsonb_build_object(''currentWrite'', xmin = pg_current_xact_id_if_assigned()::xid)
    FROM north_star_module.%I h WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    header->>'physicalTableName') INTO cells USING t,e,item_id,company;
  IF cells IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := jsonb_build_object('revision',cells->'revision','currentWrite',cells->'currentWrite',
    'state',cells->(fields->>(item->>'stateFieldId')), 'currency',cells->(fields->>(item->>'currencyFieldId')),
    'day',cells->(fields->>(posting->>'documentDateFieldId')), 'taxPoint',cells->(fields->>(tax->>'taxPointFieldId')),
    'subtotal',cells->(fields->>(item->>'subtotalFieldId')), 'total',cells->(fields->>(item->>'totalFieldId')),
    'taxTotal',cells->(fields->>(tax->>'taxTotalFieldId')));
  IF item ? 'lines' THEN
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}'
      AND r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=item->>'entityId' AND r->>'sourceEntityId'=item#>>'{lines,entityId}';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
    SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') INTO fields FROM jsonb_array_elements(child->'columns') c;
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''lineId'',record_id,''base'',to_jsonb(l)->>$5,
      ''role'',CASE WHEN $6::text IS NULL THEN $7 ELSE to_jsonb(l)->>$6 END,''code'',to_jsonb(l)->>$8,
      ''reason'',btrim(to_jsonb(l)->>$9),''exemptComponents'',to_jsonb(l)->>$10) ORDER BY record_id),''[]'')
      FROM north_star_module.%I l WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
      child->>'physicalTableName',rel#>>'{relationColumn,physicalName}') INTO children USING t,e,item_id,company,
      fields->>(item#>>'{lines,amountFieldId}'), fields->>(posting#>>'{counterRole,lineRoleFieldId}'), posting#>>'{counterRole,defaultRoleId}',
      fields->>(tax->>'lineTaxCodeFieldId'),fields->>(tax->>'lineExemptionReasonFieldId'),fields->>(tax->>'lineExemptComponentsFieldId');
  ELSE
    children := jsonb_build_array(jsonb_build_object('base',cells->(fields->>(item->>'amountFieldId')),
      'role',posting#>>'{counterRole,defaultRoleId}')); END IF;
  RETURN facts || jsonb_build_object('lines',children); END $$;

-- Resolve the legs and construct the confirmation from the same function for
-- both preview and post. Positive qualified legs always require their component.
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; posting jsonb := item->'posting'; currency text := facts->>'currency';
  day date := (facts->>'day')::date; period platform.ledger_companies; map_version bigint; minor smallint;
  subtotal numeric; tax numeric; total numeric; control text; disposition text; leg record; account uuid; candidates uuid[];
  legs jsonb := '[]'; plan jsonb; BEGIN
  SELECT * INTO period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company);
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  IF map_version IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF (item->>'scale')::int > minor OR (binding ? 'tax' AND (item->>'scale')::int <> minor) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
  IF day > north_star_internal.ledger_business_day(company,statement_timestamp()) THEN RAISE EXCEPTION 'openItemPost.forwardDate'; END IF;
  IF day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %',period.closed_through; END IF;
  IF day < period.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  control := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
  IF control IS NULL OR item->>'direction' IS DISTINCT FROM 'receivable' OR posting IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE NOT EXISTS (SELECT FROM platform.ledger_core_roles r
      WHERE r.role_id=l->>'role' AND r.control_subledger_id IS NULL AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
        AND posting#>'{counterRole,allowedRoleIds}' ? r.role_id)) THEN RAISE EXCEPTION 'openItemPost.lineRoleInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l->>'base' IS NULL OR (l->>'base')::numeric < 0) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  SELECT coalesce(sum((c->>'tax')::numeric),0) INTO tax FROM jsonb_array_elements(components) c;
  IF subtotal IS NULL THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  total := subtotal + tax;
  disposition := CASE WHEN period.books_start IS NULL THEN 'booksNotStarted' WHEN total=0 THEN 'zeroTotal' ELSE 'posted' END;
  IF disposition='posted' THEN
    FOR leg IN SELECT * FROM (
      SELECT l->>'role' AS role_id,NULL::text AS qualifier,sum((l->>'base')::numeric) AS amount FROM jsonb_array_elements(facts->'lines') l GROUP BY 1
      UNION ALL SELECT 'northstar.ledger:role.tax_payable',c->>'componentId',(c->>'tax')::numeric FROM jsonb_array_elements(components) c
      UNION ALL SELECT 'northstar.ledger:role.receivable',NULL,total
    ) amounts WHERE amounts.amount>0 ORDER BY role_id,qualifier LOOP
      SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
        WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
          AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
          AND (b.currency_code=currency OR b.currency_code IS NULL)
        ORDER BY b.currency_code NULLS LAST LIMIT 1;
      IF account IS NULL AND leg.qualifier IS NULL THEN
        SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active;
        IF cardinality(candidates)>1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF;
        account := candidates[1]; END IF;
      IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % %',leg.role_id,coalesce(leg.qualifier,''); END IF;
      IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.kind_role_id)=
          (t,e,company,account,leg.role_id) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
      legs := legs || jsonb_build_array(jsonb_build_object('accountId',account,'roleId',leg.role_id,'qualifier',leg.qualifier,
        'amount',north_star_internal.ledger_minor_units(leg.amount,minor)::text,'side',CASE WHEN leg.role_id='northstar.ledger:role.receivable' THEN control
          WHEN control='D' THEN 'C' ELSE 'D' END)); END LOOP; END IF;
  plan := jsonb_build_object('tenant',t,'environment',e,'company',company,'entity',item->>'entityId','recordId',item_id,
    'currency',currency,'date',day,'mapVersion',map_version,'disposition',disposition,'legs',legs,'total',total::text);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- The released operation's issue permission scopes this read of the draft.
CREATE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := op->'openItem'; tax := binding->'tax';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'),item_id,company);
  -- First use provisions the period and map together; an existing period never repairs a missing map.
  IF NOT EXISTS (SELECT FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company)) THEN
    PERFORM north_star_internal.ledger_provision_company(company); END IF;
  IF tax IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF (binding#>>'{item,scale}')::int <> minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',component,'scope','line','lineId',l->>'lineId','reason',l->>'reason')),'[]')
      INTO exemptions FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
      regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component<>'';
    SELECT north_star_internal.tax_compute_document(company,tax->>'direction',tax->>'effect',facts->>'currency',(facts->>'taxPoint')::date,
      (facts->>'day')::date,(binding#>>'{item,scale}')::int,
      (SELECT jsonb_agg(jsonb_build_object('lineId',l->>'lineId','code',l->>'code','base',l->>'base')) FROM jsonb_array_elements(facts->'lines') l),
      exemptions) INTO assessment; END IF;
  RETURN north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]')); END $$;

-- Keep the original executable body for released floor-15 issues and for
-- withdrawals, which reverse the actual entry irrespective of today's map.
ALTER FUNCTION platform.open_item_post(uuid,uuid,text,uuid) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post(uuid,uuid,text,uuid) FROM PUBLIC, north_star_runtime;

CREATE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; tax jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; assessment platform.document_tax_assessments; components jsonb := '[]'; subtotal numeric; tax_sum numeric := 0;
  plan jsonb; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' THEN
    PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    RETURN; END IF;
  IF g.capability_id <> 'northstar.openitem:capability.open_item_issue' THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; tax := binding->'tax';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  IF (facts->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (facts->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1
      OR facts->>'state' IS DISTINCT FROM (CASE WHEN (facts->>'total')::numeric=0 THEN item#>>'{states,settled}' ELSE item#>>'{states,open}' END)
      THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE
      (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id)=(t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  PERFORM FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  PERFORM FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,open_item_post.item_id)
      AND s.released_at IS NULL AND (s.earned_through IS NULL OR s.earned_through > (facts->>'day')::date)) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  IF tax IS NOT NULL THEN
    SELECT a.* INTO assessment FROM platform.document_tax_assessments a WHERE
      (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id,a.invocation_id,a.company_id)=(t,e,item->>'entityId',item_id,g.invocation_id,company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id));
    IF NOT FOUND OR (assessment.currency_code,assessment.scale,assessment.direction,assessment.effect,assessment.subtotal,assessment.tax_point)
        IS DISTINCT FROM (facts->>'currency',(item->>'scale')::int,'output'::text,tax->>'effect',subtotal,
          coalesce(facts->>'taxPoint',facts->>'day')::date)
        OR assessment.tax_point_source IS DISTINCT FROM (CASE WHEN facts->>'taxPoint' IS NULL THEN 'documentDate' ELSE 'declared' END)
        THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l FULL JOIN
        (SELECT d.line_id,d.base,c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id,environment_id,code_id)
          WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) assessed
        ON assessed.line_id=(l->>'lineId')::uuid
        WHERE assessed.line_id IS NULL OR l IS NULL OR assessed.base IS DISTINCT FROM (l->>'base')::numeric
          OR assessed.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF EXISTS (SELECT FROM
        (SELECT (l->>'lineId')::uuid AS line_id, component AS component_id, l->>'reason' AS reason
          FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
            regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component <> '') stored
        FULL JOIN (SELECT c.line_id,c.component_id,c.exemption_scope,c.exemption_reason FROM platform.document_tax_line_components c
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope IS NOT NULL) assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,components);
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF plan->>'disposition'='posted' THEN
    entry := north_star_internal.ledger_write_entry(company,'posting',jsonb_build_object('civil',facts->>'day'),facts->>'currency',plan->'legs',
      jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
        'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
        'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)); END IF;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,entry,facts->>'currency',nullif(plan->>'disposition','posted')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb),
  north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid), platform.open_item_post_preview(uuid,text,uuid,uuid),
  platform.open_item_post(uuid,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_post_preview(uuid,text,uuid,uuid), platform.open_item_post(uuid,uuid,text,uuid) TO north_star_runtime;

CREATE OR REPLACE FUNCTION platform.open_item_assess_tax(grant_key uuid, company uuid, entity text, record uuid,
  requested_direction text, requested_effect text, currency text, declared_point date, document_date date,
  doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  IF north_star_internal.open_item_post_binding(g.release_id,g.operation_id,g.capability_id)->>'bindingVersion'='openItem.issue/v2'
     AND NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code=currency AND c.minor_unit=doc_scale) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  RETURN north_star_internal.tax_assess_document(company, entity, record, g.invocation_id, requested_direction,
    requested_effect, currency, declared_point, document_date, doc_scale, lines, exemptions); END $$;
