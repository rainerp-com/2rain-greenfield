-- PREPAID-SPREAD-1: a cost paid for several months is spread over them, by the
-- recognition engine income uses (0198): one schedule, one confirmed run, one
-- reversal, one Close guard. A schedule row whose role is an expense role is a
-- cost: it moves Dr expense / Cr the holding asset, the mirror of income.
--
-- 1. A bill (payable, debit, with lines) whose posting rule names
--    recognition.holdingRoleId, one of two existing asset roles, reads each
--    line's start date and whole number of months. A dated line posts to the
--    holding role instead of its own expense role; its months are frozen.
-- 2. Months are equal: after k of n months, floor(amount * k / n) is booked, so
--    the shares differ by at most one minor unit and sum exactly. (Income stays
--    by days, ADR-0093 section 4.) A month is booked on its last day, or on the
--    bill's day when that is later.
-- 3. Ending early is a run that names one bill: it books every month of that
--    bill not booked yet, once, dated the day it is confirmed. Reversing that run puts
--    the months back on their own days. No state of its own is kept.
-- 4. A bill with a month in the books is not voided; the refusal names each
--    entry. With none booked, the void takes the whole cost back and no month
--    is ever due.
-- No table, role, account kind, permission or wider grant: the review keeps its
-- one EXECUTE under a signature with one more argument.

CREATE FUNCTION north_star_internal.ledger_recognition_is_cost(role text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = role AND r.role_class = 'expense') $$;

-- An amount of minor units as a person reads it.
CREATE FUNCTION north_star_internal.ledger_recognition_money(amount bigint, currency text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT round(amount::numeric / power(10::numeric, c.minor_unit), c.minor_unit)::text
  FROM platform.ledger_currencies c WHERE c.currency_code = currency $$;

-- n equal months from the month of `start`, each booked on its last day or on
-- the issue day when that is later.
CREATE FUNCTION north_star_internal.ledger_recognition_equal_months(amount bigint, start date, months integer, issue_day date)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('index', k, 'month', to_char(b.month_start, 'YYYY-MM-DD'),
      'date', to_char(greatest(b.next_start - 1, issue_day), 'YYYY-MM-DD'),
      'amount', (div(amount::numeric * k, months) - div(amount::numeric * (k - 1), months))::bigint::text) ORDER BY k)
  FROM generate_series(1, months) k
  CROSS JOIN LATERAL (SELECT extract(year FROM start)::integer * 12 + extract(month FROM start)::integer - 2 + k AS n) i
  CROSS JOIN LATERAL (SELECT make_date(i.n / 12, i.n % 12 + 1, 1) AS month_start,
    make_date((i.n + 1) / 12, (i.n + 1) % 12 + 1, 1) AS next_start) b $$;

