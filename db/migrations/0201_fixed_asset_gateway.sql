-- FIXED-ASSETS-WIRING-1: the fixed-asset register (0191) reached from the
-- company page through the operation gateway. Every act is a confirmation-
-- class ledger operation on the company record: the apply consumes the
-- person's single-use grant (its trust invocation is the audit row), holds the
-- pinned release and the current policy epoch, requires the act's own ledger
-- permission on northstar.ledger:capability.fixed_assets and a live company,
-- and then calls the 0191 engine function, which checks everything again.
-- No posting math is added or changed: every amount is the engine's.
--
--   accounts   the company's accumulated-depreciation, depreciation-expense
--              and gain-or-loss accounts (assets_configure); a new version
--              each time, used by registrations from then on (an asset keeps
--              the accounts it was registered with: 0191 terms are frozen)
--   register   put a posted cost line in service as asset number N
--              (assets_configure; registration posts nothing)
--   run        confirm a month's depreciation of every due asset by the
--              digest of what the review showed (assets_depreciate). The run
--              and its lines are written with the grant; each line is then
--              posted in its own transaction (the writer's one-entry rule,
--              R4) by fixed_asset_run_post, only by the person who confirmed
--              it, at exactly the confirmed amount (the engine refuses
--              fixedAsset.previewChanged otherwise), once (0191's live index)
--   reverse    undo one asset's depreciation of one month (assets_depreciate)
--   dispose    dispose of an asset at the gain or loss the review showed
--              (assets_dispose; the engine refuses previewChanged otherwise)
--
-- The five engine grants are explicit-only (0192/0193): no role's "all"
-- (the shipped Admin included) holds a fixed-asset permission; the owner seat,
-- which names every permission, and a role that names one do.
--
-- Pre-tenant (ADR-0066): new tables and functions only; no existing body is
-- altered.

CREATE TABLE platform.fixed_asset_account_settings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  accumulated_account_id uuid NOT NULL,
  expense_account_id uuid NOT NULL,
  disposal_account_id uuid NOT NULL,
  set_by uuid NOT NULL,
  set_at timestamptz NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, version),
  FOREIGN KEY (tenant_id, environment_id, company_id, accumulated_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, expense_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, disposal_account_id) REFERENCES platform.ledger_accounts
);

-- The number a person types for an asset, one per asset, in its company.
CREATE TABLE platform.fixed_asset_numbers (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  asset_number integer NOT NULL CHECK (asset_number >= 1),
  asset_id uuid NOT NULL,
  description text NOT NULL CHECK (btrim(description) <> '' AND length(description) <= 200),
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, asset_number),
  UNIQUE (tenant_id, environment_id, company_id, asset_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, asset_id) REFERENCES platform.fixed_assets
);

CREATE TABLE platform.fixed_asset_runs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  month text NOT NULL CHECK (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  confirmed_digest text NOT NULL CHECK (confirmed_digest ~ '^[0-9a-f]{64}$'),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  confirmed_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, run_id)
);

CREATE TABLE platform.fixed_asset_run_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  period_index integer NOT NULL CHECK (period_index >= 1),
  amount bigint NOT NULL CHECK (amount >= 0),
  PRIMARY KEY (tenant_id, environment_id, company_id, run_id, asset_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, run_id) REFERENCES platform.fixed_asset_runs,
  FOREIGN KEY (tenant_id, environment_id, company_id, asset_id) REFERENCES platform.fixed_assets
);

ALTER TABLE platform.fixed_asset_account_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_account_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_numbers FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_runs FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_run_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_run_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.fixed_asset_account_settings, platform.fixed_asset_numbers, platform.fixed_asset_runs,
  platform.fixed_asset_run_lines FROM PUBLIC, north_star_runtime;

-- Append-only: no row changes or goes away.
CREATE FUNCTION north_star_internal.fixed_asset_gateway_frozen() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'fixedAsset.immutable'; END $$;
DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['fixed_asset_account_settings','fixed_asset_numbers','fixed_asset_runs','fixed_asset_run_lines'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW
      EXECUTE FUNCTION north_star_internal.fixed_asset_gateway_frozen()', name || '_frozen', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.ledger_append_only()', name || '_no_truncate', name); END LOOP; END $$;

