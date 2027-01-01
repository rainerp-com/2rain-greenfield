-- COMPANY-2, part 1 (docs/execution/packets/COMPANY-2.md): a company is set up whole, in the write that makes it.
--
-- A company takes goods in only with its row in platform.inventory_posting_configurations, and the installer wrote one
-- for the first company alone. Now the write that makes a company, or brings one back from the archive, calls
-- north_star_internal.company_set_up at its end and in its own transaction: both are there, or neither. A company that is there
-- already gets its row at the start and after every switch of a version.
--
-- Which type is the company stands in the storage plan (`legalEntityMaster`), never in a name. Our own check of a version
-- makes companies too; the program does not call this for them, and nothing here asks who the person is.
--
-- No table, login, role or clock. A company without a clock of its own follows the business, as it always did (0073).

-- The stock engine's part: the row, where there is none. The settings are those of the first company, the oldest row, but
-- one: a new company never begins with stock below zero allowed, whatever the first one has. Never changes a row.
-- The caller holds the live version (the write's fence, or the lock of the switch), so the root stays the live one.
CREATE FUNCTION north_star_internal.company_stock_begin(t uuid, e uuid, company uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE first platform.inventory_posting_configurations; root text; BEGIN
  IF EXISTS (SELECT FROM platform.inventory_posting_configurations c
      WHERE (c.tenant_id, c.environment_id, c.legal_entity_id) = (t, e, company)) THEN RETURN false; END IF;
  SELECT * INTO first FROM platform.inventory_posting_configurations c WHERE (c.tenant_id, c.environment_id) = (t, e)
    ORDER BY c.updated_at, c.legal_entity_id LIMIT 1;
  -- No company keeps stock here: there is nothing to copy, and no clock is asked for.
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT FROM north_star_internal.business_calendar_at(t, e, company, transaction_timestamp())) THEN
    RAISE EXCEPTION 'calendar.undeclared'; END IF;
  SELECT r.content_hash INTO root FROM platform.active_release_pointers p
    JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id) WHERE (p.tenant_id, p.environment_id) = (t, e);
  IF root IS NULL THEN RAISE EXCEPTION 'companySetup.notLive'; END IF;
  INSERT INTO platform.inventory_posting_configurations (tenant_id, environment_id, legal_entity_id, contract_release_root,
      configuration_version, negative_stock, maximum_backdate_days, adjustment_reason_requirement, transfer_reason_requirement,
      count_reason_requirement, correction_reason_requirement, rebaseline_reason_requirement, adjustment_approval_threshold,
      transfer_approval_threshold, count_approval_threshold, correction_approval_threshold, rebaseline_approval_threshold)
    VALUES (t, e, company, root, first.configuration_version, 'reject', first.maximum_backdate_days,
      first.adjustment_reason_requirement, first.transfer_reason_requirement, first.count_reason_requirement,
      first.correction_reason_requirement, first.rebaseline_reason_requirement, first.adjustment_approval_threshold,
      first.transfer_approval_threshold, first.count_approval_threshold, first.correction_approval_threshold,
      first.rebaseline_approval_threshold)
    ON CONFLICT (tenant_id, environment_id, legal_entity_id) DO NOTHING;
  RETURN FOUND; END $$;

-- What the write calls, last. It takes an ID and works out the rest; what it added is its answer.
-- Only for a live company that this very transaction wrote: age(xmin)<=0, for a record made inside a savepoint has the
-- number of the savepoint (as 0242). That lets one through which somebody else finished a moment ago; it then only adds
-- what is lacking.
CREATE FUNCTION north_star_internal.company_set_up(company uuid) RETURNS text[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  master jsonb; written boolean; BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'companySetup.scope' USING ERRCODE = '42501'; END IF;
  SELECT v INTO master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v
    WHERE v ? 'legalEntityMaster';
  IF master IS NOT NULL THEN
    EXECUTE format('SELECT age(c.xmin)<=0 FROM north_star_module.%I c WHERE (c.tenant_id, c.environment_id, c.%I) = ($1, $2, $3) AND c.%I IS NULL',
      master->>'physicalTableName', master#>>'{recordIdentity,column}', master#>>'{archive,archivedAtColumn}')
      INTO written USING t, e, company; END IF;
  IF written IS NOT TRUE THEN RAISE EXCEPTION 'companySetup.notThisWrite' USING ERRCODE = '42501'; END IF;
  -- Each engine that keeps something beside a company has its line here, and knows no other.
  RETURN CASE WHEN north_star_internal.company_stock_begin(t, e, company) THEN ARRAY['stock'] ELSE '{}'::text[] END; END $$;

-- For companies that are there: those without their row, for the program to go through at a start and after a switch. It
-- passes by the ones that an unfinished check left, which only their change documents tell (`verification-leftovers.ts`).
CREATE FUNCTION north_star_internal.companies_set_up_missing(t uuid, e uuid) RETURNS TABLE (entity_id text, company uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE master jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.inventory_posting_configurations c WHERE (c.tenant_id, c.environment_id) = (t, e))
    THEN RETURN; END IF;
  SELECT v INTO master FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(
      north_star_internal.workflow_release_projection(t, e, p.release_id, 'storage-target')->'entities') v
    WHERE (p.tenant_id, p.environment_id) = (t, e) AND v ? 'legalEntityMaster';
  IF master IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE format('SELECT $3, m.%1$I FROM north_star_module.%2$I m WHERE (m.tenant_id, m.environment_id) = ($1, $2)
      AND m.%3$I IS NULL AND NOT EXISTS (SELECT FROM platform.inventory_posting_configurations c
        WHERE (c.tenant_id, c.environment_id, c.legal_entity_id) = ($1, $2, m.%1$I)) ORDER BY 2',
      master#>>'{recordIdentity,column}', master->>'physicalTableName', master#>>'{archive,archivedAtColumn}')
    USING t, e, master->>'entityId'; END $$;

REVOKE ALL ON FUNCTION north_star_internal.company_stock_begin(uuid, uuid, uuid), north_star_internal.company_set_up(uuid),
  north_star_internal.companies_set_up_missing(uuid, uuid) FROM PUBLIC;
-- The role that the record writer takes on for its write, a login of our own server that no person has. The function stands
-- in this schema because that role may use it already; `platform` it may not.
GRANT EXECUTE ON FUNCTION north_star_internal.company_set_up(uuid) TO north_star_module_runtime;
