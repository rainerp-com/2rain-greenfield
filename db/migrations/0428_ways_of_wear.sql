-- WEAR-1: other ways of wear on the asset register (0191, 0206, 0406).
--
-- An asset wears by one of the ways of `platform.wear_ways`: a row that names the function
-- working out its months. The register asks `fixed_asset_months` and names no way, so a
-- further way is a row and its function. An asset of before keeps the way it has always
-- had, by the arithmetic of 0191, to the cent.
--
--   half in the first year   for every way: the financial year of the company in which the
--                            asset is put in service takes half of what the way gives in a
--                            year, spread over the m months (1 to 12) it has left. m stays
--                            with the asset. From month m + 1 the way starts again on what is
--                            left, over the life less 6 months. It still ends at the residual.
--   a later change           a row of `fixed_asset_wear_changes`: from the first month that
--                            is not booked, on what the asset stood at then. The asset's own
--                            row stays as it was. Of several, the last one said counts from
--                            its month on. While no month is booked under it, one more row
--                            takes it back, and what was before holds again to the cent.
--   a group                  an equipment account: what is put in service on it takes the
--                            way last chosen for it (`fixed_asset_wear_choices`).
--
-- No new right, login or grant, and no new function a login may run: the choice is made by
-- `ledger_apply_fixed_asset_register` (assets_configure) and read by `fixed_asset_review`.
-- Locks: the asset row, then the books row, the order of a run and of the step that makes own
-- equipment. A change of an asset takes the first only, a choice for an account the second
-- only. Then everything is worked out again and compared with what was read.

CREATE TABLE platform.wear_ways (
  way_id text PRIMARY KEY CHECK (way_id ~ '^[a-z][A-Za-z]{0,39}$'),
  label text NOT NULL CHECK (btrim(label) <> '' AND length(label) <= 100),
  -- A function of north_star_internal: (value, residual, months, rate, first, last) -> bigint[],
  -- the months first..last of a wear from `value` down to `residual` in `months` months.
  arithmetic text NOT NULL CHECK (arithmetic ~ '^wear_way_[a-z_]{1,40}$'),
  takes_rate boolean NOT NULL,
  order_key smallint NOT NULL UNIQUE
);
REVOKE ALL ON platform.wear_ways FROM PUBLIC, north_star_runtime, north_star_module_runtime;
-- Written by migrations only: a row names a function that is there, and stays as it is.
CREATE FUNCTION north_star_internal.wear_way_named() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF to_regprocedure(format('north_star_internal.%I(bigint,bigint,integer,numeric,integer,integer)', NEW.arithmetic)) IS NULL THEN
    RAISE EXCEPTION 'fixedAsset.wayUnknown'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER wear_ways_named BEFORE INSERT ON platform.wear_ways FOR EACH ROW EXECUTE FUNCTION north_star_internal.wear_way_named();
CREATE TRIGGER wear_ways_frozen BEFORE UPDATE OR DELETE ON platform.wear_ways FOR EACH ROW EXECUTE FUNCTION north_star_internal.fixed_asset_gateway_frozen();
CREATE TRIGGER wear_ways_no_truncate BEFORE TRUNCATE ON platform.wear_ways FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

ALTER TABLE platform.fixed_assets DROP CONSTRAINT fixed_assets_method_check,
  -- Percent a year.
  ADD COLUMN rate numeric CHECK (rate > 0 AND rate <= 100 AND rate = round(rate, 4)),
  -- Half in the first year: how many months of that financial year it was in service.
  ADD COLUMN half_months integer CHECK (half_months BETWEEN 1 AND 12),
  ADD CONSTRAINT fixed_assets_half_life CHECK (half_months IS NULL OR life_months >= 12);

CREATE TABLE platform.fixed_asset_wear_changes (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  -- The version that this row takes back; then it says nothing else.
  takes_back integer CHECK (takes_back < version),
  from_period integer CHECK (from_period >= 1),
  -- What it stood at when that month began.
  opening bigint CHECK (opening > 0),
  way_id text REFERENCES platform.wear_ways,
  rate numeric CHECK (rate > 0 AND rate <= 100 AND rate = round(rate, 4)),
  -- Of the asset as a whole; it changes with its first month only.
  half_months integer CHECK (half_months BETWEEN 1 AND 12),
  changed_by uuid NOT NULL,
  changed_at timestamptz NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, asset_id, version),
  UNIQUE (tenant_id, environment_id, company_id, asset_id, takes_back),
  CHECK ((takes_back IS NULL) = (from_period IS NOT NULL) AND (from_period IS NULL) = (opening IS NULL) AND (from_period IS NULL) = (way_id IS NULL)
    AND (takes_back IS NULL OR (rate IS NULL AND half_months IS NULL))),
  FOREIGN KEY (tenant_id, environment_id, company_id, asset_id) REFERENCES platform.fixed_assets,
  FOREIGN KEY (tenant_id, environment_id, company_id, asset_id, takes_back) REFERENCES platform.fixed_asset_wear_changes
);

