-- FIXED-ASSETS-1: fixed assets and straight-line depreciation as a generic
-- ledger block (ADR-0093 sections 3, 4 and 6). Any owner-built record (an
-- entity ID and a record ID; no type is named here) can be registered as a
-- depreciable asset against a cost line that is ALREADY POSTED to its
-- designated asset account: a bill line, a cash purchase or an opening entry.
-- Registration posts nothing, so the cost is recognized once (by the posting
-- that bought it) and never again.
--
-- Every posting goes through THE journal writer (ledger_write_entry), one entry
-- per transaction (its R4 tripwire), so a depreciation run is one transaction
-- per asset and period. The writer refuses closed books, books not started,
-- inactive accounts and origin-designated (stock) accounts, and the journal's
-- deferred trigger refuses an unbalanced entry.
--
--   depreciation   Dr designated expense / Cr designated accumulated depreciation
--   its reversal   the exact mirror of that entry, on the same accounting date
--   disposal       Cr asset (whole cost), Dr accumulated (every live unit),
--                  Dr proceeds account, and the difference to the designated
--                  disposal account (credit = gain, debit = loss)
--
-- Exactly once per asset and period: a partial unique index admits one live
-- (not reversed) depreciation row per (asset, period); a replay returns it.
-- Periods post in order and reverse newest first, so the accumulated total is
-- always the sum of periods 1..k. The amount is recomputed under the asset's
-- row lock and checked against the confirmed preview.
--
-- Permissions (explicit, checked through ledger_may: a published role must
-- grant them for the company): assets_configure registers, assets_depreciate
-- previews, posts and reverses depreciation, assets_dispose disposes, all on
-- the resource northstar.ledger:capability.fixed_assets.
--
-- Lock order (ADR-0093 section 6): the asset row FOR UPDATE (the record), then
-- the writer's own order (company closed-through row, accounts ascending,
-- balances, counter). No writer takes these in the other order.
--
-- Accumulated depreciation is its own core role (orchestrator ruling 1,
-- owner delegated): a contra-asset account of class asset with a credit
-- balance, never the fixed_asset role of a cost. So a depreciation, reversal
-- or disposal line (on the accumulated account) is never a fixed-asset cost
-- line, and an accumulated account is never a cost account.
--
-- A capitalized cost must still stand (ruling 3): registration refuses a source
-- entry that is itself a mirror, a fixed-asset posting or a stock posting, or
-- that has been mirrored (north_star_internal.fixed_asset_entry_stands), and a
-- mirror of the source of an undisposed asset is refused at the journal
-- (trigger fixed_asset_source_guard on platform.ledger_entries): void the bill
-- only after the asset is disposed. The journal has no general "this entry was
-- mirrored" column; the mirror producers are enumerated there (see the
-- function), and test/architecture/fixed-asset-mirror-producers.test.ts fails
-- when a migration introduces a new mirror reason code.
--
-- Pre-tenant (ADR-0066): new tables, one new core role and one new trigger on
-- the journal header; no existing row or function body is altered.

INSERT INTO platform.ledger_core_roles (role_id, role_class, normal_balance, control_subledger_id) VALUES
  ('northstar.ledger:role.accumulated_depreciation','asset','C',NULL);

CREATE TABLE platform.fixed_assets (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  entity_id text NOT NULL CHECK (btrim(entity_id) <> '' AND length(entity_id) <= 200),
  record_id uuid NOT NULL,
  currency_code text NOT NULL,
  cost bigint NOT NULL CHECK (cost > 0),
  residual bigint NOT NULL CHECK (residual >= 0 AND residual < cost),
  in_service date NOT NULL CHECK (isfinite(in_service)),
  life_months integer NOT NULL CHECK (life_months BETWEEN 1 AND 1200),
  method text NOT NULL CHECK (method = 'straightLine'),
  asset_account_id uuid NOT NULL,
  accumulated_account_id uuid NOT NULL,
  expense_account_id uuid NOT NULL,
  disposal_account_id uuid NOT NULL,
  source_entry_id uuid NOT NULL,
  source_line_number integer NOT NULL,
  registered_by uuid NOT NULL,
  registered_at timestamptz NOT NULL,
  disposed_on date,
  disposal_entry_id uuid,
  disposal_proceeds bigint CHECK (disposal_proceeds >= 0),
  disposal_proceeds_account_id uuid,
  disposal_gain bigint,
  disposed_by uuid,
  PRIMARY KEY (tenant_id, environment_id, company_id, asset_id),
  UNIQUE (tenant_id, environment_id, company_id, entity_id, record_id),
  -- One asset per cost line: a line is never capitalized twice.
  UNIQUE (tenant_id, environment_id, source_entry_id, source_line_number),
  CHECK (accumulated_account_id <> asset_account_id AND expense_account_id <> asset_account_id
    AND expense_account_id <> accumulated_account_id AND disposal_account_id <> asset_account_id
    AND disposal_account_id <> accumulated_account_id),
  CHECK ((disposed_on IS NULL) = (disposal_entry_id IS NULL)
    AND (disposed_on IS NULL) = (disposal_proceeds IS NULL) AND (disposed_on IS NULL) = (disposed_by IS NULL)
    AND (disposed_on IS NULL) = (disposal_gain IS NULL)
    AND (disposal_proceeds_account_id IS NULL) = (coalesce(disposal_proceeds, 0) = 0)),
  -- The cost line itself is checked by the register (a foreign key onto the
  -- append-only lines would change how their TRUNCATE refusal reads).
  FOREIGN KEY (tenant_id, environment_id, source_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, disposal_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, company_id, asset_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, accumulated_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, expense_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, disposal_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, disposal_proceeds_account_id) REFERENCES platform.ledger_accounts
);

