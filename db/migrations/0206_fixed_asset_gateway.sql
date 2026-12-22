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
--              (assets_configure; registration posts nothing), or withdraw
--              an asset put in service by mistake while nothing of it is
--              depreciated or disposed of (owner ruling C; posts nothing)
--   run        confirm a month's depreciation of every due asset by the
--              digest of what the review showed (assets_depreciate), or, with
--              reverseAssetNumber, undo one asset's depreciation of that
--              month (the engine's exact mirror on the original day). The run
--              and its lines are written with the grant, each line naming the
--              engine generation it posts; each line is then posted in its
--              own transaction (the writer's one-entry rule, R4) by
--              fixed_asset_run_post, only by the person who confirmed it, at
--              exactly the confirmed amount (the engine refuses
--              fixedAsset.previewChanged otherwise), once and only as its
--              generation (so a replay after a reversal posts nothing). A run
--              left with lines not posted is shown on the run review and
--              stops Close of its month (owner ruling D)
--   dispose    dispose of an asset at the gain or loss the review showed
--              (assets_dispose; the engine refuses previewChanged otherwise)
--
-- The company page holds at most 24 Tasks (schema v6), so reversal shares the
-- run's Task and capability (both assets_depreciate in the engine), and
-- withdrawal shares the register's (both assets_configure).
--
-- The four engine grants are explicit-only (0192/0193): no role's "all"
-- (the shipped Admin included) holds a fixed-asset permission; the owner seat,
-- which names every permission, and a role that names one do.
--
-- Pre-tenant (ADR-0066): new tables, functions and triggers; three columns
-- and a partial unique index on platform.fixed_assets for withdrawal; three
-- 0191 bodies redefined, each by one predicate (see "Withdrawal" below).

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
  -- The release and fence the confirmation held: its lines post only while
  -- that release is still the active one.
  release_id uuid NOT NULL,
  fence bigint NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, run_id)
);

CREATE TABLE platform.fixed_asset_run_lines (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  period_index integer NOT NULL CHECK (period_index >= 1),
  -- The engine generation this line posts (0191: highest of the asset and
  -- period + 1, fixed at confirmation). A line is single-use: once a row of
  -- this generation exists, posted or since reversed, the line is spent, so a
  -- replayed confirmation never re-posts a month that was reversed.
  generation integer NOT NULL CHECK (generation >= 1),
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

-- Withdrawal (owner ruling C, 2026-12-20): an asset put in service by
-- mistake is taken back by the owner (assets_configure) while it has no live
-- depreciation (none posted, or every month reversed) and no disposal. It
-- posts nothing and deletes nothing: the asset row keeps its terms and its
-- history and is marked withdrawn, once; the engine then refuses to depreciate
-- or dispose of it, and its cost line may be put in service again (the one
-- asset per cost line rule now counts assets that are not withdrawn). Three
-- 0191 bodies change for it, each by one predicate and named in the record:
-- the row guard (the withdrawal columns, set once), fixed_asset_register (the
-- cost-line check skips a withdrawn asset) and fixed_asset_source_guard (a
-- withdrawn asset no longer holds its purchase against a void).
ALTER TABLE platform.fixed_assets ADD COLUMN withdrawn_at timestamptz, ADD COLUMN withdrawn_by uuid,
  ADD COLUMN withdrawal_invocation_id uuid,
  ADD CONSTRAINT fixed_assets_withdrawal_whole CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL)
    AND (withdrawn_at IS NULL) = (withdrawal_invocation_id IS NULL)),
  ADD CONSTRAINT fixed_assets_withdrawn_not_disposed CHECK (withdrawn_at IS NULL OR disposed_on IS NULL);
DO $$ DECLARE name text; BEGIN
  SELECT c.conname INTO STRICT name FROM pg_constraint c WHERE c.conrelid = 'platform.fixed_assets'::regclass AND c.contype = 'u'
    AND c.conkey::smallint[] @> ARRAY(SELECT a.attnum FROM pg_attribute a WHERE a.attrelid = 'platform.fixed_assets'::regclass
      AND a.attname IN ('source_entry_id', 'source_line_number'));
  EXECUTE format('ALTER TABLE platform.fixed_assets DROP CONSTRAINT %I', name); END $$;
-- One asset per cost line, among the assets that are not withdrawn.
CREATE UNIQUE INDEX fixed_assets_cost_line_once ON platform.fixed_assets
  (tenant_id, environment_id, source_entry_id, source_line_number) WHERE withdrawn_at IS NULL;

-- No hard delete. An asset's terms never change; disposal or withdrawal is
-- set once, never both. A depreciation row never changes except its reversal.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE disposal text[] := ARRAY['disposed_on','disposal_entry_id','disposal_proceeds','disposal_proceeds_account_id','disposal_gain','disposed_by'];
  withdrawal text[] := ARRAY['withdrawn_at','withdrawn_by','withdrawal_invocation_id']; BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'fixedAsset.immutable'; END IF;
  IF TG_TABLE_NAME = 'fixed_assets' THEN
    IF OLD.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
    IF OLD.disposed_on IS NOT NULL
       OR NOT ((NEW.disposed_on IS NOT NULL AND NEW.withdrawn_at IS NULL AND (to_jsonb(NEW) - disposal) = (to_jsonb(OLD) - disposal))
         OR (NEW.withdrawn_at IS NOT NULL AND NEW.disposed_on IS NULL AND (to_jsonb(NEW) - withdrawal) = (to_jsonb(OLD) - withdrawal))) THEN
      RAISE EXCEPTION 'fixedAsset.immutable'; END IF;
  ELSIF OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL
     OR (to_jsonb(NEW) - ARRAY['reversed_at','reversal_entry_id','reversed_by'])
        <> (to_jsonb(OLD) - ARRAY['reversed_at','reversal_entry_id','reversed_by']) THEN
    RAISE EXCEPTION 'fixedAsset.immutable'; END IF;
  RETURN NEW; END $$;