CREATE TABLE platform.fixed_asset_wear_choices (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  way_id text NOT NULL REFERENCES platform.wear_ways,
  rate numeric CHECK (rate > 0 AND rate <= 100 AND rate = round(rate, 4)),
  half_first boolean NOT NULL,
  set_by uuid NOT NULL,
  set_at timestamptz NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, company_id, account_id, version),
  FOREIGN KEY (tenant_id, environment_id, company_id, account_id) REFERENCES platform.ledger_accounts
);

DO $$ DECLARE x record; BEGIN
  FOR x IN SELECT * FROM (VALUES ('fixed_asset_wear_changes', 'changed_by'), ('fixed_asset_wear_choices', 'set_by')) v(tab, who) LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', x.tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', x.tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime, north_star_module_runtime', x.tab);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON platform.%I FOR EACH ROW
      EXECUTE FUNCTION north_star_internal.fixed_asset_gateway_frozen()', x.tab || '_frozen', x.tab);
    EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON platform.%I FOR EACH STATEMENT
      EXECUTE FUNCTION north_star_internal.ledger_append_only()', x.tab || '_no_truncate', x.tab);
    EXECUTE format('CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF %I ON platform.%I
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person(%L)', x.who, x.tab, x.who); END LOOP; END $$;

-- ============ The figures ============

-- The same amount each month: 0191's, month by month.
CREATE FUNCTION north_star_internal.wear_way_straight(value bigint, residual bigint, months integer, rate numeric, first integer, last integer)
RETURNS bigint[] LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT array_agg(north_star_internal.fixed_asset_straight_line(value - residual, months, k) ORDER BY k) FROM generate_series(first, last) k $$;

-- Falling: `spreadDecliningBalance` (domain schedules/spread.ts) with the yearly opening value
-- and the change to equal months. Every figure is a whole count of the smallest unit; `div`
-- cuts as the whole numbers there do. The last month takes what is left down to the residual.
CREATE FUNCTION north_star_internal.wear_way_falling(value bigint, residual bigint, months integer, rate numeric, first integer, last integer)
RETURNS bigint[] LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE depreciable numeric := value - residual; share numeric := rate * 10000; whole constant numeric := 12000000;
  was numeric := 0; year_start numeric := 0; now_at numeric; equal_from integer := 0; equal_base numeric := 0; found bigint[] := '{}'; BEGIN
  FOR k IN 1..last LOOP
    IF (k - 1) % 12 = 0 THEN year_start := was; END IF;
    IF equal_from > 0 THEN
      now_at := equal_base + div((depreciable - equal_base) * (k - equal_from + 1), months - equal_from + 1);
    ELSE
      now_at := least(year_start + div((value - year_start) * share * ((k - 1) % 12 + 1), whole), depreciable);
      IF depreciable - was > (now_at - was) * (months - k + 1) THEN
        equal_from := k; equal_base := was; now_at := was + div(depreciable - was, months - k + 1); END IF; END IF;
    IF k = months THEN now_at := depreciable; END IF;
    IF k >= first THEN found := found || (now_at - was)::bigint; END IF;
    was := now_at; END LOOP;
  RETURN found; END $$;

INSERT INTO platform.wear_ways (way_id, label, arithmetic, takes_rate, order_key) VALUES
  ('straightLine', 'The same amount each month', 'wear_way_straight', false, 10),
  ('fallingBalance', 'Falling: each year a share of what is left', 'wear_way_falling', true, 20);
ALTER TABLE platform.fixed_assets ADD FOREIGN KEY (method) REFERENCES platform.wear_ways (way_id);

-- How many months a wear runs. Half in the first year takes six months of wear in the `half`
-- months of that year, so it ends in month half + life - 6.
CREATE FUNCTION north_star_internal.wear_length(life integer, half integer) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT life + coalesce(half - 6, 0) $$;

-- The months first..last of a wear from `value` to `residual` over `life` months, `half` of
-- them (or null) the rest of a first financial year at half.
CREATE FUNCTION north_star_internal.wear_months(way text, rate numeric, half integer, value bigint, residual bigint, life integer, first integer, last integer)
RETURNS bigint[] LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE named text; whole bigint[]; year numeric; found bigint[] := '{}'; BEGIN
  SELECT w.arithmetic INTO named FROM platform.wear_ways w WHERE w.way_id = way;
  IF named IS NULL THEN RAISE EXCEPTION 'fixedAsset.wayUnknown'; END IF;
  IF first < 1 OR last > north_star_internal.wear_length(life, half) OR first > last THEN RAISE EXCEPTION 'fixedAsset.periodOutOfLife'; END IF;
  IF half IS NULL THEN
    EXECUTE format('SELECT north_star_internal.%I($1,$2,$3,$4,$5,$6)', named) INTO found USING value, residual, life, rate, first, last;
    RETURN found; END IF;
  EXECUTE format('SELECT north_star_internal.%I($1,$2,$3,$4,1,12)', named) INTO whole USING value, residual, life, rate;
  SELECT sum(u) INTO year FROM unnest(whole) u;
  -- One rounding, on the running total: through its last month exactly half of the year.
  FOR k IN first..least(last, half) LOOP
    found := found || (div(year * k, 2 * half) - div(year * (k - 1), 2 * half))::bigint; END LOOP;
  IF last > half THEN
    EXECUTE format('SELECT $7 || north_star_internal.%I($1,$2,$3,$4,$5,$6)', named) INTO found
      USING value - div(year, 2)::bigint, residual, life - 6, rate, greatest(first - half, 1), last - half, found; END IF;
  RETURN found; END $$;

-- The months a thing put in service that day has in that financial year of its company.
CREATE FUNCTION north_star_internal.wear_year_left(company uuid, in_service date) RETURNS integer
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE starts smallint; BEGIN
  SELECT c.fiscal_month INTO starts FROM north_star_internal.calendar_for_civil_day(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id(), company, in_service) c;
  IF starts IS NULL THEN RAISE EXCEPTION 'calendar.undeclared'; END IF;
  RETURN north_star_internal.fixed_asset_period_index(in_service,
    (north_star_internal.ledger_fiscal_start(in_service, starts) + interval '12 months')::date) - 1; END $$;

-- The changes of an asset that stand: none that was taken back, and (to see what was before
-- it) not the one named.
CREATE FUNCTION north_star_internal.fixed_asset_wear_standing(a platform.fixed_assets, without integer) RETURNS SETOF platform.fixed_asset_wear_changes
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.* FROM platform.fixed_asset_wear_changes c
    WHERE (c.tenant_id, c.environment_id, c.company_id, c.asset_id) = (a.tenant_id, a.environment_id, a.company_id, a.asset_id)
      AND c.takes_back IS NULL AND c.version IS DISTINCT FROM without
      AND NOT EXISTS (SELECT FROM platform.fixed_asset_wear_changes b
        WHERE (b.tenant_id, b.environment_id, b.company_id, b.asset_id, b.takes_back) = (c.tenant_id, c.environment_id, c.company_id, c.asset_id, c.version)) $$;

-- What was said of an asset for its month k: the last change that begins at or before it, else
-- what it was put in service with (version 0).
CREATE FUNCTION north_star_internal.fixed_asset_wear_at(a platform.fixed_assets, k integer, without integer DEFAULT NULL,
  OUT version integer, OUT from_period integer, OUT opening bigint, OUT way text, OUT rate numeric, OUT half integer)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  SELECT c.version, c.from_period, c.opening, c.way_id, c.rate, c.half_months INTO version, from_period, opening, way, rate, half
    FROM north_star_internal.fixed_asset_wear_standing(a, without) c WHERE c.from_period <= k ORDER BY c.version DESC LIMIT 1;
  IF NOT FOUND THEN version := 0; from_period := 1; opening := a.cost; way := a.method; rate := a.rate; half := a.half_months; END IF; END $$;

-- THE one answer to how many months an asset wears; `life_months` is not asked for that.
CREATE FUNCTION north_star_internal.fixed_asset_last_month(a platform.fixed_assets, without integer DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE half integer := a.half_months; BEGIN
  IF NOT EXISTS (SELECT FROM platform.fixed_asset_wear_changes c WHERE (c.tenant_id, c.environment_id, c.company_id, c.asset_id)
      = (a.tenant_id, a.environment_id, a.company_id, a.asset_id)) THEN RETURN north_star_internal.wear_length(a.life_months, half); END IF;
  SELECT c.half_months INTO half FROM north_star_internal.fixed_asset_wear_standing(a, without) c ORDER BY c.version DESC LIMIT 1;
  IF NOT FOUND THEN half := a.half_months; END IF;
  RETURN north_star_internal.wear_length(a.life_months, half); END $$;

-- THE one answer to what an asset wears in its months first..last.
CREATE FUNCTION north_star_internal.fixed_asset_months(a platform.fixed_assets, first integer, last integer, without integer DEFAULT NULL) RETURNS bigint[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE ends integer; k integer := first; upto integer; w record; found bigint[] := '{}'; BEGIN
  -- Most assets never change: what they were put in service with is the whole answer.
  IF NOT EXISTS (SELECT FROM platform.fixed_asset_wear_changes c WHERE (c.tenant_id, c.environment_id, c.company_id, c.asset_id)
      = (a.tenant_id, a.environment_id, a.company_id, a.asset_id)) THEN
    RETURN north_star_internal.wear_months(a.method, a.rate, a.half_months, a.cost, a.residual, a.life_months, first, last); END IF;
  ends := north_star_internal.fixed_asset_last_month(a, without);
  WHILE k <= last LOOP
    w := north_star_internal.fixed_asset_wear_at(a, k, without);
    SELECT least(last, min(c.from_period) - 1) INTO upto FROM north_star_internal.fixed_asset_wear_standing(a, without) c
      WHERE c.version > w.version AND c.from_period > k;
    found := found || CASE WHEN w.from_period = 1
      THEN north_star_internal.wear_months(w.way, w.rate, w.half, w.opening, a.residual, a.life_months, k, upto)
      ELSE north_star_internal.wear_months(w.way, w.rate, NULL, w.opening, a.residual, ends - w.from_period + 1,
        k - w.from_period + 1, upto - w.from_period + 1) END;
    k := upto + 1; END LOOP;
  RETURN found; END $$;
CREATE FUNCTION north_star_internal.fixed_asset_month_amount(a platform.fixed_assets, k integer) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT (north_star_internal.fixed_asset_months(a, k, k))[1] $$;

-- ============ What is chosen ============

-- A way, its rate and the half year as they may be said together, for a life of so many months.
CREATE FUNCTION north_star_internal.wear_checked(way text, rate numeric, half boolean, life integer) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE takes boolean; BEGIN
  SELECT w.takes_rate INTO takes FROM platform.wear_ways w WHERE w.way_id = way;
  IF takes IS NULL OR half IS NULL THEN RAISE EXCEPTION 'fixedAsset.wayUnknown'; END IF;
  IF takes AND rate IS NULL THEN RAISE EXCEPTION 'fixedAsset.rateNeeded'; END IF;
  IF NOT takes AND rate IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.rateUnasked'; END IF;
  IF rate <= 0 OR rate > 100 OR rate <> round(rate, 4) THEN RAISE EXCEPTION 'fixedAsset.rateOutside'; END IF;
  IF half AND life < 12 THEN RAISE EXCEPTION 'fixedAsset.halfLife'; END IF; END $$;

-- The way of what is put in service on an equipment account now; version 0: nothing was chosen.
CREATE FUNCTION north_star_internal.fixed_asset_wear_chosen(company uuid, account uuid, OUT version integer, OUT way text, OUT rate numeric, OUT half boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  SELECT c.version, c.way_id, c.rate, c.half_first INTO version, way, rate, half FROM platform.fixed_asset_wear_choices c
    WHERE (c.tenant_id, c.environment_id, c.company_id, c.account_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, account)
    ORDER BY c.version DESC LIMIT 1;
  IF NOT FOUND THEN version := 0; way := 'straightLine'; half := false; END IF; END $$;

-- A way as a review tells it.
CREATE FUNCTION north_star_internal.wear_told(way text, rate numeric, half boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('way', w.way_id, 'label', w.label, 'rate', trim_scale(rate)::text, 'half', half)
    FROM platform.wear_ways w WHERE w.way_id = way $$;
-- The same, or null where it is the way everything wore by before there was a choice.
CREATE FUNCTION north_star_internal.wear_told_other(way text, rate numeric, half boolean) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN way <> 'straightLine' OR half THEN north_star_internal.wear_told(way, rate, half) END $$;

-- An answer with the seal of all that it says.
CREATE FUNCTION north_star_internal.wear_sealed(answer jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT answer || jsonb_build_object('digest', encode(sha256(convert_to(answer::text, 'UTF8')), 'hex')) $$;

-- What is put in service on an account would wear, month by month; null where it is as before.
CREATE FUNCTION north_star_internal.wear_of_new(company uuid, account uuid, cost bigint, residual bigint, life integer, in_service date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c record; told jsonb; m integer; BEGIN
  c := north_star_internal.fixed_asset_wear_chosen(company, account);
  told := north_star_internal.wear_told_other(c.way, c.rate, c.half);
  IF told IS NULL THEN RETURN NULL; END IF;
  PERFORM north_star_internal.wear_checked(c.way, c.rate, c.half, life);
  IF c.half THEN m := north_star_internal.wear_year_left(company, in_service); END IF;
  RETURN told || jsonb_build_object('from', to_char(in_service, 'YYYY-MM'), 'halfMonths', m,
    'months', to_jsonb(north_star_internal.wear_months(c.way, c.rate, m, cost, residual, life, 1, north_star_internal.wear_length(life, m))::text[])); END $$;

-- What a choice does, worked out in full or refused by name; it writes nothing. For an
-- account: what it has now, and an example put in service today. For an asset: each month that
-- is not booked, now and then; the way '-' is the one before the last change. The digest covers
-- all of it.
CREATE FUNCTION north_star_internal.wear_plan(company uuid, args jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  code text := north_star_internal.fixed_asset_arg(args, 'wearAccountCode'); number text := north_star_internal.fixed_asset_arg(args, 'wearAssetNumber');
  way text := north_star_internal.fixed_asset_arg(args, 'wearWay'); said text := north_star_internal.fixed_asset_arg(args, 'wearRate');
  halved text := coalesce(north_star_internal.fixed_asset_arg(args, 'wearHalfFirst'), 'no'); half boolean := halved = 'yes';
  rate numeric; account uuid; a platform.fixed_assets; was record; gone record; becomes record; m integer; today date;
  k integer; accumulated bigint; value bigint; ends integer; after_ends integer; months bigint[]; answer jsonb; BEGIN
  IF (code IS NULL) = (number IS NULL) THEN RAISE EXCEPTION 'fixedAsset.wearOf'; END IF;
  IF halved NOT IN ('yes', 'no') THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  IF said IS NOT NULL THEN
    IF said !~ '^[0-9]{1,3}([.][0-9]{1,4})?$' THEN RAISE EXCEPTION 'fixedAsset.rateOutside'; END IF;
    rate := said::numeric; END IF;
  IF code IS NOT NULL THEN
    account := north_star_internal.fixed_asset_code(company, code);
    PERFORM north_star_internal.fixed_asset_account(company, account, ARRAY['northstar.ledger:role.fixed_asset'], NULL);
    PERFORM north_star_internal.wear_checked(way, rate, half, 60);
    was := north_star_internal.fixed_asset_wear_chosen(company, account);
    IF (was.way, was.rate, was.half) IS NOT DISTINCT FROM (way, rate, half) THEN RAISE EXCEPTION 'fixedAsset.wearSame'; END IF;
    today := north_star_internal.ledger_business_day(company, clock_timestamp());
    IF half THEN m := north_star_internal.wear_year_left(company, today); END IF;
    RETURN north_star_internal.wear_sealed(jsonb_build_object('account', account, 'name', (SELECT x.account_code || ' ' || x.label FROM platform.ledger_accounts x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, account)),
      'version', was.version, 'now', north_star_internal.wear_told(was.way, was.rate, was.half), 'becomes', north_star_internal.wear_told(way, rate, half),
      'inUse', (SELECT count(*) FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_account_id) = (t, e, company, account)
        AND x.disposed_on IS NULL AND x.withdrawn_at IS NULL),
      'from', to_char(today, 'YYYY-MM'), 'halfMonths', m,
      'example', to_jsonb(north_star_internal.wear_months(way, rate, m, 100000, 0, 60, 1, north_star_internal.wear_length(60, m))::text[]))); END IF;
  SELECT * INTO a FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id)
    = (t, e, company, north_star_internal.fixed_asset_by_number(company, number));
  IF a.withdrawn_at IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.withdrawn'; END IF;
  IF a.disposed_on IS NOT NULL THEN RAISE EXCEPTION 'fixedAsset.disposed'; END IF;
  SELECT count(*) + 1, coalesce(sum(d.amount), 0) INTO k, accumulated FROM platform.fixed_asset_depreciations d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.asset_id) = (t, e, company, a.asset_id) AND d.reversed_at IS NULL;
  ends := north_star_internal.fixed_asset_last_month(a); value := a.cost - accumulated;
  SELECT * INTO gone FROM north_star_internal.fixed_asset_wear_standing(a, NULL) c ORDER BY c.version DESC LIMIT 1;
  IF way = '-' THEN
    IF rate IS NOT NULL OR half THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
    IF gone.version IS NULL THEN RAISE EXCEPTION 'fixedAsset.wearNoChange'; END IF;
    IF k > gone.from_period THEN RAISE EXCEPTION 'fixedAsset.wearBooked: %',
      to_char(date_trunc('month', a.in_service) + make_interval(months => gone.from_period - 1), 'YYYY-MM'); END IF;
  ELSE
    PERFORM north_star_internal.wear_checked(way, rate, half, a.life_months); END IF;
  IF k > ends OR value <= a.residual THEN RAISE EXCEPTION 'fixedAsset.fullyDepreciated'; END IF;
  was := north_star_internal.fixed_asset_wear_at(a, k);
  IF way = '-' THEN
    becomes := north_star_internal.fixed_asset_wear_at(a, k, gone.version); after_ends := north_star_internal.fixed_asset_last_month(a, gone.version);
    months := north_star_internal.fixed_asset_months(a, k, after_ends, gone.version);
  ELSE
    -- A change that waits for a later month is replaced by saying what holds until then.
    IF (was.way, was.rate, was.half IS NOT NULL) IS NOT DISTINCT FROM (way, rate, half) AND coalesce(gone.version, 0) = was.version THEN
      RAISE EXCEPTION 'fixedAsset.wearSame'; END IF;
    IF k > 1 AND (was.half IS NOT NULL) <> half THEN RAISE EXCEPTION 'fixedAsset.halfBooked'; END IF;
    IF half THEN m := coalesce(was.half, north_star_internal.wear_year_left(company, a.in_service)); END IF;
    IF k BETWEEN 2 AND m THEN RAISE EXCEPTION 'fixedAsset.halfYear: %', to_char(date_trunc('month', a.in_service) + make_interval(months => m), 'YYYY-MM'); END IF;
    SELECT way AS way, rate AS rate, m AS half INTO becomes;
    after_ends := north_star_internal.wear_length(a.life_months, m);
    months := CASE WHEN k = 1 THEN north_star_internal.wear_months(way, rate, m, value, a.residual, a.life_months, 1, after_ends)
      ELSE north_star_internal.wear_months(way, rate, NULL, value, a.residual, after_ends - k + 1, 1, after_ends - k + 1) END; END IF;
  RETURN north_star_internal.wear_sealed(jsonb_build_object('asset', a.asset_id, 'number', number, 'currency', a.currency_code,
    'scale', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = a.currency_code),
    'name', (SELECT n.description FROM platform.fixed_asset_numbers n WHERE (n.tenant_id, n.environment_id, n.company_id, n.asset_id) = (t, e, company, a.asset_id)),
    'version', (SELECT coalesce(max(c.version), 0) FROM platform.fixed_asset_wear_changes c
      WHERE (c.tenant_id, c.environment_id, c.company_id, c.asset_id) = (t, e, company, a.asset_id)),
    'takesBack', CASE WHEN way = '-' THEN gone.version END,
    'now', north_star_internal.wear_told(was.way, was.rate, was.half IS NOT NULL),
    'becomes', north_star_internal.wear_told(becomes.way, becomes.rate, becomes.half IS NOT NULL),
    'fromPeriod', k, 'halfMonths', becomes.half, 'opening', value::text, 'residual', a.residual::text,
    'from', to_char(date_trunc('month', a.in_service) + make_interval(months => k - 1), 'YYYY-MM'),
    'before', to_jsonb(north_star_internal.fixed_asset_months(a, k, ends)::text[]), 'after', to_jsonb(months::text[]))); END $$;

-- The yes: with the row held that everybody who could change the answer takes, the answer is
-- worked out again and must be the one that was read.
CREATE FUNCTION north_star_internal.wear_apply(company uuid, args jsonb, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.fixed_asset_principal(); plan jsonb; terms jsonb; BEGIN
  IF north_star_internal.fixed_asset_arg(args, 'wearAssetNumber') IS NOT NULL THEN
    PERFORM FROM platform.fixed_assets x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id)
      = (t, e, company, north_star_internal.fixed_asset_by_number(company, north_star_internal.fixed_asset_arg(args, 'wearAssetNumber'))) FOR UPDATE;
  ELSE
    PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR NO KEY UPDATE; END IF;
  plan := north_star_internal.wear_plan(company, args); terms := plan->'becomes';
  IF plan->>'digest' IS DISTINCT FROM north_star_internal.fixed_asset_arg(args, 'wearSeen') THEN RAISE EXCEPTION 'fixedAsset.reviewChanged'; END IF;
  IF plan ? 'asset' THEN
    INSERT INTO platform.fixed_asset_wear_changes (tenant_id, environment_id, company_id, asset_id, version, takes_back, from_period, opening, way_id, rate, half_months,
        changed_by, changed_at, invocation_id)
      SELECT t, e, company, (plan->>'asset')::uuid, (plan->>'version')::integer + 1, x.back, CASE WHEN x.back IS NULL THEN (plan->>'fromPeriod')::integer END,
          CASE WHEN x.back IS NULL THEN (plan->>'opening')::bigint END, CASE WHEN x.back IS NULL THEN terms->>'way' END,
          CASE WHEN x.back IS NULL THEN (terms->>'rate')::numeric END, CASE WHEN x.back IS NULL THEN (plan->>'halfMonths')::integer END,
          who, clock_timestamp(), invocation
        FROM (SELECT (plan->>'takesBack')::integer AS back) x;
  ELSE
    INSERT INTO platform.fixed_asset_wear_choices (tenant_id, environment_id, company_id, account_id, version, way_id, rate, half_first, set_by, set_at, invocation_id)
      VALUES (t, e, company, (plan->>'account')::uuid, (plan->>'version')::integer + 1, terms->>'way', (terms->>'rate')::numeric,
        (terms->>'half')::boolean, who, clock_timestamp(), invocation); END IF;
  RETURN jsonb_build_array(jsonb_build_object('fact', CASE WHEN plan ? 'asset' THEN 'fixedAssetWear' ELSE 'fixedAssetWearChoice' END,
    'old', coalesce(plan->>'number', plan->>'account') || ' ' || (plan->'now')::text, 'new', coalesce(plan->>'number', plan->>'account') || ' ' || terms::text)); END $$;

-- What the form starts with: the ways, the equipment accounts in use, and the number of the
-- asset that the record it was pressed on is.
CREATE FUNCTION north_star_internal.wear_asked(company uuid, args jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'ways', (SELECT jsonb_agg(jsonb_build_object('id', w.way_id, 'label', w.label) ORDER BY w.order_key) FROM platform.wear_ways w),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', x.account_code, 'label', x.label,
        'now', north_star_internal.wear_told_other(c.way, c.rate, c.half)) ORDER BY x.account_code COLLATE "C"), '[]')
      FROM platform.ledger_accounts x CROSS JOIN LATERAL north_star_internal.fixed_asset_wear_chosen(x.company_id, x.account_id) c
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.kind_role_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), company, 'northstar.ledger:role.fixed_asset') AND x.active),
    'number', (SELECT n.asset_number::text FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id, environment_id, company_id, asset_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.entity_id, a.record_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), company, args->>'entityId', (args->>'recordId')::uuid) AND a.withdrawn_at IS NULL AND a.disposed_on IS NULL)) $$;