CREATE TABLE platform.fixed_asset_depreciations (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  period_index integer NOT NULL CHECK (period_index >= 1),
  generation integer NOT NULL CHECK (generation >= 1),
  period_end date NOT NULL CHECK (isfinite(period_end)),
  currency_code text NOT NULL,
  -- A period whose rounded amount is zero is recorded with no entry, so the
  -- next period's order check still sees it.
  amount bigint NOT NULL CHECK (amount >= 0),
  entry_id uuid,
  posted_by uuid NOT NULL,
  posted_at timestamptz NOT NULL,
  reversed_at timestamptz,
  reversal_entry_id uuid,
  reversed_by uuid,
  PRIMARY KEY (tenant_id, environment_id, company_id, asset_id, period_index, generation),
  CHECK ((amount = 0) = (entry_id IS NULL)),
  CHECK ((reversed_at IS NULL) = (reversed_by IS NULL)),
  CHECK ((entry_id IS NOT NULL AND reversed_at IS NOT NULL) = (reversal_entry_id IS NOT NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, asset_id) REFERENCES platform.fixed_assets,
  FOREIGN KEY (tenant_id, environment_id, entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, reversal_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code)
);
-- THE exactly-once key: one live depreciation per asset and period.
CREATE UNIQUE INDEX fixed_asset_depreciations_live ON platform.fixed_asset_depreciations
  (tenant_id, environment_id, company_id, asset_id, period_index) WHERE reversed_at IS NULL;

ALTER TABLE platform.fixed_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_depreciations ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.fixed_asset_depreciations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.fixed_assets, platform.fixed_asset_depreciations FROM PUBLIC, north_star_runtime;

-- No hard delete. An asset's terms never change; disposal is set once. A
-- depreciation row never changes except its reversal, set once.
CREATE FUNCTION north_star_internal.fixed_asset_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'fixedAsset.immutable'; END IF;
  IF TG_TABLE_NAME = 'fixed_assets' THEN
    IF OLD.disposed_on IS NOT NULL OR NEW.disposed_on IS NULL
       OR (to_jsonb(NEW) - ARRAY['disposed_on','disposal_entry_id','disposal_proceeds','disposal_proceeds_account_id','disposal_gain','disposed_by'])
          <> (to_jsonb(OLD) - ARRAY['disposed_on','disposal_entry_id','disposal_proceeds','disposal_proceeds_account_id','disposal_gain','disposed_by']) THEN
      RAISE EXCEPTION 'fixedAsset.immutable'; END IF;
  ELSIF OLD.reversed_at IS NOT NULL OR NEW.reversed_at IS NULL
     OR (to_jsonb(NEW) - ARRAY['reversed_at','reversal_entry_id','reversed_by'])
        <> (to_jsonb(OLD) - ARRAY['reversed_at','reversal_entry_id','reversed_by']) THEN
    RAISE EXCEPTION 'fixedAsset.immutable'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER fixed_assets_guard BEFORE UPDATE OR DELETE ON platform.fixed_assets
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.fixed_asset_guard();
CREATE TRIGGER fixed_asset_depreciations_guard BEFORE UPDATE OR DELETE ON platform.fixed_asset_depreciations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.fixed_asset_guard();
CREATE TRIGGER fixed_assets_no_truncate BEFORE TRUNCATE ON platform.fixed_assets
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();
CREATE TRIGGER fixed_asset_depreciations_no_truncate BEFORE TRUNCATE ON platform.fixed_asset_depreciations
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

-- Banker's rounding of a non-negative ratio (canonical-model roundHalfEvenRatio).
CREATE FUNCTION north_star_internal.fixed_asset_half_even(numerator bigint, denominator bigint) RETURNS bigint
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE q bigint; twice bigint; BEGIN
  IF numerator IS NULL OR denominator IS NULL OR numerator < 0 OR denominator <= 0 THEN
    RAISE EXCEPTION 'fixedAsset.invalidAmounts'; END IF;
  q := numerator / denominator; twice := 2 * (numerator % denominator);
  IF twice > denominator THEN RETURN q + 1; END IF;
  IF twice < denominator THEN RETURN q; END IF;
  RETURN q + (q % 2); END $$;

-- Period k of a straight-line schedule (canonical-model straightLinePeriod):
-- the rounded share, never past the depreciable amount, the last period the rest.
CREATE FUNCTION north_star_internal.fixed_asset_straight_line(depreciable bigint, life integer, k integer) RETURNS bigint
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE per bigint; BEGIN
  IF k IS NULL OR life IS NULL OR k < 1 OR k > life THEN RAISE EXCEPTION 'fixedAsset.periodOutOfLife'; END IF;
  per := north_star_internal.fixed_asset_half_even(depreciable, life);
  IF k < life THEN RETURN least(per, depreciable - least(per * (k - 1), depreciable)); END IF;
  RETURN depreciable - least(per * (life - 1), depreciable); END $$;

-- The period index of the month holding a day; period 1 is the in-service month.
CREATE FUNCTION north_star_internal.fixed_asset_period_index(in_service date, day date) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT ((extract(year FROM day)::integer * 12 + extract(month FROM day)::integer)
    - (extract(year FROM in_service)::integer * 12 + extract(month FROM in_service)::integer) + 1)
$$;

-- A month typed YYYY-MM, as its first day.
CREATE FUNCTION north_star_internal.fixed_asset_month(month text) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF month IS NULL OR month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'fixedAsset.invalidMonth'; END IF;
  RETURN make_date(substr(month, 1, 4)::integer, substr(month, 6, 2)::integer, 1); END $$;

-- The writer takes an instant for a posting. This is the company-calendar
-- instant at midday of a civil day (after the day boundary), checked back
-- through the writer's own day function, so the entry is dated that day.
CREATE FUNCTION north_star_internal.fixed_asset_day_instant(company uuid, day date) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE zone text; boundary time; instant timestamptz; BEGIN
  SELECT v.time_zone, v.business_day_boundary INTO zone, boundary
    FROM north_star_internal.business_calendar_at(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, (day + 1)::timestamp AT TIME ZONE 'UTC') v;
  IF NOT FOUND THEN RAISE EXCEPTION 'calendar.undeclared'; END IF;
  instant := (day::timestamp + interval '12 hours' + boundary) AT TIME ZONE zone;
  IF north_star_internal.ledger_business_day(company, instant) IS DISTINCT FROM day THEN
    RAISE EXCEPTION 'fixedAsset.calendarRefused'; END IF;
  RETURN to_char(instant AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'); END $$;

CREATE FUNCTION north_star_internal.fixed_asset_principal() RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; BEGIN
  IF p IS NULL THEN RAISE EXCEPTION 'fixedAsset.permissionDenied'; END IF;
  RETURN p; END $$;

CREATE FUNCTION north_star_internal.fixed_asset_require(company uuid, permission text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.fixed_asset_principal(); BEGIN
  IF north_star_internal.trusted_tenant_id() IS NULL OR north_star_internal.trusted_environment_id() IS NULL
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.' || permission,
       'northstar.ledger:capability.fixed_assets') THEN
    RAISE EXCEPTION 'fixedAsset.permissionDenied'; END IF;
  RETURN p; END $$;

CREATE FUNCTION north_star_internal.fixed_asset_release() RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE released uuid; BEGIN
  SELECT p.release_id INTO released FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  RETURN released; END $$;

-- An account usable by this block: in the company, active, not a control
-- account, not designated to stock (the origin claim is stock's alone), and of
-- one of the allowed classes or kinds.
CREATE FUNCTION north_star_internal.fixed_asset_account(company uuid, account uuid, kinds text[], classes text[]) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); a record; BEGIN
  SELECT x.kind_role_id, x.active, r.role_class, r.control_subledger_id INTO a
    FROM platform.ledger_accounts x JOIN platform.ledger_core_roles r ON r.role_id = x.kind_role_id
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account);
  IF NOT FOUND OR NOT a.active OR a.control_subledger_id IS NOT NULL
     OR NOT (a.kind_role_id = ANY (coalesce(kinds, '{}')) OR a.role_class = ANY (coalesce(classes, '{}')))
     OR EXISTS (SELECT FROM platform.ledger_origin_accounts d
       WHERE (d.tenant_id, d.environment_id, d.company_id, d.account_id) = (t, e, company, account)) THEN
    RAISE EXCEPTION 'fixedAsset.accountRefused'; END IF;
  RETURN a.kind_role_id; END $$;

-- One lock per capitalized source entry, taken by the register before it reads
-- the source and by the journal guard before it reads the register, so a
-- registration and a mirror of its source never both commit.
CREATE FUNCTION north_star_internal.fixed_asset_source_lock(entry uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT pg_advisory_xact_lock(hashtextextended('northstar.fixedAsset.source:' || entry::text, 0)) $$;

-- Whether a posted entry is a cost that still stands. The journal records a
-- mirror in three ways, enumerated here (no general link exists):
--   1. a scheduled reversal of a manual entry: reverses_entry_id (0154/0155);
--   2. an open-item void or pre-seal carry-in void: an entry with reason
--      openItem.void / openItem.carryInVoid on the same source record as the
--      openItem.issue / openItem.carryIn entry it mirrors (0155 open_item_post);
--   3. a stock mirror (stock.receiptMirror / stock.shipmentMirror), which only
--      touches stock-owned accounts.
-- Refused: an entry that is itself a mirror (1-3), any stock posting, any
-- posting of this block (its three rules), and an entry that has been mirrored.
CREATE FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid, entry uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  x platform.ledger_entries; BEGIN
  SELECT * INTO x FROM platform.ledger_entries l WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, entry);
  IF NOT FOUND OR x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL
     OR coalesce(x.reason_code, '') IN ('openItem.void','openItem.carryInVoid')
     OR coalesce(x.reason_code, '') LIKE 'stock.%'
     OR coalesce(x.rule_id, '') IN ('northstar.ledger:rule.fixed_asset_depreciation',
       'northstar.ledger:rule.fixed_asset_depreciation_reversal','northstar.ledger:rule.fixed_asset_disposal') THEN
    RETURN false; END IF;
  IF EXISTS (SELECT FROM platform.ledger_entries m WHERE (m.tenant_id, m.environment_id, m.company_id, m.reverses_entry_id) = (t, e, company, entry)) THEN
    RETURN false; END IF;
  IF coalesce(x.reason_code, '') IN ('openItem.issue','openItem.carryIn') AND EXISTS (SELECT FROM platform.ledger_entries m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.source_type_id, m.record_id) = (t, e, company, x.source_type_id, x.record_id)
        AND m.reason_code IN ('openItem.void','openItem.carryInVoid')) THEN
    RETURN false; END IF;
  RETURN true; END $$;