-- The schedules of a document's dated lines: a bill's here, an invoice's as before.
ALTER FUNCTION north_star_internal.ledger_recognition_lines(jsonb,jsonb) RENAME TO ledger_recognition_income_lines;
CREATE FUNCTION north_star_internal.ledger_recognition_lines(binding jsonb, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE holding text := binding#>>'{item,posting,counterRole,recognition,holdingRoleId}'; minor smallint; d jsonb; l jsonb;
  amount bigint; result jsonb := '[]'; BEGIN
  IF holding IS NULL THEN RETURN north_star_internal.ledger_recognition_income_lines(binding, facts); END IF;
  IF facts->'recognition' IS NULL THEN RETURN NULL; END IF;
  -- Never a control, tax or stock account, whatever a release says.
  IF holding NOT IN ('northstar.ledger:role.prepaid_expense', 'northstar.ledger:role.other_current_asset') THEN
    RAISE EXCEPTION 'recognition.unsupported'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  FOR d IN SELECT x FROM jsonb_array_elements(facts->'recognition') x ORDER BY x->>'lineId' LOOP
    IF (d->>'start' IS NULL) <> (d->>'periods' IS NULL) THEN RAISE EXCEPTION 'recognition.costLineIncomplete'; END IF;
    IF d->>'start' IS NULL THEN CONTINUE; END IF;
    IF d->>'periods' !~ '^[0-9]{1,3}$' OR (d->>'periods')::integer NOT BETWEEN 1 AND 120 THEN
      RAISE EXCEPTION 'recognition.costMonthsInvalid'; END IF;
    SELECT x INTO l FROM jsonb_array_elements(facts->'lines') x WHERE x->>'lineId' = d->>'lineId';
    IF l IS NULL OR l->>'base' IS NULL THEN RAISE EXCEPTION 'recognition.costLineIncomplete'; END IF;
    IF (l->>'base')::numeric < 0 THEN RAISE EXCEPTION 'recognition.costLineNegative'; END IF;
    IF NOT (coalesce(binding#>'{item,posting,counterRole,allowedRoleIds}', '[]') ? coalesce(l->>'role', ''))
       OR NOT north_star_internal.ledger_recognition_is_cost(l->>'role') THEN RAISE EXCEPTION 'recognition.costLineRole'; END IF;
    IF (l->>'base')::numeric = 0 THEN CONTINUE; END IF;
    amount := north_star_internal.ledger_minor_units((l->>'base')::numeric, minor);
    result := result || jsonb_build_array(jsonb_build_object('lineId', d->>'lineId', 'roleId', l->>'role', 'amount', amount::text,
      'periods', north_star_internal.ledger_recognition_equal_months(amount, north_star_internal.ledger_civil_date(d->>'start'),
        (d->>'periods')::integer, north_star_internal.ledger_civil_date(facts->>'day')))); END LOOP;
  RETURN CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(facts->'recognition') x WHERE x->>'start' IS NOT NULL)
    THEN result END; END $$;

-- 0198's plan (renamed by 0241), for either side: the dated lines price under the
-- holding role, deferred revenue for an invoice and the chosen asset for a bill.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_scheduled_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE holding text := binding#>>'{item,posting,counterRole,recognition,holdingRoleId}';
  deferred text := coalesce(holding, 'northstar.ledger:role.deferred_revenue'); saved jsonb := facts - 'recognition' - 'credits' - 'party';
  schedule jsonb; plan jsonb; leg jsonb; BEGIN
  schedule := north_star_internal.ledger_recognition_lines(binding, facts);
  IF schedule IS NULL THEN
    RETURN north_star_internal.open_item_post_claim_plan(binding, company, item_id, saved, components); END IF;
  IF binding#>>'{item,direction}' IS DISTINCT FROM (CASE WHEN holding IS NULL THEN 'receivable' ELSE 'payable' END) OR binding#>>'{item,side}' IS DISTINCT FROM 'debit' THEN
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
  IF holding IS NOT NULL THEN
    -- Tax nobody claims back is part of the cost, and the months know the net only.
    IF EXISTS (SELECT FROM jsonb_array_elements(coalesce(facts->'allocations', '[]')) x
        JOIN jsonb_array_elements(schedule) s ON s->>'lineId' = x->>'lineId' WHERE (x->>'nonRecoverable')::numeric <> 0) THEN
      RAISE EXCEPTION 'recognition.costLineTaxed'; END IF;
    -- Each month needs one account to go to. Asked now, or the company's one run and
    -- Close would stop for this bill at the end of the month.
    PERFORM north_star_internal.ledger_recognition_account(company, x.role, facts->>'currency')
      FROM (SELECT DISTINCT s->>'roleId' AS role FROM jsonb_array_elements(schedule) s) x; END IF;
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

-- The account a schedule role resolves to now: also an expense role, for a cost.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_account(company uuid, role text, currency text) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  account uuid; candidates uuid[]; BEGIN
  -- Second line of defence: a schedule role is a credit-normal income role or a
  -- debit-normal expense role, never contra, control or tax.
  IF NOT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = role
      AND (r.role_class, r.normal_balance) IN (('income', 'C'), ('expense', 'D')) AND r.control_subledger_id IS NULL) THEN RAISE EXCEPTION 'recognition.roleNotIncome: %', role; END IF;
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

-- Which bill a run ended early; NULL for every other run.
ALTER TABLE platform.ledger_recognition_runs ADD COLUMN ends_record_id uuid,
  ADD CHECK (ends_record_id IS NULL OR action = 'run');

-- 0198's check at commit, with a cost's sides turned round. A month is booked before
-- its day only by the run that ends its own bill.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_run_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM
      (SELECT l.account_id, l.side, sum(l.amount) AS amount FROM platform.ledger_lines l
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id)
        GROUP BY 1, 2) posted
      FULL JOIN
      (SELECT x.account_id, x.side, sum(x.amount) AS amount FROM (
          SELECT s.deferred_account_id AS deferred, p.revenue_account_id AS revenue,
              p.effect * CASE WHEN north_star_internal.ledger_recognition_is_cost(s.role_id) THEN -1 ELSE 1 END AS sign, p.amount_minor AS amount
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
  IF NEW.action = 'run' AND EXISTS (SELECT FROM platform.ledger_recognition_postings p
      JOIN platform.ledger_recognition_schedule s USING (tenant_id, environment_id, company_id, schedule_id)
      WHERE (p.tenant_id, p.environment_id, p.run_id) = (NEW.tenant_id, NEW.environment_id, NEW.run_id) AND p.effect = 1
        AND (s.accounting_date > NEW.run_date OR NEW.ends_record_id IS NOT NULL)
        AND (s.record_id IS DISTINCT FROM NEW.ends_record_id OR NOT north_star_internal.ledger_recognition_is_cost(s.role_id))) THEN
    RAISE EXCEPTION 'recognition.earlyMonth: %', NEW.run_id; END IF;
  RETURN NULL; END $$;

-- 0198's check at commit, for either side: what an issue put on the holding role is
-- exactly its schedule.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_issue_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; binding jsonb; readable boolean := true; credited bigint; scheduled bigint;
  storage jsonb; facts jsonb; holding text; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (NEW.tenant_id, NEW.environment_id, NEW.grant_id); BEGIN
    binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, 'northstar.openitem:capability.open_item_issue');
  EXCEPTION WHEN no_data_found OR too_many_rows OR raise_exception THEN binding := NULL; readable := false; END;
  holding := binding#>>'{item,posting,counterRole,recognition,holdingRoleId}';
  SELECT coalesce(sum(s.amount_minor), 0) INTO scheduled FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id);
  SELECT coalesce(sum(CASE l.side WHEN CASE WHEN holding IS NULL THEN 'C' ELSE 'D' END THEN l.amount ELSE -l.amount END), 0) INTO credited FROM platform.ledger_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.entry_id)
      AND l.role_id = coalesce(holding, 'northstar.ledger:role.deferred_revenue');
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