-- A withdrawn asset takes no depreciation row (the engine's depreciate
-- inserts one under the asset's row lock, which the withdrawal also holds).
CREATE FUNCTION north_star_internal.fixed_asset_withdrawn_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.fixed_assets a WHERE (a.tenant_id, a.environment_id, a.company_id, a.asset_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.asset_id) AND a.withdrawn_at IS NOT NULL) THEN
    RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER fixed_asset_depreciations_withdrawn BEFORE INSERT ON platform.fixed_asset_depreciations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.fixed_asset_withdrawn_guard();

-- 0191's journal guard, one predicate changed: a withdrawn asset no longer
-- holds its purchase against a void.
CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_source_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE original uuid; BEGIN
  IF NEW.reverses_entry_id IS NULL AND coalesce(NEW.reason_code, '') NOT IN ('openItem.void','openItem.carryInVoid') THEN
    RETURN NEW; END IF;
  FOR original IN SELECT x.entry_id FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
        AND (x.entry_id = NEW.reverses_entry_id OR (NEW.reason_code IN ('openItem.void','openItem.carryInVoid')
          AND x.reason_code IN ('openItem.issue','openItem.carryIn')
          AND (x.source_type_id, x.record_id) = (NEW.source_type_id, NEW.record_id)))
      ORDER BY x.entry_id LOOP
    PERFORM north_star_internal.fixed_asset_source_lock(original);
    IF EXISTS (SELECT FROM platform.fixed_assets a
        WHERE (a.tenant_id, a.environment_id, a.company_id, a.source_entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, original)
          AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL) THEN
      RAISE EXCEPTION 'fixedAsset.sourceCapitalized'; END IF; END LOOP;
  RETURN NEW; END $$;

