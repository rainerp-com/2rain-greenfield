-- CASH-BASIS-1: income and costs by when they were paid, read out of the books as they are. Two functions a report
-- may ask, and the ones they share. They only read: nothing posts, and no table, role, permission or table grant is
-- new. Both ask the gate of the statements first, as ledger_source_lines (0387) does.
--
-- What is settled is followed back to the lines of the paper it settles. A paper's lines are those of its own
-- entry without the line that is owed. How much of them has counted follows from the total settled so far, by
-- one rule in whole cents (ledger_cash_share), and a settlement counts what is counted after it less before it.
-- Every amount is credit less debit: money in and income are above zero, money out and costs below.

-- 1. What of `upto` (the sum of the lines of a paper up to one of them) has counted, once `settled` of `total`
--    is settled: rounded half away from zero, in whole cents. A line is this up to it less this before it, so
--    the lines add up to what is settled, always, and each is itself when all is settled.
CREATE FUNCTION north_star_internal.ledger_cash_share(upto numeric, settled numeric, total numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT sign(upto * settled) * div(2 * abs(upto * settled) + total, 2 * total)
$$;

-- 2. Every settlement of the company: which paper gave, which one took, how much, on which day, and on which day
--    it was undone. The day is the company's day of the act, found where "Open accounts" finds it: in the change
--    document that names the application. Money posted on that same day counts from the day written on it. It is
--    never before the day of either paper, and an undo never before its settlement. `counts` is no where a paper
--    was not in the books yet when it was settled: what was carried in later is only what was left of it.
--    It is no as well where the paper that gave writes off what a customer never pays (0402, write-off.ts): that
--    income was never counted, so neither it nor its loss is told. Both stay open here, one against the other,
--    until the write-off is taken back; then a payment counts like any other.
CREATE TYPE north_star_internal.ledger_cash_settlement AS (application uuid, source_type text, source uuid, target_type text, target uuid,
  amount numeric, counts boolean, day date, at timestamptz, undone date, undone_at timestamptz);
CREATE FUNCTION north_star_internal.ledger_cash_settled(company uuid, released uuid) RETURNS SETOF north_star_internal.ledger_cash_settlement
LANGUAGE plpgsql STABLE ROWS 100000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; uses jsonb; one jsonb; names jsonb; types text[]; found text := ''; BEGIN
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT coalesce(jsonb_agg(u.one), '[]') INTO uses FROM (SELECT jsonb_build_object('application', b->'application',
      'source', b#>'{source,entityId}', 'target', b#>'{target,entityId}',
      'writesOff', coalesce(bool_or((b#>>'{source,direction}', b#>>'{source,side}') = ('receivable', 'credit') AND NOT b->'source' ? 'credits'
        AND b#>'{source,posting,counterRole,allowedRoleIds}' ? 'northstar.ledger:role.other_expense'), false)) AS one
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op
    CROSS JOIN LATERAL jsonb_path_query(op->'openItem',
      '$.** ? (exists(@.application.entityId) && exists(@.source.entityId) && exists(@.target.entityId))') b
    WHERE op ? 'openItem' GROUP BY b->'application', b#>'{source,entityId}', b#>'{target,entityId}') u;
  SELECT array_agg(DISTINCT v) INTO types FROM jsonb_array_elements(uses) u CROSS JOIN LATERAL (VALUES (u->>'source'), (u->>'target')) x(v);
  FOR one IN SELECT u FROM jsonb_array_elements(uses) u LOOP
    names := north_star_internal.open_item_credit_names(storage, one#>>'{application,entityId}');
    found := found || CASE WHEN found = '' THEN '' ELSE ' UNION ALL ' END || format(
      'SELECT record_id, %L::text AS source_type, %I AS source, %L::text AS target_type, %I AS target, %I::numeric AS amount, archived_at, %L::boolean AS writes_off'
      ' FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND legal_entity_id = $3',
      one->>'source', names#>>ARRAY['at', one#>>'{application,sourceRelationId}'],
      one->>'target', names#>>ARRAY['at', one#>>'{application,targetRelationId}'],
      names#>>ARRAY['at', one#>>'{application,amountFieldId}'], one->>'writesOff', names->>'table'); END LOOP;
  IF found = '' THEN RETURN; END IF;
  RETURN QUERY EXECUTE format($q$
    WITH uses AS MATERIALIZED (%s),
    told AS MATERIALIZED (SELECT named.id::uuid AS id, min(d.recorded_at) AS at
      FROM platform.trust_business_change_documents d JOIN platform.trust_domain_events v
        ON (v.tenant_id, v.environment_id, v.domain_event_id) = (d.tenant_id, d.environment_id, d.domain_event_id)
      CROSS JOIN LATERAL jsonb_array_elements_text(v.payload#>'{applications,value}') named(id)
      WHERE (d.tenant_id, d.environment_id) = ($1, $2) AND d.record_type = ANY ($4) AND d.invocation_outcome = 'SUCCEEDED'
        AND v.payload#>>'{legalEntityId,value}' = $3::text AND jsonb_typeof(v.payload#>'{applications,value}') = 'array' GROUP BY 1),
    paid AS MATERIALIZED (SELECT DISTINCT l.entry_id FROM platform.ledger_accounts a JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, account_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id) = ($1, $2, $3)
        AND a.kind_role_id IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds')),
    papers AS MATERIALIZED (SELECT x.source_type_id AS type, x.record_id AS id, x.accounting_date AS day, x.currency_code, x.recorded_at,
        x.reason_code = 'openItem.carryIn' AS carried, p.entry_id IS NOT NULL AS money
      FROM platform.ledger_entries x LEFT JOIN paid p USING (entry_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = ($1, $2, $3) AND x.reason_code IN ('openItem.issue', 'openItem.carryIn')),
    -- The company's calendar, once for each time it changed (business_calendar_at, 0073): a day is asked of it here
    -- for all the moments together, and says what ledger_business_day says of each.
    zones AS MATERIALIZED (SELECT f.since, lead(f.since) OVER (ORDER BY f.since) AS until, z.time_zone,
        make_interval(secs => extract(epoch FROM z.business_day_boundary)::double precision) AS early
      FROM (SELECT DISTINCT v.effective_from AS since FROM platform.business_calendars c JOIN platform.business_calendar_versions v USING (tenant_id, calendar_id)
        WHERE c.tenant_id = $1) f CROSS JOIN LATERAL north_star_internal.business_calendar_at($1, $2, $3, f.since) z),
    dated AS MATERIALIZED (SELECT u.record_id, u.source_type, u.source, u.target_type, u.target, u.archived_at, told.at,
        u.amount * 10::numeric ^ c.minor_unit AS minor, NOT u.writes_off AND s.id IS NOT NULL AND g.id IS NOT NULL
          AND NOT (s.carried AND told.at < s.recorded_at) AND NOT (g.carried AND told.at < g.recorded_at) IS TRUE AS counts,
        greatest(s.day, g.day) AS papers_day,
        -- The money itself, or the later of two papers without any.
        CASE WHEN s.money AND NOT g.money THEN s.recorded_at WHEN g.money AND NOT s.money THEN g.recorded_at
          ELSE greatest(s.recorded_at, g.recorded_at) END AS posted
      FROM uses u LEFT JOIN told ON told.id = u.record_id
      LEFT JOIN papers s ON (s.type, s.id) = (u.source_type, u.source) LEFT JOIN papers g ON (g.type, g.id) = (u.target_type, u.target)
      JOIN platform.ledger_currencies c ON c.currency_code = coalesce(s.currency_code, g.currency_code)
      WHERE s.id IS NOT NULL OR g.id IS NOT NULL),
    pressed AS (SELECT d.*, (d.at AT TIME ZONE p.time_zone - p.early)::date AS act, (d.posted AT TIME ZONE b.time_zone - b.early)::date AS entered,
        (d.archived_at AT TIME ZONE a.time_zone - a.early)::date AS archived
      FROM dated d LEFT JOIN zones p ON d.at >= p.since AND (p.until IS NULL OR d.at < p.until)
      LEFT JOIN zones b ON d.posted >= b.since AND (b.until IS NULL OR d.posted < b.until)
      LEFT JOIN zones a ON d.archived_at >= a.since AND (a.until IS NULL OR d.archived_at < a.until)),
    -- A settlement whose act nobody finds has no day; no figure is told then.
    known AS (SELECT d.*, CASE WHEN d.act IS NOT NULL THEN CASE WHEN d.entered = d.act THEN d.papers_day ELSE greatest(d.act, d.papers_day) END END AS day FROM pressed d)
    SELECT k.record_id, k.source_type, k.source, k.target_type, k.target, k.minor, k.counts, k.day, k.at,
        CASE WHEN k.archived_at IS NOT NULL AND k.day IS NOT NULL THEN greatest(k.day, k.archived) END, k.archived_at FROM known k$q$, found)
    USING t, e, company, types; END $$;

-- 3. Every line of the entries of a period, and of the entries of `papers` before it, without the lines on money accounts, and what it is when money is what
--    counts. `way` is how it counts: `paper` by what is settled of it; `owed` is the part of a payment that waits for
--    a paper; `day` is money on its own day; `books` counts on the day of the books, without money; `mixed` is money
--    nobody can sort; `left` is told by none of these, because it counted or will count another way.
--    EVERY WAY AN ENTRY IS POSTED HAS ITS ANSWER HERE, by its reason and, where a person decides what the entry is,
--    by its lines; when-paid-ways.test.ts reads the reasons out of the database and fails on one it does not know.
--    From `moved_on` until `moved_back` a part of a bill's cost is a part of the cost of goods (0261).
CREATE FUNCTION north_star_internal.ledger_cash_parts(company uuid, released uuid, asked text, papers uuid[], since_day date, through_day date)
RETURNS TABLE (entry uuid, line text, base integer, place bigint, way text, what text, booked boolean, issues boolean, day date, currency text,
  type text, record uuid, account uuid, role text, members jsonb, amount numeric, owed numeric, moved_on date, moved_back date)
LANGUAGE sql STABLE ROWS 200000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
  WITH scope AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  -- The papers that hold money for later: a deposit of a customer, money paid ahead to a supplier.
  held AS MATERIALIZED (SELECT DISTINCT i->>'entityId' AS type
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op CROSS JOIN LATERAL (SELECT op#>'{openItem,issue,item}' AS i) x
    WHERE op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' AND jsonb_array_length(i#>'{posting,counterRole,allowedRoleIds}') = 1
      AND (i#>>'{posting,counterRole,allowedRoleIds,0}' = 'northstar.ledger:role.other_current_liability'
        OR ((i->>'direction', i->>'side') = ('payable', 'debit') AND NOT i ? 'lines' AND i#>>'{posting,counterRole,allowedRoleIds,0}' IN
          ('northstar.ledger:role.supplier_prepayments', 'northstar.ledger:role.prepaid_expense', 'northstar.ledger:role.other_current_asset')))),
  clearing AS MATERIALIZED (SELECT s.clearing_account AS id FROM platform.stock_accounting_companies s, scope
    WHERE (s.tenant_id, s.environment_id, s.company_id) = (scope.t, scope.e, company)),
  -- A line that waits to be spread over months counts, once it is paid, on the account its plan names: the one of the
  -- bill line, else the one its first month went to, else the one its months would go to today. Where that is not one
  -- account, only the kind is told.
  plans AS MATERIALIZED (SELECT DISTINCT ON (s.entity_id, s.record_id, s.deferred_account_id, s.line_id) s.entity_id AS type, s.record_id AS record,
      s.deferred_account_id AS waits, s.line_id, s.line_total_minor AS amount, s.marks, s.role_id AS role,
      coalesce(s.account_id, (SELECT p.revenue_account_id FROM platform.ledger_recognition_schedule z
          JOIN platform.ledger_recognition_postings p USING (tenant_id, environment_id, company_id, schedule_id)
          WHERE (z.tenant_id, z.environment_id, z.company_id, z.entity_id, z.record_id, z.line_id) = (scope.t, scope.e, company, s.entity_id, s.record_id, s.line_id)
          ORDER BY z.period_index, p.sequence LIMIT 1),
        -- The account its months will go to, as ledger_recognition_account (0294) finds it, which would refuse.
        (SELECT b.account_id FROM platform.ledger_account_bindings b WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) =
          (scope.t, scope.e, company, s.role_id) AND b.qualifier IS NULL AND coalesce(b.currency_code, s.currency_code) = s.currency_code
          ORDER BY b.currency_code NULLS LAST LIMIT 1),
        (SELECT min(a.account_id::text)::uuid FROM platform.ledger_accounts a
          WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (scope.t, scope.e, company, s.role_id) AND a.active HAVING count(*) = 1)) AS account
    FROM platform.ledger_recognition_schedule s, scope WHERE (s.tenant_id, s.environment_id, s.company_id) = (scope.t, scope.e, company)
    ORDER BY 1, 2, 3, 4),
  -- Where goods count when they are sold or used, a part of a bill that went into the cost of goods is a purchase.
  added AS MATERIALIZED (SELECT a.addition_id, a.source_entry_id AS entry, a.source_line_number AS line, a.amount_minor AS amount, a.accounting_date AS moved_on,
      (SELECT u.accounting_date FROM platform.stock_cost_additions u
        WHERE (u.tenant_id, u.environment_id, u.company_id, u.undoes) = (a.tenant_id, a.environment_id, a.company_id, a.addition_id) LIMIT 1) AS moved_back
    FROM platform.stock_cost_additions a, scope WHERE asked = 'sold' AND (a.tenant_id, a.environment_id, a.company_id) = (scope.t, scope.e, company)
      AND a.undoes IS NULL AND a.split IN ('value', 'quantity', 'typed')),
  wanted AS MATERIALIZED (SELECT x.* FROM scope JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (scope.t, scope.e, company)
      WHERE x.accounting_date BETWEEN since_day AND through_day
    UNION ALL SELECT x.* FROM scope JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id) = (scope.t, scope.e, company)
      JOIN (SELECT DISTINCT unnest(papers) AS id) p ON p.id = x.record_id WHERE x.accounting_date < since_day AND x.accounting_date <= through_day),
  lines AS MATERIALIZED (SELECT x.entry_id, coalesce(x.reason_code, '') AS reason, x.accounting_date, x.currency_code, x.source_type_id, x.record_id, l.line_number,
      l.account_id, a.kind_role_id, split_part(a.kind_role_id, ':role.', 2) AS kind, r.role_class IN ('income', 'expense') AS profit, r.role_class, l.dimension_set_id,
      CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END::numeric AS amount, l.account_id = (SELECT id FROM clearing) IS TRUE AS clears
    FROM wanted x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
    JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
    JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id),
  -- What an entry holds beside a line: said of each of its lines at once, so that no line looks for its entry again.
  whole AS MATERIALIZED (SELECT l.*, bool_or(l.kind IN ('cash', 'undeposited_funds')) OVER one AS money,
      sum(-l.amount) FILTER (WHERE l.kind IN ('cash', 'undeposited_funds')) OVER one AS cash,
      sum(l.amount) FILTER (WHERE l.kind IN ('receivable', 'payable')) OVER one AS owed,
      bool_or(l.kind = 'inventory_asset' OR l.clears) OVER one AS on_stock,
      bool_or(NOT l.profit AND l.kind <> 'inventory_asset' AND NOT l.clears) OVER one AS others,
      -- Where the lines that wait are exactly the opposite of the profit lines beside them, all of it counts later.
      -- Where they are not, each line counts by itself, so that nothing counts never, or twice.
      bool_or(l.waits) OVER one AND sum(l.amount) FILTER (WHERE l.profit OR l.waits) OVER one = 0 AS even,
      bool_or(l.kind = 'opening_balance') OVER one AS before
    -- What waits for its money: costs owed, income of later months and prepaid costs; and where goods count when they
    -- are paid for, stock and the account goods wait on. Another debt is no such place: what is written against it
    -- counts on the day it is written, once, and paying it is no cost.
    FROM (SELECT l.*, CASE WHEN l.clears OR l.kind = 'inventory_asset' THEN asked = 'paid'
        ELSE l.kind IN ('accrued_liability', 'deferred_revenue', 'prepaid_expense') END AS waits FROM lines l) l
    WINDOW one AS (PARTITION BY l.entry_id)),
  -- A bill line that is spread shares its account with lines that are not: what the plans leave of it is a line too.
  spread AS (SELECT m.type, m.record, m.waits, m.line_id, m.amount, m.marks, m.role, m.account, NULL::numeric AS besides FROM plans m
    UNION ALL SELECT m.type, m.record, m.waits, NULL, NULL, NULL, NULL, NULL, sum(m.amount) FROM plans m GROUP BY 1, 2, 3),
  split AS (SELECT l.*, l.line_number || coalesce('/' || m.line_id, '') || coalesce('/' || c.part, '') AS part,
      m.line_id IS NOT NULL AS spread, coalesce(m.role, l.kind_role_id) AS role, CASE WHEN m.line_id IS NULL THEN l.account_id ELSE m.account END AS counts_on, m.marks,
      coalesce(c.amount, m.amount, abs(l.amount) - coalesce(m.besides, 0)) * sign(l.amount) AS worth, c.moved_on, c.moved_back,
      l.reason IN ('openItem.issue', 'openItem.carryIn', 'openItem.void', 'openItem.carryInVoid') AND l.owed IS NOT NULL AS paper,
      l.reason IN ('openItem.issue', 'openItem.carryIn') AS issues,
      -- Goods: the accounts of stock and of what it cost, whatever entry holds them; all the stock engine posts; and
      -- an entry by hand between the stock account and a cost.
      l.clears OR l.kind IN ('inventory_asset', 'cost_of_sales', 'purchase_price_variance', 'stock_differences') OR l.reason LIKE 'stock.%'
        OR (l.profit AND l.on_stock AND NOT l.others) AS stock
    FROM whole l
    LEFT JOIN spread m ON (m.type, m.record, m.waits) = (l.source_type_id, l.record_id, l.account_id) AND l.reason IN ('openItem.issue', 'openItem.void')
    LEFT JOIN LATERAL (SELECT a.addition_id::text AS part, a.amount, a.moved_on, a.moved_back FROM added a WHERE (a.entry, a.line) = (l.entry_id, l.line_number)
      UNION ALL SELECT '0', abs(l.amount) - sum(a.amount), NULL, NULL FROM added a WHERE (a.entry, a.line) = (l.entry_id, l.line_number) HAVING count(*) > 0) c ON true
    WHERE l.kind NOT IN ('cash', 'undeposited_funds') AND NOT (l.kind IN ('receivable', 'payable') AND NOT l.money)
      AND abs(l.amount) IS DISTINCT FROM m.besides),
  -- What a bill says a price difference cost is a cost of its own day where goods count when sold or used, as in
  -- the books; what is paid for it later is then no cost. Both stand here.
  twice AS (SELECT s.*, x.again FROM split s CROSS JOIN LATERAL (VALUES (false), (true)) x(again)
    WHERE NOT x.again OR (asked = 'sold' AND s.paper AND s.stock AND s.profit)),
  named AS (SELECT s.*, CASE
      WHEN s.kind IN ('receivable', 'payable') THEN 'unmatched'
      WHEN s.kind = 'opening_balance' THEN 'before'
      WHEN s.kind IN ('tax_payable', 'tax_recoverable') THEN 'tax'
      WHEN s.paper AND EXISTS (SELECT FROM held WHERE held.type = s.source_type_id) OR s.kind IN ('customer_deposits', 'supplier_prepayments') THEN 'held'
      WHEN s.stock THEN CASE WHEN asked = 'paid' OR (s.profit AND (s.again OR NOT s.paper)) THEN 'goods' ELSE 'stock' END
      WHEN s.spread THEN CASE WHEN north_star_internal.ledger_recognition_is_cost(s.role) THEN 'cost' ELSE 'income' END
      WHEN s.role_class = 'income' THEN 'income' WHEN s.role_class = 'expense' THEN 'cost'
      WHEN s.kind = 'accrued_liability' THEN 'earlier' WHEN s.kind IN ('prepaid_expense', 'deferred_revenue') THEN 'ahead'
      ELSE 'apart' END AS what FROM twice s),
  -- What money without a paper was for: known where its other lines stand on one side, or are all of one sort.
  sorts AS (SELECT n.*, CASE WHEN n.what IN ('income', 'cost', 'goods', 'earlier', 'ahead') THEN 'profit' ELSE n.what END AS sort FROM named n),
  told AS (SELECT n.*, n.money AND n.owed IS NULL AND n.reason <> 'fixedAsset.disposal' AND min(n.worth) OVER one < 0 AND max(n.worth) OVER one > 0
      AND min(n.sort) OVER one <> max(n.sort) OVER one AS mixed FROM sorts n WINDOW one AS (PARTITION BY n.entry_id))
  SELECT n.entry_id, n.part || CASE WHEN n.again THEN '+' ELSE '' END, n.line_number,
    row_number() OVER (PARTITION BY n.entry_id, n.again ORDER BY n.line_number, n.part), CASE
      WHEN n.again THEN 'books'
      WHEN n.reason LIKE 'recognition.%' THEN 'left'
      -- A fixed asset that is sold: the money is for the asset, and what is won or lost on it is written without money.
      WHEN n.money AND n.reason = 'fixedAsset.disposal' THEN CASE WHEN n.kind = 'fixed_asset' THEN 'day' WHEN n.profit THEN 'books' ELSE 'left' END
      WHEN n.money AND n.what = 'unmatched' THEN 'owed'
      WHEN n.money THEN CASE WHEN n.mixed THEN 'mixed' ELSE 'day' END
      WHEN n.paper THEN 'paper'
      -- When sold or used, the part of a bill that went into goods is taken off that bill's own line instead.
      WHEN asked = 'sold' AND n.reason IN ('stock.costAdded', 'stock.costUndone') AND n.kind NOT IN ('cost_of_sales', 'purchase_price_variance', 'stock_differences') THEN 'left'
      -- Goods that count when they are paid for: what the books say of them later is left out.
      WHEN n.even AND n.stock AND asked = 'paid' THEN 'left'
      -- What was there before these books was paid before them.
      WHEN n.profit OR (n.waits AND NOT n.even AND NOT n.before) THEN 'books' ELSE 'left' END,
    CASE WHEN n.reason LIKE 'recognition.%' OR n.paper OR (n.money AND n.reason <> 'fixedAsset.disposal') OR NOT n.profit THEN n.what
      -- What finished goods took over from costs of the record they were made on: it counted there, and counts again
      -- with the goods when they are sold.
      WHEN asked = 'sold' AND n.reason IN ('stock.finished', 'stock.finishUndone') AND n.kind NOT IN ('cost_of_sales', 'purchase_price_variance', 'stock_differences') THEN 'moved'
      WHEN n.stock AND (asked = 'paid' OR NOT n.even) THEN n.what WHEN n.even THEN 'by_hand' ELSE 'hand' END,
    n.profit AND NOT n.again, n.issues, n.accounting_date, n.currency_code, n.source_type_id, n.record_id, n.counts_on, n.role,
    coalesce(n.marks, d.members), CASE WHEN n.money AND n.reason = 'fixedAsset.disposal' AND n.kind = 'fixed_asset' THEN n.cash ELSE n.worth END, n.owed, n.moved_on, n.moved_back
  FROM told n CROSS JOIN scope LEFT JOIN platform.ledger_dimension_sets d ON (d.tenant_id, d.environment_id, d.company_id, d.set_id) = (scope.t, scope.e, company, n.dimension_set_id)
$$;

-- 4. What each paper says is settled of it, and what was owed on it, in whole cents: a second word on every
--    settlement. `applied` is empty for a kind of paper the design does not know any more.
CREATE FUNCTION north_star_internal.ledger_cash_papers(company uuid, released uuid)
RETURNS TABLE (type text, record uuid, side text, currency text, owed numeric, applied numeric, day date)
LANGUAGE plpgsql STABLE ROWS 50000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; item jsonb; names jsonb; every text := ''; BEGIN
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR item IN SELECT DISTINCT ON (i->>'entityId') i FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op
      CROSS JOIN LATERAL jsonb_path_query(op->'openItem', '$.** ? (exists(@.appliedFieldId) && exists(@.entityId))') i
      WHERE op ? 'openItem' ORDER BY i->>'entityId' LOOP
    names := north_star_internal.open_item_credit_names(storage, item->>'entityId');
    every := every || format(' UNION ALL SELECT %L::text, record_id, coalesce(%I, 0)::numeric FROM north_star_module.%I'
      ' WHERE tenant_id = $1 AND environment_id = $2 AND legal_entity_id = $3', item->>'entityId',
      names#>>ARRAY['at', item->>'appliedFieldId'], names->>'table'); END LOOP;
  RETURN QUERY EXECUTE format($q$WITH stored AS MATERIALIZED (SELECT NULL::text AS type, NULL::uuid AS id, NULL::numeric AS applied WHERE false %s)
    SELECT x.source_type_id, x.record_id, split_part(a.kind_role_id, ':role.', 2), x.currency_code,
        sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::numeric, min(i.applied) * 10::numeric ^ min(c.minor_unit), min(x.accounting_date)
      FROM platform.ledger_accounts a JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id, currency_code) JOIN platform.ledger_currencies c USING (currency_code)
      LEFT JOIN stored i ON (i.type, i.id) = (x.source_type_id, x.record_id)
      WHERE (a.tenant_id, a.environment_id, a.company_id) = ($1, $2, $3) AND x.reason_code IN ('openItem.issue', 'openItem.carryIn')
        AND a.kind_role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable') GROUP BY 1, 2, 3, 4$q$, every) USING t, e, company; END $$;

-- No figure is told while a settlement cannot be followed: it would be a smaller one. Each paper's own "applied" is
-- the sum of its settlements, each of them has its day, what counts of them is never more than was owed, a line that
-- is spread over months is in its entry, and the design still knows every kind of paper in the books. This is
-- asked of what the two functions below have read already; 0, or the refusal.
CREATE FUNCTION north_star_internal.ledger_cash_sound(company uuid, lost bigint) RETURNS numeric
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF lost > 0 OR EXISTS (SELECT FROM platform.ledger_recognition_schedule s WHERE (s.tenant_id, s.environment_id, s.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND s.period_index = 1
      AND (SELECT count(*) FROM platform.ledger_lines l WHERE (l.tenant_id, l.environment_id, l.entry_id, l.account_id) =
        (s.tenant_id, s.environment_id, s.issue_entry_id, s.deferred_account_id)) <> 1) THEN
    RAISE EXCEPTION 'ledger.settlementsUnknown'; END IF;
  RETURN 0; END $$;

-- 5. The types of these a person may read in this company, as ledger_source_lines finds them (0387).
CREATE FUNCTION north_star_internal.ledger_cash_seen(company uuid, released uuid, types text[]) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(r.type_id), '{}') FROM (SELECT q->>'sourceEntityId' AS type_id
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
      AND q#>>'{legalEntityScope,cardinality}' = 'exactlyOne' AND q#>>'{filter,kind}' = 'booleanPredicate' AND q#>>'{filter,value}' = 'true'
      AND q->>'sourceEntityId' = ANY (types)
    GROUP BY 1 HAVING count(*) = 1 AND bool_and(north_star_internal.ledger_may(company, q->>'permissionId', q->>'sourceEntityId'))) r
$$;

-- 6. The rows, for the two below, over the settlements they read. It asks no gate; nobody but they may ask it.
CREATE FUNCTION north_star_internal.ledger_cash_rows(company uuid, released uuid, goods text, since_day date, through_day date,
  told north_star_internal.ledger_cash_settlement[], checks boolean)
RETURNS TABLE (row_id text, entry text, day date, code text, account text, kind text, class text, currency text, amount numeric,
  what text, counts text, from_type text, from_record uuid, by_type text, by_record uuid, job_type text, job_record uuid)
LANGUAGE plpgsql STABLE ROWS 20000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); seen text[]; BEGIN
  SELECT north_star_internal.ledger_cash_seen(company, released, array_agg(x.type)) INTO seen FROM (
    SELECT DISTINCT x.source_type_id FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
      AND x.source_type_id IS NOT NULL
    UNION SELECT m->>'entityId' FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)) x(type);
  RETURN QUERY
    WITH uses AS MATERIALIZED (SELECT * FROM unnest(told)),
    settled AS MATERIALIZED (SELECT * FROM uses s WHERE s.counts AND s.day IS NOT NULL),
    lost AS (SELECT count(*) AS lost FROM (SELECT * FROM north_star_internal.ledger_cash_papers(company, released) WHERE checks) p
      LEFT JOIN (SELECT v.type, v.record, sum(s.amount) FILTER (WHERE s.undone_at IS NULL) AS amount, sum(s.amount) FILTER (WHERE s.undone_at IS NULL AND s.counts) AS counted,
          bool_or(s.day IS NULL) AS lost FROM uses s CROSS JOIN LATERAL (VALUES (s.source_type, s.source), (s.target_type, s.target)) v(type, record) WHERE checks GROUP BY 1, 2) s
        ON (s.type, s.record) = (p.type, p.record)
      WHERE p.applied IS NULL OR s.lost OR p.applied <> coalesce(s.amount, 0) OR coalesce(s.counted, 0) NOT BETWEEN 0 AND abs(p.owed) OR (p.owed = 0 AND s.record IS NOT NULL)),
    -- Only the papers that something happened to in the period, or a part of whose cost moved in it.
    moving AS MATERIALIZED (SELECT DISTINCT v.type, v.record FROM settled s CROSS JOIN LATERAL (VALUES (s.source_type, s.source), (s.target_type, s.target)) v(type, record)
        WHERE s.day BETWEEN since_day AND through_day OR s.undone BETWEEN since_day AND through_day
      UNION SELECT a.source_entity_id, a.source_record_id FROM platform.stock_cost_additions a
        WHERE goods = 'sold' AND (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.accounting_date BETWEEN since_day AND through_day),
    parts AS MATERIALIZED (SELECT * FROM north_star_internal.ledger_cash_parts(company, released, goods, ARRAY(SELECT m.record FROM moving m), since_day, through_day)),
    -- The settlements of each paper in the order they were written down, whatever their day: one that is written
    -- down later never moves a cent of an earlier one. An undone one stands a second time.
    events AS MATERIALIZED (SELECT s.application, v.undoes, m.type AS paper_type, m.record AS paper, CASE WHEN n.gave THEN s.target_type ELSE s.source_type END AS other_type,
        CASE WHEN n.gave THEN s.target ELSE s.source END AS other, v.day, v.change,
        sum(v.change) OVER (PARTITION BY m.type, m.record ORDER BY v.at, s.application, v.undoes) AS settled
      FROM settled s CROSS JOIN LATERAL (VALUES (true, s.source_type, s.source), (false, s.target_type, s.target)) n(gave, type, record)
      JOIN moving m ON (m.type, m.record) = (n.type, n.record)
      CROSS JOIN LATERAL (VALUES (false, s.day, s.at, s.amount), (true, s.undone, s.undone_at, -s.amount)) v(undoes, day, at, change)
      WHERE v.day IS NOT NULL),
    lines AS MATERIALIZED (SELECT p.*, abs(p.owed) AS total, sum(p.amount) OVER (PARTITION BY p.entry ORDER BY p.place) AS upto
      FROM parts p WHERE p.way = 'paper' AND p.issues),
    counted AS MATERIALIZED (SELECT v.application, v.undoes, v.day, v.other_type, v.other, p.entry, p.line, p.base, p.account, p.role, p.currency, p.members,
        p.what, p.type, p.record, p.moved_on, p.moved_back,
        north_star_internal.ledger_cash_share(p.upto, v.settled, p.total) - north_star_internal.ledger_cash_share(p.upto - p.amount, v.settled, p.total)
        - north_star_internal.ledger_cash_share(p.upto, v.settled - v.change, p.total)
        + north_star_internal.ledger_cash_share(p.upto - p.amount, v.settled - v.change, p.total) AS amount
      FROM events v JOIN lines p ON (p.type, p.record) = (v.paper_type, v.paper) WHERE v.day <= through_day AND (v.day >= since_day OR p.moved_on IS NOT NULL)),
    -- A part of a bill that went into the cost of goods, or came back: what was paid of it until then goes along.
    moves AS (SELECT c.entry, c.base, c.account, c.role, c.currency, c.members, c.type, c.record, v.day, v.what, sum(CASE WHEN c.day < v.day THEN c.amount ELSE 0 END * v.way) AS amount
      FROM counted c CROSS JOIN LATERAL (VALUES (c.moved_on, c.what, -1), (c.moved_on, 'stock', 1), (c.moved_back, 'stock', -1), (c.moved_back, c.what, 1)) v(day, what, way)
      WHERE v.day BETWEEN since_day AND through_day GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10),
    owed AS (SELECT p.type, p.record, p.currency, p.account, p.role, p.entry, p.issues, p.day, p.amount FROM parts p WHERE p.way = 'owed'),
    waiting AS (SELECT w.type, w.record, w.currency, w.account, w.role, w.day, min(w.entry::text)::uuid AS entry, sum(w.amount) AS amount FROM (
        SELECT type, record, currency, account, role, day, entry, amount FROM owed
        UNION ALL SELECT o.type, o.record, o.currency, o.account, o.role, v.day, o.entry, -sign(o.amount) * v.change
          FROM owed o JOIN events v ON (v.paper_type, v.paper) = (o.type, o.record) WHERE o.issues) w
      WHERE w.day BETWEEN since_day AND through_day GROUP BY 1, 2, 3, 4, 5, 6),
    every AS MATERIALIZED (
      SELECT c.application || '/' || c.entry || '/' || c.base || '/' || c.undoes AS id, true AS money, c.entry, c.day, c.account, c.role, c.currency, c.members,
          CASE WHEN c.day >= c.moved_on AND (c.moved_back IS NULL OR c.day < c.moved_back) THEN 'stock' ELSE c.what END AS what,
          c.type, c.record, c.other_type, c.other, sum(c.amount) AS amount
        FROM counted c WHERE c.day >= since_day GROUP BY 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13
      UNION ALL SELECT 'moved/' || m.entry || '/' || m.base || '/' || m.day, true, m.entry, m.day, m.account, m.role, m.currency, m.members, m.what, m.type, m.record, NULL, NULL, m.amount FROM moves m
      UNION ALL SELECT 'waits/' || w.record || '/' || w.day, true, w.entry, w.day, w.account, w.role, w.currency, NULL, 'unmatched', w.type, w.record, w.type, w.record, w.amount FROM waiting w
      UNION ALL SELECT p.entry || '/' || p.line, p.way = 'day', p.entry, p.day, p.account, p.role, p.currency, p.members, p.what, p.type, p.record,
          CASE WHEN p.way = 'day' THEN p.type END, CASE WHEN p.way = 'day' THEN p.record END, p.amount
        FROM parts p WHERE p.way IN ('day', 'books') AND p.day >= since_day
      UNION ALL SELECT p.entry || '/mixed', true, p.entry, p.day, NULL, NULL, p.currency, NULL, 'mixed', p.type, p.record, p.type, p.record, sum(p.amount)
        FROM parts p WHERE p.way = 'mixed' AND p.day >= since_day GROUP BY p.entry, p.day, p.currency, p.type, p.record),
    -- The rows of money and settlements are the movement of the money accounts, read from the ledger's own lines on
    -- them. What is not is a row of its own.
    moved AS (SELECT l.currency_code AS currency, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) / 10::numeric ^ min(u.minor_unit) AS net
      FROM platform.ledger_accounts a JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id, currency_code) JOIN platform.ledger_currencies u USING (currency_code)
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND x.accounting_date BETWEEN since_day AND through_day
        AND a.kind_role_id IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds') GROUP BY 1)
    SELECT left(encode(sha256(convert_to(r.id || '/' || r.what || '/' || coalesce(r.account::text, r.role, ''), 'UTF8')), 'hex'), 32),
        x.entry_number::text, r.day, a.account_code, a.account_code || ' ' || a.label, split_part(r.role, ':role.', 2), k.role_class,
        r.currency, round(r.amount / 10::numeric ^ u.minor_unit, u.minor_unit), r.what,
        CASE WHEN r.what IN ('income', 'cost', 'goods', 'hand', 'earlier', 'ahead', 'moved') THEN 'yes' ELSE 'no' END,
        CASE WHEN r.type = ANY (seen) THEN r.type WHEN r.type IS NOT NULL THEN 'hidden' END, CASE WHEN r.type = ANY (seen) THEN r.record END,
        CASE WHEN r.other_type = ANY (seen) THEN r.other_type WHEN r.other_type IS NOT NULL THEN 'hidden' END, CASE WHEN r.other_type = ANY (seen) THEN r.other END,
        CASE WHEN j.type = ANY (seen) THEN j.type WHEN j.type IS NOT NULL THEN 'hidden' END, CASE WHEN j.type = ANY (seen) THEN j.record END
      FROM every r JOIN platform.ledger_currencies u ON u.currency_code = r.currency
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, r.entry)
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, r.account)
      LEFT JOIN platform.ledger_core_roles k ON k.role_id = r.role
      LEFT JOIN LATERAL (SELECT m->>'entityId' AS type, (m->>'recordId')::uuid AS record FROM jsonb_array_elements(r.members) m
        WHERE m->>'dimensionId' = 'costObject' LIMIT 1) j ON true
      WHERE r.amount <> 0
    -- No row, or the refusal.
    UNION ALL SELECT 'unknown', NULL, NULL, NULL, NULL, NULL, NULL, NULL, k.zero, 'unknown', 'no', NULL, NULL, NULL, NULL, NULL, NULL
      FROM (SELECT north_star_internal.ledger_cash_sound(company, l.lost) AS zero FROM lost l) k WHERE k.zero <> 0
    UNION ALL SELECT 'not_explained/' || c.currency, NULL, through_day, NULL, NULL, NULL, NULL, c.currency, round(c.amount, u.minor_unit), 'not_explained', 'no', NULL, NULL, NULL, NULL, NULL, NULL
      FROM (SELECT coalesce(m.currency, r.currency) AS currency, coalesce(m.net, 0) - coalesce(r.amount, 0) AS amount FROM moved m
        FULL JOIN (SELECT r.currency, sum(r.amount) / 10::numeric ^ min(u.minor_unit) AS amount FROM every r JOIN platform.ledger_currencies u ON u.currency_code = r.currency
          WHERE r.money GROUP BY 1) r ON r.currency = m.currency) c JOIN platform.ledger_currencies u ON u.currency_code = c.currency
      WHERE round(c.amount, u.minor_unit) <> 0; END $$;

-- What a report is told. `goods` is said by the report, `paid` or `sold`; there is no third answer and no default. Any
-- refusal has a name of its own, and whoever reads says it in words.
CREATE FUNCTION north_star_internal.ledger_cash_lines(company uuid, released uuid, pinned_fence bigint, epoch text, goods text, since_day date, through_day date)
RETURNS TABLE (row_id text, entry text, day date, code text, account text, kind text, class text, currency text, amount numeric,
  what text, counts text, from_type text, from_record uuid, by_type text, by_record uuid, job_type text, job_record uuid)
LANGUAGE plpgsql STABLE ROWS 20000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE allowed boolean := EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)); BEGIN
  IF NOT allowed THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF goods IS NULL OR goods NOT IN ('paid', 'sold') THEN RAISE EXCEPTION 'ledger.goodsNotSaid'; END IF;
  RETURN QUERY SELECT * FROM north_star_internal.ledger_cash_rows(company, released, goods, since_day, through_day,
    ARRAY(SELECT s FROM north_star_internal.ledger_cash_settled(company, released) s), true); END $$;

-- 7. From the profit in the books to the profit when paid, one row for each reason and paper. No step is worked out
--    from the rows above: what is open of a paper is read at the start and at the end by arithmetic of its own
--    (round, not ledger_cash_share) over the settlements as they are stored. The end is the sum of the rows above;
--    what the steps leave of it is said as "Not explained", and so are two ties to the balances of the accounts: the
--    rows of money with the money accounts, the open papers with what customers and suppliers owe.
--      books         income and cost lines of the period, from the ledger
--      not_yet       what is open at the end of a paper of this period
--      earlier       what was open at the start of a paper from before, less what is open of it at the end
--      spread        lines spread over months: on the paper's day, less what the months took (schedule, postings)
--      goods_sold    what the stock engine and entries on the stock account cost, where goods count when paid for
--      goods_billed  goods that are billed or bought and no cost in the books, where they count when paid for
--      by_hand       costs and income owed or spread by hand, and what is paid for them
--      mixed         income and cost lines of money that nobody can sort
CREATE FUNCTION north_star_internal.ledger_cash_steps(company uuid, released uuid, pinned_fence bigint, epoch text, goods text, since_day date, through_day date)
RETURNS TABLE (row_id text, reason text, currency text, amount numeric, from_type text, from_record uuid)
LANGUAGE plpgsql STABLE ROWS 20000 SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); seen text[];
  told north_star_internal.ledger_cash_settlement[]; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF goods IS NULL OR goods NOT IN ('paid', 'sold') THEN RAISE EXCEPTION 'ledger.goodsNotSaid'; END IF;
  SELECT north_star_internal.ledger_cash_seen(company, released, array_agg(DISTINCT x.source_type_id)) INTO seen
    FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.source_type_id IS NOT NULL;
  -- Once, for the steps and for the rows they end at.
  told := ARRAY(SELECT s FROM north_star_internal.ledger_cash_settled(company, released) s);
  RETURN QUERY
    WITH uses AS MATERIALIZED (SELECT * FROM unnest(told)),
    settled AS MATERIALIZED (SELECT v.type, v.record, w.day, w.change, sum(w.change) OVER (PARTITION BY v.type, v.record ORDER BY w.at, s.application, w.change DESC) AS upto
      FROM uses s CROSS JOIN LATERAL (VALUES (s.source_type, s.source), (s.target_type, s.target)) v(type, record)
      CROSS JOIN LATERAL (VALUES (s.day, s.at, s.amount), (s.undone, s.undone_at, -s.amount)) w(day, at, change) WHERE s.counts AND w.day IS NOT NULL),
    voided AS MATERIALIZED (SELECT x.source_type_id AS type, x.record_id AS record, min(x.accounting_date) AS day FROM platform.ledger_entries x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.reason_code IN ('openItem.void', 'openItem.carryInVoid')
        AND x.accounting_date <= through_day GROUP BY 1, 2),
    -- What was open of each paper at the end of the day before, and of the last day.
    known AS MATERIALIZED (SELECT * FROM north_star_internal.ledger_cash_papers(company, released)),
    lost AS (SELECT count(*) AS lost FROM known p LEFT JOIN (SELECT v.type, v.record, sum(s.amount) FILTER (WHERE s.undone_at IS NULL) AS amount,
          sum(s.amount) FILTER (WHERE s.undone_at IS NULL AND s.counts) AS counted, bool_or(s.day IS NULL) AS lost
        FROM uses s CROSS JOIN LATERAL (VALUES (s.source_type, s.source), (s.target_type, s.target)) v(type, record) GROUP BY 1, 2) s ON (s.type, s.record) = (p.type, p.record)
      WHERE p.applied IS NULL OR s.lost OR p.applied <> coalesce(s.amount, 0) OR coalesce(s.counted, 0) NOT BETWEEN 0 AND abs(p.owed) OR (p.owed = 0 AND s.record IS NOT NULL)),
    ends AS MATERIALIZED (SELECT p.*, v.day AS void, coalesce(s.first, 0) AS first, coalesce(s.last, 0) AS last, coalesce(s.moves, false) AS moves
      FROM known p LEFT JOIN voided v ON (v.type, v.record) = (p.type, p.record)
      LEFT JOIN (SELECT s.type, s.record, sum(s.change) FILTER (WHERE s.day < since_day) AS first, sum(s.change) FILTER (WHERE s.day <= through_day) AS last,
          bool_or(s.day BETWEEN since_day AND through_day) AS moves FROM settled s GROUP BY 1, 2) s ON (s.type, s.record) = (p.type, p.record)
      WHERE p.day <= through_day),
    -- A paper that was all settled before, and to which nothing happened since, has nothing open at either end.
    parts AS MATERIALIZED (SELECT * FROM north_star_internal.ledger_cash_parts(company, released, goods,
      ARRAY(SELECT n.record FROM ends n WHERE (n.moves OR n.first <> abs(n.owed)) AND (n.void IS NULL OR n.void >= since_day)), since_day, through_day)),
    lines AS MATERIALIZED (SELECT p.type, p.record, p.currency, p.day, p.line, p.amount, p.moved_on, p.moved_back, v.day AS void, abs(p.owed)::numeric(60, 20) AS total,
        sum(p.amount) OVER (PARTITION BY p.entry ORDER BY p.place) AS until, p.what
      FROM parts p LEFT JOIN voided v ON (v.type, v.record) = (p.type, p.record) WHERE p.way = 'paper' AND p.issues),
    taken AS MATERIALIZED (SELECT p.type, p.record, p.line, sum(x.amount) FILTER (WHERE s.day < since_day) AS first, sum(x.amount) AS last
      FROM lines p JOIN settled s ON (s.type, s.record) = (p.type, p.record) AND s.day <= through_day
      CROSS JOIN LATERAL (SELECT round(p.until * s.upto / p.total) - round((p.until - p.amount) * s.upto / p.total)
        - round(p.until * (s.upto - s.change) / p.total) + round((p.until - p.amount) * (s.upto - s.change) / p.total) AS amount) x
      WHERE p.what IN ('income', 'cost', 'goods', 'earlier', 'ahead') GROUP BY 1, 2, 3),
    open AS (SELECT p.type, p.record, p.currency, p.day,
        sum(CASE WHEN p.day < since_day AND (p.void IS NULL OR p.void >= since_day) AND (p.moved_on < since_day AND (p.moved_back IS NULL OR p.moved_back >= since_day)) IS NOT TRUE
          THEN p.amount - coalesce(n.first, 0) ELSE 0 END) AS first,
        sum(CASE WHEN p.void IS NULL AND (p.moved_on <= through_day AND (p.moved_back IS NULL OR p.moved_back > through_day)) IS NOT TRUE
          THEN p.amount - coalesce(n.last, 0) ELSE 0 END) AS last
      FROM lines p LEFT JOIN taken n USING (type, record, line)
      WHERE p.what IN ('income', 'cost', 'goods', 'earlier', 'ahead') GROUP BY 1, 2, 3, 4),
    period AS MATERIALIZED (SELECT x.* FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
      AND x.accounting_date BETWEEN since_day AND through_day),
    steps AS MATERIALIZED (
      SELECT 'books' AS reason, x.entry_id::text AS part, l.currency_code AS currency, x.source_type_id AS type, x.record_id AS record,
          sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::numeric AS amount
        FROM period x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
        JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id) JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
        WHERE r.role_class IN ('income', 'expense') GROUP BY 2, 3, 4, 5
      UNION ALL SELECT CASE WHEN o.day >= since_day THEN 'not_yet' ELSE 'earlier' END, o.record::text, o.currency, o.type, o.record, o.first - o.last FROM open o
      -- What counts once it is paid and is no income or cost of the books on that day.
      UNION ALL SELECT CASE WHEN p.what = 'goods' THEN 'goods_billed' WHEN p.what IN ('earlier', 'ahead') THEN 'by_hand' ELSE 'spread' END,
          p.entry::text, p.currency, p.type, p.record, sum(p.amount)
        FROM parts p WHERE (p.way IN ('paper', 'day') OR (p.way = 'books' AND (goods = 'paid' OR p.what <> 'goods'))) AND NOT p.booked AND p.what IN ('income', 'cost', 'goods', 'earlier', 'ahead') AND p.day >= since_day GROUP BY 1, 2, 3, 4, 5
      UNION ALL SELECT 'spread', m.record_id || '/months', m.currency_code, m.entity_id, m.record_id,
          sum(CASE WHEN north_star_internal.ledger_recognition_is_cost(m.role_id) THEN m.amount ELSE -m.amount END)
        FROM (SELECT s.record_id, s.entity_id, s.currency_code, s.role_id, q.run_id, (q.effect * q.amount_minor)::numeric AS amount
            FROM platform.ledger_recognition_postings q JOIN platform.ledger_recognition_schedule s USING (tenant_id, environment_id, company_id, schedule_id)
            WHERE (q.tenant_id, q.environment_id, q.company_id) = (t, e, company)
          UNION ALL SELECT s.record_id, s.entity_id, s.currency_code, s.role_id, q.run_id, q.amount_minor::numeric
            FROM platform.ledger_recognition_reductions q JOIN platform.ledger_recognition_schedule s USING (tenant_id, environment_id, company_id, schedule_id)
            WHERE (q.tenant_id, q.environment_id, q.company_id) = (t, e, company)) m
        JOIN platform.ledger_recognition_runs n ON (n.tenant_id, n.environment_id, n.company_id, n.run_id) = (t, e, company, m.run_id)
        JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, n.entry_id)
        WHERE x.accounting_date BETWEEN since_day AND through_day GROUP BY 2, 3, 4, 5
      UNION ALL SELECT CASE WHEN p.way = 'mixed' THEN 'mixed' WHEN p.what = 'by_hand' THEN p.what ELSE 'goods_sold' END, p.entry::text, p.currency, p.type, p.record, -sum(p.amount)
        FROM parts p WHERE p.booked AND p.day >= since_day AND (p.way = 'mixed' OR p.what = 'by_hand' OR (p.way = 'left' AND p.what = 'goods' AND goods = 'paid'))
        GROUP BY 1, 2, 3, 4, 5),
    rows AS MATERIALIZED (SELECT r.currency, r.what, r.counts, r.amount * 10::numeric ^ u.minor_unit AS amount
      FROM north_star_internal.ledger_cash_rows(company, released, goods, since_day, through_day, told, false) r JOIN platform.ledger_currencies u ON u.currency_code = r.currency),
    accounts AS (SELECT d.at, split_part(a.kind_role_id, ':role.', 2) AS kind, l.currency_code AS currency, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::numeric AS amount
      FROM platform.ledger_accounts a JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_entries x USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      JOIN (VALUES ('start', since_day - 1), ('end', through_day)) d(at, day) ON x.accounting_date <= d.day
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
        AND a.kind_role_id IN ('northstar.ledger:role.receivable', 'northstar.ledger:role.payable') GROUP BY 1, 2, 3),
    papers AS (SELECT d.at, n.side AS kind, n.currency, sum(n.owed - sign(n.owed) * d.settled) AS amount
      FROM ends n CROSS JOIN LATERAL (VALUES ('start', since_day - 1, n.first), ('end', through_day, n.last)) d(at, day, settled)
      WHERE n.day <= d.day AND (n.void IS NULL OR n.void > d.day) GROUP BY 1, 2, 3),
    every AS (SELECT s.reason, s.part, s.currency, s.type, s.record, s.amount FROM steps s
      -- No row, or the refusal.
      UNION ALL SELECT 'unknown', '', 'XXX', NULL, NULL, north_star_internal.ledger_cash_sound(company, l.lost) FROM lost l
      UNION ALL SELECT 'not_explained', '', c.currency, NULL, NULL, coalesce((SELECT sum(r.amount) FROM rows r WHERE r.currency = c.currency AND r.counts = 'yes'), 0)
          - coalesce((SELECT sum(s.amount) FROM steps s WHERE s.currency = c.currency), 0)
        FROM (SELECT r.currency FROM rows r UNION SELECT s.currency FROM steps s) c
      UNION ALL SELECT 'tie_money', '', r.currency, NULL, NULL, r.amount FROM rows r WHERE r.what = 'not_explained'
      UNION ALL SELECT 'tie_owed', coalesce(a.at, p.at) || '/' || coalesce(a.kind, p.kind), coalesce(a.currency, p.currency), NULL, NULL, coalesce(a.amount, 0) - coalesce(p.amount, 0)
        FROM accounts a FULL JOIN papers p ON (p.at, p.kind, p.currency) = (a.at, a.kind, a.currency))
    SELECT left(encode(sha256(convert_to(r.reason || '/' || r.currency || '/' || r.part, 'UTF8')), 'hex'), 32), r.reason, r.currency, round(r.amount / 10::numeric ^ u.minor_unit, u.minor_unit),
        CASE WHEN r.type = ANY (seen) THEN r.type WHEN r.type IS NOT NULL THEN 'hidden' END, CASE WHEN r.type = ANY (seen) THEN r.record END
      FROM (SELECT r.* FROM every r WHERE r.amount <> 0) r JOIN platform.ledger_currencies u ON u.currency_code = r.currency; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_cash_share(numeric, numeric, numeric), north_star_internal.ledger_cash_settled(uuid, uuid),
  north_star_internal.ledger_cash_parts(uuid, uuid, text, uuid[], date, date),
  north_star_internal.ledger_cash_papers(uuid, uuid), north_star_internal.ledger_cash_sound(uuid, bigint),
  north_star_internal.ledger_cash_seen(uuid, uuid, text[]), north_star_internal.ledger_cash_rows(uuid, uuid, text, date, date, north_star_internal.ledger_cash_settlement[], boolean),
  north_star_internal.ledger_cash_lines(uuid, uuid, bigint, text, text, date, date),
  north_star_internal.ledger_cash_steps(uuid, uuid, bigint, text, text, date, date) FROM PUBLIC;
-- The role a page's rows are read as groups them, as for ledger_source_lines; the others are asked by these two alone.
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_cash_lines(uuid, uuid, bigint, text, text, date, date),
  north_star_internal.ledger_cash_steps(uuid, uuid, bigint, text, text, date, date) TO north_star_module_runtime;