-- The common head of every fixed-asset apply (bank_apply_head's shape, on the
-- fixed-asset capability): the input shape, the consumed grant, the pinned
-- release, the locked policy epoch, the act's permission and a live company
-- at the confirmed revision.
CREATE FUNCTION north_star_internal.fixed_asset_apply_head(grant_key uuid, capability text, permission text, released uuid,
  expected_fence bigint, operation text, request_key uuid, channel text, policy_version text, input jsonb, keys text[],
  OUT company uuid, OUT invocation uuid, OUT locked text, OUT stored bigint)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object'
     OR (input->'arguments') - keys <> '{}'
     OR EXISTS (SELECT FROM jsonb_each(input->'arguments') a WHERE jsonb_typeof(a.value) NOT IN ('string', 'null')) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, capability, released, expected_fence, operation,
    request_key, input, channel);
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id());
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.' || permission,
      'northstar.ledger:capability.fixed_assets') THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  stored := north_star_internal.ledger_company_live(company, true);
  IF stored IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF; END $$;

-- A page argument: trimmed text, or NULL when empty or absent.
CREATE FUNCTION north_star_internal.fixed_asset_arg(args jsonb, key text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(btrim(args->>key), '') $$;

-- A decimal typed on the page in a currency's minor unit (bank_amount's rule).
CREATE FUNCTION north_star_internal.fixed_asset_minor(value text, currency text) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE exponent smallint; parts text[]; BEGIN
  SELECT c.minor_unit INTO exponent FROM platform.ledger_currencies c WHERE c.currency_code = currency;
  parts := regexp_match(btrim(coalesce(value, '')), '^([-]?)([0-9]{1,15})(?:[.]([0-9]+))?$');
  IF exponent IS NULL OR parts IS NULL OR char_length(coalesce(parts[3], '')) > exponent
     OR char_length(parts[2] || rpad(coalesce(parts[3], ''), exponent, '0')) > 16 THEN
    RAISE EXCEPTION 'fixedAsset.amountInvalid: %', coalesce(value, ''); END IF;
  RETURN ((CASE parts[1] WHEN '-' THEN '-' ELSE '' END) || parts[2] || rpad(coalesce(parts[3], ''), exponent, '0'))::bigint; END $$;

-- Minor units shown as a decimal in the currency's minor unit.
CREATE FUNCTION north_star_internal.fixed_asset_decimal(amount bigint, currency text) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE exponent smallint; digits text; BEGIN
  IF amount IS NULL THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO exponent FROM platform.ledger_currencies c WHERE c.currency_code = currency;
  IF exponent IS NULL THEN RAISE EXCEPTION 'fixedAsset.amountInvalid'; END IF;
  IF exponent = 0 THEN RETURN amount::text; END IF;
  digits := lpad(abs(amount)::text, exponent + 1, '0');
  RETURN CASE WHEN amount < 0 THEN '-' ELSE '' END || left(digits, -exponent) || '.' || right(digits, exponent); END $$;

-- An account of this company named by its code; never another company's.
CREATE FUNCTION north_star_internal.fixed_asset_code(company uuid, code text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE found uuid; BEGIN
  SELECT a.account_id INTO found FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, btrim(coalesce(code, '')));
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.accountUnknown: %', coalesce(code, ''); END IF;
  RETURN found; END $$;

-- An asset of this company named by its number; never another company's.
CREATE FUNCTION north_star_internal.fixed_asset_by_number(company uuid, number text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE found uuid; BEGIN
  IF coalesce(number, '') !~ '^[1-9][0-9]{0,8}$' THEN RAISE EXCEPTION 'fixedAsset.assetUnknown: %', coalesce(number, ''); END IF;
  SELECT n.asset_id INTO found FROM platform.fixed_asset_numbers n
    WHERE (n.tenant_id, n.environment_id, n.company_id, n.asset_number)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, number::integer);
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.assetUnknown: %', number; END IF;
  RETURN found; END $$;