-- 0191's register, one predicate changed: a cost line held only by withdrawn
-- assets may be put in service again (the partial unique index above is the
-- storage rule; this is its named refusal).
CREATE OR REPLACE FUNCTION platform.fixed_asset_register(company uuid, asset uuid, terms jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; src record; prior platform.fixed_assets; residual bigint; life integer; in_service date; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  who := north_star_internal.fixed_asset_require(company, 'assets_configure');
  IF asset IS NULL OR jsonb_typeof(terms) IS DISTINCT FROM 'object' OR terms - ARRAY['entityId','recordId',
      'sourceEntryId','sourceLineNumber','residual','inService','lifeMonths','method','accumulatedAccountId',
      'expenseAccountId','disposalAccountId'] <> '{}'
     OR jsonb_typeof(terms->'residual') IS DISTINCT FROM 'string' OR terms->>'residual' !~ '^(0|[1-9][0-9]{0,17})$'
     OR jsonb_typeof(terms->'lifeMonths') IS DISTINCT FROM 'number'
     OR coalesce(terms->>'method', '') <> 'straightLine'
     OR jsonb_typeof(terms->'entityId') IS DISTINCT FROM 'string' OR jsonb_typeof(terms->'recordId') IS DISTINCT FROM 'string' THEN
    RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  residual := (terms->>'residual')::bigint;
  life := (terms->>'lifeMonths')::integer;
  in_service := north_star_internal.ledger_civil_date(terms->>'inService');
  IF life IS NULL OR life < 1 OR life > 1200 OR in_service IS NULL THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  -- An exact repeat of a registration returns it; anything else is refused.
  SELECT * INTO prior FROM platform.fixed_assets
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset);
  IF FOUND THEN
    IF (prior.entity_id, prior.record_id, prior.source_entry_id, prior.source_line_number, prior.residual,
        prior.in_service, prior.life_months, prior.accumulated_account_id, prior.expense_account_id, prior.disposal_account_id)
       IS DISTINCT FROM (terms->>'entityId', (terms->>'recordId')::uuid, (terms->>'sourceEntryId')::uuid,
        (terms->>'sourceLineNumber')::integer, residual, in_service, life, (terms->>'accumulatedAccountId')::uuid,
        (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid) THEN
      RAISE EXCEPTION 'fixedAsset.alreadyRegistered'; END IF;
    RETURN jsonb_build_object('assetId', asset, 'cost', prior.cost::text, 'replayed', true); END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.entity_id, x.record_id)
      = (t, e, company, terms->>'entityId', (terms->>'recordId')::uuid)) THEN
    RAISE EXCEPTION 'fixedAsset.recordRegistered'; END IF;
  -- The cost line: posted, in this company, a debit on an active fixed-asset
  -- account, in an entry that still stands (never mirrored, never a mirror).
  PERFORM north_star_internal.fixed_asset_source_lock((terms->>'sourceEntryId')::uuid);
  SELECT l.account_id, l.amount, l.side, l.currency_code, x.accounting_date INTO src
    FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id)
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number)
      = (t, e, company, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer);
  IF NOT FOUND OR src.side <> 'D' OR NOT north_star_internal.fixed_asset_entry_stands(company, (terms->>'sourceEntryId')::uuid) THEN
    RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.source_entry_id, x.source_line_number)
      = (t, e, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer) AND x.withdrawn_at IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.costLineRegistered'; END IF;
  -- Depreciation never starts before the cost is in the books.
  IF in_service < src.accounting_date THEN RAISE EXCEPTION 'fixedAsset.inServiceBeforeCost'; END IF;
  PERFORM north_star_internal.fixed_asset_account(company, src.account_id, ARRAY['northstar.ledger:role.fixed_asset'], NULL);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'accumulatedAccountId')::uuid,
    ARRAY['northstar.ledger:role.accumulated_depreciation'], NULL);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'expenseAccountId')::uuid, NULL, ARRAY['expense']);
  PERFORM north_star_internal.fixed_asset_account(company, (terms->>'disposalAccountId')::uuid, NULL, ARRAY['income','expense']);
  IF residual >= src.amount THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  INSERT INTO platform.fixed_assets (tenant_id, environment_id, company_id, asset_id, entity_id, record_id, currency_code,
      cost, residual, in_service, life_months, method, asset_account_id, accumulated_account_id, expense_account_id,
      disposal_account_id, source_entry_id, source_line_number, registered_by, registered_at)
    VALUES (t, e, company, asset, terms->>'entityId', (terms->>'recordId')::uuid, src.currency_code, src.amount, residual,
      in_service, life, 'straightLine', src.account_id, (terms->>'accumulatedAccountId')::uuid,
      (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid, (terms->>'sourceEntryId')::uuid,
      (terms->>'sourceLineNumber')::integer, who, clock_timestamp());
  RETURN jsonb_build_object('assetId', asset, 'cost', src.amount::text, 'replayed', false); END $$;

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
  digits := abs(amount)::text;
  digits := lpad(digits, greatest(char_length(digits), exponent + 1), '0');
  RETURN CASE WHEN amount < 0 THEN '-' ELSE '' END || left(digits, -exponent) || '.' || right(digits, exponent); END $$;

-- An account of this company named by its code; never another company's.
CREATE FUNCTION north_star_internal.fixed_asset_code(company uuid, code text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE hit uuid; BEGIN
  SELECT a.account_id INTO hit FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, btrim(coalesce(code, '')));
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.accountUnknown: %', coalesce(code, ''); END IF;
  RETURN hit; END $$;

-- An asset of this company named by its number; never another company's.
CREATE FUNCTION north_star_internal.fixed_asset_by_number(company uuid, number text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE hit uuid; BEGIN
  IF coalesce(number, '') !~ '^[1-9][0-9]{0,8}$' THEN RAISE EXCEPTION 'fixedAsset.assetUnknown: %', coalesce(number, ''); END IF;
  SELECT n.asset_id INTO hit FROM platform.fixed_asset_numbers n
    WHERE (n.tenant_id, n.environment_id, n.company_id, n.asset_number)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, number::integer);
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.assetUnknown: %', number; END IF;
  RETURN hit; END $$;

-- The company's current account choice, or NULL.
CREATE FUNCTION north_star_internal.fixed_asset_settings(company uuid) RETURNS platform.fixed_asset_account_settings
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.* FROM platform.fixed_asset_account_settings s
    WHERE (s.tenant_id, s.environment_id, s.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
    ORDER BY s.version DESC LIMIT 1 $$;

-- The lines of confirmed runs not posted yet: no engine row of the line's
-- generation exists (posted or reversed), and the asset is neither disposed
-- of nor withdrawn (either ends what a month can post). A process that stops
-- between lines, or a refused line, leaves its line here until a replay of
-- the confirmation or a new run of the month posts it.
CREATE FUNCTION north_star_internal.fixed_asset_open_lines(company uuid)
RETURNS TABLE (run_id uuid, month text, confirmed_at timestamptz, principal_id uuid, asset_id uuid, period_index integer,
  generation integer, amount bigint)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.run_id, r.month, r.confirmed_at, r.principal_id, l.asset_id, l.period_index, l.generation, l.amount
    FROM platform.fixed_asset_runs r
    JOIN platform.fixed_asset_run_lines l USING (tenant_id, environment_id, company_id, run_id)
    JOIN platform.fixed_assets a USING (tenant_id, environment_id, company_id, asset_id)
    WHERE (r.tenant_id, r.environment_id, r.company_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
      AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL
      AND NOT EXISTS (SELECT FROM platform.fixed_asset_depreciations d
        WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index, d.generation)
          = (l.tenant_id, l.environment_id, l.company_id, l.asset_id, l.period_index, l.generation)) $$;

-- The first month whose depreciation the writer still takes: its month end is
-- on or after the books start and after closed-through. NULL before books.
CREATE FUNCTION north_star_internal.fixed_asset_first_open_month(company uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT date_trunc('month', greatest(c.books_start, coalesce(c.closed_through + 1, c.books_start)))::date
    FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) $$;

-- What a run of `month` would post: the engine's own preview of every asset
-- not withdrawn, each with its number, and the digest of exactly those rows.
-- Any change to any asset's row (a new asset, a period posted or reversed, a
-- disposal, a withdrawal) changes the digest. `closed`: the month is not open
-- for posting. Outside the digest: each asset's frozen accounts, and the
-- confirmed runs of the month that still have lines to post (`unfinished`:
-- confirming this review posts them, as each is due again).
CREATE FUNCTION north_star_internal.fixed_asset_run_plan(company uuid, month text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  preview jsonb := platform.fixed_asset_preview(company, month, 'depreciate'); rows jsonb; shown jsonb; unfinished jsonb;
  month_end date; closed boolean; BEGIN
  SELECT coalesce(jsonb_agg(r || jsonb_build_object('assetNumber', n.asset_number, 'description', n.description,
      'shown', north_star_internal.fixed_asset_decimal((r->>'amount')::bigint, r->>'currency'))
      ORDER BY n.asset_number NULLS LAST, r->>'assetId'), '[]')
    INTO rows FROM jsonb_array_elements(preview->'assets') r
    JOIN platform.fixed_assets a ON (a.tenant_id, a.environment_id, a.company_id, a.asset_id) = (t, e, company, (r->>'assetId')::uuid)
    LEFT JOIN platform.fixed_asset_numbers n
      ON (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, (r->>'assetId')::uuid)
    WHERE a.withdrawn_at IS NULL;
  SELECT coalesce(jsonb_agg(r || jsonb_build_object('expenseCode', x.account_code, 'accumulatedCode', y.account_code)
      ORDER BY o.n), '[]')
    INTO shown FROM jsonb_array_elements(rows) WITH ORDINALITY o(r, n)
    JOIN platform.fixed_assets a ON (a.tenant_id, a.environment_id, a.company_id, a.asset_id) = (t, e, company, (o.r->>'assetId')::uuid)
    JOIN platform.ledger_accounts x ON (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.expense_account_id)
    JOIN platform.ledger_accounts y ON (y.tenant_id, y.environment_id, y.company_id, y.account_id) = (t, e, company, a.accumulated_account_id);
  SELECT coalesce(jsonb_agg(jsonb_build_object('runId', u.run_id, 'confirmedAt', to_char(u.confirmed_at AT TIME ZONE 'UTC',
      'YYYY-MM-DD HH24:MI "UTC"'), 'byViewer', u.principal_id = north_star_internal.fixed_asset_principal(), 'count', u.lines,
      'assetNumbers', u.numbers) ORDER BY u.confirmed_at, u.run_id), '[]')
    INTO unfinished FROM (SELECT o.run_id, o.confirmed_at, o.principal_id, count(*) AS lines,
        jsonb_agg(n.asset_number ORDER BY n.asset_number) AS numbers
      FROM north_star_internal.fixed_asset_open_lines(company) o
      LEFT JOIN platform.fixed_asset_numbers n ON (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, o.asset_id)
      WHERE o.month = fixed_asset_run_plan.month GROUP BY o.run_id, o.confirmed_at, o.principal_id) u;
  month_end := (north_star_internal.fixed_asset_month(month) + interval '1 month' - interval '1 day')::date;
  SELECT c.books_start IS NULL OR month_end < c.books_start OR coalesce(c.closed_through >= month_end, false) INTO closed
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  RETURN jsonb_build_object('month', month, 'rows', shown, 'closed', coalesce(closed, true), 'unfinished', unfinished,
    'due', (SELECT count(*) FROM jsonb_array_elements(rows) r WHERE r->>'status' = 'due'),
    'digest', encode(sha256(convert_to(jsonb_build_array('fixed-asset-run/v1', month, rows)::text, 'UTF8')), 'hex')); END $$;

-- The register as a person reads it: every asset with its number,
-- description, cost, depreciation to date, net book value and status.
CREATE FUNCTION north_star_internal.fixed_asset_register_rows(company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  RETURN (SELECT coalesce(jsonb_agg(r || jsonb_build_object('assetNumber', n.asset_number, 'description', n.description,
      'status', CASE WHEN fa.withdrawn_at IS NOT NULL THEN 'withdrawn' WHEN r->>'disposedOn' IS NOT NULL THEN 'disposed'
        WHEN (r->>'periodsPosted')::integer >= (r->>'lifeMonths')::integer THEN 'fully depreciated' ELSE 'in service' END,
      'costShown', north_star_internal.fixed_asset_decimal((r->>'cost')::bigint, r->>'currency'),
      'accumulatedShown', north_star_internal.fixed_asset_decimal((r->>'accumulated')::bigint, r->>'currency'),
      'netShown', north_star_internal.fixed_asset_decimal(CASE WHEN fa.withdrawn_at IS NOT NULL THEN 0
        ELSE (r->>'netBookValue')::bigint END, r->>'currency'))
      ORDER BY n.asset_number NULLS LAST, r->>'assetId'), '[]')
    FROM jsonb_array_elements(platform.fixed_asset_read(company)) r
    JOIN platform.fixed_assets fa ON (fa.tenant_id, fa.environment_id, fa.company_id, fa.asset_id) = (t, e, company, (r->>'assetId')::uuid)
    LEFT JOIN platform.fixed_asset_numbers n
      ON (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, (r->>'assetId')::uuid)); END $$;

-- Owner ruling E: an in-service month must still take its depreciation. The
-- engine posts period k at its own month end and never catches missed months
-- up in a later one (FIXED-ASSETS-1 ruling 7), so an in-service date whose
-- month is closed or before the books start would leave an asset that could
-- never be depreciated or disposed of: refused, naming the first open month.
CREATE FUNCTION north_star_internal.fixed_asset_in_service_open(company uuid, day text) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE in_service date := north_star_internal.ledger_civil_date(day); first_open date; BEGIN
  IF in_service IS NULL THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  first_open := north_star_internal.fixed_asset_first_open_month(company);
  IF first_open IS NULL THEN RAISE EXCEPTION 'ledger.closedBooks'; END IF;
  IF date_trunc('month', in_service)::date < first_open THEN
    RAISE EXCEPTION 'fixedAsset.inServiceClosed: %', to_char(first_open, 'YYYY-MM'); END IF; END $$;

-- Whether an asset may be withdrawn (owner ruling C): not withdrawn, not
-- disposed of, and no live depreciation (none posted, or every month reversed).
CREATE FUNCTION north_star_internal.fixed_asset_withdrawable(a platform.fixed_assets) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF a.asset_id IS NULL THEN RAISE EXCEPTION 'fixedAsset.unavailable'; END IF;
  IF a.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
  IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (a.tenant_id, a.environment_id, a.company_id, a.asset_id)
        AND d.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.depreciationLive'; END IF; END $$;

-- The review read of every fixed-asset Task, as the signed-in person: the
-- pointer at the pinned fence, a live company and one of the fixed-asset
-- permissions (each kind then needs its act's own, through the engine).
--   register  the register and the company's account choice
--   run       args {month}: the run plan and its digest
--   reverse   args {assetNumber, month}: the posting the reversal mirrors
--   dispose   args {assetNumber, date, proceeds, proceedsAccountCode}: the
--             disposal's lines and gain, after the engine's own order rules
--   accounts  args {accumulatedAccountCode, expenseAccountCode,
--             disposalAccountCode}: each account as it resolves
--   put       args {entryNumber, lineNumber, residual, inService}: the cost
--             line (a debit on a fixed-asset account; journal_read needed to
--             see it) and whether its in-service month is still open
--   withdraw  args {assetNumber}: the asset a withdrawal takes back
CREATE FUNCTION platform.fixed_asset_review(company uuid, released uuid, pinned_fence bigint, kind text, args jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  revision bigint; s platform.fixed_asset_account_settings; a platform.fixed_assets; asset uuid; live platform.fixed_asset_depreciations;
  accumulated bigint; proceeds bigint; gain bigint; account uuid; line record; k integer; result jsonb; day date;
  live_count integer; later integer; proceeds_code text; proceeds_label text; BEGIN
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
    IF a.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
    IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
    proceeds := north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'proceeds'), '0'), a.currency_code);
    IF proceeds < 0 THEN RAISE EXCEPTION 'fixedAsset.amountInvalid: %', args->>'proceeds'; END IF;
    -- The engine's own order rules (0191 fixed_asset_dispose), read here so
    -- the review names them before anything is confirmed.
    day := north_star_internal.ledger_civil_date(north_star_internal.fixed_asset_arg(args, 'date'));
    IF day IS NULL OR day < a.in_service OR day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
      RAISE EXCEPTION 'fixedAsset.disposalDate: %', to_char(a.in_service, 'YYYY-MM-DD'); END IF;
    k := north_star_internal.fixed_asset_period_index(a.in_service, day);
    SELECT count(*) FILTER (WHERE d.period_index < k), count(*) FILTER (WHERE d.period_index >= k), coalesce(sum(d.amount), 0)
      INTO live_count, later, accumulated FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, asset) AND d.reversed_at IS NULL;
    IF later > 0 THEN RAISE EXCEPTION 'fixedAsset.laterPeriodPosted'; END IF;
    IF live_count <> least(k - 1, a.life_months) THEN RAISE EXCEPTION 'fixedAsset.periodSkipped'; END IF;
    IF (proceeds > 0) <> (north_star_internal.fixed_asset_arg(args, 'proceedsAccountCode') IS NOT NULL) THEN
      RAISE EXCEPTION 'fixedAsset.proceedsAccount'; END IF;
    IF proceeds > 0 THEN
      account := north_star_internal.fixed_asset_code(company, north_star_internal.fixed_asset_arg(args, 'proceedsAccountCode'));
      PERFORM north_star_internal.fixed_asset_account(company, account, ARRAY['northstar.ledger:role.cash',
        'northstar.ledger:role.undeposited_funds','northstar.ledger:role.currency_clearing'], NULL);
      SELECT x.account_code, x.label INTO proceeds_code, proceeds_label FROM platform.ledger_accounts x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account); END IF;
    gain := proceeds - (a.cost - accumulated);
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'currency', a.currency_code,
      'cost', north_star_internal.fixed_asset_decimal(a.cost, a.currency_code),
      'accumulated', north_star_internal.fixed_asset_decimal(accumulated, a.currency_code),
      'proceeds', north_star_internal.fixed_asset_decimal(proceeds, a.currency_code),
      'proceedsCode', proceeds_code, 'proceedsLabel', proceeds_label,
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
    -- A journal line is shown only to a person who may read the journal, and
    -- only a debit on a fixed-asset account (the only line the apply takes).
    IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'fixedAsset.journalReadDenied'; END IF;
    SELECT l.amount, l.side, l.currency_code, x.entry_id, to_char(x.accounting_date, 'YYYY-MM-DD') AS day, acct.account_code, acct.kind_role_id
      INTO line FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
      JOIN platform.ledger_accounts acct ON (acct.tenant_id, acct.environment_id, acct.company_id, acct.account_id)
        = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
        AND x.entry_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'entryNumber'), '')
        AND l.line_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'lineNumber'), '')
        AND l.side = 'D' AND acct.kind_role_id = 'northstar.ledger:role.fixed_asset';
    IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
    PERFORM north_star_internal.fixed_asset_in_service_open(company, north_star_internal.fixed_asset_arg(args, 'inService'));
    RETURN jsonb_build_object('revision', revision, 'date', line.day, 'currency', line.currency_code,
      'cost', north_star_internal.fixed_asset_decimal(line.amount, line.currency_code), 'side', line.side,
      'accountCode', line.account_code, 'accountKind', line.kind_role_id,
      'residual', north_star_internal.fixed_asset_decimal(north_star_internal.fixed_asset_minor(
        coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code), line.currency_code));
  ELSIF kind = 'withdraw' THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    asset := north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'assetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset);
    PERFORM north_star_internal.fixed_asset_withdrawable(a);
    RETURN jsonb_build_object('revision', revision, 'assetNumber', args->>'assetNumber', 'currency', a.currency_code,
      'description', (SELECT n.description FROM platform.fixed_asset_numbers n WHERE (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, asset)),
      'cost', north_star_internal.fixed_asset_decimal(a.cost, a.currency_code), 'inService', to_char(a.in_service, 'YYYY-MM-DD'),
      'lifeMonths', a.life_months); END IF;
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
-- lineNumber, inService, lifeMonths, residual}. The cost line is named by the
-- entry number the journal shows; the residual is a decimal in its currency.
-- The asset is its own record (entity northstar.ledger:source.fixed_asset,
-- record = asset) until an owner-built record can be declared its source
-- (owner ruling B: a later packet adds that with its checks). The in-service
-- month must be open (ruling E). Or, with {withdrawAssetNumber} and nothing
-- else, take back an asset put in service by mistake (ruling C): nothing is
-- posted or deleted; the asset is marked withdrawn under its row lock.
CREATE FUNCTION platform.ledger_apply_fixed_asset_register(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  h record; args jsonb := input->'arguments'; s platform.fixed_asset_account_settings; entry uuid; currency text;
  asset uuid := gen_random_uuid(); number integer; a platform.fixed_assets; BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_register',
    'assets_configure', released, expected_fence, operation, request_key, channel, policy_version, input,
    ARRAY['description','entryNumber','lineNumber','inService','lifeMonths','residual','withdrawAssetNumber']);
  IF north_star_internal.fixed_asset_arg(args, 'withdrawAssetNumber') IS NOT NULL THEN
    IF EXISTS (SELECT FROM jsonb_each_text(args) x WHERE x.key <> 'withdrawAssetNumber' AND nullif(btrim(x.value), '') IS NOT NULL) THEN
      RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
    asset := north_star_internal.fixed_asset_by_number(h.company, north_star_internal.fixed_asset_arg(args, 'withdrawAssetNumber'));
    SELECT * INTO a FROM platform.fixed_assets x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, h.company, asset) FOR UPDATE;
    PERFORM north_star_internal.fixed_asset_withdrawable(a);
    UPDATE platform.fixed_assets SET withdrawn_at = clock_timestamp(), withdrawn_by = north_star_internal.fixed_asset_principal(),
        withdrawal_invocation_id = h.invocation
      WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, h.company, asset) AND withdrawn_at IS NULL;
    RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
      'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetWithdrawal',
        'old', args->>'withdrawAssetNumber', 'new', NULL))); END IF;
  s := north_star_internal.fixed_asset_settings(h.company);
  IF s.version IS NULL THEN RAISE EXCEPTION 'fixedAsset.accountsNotSet'; END IF;
  IF north_star_internal.fixed_asset_arg(args, 'description') IS NULL
     OR coalesce(north_star_internal.fixed_asset_arg(args, 'lifeMonths'), '') !~ '^[1-9][0-9]{0,3}$'
     OR coalesce(north_star_internal.fixed_asset_arg(args, 'lineNumber'), '') !~ '^[1-9][0-9]{0,8}$' THEN
    RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  PERFORM north_star_internal.fixed_asset_in_service_open(h.company, north_star_internal.fixed_asset_arg(args, 'inService'));
  SELECT x.entry_id, x.currency_code INTO entry, currency FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, h.company)
      AND x.entry_number::text = coalesce(north_star_internal.fixed_asset_arg(args, 'entryNumber'), '');
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.costLineRefused'; END IF;
  PERFORM platform.fixed_asset_register(h.company, asset, jsonb_build_object('entityId', 'northstar.ledger:source.fixed_asset',
    'recordId', asset::text, 'sourceEntryId', entry, 'sourceLineNumber', (args->>'lineNumber')::integer,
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

-- 3. Confirm a month's run: arguments {month, digest, reverseAssetNumber?}.
-- The digest must be the one the review showed, recomputed now under every
-- asset row's lock (in asset order); otherwise fixedAsset.reviewChanged and
-- nothing is written. A run: the run and one line per due asset are written
-- with the grant and nothing is posted here (one entry per transaction:
-- fixed_asset_run_post posts them). A reversal (reverseAssetNumber): the
-- engine's mirror of that asset's live posting of the month, in this
-- transaction (one writer call).
CREATE FUNCTION platform.ledger_apply_fixed_asset_run(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  h record; args jsonb := input->'arguments'; month text; plan jsonb; run uuid := gen_random_uuid(); reversed jsonb; BEGIN
  SELECT * INTO h FROM north_star_internal.fixed_asset_apply_head(grant_key, 'northstar.ledger:capability.ledger_fixed_asset_run',
    'assets_depreciate', released, expected_fence, operation, request_key, channel, policy_version, input,
    ARRAY['month','digest','reverseAssetNumber']);
  month := north_star_internal.fixed_asset_arg(args, 'month');
  IF coalesce(north_star_internal.fixed_asset_arg(args, 'digest'), '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'fixedAsset.reviewChanged'; END IF;
  PERFORM FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, h.company)
    ORDER BY x.asset_id FOR UPDATE;
  -- The company's books row, shared, after the asset locks: a Close (which
  -- takes it FOR UPDATE) and this confirmation never cross. Whichever is
  -- second waits; a run then reads the month closed, or the Close sees the
  -- run's open lines (fixed_asset_close_guard).
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, h.company) FOR SHARE;
  plan := north_star_internal.fixed_asset_run_plan(h.company, month);
  IF plan->>'digest' IS DISTINCT FROM north_star_internal.fixed_asset_arg(args, 'digest') THEN
    RAISE EXCEPTION 'fixedAsset.reviewChanged'; END IF;
  -- Never into a month that is closed or before the books: the engine's own
  -- rule (the writer's ledger.closedBooks), refused before anything is kept.
  IF (plan->>'closed')::boolean THEN RAISE EXCEPTION 'ledger.closedBooks'; END IF;
  IF north_star_internal.fixed_asset_arg(args, 'reverseAssetNumber') IS NOT NULL THEN
    reversed := platform.fixed_asset_reverse_depreciation(h.company,
      north_star_internal.fixed_asset_by_number(h.company, north_star_internal.fixed_asset_arg(args, 'reverseAssetNumber')), month);
    RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
      'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetDepreciation',
        'old', reversed->>'amount', 'new', NULL))); END IF;
  IF (plan->>'due')::integer = 0 THEN RAISE EXCEPTION 'fixedAsset.nothingDue'; END IF;
  INSERT INTO platform.fixed_asset_runs (tenant_id, environment_id, company_id, run_id, month, confirmed_digest, principal_id,
      invocation_id, confirmed_at, release_id, fence)
    VALUES (t, e, h.company, run, month, plan->>'digest', north_star_internal.fixed_asset_principal(), h.invocation, clock_timestamp(),
      released, expected_fence);
  -- Each line names the generation it posts: the engine's next one for the
  -- asset and period, read under the asset row locks held above.
  INSERT INTO platform.fixed_asset_run_lines (tenant_id, environment_id, company_id, run_id, asset_id, period_index, generation, amount)
    SELECT t, e, h.company, run, (r->>'assetId')::uuid, (r->>'periodIndex')::integer,
        (SELECT coalesce(max(d.generation), 0) + 1 FROM platform.fixed_asset_depreciations d
          WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index)
            = (t, e, h.company, (r->>'assetId')::uuid, (r->>'periodIndex')::integer)),
        (r->>'amount')::bigint
      FROM jsonb_array_elements(plan->'rows') r WHERE r->>'status' = 'due';
  RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
    'revision', h.stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'fixedAssetRun',
      'old', NULL, 'new', run::text))); END $$;