-- The journal guard: a mirror (kinds 1 and 2 above) of an entry that is the
-- cost of an asset not yet disposed is refused. Dispose of the asset first.
CREATE FUNCTION north_star_internal.fixed_asset_source_guard() RETURNS trigger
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
          AND a.disposed_on IS NULL) THEN
      RAISE EXCEPTION 'fixedAsset.sourceCapitalized'; END IF; END LOOP;
  RETURN NEW; END $$;
CREATE TRIGGER ledger_entries_fixed_asset_source BEFORE INSERT ON platform.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.fixed_asset_source_guard();

-- Register an owner-built record as a depreciable asset. The cost is the
-- amount of an already posted debit line on the designated asset account in
-- the same company: registration posts nothing.
CREATE FUNCTION platform.fixed_asset_register(company uuid, asset uuid, terms jsonb) RETURNS jsonb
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
      = (t, e, (terms->>'sourceEntryId')::uuid, (terms->>'sourceLineNumber')::integer)) THEN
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

-- What a depreciation run (mode 'depreciate') or a reversing run (mode
-- 'reverse') for a month would do, asset by asset. Read-only.
CREATE FUNCTION platform.fixed_asset_preview(company uuid, month text, mode text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  first_day date := north_star_internal.fixed_asset_month(month); a platform.fixed_assets; k integer;
  live_k boolean; live_next boolean; posted_before integer; amount bigint; status text; rows jsonb := '[]'; BEGIN
  PERFORM north_star_internal.fixed_asset_require(company, 'assets_depreciate');
  IF mode IS NULL OR mode NOT IN ('depreciate','reverse') THEN RAISE EXCEPTION 'fixedAsset.invalidMode'; END IF;
  FOR a IN SELECT * FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
      ORDER BY x.entity_id, x.record_id, x.asset_id LOOP
    k := north_star_internal.fixed_asset_period_index(a.in_service, first_day);
    amount := NULL;
    SELECT bool_or(d.period_index = k), bool_or(d.period_index = k + 1), count(*) FILTER (WHERE d.period_index < k)
      INTO live_k, live_next, posted_before
      FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, a.asset_id) AND d.reversed_at IS NULL;
    IF mode = 'reverse' THEN
      status := CASE WHEN a.disposed_on IS NOT NULL THEN 'disposed' WHEN NOT coalesce(live_k, false) THEN 'notPosted'
        WHEN coalesce(live_next, false) THEN 'laterPeriodPosted' ELSE 'due' END;
      IF coalesce(live_k, false) THEN
        SELECT d.amount INTO amount FROM platform.fixed_asset_depreciations d
          WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, a.asset_id, k)
            AND d.reversed_at IS NULL; END IF;
    ELSE
      status := CASE WHEN a.disposed_on IS NOT NULL THEN 'disposed' WHEN k < 1 THEN 'notInService'
        WHEN k > a.life_months THEN 'complete' WHEN coalesce(live_k, false) THEN 'posted'
        WHEN posted_before < k - 1 THEN 'behind'
        WHEN first_day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN 'future' ELSE 'due' END;
      IF k BETWEEN 1 AND a.life_months THEN
        amount := north_star_internal.fixed_asset_straight_line(a.cost - a.residual, a.life_months, k); END IF; END IF;
    rows := rows || jsonb_build_array(jsonb_build_object('assetId', a.asset_id, 'entityId', a.entity_id,
      'recordId', a.record_id, 'periodIndex', k, 'periodEnd', to_char((first_day + interval '1 month' - interval '1 day')::date, 'YYYY-MM-DD'),
      'currency', a.currency_code, 'amount', amount::text, 'status', status)); END LOOP;
  RETURN jsonb_build_object('month', month, 'mode', mode, 'assets', rows); END $$;

