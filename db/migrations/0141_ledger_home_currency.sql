-- ME-1a HOME-CURRENCY: each company has a home currency, the currency it
-- reports in (MULTI-ENTITY design read amendments 2-4; GL-CLOSE-FX design read
-- amendment 9: one column, one owner, FX-1 consumes it). It converts nothing:
-- ADR-0093 is unchanged and every line keeps its own currency, so this needs no
-- exchange rate. Books start sets it (a call without the field keeps the stored
-- one, else CAD; the form never preselects one) and it is frozen once the
-- company has an entry (`ledger.homeCurrencyFrozen`).
--
-- Backfill, never a guess: a company whose entries are in exactly one currency
-- gets that currency; a company with no entry gets CAD (still changeable until
-- its first entry); a company with entries in more than one currency is left
-- NULL and marked owed, and its owner sets it once through books start.
-- `home_currency_source` says where the stored value came from, so FX-1 never
-- reads a backfilled value as one the owner chose: 'backfill' (this
-- migration), 'owner' (a value the owner named that changed it), 'default' (CAD
-- left by a books start call without the field). Naming the stored value never
-- changes its source.
ALTER TABLE platform.ledger_companies
  ADD COLUMN home_currency text REFERENCES platform.ledger_currencies (currency_code),
  ADD COLUMN home_currency_owed boolean NOT NULL DEFAULT false,
  ADD COLUMN home_currency_source text;

UPDATE platform.ledger_companies c
   SET home_currency = CASE WHEN used.codes IS NULL THEN 'CAD'
                            WHEN cardinality(used.codes) = 1 THEN used.codes[1] END,
       home_currency_owed = coalesce(cardinality(used.codes) > 1, false),
       home_currency_source = CASE WHEN coalesce(cardinality(used.codes), 0) <= 1 THEN 'backfill' END
  FROM platform.ledger_companies k
  CROSS JOIN LATERAL (SELECT array_agg(DISTINCT x.currency_code ORDER BY x.currency_code) AS codes
      FROM platform.ledger_entries x
     WHERE (x.tenant_id, x.environment_id, x.company_id) = (k.tenant_id, k.environment_id, k.company_id)) used
 WHERE (c.tenant_id, c.environment_id, c.company_id) = (k.tenant_id, k.environment_id, k.company_id);

-- Books start requires a home currency; the one exception is the owed company
-- the backfill could not decide, and owed clears when the owner sets it.
ALTER TABLE platform.ledger_companies
  ADD CONSTRAINT ledger_companies_home_currency_set
    CHECK (books_start IS NULL OR home_currency IS NOT NULL OR home_currency_owed),
  ADD CONSTRAINT ledger_companies_home_currency_owed
    CHECK (NOT home_currency_owed OR home_currency IS NULL),
  ADD CONSTRAINT ledger_companies_home_currency_source
    CHECK ((home_currency IS NULL) = (home_currency_source IS NULL)
      AND home_currency_source IN ('backfill', 'owner', 'default'));

-- The one setter. It takes the company row FOR UPDATE, as the books-start
-- setter does, so no first writer (which holds the row FOR SHARE until it
-- commits) slips between the entry check and the update. Setting the stored
-- value is a no-op that keeps its source (ME-1a confirm ruling 2: nobody
-- confirmed it by naming it again); a change once the company has an entry
-- refuses, except the owed company's one setting. `source` is recorded with a
-- changed value. Returns the value it replaced.
CREATE FUNCTION north_star_internal.ledger_set_home_currency(company uuid, currency text, source text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  prior text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT c.home_currency INTO prior FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF currency IS NULL OR NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code = currency) THEN
    RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF source IS NULL OR source NOT IN ('owner', 'default') THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  IF prior IS NOT DISTINCT FROM currency THEN RETURN prior; END IF;
  IF prior IS NOT NULL AND EXISTS (SELECT FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)) THEN
    RAISE EXCEPTION 'ledger.homeCurrencyFrozen'; END IF;
  UPDATE platform.ledger_companies SET home_currency = currency, home_currency_owed = false,
      home_currency_source = source
    WHERE (tenant_id, environment_id, company_id) = (t, e, company);
  RETURN prior; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_set_home_currency(uuid, text, text) FROM PUBLIC;

