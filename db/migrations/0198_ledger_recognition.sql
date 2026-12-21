-- DEFERRED-REVENUE-1: recognize an invoice line over time (ADR-0093 §2
-- "optional recognition ... through a holding role", §4 "earned through day
-- D is floor(total x elapsed days / total days) ... the last period takes the
-- remainder", §8 "Close ... refuses while recognition has not run through the
-- date"). Rulings pending, see docs/execution/packets/DEFERRED-REVENUE-1.md.
--
-- 1. An owner-built receivable invoice whose posting rule declares
--    counterRole.recognition reads each line's start date and its end date or
--    number of periods (open_item_post_facts). A line whose start is set must
--    name an income role the rule allows (never a control or tax role); it is
--    priced under deferred_revenue instead (open_item_post_plan). The plan
--    carries the line's frozen schedule and its digest covers it.
-- 2. The issue's one writer call posts Cr deferred revenue. In the same
--    transaction platform.open_item_post freezes the schedule rows, and a
--    deferred check at commit ties every issue disposition of a declaring
--    type to them. Nothing writes the rows but the issue.
-- 3. A credit note (a credit-side receivable whose rule declares
--    recognition.creditsRelationId) that names a deferred invoice is recorded
--    at its issue; the first run dated on or after it reduces the invoice's
--    unrecognized periods pro rata (Dr deferred / Cr income for that part).
-- 4. A period run (platform.ledger_apply_recognition_run) is a confirmation-
--    class ledger operation under northstar.ledger:permission.recognition_run,
--    reviewed then confirmed by digest. It posts ONE kind-`recognition` entry
--    (R4) and appends one numbered posting per row (+1 recognized, -1 undone)
--    and one numbered reduction per credited row; a row stands recognized at
--    most once.
-- 5. A voided invoice is never recognized again; the first run on or after the
--    void undoes what was recognized. A voided credit note's reduction of
--    unrecognized periods is restored the same way.
-- 6. A run is reversed by platform.ledger_apply_recognition_reverse: the exact
--    mirror, always dated the run's own day, after every later run that touched
--    its rows has been reversed. When that day is in closed books the reversal
--    is refused by name (recognition.reversalPeriodClosed) until the owner
--    reopens the period; it never moves to another date.
-- 7. Close refuses while recognition is due through its date.
-- The writer (0155) is not edited: closed books, books start, accounts and
-- balance all refuse there. Pre-tenant (ADR-0066): new tables only.

-- The calendar months [start, finish) touches (finish exclusive, after start).
CREATE FUNCTION north_star_internal.ledger_recognition_months(start date, finish date) RETURNS integer
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT (extract(year FROM finish - 1)::integer - extract(year FROM start)::integer) * 12
    + extract(month FROM finish - 1)::integer - extract(month FROM start)::integer + 1 $$;

-- One line's frozen schedule (recognition.ts recognitionSchedule), ADR-0093
-- §4: over [start, finish), the amount earned through day D is
-- floor(amount * (D - start) / (finish - start)). Period k is the k-th
-- calendar month the range touches; its share is the earned amount at the
-- month's end (or at finish) less the earned amount at its start, so the last
-- period ends exactly at the amount. Booked on the month's last day, or on
-- the issue day when that is later.
CREATE FUNCTION north_star_internal.ledger_recognition_periods(amount bigint, start date, finish date, issue_day date)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('index', k, 'month', to_char(month_start, 'YYYY-MM-DD'),
      'date', to_char(greatest(next_start - 1, issue_day), 'YYYY-MM-DD'),
      'amount', (div(amount::numeric * (least(next_start, finish) - start), finish - start)
        - div(amount::numeric * (greatest(month_start, start) - start), finish - start))::bigint::text) ORDER BY k)
  FROM generate_series(1, north_star_internal.ledger_recognition_months(start, finish)) k
  CROSS JOIN LATERAL (SELECT extract(year FROM start)::integer * 12 + extract(month FROM start)::integer - 2 + k AS n) i
  CROSS JOIN LATERAL (SELECT make_date(i.n / 12, i.n % 12 + 1, 1) AS month_start,
    make_date((i.n + 1) / 12, (i.n + 1) % 12 + 1, 1) AS next_start) bounds $$;

-- `periods` whole months after `start`, the day clamped to the month's end.
CREATE FUNCTION north_star_internal.ledger_recognition_add_months(start date, periods integer) RETURNS date
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT make_date(n / 12, n % 12 + 1, least(extract(day FROM start)::integer,
      extract(day FROM make_date((n + 1) / 12, (n + 1) % 12 + 1, 1) - 1)::integer))
  FROM (SELECT extract(year FROM start)::integer * 12 + extract(month FROM start)::integer - 1 + periods AS n) i $$;