-- Post one asset's depreciation for one month, in its own transaction. A
-- repeat returns the live posting; a changed amount refuses as previewChanged.
CREATE FUNCTION platform.fixed_asset_depreciate(company uuid, asset uuid, month text, expected_amount bigint) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; a platform.fixed_assets; first_day date := north_star_internal.fixed_asset_month(month); period_end date;
  k integer; amount bigint; live platform.fixed_asset_depreciations; accumulated bigint; earlier integer; gen integer;
  entry uuid; expense_role text; accumulated_role text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  who := north_star_internal.fixed_asset_require(company, 'assets_depreciate');
  SELECT * INTO a FROM platform.fixed_assets
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.unavailable'; END IF;
  k := north_star_internal.fixed_asset_period_index(a.in_service, first_day);
  period_end := (first_day + interval '1 month' - interval '1 day')::date;
  SELECT * INTO live FROM platform.fixed_asset_depreciations d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, asset, k)
      AND d.reversed_at IS NULL;
  IF FOUND THEN
    RETURN jsonb_build_object('assetId', asset, 'periodIndex', k, 'amount', live.amount::text,
      'entryId', live.entry_id, 'replayed', true); END IF;
  IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
  -- No month after the current business month (its entry is dated month end).
  IF first_day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'fixedAsset.futurePeriod'; END IF;
  IF k < 1 THEN RAISE EXCEPTION 'fixedAsset.notInService'; END IF;
  IF k > a.life_months THEN RAISE EXCEPTION 'fixedAsset.fullyDepreciated'; END IF;
  SELECT count(*), coalesce(sum(d.amount), 0) INTO earlier, accumulated FROM platform.fixed_asset_depreciations d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, asset) AND d.reversed_at IS NULL;
  IF earlier <> k - 1 THEN RAISE EXCEPTION 'fixedAsset.periodSkipped'; END IF;
  amount := north_star_internal.fixed_asset_straight_line(a.cost - a.residual, a.life_months, k);
  IF expected_amount IS DISTINCT FROM amount THEN RAISE EXCEPTION 'fixedAsset.previewChanged'; END IF;
  -- Never below residual; the last period brings the total to exactly cost - residual.
  IF accumulated + amount > a.cost - a.residual THEN RAISE EXCEPTION 'fixedAsset.belowResidual'; END IF;
  IF k = a.life_months AND accumulated + amount <> a.cost - a.residual THEN RAISE EXCEPTION 'fixedAsset.totalMismatch'; END IF;
  SELECT coalesce(max(d.generation), 0) + 1 INTO gen FROM platform.fixed_asset_depreciations d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, asset, k);
  -- A zero period writes no entry, so the writer's closed-books refusal is
  -- applied here: a closed month takes no new row either.
  IF amount = 0 AND EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
      AND (c.closed_through >= period_end OR c.books_start IS NULL OR period_end < c.books_start)) THEN
    RAISE EXCEPTION 'ledger.closedBooks'; END IF;
  IF amount > 0 THEN
    expense_role := north_star_internal.fixed_asset_account(company, a.expense_account_id, NULL, ARRAY['expense']);
    accumulated_role := north_star_internal.fixed_asset_account(company, a.accumulated_account_id,
      ARRAY['northstar.ledger:role.accumulated_depreciation'], NULL);
    entry := north_star_internal.ledger_write_entry(north_star_internal.fixed_asset_release(), company, 'posting',
      jsonb_build_object('instant', north_star_internal.fixed_asset_day_instant(company, period_end)), a.currency_code,
      jsonb_build_array(
        jsonb_build_object('accountId', a.expense_account_id, 'roleId', expense_role, 'side', 'D', 'amount', amount),
        jsonb_build_object('accountId', a.accumulated_account_id, 'roleId', accumulated_role, 'side', 'C', 'amount', amount)),
      jsonb_build_object('sourceTypeId', a.entity_id, 'recordId', a.record_id, 'sourceHeaderRevision', gen,
        'sourceLineSetVersion', k, 'ruleId', 'northstar.ledger:rule.fixed_asset_depreciation', 'ruleVersion', 1,
        'reasonCode', 'fixedAsset.depreciation'), NULL); END IF;
  INSERT INTO platform.fixed_asset_depreciations (tenant_id, environment_id, company_id, asset_id, period_index, generation,
      period_end, currency_code, amount, entry_id, posted_by, posted_at)
    VALUES (t, e, company, asset, k, gen, period_end, a.currency_code, amount, entry, who, clock_timestamp());
  RETURN jsonb_build_object('assetId', asset, 'periodIndex', k, 'amount', amount::text, 'entryId', entry,
    'replayed', false); END $$;

