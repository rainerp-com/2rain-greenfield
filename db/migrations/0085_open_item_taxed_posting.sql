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