-- 1. Facts: each line's recognition dates (an invoice), or the deferred
-- invoice a credit note names (a credit), only for a rule that declares them;
-- with either, the item's own counterparty (`party`), read through its own
-- binding's counterparty relation, so a credit is matched to its invoice's
-- customer.
ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_claim_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_post_claim_facts(binding, storage, item_id, company);
  declared jsonb := binding#>'{item,posting,counterRole,recognition}'; rel jsonb; child jsonb; header jsonb;
  fields jsonb; dated jsonb; credited text; party text; BEGIN
  IF declared IS NULL OR NOT (binding->'item') ? 'lines' THEN RETURN facts; END IF;
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = binding#>>'{item,entityId}' AND h ? 'legalEntity';
  SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId' = binding#>>'{item,counterpartyRelationId}' AND r->>'sourceEntityId' = binding#>>'{item,entityId}';
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    rel#>>'{relationColumn,physicalName}', header->>'physicalTableName') INTO party USING t, e, item_id, company;
  facts := facts || jsonb_build_object('party', party);
  IF declared ? 'creditsRelationId' THEN
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = declared->>'creditsRelationId' AND r->>'sourceEntityId' = binding#>>'{item,entityId}';
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
      rel#>>'{relationColumn,physicalName}', header->>'physicalTableName') INTO credited USING t, e, item_id, company;
    RETURN facts || jsonb_build_object('credits', jsonb_build_object('entityId', rel->>'targetEntityId', 'recordId', credited)); END IF;
  SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=binding#>>'{item,lines,relationId}'
    AND r->>'ownership'='parentScopedChild';
  SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
  SELECT jsonb_object_agg(c->>'canonicalFieldId',c->>'physicalName') INTO fields FROM jsonb_array_elements(child->'columns') c;
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''lineId'',record_id,''start'',to_jsonb(l)->>$5,
      ''end'',to_jsonb(l)->>$6,''periods'',to_jsonb(l)->>$7) ORDER BY record_id),''[]'')
    FROM north_star_module.%I l WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    child->>'physicalTableName', rel#>>'{relationColumn,physicalName}') INTO dated
    USING t, e, item_id, company, fields->>(declared->>'startFieldId'), fields->>(declared->>'endFieldId'),
      fields->>(declared->>'periodsFieldId');
  RETURN facts || jsonb_build_object('recognition', dated); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_claim_facts(jsonb,jsonb,uuid,uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- The schedule of every deferred line of these facts, in line order: its
-- income role, its minor units and its periods. Refuses an incomplete line,
-- a negative line, and a line whose own role is not an income role the rule
-- allows (checked here, before the plan prices it under deferred revenue).
-- NULL when no line is deferred.
CREATE FUNCTION north_star_internal.ledger_recognition_lines(binding jsonb, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE minor smallint; day date := north_star_internal.ledger_civil_date(facts->>'day'); d jsonb; l jsonb;
  start date; finish date; periods integer; amount bigint; result jsonb := '[]';
  allowed jsonb := binding#>'{item,posting,counterRole,allowedRoleIds}'; BEGIN
  IF facts->'recognition' IS NULL THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  FOR d IN SELECT x FROM jsonb_array_elements(facts->'recognition') x ORDER BY x->>'lineId' LOOP
    IF d->>'start' IS NULL THEN
      IF d->>'end' IS NOT NULL OR d->>'periods' IS NOT NULL THEN
        RAISE EXCEPTION 'recognition.lineIncomplete: %', d->>'lineId'; END IF;
      CONTINUE; END IF;
    start := north_star_internal.ledger_civil_date(d->>'start');
    IF d->>'periods' IS NOT NULL THEN
      IF d->>'periods' !~ '^[0-9]{1,3}$' OR (d->>'periods')::integer NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'recognition.periodsInvalid: %', d->>'lineId'; END IF;
      finish := north_star_internal.ledger_recognition_add_months(start, (d->>'periods')::integer);
    ELSIF d->>'end' IS NOT NULL THEN
      finish := north_star_internal.ledger_civil_date(d->>'end') + 1;
      IF finish <= start THEN RAISE EXCEPTION 'recognition.endBeforeStart: %', d->>'lineId'; END IF;
    ELSE RAISE EXCEPTION 'recognition.lineIncomplete: %', d->>'lineId'; END IF;
    periods := north_star_internal.ledger_recognition_months(start, finish);
    IF periods < 1 OR periods > 120 THEN RAISE EXCEPTION 'recognition.periodsInvalid: %', d->>'lineId'; END IF;
    SELECT x INTO l FROM jsonb_array_elements(facts->'lines') x WHERE x->>'lineId' = d->>'lineId';
    IF l IS NULL OR l->>'base' IS NULL THEN RAISE EXCEPTION 'recognition.lineIncomplete: %', d->>'lineId'; END IF;
    IF (l->>'base')::numeric < 0 THEN RAISE EXCEPTION 'recognition.lineNegative: %', d->>'lineId'; END IF;
    -- The line's own role: allowed by the rule, a credit-normal income role
    -- (never a debit-normal contra such as discounts given), never a control
    -- (subledger) or tax role. The run credits whatever it maps to.
    IF NOT (coalesce(allowed, '[]') ? coalesce(l->>'role', '')) OR NOT EXISTS (SELECT FROM platform.ledger_core_roles r
        WHERE r.role_id = l->>'role' AND r.role_class = 'income' AND r.normal_balance = 'C' AND r.control_subledger_id IS NULL
          AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')) THEN
      RAISE EXCEPTION 'recognition.lineRoleNotIncome: %', d->>'lineId'; END IF;
    -- A zero line defers nothing and has no schedule.
    IF (l->>'base')::numeric = 0 THEN CONTINUE; END IF;
    amount := north_star_internal.ledger_minor_units((l->>'base')::numeric, minor);
    result := result || jsonb_build_array(jsonb_build_object('lineId', d->>'lineId', 'roleId', l->>'role',
      'amount', amount::text, 'periods', north_star_internal.ledger_recognition_periods(amount, start, finish, day))); END LOOP;
  RETURN CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(facts->'recognition') x WHERE x->>'start' IS NOT NULL)
    THEN result END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_lines(jsonb,jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- The whole net (sum of line bases) of these facts in minor units.
CREATE FUNCTION north_star_internal.ledger_recognition_net(facts jsonb) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE minor smallint; BEGIN
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  RETURN (SELECT coalesce(sum(north_star_internal.ledger_minor_units((l->>'base')::numeric, minor)), 0)
    FROM jsonb_array_elements(facts->'lines') l WHERE l->>'base' IS NOT NULL); END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_net(jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- 2. The plan: deferred lines price under deferred_revenue; the plan carries
-- their schedules and its digest covers them. A credit note's plan is its
-- ordinary plan; the facts it adds never reach the base plan.
ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_claim_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE deferred constant text := 'northstar.ledger:role.deferred_revenue'; saved jsonb := facts - 'recognition' - 'credits' - 'party';
  schedule jsonb; plan jsonb; leg jsonb; BEGIN
  schedule := north_star_internal.ledger_recognition_lines(binding, facts);
  IF schedule IS NULL THEN
    RETURN north_star_internal.open_item_post_claim_plan(binding, company, item_id, saved, components); END IF;
  IF binding#>>'{item,direction}' IS DISTINCT FROM 'receivable' OR binding#>>'{item,side}' IS DISTINCT FROM 'debit' THEN
    RAISE EXCEPTION 'recognition.unsupported'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved->'lines') l WHERE l->>'role' = deferred) THEN
    RAISE EXCEPTION 'recognition.lineRoleDeferred'; END IF;
  plan := north_star_internal.open_item_post_claim_plan(
    jsonb_set(binding, '{item,posting,counterRole,allowedRoleIds}',
      (binding#>'{item,posting,counterRole,allowedRoleIds}') || to_jsonb(deferred)),
    company, item_id,
    saved || jsonb_build_object('lines', (SELECT jsonb_agg(CASE WHEN d->>'start' IS NULL THEN l
        ELSE l || jsonb_build_object('role', deferred) END ORDER BY l->>'lineId')
      FROM jsonb_array_elements(saved->'lines') l
      LEFT JOIN jsonb_array_elements(facts->'recognition') d ON d->>'lineId' = l->>'lineId')),
    components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  SELECT l INTO leg FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId' = deferred;
  -- The deferred credit is exactly the scheduled lines, to the minor unit.
  IF coalesce((leg->>'amount')::bigint, 0) IS DISTINCT FROM
       (SELECT coalesce(sum((s->>'amount')::bigint), 0) FROM jsonb_array_elements(schedule) s)
     OR EXISTS (SELECT FROM jsonb_array_elements(schedule) s
       WHERE (s->>'amount')::bigint IS DISTINCT FROM
         (SELECT sum((p->>'amount')::bigint) FROM jsonb_array_elements(s->'periods') p)) THEN
    RAISE EXCEPTION 'recognition.totalMismatch'; END IF;
  plan := (plan - 'postingDigest') || jsonb_build_object('recognition',
    jsonb_build_object('deferredAccountId', leg->'accountId', 'lines', schedule));
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_claim_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- 3. Storage. Every row is append-only and written only by the definers below.
CREATE TABLE platform.ledger_recognition_schedule (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  schedule_id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_id text NOT NULL,
  record_id uuid NOT NULL,
  line_id uuid NOT NULL,
  role_id text NOT NULL REFERENCES platform.ledger_core_roles (role_id),
  currency_code text NOT NULL,
  issue_entry_id uuid NOT NULL,
  deferred_account_id uuid NOT NULL,
  period_index integer NOT NULL CHECK (period_index >= 1),
  period_count integer NOT NULL CHECK (period_count BETWEEN 1 AND 120 AND period_index <= period_count),
  period_month date NOT NULL CHECK (isfinite(period_month) AND extract(day FROM period_month) = 1),
  accounting_date date NOT NULL CHECK (isfinite(accounting_date)),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  line_total_minor bigint NOT NULL CHECK (line_total_minor > 0),
  -- The invoice's whole net at issue: a credit note is spread over its lines by it.
  invoice_net_minor bigint NOT NULL CHECK (invoice_net_minor >= line_total_minor),
  -- The invoice's counterparty at issue: a credit note must name the same one.
  counterparty_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, schedule_id),
  UNIQUE (tenant_id, environment_id, company_id, schedule_id),
  UNIQUE (tenant_id, environment_id, company_id, entity_id, record_id, line_id, period_index),
  FOREIGN KEY (tenant_id, environment_id, issue_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, company_id, deferred_account_id)
    REFERENCES platform.ledger_accounts (tenant_id, environment_id, company_id, account_id)
);
CREATE INDEX ledger_recognition_schedule_due ON platform.ledger_recognition_schedule
  (tenant_id, environment_id, company_id, currency_code, accounting_date);
CREATE INDEX ledger_recognition_schedule_record ON platform.ledger_recognition_schedule
  (tenant_id, environment_id, entity_id, record_id);

CREATE TABLE platform.ledger_recognition_runs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
  -- Insertion order, for "reverse the later run first".
  run_number bigint GENERATED ALWAYS AS IDENTITY,
  currency_code text NOT NULL,
  action text NOT NULL CHECK (action IN ('run','reverse')),
  run_date date NOT NULL CHECK (isfinite(run_date)),
  entry_id uuid NOT NULL,
  reverses_run_id uuid,
  confirmed_digest text NOT NULL CHECK (confirmed_digest ~ '^[0-9a-f]{64}$'),
  principal_id uuid,
  invocation_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((action = 'reverse') = (reverses_run_id IS NOT NULL)),
  PRIMARY KEY (tenant_id, environment_id, run_id),
  UNIQUE (tenant_id, environment_id, company_id, run_id),
  -- One reversal per run.
  UNIQUE (tenant_id, environment_id, company_id, reverses_run_id),
  UNIQUE (tenant_id, environment_id, entry_id),
  FOREIGN KEY (tenant_id, environment_id, entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code),
  FOREIGN KEY (tenant_id, environment_id, company_id, reverses_run_id)
    REFERENCES platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id)
);

-- A row's state is the sum of its postings' effects: +1 recognized, -1 undone.
CREATE TABLE platform.ledger_recognition_postings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence >= 1),
  run_id uuid NOT NULL,
  effect smallint NOT NULL CHECK (effect IN (1, -1)),
  revenue_account_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  PRIMARY KEY (tenant_id, environment_id, schedule_id, sequence),
  UNIQUE (tenant_id, environment_id, run_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, run_id)
    REFERENCES platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, revenue_account_id)
    REFERENCES platform.ledger_accounts (tenant_id, environment_id, company_id, account_id)
);