-- Reverse one asset's live depreciation for a month by the exact mirror of its
-- entry on the same accounting date (refused when that day is closed). Only
-- the newest live period reverses, and never after disposal.
CREATE FUNCTION platform.fixed_asset_reverse_depreciation(company uuid, asset uuid, month text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; a platform.fixed_assets; k integer; live platform.fixed_asset_depreciations; mirror uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  who := north_star_internal.fixed_asset_require(company, 'assets_depreciate');
  SELECT * INTO a FROM platform.fixed_assets
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.unavailable'; END IF;
  IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
  k := north_star_internal.fixed_asset_period_index(a.in_service, north_star_internal.fixed_asset_month(month));
  SELECT * INTO live FROM platform.fixed_asset_depreciations d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id, d.period_index) = (t, e, company, asset, k)
      AND d.reversed_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.notPosted'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, asset)
        AND d.period_index > k AND d.reversed_at IS NULL) THEN
    RAISE EXCEPTION 'fixedAsset.laterPeriodPosted'; END IF;
  IF live.entry_id IS NOT NULL THEN
    mirror := north_star_internal.ledger_write_entry(north_star_internal.fixed_asset_release(), company, 'posting',
      jsonb_build_object('instant', north_star_internal.fixed_asset_day_instant(company, live.period_end)), live.currency_code,
      NULL, jsonb_build_object('sourceTypeId', a.entity_id, 'recordId', a.record_id,
        'sourceHeaderRevision', live.generation, 'sourceLineSetVersion', k,
        'ruleId', 'northstar.ledger:rule.fixed_asset_depreciation_reversal', 'ruleVersion', 1,
        'reasonCode', 'fixedAsset.depreciationReversal'), live.entry_id); END IF;
  UPDATE platform.fixed_asset_depreciations SET reversed_at = clock_timestamp(), reversal_entry_id = mirror, reversed_by = who
    WHERE (tenant_id, environment_id, company_id, asset_id, period_index, generation) = (t, e, company, asset, k, live.generation)
      AND reversed_at IS NULL;
  RETURN jsonb_build_object('assetId', asset, 'periodIndex', k, 'amount', live.amount::text,
    'reversalEntryId', mirror); END $$;

