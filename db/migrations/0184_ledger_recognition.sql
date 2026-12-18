-- DEFERRED-REVENUE-1: recognize an invoice line over time (ADR-0093 §2
-- "optional recognition ... through a holding role"; rulings pending, see
-- docs/execution/packets/DEFERRED-REVENUE-1.md).
--
-- 1. An owner-built receivable invoice whose posting rule declares
--    counterRole.recognition reads each line's start date and its end date or
--    number of periods (open_item_post_facts). A line whose start is set is
--    priced under deferred_revenue instead of its own income role
--    (open_item_post_plan); the plan carries the line's frozen monthly
--    schedule and its digest covers it, so the approver confirms it.
-- 2. The issue's one writer call posts Cr deferred revenue. In the same
--    transaction platform.open_item_post freezes the schedule rows, and a
--    deferred check at commit ties every issue disposition of a declaring
--    type to them: the deferred credit equals the rows, each line's rows sum
--    to the line. Nothing writes the rows but the issue.
-- 3. A period run (platform.ledger_apply_recognition_run) is a confirmation-
--    class ledger operation under northstar.ledger:permission.recognition_run.
--    The person reviews the due rows (platform.ledger_recognition_review) and
--    confirms their digest; the run posts ONE kind-`recognition` entry (R4:
--    one writer call per transaction) Dr deferred / Cr income, dated the run
--    day, and appends one numbered posting per row. A row's postings alternate
--    +1/-1 from 0 (row trigger), so a line-period is recognized at most once
--    while it stands; a second confirmation finds nothing due.
-- 4. A voided invoice is never recognized again. Its standing rows are
--    reversed (Dr income / Cr deferred, into the income account each was
--    recognized to) by the first run dated on or after the void. The void
--    itself stays the open-item core's exact mirror of the issue; the void
--    path is not edited.
-- 5. A run is reversed by platform.ledger_apply_recognition_reverse: the
--    writer's exact mirror of the run's entry, dated the business day, and
--    one opposite posting per row, so the rows can be run again.
-- The writer (0155) is not edited: closed books, books start, accounts and
-- balance all refuse there. A recognition entry is dated by an instant the
-- company business-day resolver itself places on the run day.
-- Pre-tenant (ADR-0066): new tables only; no existing row changes.

-- Half-to-even rounding of a non-negative fraction (recognition.ts).
CREATE FUNCTION north_star_internal.ledger_round_half_even(numerator numeric, denominator numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN 2 * mod(numerator, denominator) > denominator THEN div(numerator, denominator) + 1
    WHEN 2 * mod(numerator, denominator) < denominator THEN div(numerator, denominator)
    WHEN mod(div(numerator, denominator), 2) = 0 THEN div(numerator, denominator)
    ELSE div(numerator, denominator) + 1 END $$;

-- One line's frozen schedule (recognition.ts straightLineSchedule): period k
-- of n is the k-th calendar month from the start's month; recognized through
-- k is round_half_even(amount*k/n); the share is the difference, so the last
-- period ends exactly at the amount. Booked on the month's last day, or on the
-- issue day when that is later.
CREATE FUNCTION north_star_internal.ledger_recognition_periods(amount bigint, start date, periods integer, issue_day date)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('index', k, 'month', to_char(month_start, 'YYYY-MM-DD'),
      'date', to_char(greatest(next_start - 1, issue_day), 'YYYY-MM-DD'),
      'amount', (north_star_internal.ledger_round_half_even(amount::numeric * k, periods)
        - north_star_internal.ledger_round_half_even(amount::numeric * (k - 1), periods))::bigint::text) ORDER BY k)
  FROM generate_series(1, periods) k
  CROSS JOIN LATERAL (SELECT extract(year FROM start)::integer * 12 + extract(month FROM start)::integer - 2 + k AS n) i
  CROSS JOIN LATERAL (SELECT make_date(i.n / 12, i.n % 12 + 1, 1) AS month_start,
    make_date((i.n + 1) / 12, (i.n + 1) % 12 + 1, 1) AS next_start) bounds $$;