-- A credit note naming a deferred invoice, recorded at the credit's issue.
CREATE TABLE platform.ledger_recognition_credits (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  credit_entity_id text NOT NULL,
  credit_record_id uuid NOT NULL,
  credit_entry_id uuid NOT NULL,
  credit_date date NOT NULL CHECK (isfinite(credit_date)),
  invoice_entity_id text NOT NULL,
  invoice_record_id uuid NOT NULL,
  currency_code text NOT NULL,
  net_minor bigint NOT NULL CHECK (net_minor > 0),
  PRIMARY KEY (tenant_id, environment_id, credit_entity_id, credit_record_id),
  UNIQUE (tenant_id, environment_id, company_id, credit_record_id),
  FOREIGN KEY (tenant_id, environment_id, credit_entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code)
);

-- A credited row's reductions per credit: +amount reduces the row's
-- unrecognized share, -amount restores it; they alternate from zero.
CREATE TABLE platform.ledger_recognition_reductions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  credit_record_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence >= 1),
  run_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  revenue_account_id uuid NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, schedule_id, credit_record_id, sequence),
  UNIQUE (tenant_id, environment_id, run_id, schedule_id, credit_record_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, schedule_id)
    REFERENCES platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, schedule_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, credit_record_id)
    REFERENCES platform.ledger_recognition_credits (tenant_id, environment_id, company_id, credit_record_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, run_id)
    REFERENCES platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, revenue_account_id)
    REFERENCES platform.ledger_accounts (tenant_id, environment_id, company_id, account_id)
);

DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['ledger_recognition_schedule','ledger_recognition_runs','ledger_recognition_postings',
      'ledger_recognition_credits','ledger_recognition_reductions'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only()', name || '_append_only', name); END LOOP; END $$;

-- A row's standing reductions (all credits), in minor units.
CREATE FUNCTION north_star_internal.ledger_recognition_reduced(t uuid, e uuid, schedule uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(r.amount_minor), 0)::bigint FROM platform.ledger_recognition_reductions r
  WHERE (r.tenant_id, r.environment_id, r.schedule_id) = (t, e, schedule) $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_reduced(uuid,uuid,uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- Exactly once while it stands: a row's postings are numbered 1, 2, ... with
-- no gap, and alternate +1, -1, +1 ... from zero, so its state stays 0 or 1. A
-- second recognition of a standing row, or an undo of a row not recognized, is
-- refused; a raced duplicate takes the same sequence and fails the key. A
-- recognition takes the row's share less its standing reductions; an undo
-- takes back exactly what the last recognition took.
CREATE FUNCTION north_star_internal.ledger_recognition_posting_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior integer; state integer; last_amount bigint; BEGIN
  SELECT count(*), coalesce(sum(p.effect), 0), (array_agg(p.amount_minor ORDER BY p.sequence DESC))[1]
    INTO prior, state, last_amount FROM platform.ledger_recognition_postings p
    WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id)
      AND p.sequence < NEW.sequence;
  IF NEW.sequence <> prior + 1 THEN RAISE EXCEPTION 'recognition.postingOutOfOrder: %', NEW.schedule_id; END IF;
  IF state = 1 AND NEW.effect = 1 THEN RAISE EXCEPTION 'recognition.alreadyRecognized: %', NEW.schedule_id; END IF;
  IF state = 0 AND NEW.effect = -1 THEN RAISE EXCEPTION 'recognition.notRecognized: %', NEW.schedule_id; END IF;
  IF NEW.amount_minor IS DISTINCT FROM (CASE WHEN NEW.effect = 1 THEN
      (SELECT s.amount_minor FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.schedule_id) = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id))
      - north_star_internal.ledger_recognition_reduced(NEW.tenant_id, NEW.environment_id, NEW.schedule_id)
      ELSE last_amount END) THEN
    RAISE EXCEPTION 'recognition.amountChanged: %', NEW.schedule_id; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_posting_order() FROM PUBLIC;
CREATE TRIGGER ledger_recognition_posting_order AFTER INSERT ON platform.ledger_recognition_postings
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_recognition_posting_order();

-- A row's reductions per credit alternate +, - from zero; a restore takes back
-- exactly the standing reduction; a row is never reduced below zero.
CREATE FUNCTION north_star_internal.ledger_recognition_reduction_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior integer; standing bigint; BEGIN
  SELECT count(*), coalesce(sum(r.amount_minor), 0) INTO prior, standing FROM platform.ledger_recognition_reductions r
    WHERE (r.tenant_id, r.environment_id, r.schedule_id, r.credit_record_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id, NEW.credit_record_id) AND r.sequence < NEW.sequence;
  IF NEW.sequence <> prior + 1 OR (standing = 0 AND NEW.amount_minor < 0) OR (standing > 0 AND NEW.amount_minor <> -standing) THEN
    RAISE EXCEPTION 'recognition.reductionOutOfOrder: %', NEW.schedule_id; END IF;
  IF north_star_internal.ledger_recognition_reduced(NEW.tenant_id, NEW.environment_id, NEW.schedule_id) >
     (SELECT s.amount_minor FROM platform.ledger_recognition_schedule s
       WHERE (s.tenant_id, s.environment_id, s.schedule_id) = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id)) THEN
    RAISE EXCEPTION 'recognition.overReduced: %', NEW.schedule_id; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_reduction_order() FROM PUBLIC;
CREATE TRIGGER ledger_recognition_reduction_order AFTER INSERT ON platform.ledger_recognition_reductions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_recognition_reduction_order();

-- At commit, per run: its entry is exactly its postings and reductions, line
-- for line. A recognition (+1) or a reduction is Dr deferred / Cr income; an
-- undo (-1) or a restore the opposite.
CREATE FUNCTION north_star_internal.ledger_recognition_run_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM
      (SELECT l.account_id, l.side, sum(l.amount) AS amount FROM platform.ledger_lines l
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id)
        GROUP BY 1, 2) posted
      FULL JOIN
      (SELECT x.account_id, x.side, sum(x.amount) AS amount FROM (
          SELECT s.deferred_account_id AS deferred, p.revenue_account_id AS revenue, p.effect AS sign, p.amount_minor AS amount
            FROM platform.ledger_recognition_postings p
            JOIN platform.ledger_recognition_schedule s USING (tenant_id, environment_id, company_id, schedule_id)
           WHERE (p.tenant_id, p.environment_id, p.company_id, p.run_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.run_id)
          UNION ALL
          SELECT s.deferred_account_id, r.revenue_account_id, sign(r.amount_minor), abs(r.amount_minor)
            FROM platform.ledger_recognition_reductions r
            JOIN platform.ledger_recognition_schedule s USING (tenant_id, environment_id, company_id, schedule_id)
           WHERE (r.tenant_id, r.environment_id, r.company_id, r.run_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.run_id)) m
         CROSS JOIN LATERAL (VALUES (m.deferred, CASE m.sign WHEN 1 THEN 'D' ELSE 'C' END, m.amount),
                                    (m.revenue, CASE m.sign WHEN 1 THEN 'C' ELSE 'D' END, m.amount))
           x(account_id, side, amount)
        WHERE x.amount > 0
        GROUP BY 1, 2) owed USING (account_id, side)
      WHERE posted.amount IS DISTINCT FROM owed.amount) THEN
    RAISE EXCEPTION 'recognition.entryMismatch: %', NEW.run_id; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_run_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER ledger_recognition_run_complete AFTER INSERT ON platform.ledger_recognition_runs
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_recognition_run_complete();

