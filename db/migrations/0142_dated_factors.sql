-- FX-RATES (GL-CLOSE-FX design read, amendments 12, 13; control 29; owner D1
-- signed 2026-12-11): the generic dated factor table and its lookup. A factor
-- says "one from_unit is worth factor to_units on factor_date, per source".
-- Its first users are exchange rates (unit kind 'currency', Bank of Canada).
--
-- This migration CONVERTS NOTHING. It adds no column to any ledger table, no
-- ledger writer reads it, and nothing here knows a company's home currency.
-- FX-1 (writer slot) is the first caller.
--
-- Rules (each has a test in test/postgres/dated-factors.test.ts):
--   * Rows are frozen: append-only, no UPDATE or DELETE. A correction is a new
--     row with the next revision of the same key; the corrected row and its ID
--     stay readable, so a fact that pinned the row ID (MULTI-ENTITY ME-8, a
--     posted entry in FX-1) never changes.
--   * Lookup = among the rows of the trusted tenant and environment, the
--     company's own rows and the environment-wide rows (company NULL), of the
--     exact unit kind, direction and source, the greatest factor_date on or
--     before the day; on that date a company row precedes an environment-wide
--     row; then the greatest revision (the latest correction).
--   * By ID (a pinned row): the same tenant, environment and company bounds.
--   * No row -> ledger.rateMissing. A missing factor is never 1: there is no
--     same-unit row, no implicit inverse and no default.
--   * A row older than 5 days before the day -> ledger.rateStale. 5 is the
--     Recommended owner setting (amendment 13); it ships fixed until
--     AI-EMPLOYEE's ai_settings exists (amendment 3). A person-typed rate on a
--     document does not go through this lookup (FX-3a), so nothing here
--     exempts a source from the age limit.
--
-- Access follows 0071: RLS enabled and forced with no policy, no runtime grant,
-- read and written only by the owner-owned internal definers below, which take
-- the tenant and environment from the trusted context.

CREATE TABLE platform.dated_factors (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  factor_id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid,
  unit_kind text NOT NULL CHECK (unit_kind IN ('currency')),
  from_unit text NOT NULL CHECK (from_unit ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  to_unit text NOT NULL CHECK (to_unit ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  factor_date date NOT NULL CHECK (isfinite(factor_date)),
  factor numeric(24,12) NOT NULL CONSTRAINT dated_factors_factor_check CHECK (factor > 0 AND factor <> 'NaN'::numeric),
  source text NOT NULL CHECK (source ~ '^[a-z][A-Za-z0-9_.:-]{0,127}$'),
  source_ref text CHECK (length(source_ref) <= 500),
  revision integer NOT NULL CHECK (revision >= 1),
  recorded_by uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, factor_id),
  UNIQUE NULLS NOT DISTINCT (tenant_id, environment_id, company_id, unit_kind, from_unit, to_unit,
    factor_date, source, revision),
  CHECK (from_unit <> to_unit),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE INDEX dated_factors_lookup ON platform.dated_factors
  (tenant_id, environment_id, unit_kind, from_unit, to_unit, source, factor_date DESC);

CREATE TRIGGER dated_factors_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.dated_factors
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();

-- Records one factor; a second recording of the same key is a correction with
-- the next revision. The caller (FX-2's rate operations) authorizes the
-- recorder; this function only validates and serializes per key. Every bad
-- input refuses ledger.rateInvalid, never a raw PostgreSQL error. In numeric,
-- NaN sorts above every number and equals itself, so the upper bound is what
-- refuses NaN and Infinity (and a value numeric(24,12) would overflow); the
-- table CHECK refuses NaN again for any other writer.
CREATE FUNCTION north_star_internal.dated_factor_record(
  company uuid, kind text, from_u text, to_u text, day date, value numeric, src text, ref text, recorder uuid
) RETURNS platform.dated_factors LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stored platform.dated_factors; BEGIN
  IF t IS NULL OR e IS NULL OR recorder IS NULL OR kind IS DISTINCT FROM 'currency'
     OR day IS NULL OR NOT isfinite(day) OR value IS NULL OR value <= 0 OR value <> round(value, 12)
     OR value >= 1000000000000
     OR src IS NULL OR src !~ '^[a-z][A-Za-z0-9_.:-]{0,127}$'
     OR length(ref) > 500
     OR from_u IS NOT DISTINCT FROM to_u THEN
    RAISE EXCEPTION 'ledger.rateInvalid'; END IF;
  IF (SELECT count(*) FROM platform.ledger_currencies WHERE currency_code IN (from_u, to_u)) <> 2 THEN
    RAISE EXCEPTION 'ledger.rateInvalid'; END IF;
  -- Serializes two corrections of one key: the second waits, and under READ
  -- COMMITTED its INSERT then reads the first one's revision.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'dated_factor', t, e, company, kind, from_u, to_u,
    day, src), 0));
  INSERT INTO platform.dated_factors (tenant_id, environment_id, company_id, unit_kind, from_unit, to_unit,
      factor_date, factor, source, source_ref, revision, recorded_by)
    SELECT t, e, company, kind, from_u, to_u, day, value, src, ref, coalesce(max(f.revision), 0) + 1, recorder
      FROM platform.dated_factors f
      WHERE (f.tenant_id, f.environment_id, f.unit_kind, f.from_unit, f.to_unit, f.factor_date, f.source) =
            (t, e, kind, from_u, to_u, day, src)
        AND f.company_id IS NOT DISTINCT FROM company
    RETURNING * INTO stored;
  RETURN stored; END $$;

-- The lookup. Refuses rather than guesses: invalid query, missing, stale.
CREATE FUNCTION north_star_internal.dated_factor_on(
  company uuid, kind text, from_u text, to_u text, day date, src text
) RETURNS platform.dated_factors LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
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
  IF day - found_row.factor_date > 5 THEN RAISE EXCEPTION 'ledger.rateStale'; END IF;
  RETURN found_row; END $$;

-- A pinned row by its ID, in the trusted tenant and environment only, and
-- only the caller company's own row or an environment-wide row (company NULL
-- reads environment-wide rows only).
CREATE FUNCTION north_star_internal.dated_factor_by_id(company uuid, pinned uuid) RETURNS platform.dated_factors
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  found_row platform.dated_factors; BEGIN
  SELECT * INTO found_row FROM platform.dated_factors f
    WHERE f.tenant_id = t AND f.environment_id = e AND f.factor_id = pinned
      AND (f.company_id IS NULL OR f.company_id = company);
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.rateMissing'; END IF;
  RETURN found_row; END $$;

REVOKE ALL ON platform.dated_factors FROM PUBLIC;
ALTER TABLE platform.dated_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.dated_factors FORCE ROW LEVEL SECURITY;
REVOKE ALL ON FUNCTION north_star_internal.dated_factor_record(uuid,text,text,text,date,numeric,text,text,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.dated_factor_on(uuid,text,text,text,date,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.dated_factor_by_id(uuid,uuid) FROM PUBLIC;