-- The lines of a run not yet posted (fixed_asset_open_lines), for the person
-- who confirmed it. A line whose generation was posted, and perhaps reversed
-- since, is spent: a replay of the confirmation after a reversal lists
-- nothing and posts nothing.
CREATE FUNCTION platform.fixed_asset_run_pending(company uuid, run uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); r platform.fixed_asset_runs; BEGIN
  SELECT * INTO r FROM platform.fixed_asset_runs x WHERE (x.tenant_id, x.environment_id, x.company_id, x.run_id) = (t, e, company, run);
  IF NOT FOUND OR r.principal_id IS DISTINCT FROM north_star_internal.fixed_asset_principal() THEN
    RAISE EXCEPTION 'fixedAsset.runUnavailable'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(o.asset_id ORDER BY o.asset_id), '[]')
    FROM north_star_internal.fixed_asset_open_lines(company) o WHERE o.run_id = run); END $$;

-- Post one confirmed line of a run, in its own transaction, by the person who
-- confirmed the run, while the company is live and the release the
-- confirmation held is still active: the engine's depreciation of that asset
-- for the run's month at the confirmed amount (it refuses previewChanged on
-- any other) and only as the generation the line names. A live posting of
-- that generation is returned (a replay); any other next generation (the
-- month was posted and reversed since) refuses reviewChanged, so a stale
-- confirmation never re-posts a corrected month.
CREATE FUNCTION platform.fixed_asset_run_post(company uuid, run uuid, asset uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  r platform.fixed_asset_runs; l platform.fixed_asset_run_lines; d platform.fixed_asset_depreciations; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO r FROM platform.fixed_asset_runs x WHERE (x.tenant_id, x.environment_id, x.company_id, x.run_id) = (t, e, company, run);
  IF NOT FOUND OR r.principal_id IS DISTINCT FROM north_star_internal.fixed_asset_principal() THEN
    RAISE EXCEPTION 'fixedAsset.runUnavailable'; END IF;
  IF north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, r.release_id, r.fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT * INTO l FROM platform.fixed_asset_run_lines x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.run_id, x.asset_id) = (t, e, company, run, asset);
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.runUnavailable'; END IF;
  PERFORM FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, company, asset) FOR UPDATE;
  SELECT * INTO d FROM platform.fixed_asset_depreciations x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id, x.period_index, x.generation) = (t, e, company, asset, l.period_index, l.generation);
  IF FOUND AND d.reversed_at IS NULL THEN
    RETURN jsonb_build_object('assetId', asset, 'periodIndex', d.period_index, 'amount', d.amount::text, 'entryId', d.entry_id,
      'replayed', true, 'runId', run); END IF;
  IF (SELECT coalesce(max(x.generation), 0) + 1 FROM platform.fixed_asset_depreciations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id, x.period_index) = (t, e, company, asset, l.period_index))
     IS DISTINCT FROM l.generation THEN RAISE EXCEPTION 'fixedAsset.reviewChanged'; END IF;
  RETURN platform.fixed_asset_depreciate(company, asset, r.month, l.amount) || jsonb_build_object('runId', run); END $$;