-- 4. The void of a bill waits for its months: each entry that stands is named, with
-- its day and the bill's part of it. It takes the lock a run takes on the same
-- rows, so a run and a void of one bill never both commit.
CREATE FUNCTION north_star_internal.ledger_recognition_cost_void_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ DECLARE booked text; BEGIN
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)
    ORDER BY s.schedule_id FOR UPDATE;
  SELECT string_agg(to_char(x.day, 'YYYY-MM-DD') || ' ' || north_star_internal.ledger_recognition_money(x.amount, x.currency), ', ' ORDER BY x.number)
    INTO booked FROM (
      SELECT r.run_number AS number, r.run_date AS day, s.currency_code AS currency, sum(p.amount_minor)::bigint AS amount
      FROM platform.ledger_recognition_schedule s
      CROSS JOIN LATERAL (SELECT q.* FROM platform.ledger_recognition_postings q
        WHERE (q.tenant_id, q.environment_id, q.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)
        ORDER BY q.sequence DESC LIMIT 1) p
      JOIN platform.ledger_recognition_runs r ON (r.tenant_id, r.environment_id, r.run_id) = (p.tenant_id, p.environment_id, p.run_id)
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (NEW.tenant_id, NEW.environment_id, NEW.entity_id, NEW.record_id)
        AND north_star_internal.ledger_recognition_is_cost(s.role_id) AND p.effect = 1
      GROUP BY r.run_number, r.run_date, s.currency_code) x;
  IF booked IS NOT NULL THEN RAISE EXCEPTION 'recognition.costsBooked: %', booked; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER ledger_recognition_cost_void_guard AFTER INSERT ON platform.open_item_post_dispositions
  FOR EACH ROW WHEN (NEW.reason_code = 'openItem.void')
  EXECUTE FUNCTION north_star_internal.ledger_recognition_cost_void_guard();