-- The company's current account choice, or NULL.
CREATE FUNCTION north_star_internal.fixed_asset_settings(company uuid) RETURNS platform.fixed_asset_account_settings
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.* FROM platform.fixed_asset_account_settings s
    WHERE (s.tenant_id, s.environment_id, s.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
    ORDER BY s.version DESC LIMIT 1 $$;

-- What a run of `month` would post: the engine's own preview of every asset,
-- each with its number, and the digest of exactly those rows. Any change to
-- any asset's row (a new asset, a period posted or reversed, a disposal)
-- changes the digest. `closed`: the month is not open for posting.
CREATE FUNCTION north_star_internal.fixed_asset_run_plan(company uuid, month text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  preview jsonb := platform.fixed_asset_preview(company, month, 'depreciate'); rows jsonb; month_end date; closed boolean; BEGIN
  SELECT coalesce(jsonb_agg(r || jsonb_build_object('assetNumber', n.asset_number, 'description', n.description,
      'shown', north_star_internal.fixed_asset_decimal((r->>'amount')::bigint, r->>'currency'))
      ORDER BY n.asset_number NULLS LAST, r->>'assetId'), '[]')
    INTO rows FROM jsonb_array_elements(preview->'assets') r
    LEFT JOIN platform.fixed_asset_numbers n
      ON (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, (r->>'assetId')::uuid);
  month_end := (north_star_internal.fixed_asset_month(month) + interval '1 month' - interval '1 day')::date;
  SELECT c.books_start IS NULL OR month_end < c.books_start OR coalesce(c.closed_through >= month_end, false) INTO closed
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  RETURN jsonb_build_object('month', month, 'rows', rows, 'closed', coalesce(closed, true),
    'due', (SELECT count(*) FROM jsonb_array_elements(rows) r WHERE r->>'status' = 'due'),
    'digest', encode(sha256(convert_to(jsonb_build_array('fixed-asset-run/v1', month, rows)::text, 'UTF8')), 'hex')); END $$;

-- The register as a person reads it: every asset with its number,
-- description, cost, depreciation to date, net book value and status.
CREATE FUNCTION north_star_internal.fixed_asset_register_rows(company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  RETURN (SELECT coalesce(jsonb_agg(r || jsonb_build_object('assetNumber', n.asset_number, 'description', n.description,
      'status', CASE WHEN r->>'disposedOn' IS NOT NULL THEN 'disposed'
        WHEN (r->>'periodsPosted')::integer >= (r->>'lifeMonths')::integer THEN 'fully depreciated' ELSE 'in service' END,
      'costShown', north_star_internal.fixed_asset_decimal((r->>'cost')::bigint, r->>'currency'),
      'accumulatedShown', north_star_internal.fixed_asset_decimal((r->>'accumulated')::bigint, r->>'currency'),
      'netShown', north_star_internal.fixed_asset_decimal((r->>'netBookValue')::bigint, r->>'currency'))
      ORDER BY n.asset_number NULLS LAST, r->>'assetId'), '[]')
    FROM jsonb_array_elements(platform.fixed_asset_read(company)) r
    LEFT JOIN platform.fixed_asset_numbers n
      ON (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, (r->>'assetId')::uuid)); END $$;

-- The review read of every fixed-asset Task, as the signed-in person: the
-- pointer at the pinned fence, a live company and one of the fixed-asset
-- permissions (each kind then needs its act's own, through the engine).
--   register  the register and the company's account choice
--   run       args {month}: the run plan and its digest
--   reverse   args {assetNumber, month}: the posting the reversal mirrors
--   dispose   args {assetNumber, date, proceeds}: the disposal's lines, gain
--   accounts  args {accumulatedAccountCode, expenseAccountCode,
--             disposalAccountCode}: each account as it resolves
--   put       args {entryNumber, lineNumber, residual}: the cost line
CREATE FUNCTION platform.fixed_asset_review(company uuid, released uuid, pinned_fence bigint, kind text, args jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  revision bigint; s platform.fixed_asset_account_settings; a platform.fixed_assets; asset uuid; live platform.fixed_asset_depreciations;
  accumulated bigint; proceeds bigint; gain bigint; account uuid; line record; k integer; result jsonb; BEGIN
  PERFORM north_star_internal.fixed_asset_principal();
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  revision := north_star_internal.ledger_company_live(company, false);
  IF revision IS NULL OR NOT (
      north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_dispose', 'northstar.ledger:capability.fixed_assets')) THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF jsonb_typeof(coalesce(args, '{}')) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  args := coalesce(args, '{}');
  s := north_star_internal.fixed_asset_settings(company);
  IF kind = 'register' THEN
    -- fixed_asset_read requires depreciate or configure; a dispose-only
    -- holder reads the register through the dispose review below.
    RETURN jsonb_build_object('revision', revision, 'register', CASE WHEN
      north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
      THEN north_star_internal.fixed_asset_register_rows(company) END,
      'accounts', CASE WHEN s.version IS NULL THEN NULL ELSE (SELECT jsonb_agg(jsonb_build_object('slot', slot, 'code', x.account_code,
        'label', x.label) ORDER BY n) FROM unnest(ARRAY['accumulated','expense','disposal'],
          ARRAY[s.accumulated_account_id, s.expense_account_id, s.disposal_account_id]) WITH ORDINALITY u(slot, id, n)
        JOIN platform.ledger_accounts x ON (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, u.id)) END);
  ELSIF kind = 'run' THEN
    RETURN north_star_internal.fixed_asset_run_plan(company, north_star_internal.fixed_asset_arg(args, 'month'))
      || jsonb_build_object('revision', revision);
  ELSIF kind = 'reverse' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_depreciate');
    asset := north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset);
    k := north_star_internal.fixed_asset_period_index(a.in_service,
      north_star_internal.fixed_asset_month(north_star_internal.fixed_asset_arg(args, 'month')));
    SELECT * INTO live FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, asset, k) AND d.reversed_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.notPosted'; END IF;
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'periodIndex', k,
      'periodEnd', to_char(live.period_end, 'YYYY-MM-DD'), 'currency', live.currency_code,
      'amount', north_star_internal.fixed_asset_decimal(live.amount, live.currency_code),
      'expenseCode', (SELECT x.account_code FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.expense_account_id)),
      'accumulatedCode', (SELECT x.account_code FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.accumulated_account_id)));
  ELSIF kind = 'dispose' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_dispose');
    asset := north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset);
    IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
    SELECT coalesce(sum(d.amount), 0) INTO accumulated FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, asset) AND d.reversed_at IS NULL;
    proceeds := north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'proceeds'), '0'), a.currency_code);
    IF proceeds < 0 THEN RAISE EXCEPTION 'fixedAsset.amountInvalid: %', args->>'proceeds'; END IF;
    gain := proceeds - (a.cost - accumulated);
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'currency', a.currency_code,
      'cost', north_star_internal.fixed_asset_decimal(a.cost, a.currency_code),
      'accumulated', north_star_internal.fixed_asset_decimal(accumulated, a.currency_code),
      'proceeds', north_star_internal.fixed_asset_decimal(proceeds, a.currency_code),
      'gain', north_star_internal.fixed_asset_decimal(gain, a.currency_code),
      'disposalCode', (SELECT x.account_code FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.disposal_account_id)));
  ELSIF kind = 'accounts' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    result := '[]';
    FOR line IN SELECT * FROM (VALUES ('accumulated', 'accumulatedAccountCode', 1), ('expense', 'expenseAccountCode', 2),
        ('disposal', 'disposalAccountCode', 3)) v(slot, arg, n) ORDER BY n LOOP
      account := north_star_internal.fixed_asset_code(company, north_star_internal.fixed_asset_arg(args, line.arg));
      result := result || jsonb_build_array((SELECT jsonb_build_object('slot', line.slot, 'code', x.account_code, 'label', x.label,
        'kind', x.kind_role_id) FROM platform.ledger_accounts x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account))); END LOOP;
    RETURN jsonb_build_object('revision', revision, 'accounts', result, 'version', s.version);
  ELSIF kind = 'put' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    IF s.version IS NULL THEN RAISE EXCEPTION 'fixedAsset.accountsNotSet'; END IF;
    SELECT l.amount, l.side, l.currency_code, x.entry_id, to_char(x.accounting_date, 'YYYY-MM-DD') AS day, acct.account_code, acct.kind_role_id
      INTO line FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
      JOIN platform.ledger_accounts acct ON (acct.tenant_id, acct.environment_id, acct.company_id, acct.account_id)
        = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
        AND x.entry_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'entryNumber'), '')
        AND l.line_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'lineNumber'), '');
    IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
    RETURN jsonb_build_object('revision', revision, 'date', line.day, 'currency', line.currency_code,
      'cost', north_star_internal.fixed_asset_decimal(line.amount, line.currency_code), 'side', line.side,
      'accountCode', line.account_code, 'accountKind', line.kind_role_id,
      'residual', north_star_internal.fixed_asset_decimal(north_star_internal.fixed_asset_minor(
        coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code), line.currency_code)); END IF;
  RAISE EXCEPTION 'ledger.invalidOperation'; END $$;

