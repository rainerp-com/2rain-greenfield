-- CURRENCY-1 slice 1: the books know their currency (docs/execution/packets/CURRENCY-1.md).
--
-- 1. platform.ledger_companies.home_currency: the currency a company keeps its books in, found
--    from what is there or said by a person. It never changes once the books hold an entry. A
--    company whose books held several before this has none and stays apart by currency, as it was.
-- 2. The home amount of every line and balance. An entry in the home currency is not touched: an
--    empty `converted` means "home", home_amount is worked out by the database, no update runs
--    on entries or lines and their append-only trigger is never switched off. The balances are
--    a projection and are filled once.
-- 3. The one writer: an entry in another currency needs the set-up and a rate typed by a person
--    for its day. The caller never sends a home amount. The total is turned once, halves to the
--    even cent, and each side shares it by a running sum, so both sides come to it exactly.
--    A mirror, and an undo that names its entry, copy the cents of what they take back.
-- 4. The set-up, the rates and who may type them (a new right, currency_rates_write).
-- Everything else refuses a second currency by name.

INSERT INTO platform.ledger_core_roles (role_id, role_class, normal_balance, control_subledger_id) VALUES
  ('northstar.ledger:role.exchange_gain', 'income', 'C', NULL),
  ('northstar.ledger:role.exchange_loss', 'expense', 'D', NULL);

ALTER TABLE platform.ledger_companies
  ADD COLUMN home_currency text DEFAULT 'CAD' REFERENCES platform.ledger_currencies (currency_code),
  ADD COLUMN home_currency_from text NOT NULL DEFAULT 'found' CHECK (home_currency_from IN ('found', 'said'));
UPDATE platform.ledger_companies c SET home_currency = held.only
  FROM (SELECT x.tenant_id, x.environment_id, x.company_id,
      CASE WHEN count(DISTINCT x.currency_code) = 1 THEN min(x.currency_code) END AS only
    FROM platform.ledger_entries x GROUP BY 1, 2, 3) held
  WHERE (held.tenant_id, held.environment_id, held.company_id) = (c.tenant_id, c.environment_id, c.company_id)
    AND held.only IS DISTINCT FROM c.home_currency;

CREATE FUNCTION north_star_internal.currency_home_fixed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.home_currency IS DISTINCT FROM OLD.home_currency AND EXISTS (SELECT FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (OLD.tenant_id, OLD.environment_id, OLD.company_id)) THEN
    RAISE EXCEPTION 'ledger.homeCurrencyFrozen: %', coalesce(OLD.home_currency, 'none'); END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ledger_companies_home_fixed BEFORE UPDATE ON platform.ledger_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.currency_home_fixed();

ALTER TABLE platform.ledger_entries
  ADD COLUMN rate numeric(24,12) CHECK (rate > 0),
  ADD COLUMN rate_day date,
  ADD COLUMN rate_factor_id uuid,
  ADD COLUMN rate_from text CHECK (rate_from IN ('rate', 'entry')),
  -- The entry of the paper a credit is for, whose rate it takes.
  ADD COLUMN follows_entry uuid,
  ADD CONSTRAINT ledger_entries_rate_shape CHECK ((rate IS NULL) = (rate_from IS NULL)),
  ADD CONSTRAINT ledger_entries_rate_row FOREIGN KEY (tenant_id, environment_id, rate_factor_id)
    REFERENCES platform.dated_factors (tenant_id, environment_id, factor_id),
  ADD CONSTRAINT ledger_entries_follows_entry FOREIGN KEY (tenant_id, environment_id, follows_entry) REFERENCES platform.ledger_entries;
COMMENT ON COLUMN platform.ledger_entries.rate IS 'CURRENCY-1: empty means the entry is in the home currency of its company.';
CREATE INDEX ledger_entries_rate_row ON platform.ledger_entries (tenant_id, environment_id, rate_factor_id)
  WHERE rate_factor_id IS NOT NULL;

ALTER TABLE platform.ledger_lines
  ADD COLUMN converted bigint CHECK (converted >= 0),
  ADD COLUMN home_amount bigint GENERATED ALWAYS AS (coalesce(converted, amount)) STORED;
COMMENT ON COLUMN platform.ledger_lines.converted IS
  'CURRENCY-1: the line in the home currency, where the entry is in another one. Empty means it is in the home currency.';

ALTER TABLE platform.ledger_balances
  ADD COLUMN home_debit_total bigint CHECK (home_debit_total >= 0),
  ADD COLUMN home_credit_total bigint CHECK (home_credit_total >= 0);
UPDATE platform.ledger_balances SET home_debit_total = debit_total, home_credit_total = credit_total;
ALTER TABLE platform.ledger_balances ALTER COLUMN home_debit_total SET NOT NULL, ALTER COLUMN home_credit_total SET NOT NULL;

-- What a company chose. Each choice is a row of its own; the newest counts.
CREATE TABLE platform.currency_setups (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  currencies text[] NOT NULL CHECK (cardinality(currencies) >= 1),
  gain_account_id uuid NOT NULL,
  loss_account_id uuid NOT NULL,
  month_gain_account_id uuid NOT NULL,
  month_loss_account_id uuid NOT NULL,
  rate_days smallint NOT NULL CHECK (rate_days BETWEEN 0 AND 31),
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, revision),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id, environment_id, company_id, gain_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, loss_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, month_gain_account_id) REFERENCES platform.ledger_accounts,
  FOREIGN KEY (tenant_id, environment_id, company_id, month_loss_account_id) REFERENCES platform.ledger_accounts
);
ALTER TABLE platform.currency_setups ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.currency_setups FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.currency_setups FROM PUBLIC, north_star_runtime;
CREATE TRIGGER currency_setups_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.currency_setups
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

-- n divided by d, halves to the even cent. Whole and exact: no division of numerics is rounded.
CREATE FUNCTION north_star_internal.currency_round(n numeric, d numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT div(n, d) + CASE WHEN 2 * mod(n, d) > d OR (2 * mod(n, d) = d AND mod(div(n, d), 2) = 1) THEN 1 ELSE 0 END $$;

-- A whole amount in minor units, turned into minor units of the home currency once.
CREATE FUNCTION north_star_internal.currency_home_total(whole numeric, factor numeric, currency text, home text) RETURNS numeric
LANGUAGE sql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.currency_round(whole * factor * (10::numeric ^ h.minor_unit), 10::numeric ^ c.minor_unit)
    FROM platform.ledger_currencies c, platform.ledger_currencies h WHERE c.currency_code = currency AND h.currency_code = home $$;

-- Each side shares the home total by a running sum over its lines: line k gets what the total is
-- worth up to k, less what it was worth before. Both sides come to the total exactly.
CREATE FUNCTION north_star_internal.currency_home_shares(home_total numeric, lines jsonb)
RETURNS TABLE (n integer, converted bigint) LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.n, (north_star_internal.currency_round(home_total * s.upto, s.whole)
      - north_star_internal.currency_round(home_total * (s.upto - s.amount), s.whole))::bigint
    FROM (SELECT (l->>'n')::integer AS n, (l->>'amount')::numeric AS amount,
        sum((l->>'amount')::numeric) OVER (PARTITION BY l->>'side' ORDER BY (l->>'n')::integer) AS upto,
        sum((l->>'amount')::numeric) OVER (PARTITION BY l->>'side') AS whole
      FROM jsonb_array_elements(lines) l) s $$;

-- The closed list of what may be in another currency. A new kind of entry is refused until
-- somebody thought about it.
CREATE FUNCTION north_star_internal.currency_may_enter(kind text, provenance jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE kind
    WHEN 'posting' THEN coalesce(provenance->>'reasonCode', '') IN ('openItem.issue', 'postingRule.post')
    WHEN 'opening' THEN coalesce(provenance->>'reasonCode', '') = 'openItem.carryIn'
    -- A journal by hand has no reason; the bank's fee, interest, deposit and difference have theirs.
    WHEN 'manual' THEN coalesce(provenance->>'reasonCode', '') IN ('', 'bank.deposit', 'bank.fee', 'bank.interest', 'bank.difference')
    ELSE false END $$;

-- Accounts that keep the rate of the day a thing came, or that wait for the accountant.
CREATE FUNCTION north_star_internal.currency_line_allowed(company uuid, account uuid, kind_role text, home text) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE code text; BEGIN
  IF kind_role IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable') THEN
    RAISE EXCEPTION 'ledger.currencyTax'; END IF;
  IF kind_role IN ('northstar.ledger:role.inventory_asset', 'northstar.ledger:role.fixed_asset',
        'northstar.ledger:role.accumulated_depreciation', 'northstar.ledger:role.prepaid_expense', 'northstar.ledger:role.deferred_revenue',
        'northstar.ledger:role.customer_deposits', 'northstar.ledger:role.supplier_prepayments',
        'northstar.ledger:role.purchase_price_variance', 'northstar.ledger:role.stock_differences',
        'northstar.ledger:role.currency_clearing')
      OR EXISTS (SELECT FROM platform.ledger_origin_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id, d.account_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, account)) THEN
    SELECT a.account_code || ' ' || a.label INTO code FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, account);
    RAISE EXCEPTION 'ledger.currencyKept: %, %', home, code; END IF; END $$;

-- The rate of a day for an entry in another currency; no row where the currency is the company's
-- own, or where its books have no home currency. It refuses rather than guesses.
CREATE FUNCTION north_star_internal.currency_rate_for(company uuid, currency text, day date) RETURNS platform.dated_factors
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  home text; chosen platform.currency_setups; found_row platform.dated_factors; last date; BEGIN
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF home IS NULL OR home = currency THEN RETURN NULL; END IF;
  SELECT * INTO chosen FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
    ORDER BY s.revision DESC LIMIT 1;
  IF NOT FOUND OR currency IS NULL OR currency <> ALL (chosen.currencies) THEN
    RAISE EXCEPTION 'ledger.currencyNotSetUp: %, %', home, coalesce(currency, 'none'); END IF; BEGIN
    found_row := north_star_internal.dated_factor_on(company, 'currency', currency, home, day, 'person');
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'ledger.rateMissing' THEN RAISE EXCEPTION 'ledger.rateMissing: %, %', currency, to_char(day, 'YYYY-MM-DD'); END IF;
    IF SQLERRM = 'ledger.rateStale' THEN
      SELECT max(f.factor_date) INTO last FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.unit_kind, f.from_unit, f.to_unit, f.source)
        = (t, e, 'currency', currency, home, 'person') AND (f.company_id = company OR f.company_id IS NULL) AND f.factor_date <= day;
      RAISE EXCEPTION 'ledger.rateStale: %, %, %', currency, to_char(last, 'YYYY-MM-DD'), to_char(day, 'YYYY-MM-DD'); END IF;
    RAISE; END;
  RETURN found_row; END $$;