-- 0198's post: the rows name the account the holding role took, and a void takes the
-- rows of its document before the books, in the order a run does (a run and a void
-- otherwise wait for each other until the database ends one). So does a credit note
-- with the rows of the invoice it names.
CREATE OR REPLACE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; rel jsonb; child jsonb;
  company uuid; facts jsonb; schedule jsonb; d platform.open_item_post_dispositions; account uuid;
  holding text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id); END IF;
  IF binding->>'bindingVersion' = 'openItem.void/v1' THEN
    PERFORM FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, binding#>>'{item,entityId}', item_id)
      ORDER BY s.schedule_id FOR UPDATE; END IF;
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
  IF facts ? 'credits' THEN
    PERFORM FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id)
        = (t, e, facts#>>'{credits,entityId}', (facts#>>'{credits,recordId}')::uuid)
      ORDER BY s.schedule_id FOR UPDATE; END IF;
  PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id);
  SELECT * INTO d FROM platform.open_item_post_dispositions x
    WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id,x.reason_code,x.grant_id)=(t,e,item->>'entityId',item_id,'openItem.issue',grant_key);
  IF facts ? 'credits' THEN
    PERFORM north_star_internal.ledger_recognition_record_credit(item, item_id, facts, d); RETURN; END IF;
  IF schedule IS NULL OR jsonb_array_length(schedule) = 0 OR d.entry_id IS NULL THEN RETURN; END IF;
  holding := item#>>'{posting,counterRole,recognition,holdingRoleId}';
  SELECT l.account_id INTO STRICT account FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,d.company_id,d.entry_id)
      AND l.role_id = coalesce(holding, 'northstar.ledger:role.deferred_revenue')
      AND l.side = CASE WHEN holding IS NULL THEN 'C' ELSE 'D' END;
  INSERT INTO platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, entity_id, record_id, line_id,
      role_id, currency_code, issue_entry_id, deferred_account_id, period_index, period_count, period_month,
      accounting_date, amount_minor, line_total_minor, invoice_net_minor, counterparty_id)
    SELECT t, e, d.company_id, item->>'entityId', item_id, (s->>'lineId')::uuid, s->>'roleId', d.currency_code, d.entry_id,
      account, (p->>'index')::integer, jsonb_array_length(s->'periods'), north_star_internal.ledger_civil_date(p->>'month'),
      north_star_internal.ledger_civil_date(p->>'date'), (p->>'amount')::bigint, (s->>'amount')::bigint,
      north_star_internal.ledger_recognition_net(facts), (facts->>'party')::uuid
    FROM jsonb_array_elements(schedule) s CROSS JOIN LATERAL jsonb_array_elements(s->'periods') p
    ORDER BY s->>'lineId', (p->>'index')::integer; END $$;

-- 3. What is left of one bill: every month of it not booked, whatever its day.
CREATE FUNCTION north_star_internal.ledger_recognition_rest(company uuid, currency text, bill uuid)
RETURNS TABLE (kind text, schedule_id uuid, record_id uuid, line_id uuid, period_index integer, accounting_date date,
  amount_minor bigint, deferred_account_id uuid, revenue_account_id uuid, sequence integer, credit_record_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT 'recognize', s.schedule_id, s.record_id, s.line_id, s.period_index, s.accounting_date, s.amount_minor,
    s.deferred_account_id, north_star_internal.ledger_recognition_account(company, s.role_id, currency), p.postings + 1, NULL::uuid
  FROM platform.ledger_recognition_schedule s
  CROSS JOIN LATERAL (SELECT count(*)::integer AS postings, coalesce(sum(x.effect), 0) AS state FROM platform.ledger_recognition_postings x
    WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (s.tenant_id, s.environment_id, s.schedule_id)) p
  WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code, s.record_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, currency, bill)
    AND north_star_internal.ledger_recognition_is_cost(s.role_id) AND p.state = 0 AND s.amount_minor > 0
    AND north_star_internal.ledger_recognition_void_day(s.tenant_id, s.environment_id, s.entity_id, s.record_id) IS NULL
  ORDER BY s.schedule_id $$;