-- 1. The company's accounts: input arguments {accumulatedAccountCode,
-- expenseAccountCode, disposalAccountCode}, each a code of THIS company of
-- the kind the engine takes (0191 fixed_asset_account).
CREATE FUNCTION platform.ledger_apply_fixed_asset_accounts(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  h record; args jsonb := input->'arguments'; accumulated uuid; expense uuid; disposal uuid;
  prior platform.fixed_asset_account_settings; next_version integer; BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_accounts',
    'assets_configure', released, expected_fence, operation, request_key, channel, policy_version, input,
    ARRAY['accumulatedAccountCode','expenseAccountCode','disposalAccountCode']);
  accumulated := north_star_internal.fixed_asset_code(h.company, north_star_internal.fixed_asset_arg(args, 'accumulatedAccountCode'));
  expense := north_star_internal.fixed_asset_code(h.company, north_star_internal.fixed_asset_arg(args, 'expenseAccountCode'));
  disposal := north_star_internal.fixed_asset_code(h.company, north_star_internal.fixed_asset_arg(args, 'disposalAccountCode'));
  PERFORM north_star_internal.fixed_asset_account(h.company, accumulated, ARRAY['northstar.ledger:role.accumulated_depreciation'], NULL);
  PERFORM north_star_internal.fixed_asset_account(h.company, expense, NULL, ARRAY['expense']);
  PERFORM north_star_internal.fixed_asset_account(h.company, disposal, NULL, ARRAY['income','expense']);
  IF expense = disposal THEN RAISE EXCEPTION 'fixedAsset.accountRefused'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.fixedAsset.settings:' || h.company::text, 0));
  prior := north_star_internal.fixed_asset_settings(h.company);
  next_version := coalesce(prior.version, 0) + 1;
  INSERT INTO platform.fixed_asset_account_settings (tenant_id, environment_id, company_id, version, accumulated_account_id,
      expense_account_id, disposal_account_id, set_by, set_at, invocation_id)
    VALUES (t, e, h.company, next_version, accumulated, expense, disposal, north_star_internal.fixed_asset_principal(),
      clock_timestamp(), h.invocation);
  RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
    'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetAccounts',
      'old', prior.version::text, 'new', next_version::text))); END $$;