-- Dispose of an asset on a day. Every period before the disposal month must be
-- depreciated (or the life complete) and none from that month on: no
-- depreciation in the disposal month. The entry removes the whole cost and the
-- whole live accumulated depreciation, so nothing is left on either account.
CREATE FUNCTION platform.fixed_asset_dispose(company uuid, asset uuid, disposal jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid; a platform.fixed_assets; day date; k integer; proceeds bigint; proceeds_account uuid; accumulated bigint;
  live_count integer; later integer; gain bigint; lines jsonb := '[]'; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  who := north_star_internal.fixed_asset_require(company, 'assets_dispose');
  IF jsonb_typeof(disposal) IS DISTINCT FROM 'object' OR disposal - ARRAY['date','proceeds','proceedsAccountId','expectedGain'] <> '{}'
     OR jsonb_typeof(disposal->'proceeds') IS DISTINCT FROM 'string' OR disposal->>'proceeds' !~ '^(0|[1-9][0-9]{0,17})$'
     OR jsonb_typeof(disposal->'expectedGain') IS DISTINCT FROM 'string' OR disposal->>'expectedGain' !~ '^-?(0|[1-9][0-9]{0,17})$' THEN
    RAISE EXCEPTION 'fixedAsset.invalidDisposal'; END IF;
  day := north_star_internal.ledger_civil_date(disposal->>'date');
  proceeds := (disposal->>'proceeds')::bigint;
  proceeds_account := (disposal->>'proceedsAccountId')::uuid;
  IF day IS NULL OR (proceeds > 0) <> (proceeds_account IS NOT NULL) THEN RAISE EXCEPTION 'fixedAsset.invalidDisposal'; END IF;
  SELECT * INTO a FROM platform.fixed_assets
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'fixedAsset.unavailable'; END IF;
  IF a.disposed_on IS NOT NULL THEN
    IF (a.disposed_on, a.disposal_proceeds, a.disposal_gain) = (day, proceeds, (disposal->>'expectedGain')::bigint)
       AND a.disposal_proceeds_account_id IS NOT DISTINCT FROM proceeds_account THEN
      RETURN jsonb_build_object('assetId', asset, 'entryId', a.disposal_entry_id, 'replayed', true); END IF;
    RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
  IF day < a.in_service OR day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'fixedAsset.invalidDisposal'; END IF;
  k := north_star_internal.fixed_asset_period_index(a.in_service, day);
  SELECT count(*) FILTER (WHERE d.period_index < k), count(*) FILTER (WHERE d.period_index >= k), coalesce(sum(d.amount), 0)
    INTO live_count, later, accumulated FROM platform.fixed_asset_depreciations d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, asset) AND d.reversed_at IS NULL;
  IF later > 0 THEN RAISE EXCEPTION 'fixedAsset.laterPeriodPosted'; END IF;
  IF live_count <> least(k - 1, a.life_months) THEN RAISE EXCEPTION 'fixedAsset.periodSkipped'; END IF;
  gain := proceeds - (a.cost - accumulated);
  IF (disposal->>'expectedGain')::bigint <> gain THEN RAISE EXCEPTION 'fixedAsset.previewChanged'; END IF;
  lines := jsonb_build_array(jsonb_build_object('accountId', a.asset_account_id, 'roleId',
    north_star_internal.fixed_asset_account(company, a.asset_account_id, ARRAY['northstar.ledger:role.fixed_asset'], NULL),
    'side', 'C', 'amount', a.cost));
  IF accumulated > 0 THEN
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', a.accumulated_account_id, 'roleId',
      north_star_internal.fixed_asset_account(company, a.accumulated_account_id, ARRAY['northstar.ledger:role.accumulated_depreciation'], NULL),
      'side', 'D', 'amount', accumulated)); END IF;
  IF proceeds > 0 THEN
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', proceeds_account, 'roleId',
      north_star_internal.fixed_asset_account(company, proceeds_account, ARRAY['northstar.ledger:role.cash',
        'northstar.ledger:role.undeposited_funds','northstar.ledger:role.currency_clearing'], NULL),
      'side', 'D', 'amount', proceeds)); END IF;
  IF gain <> 0 THEN
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', a.disposal_account_id, 'roleId',
      north_star_internal.fixed_asset_account(company, a.disposal_account_id, NULL, ARRAY['income','expense']),
      'side', CASE WHEN gain > 0 THEN 'C' ELSE 'D' END, 'amount', abs(gain))); END IF;
  -- Ruling 2: never two lines on one account (a backstop: the four accounts are
  -- of disjoint kinds, so the kind checks above already keep them apart).
  IF (SELECT count(DISTINCT l->>'accountId') <> count(*) FROM jsonb_array_elements(lines) l) THEN
    RAISE EXCEPTION 'fixedAsset.accountRefused'; END IF;
  entry := north_star_internal.ledger_write_entry(north_star_internal.fixed_asset_release(), company, 'posting',
    jsonb_build_object('instant', north_star_internal.fixed_asset_day_instant(company, day)), a.currency_code, lines,
    jsonb_build_object('sourceTypeId', a.entity_id, 'recordId', a.record_id, 'sourceHeaderRevision', 1,
      'sourceLineSetVersion', 1, 'ruleId', 'northstar.ledger:rule.fixed_asset_disposal', 'ruleVersion', 1,
      'reasonCode', 'fixedAsset.disposal'), NULL);
  UPDATE platform.fixed_assets SET disposed_on = day, disposal_entry_id = entry, disposal_proceeds = proceeds,
      disposal_proceeds_account_id = CASE WHEN proceeds > 0 THEN proceeds_account END, disposal_gain = gain, disposed_by = who
    WHERE (tenant_id, environment_id, company_id, asset_id) = (t, e, company, asset) AND disposed_on IS NULL;
  RETURN jsonb_build_object('assetId', asset, 'entryId', entry, 'accumulated', accumulated::text, 'gain', gain::text,
    'replayed', false); END $$;

