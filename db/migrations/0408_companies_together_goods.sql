-- TOGETHER-1, slice 2: what the statements of several companies need to take out income, cost and goods between
-- them. One function that only reads; no table, role, permission or posting rule. Provisional number; the join
-- renumbers.
--
-- 1. Who: exactly who reads 0380: every company asked for passes ledger_together_companies, or the answer is
--    NULL and says nothing. Of a pair of companies only what intercompany_pair_may lets this person read: both
--    papers with their lines. A pair that fails is left out here; the reader names it from 0385's own answer.
--    Movements of goods are given only of companies where this person may read what goods cost
--    (stock_cost_right); the others are named in `hidden`, and nothing of them is taken out.
-- 2. `papers`: an invoice, every bill ever made from it, what both posted on income and cost accounts through
--    the last day, and the lines that bill what a slip took out of stock.
-- 3. `steps`: the items that any of these bills was put into stock for ("Add cost to stock", 0261): every
--    movement in the order of the stock's own book (stock_cost_movements), and every cost added to them. Amounts are
--    whole cents. Nothing is worked out here: `goods-between.ts` does.
-- 4. `unbilled`: issued invoices to a company of these that have no bill there which stands.
CREATE FUNCTION platform.ledger_together_goods(companies uuid[], released uuid, pinned_fence bigint, epoch text, through_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  most constant integer := 20000; c uuid; d jsonb; pair record; shape jsonb; found jsonb; papers jsonb; steps jsonb := '[]'; part jsonb;
  unbilled jsonb := '[]'; readable uuid[]; items uuid[]; own uuid[]; bills uuid[]; BEGIN
  IF companies IS NULL OR cardinality(companies) NOT BETWEEN 2 AND 50 OR through_day IS NULL OR NOT isfinite(through_day)
     OR platform.ledger_together_companies(companies, released, pinned_fence, epoch) IS DISTINCT FROM companies THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(x), '{}') INTO readable FROM unnest(companies) x WHERE north_star_internal.stock_cost_right(x, released);

  -- The links both papers of which this person may read, asked once for each pair of companies and types.
  WITH kinds AS MATERIALIZED (SELECT DISTINCT b.selling_company_id, b.invoice_entity_id, b.buying_company_id, b.bill_entity_id
      FROM platform.intercompany_bills b WHERE (b.tenant_id, b.environment_id) = (t, e)
        AND b.selling_company_id = ANY(companies) AND b.buying_company_id = ANY(companies)),
  may AS MATERIALIZED (SELECT k.* FROM kinds k WHERE north_star_internal.intercompany_pair_may(released, k.selling_company_id,
      k.invoice_entity_id, k.buying_company_id, k.bill_entity_id)),
  links AS MATERIALIZED (SELECT b.* FROM platform.intercompany_bills b JOIN may USING (selling_company_id, invoice_entity_id, buying_company_id, bill_entity_id)
      WHERE (b.tenant_id, b.environment_id) = (t, e)),
  docs AS (SELECT DISTINCT selling_company_id AS company, invoice_entity_id AS entity, invoice_record_id AS record FROM links
      UNION SELECT buying_company_id, bill_entity_id, bill_record_id FROM links),
  entries AS MATERIALIZED (SELECT x.company_id, x.record_id, x.entry_id, x.accounting_date, x.reason_code
      FROM docs JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.record_id, x.source_type_id)
        = (t, e, docs.company, docs.record, docs.entity) WHERE x.accounting_date <= through_day),
  posted AS MATERIALIZED (SELECT n.company_id, n.record_id, jsonb_agg(jsonb_build_object('day', n.accounting_date, 'account_id', a.account_id,
        'code', a.account_code, 'label', a.label, 'group', a.kind_role_id, 'class', o.role_class,
        'amount', (CASE WHEN (l.side = 'D') = (o.role_class = 'expense') THEN l.amount ELSE -l.amount END)::text)
        ORDER BY n.accounting_date, l.entry_id, l.line_number) AS lines
      FROM entries n JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, n.company_id, n.entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, n.company_id, l.account_id)
      JOIN platform.ledger_core_roles o ON o.role_id = a.kind_role_id WHERE o.role_class IN ('income', 'expense') GROUP BY 1, 2),
  stands AS MATERIALIZED (SELECT n.company_id, n.record_id,
        bool_or(n.reason_code = 'openItem.issue') AND NOT bool_or(n.reason_code = 'openItem.void') AS stands FROM entries n GROUP BY 1, 2),
  -- What every bill ever made from an invoice posted, together.
  bought AS MATERIALIZED (SELECT i.invoice_record_id AS invoice, jsonb_agg(v ORDER BY v->>'day') AS lines
      FROM links i JOIN posted p ON (p.company_id, p.record_id) = (i.buying_company_id, i.bill_record_id)
      CROSS JOIN LATERAL jsonb_array_elements(p.lines) v GROUP BY 1),
  -- And what of them stands on an account that is no income, no cost and not what is owed for a bill.
  kept AS MATERIALIZED (SELECT i.invoice_record_id AS invoice, jsonb_agg(jsonb_build_object('day', n.accounting_date,
        'amount', (CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text) ORDER BY n.accounting_date, l.entry_id, l.line_number) AS lines
      FROM links i JOIN entries n ON (n.company_id, n.record_id) = (i.buying_company_id, i.bill_record_id)
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, n.company_id, n.entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, n.company_id, l.account_id)
      JOIN platform.ledger_core_roles o ON o.role_id = a.kind_role_id
      WHERE o.role_class NOT IN ('income', 'expense') AND a.kind_role_id <> 'northstar.ledger:role.payable' GROUP BY 1),
  billed AS (SELECT k.selling_company_id AS seller, k.invoice_record_id AS invoice, k.invoice_entity_id AS entity, k.buying_company_id AS buyer,
        jsonb_agg(k.bill_record_id ORDER BY k.made_at, k.bill_record_id) AS bills, bool_or(coalesce(s.stands, false)) AS stands,
        (array_agg(k.bill_entity_id ORDER BY k.replaced_at DESC NULLS FIRST))[1] AS bill_entity,
        (array_agg(k.bill_record_id ORDER BY k.replaced_at DESC NULLS FIRST))[1] AS bill
      FROM links k LEFT JOIN stands s ON (s.company_id, s.record_id) = (k.buying_company_id, k.bill_record_id) GROUP BY 1, 2, 3, 4)
  SELECT coalesce(jsonb_agg(jsonb_build_object('invoice', b.invoice, 'entity', b.entity, 'bill', b.bill, 'billEntity', b.bill_entity,
      'seller', b.seller, 'buyer', b.buyer, 'bills', b.bills,
      'standing', jsonb_build_array(coalesce(s.stands, false), b.stands), 'sold', coalesce(p.lines, '[]'), 'bought', coalesce(q.lines, '[]'), 'kept', coalesce(u.lines, '[]'),
      'goods', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', m.item, 'slip', g.quantity_line_id, 'quantity', trim_scale(g.quantity)::text,
            'amount', g.amount_minor::text, 'credits', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', y.accounting_date, 'amount', r.amount_minor::text,
                'against', (SELECT CASE WHEN count(*) = 1 THEN min(z.side::text)::jsonb END FROM (SELECT DISTINCT jsonb_build_object('account_id', a.account_id,
                    'code', a.account_code, 'label', a.label, 'group', a.kind_role_id, 'class', k.role_class) AS side
                  FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
                  JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
                  WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, b.seller, y.entry_id) AND k.role_class = 'income') z))
                ORDER BY y.accounting_date, r.credit_line_id), '[]')
              FROM platform.open_item_credited_claims r JOIN platform.ledger_entries y ON (y.tenant_id, y.environment_id, y.company_id, y.record_id, y.reason_code)
                = (t, e, b.seller, r.credit_id, 'openItem.issue') AND y.accounting_date <= through_day
              WHERE (r.tenant_id, r.environment_id, r.line_id) = (t, e, g.line_id) AND r.released_at IS NULL)) ORDER BY g.line_id), '[]')
          FROM platform.open_item_supplied_lines g CROSS JOIN LATERAL (SELECT f.item_id AS item FROM platform.inventory_movement_facts f
            WHERE (f.tenant_id, f.environment_id, f.company_id, f.source_line_id) = (t, e, b.seller, g.quantity_line_id) LIMIT 1) m
          WHERE (g.tenant_id, g.environment_id, g.legal_entity_id, g.item_id) = (t, e, b.seller, b.invoice)
            AND g.quantity_line_id IS NOT NULL AND g.issued_at IS NOT NULL AND g.released_at IS NULL)) ORDER BY b.invoice), '[]')
    INTO papers FROM billed b LEFT JOIN stands s ON (s.company_id, s.record_id) = (b.seller, b.invoice)
      LEFT JOIN posted p ON (p.company_id, p.record_id) = (b.seller, b.invoice) LEFT JOIN bought q ON q.invoice = b.invoice
      LEFT JOIN kept u ON u.invoice = b.invoice;
  IF jsonb_array_length(papers) > most THEN RETURN '{"kind":"narrow"}'; END IF;
  -- The numbers, as each paper's own type keeps them.
  FOR pair IN SELECT DISTINCT v.entity, v.at FROM jsonb_array_elements(papers) p
      CROSS JOIN LATERAL (VALUES (p->>'entity', 'invoice'), (p->>'billEntity', 'bill')) v(entity, at) LOOP
    shape := north_star_internal.intercompany_shape(released, pair.entity);
    EXECUTE format('SELECT coalesce(jsonb_object_agg(h.record_id, h.%I::text), ''{}'') FROM north_star_module.%I h
        WHERE (h.tenant_id, h.environment_id) = ($1, $2) AND h.record_id = ANY($3)', shape->>'number', shape->>'table')
      INTO found USING t, e, ARRAY(SELECT (p->>pair.at)::uuid FROM jsonb_array_elements(papers) p WHERE p->>CASE pair.at WHEN 'bill' THEN 'billEntity' ELSE 'entity' END = pair.entity);
    papers := (SELECT jsonb_agg(CASE WHEN found ? (p->>pair.at) THEN p || jsonb_build_object(CASE pair.at WHEN 'bill' THEN 'billNumber' ELSE 'number' END,
        found->(p->>pair.at)) ELSE p END ORDER BY n) FROM jsonb_array_elements(papers) WITH ORDINALITY x(p, n)); END LOOP;

  -- Goods: only items that one of these bills was put into stock for.
  bills := ARRAY(SELECT DISTINCT v::uuid FROM jsonb_array_elements(papers) p CROSS JOIN LATERAL jsonb_array_elements_text(p->'bills') v);
  items := ARRAY(SELECT DISTINCT s.item_id FROM platform.stock_cost_additions a JOIN platform.stock_cost_shares s USING (tenant_id, environment_id, company_id, addition_id)
    WHERE (a.tenant_id, a.environment_id) = (t, e) AND a.company_id = ANY(companies) AND a.source_record_id = ANY(bills));
  IF cardinality(items) > 0 THEN
    FOREACH c IN ARRAY companies LOOP
      own := ARRAY(SELECT DISTINCT i FROM unnest(items) x CROSS JOIN LATERAL north_star_internal.stock_cost_items(c, x) i);
      IF c = ANY(readable) THEN
        IF (SELECT count(*) FROM (SELECT FROM platform.inventory_movement_facts f WHERE (f.tenant_id, f.environment_id, f.company_id) = (t, e, c)
            AND f.item_id = ANY(own) LIMIT most + 1) x) > most THEN RETURN '{"kind":"narrow"}'; END IF;
        WITH moved AS MATERIALIZED (SELECT m.n, m.quantity, m.reverses, m.merged, f.*, coalesce(o.entry_id, r.entry_id) AS entry
            FROM north_star_internal.stock_cost_movements(c, own) m
            JOIN platform.inventory_movement_facts f ON (f.tenant_id, f.environment_id, f.company_id, f.movement_id) = (t, e, c, m.movement_id)
            LEFT JOIN platform.stock_accounting_outcomes o ON (o.tenant_id, o.environment_id, o.company_id, o.transaction_id) = (t, e, c, f.transaction_id)
            LEFT JOIN platform.stock_accounting_releases r ON (r.tenant_id, r.environment_id, r.company_id, r.transaction_id) = (t, e, c, f.transaction_id)),
        -- The one income or cost account the other side of an entry stands on; none when there are more.
        sides AS MATERIALIZED (SELECT z.entry, CASE WHEN count(*) = 1 THEN min(z.side::text)::jsonb END AS side
            FROM (SELECT DISTINCT n.entry, jsonb_build_object('account_id', a.account_id, 'code', a.account_code, 'label', a.label,
                  'group', a.kind_role_id, 'class', k.role_class) AS side, k.role_class
                FROM (SELECT DISTINCT entry FROM moved WHERE entry IS NOT NULL) n
                JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, c, n.entry)
                JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, c, l.account_id)
                JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
                WHERE a.account_id <> (SELECT s.asset_account FROM platform.stock_accounting_companies s
                  WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, c))) z
            GROUP BY z.entry HAVING bool_and(z.role_class IN ('income', 'expense')))
        SELECT coalesce(jsonb_agg(jsonb_build_object('at', to_char(m.effective_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS') || to_char(m.recorded_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS'),
            'n', m.n, 'kind', 'moved', 'company', c, 'item', m.item_id, 'movement', m.movement_id, 'line', m.source_line_id,
            'quantity', trim_scale(m.quantity)::text, 'amount', CASE WHEN m.effect IN ('count', 'correction', 'adjustment')
              THEN (SELECT coalesce(sum(k.minor_delta), 0) FROM platform.inventory_movement_facts q JOIN platform.inventory_cost_components k USING (tenant_id, environment_id, company_id, movement_id)
                WHERE (q.tenant_id, q.environment_id, q.company_id, q.transaction_id, q.item_id) = (t, e, c, m.transaction_id, m.item_id))::text
              ELSE (SELECT coalesce(sum(k.minor_delta), 0) FROM platform.inventory_cost_components k
                WHERE (k.tenant_id, k.environment_id, k.company_id, k.movement_id) = (t, e, c, m.movement_id))::text END,
            'day', coalesce(x.accounting_date, m.business_day), 'effect', m.effect, 'reverses', m.reverses, 'merged', m.merged,
            'made', m.cost_object_record_id IS NOT NULL AND EXISTS (SELECT FROM platform.stock_finishes w WHERE (w.tenant_id, w.environment_id, w.company_id, w.order_entity_id, w.order_record_id)
              = (t, e, c, m.cost_object_entity_id, m.cost_object_record_id)),
            'against', s.side, 'into', (SELECT v.to_company_id || ' ' || (l->>'toMovement') FROM platform.stock_company_moves v CROSS JOIN LATERAL jsonb_array_elements(v.lines) l
              WHERE (v.tenant_id, v.environment_id, v.from_company_id, v.from_transaction_id) = (t, e, c, m.transaction_id) AND v.undoes IS NULL
                AND l->>'fromMovement' = m.movement_id::text AND v.to_company_id = ANY(readable) LIMIT 1))), '[]')
          INTO part FROM moved m LEFT JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, m.entry)
          LEFT JOIN sides s ON s.entry = m.entry;
        steps := steps || part; END IF;
      SELECT coalesce(jsonb_agg(jsonb_build_object('at', to_char(s.effective_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS') || to_char(s.recorded_at AT TIME ZONE 'UTC', 'YYYYMMDDHH24MISSUS'),
          'n', 0, 'kind', 'added', 'company', c, 'item', s.item_id, 'movement', s.movement_id,
          'bill', CASE WHEN a.source_record_id = ANY(bills) THEN a.source_record_id END, 'day', a.accounting_date,
          'share', s.share_minor::text, 'stocked', s.stocked_minor::text, 'from', f.side, 'gone', g.side)), '[]') INTO part
        FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id, environment_id, company_id, addition_id)
        LEFT JOIN LATERAL (SELECT l.account_id, CASE WHEN k.role_class IN ('income', 'expense') THEN jsonb_build_object('account_id', b.account_id, 'code', b.account_code,
              'label', b.label, 'group', b.kind_role_id, 'class', k.role_class) END AS side
            FROM platform.ledger_lines l JOIN platform.ledger_accounts b USING (tenant_id, environment_id, company_id, account_id) JOIN platform.ledger_core_roles k ON k.role_id = b.kind_role_id
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.line_number) = (t, e, c, a.source_entry_id, a.source_line_number)) f ON true
        LEFT JOIN LATERAL (SELECT CASE WHEN count(*) = 1 THEN min(z.side::text)::jsonb END AS side FROM (
            SELECT DISTINCT jsonb_build_object('account_id', b.account_id, 'code', b.account_code, 'label', b.label, 'group', b.kind_role_id, 'class', k.role_class) AS side
              FROM platform.ledger_lines l JOIN platform.ledger_accounts b USING (tenant_id, environment_id, company_id, account_id) JOIN platform.ledger_core_roles k ON k.role_id = b.kind_role_id
              WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, c, a.entry_id) AND k.role_class IN ('income', 'expense')
                AND l.account_id IS DISTINCT FROM f.account_id) z) g ON true
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, c) AND s.item_id = ANY(own);
      steps := steps || part; END LOOP; END IF;

  -- Issued invoices to one of these companies that no bill there stands for.
  FOR d IN SELECT x FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) x LOOP
    shape := north_star_internal.intercompany_shape(released, d->>'invoiceEntityId');
    CONTINUE WHEN shape IS NULL;
    FOR pair IN SELECT p.company_id AS seller, p.counterparty_company_id AS buyer, p.party_record_id AS party FROM platform.intercompany_parties p
        WHERE (p.tenant_id, p.environment_id, p.side, p.party_entity_id) = (t, e, 'customer', shape->>'partyEntity') AND p.ended_at IS NULL
          AND p.company_id = ANY(companies) AND p.counterparty_company_id = ANY(companies)
          AND north_star_internal.intercompany_pair_may(released, p.company_id, d->>'invoiceEntityId', p.counterparty_company_id, d->>'billEntityId') LOOP
      EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''seller'', $3, ''buyer'', $4, ''number'', h.%I::text, ''amount'', h.%I::text, ''currency'', h.%I::text) ORDER BY h.%I::text), ''[]'')
          FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.%I, h.%I) = ($1, $2, $3, $5) AND h.archived_at IS NULL AND h.%I::text = ANY($6)
            AND EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.reason_code)
              = ($1, $2, $3, $7, h.record_id, ''openItem.issue'') AND x.accounting_date <= $8)
            AND NOT EXISTS (SELECT FROM platform.intercompany_bills b WHERE (b.tenant_id, b.environment_id, b.invoice_record_id) = ($1, $2, h.record_id) AND b.replaced_at IS NULL
              AND NOT north_star_internal.intercompany_bill_over(north_star_internal.intercompany_shape($9, b.bill_entity_id), b.bill_record_id))',
          shape->>'number', shape->>'total', shape->>'currency', shape->>'number', shape->>'table', shape->>'company', shape->>'party', shape->>'state')
        INTO part USING t, e, pair.seller, pair.buyer, pair.party,
          ARRAY[shape#>>'{item,states,open}', shape#>>'{item,states,partiallySettled}', shape#>>'{item,states,settled}'], shape->>'entity', through_day, released;
      unbilled := unbilled || part;
      IF jsonb_array_length(unbilled) > most THEN RETURN '{"kind":"narrow"}'; END IF; END LOOP; END LOOP;
  RETURN jsonb_build_object('kind', 'goods', 'papers', papers, 'unbilled', unbilled,
    'steps', (SELECT coalesce(jsonb_agg(v ORDER BY v->>'at', v->>'kind' DESC, v->'into' = 'null', v->>'company', (v->>'n')::bigint), '[]') FROM jsonb_array_elements(steps) v),
    'stock', (SELECT coalesce(jsonb_object_agg(s.company_id, jsonb_build_object('account_id', a.account_id, 'code', a.account_code, 'label', a.label, 'group', a.kind_role_id, 'class', 'asset')), '{}')
      FROM platform.stock_accounting_companies s JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, s.company_id, s.asset_account)
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.company_id = ANY(companies)),
    'hidden', (SELECT coalesce(jsonb_agg(x), '[]') FROM unnest(companies) x WHERE x <> ALL(readable))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_together_goods(uuid[], uuid, bigint, text, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_together_goods(uuid[], uuid, bigint, text, date) TO north_star_runtime;