-- 2. Put a posted cost line in service: arguments {description, entryNumber,
-- lineNumber, inService, lifeMonths, residual, entityId?, recordId?}. The cost
-- line is named by the entry number the journal shows; the residual is a
-- decimal in its currency. An asset that is not an owner-built record is its
-- own record (entity northstar.ledger:source.fixed_asset, record = asset).
CREATE FUNCTION platform.ledger_apply_fixed_asset_register(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  h record; args jsonb := input->'arguments'; s platform.fixed_asset_account_settings; entry uuid; currency text;
  asset uuid := gen_random_uuid(); number integer; entity text; record_key text; BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_register',
    'assets_configure', released, expected_fence, operation, request_key, channel, policy_version, input,
    ARRAY['description','entryNumber','lineNumber','inService','lifeMonths','residual','entityId','recordId']);
  s := north_star_internal.fixed_asset_settings(h.company);
  IF s.version IS NULL THEN RAISE EXCEPTION 'fixedAsset.accountsNotSet'; END IF;
  IF north_star_internal.fixed_asset_arg(args, 'description') IS NULL
     OR coalesce(north_star_internal.fixed_asset_arg(args, 'lifeMonths'), '') !~ '^[1-9][0-9]{0,3}$'
     OR coalesce(north_star_internal.fixed_asset_arg(args, 'lineNumber'), '') !~ '^[1-9][0-9]{0,8}$'
     OR (north_star_internal.fixed_asset_arg(args, 'entityId') IS NULL) <> (north_star_internal.fixed_asset_arg(args, 'recordId') IS NULL)
     OR coalesce(north_star_internal.fixed_asset_arg(args, 'recordId'), asset::text) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  SELECT x.entry_id, x.currency_code INTO entry, currency FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, h.company)
      AND x.entry_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'entryNumber'), '');
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
  entity := coalesce(north_star_internal.fixed_asset_arg(args, 'entityId'), 'northstar.ledger:source.fixed_asset');
  record_key := coalesce(north_star_internal.fixed_asset_arg(args, 'recordId'), asset::text);
  PERFORM platform.fixed_asset_register(h.company, asset, jsonb_build_object('entityId', entity, 'recordId', record_key,
    'sourceEntryId', entry, 'sourceLineNumber', (args->>'lineNumber')::integer,
    'residual', north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), currency)::text,
    'inService', north_star_internal.fixed_asset_arg(args, 'inService'), 'lifeMonths', (args->>'lifeMonths')::integer,
    'method', 'straightLine', 'accumulatedAccountId', s.accumulated_account_id, 'expenseAccountId', s.expense_account_id,
    'disposalAccountId', s.disposal_account_id));
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.fixedAsset.number:' || h.company::text, 0));
  SELECT coalesce(max(n.asset_number), 0) + 1 INTO number FROM platform.fixed_asset_numbers n
    WHERE (n.tenant_id, n.environment_id, n.company_id) = (t, e, h.company);
  INSERT INTO platform.fixed_asset_numbers (tenant_id, environment_id, company_id, asset_number, asset_id, description, invocation_id)
    VALUES (t, e, h.company, number, asset, north_star_internal.fixed_asset_arg(args, 'description'), h.invocation);
  RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
    'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAsset',
      'old', NULL, 'new', number::text))); END $$;