-- The books-start setter (0074) keeps its refusals and gives a company that
-- has none the CAD default in the same update, so every caller that starts
-- books (the operation names one first) leaves a home currency behind.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_set_books_start(company uuid, day date) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  PERFORM FROM platform.ledger_companies WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)) THEN
    RAISE EXCEPTION 'ledger.booksStartLocked'; END IF;
  UPDATE platform.ledger_companies SET books_start = day, home_currency = coalesce(home_currency, 'CAD'),
      home_currency_source = coalesce(home_currency_source, 'default')
    WHERE (tenant_id, environment_id, company_id) = (t, e, company); END $$;

-- Books start (0074) with an optional `homeCurrency` argument. A call without
-- it is the call it was: the same accepted input, the same grant digest, the
-- same refusals and the same first change; its home currency is the stored one,
-- else CAD. The field present but empty is the form left untouched: it keeps
-- the stored one and, on a company with none, refuses
-- `ledger.homeCurrencyRequired` (a person picks it). A named currency is
-- recorded as a second fact, even when it is the stored one. With it and the
-- stored books start as the date, the books start is not re-set, so the owner
-- can name the owed company's home currency once after entries exist; any other
-- change then refuses `ledger.homeCurrencyFrozen`.
CREATE OR REPLACE FUNCTION platform.ledger_apply_books_start(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; prior date; invocation uuid; locked text; stored bigint;
  named text; prior_home text; home text; changes jsonb; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'expectedPrior' - 'homeCurrency' <> '{}'
     OR coalesce(jsonb_typeof(args->'expectedPrior'), 'null') NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  IF day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- An ISO code in any case, stored uppercase; anything else that is not empty
  -- (another word, a number, an object) refuses ledger.unknownCurrency in the setter.
  named := upper(nullif(args->>'homeCurrency', ''));
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_books_start',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_operation_access(company, released, expected_fence, true) a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  -- Lock 3, FOR UPDATE: both setters take the same row again.
  SELECT c.books_start, c.home_currency INTO prior, prior_home FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF to_char(prior, 'YYYY-MM-DD') IS DISTINCT FROM nullif(args->>'expectedPrior', '') THEN
    RAISE EXCEPTION 'ledger.priorChanged'; END IF;
  -- The home currency first: a books start needs one (ledger_companies_home_currency_set).
  -- Empty or missing keeps the stored one; a form sends the field empty, and a
  -- company with none refuses it; missing (an API call without it) is CAD.
  IF named IS NULL AND prior_home IS NULL AND args ? 'homeCurrency' THEN
    RAISE EXCEPTION 'ledger.homeCurrencyRequired'; END IF;
  home := coalesce(named, prior_home, 'CAD');
  PERFORM north_star_internal.ledger_set_home_currency(company, home, CASE WHEN named IS NULL THEN 'default' ELSE 'owner' END);
  IF named IS NULL OR day IS DISTINCT FROM prior THEN
    PERFORM north_star_internal.ledger_set_books_start(company, day); END IF;
  changes := jsonb_build_array(jsonb_build_object('fact', 'booksStart',
    'old', to_char(prior, 'YYYY-MM-DD'), 'new', to_char(day, 'YYYY-MM-DD')));
  IF home IS DISTINCT FROM prior_home OR named IS NOT NULL THEN
    changes := changes || jsonb_build_array(jsonb_build_object('fact', 'homeCurrency', 'old', prior_home, 'new', home)); END IF;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', changes); END $$;

-- The stored home currency, where it came from, whether the owner still owes
-- it, and whether the company has an entry (so it is frozen). The company
-- report's notes read it, and the company page reads it through
-- bookkeeping_company_get (the Home currency fact, the books-start choice's
-- starting value, and whether that Task is offered). Under the report's own
-- access check, so it shows exactly where the report shows. A company the
-- ledger has not provisioned yet answers too: no currency, owed null, no entry.
CREATE FUNCTION platform.ledger_report_home_currency(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('homeCurrency', c.home_currency, 'source', c.home_currency_source, 'owed', c.home_currency_owed)
      || jsonb_build_object('posted', EXISTS (SELECT FROM platform.ledger_entries x
        WHERE (x.tenant_id, x.environment_id, x.company_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)))
    FROM (SELECT) one LEFT JOIN platform.ledger_companies c
      ON (c.tenant_id, c.environment_id, c.company_id)
       = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
   WHERE platform.ledger_report_access(company, released, pinned_fence, epoch)
$$;
REVOKE ALL ON FUNCTION platform.ledger_report_home_currency(uuid, uuid, bigint, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_report_home_currency(uuid, uuid, bigint, text) TO north_star_runtime;