-- 1. Facts: each line's recognition dates, only for a rule that declares them.
ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_claim_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_post_claim_facts(binding, storage, item_id, company);
  declared jsonb := binding#>'{item,posting,counterRole,recognition}'; rel jsonb; child jsonb; fields jsonb; dated jsonb; BEGIN
  IF declared IS NULL OR NOT (binding->'item') ? 'lines' THEN RETURN facts; END IF;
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
-- income role, its minor units and its periods. Refuses an incomplete line.
-- NULL when no line is deferred.
CREATE FUNCTION north_star_internal.ledger_recognition_lines(binding jsonb, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE minor smallint; day date := north_star_internal.ledger_civil_date(facts->>'day'); d jsonb; l jsonb;
  start date; finish date; periods integer; amount bigint; result jsonb := '[]'; BEGIN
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
      IF d->>'periods' !~ '^[0-9]{1,3}$' THEN RAISE EXCEPTION 'recognition.periodsInvalid: %', d->>'lineId'; END IF;
      periods := (d->>'periods')::integer;
    ELSIF d->>'end' IS NOT NULL THEN
      finish := north_star_internal.ledger_civil_date(d->>'end');
      IF finish < start THEN RAISE EXCEPTION 'recognition.endBeforeStart: %', d->>'lineId'; END IF;
      periods := (extract(year FROM finish)::integer - extract(year FROM start)::integer) * 12
        + extract(month FROM finish)::integer - extract(month FROM start)::integer + 1;
    ELSE RAISE EXCEPTION 'recognition.lineIncomplete: %', d->>'lineId'; END IF;
    IF periods < 1 OR periods > 120 THEN RAISE EXCEPTION 'recognition.periodsInvalid: %', d->>'lineId'; END IF;
    SELECT x INTO l FROM jsonb_array_elements(facts->'lines') x WHERE x->>'lineId' = d->>'lineId';
    IF l IS NULL OR l->>'base' IS NULL THEN RAISE EXCEPTION 'recognition.lineIncomplete: %', d->>'lineId'; END IF;
    -- A zero line defers nothing and has no schedule.
    IF (l->>'base')::numeric = 0 THEN CONTINUE; END IF;
    amount := north_star_internal.ledger_minor_units((l->>'base')::numeric, minor);
    result := result || jsonb_build_array(jsonb_build_object('lineId', d->>'lineId', 'roleId', l->>'role',
      'amount', amount::text, 'periods', north_star_internal.ledger_recognition_periods(amount, start, periods, day))); END LOOP;
  RETURN CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(facts->'recognition') x WHERE x->>'start' IS NOT NULL)
    THEN result END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_lines(jsonb,jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- 2. The plan: deferred lines price under deferred_revenue; the plan carries
-- their schedules and its digest covers them.
ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_claim_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE deferred constant text := 'northstar.ledger:role.deferred_revenue'; saved jsonb := facts - 'recognition';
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

CREATE TABLE platform.ledger_recognition_runs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  run_id uuid NOT NULL,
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

DO $$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['ledger_recognition_schedule','ledger_recognition_runs','ledger_recognition_postings'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only()', name || '_append_only', name); END LOOP; END $$;

-- Exactly once while it stands: a row's postings are numbered 1, 2, ... with
-- no gap, and alternate +1, -1, +1 ... from zero, so its state stays 0 or 1. A
-- second recognition of a standing row, or an undo of a row not recognized, is
-- refused; a raced duplicate takes the same sequence and fails the key.
CREATE FUNCTION north_star_internal.ledger_recognition_posting_order() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior integer; state integer; BEGIN
  SELECT count(*), coalesce(sum(p.effect), 0) INTO prior, state FROM platform.ledger_recognition_postings p
    WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id)
      AND p.sequence < NEW.sequence;
  IF NEW.sequence <> prior + 1 OR NOT ((state = 0 AND NEW.effect = 1) OR (state = 1 AND NEW.effect = -1)) THEN
    RAISE EXCEPTION 'recognition.alreadyRecognized: %', NEW.schedule_id; END IF;
  IF NEW.amount_minor IS DISTINCT FROM (SELECT s.amount_minor FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.schedule_id) = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id)) THEN
    RAISE EXCEPTION 'recognition.amountChanged: %', NEW.schedule_id; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_posting_order() FROM PUBLIC;