-- The ID of the rate a review was made with, for its digest; nothing for the home currency.
CREATE FUNCTION north_star_internal.currency_rate_said(company uuid, currency text, day date) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN r.factor_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(r.factor_id) END
    FROM north_star_internal.currency_rate_for(company, currency, day) r $$;

-- What an undo that hands in opposite lines says beside them, where the entry is not in home money.
CREATE FUNCTION north_star_internal.currency_takes_back(company uuid, currency text, entry uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN c.home_currency <> currency THEN jsonb_build_object('takesBackEntry', entry) ELSE '{}'::jsonb END
    FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) $$;

-- The plan of a paper in another currency: no tax, and the rate that was shown, bound by the yes.
-- In the home currency the plan and its digest are the old ones, byte for byte.
CREATE FUNCTION north_star_internal.currency_planned(company uuid, facts jsonb, components jsonb, plan jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE home text; worth record; bare jsonb; near jsonb; BEGIN
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), currency_planned.company);
  IF home IS NULL OR home IS NOT DISTINCT FROM facts->>'currency' THEN RETURN plan; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(components) c WHERE (c->>'tax')::numeric <> 0) THEN
    RAISE EXCEPTION 'ledger.currencyTax'; END IF;
  -- What arrived or left in home money is what it is worth, whatever the rate; else the same answer
  -- the writer asks for (0442).
  IF plan ? 'moved' THEN
    -- More than a tenth away from the rate of the day, where there is one, is looked at twice.
    near := NULL; BEGIN
      near := north_star_internal.currency_worth(company, facts->>'currency', north_star_internal.ledger_civil_date(facts->>'day'),
        (plan->>'total')::numeric * 10::numeric ^ (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = facts->>'currency'));
    EXCEPTION WHEN raise_exception THEN near := NULL; END;
    IF near IS NOT NULL AND abs((plan#>>'{moved,amount}')::numeric - (near->>'worth')::numeric * 10::numeric ^ (SELECT c.minor_unit FROM platform.ledger_currencies c
        WHERE c.currency_code = home)) * 10 <= (near->>'worth')::numeric * 10::numeric ^ (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = home) THEN near := NULL; END IF;
    bare := (plan - 'postingDigest') || jsonb_build_object('homeRate', jsonb_build_object('currency', home, 'homeTotal', (plan#>>'{moved,amount}')::bigint,
      'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = home),
      'account', (SELECT a.account_code || ' ' || a.label FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), currency_planned.company, (plan#>>'{moved,accountId}')::uuid)))
      || CASE WHEN near IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('farFrom', near) END);
  ELSE
    SELECT * INTO worth FROM north_star_internal.currency_paper_worth(company, plan->>'entity', (plan->>'recordId')::uuid, facts->>'currency',
      north_star_internal.ledger_civil_date(facts->>'day'), plan->'legs');
    bare := (plan - 'postingDigest') || jsonb_build_object('homeRate', jsonb_build_object('rateId', worth.factor_id, 'rate', trim_scale(worth.rate)::text,
      'day', to_char(worth.rate_day, 'YYYY-MM-DD'), 'currency', home,
      'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = home),
      'homeTotal', worth.home_total::bigint) || CASE WHEN worth.follows IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('follows', worth.follows) END); END IF;
  RETURN bare || jsonb_build_object('postingDigest', encode(sha256(convert_to(bare::text, 'UTF8')), 'hex')); END $$;

-- At commit: what a stored entry says it is worth at home is worked out again from its own rows.
CREATE FUNCTION north_star_internal.currency_entry_checked(tenant uuid, environment uuid, entry uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.ledger_entries; home text; turned bigint; every bigint; debits numeric; credits numeric; whole numeric; rows jsonb; BEGIN
  SELECT * INTO x FROM platform.ledger_entries y WHERE (y.tenant_id, y.environment_id, y.entry_id) = (tenant, environment, entry);
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, x.company_id);
  SELECT count(l.converted), count(*), coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'D'), 0), coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'C'), 0),
      coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0), jsonb_agg(jsonb_build_object('n', l.line_number, 'side', l.side, 'amount', l.amount, 'converted', l.converted))
    INTO turned, every, debits, credits, whole, rows FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (tenant, environment, entry);
  IF home IS NULL OR home = x.currency_code THEN
    IF turned > 0 OR x.rate IS NOT NULL THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF;
    RETURN; END IF;
  IF turned <> every OR x.rate IS NULL THEN RAISE EXCEPTION 'ledger.homeAmountMissing'; END IF;
  IF debits <> credits THEN RAISE EXCEPTION 'ledger.homeUnbalanced'; END IF;
  IF debits = 0 THEN RAISE EXCEPTION 'ledger.homeAmountZero'; END IF;
  IF x.rate_from = 'rate' THEN
    IF NOT EXISTS (SELECT FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.factor_id, f.from_unit, f.to_unit, f.factor, f.factor_date)
          = (tenant, environment, x.rate_factor_id, x.currency_code, home, x.rate, x.rate_day)
        AND (f.company_id IS NULL OR f.company_id = x.company_id) AND f.factor_date <= x.accounting_date)
      OR debits <> north_star_internal.currency_home_total(whole, x.rate, x.currency_code, home)
      OR EXISTS (SELECT FROM jsonb_array_elements(rows) r JOIN north_star_internal.currency_home_shares(debits, rows) s ON s.n = (r->>'n')::integer
        WHERE s.converted IS DISTINCT FROM (r->>'converted')::bigint) THEN RAISE EXCEPTION 'ledger.homeAmountWrong'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.dated_factor_on(company uuid, kind text, from_u text, to_u text, day date, src text)
 RETURNS platform.dated_factors
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  found_row platform.dated_factors; BEGIN
  IF t IS NULL OR e IS NULL OR kind IS NULL OR day IS NULL OR NOT isfinite(day) OR src IS NULL
     OR from_u IS NULL OR to_u IS NULL OR from_u = to_u THEN
    RAISE EXCEPTION 'ledger.rateInvalid'; END IF;
  SELECT * INTO found_row FROM platform.dated_factors f
    WHERE (f.tenant_id, f.environment_id) = (t, e)
      AND (f.company_id = company OR f.company_id IS NULL)
      AND (f.unit_kind, f.from_unit, f.to_unit, f.source) = (kind, from_u, to_u, src)
      AND f.factor_date <= day
    ORDER BY f.factor_date DESC, (f.company_id IS NULL), f.revision DESC
    LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.rateMissing'; END IF;
  -- CURRENCY-1: 5 days, unless this company chose another number.
  IF day - found_row.factor_date > coalesce((SELECT s.rate_days FROM platform.currency_setups s
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) ORDER BY s.revision DESC LIMIT 1), 5) THEN RAISE EXCEPTION 'ledger.rateStale'; END IF;
  RETURN found_row; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  member jsonb; stored_set uuid; set_ids jsonb := '{}'; original_sets jsonb; cost_catalog jsonb; dimension_catalog jsonb;
  storage jsonb; target_sql text; live boolean;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]';
  reverses uuid; planned boolean; foreign_money boolean; rate platform.dated_factors; follows platform.ledger_entries; from_what text; copied jsonb; whole numeric; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3. In a transaction with a plan every entry must be in it.
  -- Without one, one entry stands alone, as before.
  planned := north_star_internal.ledger_entry_planned(company, kind, lines, provenance, original_entry);
  IF NOT planned OR (planned IS NULL AND current_setting('north_star.ledger_entry_written', true) = 'yes') THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    -- OO-1: an opening mirror is only the pre-seal void of one record's carry-in.
    IF lines IS NOT NULL OR NOT (kind IN ('posting','reversal') OR (kind = 'opening'
        AND provenance->>'reasonCode' = 'openItem.carryInVoid' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,'opening','openItem.carryIn',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid))))
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    -- REVERSE-1: a scheduled reversal mirrors one manual entry of this company.
    IF kind = 'reversal' THEN
      IF NOT EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,
          x.currency_code,x.entry_kind)=(t,e,company,original_entry,currency,'manual')) THEN
        RAISE EXCEPTION 'ledger.reversalOriginalRefused'; END IF;
      reverses := original_entry; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number), jsonb_agg(l.converted ORDER BY l.line_number)
      INTO lines,original_sets,copied FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid','postingRule.reverse') OR kind = 'reversal'
      OR (provenance->>'reasonCode' = 'openItem.carryIn' AND kind IS DISTINCT FROM 'opening') THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  -- POSTING-RULES-1: a rule's post is never a mirror, its reverse only one, both kind posting.
  IF provenance->>'reasonCode' LIKE 'postingRule.%' AND (kind IS DISTINCT FROM 'posting'
      OR provenance->>'reasonCode' NOT IN ('postingRule.post','postingRule.reverse')
      OR (provenance->>'reasonCode' = 'postingRule.post') = (original_entry IS NOT NULL)) THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual','reversal')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_typeof(date_basis) IS DISTINCT FROM 'object'
     OR jsonb_typeof(coalesce(provenance, '{}')) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(date_basis)) <> 1 THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF date_basis ? 'instant' AND (jsonb_typeof(date_basis->'instant') IS DISTINCT FROM 'string'
     OR date_basis->>'instant' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$') THEN
    RAISE EXCEPTION 'ledger.instantWithoutOffset'; END IF;
  -- Lock 3: the company closed-through row.
  SELECT * INTO period FROM platform.ledger_companies
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF date_basis ? 'instant' THEN
    entry_day := north_star_internal.ledger_business_day(company, (date_basis->>'instant')::timestamptz);
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening','reversal')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void',
        'postingRule.post','postingRule.reverse'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- OO-1 (OPENING-OPEN-ITEMS rules 2b, 2c): every opening entry is dated the
  -- cut-over day C = books start - 1, and none posts once the cut-over is sealed.
  IF kind = 'opening' AND period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  IF kind = 'opening' AND entry_day IS DISTINCT FROM period.books_start - 1 THEN
    RAISE EXCEPTION 'ledger.openingDateRefused: %', period.books_start - 1; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  -- REVERSE-1: only a scheduled obligation for this exact day authorizes a reversal.
  IF kind = 'reversal' AND NOT EXISTS (SELECT FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.reverse_on)=(t,e,company,original_entry,entry_day)
        AND r.state <> 'posted') THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  -- CURRENCY-1: an entry in another currency than the books carries its home amount. A company
  -- whose books held several before there was a home currency has none, and stays apart as it was.
  foreign_money := currency IS DISTINCT FROM period.home_currency AND period.home_currency IS NOT NULL;
  IF foreign_money THEN
    IF original_entry IS NOT NULL THEN
      SELECT * INTO STRICT follows FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(t,e,original_entry);
      from_what := 'entry';
    ELSIF kind = 'manual' AND provenance->>'reasonCode' IN ('bank.depositVoid','bank.postReversal','bank.differenceUndo') THEN
      -- An undo that hands in opposite lines names what it takes back, and carries its cents.
      SELECT * INTO follows FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.currency_code,x.entry_id)
        =(t,e,company,currency,(provenance->>'takesBackEntry')::uuid);
      SELECT jsonb_agg(l.converted ORDER BY l.line_number) INTO copied FROM platform.ledger_lines l
        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,follows.entry_id);
      IF follows.entry_id IS NULL OR jsonb_array_length(copied) IS DISTINCT FROM jsonb_array_length(lines)
        OR EXISTS (SELECT FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,n) JOIN platform.ledger_lines o
          ON (o.tenant_id,o.environment_id,o.entry_id,o.line_number)=(t,e,follows.entry_id,x.n::integer)
          WHERE ((x.l->>'accountId')::uuid,x.l->>'side',(x.l->>'amount')::bigint)
            IS DISTINCT FROM (o.account_id,CASE o.side WHEN 'D' THEN 'C' ELSE 'D' END,o.amount))
        THEN RAISE EXCEPTION 'ledger.takesBackUnnamed'; END IF;
      from_what := 'entry';
    ELSIF NOT north_star_internal.currency_may_enter(kind, provenance) THEN
      RAISE EXCEPTION 'ledger.currencyNotHere: %, %', period.home_currency, currency;
    ELSE
      rate := north_star_internal.currency_rate_for(company, currency, entry_day);
      from_what := 'rate'; END IF; END IF;
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
    ORDER BY a.account_id FOR SHARE;
  FOR line, n IN SELECT value, ordinality FROM jsonb_array_elements(lines) WITH ORDINALITY LOOP
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line - ARRAY['accountId','roleId','qualifier','side','amount','costObject','dimensions','expectedRoleId'] <> '{}'
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    IF line ? 'expectedRoleId' AND line->>'expectedRoleId' IS DISTINCT FROM acct.kind_role_id
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND original_entry IS NULL THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF foreign_money AND original_entry IS NULL THEN
      PERFORM north_star_internal.currency_line_allowed(company, account, acct.kind_role_id, period.home_currency); END IF;
    IF kind IN ('manual','opening','reversal') THEN
      -- OO-1 (rule 2a): only a carry-in (or its pre-seal void) touches a control
      -- account, only receivable<->customer or payable<->supplier, and its
      -- other side is opening balance equity, nothing else.
      IF acct.control_subledger_id IS NOT NULL AND NOT (kind = 'opening'
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND coalesce(line->>'roleId', acct.kind_role_id) = acct.kind_role_id
          AND (acct.kind_role_id, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF kind = 'opening' AND acct.control_subledger_id IS NULL
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND acct.kind_role_id <> 'northstar.ledger:role.opening_balance' THEN
        RAISE EXCEPTION 'ledger.carryInCounterRefused'; END IF;
      line_role := acct.kind_role_id;
    ELSE
      line_role := line->>'roleId';
      SELECT r.role_class INTO line_class FROM platform.ledger_core_roles r WHERE r.role_id = line_role;
      IF kind = 'posting' AND line_class = acct.role_class AND acct.kind_role_id IS DISTINCT FROM line_role THEN
        RAISE EXCEPTION 'ledger.roleMisfit'; END IF;
      IF kind = 'posting' AND acct.control_subledger_id IS NOT NULL AND NOT (
          coalesce(provenance->>'reasonCode', '') IN ('openItem.issue','openItem.void')
          AND (line_role, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'),
            ('northstar.ledger:role.supplier_prepayments','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    IF line ? 'costObject' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
    IF line ? 'costObject' AND NOT north_star_internal.ledger_cost_member_valid(line->'costObject')
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    IF line ? 'dimensions' AND NOT north_star_internal.ledger_dimension_list_valid(line->'dimensions')
      THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
    IF line ? 'dimensions' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.dimensionRole'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint) ||
      CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject',line->'costObject') ELSE '{}'::jsonb END ||
      CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END); END LOOP;
  -- IDs and amounts only: labels never enter the digest. One derivation, shared with every claim issuer.
  digest := north_star_internal.ledger_entry_digest(company, kind, currency, entry_day, lines, provenance);
  IF EXISTS (SELECT FROM jsonb_array_elements(accepted) l JOIN platform.ledger_origin_accounts d
      ON (d.tenant_id,d.environment_id,d.company_id,d.account_id)=(t,e,company,(l->>'accountId')::uuid))
    AND NOT EXISTS (SELECT FROM north_star_internal.ledger_claimed_origins c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.release_id,c.claimed_xact,c.inputs_digest)=
        (t,e,company,released,pg_current_xact_id(),digest)
        AND c.original_entry_id IS NOT DISTINCT FROM original_entry) THEN
    RAISE EXCEPTION 'ledger.originClaimRequired'; END IF;
  IF original_entry IS NULL AND (jsonb_path_exists(accepted,'$[*].costObject') OR jsonb_path_exists(accepted,'$[*].dimensions')) THEN
    cost_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    -- ME-3a: every distinct member of every line, in (dimensionId, entityId, recordId) order.
    FOR member IN SELECT m FROM (SELECT DISTINCT x.m FROM jsonb_array_elements(accepted) leg,
        jsonb_array_elements(north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions')) x(m)) members
        WHERE NOT north_star_internal.ledger_mark_copied(company, kind, provenance, m)
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        IF north_star_internal.ledger_mark_derived(released, company, kind, provenance, member) THEN
          IF NOT north_star_internal.ledger_mark_known(released, company, member) THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF;
          CONTINUE; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || CASE WHEN member->>'dimensionId' = 'costObject' THEN ' FOR SHARE NOWAIT)' ELSE ' FOR KEY SHARE NOWAIT)' END INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions') AS m
        FROM jsonb_array_elements(accepted) leg WHERE leg ? 'costObject' OR leg ? 'dimensions') members ORDER BY m::text COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,member) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,member);
      set_ids := set_ids || jsonb_build_object(member::text,stored_set); END LOOP; END IF;
  -- CURRENCY-1: what each line is worth at home, never taken from the caller.
  IF foreign_money AND copied IS NOT NULL THEN
    SELECT jsonb_agg(a || jsonb_build_object('converted', copied->((a->>'n')::integer-1)) ORDER BY (a->>'n')::integer)
      INTO accepted FROM jsonb_array_elements(accepted) a;
  ELSIF foreign_money THEN
    SELECT coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0) INTO whole FROM jsonb_array_elements(accepted) a;
    whole := north_star_internal.currency_home_total(whole, rate.factor, currency, period.home_currency);
    IF whole = 0 THEN RAISE EXCEPTION 'ledger.homeAmountZero'; END IF;
    SELECT jsonb_agg(a || jsonb_build_object('converted', s.converted) ORDER BY s.n) INTO accepted
      FROM jsonb_array_elements(accepted) a JOIN north_star_internal.currency_home_shares(whole, accepted) s
        ON s.n = (a->>'n')::integer; END IF;
  -- Lock 6: balance rows, ascending, missing rows included.
  INSERT INTO platform.ledger_balances AS b (tenant_id, environment_id, company_id, account_id, currency_code,
      accounting_month, debit_total, credit_total, recorded_horizon, home_debit_total, home_credit_total)
    SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded,
      coalesce(sum(coalesce((a->>'converted')::bigint, (a->>'amount')::bigint)) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum(coalesce((a->>'converted')::bigint, (a->>'amount')::bigint)) FILTER (WHERE a->>'side' = 'C'), 0)
      FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      ORDER BY (a->>'accountId')::uuid
    ON CONFLICT (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month) DO UPDATE
      SET debit_total = b.debit_total + EXCLUDED.debit_total, credit_total = b.credit_total + EXCLUDED.credit_total,
          home_debit_total = b.home_debit_total + EXCLUDED.home_debit_total,
          home_credit_total = b.home_credit_total + EXCLUDED.home_credit_total,
          recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);
  -- Lock 7: the per-company entry-number counter, last.
  UPDATE platform.ledger_entry_counters SET last_number = last_number + 1
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) RETURNING last_number INTO entry_no;
  IF entry_no IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest,
      reverses_entry_id, rate, rate_day, rate_factor_id, rate_from)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest, reverses, coalesce(rate.factor, follows.rate), coalesce(rate.factor_date, follows.rate_day),
      coalesce(rate.factor_id, follows.rate_factor_id), from_what);
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      qualifier, side, currency_code, amount, dimension_set_id, converted)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint, CASE WHEN original_entry IS NOT NULL THEN (original_sets->>((a->>'n')::integer-1))::uuid
        ELSE (set_ids->>(north_star_internal.ledger_dimension_join(a->'costObject',a->'dimensions')::text))::uuid END, (a->>'converted')::bigint FROM jsonb_array_elements(accepted) a;
  -- The projection equals the sum of lines and their greatest recorded_at,
  -- recomputed in this transaction for every row this entry touched.
  IF EXISTS (SELECT FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code, b.accounting_month) =
            (t, e, company, currency, entry_month)
        AND b.account_id IN (SELECT (a->>'accountId')::uuid FROM jsonb_array_elements(accepted) a)
        AND NOT EXISTS (SELECT FROM (
          SELECT coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debits,
                 coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits,
                 coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'D'), 0) AS home_debits,
                 coalesce(sum(l.home_amount) FILTER (WHERE l.side = 'C'), 0) AS home_credits, max(x.recorded_at) AS horizon
            FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
                  (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code)
              AND x.accounting_date >= b.accounting_month
              AND x.accounting_date < b.accounting_month + interval '1 month') summed
          WHERE (summed.debits, summed.credits, summed.home_debits, summed.home_credits, summed.horizon) IS NOT DISTINCT FROM
                (b.debit_total, b.credit_total, b.home_debit_total, b.home_credit_total, b.recorded_horizon))) THEN
    RAISE EXCEPTION 'ledger.projectionMismatch'; END IF;
  RETURN entry; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_entry_balanced()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE line_count bigint; debits numeric; credits numeric; BEGIN
  SELECT count(*), coalesce(sum(amount) FILTER (WHERE side = 'D'), 0), coalesce(sum(amount) FILTER (WHERE side = 'C'), 0)
    INTO line_count, debits, credits FROM platform.ledger_lines
    WHERE (tenant_id, environment_id, entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.entry_id);
  IF line_count < 2 THEN RAISE EXCEPTION 'ledger.tooFewLines'; END IF;
  IF debits <> credits THEN RAISE EXCEPTION 'ledger.unbalanced'; END IF;
  PERFORM north_star_internal.currency_entry_checked(NEW.tenant_id, NEW.environment_id, NEW.entry_id);
  RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_reverse_post(released uuid, company uuid, posted uuid, invocation uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  legs jsonb; day date; currency text; reversal uuid; BEGIN
  SELECT x.accounting_date, x.currency_code INTO day, currency FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (t, e, company, posted);
  SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id, 'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
      'amount', l.amount) ORDER BY l.line_number) INTO legs
    FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, posted);
  reversal := north_star_internal.ledger_write_entry(released, company, 'manual',
    jsonb_build_object('civil', to_char(day, 'YYYY-MM-DD')), currency, legs,
    jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.postReversal')
      || north_star_internal.currency_takes_back(company, currency, posted), NULL);
  UPDATE platform.bank_line_posts p SET live = false, reversal_entry_id = reversal, reversal_invocation_id = invocation
    WHERE (p.tenant_id, p.environment_id, p.entry_id) = (t, e, posted) AND p.live;
  RETURN reversal; END $$;