-- At commit, per issue disposition: for a type that declares recognition the
-- entry's deferred revenue credit equals its schedule rows, which all name
-- that entry, and each line's rows sum to the line; a credit note that names
-- an invoice was recorded. Any issue path (a bare issue, a leg of a combined
-- operation) is held to it. An unreadable binding refuses whenever the entry
-- touches deferred revenue or schedule rows exist (fail closed).
CREATE FUNCTION north_star_internal.ledger_recognition_issue_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; binding jsonb; readable boolean := true; credited bigint; scheduled bigint;
  storage jsonb; facts jsonb; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (NEW.tenant_id, NEW.environment_id, NEW.grant_id); BEGIN
    binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, 'northstar.openitem:capability.open_item_issue');
  EXCEPTION WHEN no_data_found OR too_many_rows OR raise_exception THEN binding := NULL; readable := false; END;
  SELECT coalesce(sum(s.amount_minor), 0) INTO scheduled FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id);
  SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END), 0) INTO credited FROM platform.ledger_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id)
      AND l.role_id = 'northstar.ledger:role.deferred_revenue';
  IF NOT readable AND (credited <> 0 OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id))) THEN
    RAISE EXCEPTION 'recognition.bindingUnreadable'; END IF;
  IF binding#>'{item,posting,counterRole,recognition}' ? 'creditsRelationId' THEN
    storage := north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.storage-target');
    facts := north_star_internal.open_item_post_facts(binding, storage, NEW.record_id, NEW.company_id);
    IF facts#>>'{credits,recordId}' IS NOT NULL AND north_star_internal.ledger_recognition_net(facts) > 0
       AND EXISTS (SELECT FROM platform.ledger_recognition_schedule s
         WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id)
           = (NEW.tenant_id, NEW.environment_id, facts#>>'{credits,entityId}', (facts#>>'{credits,recordId}')::uuid))
       AND NOT EXISTS (SELECT FROM platform.ledger_recognition_credits c
         WHERE (c.tenant_id, c.environment_id, c.credit_entity_id, c.credit_record_id, c.credit_entry_id)
           = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id, NEW.entry_id)) THEN
      RAISE EXCEPTION 'recognition.creditUnrecorded'; END IF; END IF;
  IF binding#>'{item,posting,counterRole,recognition,startFieldId}' IS NULL THEN
    IF scheduled > 0 OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)) THEN
      RAISE EXCEPTION 'recognition.undeclared'; END IF;
    RETURN NULL; END IF;
  IF credited IS DISTINCT FROM scheduled
     OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s
       WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)
         AND (s.issue_entry_id IS DISTINCT FROM NEW.entry_id OR s.company_id <> NEW.company_id))
     OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s
       WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)
       GROUP BY s.line_id HAVING sum(s.amount_minor) <> min(s.line_total_minor) OR max(s.line_total_minor) <> min(s.line_total_minor)
         OR count(*) <> min(s.period_count)) THEN
    RAISE EXCEPTION 'recognition.totalMismatch'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_issue_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER ledger_recognition_issue_complete AFTER INSERT ON platform.open_item_post_dispositions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code = 'openItem.issue' AND NEW.entry_id IS NOT NULL)
  EXECUTE FUNCTION north_star_internal.ledger_recognition_issue_complete();

-- At commit, a void of a deferred invoice that a standing (unvoided) credit
-- note names is refused: void the credit note first. The void takes the same
-- schedule-row lock a credit's record takes, so a credit and a void of one
-- invoice never both commit: whichever locks second sees the other.
CREATE FUNCTION north_star_internal.ledger_recognition_void_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)
    ORDER BY s.schedule_id FOR UPDATE;
  IF EXISTS (SELECT FROM platform.ledger_recognition_credits c
      WHERE (c.tenant_id, c.environment_id, c.invoice_entity_id, c.invoice_record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)
        AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v
          WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id, v.reason_code)
            = (c.tenant_id, c.environment_id, c.credit_entity_id, c.credit_record_id, 'openItem.void'))) THEN
    RAISE EXCEPTION 'recognition.creditStands: void the credit note first'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_void_guard() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER ledger_recognition_void_guard AFTER INSERT ON platform.open_item_post_dispositions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code = 'openItem.void')
  EXECUTE FUNCTION north_star_internal.ledger_recognition_void_guard();

-- 4. The post. The previous entry point moves under north_star_internal; a
-- declaring issue holds its lines FOR SHARE, reads the schedule the plan
-- confirmed, makes the one writer call through the moved body, and freezes
-- the rows against the entry it wrote. A declaring credit note records the
-- invoice it names after its one writer call.
ALTER FUNCTION platform.open_item_post(uuid,uuid,text,uuid) RENAME TO open_item_post_scheduled;
ALTER FUNCTION platform.open_item_post_scheduled(uuid,uuid,text,uuid) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_scheduled(uuid,uuid,text,uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- Record a credit note naming a deferred invoice (after its entry is written).
-- The credit is for the invoice's own company and customer, or refused. An
-- issued invoice with no deferred line needs nothing here (the credit is not
-- recorded); an invoice not yet issued is refused (it might defer later).
CREATE FUNCTION north_star_internal.ledger_recognition_record_credit(item jsonb, item_id uuid, facts jsonb,
  d platform.open_item_post_dispositions) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice uuid := (facts#>>'{credits,recordId}')::uuid; net bigint := north_star_internal.ledger_recognition_net(facts);
  invoice_net bigint; currency text; credited bigint; day date; issued_in uuid; invoice_company uuid; BEGIN
  IF invoice IS NULL OR net = 0 OR d.entry_id IS NULL THEN RETURN; END IF;
  -- The invoice's rows, locked so no run reads them half-credited and no void
  -- of the invoice commits between the checks below and the record.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, facts#>>'{credits,entityId}', invoice)
    ORDER BY s.schedule_id FOR UPDATE;
  -- An invoice's rows are all of one company (its issue).
  SELECT min(s.invoice_net_minor), min(s.currency_code), min(s.company_id::text)::uuid INTO invoice_net, currency, invoice_company
    FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, facts#>>'{credits,entityId}', invoice);
  IF invoice_net IS NULL THEN
    SELECT min(v.company_id::text)::uuid INTO issued_in FROM platform.open_item_post_dispositions v
      WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id, v.reason_code) = (t, e, facts#>>'{credits,entityId}', invoice, 'openItem.issue');
    IF issued_in IS NULL THEN RAISE EXCEPTION 'recognition.creditInvoiceNotIssued'; END IF;
    IF issued_in <> d.company_id THEN
      RAISE EXCEPTION 'recognition.creditOtherCompany: the credit note and the invoice it names belong to different companies'; END IF;
    RETURN; END IF;
  IF invoice_company <> d.company_id THEN
    RAISE EXCEPTION 'recognition.creditOtherCompany: the credit note and the invoice it names belong to different companies'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, facts#>>'{credits,entityId}', invoice)
        AND s.counterparty_id IS DISTINCT FROM (facts->>'party')::uuid) THEN
    RAISE EXCEPTION 'recognition.creditOtherCustomer: the credit note names an invoice of another customer'; END IF;
  IF currency IS DISTINCT FROM d.currency_code THEN RAISE EXCEPTION 'recognition.creditCurrency'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id, v.reason_code)
      = (t, e, facts#>>'{credits,entityId}', invoice, 'openItem.void')) THEN RAISE EXCEPTION 'recognition.creditInvoiceVoided'; END IF;
  SELECT coalesce(sum(c.net_minor), 0) INTO credited FROM platform.ledger_recognition_credits c
    WHERE (c.tenant_id, c.environment_id, c.invoice_entity_id, c.invoice_record_id) = (t, e, facts#>>'{credits,entityId}', invoice)
      AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions v WHERE (v.tenant_id, v.environment_id, v.entity_id, v.record_id, v.reason_code)
        = (c.tenant_id, c.environment_id, c.credit_entity_id, c.credit_record_id, 'openItem.void'));
  IF credited + net > invoice_net THEN RAISE EXCEPTION 'recognition.creditExceedsInvoice'; END IF;
  SELECT x.accounting_date INTO day FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, d.entry_id);
  INSERT INTO platform.ledger_recognition_credits (tenant_id, environment_id, company_id, credit_entity_id, credit_record_id,
      credit_entry_id, credit_date, invoice_entity_id, invoice_record_id, currency_code, net_minor)
    VALUES (t, e, d.company_id, item->>'entityId', item_id, d.entry_id, day, facts#>>'{credits,entityId}', invoice, d.currency_code, net); END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_record_credit(jsonb,uuid,jsonb,platform.open_item_post_dispositions)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

CREATE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; rel jsonb; child jsonb;
  company uuid; facts jsonb; schedule jsonb; d platform.open_item_post_dispositions; account uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id); END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>'{item,posting,counterRole,recognition}' IS NULL
     OR NOT (binding->'item') ? 'lines'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id); RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE', header->>'physicalTableName') INTO company USING t, e, item_id;
  IF company IS NOT NULL THEN
    -- The lines cannot move between this read and the moved body's.
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}'
      AND r->>'ownership'='parentScopedChild';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL ORDER BY record_id FOR SHARE', child->>'physicalTableName', rel#>>'{relationColumn,physicalName}')
      USING t, e, item_id, company;
    facts := north_star_internal.open_item_post_facts(binding, storage, item_id, company);
    schedule := north_star_internal.ledger_recognition_lines(binding, facts); END IF;
  PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id);
  SELECT * INTO d FROM platform.open_item_post_dispositions x
    WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id,x.reason_code,x.grant_id)=(t,e,item->>'entityId',item_id,'openItem.issue',grant_key);
  IF facts ? 'credits' THEN
    PERFORM north_star_internal.ledger_recognition_record_credit(item, item_id, facts, d); RETURN; END IF;
  IF schedule IS NULL OR jsonb_array_length(schedule) = 0 OR d.entry_id IS NULL THEN RETURN; END IF;
  SELECT l.account_id INTO STRICT account FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,d.company_id,d.entry_id)
      AND l.role_id = 'northstar.ledger:role.deferred_revenue' AND l.side = 'C';
  INSERT INTO platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, entity_id, record_id, line_id,
      role_id, currency_code, issue_entry_id, deferred_account_id, period_index, period_count, period_month,
      accounting_date, amount_minor, line_total_minor, invoice_net_minor, counterparty_id)
    SELECT t, e, d.company_id, item->>'entityId', item_id, (s->>'lineId')::uuid, s->>'roleId', d.currency_code, d.entry_id,
      account, (p->>'index')::integer, jsonb_array_length(s->'periods'), north_star_internal.ledger_civil_date(p->>'month'),
      north_star_internal.ledger_civil_date(p->>'date'), (p->>'amount')::bigint, (s->>'amount')::bigint,
      north_star_internal.ledger_recognition_net(facts), (facts->>'party')::uuid
    FROM jsonb_array_elements(schedule) s CROSS JOIN LATERAL jsonb_array_elements(s->'periods') p
    ORDER BY s->>'lineId', (p->>'index')::integer; END $$;