-- 3. Confirm a month's run: arguments {month, digest}. The digest must be the
-- one the review showed, recomputed now under every asset row's lock (in
-- asset order); otherwise fixedAsset.reviewChanged and nothing is written.
-- The run and one line per due asset are written with the grant; nothing is
-- posted here (one entry per transaction: fixed_asset_run_post posts them).
CREATE FUNCTION platform.ledger_apply_fixed_asset_run(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  h record; args jsonb := input->'arguments'; month text; plan jsonb; run uuid := gen_random_uuid(); BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_run',
    'assets_depreciate', released, expected_fence, operation, request_key, channel, policy_version, input, ARRAY['month','digest']);
  month := north_star_internal.fixed_asset_arg(args, 'month');
  IF coalesce(north_star_internal.fixed_asset_arg(args, 'digest'), '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'fixedAsset.reviewChanged'; END IF;
  PERFORM FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, h.company)
    ORDER BY x.asset_id FOR UPDATE;
  plan := north_star_internal.fixed_asset_run_plan(h.company, month);
  IF plan->>'digest' IS DISTINCT FROM north_star_internal.fixed_asset_arg(args, 'digest') THEN
    RAISE EXCEPTION 'fixedAsset.reviewChanged'; END IF;
  IF (plan->>'due')::integer = 0 THEN RAISE EXCEPTION 'fixedAsset.nothingDue'; END IF;
  -- Never into a month that is closed or before the books: the engine's own
  -- rule (the writer's ledger.closedBooks), refused before anything is kept.
  IF (plan->>'closed')::boolean THEN RAISE EXCEPTION 'ledger.closedBooks'; END IF;
  INSERT INTO platform.fixed_asset_runs (tenant_id, environment_id, company_id, run_id, month, confirmed_digest, principal_id,
      invocation_id, confirmed_at)
    VALUES (t, e, h.company, run, month, plan->>'digest', north_star_internal.fixed_asset_principal(), h.invocation, clock_timestamp());
  INSERT INTO platform.fixed_asset_run_lines (tenant_id, environment_id, company_id, run_id, asset_id, period_index, amount)
    SELECT t, e, h.company, run, (r->>'assetId')::uuid, (r->>'periodIndex')::integer, (r->>'amount')::bigint
      FROM jsonb_array_elements(plan->'rows') r WHERE r->>'status' = 'due';
  RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
    'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetRun',
      'old', NULL, 'new', run::text))); END $$;