-- The register and its live depreciation, for a person allowed to depreciate
-- or configure. Net book value = cost - live accumulated depreciation, and 0
-- once the asset is disposed (nothing of it is left on the books).
CREATE FUNCTION platform.fixed_asset_read(company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.fixed_asset_principal();
  IF NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_depreciate', 'northstar.ledger:capability.fixed_assets')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.assets_configure', 'northstar.ledger:capability.fixed_assets')) THEN
    RAISE EXCEPTION 'fixedAsset.permissionDenied'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('assetId', a.asset_id, 'entityId', a.entity_id, 'recordId', a.record_id,
      'currency', a.currency_code, 'cost', a.cost::text, 'residual', a.residual::text, 'inService', a.in_service,
      'lifeMonths', a.life_months, 'method', a.method, 'accumulated', acc.total::text, 'periodsPosted', acc.periods,
      'netBookValue', CASE WHEN a.disposed_on IS NULL THEN (a.cost - acc.total)::text ELSE '0' END, 'disposedOn', a.disposed_on) ORDER BY a.entity_id, a.record_id, a.asset_id)
    FROM platform.fixed_assets a
    CROSS JOIN LATERAL (SELECT coalesce(sum(d.amount), 0) AS total, count(*) AS periods FROM platform.fixed_asset_depreciations d
      WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (a.tenant_id, a.environment_id, a.company_id, a.asset_id)
        AND d.reversed_at IS NULL) acc
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)), '[]'::jsonb); END $$;