-- Owner ruling D: Close (any move of closed-through forward) refuses while a
-- confirmed depreciation run of a month it would close has lines not posted,
-- and names the run (ledger_recognition_close_guard's shape, 0198). Reopen
-- and books start are untouched.
CREATE FUNCTION north_star_internal.fixed_asset_close_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE hit record; BEGIN
  IF NEW.closed_through IS NOT NULL AND (OLD.closed_through IS NULL OR NEW.closed_through > OLD.closed_through) THEN
    SELECT r.run_id, r.month, r.confirmed_at, count(*) AS lines INTO hit
      FROM platform.fixed_asset_runs r
      JOIN platform.fixed_asset_run_lines l USING (tenant_id, environment_id, company_id, run_id)
      JOIN platform.fixed_assets a USING (tenant_id, environment_id, company_id, asset_id)
      WHERE (r.tenant_id, r.environment_id, r.company_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id)
        AND (north_star_internal.fixed_asset_month(r.month) + interval '1 month' - interval '1 day')::date <= NEW.closed_through
        AND a.disposed_on IS NULL AND a.withdrawn_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.fixed_asset_depreciations d
          WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index, d.generation)
            = (l.tenant_id, l.environment_id, l.company_id, l.asset_id, l.period_index, l.generation))
      GROUP BY r.run_id, r.month, r.confirmed_at ORDER BY r.month, r.confirmed_at, r.run_id LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'ledger.closeDepreciationUnfinished: the depreciation run % of % confirmed % has % assets not posted; review and confirm Depreciate fixed assets for % first',
        hit.run_id, hit.month, to_char(hit.confirmed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"'), hit.lines, hit.month; END IF; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER fixed_asset_close_guard BEFORE UPDATE OF closed_through ON platform.ledger_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.fixed_asset_close_guard();

-- 4. Dispose: arguments {assetNumber, date, proceeds, proceedsAccountCode,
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
  north_star_internal.fixed_asset_withdrawn_guard(),
  north_star_internal.fixed_asset_close_guard(),
  north_star_internal.fixed_asset_open_lines(uuid),
  north_star_internal.fixed_asset_first_open_month(uuid),
  north_star_internal.fixed_asset_in_service_open(uuid,text),
  north_star_internal.fixed_asset_withdrawable(platform.fixed_assets),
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
  platform.ledger_apply_fixed_asset_dispose(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb),
  platform.ledger_apply_fixed_asset_accounts(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_run(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.fixed_asset_run_pending(uuid,uuid),
  platform.fixed_asset_run_post(uuid,uuid,uuid),
  platform.ledger_apply_fixed_asset_dispose(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb),
  platform.ledger_apply_fixed_asset_accounts(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_fixed_asset_run(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.fixed_asset_run_pending(uuid,uuid),
  platform.fixed_asset_run_post(uuid,uuid,uuid),
  platform.ledger_apply_fixed_asset_dispose(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

-- The engine grants of the four capabilities (mirrored in
-- capability-engine-grants.ts and the executor factories), explicit-only:
-- no "all" role holds them; the owner seat and a role naming one do.
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id,explicit_only) VALUES
  ('northstar.ledger:capability.ledger_fixed_asset_accounts','','northstar.ledger:permission.assets_configure','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_register','','northstar.ledger:permission.assets_configure','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_run','','northstar.ledger:permission.assets_depreciate','northstar.ledger:capability.fixed_assets',true),
  ('northstar.ledger:capability.ledger_fixed_asset_dispose','','northstar.ledger:permission.assets_dispose','northstar.ledger:capability.fixed_assets',true);