-- The lines of a run not yet posted, for the person who confirmed it.
CREATE FUNCTION platform.fixed_asset_run_pending(company uuid, run uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); r platform.fixed_asset_runs; BEGIN
  SELECT * INTO r FROM platform.fixed_asset_runs x WHERE (x.tenant_id, x.environment_id, x.company_id, x.run_id) = (t, e, company, run);
  IF NOT FOUND OR r.principal_id IS DISTINCT FROM north_star_internal.fixed_asset_principal() THEN
    RAISE EXCEPTION 'fixedAsset.runUnavailable'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(l.asset_id ORDER BY l.asset_id), '[]') FROM platform.fixed_asset_run_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.run_id) = (t, e, company, run)
      AND NOT EXISTS (SELECT FROM platform.fixed_asset_depreciations d
        WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, l.asset_id, l.period_index)
          AND d.reversed_at IS NULL)); END $$;

-- Post one confirmed line of a run, in its own transaction, by the person who
-- confirmed the run: the engine's depreciation of that asset for the run's
-- month at the confirmed amount (it refuses previewChanged on any other, and
-- returns the live posting instead of a second one).
CREATE FUNCTION platform.fixed_asset_run_post(company uuid, run uuid, asset uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  r platform.fixed_asset_runs; l platform.fixed_asset_run_lines; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO r FROM platform.fixed_asset_runs x WHERE (x.tenant_id, x.environment_id, x.company_id, x.run_id) = (t, e, company, run);
  IF NOT FOUND OR r.principal_id IS DISTINCT FROM north_star_internal.fixed_asset_principal() THEN
    RAISE EXCEPTION 'fixedAsset.runUnavailable'; END IF;
  SELECT * INTO l FROM platform.fixed_asset_run_lines x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.run_id, x.asset_id) = (t, e, company, run, asset);
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.runUnavailable'; END IF;
  RETURN platform.fixed_asset_depreciate(company, asset, r.month, l.amount) || jsonb_build_object('runId', run); END $$;

-- 4. Reverse one asset's depreciation of one month: arguments {assetNumber,
-- month}. The engine's exact mirror on the original day (closed: refused).
CREATE FUNCTION platform.ledger_apply_fixed_asset_reverse(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE h record; args jsonb := input->'arguments'; reversed jsonb; BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_reverse',
    'assets_depreciate', released, expected_fence, operation, request_key, channel, policy_version, input, ARRAY['assetNumber','month']);
  reversed := platform.fixed_asset_reverse_depreciation(h.company,
    north_star_internal.fixed_asset_by_number(h.company, north_star_internal.fixed_asset_arg(args, 'assetNumber')),
    north_star_internal.fixed_asset_arg(args, 'month'));
  RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
    'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetDepreciation',
      'old', reversed->>'amount', 'new', NULL))); END $$;