REVOKE ALL ON FUNCTION north_star_internal.fixed_asset_guard(),
  north_star_internal.fixed_asset_half_even(bigint,bigint),
  north_star_internal.fixed_asset_straight_line(bigint,integer,integer),
  north_star_internal.fixed_asset_period_index(date,date),
  north_star_internal.fixed_asset_month(text),
  north_star_internal.fixed_asset_day_instant(uuid,date),
  north_star_internal.fixed_asset_principal(),
  north_star_internal.fixed_asset_require(uuid,text),
  north_star_internal.fixed_asset_release(),
  north_star_internal.fixed_asset_account(uuid,uuid,text[],text[]),
  north_star_internal.fixed_asset_source_lock(uuid),
  north_star_internal.fixed_asset_entry_stands(uuid,uuid),
  north_star_internal.fixed_asset_source_guard(),
  platform.fixed_asset_register(uuid,uuid,jsonb),
  platform.fixed_asset_preview(uuid,text,text),
  platform.fixed_asset_depreciate(uuid,uuid,text,bigint),
  platform.fixed_asset_reverse_depreciation(uuid,uuid,text),
  platform.fixed_asset_dispose(uuid,uuid,jsonb),
  platform.fixed_asset_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.fixed_asset_register(uuid,uuid,jsonb),
  platform.fixed_asset_preview(uuid,text,text),
  platform.fixed_asset_depreciate(uuid,uuid,text,bigint),
  platform.fixed_asset_reverse_depreciation(uuid,uuid,text),
  platform.fixed_asset_dispose(uuid,uuid,jsonb),
  platform.fixed_asset_read(uuid) TO north_star_runtime;