REVOKE ALL ON FUNCTION north_star_internal.wear_way_named(),
  north_star_internal.wear_way_straight(bigint,bigint,integer,numeric,integer,integer),
  north_star_internal.wear_way_falling(bigint,bigint,integer,numeric,integer,integer),
  north_star_internal.wear_length(integer,integer),
  north_star_internal.wear_months(text,numeric,integer,bigint,bigint,integer,integer,integer),
  north_star_internal.wear_year_left(uuid,date),
  north_star_internal.wear_sealed(jsonb),
  north_star_internal.fixed_asset_wear_standing(platform.fixed_assets,integer),
  north_star_internal.fixed_asset_wear_at(platform.fixed_assets,integer,integer),
  north_star_internal.fixed_asset_last_month(platform.fixed_assets,integer),
  north_star_internal.fixed_asset_months(platform.fixed_assets,integer,integer,integer),
  north_star_internal.fixed_asset_month_amount(platform.fixed_assets,integer),
  north_star_internal.wear_checked(text,numeric,boolean,integer),
  north_star_internal.fixed_asset_wear_chosen(uuid,uuid),
  north_star_internal.wear_told(text,numeric,boolean),
  north_star_internal.wear_told_other(text,numeric,boolean),
  north_star_internal.wear_of_new(uuid,uuid,bigint,bigint,integer,date),
  north_star_internal.wear_plan(uuid,jsonb),
  north_star_internal.wear_apply(uuid,jsonb,uuid),
  north_star_internal.wear_asked(uuid,jsonb) FROM PUBLIC;