CREATE OR REPLACE FUNCTION platform.bank_apply_deposit_void(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; d platform.bank_deposits; reason text; legs jsonb; entry uuid;
  day date; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_deposit_void',
    'northstar.ledger:permission.bank_deposit', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['depositId','date','reason']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'void');
  IF jsonb_typeof(args->'date') IS DISTINCT FROM 'string'
     OR coalesce(jsonb_typeof(args->'reason'), 'null') NOT IN ('null', 'string')
     OR char_length(coalesce(args->>'reason', '')) > 500 THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  reason := nullif(btrim(coalesce(args->>'reason', '')), '');
  IF reason IS NULL THEN RAISE EXCEPTION 'bank.reasonRequired'; END IF;
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  PERFORM FROM platform.bank_reconciliations x JOIN platform.bank_deposits y
      ON (y.tenant_id, y.environment_id, y.company_id, y.bank_account_id, y.currency_code)
        = (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
    WHERE (y.tenant_id, y.environment_id, y.company_id, y.deposit_id)
        = (t, e, head.company, north_star_internal.bank_uuid(args->'depositId')) AND x.state <> 'discarded'
    FOR SHARE OF x;
  SELECT * INTO d FROM platform.bank_deposits x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.deposit_id)
      = (t, e, head.company, north_star_internal.bank_uuid(args->'depositId')) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'bank.depositUnavailable'; END IF;
  IF d.state <> 'posted' THEN RAISE EXCEPTION 'bank.depositVoided'; END IF;
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m
      WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id) = (t, e, head.company, d.entry_id) AND m.live)
     AND (north_star_internal.bank_entry_open_match(head.company, d.entry_id)
       OR day <= (SELECT max(x.period_end) FROM platform.bank_reconciliations x
         WHERE (x.tenant_id, x.environment_id, x.company_id, x.bank_account_id, x.currency_code)
           = (t, e, head.company, d.bank_account_id, d.currency_code) AND x.state = 'completed')) THEN
    RAISE EXCEPTION 'bank.depositReconciled'; END IF;
  IF day < (SELECT x.accounting_date FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, d.entry_id)) THEN
    RAISE EXCEPTION 'bank.voidBeforeDeposit'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, d.entry_id) AND NOT a.active) THEN
    RAISE EXCEPTION 'bank.accountRetired'; END IF;
  SELECT jsonb_agg(jsonb_build_object('accountId', l.account_id, 'side', CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
      'amount', l.amount) ORDER BY l.line_number) INTO legs
    FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id) = (t, e, d.entry_id);
  entry := north_star_internal.ledger_write_entry(released, head.company, 'manual',
    jsonb_build_object('civil', args->>'date'), d.currency_code, legs,
    jsonb_build_object('operationReceiptId', head.invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.depositVoid')
      || north_star_internal.currency_takes_back(head.company, d.currency_code, d.entry_id), NULL);
  UPDATE platform.bank_deposits x SET state = 'voided', void_entry_id = entry, void_reason = reason,
      void_invocation_id = head.invocation, voided_at = clock_timestamp(),
      void_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
    WHERE (x.tenant_id, x.environment_id, x.deposit_id) = (t, e, d.deposit_id);
  UPDATE platform.bank_deposit_items i SET live = false
    WHERE (i.tenant_id, i.environment_id, i.deposit_id) = (t, e, d.deposit_id) AND i.live;
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact', 'deposit',
      'old', jsonb_build_object('depositId', d.deposit_id, 'state', 'posted'),
      'new', jsonb_build_object('depositId', d.deposit_id, 'state', 'voided', 'entryId', entry))))); END $$;