-- What is due, without the months of a voided bill, whatever the void's day: 0198 lets
-- a month before the void's day stay due and undoes it later, which suits income. A
-- cost's void needs its months out of the books, so none may come in behind it, and
-- Close never waits for one.
ALTER FUNCTION north_star_internal.ledger_recognition_due(uuid,text,date) RENAME TO ledger_recognition_due_by_day;
CREATE FUNCTION north_star_internal.ledger_recognition_due(company uuid, currency text, day date)
RETURNS TABLE (kind text, schedule_id uuid, record_id uuid, line_id uuid, period_index integer, accounting_date date,
  amount_minor bigint, deferred_account_id uuid, revenue_account_id uuid, sequence integer, credit_record_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.kind, d.schedule_id, d.record_id, d.line_id, d.period_index, d.accounting_date, d.amount_minor,
    d.deferred_account_id, d.revenue_account_id, d.sequence, d.credit_record_id
  FROM north_star_internal.ledger_recognition_due_by_day(company, currency, day) WITH ORDINALITY d
  WHERE d.kind <> 'recognize' OR NOT EXISTS (SELECT FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.schedule_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), d.schedule_id)
      AND north_star_internal.ledger_recognition_is_cost(s.role_id)
      AND north_star_internal.ledger_recognition_void_day(s.tenant_id, s.environment_id, s.entity_id, s.record_id) IS NOT NULL)
  ORDER BY d.ordinality $$;

-- 0198's plan: a cost's legs are turned round, and `ends` plans the rest of one bill.
DROP FUNCTION north_star_internal.ledger_recognition_plan(uuid,text,date);
CREATE FUNCTION north_star_internal.ledger_recognition_plan(company uuid, currency text, day date, ends uuid DEFAULT NULL)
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
    INTO due_rows FROM (
      SELECT x.* FROM north_star_internal.ledger_recognition_due(company, currency, day) WITH ORDINALITY x WHERE ends IS NULL
      UNION ALL SELECT x.* FROM north_star_internal.ledger_recognition_rest(company, currency, ends) WITH ORDINALITY x WHERE ends IS NOT NULL) d;
  SELECT min(north_star_internal.ledger_civil_date(r->>'date')) INTO earlier FROM jsonb_array_elements(due_rows) r
    WHERE r->>'kind' = 'recognize'
      AND north_star_internal.ledger_civil_date(r->>'date') < make_date(extract(year FROM day)::integer, extract(month FROM day)::integer, 1)
      AND (period.closed_through IS NULL OR north_star_internal.ledger_civil_date(r->>'date') > period.closed_through);
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', x.account_id, 'roleId', a.kind_role_id,
      'side', x.side, 'amount', x.amount::text) ORDER BY x.side DESC, x.account_id), '[]')
    INTO legs FROM (
      SELECT y.account_id, y.side, sum(y.amount) AS amount FROM jsonb_array_elements(due_rows) r
      JOIN platform.ledger_recognition_schedule s ON (s.tenant_id,s.environment_id,s.schedule_id)=(t,e,(r->>'scheduleId')::uuid)
      CROSS JOIN LATERAL (SELECT (r->>'kind' IN ('recognize','reduce')) <> north_star_internal.ledger_recognition_is_cost(s.role_id) AS forward) f
      CROSS JOIN LATERAL (VALUES
        ((r->>'deferredAccountId')::uuid, CASE WHEN f.forward THEN 'D' ELSE 'C' END, (r->>'amount')::bigint),
        ((r->>'revenueAccountId')::uuid, CASE WHEN f.forward THEN 'C' ELSE 'D' END, (r->>'amount')::bigint))
        y(account_id, side, amount)
      WHERE y.amount > 0 GROUP BY 1, 2) x
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,x.account_id);
  plan := jsonb_build_object('company', company, 'currency', currency, 'date', to_char(day, 'YYYY-MM-DD'), 'rows', due_rows, 'legs', legs)
    || CASE WHEN ends IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('ends', ends) END;
  -- IDs and amounts only: labels never enter the digest; the review adds them.
  RETURN plan || jsonb_build_object('digest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex'),
    'earlierOpen', to_char(earlier, 'YYYY-MM-DD'), 'closedThrough', to_char(period.closed_through, 'YYYY-MM-DD')); END $$;

-- The number a bill was issued under, or NULL.
CREATE FUNCTION north_star_internal.ledger_recognition_bill_number(bill uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT n.number FROM platform.open_item_issued_numbers n WHERE (n.tenant_id, n.environment_id, n.record_id)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), bill) LIMIT 1 $$;