-- ============ The register asks them ============
--
-- Each function keeps its name, arguments, grants and every other word: one clause becomes
-- another, found exactly once in the text that stands, or the migration stops.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
    ('platform.fixed_asset_preview(uuid,text,text)', $a$  first_day date := north_star_internal.fixed_asset_month(month);$a$, $b$  first_day date := north_star_internal.fixed_asset_month(month); ends integer;$b$),
    ('platform.fixed_asset_preview(uuid,text,text)', $a$    amount := NULL;$a$, $b$    amount := NULL; ends := north_star_internal.fixed_asset_last_month(a);$b$),
    ('platform.fixed_asset_preview(uuid,text,text)', $a$WHEN k > a.life_months THEN$a$, $b$WHEN k > ends THEN$b$),
    ('platform.fixed_asset_preview(uuid,text,text)', $a$IF k BETWEEN 1 AND a.life_months THEN$a$, $b$IF k BETWEEN 1 AND ends THEN$b$),
    ('platform.fixed_asset_preview(uuid,text,text)', $a$north_star_internal.fixed_asset_straight_line(a.cost - a.residual, a.life_months, k)$a$,
      $b$north_star_internal.fixed_asset_month_amount(a, k)$b$),
    ('platform.fixed_asset_depreciate(uuid,uuid,text,bigint)', $a$IF k > a.life_months THEN$a$, $b$IF k > north_star_internal.fixed_asset_last_month(a) THEN$b$),
    ('platform.fixed_asset_depreciate(uuid,uuid,text,bigint)', $a$north_star_internal.fixed_asset_straight_line(a.cost - a.residual, a.life_months, k)$a$,
      $b$north_star_internal.fixed_asset_month_amount(a, k)$b$),
    ('platform.fixed_asset_depreciate(uuid,uuid,text,bigint)', $a$IF k = a.life_months AND$a$, $b$IF k = north_star_internal.fixed_asset_last_month(a) AND$b$),
    ('platform.fixed_asset_dispose(uuid,uuid,jsonb)', $a$least(k - 1, a.life_months)$a$, $b$least(k - 1, north_star_internal.fixed_asset_last_month(a))$b$),
    ('platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb)', $a$least(k - 1, a.life_months)$a$, $b$least(k - 1, north_star_internal.fixed_asset_last_month(a))$b$),
    -- What is put in service tells its months where it wears another way than before.
    ('platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb)', $a$        coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code), line.currency_code));$a$,
      $b$        coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code), line.currency_code))
      || CASE WHEN coalesce(north_star_internal.fixed_asset_arg(args, 'lifeMonths'), '') !~ '^[1-9][0-9]{0,3}$'
          OR north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code) NOT BETWEEN 0 AND line.amount - 1
        THEN '{}' ELSE jsonb_build_object('scale', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = line.currency_code), 'wears', north_star_internal.wear_of_new(company, north_star_internal.fixed_asset_code(company, line.account_code),
          line.amount, north_star_internal.fixed_asset_minor(coalesce(north_star_internal.fixed_asset_arg(args, 'residual'), '0'), line.currency_code),
          (args->>'lifeMonths')::integer, north_star_internal.ledger_civil_date(north_star_internal.fixed_asset_arg(args, 'inService')))) END;$b$),
    ('platform.fixed_asset_review(uuid,uuid,bigint,text,jsonb)', $a$  ELSIF kind = 'withdraw' THEN$a$, $b$  ELSIF kind IN ('wearAsked', 'wear') THEN
    PERFORM north_star_internal.fixed_asset_require(company, 'assets_configure');
    RETURN jsonb_build_object('revision', revision) || CASE kind WHEN 'wear' THEN north_star_internal.wear_plan(company, args)
      ELSE north_star_internal.wear_asked(company, args) END;
  ELSIF kind = 'withdraw' THEN$b$),
    ('north_star_internal.fixed_asset_register_rows(uuid)', $a$(r->>'periodsPosted')::integer >= (r->>'lifeMonths')::integer$a$,
      $b$(r->>'periodsPosted')::integer >= north_star_internal.fixed_asset_last_month(fa)$b$),
    ('north_star_internal.fixed_asset_register_rows(uuid)', $a$      'costShown', $a$, $b$      'wears', (SELECT north_star_internal.wear_told_other(w.way, w.rate, w.half IS NOT NULL)
        FROM north_star_internal.fixed_asset_wear_at(fa, (r->>'periodsPosted')::integer + 1) w),
      'costShown', $b$),
    -- A way said by the caller, or else that of the account the cost stands on.
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$'inService','lifeMonths','method','accumulatedAccountId',$a$,
      $b$'inService','lifeMonths','method','rate','halfFirst','accumulatedAccountId',$b$),
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$     OR coalesce(terms->>'method', '') <> 'straightLine'$a$,
      $b$     OR (terms ? 'method') < (terms ? 'rate' OR terms ? 'halfFirst') OR coalesce(terms->>'rate', '1') !~ '^[0-9]{1,3}([.][0-9]{1,4})?$'
     OR coalesce(terms->>'halfFirst', 'false') NOT IN ('true', 'false')$b$),
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$who uuid; src record;$a$, $b$who uuid; src record; wears record;$b$),
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$        (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid) THEN$a$,
      $b$        (terms->>'expenseAccountId')::uuid, (terms->>'disposalAccountId')::uuid)
       OR (terms ? 'method' AND (prior.method, prior.rate, prior.half_months IS NOT NULL)
         IS DISTINCT FROM (terms->>'method', (terms->>'rate')::numeric, coalesce((terms->>'halfFirst')::boolean, false))) THEN$b$),
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$  IF residual >= src.amount THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;$a$,
      $b$  IF residual >= src.amount THEN RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
  IF terms ? 'method' THEN
    SELECT terms->>'method' AS way, (terms->>'rate')::numeric AS rate, coalesce((terms->>'halfFirst')::boolean, false) AS half INTO wears;
  ELSE wears := north_star_internal.fixed_asset_wear_chosen(company, src.account_id); END IF;
  PERFORM north_star_internal.wear_checked(wears.way, wears.rate, wears.half, life);$b$),
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$residual, in_service, life_months, method, asset_account_id$a$,
      $b$residual, in_service, life_months, method, rate, half_months, asset_account_id$b$),
    ('platform.fixed_asset_register(uuid,uuid,jsonb)', $a$in_service, life, 'straightLine', src.account_id$a$,
      $b$in_service, life, wears.way, wears.rate,
      CASE WHEN wears.half THEN north_star_internal.wear_year_left(company, in_service) END, src.account_id$b$),
    ('platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb)', $a$'lifeMonths','residual','withdrawAssetNumber']$a$,
      $b$'lifeMonths','residual','withdrawAssetNumber','wearAccountCode','wearAssetNumber','wearWay','wearRate','wearHalfFirst','wearSeen']$b$),
    ('platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb)', $a$  s := north_star_internal.fixed_asset_settings(h.company);$a$,
      $b$  IF EXISTS (SELECT FROM jsonb_each_text(args) x WHERE x.key LIKE 'wear%' AND nullif(btrim(x.value), '') IS NOT NULL) THEN
    IF EXISTS (SELECT FROM jsonb_each_text(args) x WHERE x.key NOT LIKE 'wear%' AND nullif(btrim(x.value), '') IS NOT NULL) THEN
      RAISE EXCEPTION 'fixedAsset.invalidTerms'; END IF;
    RETURN jsonb_build_object('invocationId', h.invocation, 'policyVersion', 'northstar.current-policy/' || h.locked,
      'revision', h.stored, 'changes', north_star_internal.wear_apply(h.company, args, h.invocation)); END IF;
  s := north_star_internal.fixed_asset_settings(h.company);$b$),
    ('platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb)', $a$'method', 'straightLine', $a$, ''),
    -- The answer says which way it took, where that is not the way of before.
    ('platform.ledger_apply_fixed_asset_register(uuid,uuid,bigint,text,uuid,text,text,jsonb)', $a$      'old', NULL, 'new', number::text))); END$a$,
      $b$      'old', NULL, 'new', number::text)) || coalesce((SELECT jsonb_build_array(jsonb_build_object('fact', 'fixedAssetWear', 'old', NULL, 'new', number || ' ' || w.told))
        FROM (SELECT north_star_internal.wear_told_other(x.method, x.rate, x.half_months IS NOT NULL)::text AS told FROM platform.fixed_assets x
          WHERE (x.tenant_id, x.environment_id, x.company_id, x.asset_id) = (t, e, h.company, asset)) w WHERE w.told IS NOT NULL), '[]')); END$b$),
    ('north_star_internal.own_equipment_plan(uuid,text,text,jsonb,timestamptz)', $a$least(k-1,a.life_months)$a$, $b$least(k-1,north_star_internal.fixed_asset_last_month(a))$b$),
    ('north_star_internal.own_equipment_plan(uuid,text,text,jsonb,timestamptz)',
      $a$'month',CASE WHEN life IS NOT NULL THEN north_star_internal.fixed_asset_straight_line(minor-residual,life,1)::text END));$a$,
      $b$'month',CASE WHEN life IS NOT NULL THEN north_star_internal.fixed_asset_straight_line(minor-residual,life,1)::text END,
      'wears',CASE WHEN life IS NOT NULL THEN north_star_internal.wear_of_new(c,account,minor,residual,life,ready) END));$b$),
    ('north_star_internal.own_equipment_book(uuid,uuid,uuid)', $a$'method','straightLine',$a$, '')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(one.routine::regprocedure);
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'WEAR-1: % is not the text this change was written for: %', one.routine, one.was; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