-- BANK-MATCH-1: a difference taken back carries the home cents it was booked with.
CREATE OR REPLACE FUNCTION north_star_internal.bank_match_undo(released uuid, s platform.bank_match_sets, invocation uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  legs jsonb; written uuid; posted uuid; BEGIN
  IF s.undone_at IS NOT NULL THEN RAISE EXCEPTION 'bank.matchUndone'; END IF;
  -- BANK-RULES-1 (0439): what was made of a line is let go only by the undo of that booking.
  IF EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set)
      AND m.live AND north_star_internal.bank_line_made(m.line_id, true)) THEN RAISE EXCEPTION 'bank.lineBooked'; END IF;
  SELECT p.entry_id INTO posted FROM platform.bank_line_posts p JOIN platform.bank_reconciliation_matches m
      ON (m.tenant_id, m.environment_id, m.entry_id) = (p.tenant_id, p.environment_id, p.entry_id) AND m.live
    WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set) AND p.live;
  IF s.difference_entry IS NOT NULL THEN
    SELECT jsonb_agg(jsonb_build_object('accountId', j.account_id, 'side', CASE j.side WHEN 'D' THEN 'C' ELSE 'D' END, 'amount', j.amount)
        ORDER BY j.line_number) INTO legs
      FROM platform.ledger_lines j WHERE (j.tenant_id, j.environment_id, j.entry_id) = (t, e, s.difference_entry);
    written := north_star_internal.ledger_write_entry(released, s.company_id, 'manual', jsonb_build_object('civil',
        to_char(greatest(north_star_internal.ledger_business_day(s.company_id, clock_timestamp()), (SELECT x.accounting_date FROM platform.ledger_entries x
          WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, s.difference_entry))), 'YYYY-MM-DD')), s.currency_code, legs,
      jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'bank.differenceUndo')
        || north_star_internal.currency_takes_back(s.company_id, s.currency_code, s.difference_entry), NULL); END IF;
  UPDATE platform.bank_reconciliation_matches m SET live = false, unmatch_invocation_id = invocation
    WHERE (m.tenant_id, m.environment_id, m.match_set) = (t, e, s.match_set);
  UPDATE platform.bank_match_sets x SET undone_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid,
      undone_invocation_id = invocation, undone_at = clock_timestamp(), undo_entry = written
    WHERE (x.tenant_id, x.environment_id, x.match_set) = (t, e, s.match_set);
  IF posted IS NOT NULL THEN written := north_star_internal.bank_reverse_post(released, s.company_id, posted, invocation); END IF;
  RETURN written; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_manual_plan(released uuid, operation text, company uuid, draft_id uuid, expected_revision bigint, reviewing boolean, OUT revision bigint, OUT state text, OUT currency text, OUT civil text, OUT lines jsonb, OUT rows jsonb, OUT posting_digest text, OUT reverse_on text)
 RETURNS record
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  b record; doc record; minor smallint; line jsonb; account uuid; side text; account_role text;
  bound jsonb := '[]'; dim jsonb; cost_link jsonb; source_read jsonb; target_expr text := 'NULL::uuid'; role_class text; member jsonb;
  catalog jsonb; dimension_catalog jsonb; storage jsonb; target_sql text; label text; labels jsonb; amount_text text;
  refusal text; target text; i integer;
  identity_col text; revision_col text; archived_col text; state_col text; parent_col text;
  reverse_expr text := 'NULL::text'; tax_expr text := ''; tax jsonb;
  other jsonb; others text := ''; other_count integer := 0; rate_said jsonb; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released,operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header,b.binding#>>'{state,field}');
  parent_col := b.relation#>>'{relationColumn,physicalName}';
  lines := '[]'; rows := '[]';
  -- ME-3a: X21's one cost-object binding is the costObject kind of the same
  -- list; a v3 binding carries one to four kinds sorted by dimension ID.
  IF b.binding ? 'costObject' THEN
    bound := jsonb_build_array(jsonb_build_object('dimensionId','costObject') || (b.binding->'costObject'));
  ELSIF b.binding ? 'dimensions' THEN bound := b.binding->'dimensions'; END IF;
  -- REVERSE-1: an optional reverse-on date, read only when the binding declares it.
  IF b.binding#>>'{roles,reverseOn}' IS NOT NULL THEN
    reverse_expr := format('to_char(h.%I, ''YYYY-MM-DD'')',
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,reverseOn}')); END IF;
  -- SALES-TAX-T7A: which tax a line is about and what it does, where the journal has the two fields.
  IF b.binding ? 'handTax' THEN
    tax_expr := format(', ''taxName'', l.%I, ''taxUse'', l.%I',
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,taxFieldId}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,useFieldId}')); END IF;
  IF reviewing THEN
    IF NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id,ptr.environment_id,ptr.release_id)=(tenant,environment,released))
      OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.journal_post','northstar.ledger:capability.journal')
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=operation
        AND north_star_internal.ledger_may(company,op->>'permissionId',b.header->>'entityId'))
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); END IF;
  IF jsonb_array_length(bound) > 0 THEN
    target_expr := 'jsonb_build_array(';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      SELECT r INTO STRICT cost_link FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=dim->>'relationId';
      SELECT v INTO source_read FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')#>CASE WHEN b.binding ? 'costObject' THEN '{ledgerCostObjects,sources}'::text[]
          ELSE '{ledgerDimensions,sources}'::text[] END) v WHERE v->>'operationId'=operation
          AND (b.binding ? 'costObject' OR v->>'dimensionId'=dim->>'dimensionId');
      IF NOT north_star_internal.ledger_may(company,source_read#>>'{read,permissionId}',source_read#>>'{read,resourceId}')
        THEN RAISE EXCEPTION '%', refusal; END IF;
      IF reviewing AND (NOT north_star_internal.ledger_may(company,source_read#>>'{headerRead,permissionId}',source_read#>>'{headerRead,resourceId}')
          OR NOT north_star_internal.ledger_may(company,source_read#>>'{lineRead,permissionId}',source_read#>>'{lineRead,resourceId}'))
        THEN RAISE EXCEPTION '%', refusal; END IF;
      bound := jsonb_set(bound, ARRAY[(i-1)::text], dim || jsonb_build_object('link', cost_link));
      target_expr := target_expr || CASE WHEN i > 1 THEN ',' ELSE '' END || format('%s.%I',
        CASE dim->>'scope' WHEN 'header' THEN 'h' ELSE 'l' END, cost_link#>>'{relationColumn,physicalName}');
      -- SHOP-RESULT-1A: the journal's own choice stands behind those of the lines.
      IF dim ? 'otherwise' THEN
        SELECT r INTO STRICT other FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=dim->>'otherwise';
        others := others || format(',h.%I', other#>>'{relationColumn,physicalName}');
        bound := jsonb_set(bound, ARRAY[(i-1)::text,'otherwiseAt'], to_jsonb(jsonb_array_length(bound) + other_count));
        other_count := other_count + 1; END IF; END LOOP;
    target_expr := target_expr || others || ')'; END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, %17$s AS reverse_on, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I, ''targets'', %16$s%18$s) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
    ' WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.legal_entity_id = $4 AND l.%11$I = $3 AND l.%12$I IS NULL) AS lines'
    ' FROM north_star_module.%13$I h WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.legal_entity_id = $4'
    ' AND h.%14$I = $3 AND h.%15$I IS NULL',
    revision_col, state_col,
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,kind}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,currency}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,date}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,side}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'),
    b.line->>'physicalTableName', parent_col, b.line#>>'{archive,archivedAtColumn}',
    b.header->>'physicalTableName', identity_col, archived_col, target_expr, reverse_expr, tax_expr)
    INTO doc USING tenant, environment, draft_id, company;
  IF doc.state IS DISTINCT FROM b.binding#>>'{state,from}' THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF expected_revision IS NOT NULL AND doc.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF doc.kind = b.binding#>>'{options,opening}' THEN RAISE EXCEPTION 'ledger.openingNotYet'; END IF;
  IF doc.kind IS DISTINCT FROM b.binding#>>'{options,manual}' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF doc.reverse_on IS NOT NULL AND north_star_internal.ledger_civil_date(doc.reverse_on) <= north_star_internal.ledger_civil_date(doc.civil) THEN RAISE EXCEPTION 'ledger.reverseOnNotAfter'; END IF;
  -- Never silently: a reverse-on date posts only through a review card that names it
  -- (a cost-object or dimension binding has one; its digest covers the date).
  IF doc.reverse_on IS NOT NULL AND cost_link IS NULL THEN RAISE EXCEPTION 'ledger.reverseOnNeedsReview'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF jsonb_array_length(doc.lines) < 2 OR jsonb_array_length(doc.lines) > 200 THEN
    RAISE EXCEPTION 'ledger.lineCount'; END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(doc.lines) LOOP
    SELECT a.account_id,r.role_class,r.role_id INTO account,role_class,account_role FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, line->>'account');
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    side := CASE line->>'side' WHEN b.binding#>>'{options,debit}' THEN 'D'
      WHEN b.binding#>>'{options,credit}' THEN 'C' END;
    IF side IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    tax := north_star_internal.ledger_hand_tax(company, account, b.binding->'handTax', line);
    member := '{}'; labels := '[]';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      cost_link := dim->'link'; target := line->'targets'->>(i-1);
      IF target IS NULL AND dim ? 'otherwiseAt' AND role_class IN ('income','expense') THEN
        target := line->'targets'->>((dim->>'otherwiseAt')::integer); END IF;
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      IF target IS NULL AND NOT (cost_link#>>'{relationColumn,nullable}')::boolean
        THEN RAISE EXCEPTION '%', refusal; END IF;
      label := CASE WHEN role_class IN ('income','expense') THEN 'Unassigned' ELSE '' END;
      IF target IS NOT NULL AND (dim->>'scope'='line' OR role_class IN ('income','expense')) THEN
        IF dim->>'dimensionId' = 'costObject' THEN
          member := member || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',cost_link->>'targetEntityId',
            'recordId',target));
        ELSE
          member := member || jsonb_build_object('dimensions',coalesce(member->'dimensions','[]') || jsonb_build_array(jsonb_build_object(
            'dimensionId',dim->>'dimensionId','entityId',cost_link->>'targetEntityId','recordId',target))); END IF;
        IF reviewing THEN
          IF role_class NOT IN ('income','expense') THEN
            RAISE EXCEPTION '%', CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectRole' ELSE 'ledger.dimensionRole' END; END IF;
          target_sql := CASE WHEN dim->>'dimensionId' = 'costObject'
            THEN north_star_internal.ledger_cost_target_sql(catalog,storage,company,cost_link->>'targetEntityId')
            ELSE north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,dim->>'dimensionId',
              cost_link->>'targetEntityId') END;
          IF target_sql IS NULL THEN RAISE EXCEPTION '%', refusal; END IF;
          EXECUTE target_sql INTO label USING tenant,environment,company,target::uuid;
          IF label IS NULL THEN RAISE EXCEPTION '%', refusal; END IF; END IF; END IF;
      labels := labels || to_jsonb(label); END LOOP;
    IF reviewing THEN
      amount_text := round((line->>'amount')::numeric,minor)::text;
      rows := rows || jsonb_build_array(jsonb_build_array((line->>'account') || coalesce(' (' || (tax->>'name') || ', '
        || CASE tax->>'taxUse' WHEN 'claimedBack' THEN 'claimed back' ELSE 'payment' END || ')', ''),
        CASE side WHEN 'D' THEN amount_text ELSE '' END,CASE side WHEN 'C' THEN amount_text ELSE '' END) || labels); END IF;
    IF jsonb_array_length(bound) > 0 THEN member := member || jsonb_build_object('expectedRoleId',account_role); END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor)) || member || coalesce(tax - 'name', '{}')); END LOOP;
  revision := doc.revision; state := doc.state; currency := doc.currency; civil := doc.civil; reverse_on := doc.reverse_on;
  -- CURRENCY-1: a journal in another currency has a digest too where its lines carry no marks, so it is
  -- posted only by a yes that was shown its rate. Its lines stand on its own page: none is told here.
  rate_said := north_star_internal.currency_rate_said(company, currency, north_star_internal.ledger_civil_date(civil));
  IF jsonb_array_length(bound) = 0 THEN rows := '[]'; END IF;
  -- Byte-identical for a draft without a reverse-on date.
  IF jsonb_array_length(bound) > 0 OR rate_said <> '[]' THEN
    posting_digest := encode(sha256(convert_to((jsonb_build_array(company,draft_id,revision,civil,currency,lines) ||
      CASE WHEN reverse_on IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(reverse_on) END ||
      -- CURRENCY-1: the yes covers the rate it was shown; empty for the company's own currency.
      rate_said)::text,'UTF8')),'hex'); END IF;
  RETURN; END $$;