-- 5. Dispose: arguments {assetNumber, date, proceeds, proceedsAccountCode,
-- expectedGain}; decimals in the asset's currency, the gain as the review
-- showed it (negative = loss). No proceeds: proceeds 0 and no account.
CREATE FUNCTION platform.ledger_apply_fixed_asset_dispose(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  h record; args jsonb := input->'arguments'; asset uuid; currency text; proceeds bigint; disposed jsonb; BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_dispose',
    'assets_dispose', released, expected_fence, operation, request_key, channel, policy_version, input,
    ARRAY['assetNumber','date','proceeds','proceedsAccountCode','expectedGain']);
  asset := north_star_internal.fixed_asset_by_number(h.company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
  SELECT x.currency_code INTO currency FROM platform.fixed_assets x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, h.company, asset);
  proceeds := north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'proceeds'), '0'), currency);
  IF proceeds < 0 OR north_star_internal.fixed_asset_arg(args, 'expectedGain') IS NULL THEN
    RAISE EXCEPTION 'fixedAsset.invalidDisposal'; END IF;
  disposed := platform.fixed_asset_dispose(h.company, asset, jsonb_build_object('date', north_star_internal.fixed_asset_arg(args, 'date'),
    'proceeds', proceeds::text,
    'proceedsAccountId', CASE WHEN north_star_internal.fixed_asset_arg(args, 'proceedsAccountCode') IS NULL THEN NULL
      ELSE north_star_internal.fixed_asset_code(h.company, north_star_internal.fixed_asset_arg(args, 'proceedsAccountCode')) END,
    'expectedGain', north_star_internal.fixed_asset_minor(north_star_internal.fixed_asset_arg(args, 'expectedGain'), currency)::text));
  RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
    'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetDisposal',
      'old', NULL, 'new', disposed->>'entryId'))); END $$;

REVOKE ALL ON FUNCTION north_star_internal.fixed_asset_gateway_frozen(),
  north_star_internal.fixed_asset_apply_head(uuid,text,text,uuid,bigint,text,uuid,text,text,jsonb,text[]),
  north_star_internal.fixed_asset_arg(jsonb,text),
  north_star_internal.fixed_asset_minor(text,text),
  north_star_internal.fixed_asset_decimal(bigint,text),
  north_star_internal.fixed_asset_code(uuid,text),
  north_star_internal.fixed_asset_by_number(uuid,text),
  north_star_internal.fixed_asset_settings(uuid),
  north_star_internal.fixed_asset_run_plan(uuid,text),
  north_star_internal.fixed_asset_register_rows(uuid),
  platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb),
  platform.ledger_apply_fixed_asset_accounts(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_run(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.fixed_asset_run_pending(uuid,uuid),
  platform.fixed_asset_run_post(uuid,uuid,uuid),
  platform.ledger_apply_fixed_asset_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_dispose(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb),
  platform.ledger_apply_fixed_asset_accounts(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_run(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.fixed_asset_run_pending(uuid,uuid),
  platform.fixed_asset_run_post(uuid,uuid,uuid),
  platform.ledger_apply_fixed_asset_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_dispose(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb),
  platform.ledger_apply_fixed_asset_accounts(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_run(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.fixed_asset_run_pending(uuid,uuid),
  platform.fixed_asset_run_post(uuid,uuid,uuid),
  platform.ledger_apply_fixed_asset_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_dispose(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

-- The engine grants of the five capabilities (mirrored in
-- capability-engine-grants.ts and the executor factories), explicit-only:
-- no "all" role holds them; the owner seat and a role naming one do.
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id,explicit_only) VALUES
  ('northstar.ledger:capability.ledger_fixed_asset_accounts','','northstar.ledger:permission.assets_configure','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_register','','northstar.ledger:permission.assets_configure','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_run','','northstar.ledger:permission.assets_depreciate','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_reverse','','northstar.ledger:permission.assets_depreciate','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_dispose','','northstar.ledger:permission.assets_dispose','northstar.ledger:capability.fixed_assets',true);