REVOKE ALL ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) FROM PUBLIC, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) TO north_star_runtime;

-- 5. The period run.
-- The account a role resolves to now, as the issue plan resolves it (0153).
CREATE FUNCTION north_star_internal.ledger_recognition_account(company uuid, role text, currency text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  account uuid; candidates uuid[]; BEGIN
  -- Second line of defence: a schedule role is a credit-normal income role,
  -- never contra, control or tax.
  IF NOT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = role AND r.role_class = 'income'
      AND r.normal_balance = 'C' AND r.control_subledger_id IS NULL) THEN RAISE EXCEPTION 'recognition.roleNotIncome: %', role; END IF;
  SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,role) AND b.qualifier IS NULL
      AND (b.currency_code=currency OR b.currency_code IS NULL)
    ORDER BY b.currency_code NULLS LAST LIMIT 1;
  IF account IS NULL THEN
    SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,role) AND a.active;
    IF cardinality(candidates)>1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',role; END IF;
    account := candidates[1]; END IF;
  IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % ',role; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.kind_role_id)=
      (t,e,company,account,role) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
  RETURN account; END $$;

-- The void day of an open item, or NULL.
CREATE FUNCTION north_star_internal.ledger_recognition_void_day(t uuid, e uuid, entity text, record uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT n.accounting_date FROM platform.open_item_post_dispositions d
    JOIN platform.ledger_entries n ON (n.tenant_id, n.environment_id, n.entry_id) = (d.tenant_id, d.environment_id, d.entry_id)
  WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) = (t, e, entity, record, 'openItem.void') $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_void_day(uuid,uuid,text,uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- What a run through `day` in `currency` owes, read-only, in this order:
--   restore   a standing reduction of a credit voided on or before the day on
--             a row not recognized, or of a voided invoice: Dr income / Cr deferred
--   reduce    each credit dated on or before the day, standing, not yet booked:
--             its net spread over the invoice's lines by their share of the
--             invoice net (floor of the running total, so the shares sum
--             exactly), each line's share (at most what is unrecognized)
--             spread over its unrecognized rows the same way: Dr deferred / Cr income
--   undo      a standing row of an invoice voided on or before the day, the
--             amount and account its recognition took: Dr income / Cr deferred
--   recognize a row not standing, dated on or before the day, of an invoice
--             not voided: its share less its reductions: Dr deferred / Cr income
CREATE FUNCTION north_star_internal.ledger_recognition_due(company uuid, currency text, day date)
RETURNS TABLE (kind text, schedule_id uuid, record_id uuid, line_id uuid, period_index integer, accounting_date date,
  amount_minor bigint, deferred_account_id uuid, revenue_account_id uuid, sequence integer, credit_record_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  pending jsonb := '{}'; rows jsonb := '[]'; r record; c record; ln record; u record; share bigint; reduction bigint;
  remaining bigint; running numeric; before bigint; cut bigint; account uuid; BEGIN
  -- restore
  FOR r IN SELECT s.schedule_id AS sid, s.record_id AS rid, s.line_id AS lid, s.period_index AS pidx, s.accounting_date AS adate,
      s.deferred_account_id AS dacc, x.credit_record_id AS cid, x.standing, x.account, x.prior
    FROM platform.ledger_recognition_schedule s
    JOIN LATERAL (SELECT q.credit_record_id, sum(q.amount_minor)::bigint AS standing, count(*)::integer AS prior,
        (array_agg(q.revenue_account_id ORDER BY q.sequence DESC))[1] AS account
      FROM platform.ledger_recognition_reductions q WHERE (q.tenant_id, q.environment_id, q.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)
      GROUP BY q.credit_record_id HAVING sum(q.amount_minor) > 0) x ON true
    JOIN platform.ledger_recognition_credits k ON (k.tenant_id, k.environment_id, k.company_id, k.credit_record_id)
      = (s.tenant_id, s.environment_id, s.company_id, x.credit_record_id)
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
      AND (north_star_internal.ledger_recognition_void_day(t, e, s.entity_id, s.record_id) <= day
        OR (north_star_internal.ledger_recognition_void_day(t, e, k.credit_entity_id, k.credit_record_id) <= day
          AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
            WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)), 0) = 0))
    ORDER BY s.schedule_id, x.credit_record_id LOOP
    rows := rows || jsonb_build_array(jsonb_build_object('kind', 'restore', 'scheduleId', r.sid, 'recordId', r.rid, 'lineId', r.lid,
      'period', r.pidx, 'date', r.adate, 'amount', r.standing::text, 'deferredAccountId', r.dacc, 'revenueAccountId', r.account,
      'sequence', r.prior + 1, 'creditId', r.cid));
    pending := jsonb_set(pending, ARRAY[r.sid::text], to_jsonb(coalesce((pending->>r.sid::text)::bigint, 0) - r.standing)); END LOOP;
  -- reduce
  FOR c IN SELECT k.* FROM platform.ledger_recognition_credits k
    WHERE (k.tenant_id, k.environment_id, k.company_id, k.currency_code) = (t, e, company, currency) AND k.credit_date <= day
      AND coalesce(north_star_internal.ledger_recognition_void_day(t, e, k.credit_entity_id, k.credit_record_id) > day, true)
      AND coalesce(north_star_internal.ledger_recognition_void_day(t, e, k.invoice_entity_id, k.invoice_record_id) > day, true)
      AND NOT EXISTS (SELECT FROM platform.ledger_recognition_reductions q
        WHERE (q.tenant_id, q.environment_id, q.company_id, q.credit_record_id) = (k.tenant_id, k.environment_id, k.company_id, k.credit_record_id)
        GROUP BY q.schedule_id HAVING sum(q.amount_minor) > 0)
    ORDER BY k.credit_date, k.credit_record_id LOOP
    before := 0; running := 0;
    FOR ln IN SELECT s.line_id AS lid, min(s.line_total_minor) AS total, min(s.invoice_net_minor) AS net, min(s.role_id) AS role
      FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id) = (t, e, company, c.invoice_entity_id, c.invoice_record_id)
      GROUP BY s.line_id ORDER BY s.line_id LOOP
      running := running + ln.total;
      share := div(c.net_minor::numeric * running, ln.net)::bigint - before;
      before := before + share;
      SELECT coalesce(sum(greatest(s.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, s.schedule_id)
          - coalesce((pending->>s.schedule_id::text)::bigint, 0), 0)), 0) INTO remaining
        FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id, s.line_id) = (t, e, company, c.invoice_entity_id, c.invoice_record_id, ln.lid)
          AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
            WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)), 0) = 0;
      reduction := least(share, remaining);
      IF reduction <= 0 THEN CONTINUE; END IF;
      account := north_star_internal.ledger_recognition_account(company, ln.role, currency);
      cut := 0;
      DECLARE spread numeric := 0; eff bigint; piece bigint; BEGIN
        FOR u IN SELECT s.schedule_id AS sid, s.record_id AS rid, s.period_index AS pidx, s.accounting_date AS adate,
            s.deferred_account_id AS dacc,
            greatest(s.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, s.schedule_id)
              - coalesce((pending->>s.schedule_id::text)::bigint, 0), 0) AS left_minor,
            (SELECT count(*)::integer FROM platform.ledger_recognition_reductions q WHERE (q.tenant_id, q.environment_id, q.schedule_id, q.credit_record_id)
              = (s.tenant_id, s.environment_id, s.schedule_id, c.credit_record_id)) AS prior
          FROM platform.ledger_recognition_schedule s
          WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id, s.line_id) = (t, e, company, c.invoice_entity_id, c.invoice_record_id, ln.lid)
            AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
              WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)), 0) = 0
          ORDER BY s.period_index LOOP
          spread := spread + u.left_minor;
          piece := div(reduction::numeric * spread, remaining)::bigint - cut;
          cut := cut + piece;
          IF piece > 0 THEN
            rows := rows || jsonb_build_array(jsonb_build_object('kind', 'reduce', 'scheduleId', u.sid, 'recordId', u.rid, 'lineId', ln.lid,
              'period', u.pidx, 'date', u.adate, 'amount', piece::text, 'deferredAccountId', u.dacc, 'revenueAccountId', account,
              'sequence', u.prior + 1, 'creditId', c.credit_record_id));
            pending := jsonb_set(pending, ARRAY[u.sid::text], to_jsonb(coalesce((pending->>u.sid::text)::bigint, 0) + piece)); END IF; END LOOP; END; END LOOP; END LOOP;
  -- undo, then recognize
  FOR r IN SELECT s.*, coalesce(p.state, 0) AS state, coalesce(p.postings, 0) AS postings, p.last_account, p.last_amount,
      north_star_internal.ledger_recognition_void_day(t, e, s.entity_id, s.record_id) AS void_day
    FROM platform.ledger_recognition_schedule s
    LEFT JOIN LATERAL (SELECT sum(x.effect)::integer AS state, count(*)::integer AS postings,
        (array_agg(x.revenue_account_id ORDER BY x.sequence DESC))[1] AS last_account,
        (array_agg(x.amount_minor ORDER BY x.sequence DESC))[1] AS last_amount
      FROM platform.ledger_recognition_postings x
      WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)) p ON true
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
    ORDER BY s.schedule_id LOOP
    IF r.state = 1 AND r.void_day <= day THEN
      rows := rows || jsonb_build_array(jsonb_build_object('kind', 'undo', 'scheduleId', r.schedule_id, 'recordId', r.record_id,
        'lineId', r.line_id, 'period', r.period_index, 'date', r.accounting_date, 'amount', r.last_amount::text,
        'deferredAccountId', r.deferred_account_id, 'revenueAccountId', r.last_account, 'sequence', r.postings + 1));
    ELSIF r.state = 0 AND coalesce(r.void_day > day, true) AND r.accounting_date <= day
        AND r.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, r.schedule_id)
          - coalesce((pending->>r.schedule_id::text)::bigint, 0) > 0 THEN
      rows := rows || jsonb_build_array(jsonb_build_object('kind', 'recognize', 'scheduleId', r.schedule_id, 'recordId', r.record_id,
        'lineId', r.line_id, 'period', r.period_index, 'date', r.accounting_date,
        'amount', (r.amount_minor - north_star_internal.ledger_recognition_reduced(t, e, r.schedule_id)
          - coalesce((pending->>r.schedule_id::text)::bigint, 0))::text,
        'deferredAccountId', r.deferred_account_id,
        'revenueAccountId', north_star_internal.ledger_recognition_account(company, r.role_id, currency), 'sequence', r.postings + 1)); END IF; END LOOP;
  RETURN QUERY SELECT x->>'kind', (x->>'scheduleId')::uuid, (x->>'recordId')::uuid, (x->>'lineId')::uuid, (x->>'period')::integer,
    north_star_internal.ledger_civil_date(x->>'date'), (x->>'amount')::bigint, (x->>'deferredAccountId')::uuid,
    (x->>'revenueAccountId')::uuid, (x->>'sequence')::integer, (x->>'creditId')::uuid
    FROM jsonb_array_elements(rows) WITH ORDINALITY y(x, n) ORDER BY n; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_due(uuid,text,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- The review a person confirms: due rows, the entry's legs and their digest.
-- `earlierOpen` is the first recognition dated in an open month before the
-- day's month: the run refuses then, so each open month is run in order and
-- revenue lands in its own month; rows of closed months are caught up on the
-- run day. `closedThrough` shows a day the writer will refuse.
CREATE FUNCTION north_star_internal.ledger_recognition_plan(company uuid, currency text, day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  period platform.ledger_companies; due_rows jsonb; legs jsonb; earlier date; plan jsonb; BEGIN
  IF day IS NULL OR currency IS NULL OR NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = currency) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company);
  IF NOT FOUND OR period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'scheduleId', d.schedule_id, 'recordId', d.record_id, 'lineId', d.line_id,
      'period', d.period_index, 'date', d.accounting_date, 'amount', d.amount_minor::text,
      'deferredAccountId', d.deferred_account_id, 'revenueAccountId', d.revenue_account_id, 'sequence', d.sequence,
      'creditId', d.credit_record_id) ORDER BY d.ordinality), '[]')
    INTO due_rows FROM north_star_internal.ledger_recognition_due(company, currency, day) WITH ORDINALITY d;
  SELECT min(north_star_internal.ledger_civil_date(r->>'date')) INTO earlier FROM jsonb_array_elements(due_rows) r
    WHERE r->>'kind' = 'recognize'
      AND north_star_internal.ledger_civil_date(r->>'date') < make_date(extract(year FROM day)::integer, extract(month FROM day)::integer, 1)
      AND (period.closed_through IS NULL OR north_star_internal.ledger_civil_date(r->>'date') > period.closed_through);
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', x.account_id, 'roleId', a.kind_role_id,
      'side', x.side, 'amount', x.amount::text) ORDER BY x.side DESC, x.account_id), '[]')
    INTO legs FROM (
      SELECT y.account_id, y.side, sum(y.amount) AS amount FROM jsonb_array_elements(due_rows) r
      CROSS JOIN LATERAL (SELECT r->>'kind' IN ('recognize','reduce') AS forward) f
      CROSS JOIN LATERAL (VALUES
        ((r->>'deferredAccountId')::uuid, CASE WHEN f.forward THEN 'D' ELSE 'C' END, (r->>'amount')::bigint),
        ((r->>'revenueAccountId')::uuid, CASE WHEN f.forward THEN 'C' ELSE 'D' END, (r->>'amount')::bigint))
        y(account_id, side, amount)
      WHERE y.amount > 0 GROUP BY 1, 2) x
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,x.account_id);
  plan := jsonb_build_object('company', company, 'currency', currency, 'date', to_char(day, 'YYYY-MM-DD'), 'rows', due_rows, 'legs', legs);
  -- IDs and amounts only: labels never enter the digest; the review adds them.
  RETURN plan || jsonb_build_object('digest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex'),
    'earlierOpen', to_char(earlier, 'YYYY-MM-DD'), 'closedThrough', to_char(period.closed_through, 'YYYY-MM-DD')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_plan(uuid,text,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- An instant written as the writer's date basis wants it, in UTC.
CREATE FUNCTION north_star_internal.ledger_recognition_utc(instant timestamptz) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp SET TimeZone TO 'UTC' AS $$
  SELECT to_char(instant, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_utc(timestamptz) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- The instant the writer dates a recognition entry by, chosen by the company
-- business-day resolver alone (no zone arithmetic here): of the whole hours
-- from noon UTC the day before to noon UTC the day after, those the resolver
-- puts on `day`, the middle one. None: refused.
CREATE FUNCTION north_star_internal.ledger_recognition_instant(company uuid, day date) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE base double precision := (day - make_date(1970, 1, 1)) * 86400.0; hours integer[]; BEGIN
  SELECT array_agg(h ORDER BY h) INTO hours FROM generate_series(-12, 36) h
    WHERE north_star_internal.ledger_business_day(company, to_timestamp(base + h * 3600.0)) = day;
  IF hours IS NULL THEN RAISE EXCEPTION 'recognition.dateUnavailable'; END IF;
  RETURN north_star_internal.ledger_recognition_utc(to_timestamp(base + hours[(cardinality(hours) + 1) / 2] * 3600.0)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_instant(uuid,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- How many recognition moves are due through `day` in every currency of the
-- company (Close refuses while any is, ADR-0093 §8).
CREATE FUNCTION north_star_internal.ledger_recognition_due_count(company uuid, day date) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum((SELECT count(*) FROM north_star_internal.ledger_recognition_due(company, c.currency_code, day))), 0)::bigint
  FROM (SELECT DISTINCT s.currency_code FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company)) c $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_due_count(uuid,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- Close (any move of closed-through forward) refuses while recognition is due
-- through the new date. Reopen and books start are untouched.
CREATE FUNCTION north_star_internal.ledger_recognition_close_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE due bigint; BEGIN
  IF NEW.closed_through IS NOT NULL AND (OLD.closed_through IS NULL OR NEW.closed_through > OLD.closed_through) THEN
    due := north_star_internal.ledger_recognition_due_count(NEW.company_id, NEW.closed_through);
    IF due > 0 THEN RAISE EXCEPTION 'ledger.closeRecognitionDue: % recognition moves are due; run revenue recognition first', due; END IF; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_close_guard() FROM PUBLIC;
CREATE TRIGGER ledger_recognition_close_guard BEFORE UPDATE OF closed_through ON platform.ledger_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_recognition_close_guard();

-- The review: read-only, under the same permission as the run. With no
-- currency or day it proposes the next run: the earliest open month that
-- still has recognition due, else today, in the first currency with moves
-- due (else the first currency with rows). It names the latest run that can
-- be reversed, and the company record's revision the operation confirms.
CREATE FUNCTION platform.ledger_recognition_review(company uuid, released uuid, pinned_fence bigint, currency text, through date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); plan jsonb;
  revision bigint; today date; chosen text := currency; day date := through; latest platform.ledger_recognition_runs; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  revision := north_star_internal.ledger_company_live(company, false);
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.recognition_run', 'northstar.ledger:capability.books')
     OR revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  today := north_star_internal.ledger_business_day(company, clock_timestamp());
  IF chosen IS NULL THEN
    SELECT min(s.currency_code) INTO chosen FROM (SELECT DISTINCT x.currency_code FROM platform.ledger_recognition_schedule x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)) s
      WHERE EXISTS (SELECT FROM north_star_internal.ledger_recognition_due(company, s.currency_code, coalesce(day, today)));
    IF chosen IS NULL THEN SELECT min(x.currency_code) INTO chosen FROM platform.ledger_recognition_schedule x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company); END IF;
    IF chosen IS NULL THEN RAISE EXCEPTION 'recognition.nothingScheduled'; END IF; END IF;
  IF day IS NULL THEN
    plan := north_star_internal.ledger_recognition_plan(company, chosen, today);
    -- The last day of the earliest open month with recognition due.
    day := CASE WHEN plan->>'earlierOpen' IS NULL THEN today ELSE
      north_star_internal.ledger_recognition_add_months(north_star_internal.ledger_civil_date(plan->>'earlierOpen')
        - (extract(day FROM north_star_internal.ledger_civil_date(plan->>'earlierOpen'))::integer - 1), 1) - 1 END; END IF;
  plan := north_star_internal.ledger_recognition_plan(company, chosen, day);
  SELECT * INTO latest FROM platform.ledger_recognition_runs r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.action) = (t, e, company, 'run')
      AND NOT EXISTS (SELECT FROM platform.ledger_recognition_runs v
        WHERE (v.tenant_id, v.environment_id, v.company_id, v.reverses_run_id) = (r.tenant_id, r.environment_id, r.company_id, r.run_id))
    ORDER BY r.run_number DESC LIMIT 1;
  RETURN plan || jsonb_build_object('revision', revision, 'today', to_char(today, 'YYYY-MM-DD'),
    'latestRun', CASE WHEN latest.run_id IS NULL THEN NULL ELSE jsonb_build_object('runId', latest.run_id,
      'date', to_char(latest.run_date, 'YYYY-MM-DD'), 'currency', latest.currency_code,
      'legs', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'side', l.side,
        'amount', l.amount::text) ORDER BY l.line_number), '[]') FROM platform.ledger_lines l
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, latest.entry_id))) END,
    'legs', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('code', a.account_code,
      'label', a.label) ORDER BY n), '[]') FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(l->>'accountId')::uuid))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_recognition_review(uuid,uuid,bigint,text,date) FROM PUBLIC, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_recognition_review(uuid,uuid,bigint,text,date) TO north_star_runtime;