-- What an amount in another currency is worth at home on a day, with the rate it takes: read before
-- a yes. Nothing for the currency of the books; it refuses as the entry would.
CREATE FUNCTION north_star_internal.currency_worth(company uuid, currency text, day date, whole numeric) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('rateId', r.factor_id, 'rate', trim_scale(r.factor)::text, 'day', to_char(r.factor_date, 'YYYY-MM-DD'), 'currency', r.to_unit,
      'amount', round($4 / 10::numeric ^ k.minor_unit, k.minor_unit)::text,
      'worth', round(north_star_internal.currency_home_total($4, r.factor, $2, r.to_unit) / 10::numeric ^ h.minor_unit, h.minor_unit)::text)
    FROM north_star_internal.currency_rate_for($1, $2, $3) r
    JOIN platform.ledger_currencies k ON k.currency_code = $2 JOIN platform.ledger_currencies h ON h.currency_code = r.to_unit
    WHERE r.factor_id IS NOT NULL $$;

-- The same for whoever may post a journal in that company, before there is one; or may press there the
-- very operation that is named, which books the amount itself: a line of the bank, a deposit, an open bill.
-- Asked is the right the act itself asks when it books: of the bank's acts the pair the ledger has for
-- them, as bank_apply_head does, and for a match the tick of who prepares the month; of an old bill the
-- right on its own type. The right comes first, then whether it is home money, and only then the cents.
CREATE FUNCTION platform.currency_worth_read(company uuid, currency text, day date, amount numeric, operation text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.ledger_may(currency_worth_read.company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    AND NOT EXISTS (SELECT FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(
          p.release_id, 'northstar.compiler:projection-family.operation-catalog')->'operations') o
        WHERE (p.tenant_id, p.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
          AND o->>'operationId' = currency_worth_read.operation AND o->>'lifecycle' = 'active'
          AND (north_star_internal.ledger_may(currency_worth_read.company, o->>'permissionId', o#>>'{openItem,item,entityId}')
            OR EXISTS (SELECT FROM platform.capability_engine_grants g WHERE g.capability_id = o#>>'{effect,capability,targetId}' AND g.binding = ''
              AND g.capability_id IN ('northstar.ledger:capability.bank_line_post', 'northstar.ledger:capability.bank_deposit', 'northstar.ledger:capability.bank_match')
              AND north_star_internal.ledger_may(currency_worth_read.company, g.permission_id, g.resource_id))
            OR (o#>>'{effect,capability,targetId}' = 'northstar.ledger:capability.bank_match'
              AND north_star_internal.role_press_held('prepareMonth', currency_worth_read.company, currency_worth_read.operation, NULL)))) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), currency_worth_read.company)
      AND c.home_currency = currency_worth_read.currency) THEN RETURN NULL; END IF;
  RETURN north_star_internal.currency_worth(company, currency, day,
    north_star_internal.ledger_minor_units(amount, (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = currency_worth_read.currency))); END $$;