CREATE TRIGGER ledger_recognition_posting_order AFTER INSERT ON platform.ledger_recognition_postings
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_recognition_posting_order();

-- At commit, per run: its entry is exactly its postings, line for line.
-- Effect +1 is Dr deferred / Cr income; -1 the opposite.
CREATE FUNCTION north_star_internal.ledger_recognition_run_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM
      (SELECT l.account_id, l.side, sum(l.amount) AS amount FROM platform.ledger_lines l
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id)
        GROUP BY 1, 2) posted
      FULL JOIN
      (SELECT x.account_id, x.side, sum(x.amount) AS amount FROM platform.ledger_recognition_postings p
         JOIN platform.ledger_recognition_schedule s USING (tenant_id, environment_id, company_id, schedule_id)
         CROSS JOIN LATERAL (VALUES (s.deferred_account_id, CASE p.effect WHEN 1 THEN 'D' ELSE 'C' END, p.amount_minor),
                                    (p.revenue_account_id, CASE p.effect WHEN 1 THEN 'C' ELSE 'D' END, p.amount_minor))
           x(account_id, side, amount)
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.run_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.run_id)
          AND x.amount > 0
        GROUP BY 1, 2) owed USING (account_id, side)
      WHERE posted.amount IS DISTINCT FROM owed.amount) THEN
    RAISE EXCEPTION 'recognition.entryMismatch: %', NEW.run_id; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_run_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER ledger_recognition_run_complete AFTER INSERT ON platform.ledger_recognition_runs
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_recognition_run_complete();

-- At commit, per issue disposition of a type that declares recognition: the
-- entry's deferred revenue credit equals its schedule rows, which all name
-- that entry, and each line's rows sum to the line. Any issue path (a bare
-- issue, a leg of a combined operation) is held to it.
CREATE FUNCTION north_star_internal.ledger_recognition_issue_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; binding jsonb; credited bigint; scheduled bigint; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (NEW.tenant_id, NEW.environment_id, NEW.grant_id); BEGIN
    binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, 'northstar.openitem:capability.open_item_issue');
  EXCEPTION WHEN no_data_found OR too_many_rows OR raise_exception THEN binding := NULL; END;
  SELECT coalesce(sum(s.amount_minor), 0) INTO scheduled FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id);
  IF binding#>'{item,posting,counterRole,recognition}' IS NULL THEN
    IF scheduled > 0 OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)) THEN
      RAISE EXCEPTION 'recognition.undeclared'; END IF;
    RETURN NULL; END IF;
  SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END), 0) INTO credited FROM platform.ledger_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id)
      AND l.role_id = 'northstar.ledger:role.deferred_revenue';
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

-- 4. The post. The previous entry point moves under north_star_internal; a
-- declaring issue holds its lines FOR SHARE, reads the schedule the plan
-- confirmed, makes the one writer call through the moved body, and freezes
-- the rows against the entry it wrote.
ALTER FUNCTION platform.open_item_post(uuid,uuid,text,uuid) RENAME TO open_item_post_scheduled;
ALTER FUNCTION platform.open_item_post_scheduled(uuid,uuid,text,uuid) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_scheduled(uuid,uuid,text,uuid)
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
    -- The lines' dates cannot move between this read and the moved body's.
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}'
      AND r->>'ownership'='parentScopedChild';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL ORDER BY record_id FOR SHARE', child->>'physicalTableName', rel#>>'{relationColumn,physicalName}')
      USING t, e, item_id, company;
    facts := north_star_internal.open_item_post_facts(binding, storage, item_id, company);
    schedule := north_star_internal.ledger_recognition_lines(binding, facts); END IF;
  PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id);
  IF schedule IS NULL OR jsonb_array_length(schedule) = 0 THEN RETURN; END IF;
  SELECT * INTO d FROM platform.open_item_post_dispositions x
    WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id,x.reason_code,x.grant_id)=(t,e,item->>'entityId',item_id,'openItem.issue',grant_key);
  IF d.entry_id IS NULL THEN RETURN; END IF;
  SELECT l.account_id INTO STRICT account FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,d.company_id,d.entry_id)
      AND l.role_id = 'northstar.ledger:role.deferred_revenue' AND l.side = 'C';
  INSERT INTO platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, entity_id, record_id, line_id,
      role_id, currency_code, issue_entry_id, deferred_account_id, period_index, period_count, period_month,
      accounting_date, amount_minor, line_total_minor)
    SELECT t, e, d.company_id, item->>'entityId', item_id, (s->>'lineId')::uuid, s->>'roleId', d.currency_code, d.entry_id,
      account, (p->>'index')::integer, jsonb_array_length(s->'periods'), north_star_internal.ledger_civil_date(p->>'month'), north_star_internal.ledger_civil_date(p->>'date'),
      (p->>'amount')::bigint, (s->>'amount')::bigint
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