-- Input: {recordId: company, expectedRevision, arguments: {date, currency, digest}}.
CREATE FUNCTION platform.ledger_apply_recognition_run(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; currency text; invocation uuid; locked text; stored bigint;
  plan jsonb; run uuid := gen_random_uuid(); entry uuid; map_version bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'currency' - 'digest' <> '{}'
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(args->'currency') IS DISTINCT FROM 'string'
     OR coalesce(args->>'currency', '') !~ '^[A-Z]{3}$'
     OR jsonb_typeof(args->'digest') IS DISTINCT FROM 'string' OR coalesce(args->>'digest', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  currency := args->>'currency';
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_recognition_run',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.recognition_run') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.futureDate'; END IF;
  -- Serialize runs, credit records and reversals of this company and
  -- currency: every row, in key order, before the due set is read again.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
    ORDER BY s.schedule_id FOR UPDATE;
  plan := north_star_internal.ledger_recognition_plan(company, currency, day);
  IF plan->>'digest' IS DISTINCT FROM args->>'digest' THEN RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  IF jsonb_array_length(plan->'rows') = 0 THEN RAISE EXCEPTION 'recognition.nothingDue'; END IF;
  IF plan->>'earlierOpen' IS NOT NULL THEN RAISE EXCEPTION 'recognition.earlierPeriodOpen: %', plan->>'earlierOpen'; END IF;
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  entry := north_star_internal.ledger_write_entry(released, company, 'recognition',
    jsonb_build_object('instant', north_star_internal.ledger_recognition_instant(company, day)), currency,
    (SELECT jsonb_agg(jsonb_build_object('accountId', l->>'accountId', 'roleId', l->>'roleId', 'qualifier', NULL,
       'side', l->>'side', 'amount', l->>'amount') ORDER BY n) FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)),
    jsonb_build_object('sourceTypeId', 'northstar.ledger:source.recognition_run', 'recordId', run,
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', 'northstar.ledger:rule.recognition_by_days',
      'ruleVersion', 1, 'mapVersion', map_version, 'recognizedThrough', to_char(day, 'YYYY-MM-DD'),
      'reasonCode', 'recognition.run'), NULL);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, confirmed_digest, principal_id, invocation_id)
    VALUES (t, e, company, run, currency, 'run', day, entry, plan->>'digest',
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation);
  -- Reductions first (restores, then new ones), so a recognition reads them.
  INSERT INTO platform.ledger_recognition_reductions (tenant_id, environment_id, company_id, schedule_id, credit_record_id,
      sequence, run_id, amount_minor, revenue_account_id)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'creditId')::uuid, (r->>'sequence')::integer, run,
      CASE r->>'kind' WHEN 'reduce' THEN (r->>'amount')::bigint ELSE -(r->>'amount')::bigint END, (r->>'revenueAccountId')::uuid
    FROM jsonb_array_elements(plan->'rows') WITH ORDINALITY x(r, n) WHERE r->>'kind' IN ('restore','reduce') ORDER BY n;
  INSERT INTO platform.ledger_recognition_postings (tenant_id, environment_id, company_id, schedule_id, sequence, run_id,
      effect, revenue_account_id, amount_minor)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'sequence')::integer, run,
      CASE r->>'kind' WHEN 'recognize' THEN 1 ELSE -1 END, (r->>'revenueAccountId')::uuid, (r->>'amount')::bigint
    FROM jsonb_array_elements(plan->'rows') WITH ORDINALITY x(r, n) WHERE r->>'kind' IN ('undo','recognize') ORDER BY n;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'recognitionRun',
      'old', NULL, 'new', run::text))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_apply_recognition_run(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_recognition_run(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

-- 6. Reverse one run: input {recordId: company, expectedRevision, arguments:
-- {runId}}. The writer's mirror of the run's entry, always dated the run's own
-- day, so a re-run restores exactly the original months. A run whose day is in
-- closed books is refused by name before the writer is called (the writer's
-- own ledger.closedBooks stands behind it); the owner reopens the period
-- through the period-lock reopen operation. One opposite posting and reduction
-- per row of the run. A reversal is not reversed (run again instead), a run is
-- reversed once, and only after every later standing run that touched any of
-- its rows.
CREATE FUNCTION platform.ledger_apply_recognition_reverse(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; locked text; stored bigint; closed date;
  original platform.ledger_recognition_runs; run uuid := gen_random_uuid(); entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'runId' <> '{}'
     OR coalesce(args->>'runId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_recognition_reverse',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.recognition_run') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  SELECT * INTO original FROM platform.ledger_recognition_runs r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.run_id) = (t, e, company, (args->>'runId')::uuid);
  IF NOT FOUND OR original.action <> 'run' THEN RAISE EXCEPTION 'recognition.runUnavailable'; END IF;
  -- The same serialization as a run of this currency.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, original.currency_code)
    ORDER BY s.schedule_id FOR UPDATE;
  IF EXISTS (SELECT FROM platform.ledger_recognition_runs r
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.reverses_run_id) = (t, e, company, original.run_id)) THEN
    RAISE EXCEPTION 'recognition.alreadyReversed'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_recognition_runs later
      WHERE (later.tenant_id, later.environment_id, later.company_id, later.action) = (t, e, company, 'run')
        AND later.run_number > original.run_number
        AND NOT EXISTS (SELECT FROM platform.ledger_recognition_runs v
          WHERE (v.tenant_id, v.environment_id, v.company_id, v.reverses_run_id) = (t, e, company, later.run_id))
        AND EXISTS (SELECT FROM (SELECT p.schedule_id FROM platform.ledger_recognition_postings p
              WHERE (p.tenant_id, p.environment_id, p.run_id) = (t, e, later.run_id)
            UNION SELECT q.schedule_id FROM platform.ledger_recognition_reductions q
              WHERE (q.tenant_id, q.environment_id, q.run_id) = (t, e, later.run_id)) touched
          WHERE touched.schedule_id IN (SELECT p.schedule_id FROM platform.ledger_recognition_postings p
              WHERE (p.tenant_id, p.environment_id, p.run_id) = (t, e, original.run_id)
            UNION SELECT q.schedule_id FROM platform.ledger_recognition_reductions q
              WHERE (q.tenant_id, q.environment_id, q.run_id) = (t, e, original.run_id)))) THEN
    RAISE EXCEPTION 'recognition.reverseLaterRunFirst'; END IF;
  SELECT c.closed_through INTO closed FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF closed IS NOT NULL AND original.run_date <= closed THEN
    RAISE EXCEPTION 'recognition.reversalPeriodClosed: %; reopen the books to reverse this run', closed; END IF;
  entry := north_star_internal.ledger_write_entry(released, company, 'posting',
    jsonb_build_object('instant', north_star_internal.ledger_recognition_instant(company, original.run_date)),
    original.currency_code, NULL,
    jsonb_build_object('sourceTypeId', 'northstar.ledger:source.recognition_run', 'recordId', run,
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', 'northstar.ledger:rule.recognition_by_days',
      'ruleVersion', 1, 'reasonCode', 'recognition.reverse'), original.entry_id);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, reverses_run_id, confirmed_digest, principal_id, invocation_id)
    SELECT t, e, company, run, original.currency_code, 'reverse', x.accounting_date, entry, original.run_id,
      original.confirmed_digest, nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation
    FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, entry);
  -- Reductions first, so an undone recognition re-recognizes what it took.
  INSERT INTO platform.ledger_recognition_reductions (tenant_id, environment_id, company_id, schedule_id, credit_record_id,
      sequence, run_id, amount_minor, revenue_account_id)
    SELECT t, e, company, q.schedule_id, q.credit_record_id,
      (SELECT max(z.sequence) + 1 FROM platform.ledger_recognition_reductions z
        WHERE (z.tenant_id, z.environment_id, z.schedule_id, z.credit_record_id) = (t, e, q.schedule_id, q.credit_record_id)),
      run, -q.amount_minor, q.revenue_account_id
    FROM platform.ledger_recognition_reductions q
    WHERE (q.tenant_id, q.environment_id, q.company_id, q.run_id) = (t, e, company, original.run_id)
    ORDER BY q.schedule_id, q.credit_record_id;
  INSERT INTO platform.ledger_recognition_postings (tenant_id, environment_id, company_id, schedule_id, sequence, run_id,
      effect, revenue_account_id, amount_minor)
    SELECT t, e, company, p.schedule_id,
      (SELECT max(q.sequence) + 1 FROM platform.ledger_recognition_postings q
        WHERE (q.tenant_id, q.environment_id, q.schedule_id) = (t, e, p.schedule_id)),
      run, -p.effect, p.revenue_account_id, p.amount_minor
    FROM platform.ledger_recognition_postings p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.run_id) = (t, e, company, original.run_id)
    ORDER BY p.schedule_id;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'recognitionRun',
      'old', original.run_id::text, 'new', run::text))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_apply_recognition_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_recognition_reverse(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

-- 7. AI-employee approvals (0157): the recognition run and its reversal act on
-- the company record like Close and Reopen, so a consuming AI issuance is
-- pinned the same way and the commit-time receipt compares it.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_grant_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'ledger.grantImmutable'; END IF;
  IF OLD.consumed_at IS NOT NULL OR NEW.consumed_at IS NULL
     OR (to_jsonb(NEW) - 'consumed_at' - 'invocation_id') <> (to_jsonb(OLD) - 'consumed_at' - 'invocation_id') THEN
    RAISE EXCEPTION 'ledger.grantImmutable'; END IF;
  IF NEW.capability_id IN ('northstar.ledger:capability.ledger_books_close', 'northstar.ledger:capability.ledger_books_reopen',
       'northstar.ledger:capability.ledger_recognition_run', 'northstar.ledger:capability.ledger_recognition_reverse')
     AND platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.principal_id) THEN
    NEW.consuming_issuance_id := nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid;
    IF NOT platform.ai_employee_may_act(NEW.consuming_issuance_id, NEW.human_id, (NEW.input->>'recordId')::uuid)
      THEN RAISE EXCEPTION 'ledger.approvalDelegation'; END IF; END IF;
  RETURN NEW; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_account(uuid,text,text) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_periods(bigint,date,date,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_months(date,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_add_months(date,integer) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- Batch 245: OWNER-SEAT-1's engine grant catalog (0192) carries the grants
-- each registered capability's executor declares; the recognition run and its
-- reversal hold recognition_run on the books (ledger-capability-executor.ts).
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id) VALUES
  ('northstar.ledger:capability.ledger_recognition_run','','northstar.ledger:permission.recognition_run','northstar.ledger:capability.books'),
  ('northstar.ledger:capability.ledger_recognition_reverse','','northstar.ledger:permission.recognition_run','northstar.ledger:capability.books');