-- 0154, and what a journal in another currency is worth at home. One without marks tells that alone.
CREATE OR REPLACE FUNCTION platform.ledger_manual_review(released uuid, operation text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('revision',p.revision,'currency',p.currency,'date',p.civil,'rows',p.rows,'postingDigest',p.posting_digest)
    || CASE WHEN p.reverse_on IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reverseOn',p.reverse_on) END
    || CASE WHEN w.worth IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('worth',w.worth) END
    FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,NULL,true) p
    CROSS JOIN LATERAL (SELECT north_star_internal.currency_worth(company,p.currency,north_star_internal.ledger_civil_date(p.civil),
      (SELECT sum((l->>'amount')::numeric) FROM jsonb_array_elements(p.lines) l WHERE l->>'side' = 'D')) AS worth) w
$$;

CREATE OR REPLACE FUNCTION platform.ledger_apply_document_post(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid, channel text, policy_version text, input jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; invocation uuid; locked text; b record; company uuid; doc record; entry uuid; entry_no bigint; changed integer;
  violated text; state_col text; revision_col text; archived_col text; identity_col text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR (input ? 'arguments' AND jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  draft_id := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger',
    released, expected_fence, operation, request_key, input, channel);
  -- Lock 1 and 2: the pointer and the policy epoch.
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(tenant, environment);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header, b.binding#>>'{state,field}');
  -- Lock 3: the posted record's header. A line writer holds it FOR SHARE.
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND %I = $3 AND %I IS NULL FOR NO KEY UPDATE',
      b.header->>'physicalTableName', identity_col, archived_col)
    INTO company USING tenant, environment, draft_id;
  IF company IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- Lock 4: authority for the header's stored company, then its master row.
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- CURRENCY-1: no rate is typed between the plan that names it and the entry that takes it.
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR SHARE;
  SELECT * INTO doc FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,(input->>'expectedRevision')::bigint,false);
  IF doc.posting_digest IS NOT NULL THEN
    -- CURRENCY-1: nobody was shown what it is worth at home. In home money there is nothing of that to say.
    IF coalesce(input->'arguments', '{}') = '{}' AND north_star_internal.currency_rate_said(company, doc.currency,
        north_star_internal.ledger_civil_date(doc.civil)) <> '[]' THEN RAISE EXCEPTION 'ledger.currencyNeedsReview: %', doc.currency; END IF;
    IF input->'arguments' IS DISTINCT FROM jsonb_build_object('postingDigest',doc.posting_digest)
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  ELSIF input ? 'arguments' AND input->'arguments' <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<journal>> BEGIN
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', doc.civil),
      doc.currency, (SELECT jsonb_agg(l - 'taxUse' ORDER BY n) FROM jsonb_array_elements(doc.lines) WITH ORDINALITY x(l, n)), jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1,
        'sourceTypeId', b.header->>'entityId', 'recordId', draft_id, 'sourceHeaderRevision', doc.revision), NULL);
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
    IF violated = 'ledger_entries_document_key' THEN RAISE EXCEPTION 'ledger.documentPosted'; END IF;
    RAISE; END;
  INSERT INTO platform.ledger_hand_tax_lines(tenant_id, environment_id, company_id, entry_id, line_number, component_id, tax_use)
    SELECT tenant, environment, company, entry, n::integer, l->>'qualifier', l->>'taxUse'
      FROM jsonb_array_elements(doc.lines) WITH ORDINALITY x(l, n) WHERE l ? 'taxUse';
  -- REVERSE-1: the obligation is a row in the original's transaction, never a second entry.
  -- No closed-books check here: the plan refused reverse_on <= date, the writer refused
  -- date <= closed_through, and it holds the company row FOR SHARE (lock 3) until commit.
  IF doc.reverse_on IS NOT NULL THEN
    INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id,
        currency_code, reverse_on, state)
      VALUES (tenant, environment, company, entry, doc.currency, north_star_internal.ledger_civil_date(doc.reverse_on), 'due'); END IF;
  -- The state flip: exactly one row, pinned by record, company, revision,
  -- state and liveness.
  EXECUTE format('UPDATE north_star_module.%I SET %I = $5, %I = %I + 1 WHERE tenant_id = $1 AND environment_id = $2'
      ' AND legal_entity_id = $4 AND %I = $3 AND %I = $6 AND %I = $7 AND %I IS NULL',
      b.header->>'physicalTableName', state_col, revision_col, revision_col, identity_col, revision_col, state_col,
      archived_col)
    USING tenant, environment, draft_id, company, b.binding#>>'{state,to}', doc.revision, doc.state;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'ledger.documentChanged'; END IF;
  PERFORM north_star_internal.record_transitions(b.header->>'physicalTableName', identity_col,
    state_col, b.header->>'entityId', company, draft_id, doc.state, b.binding#>>'{state,to}');
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', doc.revision + 1, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'state', 'old', doc.state, 'new', b.binding#>>'{state,to}'),
      jsonb_build_object('fact', 'entryNumber', 'old', NULL, 'new', entry_no::text)) ||
      CASE WHEN doc.reverse_on IS NULL THEN '[]'::jsonb
        ELSE jsonb_build_array(jsonb_build_object('fact', 'reverseOn', 'old', NULL, 'new', doc.reverse_on)) END); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE plan jsonb; over record; BEGIN
  IF NOT facts ? 'creditedClaims' THEN
    RETURN north_star_internal.currency_planned(company, facts, components,
      north_star_internal.open_item_post_credit_plan(binding, company, item_id, facts, components)); END IF;
  plan := north_star_internal.open_item_post_credit_plan(binding, company, item_id, facts - 'creditedClaims', components);
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'creditedClaims') c WHERE (c->>'taken')::numeric <= 0) THEN
    RAISE EXCEPTION 'openItemPost.creditQuantityInvalid'; END IF;
  SELECT greatest(max((c->>'claimed')::numeric - (c->>'earlier')::numeric), 0) AS remaining, sum((c->>'taken')::numeric) AS taken
    INTO over FROM jsonb_array_elements(facts->'creditedClaims') c GROUP BY c->>'line'
    HAVING sum((c->>'taken')::numeric) > max((c->>'claimed')::numeric - (c->>'earlier')::numeric) LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverQuantity: % %', trim_scale(over.remaining), trim_scale(over.taken); END IF;
  plan := (plan - 'postingDigest') || jsonb_build_object('creditedClaims', facts->'creditedClaims');
  RETURN north_star_internal.currency_planned(company, facts, components,
    plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex'))); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_close_findings(company uuid, released uuid, pinned_fence bigint, epoch text, prior date, books date, day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  from_day date := least(coalesce(prior + 1, books), day); coverage jsonb; known boolean := false;
  exceptions jsonb := '[]'; missing bigint := 0; projection text := 'ok'; scanned bigint;
  first_month date; last_month date; due bigint := 0; BEGIN
  -- The count by its name; absent until ACCT-DOC-COVERAGE lands, then unknown.
  coverage := NULL; BEGIN
    coverage := platform.ledger_posting_coverage(company, released, pinned_fence, epoch, from_day, day, NULL::jsonb, 50);
  EXCEPTION WHEN undefined_function THEN coverage := NULL; END;
  IF jsonb_typeof(coverage) = 'object' AND coverage->>'kind' = 'coverage'
     AND jsonb_typeof(coverage->'missing') = 'array' AND jsonb_typeof(coverage->'rows') = 'array' THEN
    SELECT coalesce(sum((m->>'count')::bigint), 0) INTO missing FROM jsonb_array_elements(coverage->'missing') m;
    SELECT coalesce(jsonb_agg(r->'seek' ORDER BY n), '[]') INTO exceptions
      FROM jsonb_array_elements(coverage->'rows') WITH ORDINALITY AS x(r, n);
    -- Every missing document is listed and bound, or the set is not known.
    known := missing = jsonb_array_length(exceptions) OR missing > 50; END IF;
  IF to_regclass('platform.ledger_scheduled_reversals') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id, r.environment_id, r.company_id) = ($1, $2, $3) AND r.state <> ''posted'' AND r.reverse_on <= $4'
      INTO due USING t, e, company, day; END IF;
  -- The first day of each month by date arithmetic (no cast: ledger date pin).
  first_month := from_day - (extract(day FROM from_day)::integer - 1);
  last_month := day - (extract(day FROM day)::integer - 1);
  SELECT count(*) INTO scanned FROM (SELECT FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
        AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month'
      LIMIT 50001) capped;
  IF scanned > 50000 THEN projection := 'tooLarge';
  ELSIF EXISTS (SELECT FROM (SELECT l.account_id, l.currency_code, x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1) AS month,
          sum(l.amount) FILTER (WHERE l.side = 'D') AS debits, sum(l.amount) FILTER (WHERE l.side = 'C') AS credits,
          sum(l.home_amount) FILTER (WHERE l.side = 'D') AS home_debits, sum(l.home_amount) FILTER (WHERE l.side = 'C') AS home_credits
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
          AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month'
        GROUP BY 1, 2, 3) s
      FULL JOIN (SELECT b.account_id, b.currency_code, b.accounting_month AS month, b.debit_total, b.credit_total, b.home_debit_total, b.home_credit_total
        FROM platform.ledger_balances b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)
          AND b.accounting_month BETWEEN first_month AND last_month) p USING (account_id, currency_code, month)
      WHERE (coalesce(s.debits, 0), coalesce(s.credits, 0), coalesce(s.home_debits, 0), coalesce(s.home_credits, 0)) IS DISTINCT FROM
            (coalesce(p.debit_total, 0), coalesce(p.credit_total, 0), coalesce(p.home_debit_total, 0), coalesce(p.home_credit_total, 0))) THEN projection := 'mismatch'; END IF;
  RETURN jsonb_build_object('from', from_day, 'through', day,
    'coverage', CASE WHEN NOT known THEN 'unknown' WHEN missing > 50 THEN 'tooMany' ELSE 'known' END,
    'exceptionCount', CASE WHEN known THEN missing END,
    'exceptions', CASE WHEN known AND missing <= 50 THEN exceptions END,
    'digest', CASE WHEN known AND missing BETWEEN 1 AND 50 THEN
      encode(sha256(convert_to(jsonb_build_object('company', company, 'from', from_day, 'through', day,
        'exceptions', exceptions)::text, 'UTF8')), 'hex') END,
    'projection', projection, 'reversalsDue', due); END $$;