-- What a run through `day` in `currency` owes, read-only: each due row with
-- its effect, amount and accounts. Forward (+1): a row not standing, dated on
-- or before the day, of an invoice with no void. Undo (-1): a standing row of
-- an invoice whose void entry is dated on or before the day, into the income
-- account it was recognized to.
CREATE FUNCTION north_star_internal.ledger_recognition_due(company uuid, currency text, day date)
RETURNS TABLE (schedule_id uuid, record_id uuid, line_id uuid, period_index integer, accounting_date date,
  effect smallint, amount_minor bigint, deferred_account_id uuid, revenue_account_id uuid, sequence integer)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH scope AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  candidates AS (
    SELECT s.*, coalesce(p.state, 0) AS state, coalesce(p.postings, 0) AS postings, p.last_account,
      v.accounting_date AS void_date, v.entry_id IS NOT NULL AS voided
    FROM scope JOIN platform.ledger_recognition_schedule s ON (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (scope.t, scope.e, company, currency)
    LEFT JOIN LATERAL (SELECT sum(x.effect)::integer AS state, count(*)::integer AS postings,
        (array_agg(x.revenue_account_id ORDER BY x.sequence DESC))[1] AS last_account
      FROM platform.ledger_recognition_postings x
      WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)) p ON true
    LEFT JOIN LATERAL (SELECT n.entry_id, n.accounting_date FROM platform.open_item_post_dispositions d
        JOIN platform.ledger_entries n ON (n.tenant_id, n.environment_id, n.entry_id) = (d.tenant_id, d.environment_id, d.entry_id)
      WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id, d.reason_code) = (s.tenant_id, s.environment_id, s.entity_id, s.record_id, 'openItem.void')) v ON true)
  SELECT r.schedule_id, r.record_id, r.line_id, r.period_index, r.accounting_date, 1::smallint, r.amount_minor,
    r.deferred_account_id, north_star_internal.ledger_recognition_account(company, r.role_id, currency), r.postings + 1
  FROM candidates r WHERE r.state = 0 AND NOT r.voided AND r.accounting_date <= day AND r.amount_minor > 0
  UNION ALL
  SELECT r.schedule_id, r.record_id, r.line_id, r.period_index, r.accounting_date, (-1)::smallint, r.amount_minor,
    r.deferred_account_id, r.last_account, r.postings + 1
  FROM candidates r WHERE r.state = 1 AND r.voided AND r.void_date <= day $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_due(uuid,text,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- The review a person confirms: due rows, the entry's legs and their digest.
-- `earlierOpen` is the first forward row dated in an open month before the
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
  SELECT coalesce(jsonb_agg(jsonb_build_object('scheduleId', d.schedule_id, 'recordId', d.record_id, 'lineId', d.line_id,
      'period', d.period_index, 'date', d.accounting_date, 'effect', d.effect, 'amount', d.amount_minor::text,
      'deferredAccountId', d.deferred_account_id, 'revenueAccountId', d.revenue_account_id, 'sequence', d.sequence)
      ORDER BY d.schedule_id), '[]')
    INTO due_rows FROM north_star_internal.ledger_recognition_due(company, currency, day) d;
  SELECT min(north_star_internal.ledger_civil_date(r->>'date')) INTO earlier FROM jsonb_array_elements(due_rows) r
    WHERE (r->>'effect')::int = 1
      AND north_star_internal.ledger_civil_date(r->>'date') < make_date(extract(year FROM day)::integer, extract(month FROM day)::integer, 1)
      AND (period.closed_through IS NULL OR north_star_internal.ledger_civil_date(r->>'date') > period.closed_through);
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', x.account_id, 'roleId', a.kind_role_id,
      'side', x.side, 'amount', x.amount::text) ORDER BY x.side DESC, x.account_id), '[]')
    INTO legs FROM (
      SELECT y.account_id, y.side, sum(y.amount) AS amount FROM jsonb_array_elements(due_rows) r
      CROSS JOIN LATERAL (VALUES
        ((r->>'deferredAccountId')::uuid, CASE WHEN (r->>'effect')::int = 1 THEN 'D' ELSE 'C' END, (r->>'amount')::bigint),
        ((r->>'revenueAccountId')::uuid, CASE WHEN (r->>'effect')::int = 1 THEN 'C' ELSE 'D' END, (r->>'amount')::bigint))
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

-- The review: read-only, under the same permission as the run.
CREATE FUNCTION platform.ledger_recognition_review(company uuid, released uuid, pinned_fence bigint, currency text, through date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); plan jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.recognition_run', 'northstar.ledger:capability.books')
     OR north_star_internal.ledger_company_live(company, false) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  plan := north_star_internal.ledger_recognition_plan(company, currency, through);
  RETURN plan || jsonb_build_object('legs', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('code', a.account_code,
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
  -- Serialize runs of this company and currency: every candidate row, in key
  -- order, before the due set is read again.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency) AND s.accounting_date <= day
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
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', 'northstar.ledger:rule.recognition_straight_line',
      'ruleVersion', 1, 'mapVersion', map_version, 'recognizedThrough', to_char(day, 'YYYY-MM-DD'),
      'reasonCode', 'recognition.run'), NULL);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, confirmed_digest, principal_id, invocation_id)
    VALUES (t, e, company, run, currency, 'run', day, entry, plan->>'digest',
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation);
  INSERT INTO platform.ledger_recognition_postings (tenant_id, environment_id, company_id, schedule_id, sequence, run_id,
      effect, revenue_account_id, amount_minor)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'sequence')::integer, run, (r->>'effect')::smallint,
      (r->>'revenueAccountId')::uuid, (r->>'amount')::bigint
    FROM jsonb_array_elements(plan->'rows') r ORDER BY r->>'scheduleId';
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'recognitionRun',
      'old', NULL, 'new', run::text))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_apply_recognition_run(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_recognition_run(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

-- 6. Reverse one run: input {recordId: company, expectedRevision, arguments:
-- {runId}}. The writer's mirror of the run's entry, dated the business day;
-- one opposite posting per row of the run. A reversal is not reversed (run
-- again instead), and a run is reversed once.
CREATE FUNCTION platform.ledger_apply_recognition_reverse(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; locked text; stored bigint;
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
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.run_id) = (t, e, company, (args->>'runId')::uuid) FOR UPDATE;
  IF NOT FOUND OR original.action <> 'run' THEN RAISE EXCEPTION 'recognition.runUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_recognition_runs r
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.reverses_run_id) = (t, e, company, original.run_id)) THEN
    RAISE EXCEPTION 'recognition.alreadyReversed'; END IF;
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
      AND s.schedule_id IN (SELECT p.schedule_id FROM platform.ledger_recognition_postings p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.run_id) = (t, e, company, original.run_id))
    ORDER BY s.schedule_id FOR UPDATE;
  entry := north_star_internal.ledger_write_entry(released, company, 'posting',
    jsonb_build_object('instant', north_star_internal.ledger_recognition_utc(clock_timestamp())),
    original.currency_code, NULL,
    jsonb_build_object('sourceTypeId', 'northstar.ledger:source.recognition_run', 'recordId', run,
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', 'northstar.ledger:rule.recognition_straight_line',
      'ruleVersion', 1, 'reasonCode', 'recognition.reverse'), original.entry_id);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, reverses_run_id, confirmed_digest, principal_id, invocation_id)
    SELECT t, e, company, run, original.currency_code, 'reverse', x.accounting_date, entry, original.run_id,
      original.confirmed_digest, nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation
    FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.entry_id) = (t, e, entry);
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

REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_account(uuid,text,text) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_periods(bigint,date,integer,date) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.ledger_round_half_even(numeric,numeric) FROM PUBLIC, north_star_runtime, north_star_module_runtime;