-- 0198's review. Only where costs are spread does it say more: `minorUnit`, `costs`
-- (the months this run books, each with its bill), `spreads` (the bills with months
-- left) and, of the latest run, the bill it ended.
DROP FUNCTION platform.ledger_recognition_review(uuid,uuid,bigint,text,date);
CREATE FUNCTION platform.ledger_recognition_review(company uuid, released uuid, pinned_fence bigint, currency text, through date,
  ends uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); plan jsonb;
  revision bigint; today date; chosen text := currency; day date := through; latest platform.ledger_recognition_runs;
  spread jsonb := '{}'; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  revision := north_star_internal.ledger_company_live(company, false);
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.recognition_run', 'northstar.ledger:capability.books')
     OR revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  today := north_star_internal.ledger_business_day(company, clock_timestamp());
  IF ends IS NOT NULL THEN
    day := today;
    SELECT min(s.currency_code) INTO chosen FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.record_id) = (t, e, company, ends)
        AND north_star_internal.ledger_recognition_is_cost(s.role_id);
    IF chosen IS NULL THEN RAISE EXCEPTION 'recognition.costEndUnavailable'; END IF; END IF;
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
  plan := north_star_internal.ledger_recognition_plan(company, chosen, day, ends);
  SELECT * INTO latest FROM platform.ledger_recognition_runs r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.action) = (t, e, company, 'run')
      AND NOT EXISTS (SELECT FROM platform.ledger_recognition_runs v
        WHERE (v.tenant_id, v.environment_id, v.company_id, v.reverses_run_id) = (r.tenant_id, r.environment_id, r.company_id, r.run_id))
    ORDER BY r.run_number DESC LIMIT 1;
  IF EXISTS (SELECT FROM platform.ledger_recognition_schedule s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
      AND north_star_internal.ledger_recognition_is_cost(s.role_id)) THEN
    spread := jsonb_build_object(
      'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = chosen),
      'costs', (SELECT coalesce(jsonb_agg(jsonb_build_object('number', north_star_internal.ledger_recognition_bill_number(s.record_id),
          'month', to_char(s.period_month, 'YYYY-MM'), 'period', s.period_index, 'of', s.period_count, 'amount', r->>'amount')
          ORDER BY north_star_internal.ledger_recognition_bill_number(s.record_id), s.record_id, s.period_index, s.line_id), '[]')
        FROM jsonb_array_elements(plan->'rows') r
        JOIN platform.ledger_recognition_schedule s ON (s.tenant_id, s.environment_id, s.schedule_id) = (t, e, (r->>'scheduleId')::uuid)
        WHERE north_star_internal.ledger_recognition_is_cost(s.role_id)),
      'spreads', (SELECT coalesce(jsonb_agg(jsonb_build_object('recordId', b.record_id, 'currency', b.currency_code,
          'number', north_star_internal.ledger_recognition_bill_number(b.record_id), 'months', b.months, 'last', b.last,
          'minorUnit', b.minor_unit, 'amount', b.amount::text) ORDER BY b.last, b.record_id), '[]')
        FROM (SELECT s.record_id, s.entity_id, s.currency_code, c.minor_unit, count(DISTINCT s.period_month) AS months,
            to_char(max(s.period_month), 'YYYY-MM') AS last, sum(s.amount_minor)::bigint AS amount
          FROM platform.ledger_recognition_schedule s JOIN platform.ledger_currencies c USING (currency_code)
          WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) AND s.amount_minor > 0
            AND north_star_internal.ledger_recognition_is_cost(s.role_id)
            AND north_star_internal.ledger_recognition_void_day(t, e, s.entity_id, s.record_id) IS NULL
            AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
              WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (t, e, s.schedule_id)), 0) = 0
          GROUP BY s.record_id, s.entity_id, s.currency_code, c.minor_unit) b)); END IF;
  RETURN plan || spread || jsonb_build_object('revision', revision, 'today', to_char(today, 'YYYY-MM-DD'),
    'latestRun', CASE WHEN latest.run_id IS NULL THEN NULL ELSE jsonb_build_object('runId', latest.run_id,
      'date', to_char(latest.run_date, 'YYYY-MM-DD'), 'currency', latest.currency_code,
      'ended', (SELECT north_star_internal.ledger_recognition_bill_number(s.record_id) FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.record_id) = (t, e, company, latest.ends_record_id) LIMIT 1),
      'legs', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'side', l.side,
        'amount', l.amount::text) ORDER BY l.line_number), '[]') FROM platform.ledger_lines l
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, latest.entry_id))) END,
    'legs', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('code', a.account_code,
      'label', a.label) ORDER BY n), '[]') FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(l->>'accountId')::uuid))); END $$;