-- The first lines of the acts of this part: shape, grant, release, right, company, policy, revision.
CREATE FUNCTION north_star_internal.currency_apply_head(grant_key uuid, capability text, permission text, resource text, released uuid,
  expected_fence bigint, operation text, request_key uuid, channel text, policy_version text, input jsonb, keys text[],
  OUT company uuid, OUT invocation uuid, OUT locked text, OUT revision bigint)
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
  invocation := north_star_internal.ledger_consume_grant(grant_key, capability, released, expected_fence, operation, request_key, input, channel);
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  IF NOT north_star_internal.ledger_may(company, permission, resource) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  revision := north_star_internal.ledger_company_live(company, true);
  IF revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF; END $$;

-- An account of the set-up: of its kind and in use.
CREATE FUNCTION north_star_internal.currency_account(company uuid, code text, kind text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE found_id uuid; BEGIN
  SELECT a.account_id INTO found_id FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code, a.kind_role_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, btrim(code), 'northstar.ledger:role.' || kind) AND a.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.currencyAccount: %, %', coalesce(nullif(btrim(code), ''), 'none'), kind; END IF;
  RETURN found_id; END $$;

-- Says the currency of the books, and names the other currencies with their accounts. Without
-- `currencies` it only says the currency. `expectedSetup` is the set-up the person read: its
-- revision, empty for none; under the row lock of the books, so of two at once the second is told.
CREATE FUNCTION platform.currency_apply_setup(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; books platform.ledger_companies; prior platform.currency_setups;
  home text; named text[]; gains uuid; losses uuid; month_gains uuid; month_losses uuid; days integer; BEGIN
  SELECT * INTO head FROM north_star_internal.currency_apply_head(grant_key, 'northstar.ledger:capability.currency_setup',
    'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books', released, expected_fence, operation, request_key,
    channel, policy_version, input, ARRAY['homeCurrency', 'currencies', 'gainAccount', 'lossAccount', 'monthGainAccount',
      'monthLossAccount', 'rateDays', 'expectedSetup']);
  PERFORM north_star_internal.ledger_provision_company(head.company);
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, head.company) FOR UPDATE;
  SELECT * INTO prior FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, head.company)
    ORDER BY s.revision DESC LIMIT 1;
  IF coalesce(prior.revision::text, '') <> coalesce(args->>'expectedSetup', '') THEN RAISE EXCEPTION 'ledger.priorChanged'; END IF;
  IF books.home_currency IS NULL THEN RAISE EXCEPTION 'ledger.homeCurrencySeveral: %', (SELECT string_agg(DISTINCT x.currency_code, ', ' ORDER BY x.currency_code)
    FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, head.company)); END IF;
  home := upper(btrim(coalesce(args->>'homeCurrency', '')));
  IF NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = home) THEN RAISE EXCEPTION 'ledger.currencyUnknown: %', home; END IF;
  SELECT coalesce(array_agg(DISTINCT upper(c) ORDER BY upper(c)), '{}') INTO named
    FROM regexp_split_to_table(coalesce(args->>'currencies', ''), '[\s,;]+') c WHERE c <> '';
  IF EXISTS (SELECT FROM unnest(named) c WHERE NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code = c)) THEN
    RAISE EXCEPTION 'ledger.currencyUnknown: %', array_to_string(named, ', '); END IF;
  IF home = ANY (named) OR (cardinality(named) = 0 AND home = ANY (prior.currencies)) THEN RAISE EXCEPTION 'ledger.currencyIsHome: %', home; END IF;
  UPDATE platform.ledger_companies c SET home_currency = home, home_currency_from = 'said'
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, head.company);
  IF cardinality(named) > 0 THEN
    IF coalesce(args->>'rateDays', '') !~ '^([0-9]|[12][0-9]|3[01])?$' THEN RAISE EXCEPTION 'ledger.rateDays'; END IF;
    days := coalesce(nullif(args->>'rateDays', '')::integer, 5);
    gains := north_star_internal.currency_account(head.company, args->>'gainAccount', 'exchange_gain');
    losses := north_star_internal.currency_account(head.company, args->>'lossAccount', 'exchange_loss');
    month_gains := CASE WHEN nullif(btrim(args->>'monthGainAccount'), '') IS NULL THEN gains
      ELSE north_star_internal.currency_account(head.company, args->>'monthGainAccount', 'exchange_gain') END;
    month_losses := CASE WHEN nullif(btrim(args->>'monthLossAccount'), '') IS NULL THEN losses
      ELSE north_star_internal.currency_account(head.company, args->>'monthLossAccount', 'exchange_loss') END;
    INSERT INTO platform.currency_setups VALUES (t, e, head.company, coalesce(prior.revision, 0) + 1, named, gains, losses, month_gains,
      month_losses, days, nullif(current_setting('north_star.principal_id', true), '')::uuid, head.invocation);
  ELSIF coalesce(args->>'gainAccount', '') || coalesce(args->>'lossAccount', '') || coalesce(args->>'monthGainAccount', '')
      || coalesce(args->>'monthLossAccount', '') || coalesce(args->>'rateDays', '') <> '' THEN RAISE EXCEPTION 'ledger.currencyNamed'; END IF;
  RETURN jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', head.revision, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'homeCurrency', 'old', books.home_currency, 'new', home),
      jsonb_build_object('fact', 'otherCurrencies', 'old', array_to_string(prior.currencies, ', '),
        'new', CASE WHEN cardinality(named) > 0 THEN array_to_string(named, ', ') ELSE array_to_string(prior.currencies, ', ') END))
    || CASE WHEN cardinality(named) = 0 THEN '[]'::jsonb ELSE jsonb_build_array(
      jsonb_build_object('fact', 'exchangeGainAccount', 'old', prior.gain_account_id::text, 'new', gains::text),
      jsonb_build_object('fact', 'exchangeLossAccount', 'old', prior.loss_account_id::text, 'new', losses::text),
      jsonb_build_object('fact', 'monthGainAccount', 'old', prior.month_gain_account_id::text, 'new', month_gains::text),
      jsonb_build_object('fact', 'monthLossAccount', 'old', prior.month_loss_account_id::text, 'new', month_losses::text),
      jsonb_build_object('fact', 'rateDays', 'old', prior.rate_days::text, 'new', days::text)) END); END $$;

-- The newest rate a company has for a currency up to a day, for the comparison and for the review.
CREATE FUNCTION north_star_internal.currency_last_rate(company uuid, currency text, home text, day date) RETURNS platform.dated_factors
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT f FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.unit_kind, f.from_unit, f.to_unit, f.source)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), 'currency', currency, home, 'person')
    AND (f.company_id = company OR f.company_id IS NULL) AND f.factor_date <= day
    ORDER BY f.factor_date DESC, (f.company_id IS NULL), f.revision DESC LIMIT 1 $$;

-- One rate, typed by one person: what one unit of the currency is worth at home on a day. A
-- second one for the day is its next version. Nothing posted changes. It takes the books row,
-- so no entry is written between the rate it was shown with and the one it takes.
CREATE FUNCTION platform.currency_apply_rate(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid,
  channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; home text; chosen platform.currency_setups; money text; day date; typed numeric;
  last platform.dated_factors; same platform.dated_factors; stored platform.dated_factors; booked bigint; BEGIN
  SELECT * INTO head FROM north_star_internal.currency_apply_head(grant_key, 'northstar.ledger:capability.currency_rate',
    'northstar.ledger:permission.currency_rates_write', 'northstar.ledger:capability.currency', released, expected_fence, operation,
    request_key, channel, policy_version, input, ARRAY['currency', 'date', 'rate', 'sure']);
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, head.company) FOR UPDATE;
  SELECT * INTO chosen FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, head.company)
    ORDER BY s.revision DESC LIMIT 1;
  money := upper(btrim(coalesce(args->>'currency', '')));
  IF chosen.revision IS NULL OR money <> ALL (chosen.currencies) THEN RAISE EXCEPTION 'ledger.currencyNotSetUp: %, %', coalesce(home, 'none'), money; END IF;
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF day > north_star_internal.ledger_business_day(head.company, clock_timestamp()) THEN RAISE EXCEPTION 'ledger.rateAhead: %',
    to_char(north_star_internal.ledger_business_day(head.company, clock_timestamp()), 'YYYY-MM-DD'); END IF;
  IF btrim(coalesce(args->>'rate', '')) !~ '^[0-9]{1,11}(\.[0-9]{1,12})?$' OR btrim(args->>'rate')::numeric = 0 THEN
    RAISE EXCEPTION 'ledger.rateInvalid'; END IF;
  typed := btrim(args->>'rate')::numeric;
  IF coalesce(args->>'sure', '') NOT IN ('', 'yes', 'no') THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  last := north_star_internal.currency_last_rate(head.company, money, home, day);
  -- 13.50 for 1.35 is the likely mistake: more than a tenth away needs a second yes.
  IF last.factor_id IS NOT NULL AND abs(typed - last.factor) * 10 > last.factor AND args->>'sure' IS DISTINCT FROM 'yes' THEN
    RAISE EXCEPTION 'ledger.rateFarOff: %, %, %', trim_scale(typed), trim_scale(last.factor), to_char(last.factor_date, 'YYYY-MM-DD'); END IF;
  same := CASE WHEN last.factor_date = day AND last.company_id IS NOT NULL THEN last END;
  stored := north_star_internal.dated_factor_record(head.company, 'currency', money, home, day, typed, 'person', NULL,
    nullif(current_setting('north_star.principal_id', true), '')::uuid);
  SELECT count(*) INTO booked FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id, x.rate_factor_id, x.rate_from)
    = (t, e, head.company, same.factor_id, 'rate');
  RETURN jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', head.revision, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'exchangeRate', 'old', trim_scale(same.factor)::text, 'new', trim_scale(stored.factor)::text),
      jsonb_build_object('fact', 'exchangeRateOf', 'old', NULL, 'new', money || ' ' || to_char(day, 'YYYY-MM-DD')),
      jsonb_build_object('fact', 'exchangeRateVersion', 'old', same.revision::text, 'new', stored.revision::text),
      jsonb_build_object('fact', 'entriesAtTheOldRate', 'old', NULL, 'new', booked::text))); END $$;

-- What is set up, for whoever may set it up, type rates or read the books of this company.
CREATE FUNCTION platform.currency_setup_read(company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; chosen platform.currency_setups; BEGIN
  IF NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.currency_rates_write', 'northstar.ledger:capability.currency')
      OR north_star_internal.ledger_may_read(company)) THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  SELECT * INTO chosen FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) ORDER BY s.revision DESC LIMIT 1;
  RETURN jsonb_build_object('homeCurrency', CASE WHEN books.company_id IS NULL THEN 'CAD' ELSE books.home_currency END,
    'from', coalesce(books.home_currency_from, 'found'),
    'fixed', EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)),
    'known', (SELECT jsonb_agg(k.currency_code ORDER BY k.currency_code) FROM platform.ledger_currencies k),
    'setup', chosen.revision::text, 'currencies', to_jsonb(coalesce(chosen.currencies, '{}')), 'rateDays', coalesce(chosen.rate_days, 5),
    'today', CASE WHEN books.company_id IS NOT NULL THEN to_char(north_star_internal.ledger_business_day(company, statement_timestamp()), 'YYYY-MM-DD') END,
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label,
          'kind', split_part(a.kind_role_id, 'role.', 2), 'uses', to_jsonb(array_remove(ARRAY[
            CASE WHEN a.account_id = chosen.gain_account_id THEN 'gainAccount' END, CASE WHEN a.account_id = chosen.loss_account_id THEN 'lossAccount' END,
            CASE WHEN a.account_id = chosen.month_gain_account_id THEN 'monthGainAccount' END,
            CASE WHEN a.account_id = chosen.month_loss_account_id THEN 'monthLossAccount' END], NULL))) ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
        AND a.kind_role_id IN ('northstar.ledger:role.exchange_gain', 'northstar.ledger:role.exchange_loss'))); END $$;

-- The rates of a company, every version, newest day first, and how many entries stand at each: what the review of a rate shows.
CREATE FUNCTION platform.currency_rates_read(company uuid, money text, until_day date, most integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF most IS NULL OR most NOT BETWEEN 1 AND 500 OR NOT (north_star_internal.ledger_may_read(company)
      OR north_star_internal.ledger_may(company, 'northstar.ledger:permission.currency_rates_write', 'northstar.ledger:capability.currency')) THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(r.told ORDER BY r.at DESC, r.unit, r.version DESC), '[]') FROM (
    SELECT f.factor_date AS at, f.from_unit AS unit, f.revision AS version, jsonb_build_object('rateId', f.factor_id, 'currency', f.from_unit, 'home', f.to_unit,
        'date', to_char(f.factor_date, 'YYYY-MM-DD'), 'rate', trim_scale(f.factor)::text, 'version', f.revision,
        'counts', NOT EXISTS (SELECT FROM platform.dated_factors g WHERE (g.tenant_id, g.environment_id, g.company_id, g.unit_kind, g.from_unit, g.to_unit, g.factor_date, g.source)
          = (f.tenant_id, f.environment_id, f.company_id, f.unit_kind, f.from_unit, f.to_unit, f.factor_date, f.source) AND g.revision > f.revision),
        'typedBy', f.recorded_by, 'typedAt', f.recorded_at,
        'booked', (SELECT count(*) FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.rate_factor_id) = (f.tenant_id, f.environment_id, f.factor_id)
          AND x.company_id = currency_rates_read.company AND x.rate_from = 'rate')) AS told
      FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.company_id, f.unit_kind, f.source) = (t, e, currency_rates_read.company, 'currency', 'person')
        AND (money IS NULL OR f.from_unit = money) AND (until_day IS NULL OR f.factor_date <= until_day)
      ORDER BY f.factor_date DESC, f.from_unit, f.revision DESC LIMIT most) r); END $$;

-- The same rates as rows that any list can show. It answers whoever may read the
-- journals of this company; "only_asks" says only whether.
CREATE FUNCTION north_star_internal.currency_source_rates(company uuid, released uuid, pinned_fence bigint, epoch text, only_asks boolean)
RETURNS TABLE (row_id text, currency text, day date, rate numeric, home text, version integer, counts boolean, booked bigint, who text, typed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT coalesce(platform.ledger_report_access(company, released, pinned_fence, epoch), false) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::date, NULL::numeric, NULL::text, NULL::integer, NULL::boolean, NULL::bigint,
    NULL::text, NULL::timestamptz; RETURN; END IF;
  RETURN QUERY SELECT f.factor_id::text, f.from_unit, f.factor_date, trim_scale(f.factor), f.to_unit, f.revision,
      f.revision = max(f.revision) OVER (PARTITION BY f.from_unit, f.to_unit, f.factor_date),
      (SELECT count(*) FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.rate_factor_id, x.company_id, x.rate_from)
        = (t, e, f.factor_id, f.company_id, 'rate')),
      (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, f.recorded_by)), f.recorded_at
    FROM platform.dated_factors f WHERE (f.tenant_id, f.environment_id, f.company_id, f.unit_kind, f.source) = (t, e, currency_source_rates.company, 'currency', 'person'); END $$;

INSERT INTO platform.capability_engine_grants (capability_id, binding, permission_id, resource_id, explicit_only) VALUES
  ('northstar.ledger:capability.currency_setup', '', 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books', false),
  ('northstar.ledger:capability.currency_rate', '', 'northstar.ledger:permission.currency_rates_write', 'northstar.ledger:capability.currency', true);

REVOKE ALL ON FUNCTION north_star_internal.currency_home_fixed(), north_star_internal.currency_round(numeric, numeric),
  north_star_internal.currency_home_total(numeric, numeric, text, text), north_star_internal.currency_home_shares(numeric, jsonb),
  north_star_internal.currency_may_enter(text, jsonb), north_star_internal.currency_line_allowed(uuid, uuid, text, text),
  north_star_internal.currency_rate_for(uuid, text, date), north_star_internal.currency_rate_said(uuid, text, date),
  north_star_internal.currency_takes_back(uuid, text, uuid), north_star_internal.currency_planned(uuid, jsonb, jsonb, jsonb),
  north_star_internal.currency_entry_checked(uuid, uuid, uuid), north_star_internal.currency_account(uuid, text, text),
  north_star_internal.currency_last_rate(uuid, text, text, date), north_star_internal.currency_worth(uuid, text, date, numeric),
  platform.currency_worth_read(uuid, text, date, numeric, text),
  north_star_internal.currency_apply_head(uuid, text, text, text, uuid, bigint, text, uuid, text, text, jsonb, text[]),
  platform.currency_apply_setup(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_apply_rate(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_setup_read(uuid), platform.currency_rates_read(uuid, text, date, integer) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.currency_apply_setup(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_apply_rate(uuid, uuid, bigint, text, uuid, text, text, jsonb),
  platform.currency_setup_read(uuid), platform.currency_rates_read(uuid, text, date, integer),
  platform.currency_worth_read(uuid, text, date, numeric, text) TO north_star_runtime;
REVOKE ALL ON FUNCTION north_star_internal.currency_source_rates(uuid, uuid, bigint, text, boolean) FROM PUBLIC, north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.currency_source_rates(uuid, uuid, bigint, text, boolean) TO north_star_module_runtime;