REVOKE ALL ON FUNCTION platform.ledger_recognition_review(uuid,uuid,bigint,text,date,uuid) FROM PUBLIC, north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.ledger_recognition_review(uuid,uuid,bigint,text,date,uuid) TO north_star_runtime;

-- 0198's run. Input may also name `ends`, the bill whose rest is booked today.
CREATE OR REPLACE FUNCTION platform.ledger_apply_recognition_run(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; currency text; invocation uuid; locked text; stored bigint;
  plan jsonb; run uuid := gen_random_uuid(); entry uuid; map_version bigint; ends uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'currency' - 'digest' - 'ends' <> '{}'
     OR (args ? 'ends' AND coalesce(args->>'ends', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(args->'currency') IS DISTINCT FROM 'string'
     OR coalesce(args->>'currency', '') !~ '^[A-Z]{3}$'
     OR jsonb_typeof(args->'digest') IS DISTINCT FROM 'string' OR coalesce(args->>'digest', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  currency := args->>'currency';
  ends := (args->>'ends')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_recognition_run',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.recognition_run') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.futureDate'; END IF;
  -- The rest is booked on the day it is confirmed, never on a day of choice.
  IF ends IS NOT NULL AND day <> north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  -- Serialize runs, credit records and reversals of this company and
  -- currency: every row, in key order, before the due set is read again.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
    ORDER BY s.schedule_id FOR UPDATE;
  plan := north_star_internal.ledger_recognition_plan(company, currency, day, ends);
  IF plan->>'digest' IS DISTINCT FROM args->>'digest' THEN RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  IF jsonb_array_length(plan->'rows') = 0 THEN RAISE EXCEPTION 'recognition.nothingDue'; END IF;
  IF plan->>'earlierOpen' IS NOT NULL THEN RAISE EXCEPTION 'recognition.earlierPeriodOpen: %', plan->>'earlierOpen'; END IF;
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  entry := north_star_internal.ledger_write_entry(released, company, 'recognition',
    jsonb_build_object('instant', north_star_internal.ledger_recognition_instant(company, day)), currency,
    (SELECT jsonb_agg(jsonb_build_object('accountId', l->>'accountId', 'roleId', l->>'roleId', 'qualifier', NULL,
       'side', l->>'side', 'amount', l->>'amount') ORDER BY n) FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)),
    jsonb_build_object('sourceTypeId', 'northstar.ledger:source.recognition_run', 'recordId', run,
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(plan->'legs') l
          WHERE north_star_internal.ledger_recognition_is_cost(l->>'roleId'))
        THEN 'northstar.ledger:rule.recognition_by_months' ELSE 'northstar.ledger:rule.recognition_by_days' END,
      'ruleVersion', 1, 'mapVersion', map_version, 'recognizedThrough', to_char(day, 'YYYY-MM-DD'),
      'reasonCode', CASE WHEN ends IS NULL THEN 'recognition.run' ELSE 'recognition.end' END), NULL);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, confirmed_digest, principal_id, invocation_id, ends_record_id)
    VALUES (t, e, company, run, currency, 'run', day, entry, plan->>'digest',
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation, ends);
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

REVOKE ALL ON FUNCTION north_star_internal.ledger_recognition_is_cost(text),
  north_star_internal.ledger_recognition_money(bigint,text),
  north_star_internal.ledger_recognition_equal_months(bigint,date,integer,date),
  north_star_internal.ledger_recognition_lines(jsonb,jsonb),
  north_star_internal.ledger_recognition_income_lines(jsonb,jsonb),
  north_star_internal.ledger_recognition_cost_void_guard(),
  north_star_internal.ledger_recognition_rest(uuid,text,uuid),
  north_star_internal.ledger_recognition_plan(uuid,text,date,uuid),
  north_star_internal.ledger_recognition_due(uuid,text,date),
  north_star_internal.ledger_recognition_due_by_day(uuid,text,date),
  north_star_internal.ledger_recognition_bill_number(uuid)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- SIGNIN-KINDS-1: posting rules stand on the ready forms, so a set may carry one. The
-- spreading of costs stands on no form: closed, whatever was opened (0293's text and one line).
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
$$;
