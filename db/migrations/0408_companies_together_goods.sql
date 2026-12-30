-- TOGETHER-1, slice 2: what the statements of several companies need to take out income, cost and goods between
-- them. One function that only reads; no table, role, permission or posting rule. Provisional number; the join
-- renumbers.
--
-- 1. Who: exactly who reads 0380: every company asked for passes ledger_together_companies, or the answer is
--    NULL and says nothing. `asked` names the pairs (seller, invoice type, buyer, bill type) that the program
--    found this person may read whole: every record, no hidden field, credits too. It only narrows: here a pair
--    also passes intercompany_pair_may, and the plain right to every type that credits one of its papers. A pair
--    that fails is in nothing of the answer; the program names it, without a number and without an amount.
--    Movements of goods are given only of companies in `costed` (the program's own answer: no cost is a hidden
--    field) where this person may read what goods cost (stock_cost_right); the others are named in `hidden`, and
--    nothing of them is taken out.
--    A kind of papers goes by the links that stand, never by what is declared today: one that was taken off in
--    Customize is read on, by its two types and with the same rights, or what was billed with it would count twice.
--    `asked` NULL: the kinds of the links between these companies (seller, buyer, the two types) and nothing else,
--    so that the program can ask their rights first. It is told to nobody who does not read every company's books.
-- 2. `papers`: an invoice, every bill ever made from it, what both posted on income and cost accounts through
--    the last day, the lines that bill what a slip took out of stock, and the credits of both: those that name
--    the paper, and those used on it (`used`: how much), with what they posted. A credit that names no paper and
--    is not all used on papers of this answer stands there once more without one: for `other`, the company that its
--    customer or supplier is (0385), with what of it is used on those. What was used elsewhere (paid back, or on a bill
--    that is not linked) is on no paper the two share, and must not be missing.
-- 3. `steps`: the items that any of these bills was put into stock for ("Add cost to stock", 0261): every
--    movement in the order of the stock's own book (stock_cost_movements), and every cost added to them. Amounts are
--    whole cents. Nothing is worked out here: `goods-between.ts` does.
-- 4. `unbilled`: issued invoices to a company of these that have no bill there which stands.
CREATE FUNCTION platform.ledger_together_goods(companies uuid[], released uuid, pinned_fence bigint, epoch text, through_day date, asked jsonb, costed uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  most constant integer := 20000; c uuid; d jsonb; pair record; shape jsonb; found jsonb; papers jsonb; steps jsonb := '[]'; part jsonb;
  unbilled jsonb := '[]'; readable uuid[]; items uuid[]; own uuid[]; bills uuid[];
  catalog jsonb; storage jsonb; kinds jsonb := '{}'; may jsonb; credits jsonb := '[]'; kind text; uses text; shapes jsonb; known jsonb; BEGIN
  IF companies IS NULL OR cardinality(companies) NOT BETWEEN 2 AND 50
     OR platform.ledger_together_companies(companies, released, pinned_fence, epoch) IS DISTINCT FROM companies THEN RETURN NULL; END IF;
  IF asked IS NULL THEN RETURN (SELECT jsonb_build_object('kind', 'links', 'links', coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.seller, x.buyer, x.invoice, x.bill), '[]'))
    FROM (SELECT DISTINCT b.selling_company_id AS seller, b.buying_company_id AS buyer, b.invoice_entity_id AS invoice, b.bill_entity_id AS bill FROM platform.intercompany_bills b
      WHERE (b.tenant_id, b.environment_id) = (t, e) AND b.selling_company_id = ANY(companies) AND b.buying_company_id = ANY(companies)) x); END IF;
  IF costed IS NULL OR through_day IS NULL OR NOT isfinite(through_day) THEN RETURN NULL; END IF;
  SELECT coalesce(array_agg(x), '{}') INTO readable FROM unnest(companies) x WHERE x = ANY(costed) AND north_star_internal.stock_cost_right(x, released);

  -- What takes something off a paper of each type: a credit that names it, or one that is used on it and is no money;
  -- `also`: every type that says what such a credit was used on.
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR kind IN SELECT DISTINCT v FROM jsonb_to_recordset(asked) x(invoice text, bill text) CROSS JOIN LATERAL (VALUES (x.invoice), (x.bill)) y(v) WHERE v IS NOT NULL LOOP
    kinds := kinds || jsonb_build_object(kind, (WITH named AS (SELECT DISTINCT o#>>'{openItem,item,entityId}' AS credit, o#>>'{openItem,item,credits,invoiceRelationId}' AS link
        FROM jsonb_array_elements(catalog) o WHERE o->>'lifecycle' = 'active' AND o#>>'{effect,capability,targetId}' = 'northstar.openitem:capability.open_item_issue'
          AND o#>>'{openItem,item,credits,invoice,entityId}' = kind),
      used AS (SELECT DISTINCT o#>>'{openItem,source,entityId}' AS credit, o#>>'{openItem,application,entityId}' AS application, o#>>'{openItem,application,targetRelationId}' AS link,
          o#>>'{openItem,application,sourceRelationId}' AS source, o#>>'{openItem,application,amountFieldId}' AS amount
        FROM jsonb_array_elements(catalog) o WHERE o->>'lifecycle' = 'active' AND o#>>'{openItem,bindingVersion}' = 'openItem.apply/v1'
          AND o#>>'{openItem,target,entityId}' = kind AND o#>>'{openItem,source,entityId}' NOT IN (SELECT credit FROM named)
          AND coalesce(o#>>'{openItem,source,posting,counterRole,defaultRoleId}', '') NOT IN ('northstar.ledger:role.cash', 'northstar.ledger:role.undeposited_funds')),
      every AS (SELECT credit, credit AS at, link, NULL AS source, NULL AS amount FROM named UNION ALL SELECT credit, application, link, source, amount FROM used)
      SELECT coalesce(jsonb_agg(jsonb_build_object('credit', w.credit, 'at', w.at, 'also', CASE WHEN w.source IS NOT NULL THEN (SELECT jsonb_agg(DISTINCT o#>'{openItem,application,entityId}')
            FROM jsonb_array_elements(catalog) o WHERE o->>'lifecycle' = 'active' AND o#>>'{openItem,bindingVersion}' = 'openItem.apply/v1' AND o#>>'{openItem,source,entityId}' = w.credit) ELSE '[]' END, 'table', n->>'physicalTableName', 'company', n#>>'{legalEntity,column}',
          'link', (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = w.link),
          'source', (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = w.source),
          'amount', (SELECT v->>'physicalName' FROM jsonb_array_elements(n->'columns') v WHERE v->>'canonicalFieldId' = w.amount))), '[]')
        FROM every w LEFT JOIN jsonb_array_elements(storage->'entities') n ON n->>'entityId' = w.at AND n->>'lifecycle' = 'active')); END LOOP;

  -- The pairs with anything between them that this person may read, credits too. The rule is intercompany_pair_may's;
  -- a right is asked once for each company and type, in however many pairs the two stand. But where a link stands, it
  -- does not matter whether its kind is declared now; without one the two must be named for each other, and the kind
  -- declared now or linked between any two of these companies: its invoices without a bill are still to be named.
  WITH linked AS MATERIALIZED (SELECT DISTINCT b.selling_company_id AS seller, b.invoice_entity_id AS invoice, b.buying_company_id AS buyer, b.bill_entity_id AS bill
      FROM platform.intercompany_bills b WHERE (b.tenant_id, b.environment_id) = (t, e) AND b.selling_company_id = ANY(companies) AND b.buying_company_id = ANY(companies)),
  there AS MATERIALIZED (SELECT DISTINCT a.* FROM jsonb_to_recordset(asked) a(seller uuid, invoice text, buyer uuid, bill text)
      WHERE a.seller = ANY(companies) AND a.buyer = ANY(companies) AND ((a.seller, a.invoice, a.buyer, a.bill) IN (SELECT l.seller, l.invoice, l.buyer, l.bill FROM linked l)
        OR ((a.invoice, a.bill) IN (SELECT l.invoice, l.bill FROM linked l)
            OR EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) d
              WHERE (d->>'invoiceEntityId', d->>'billEntityId') = (a.invoice, a.bill)))
          AND EXISTS (SELECT FROM platform.intercompany_parties p WHERE (p.tenant_id, p.environment_id, p.company_id, p.counterparty_company_id, p.side)
          IN ((t, e, a.seller, a.buyer, 'customer'), (t, e, a.buyer, a.seller, 'supplier')) AND p.ended_at IS NULL))),
  sides AS MATERIALIZED (SELECT DISTINCT x.company, x.entity FROM there a CROSS JOIN LATERAL (VALUES (a.seller, a.invoice), (a.buyer, a.bill)) x(company, entity)),
  shaped AS MATERIALIZED (SELECT x.entity, north_star_internal.intercompany_shape(released, x.entity) AS shape FROM (SELECT DISTINCT entity FROM sides) x),
  needs AS MATERIALIZED (SELECT DISTINCT x.entity, y.need FROM shaped x CROSS JOIN LATERAL jsonb_array_elements(kinds->x.entity) k
      CROSS JOIN LATERAL (SELECT k->>'credit' UNION SELECT k->>'at' UNION SELECT jsonb_array_elements_text(k->'also')) y(need)),
  permits AS MATERIALIZED (SELECT x.need, (SELECT q->>'permissionId'
        FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries') q
        WHERE q->>'queryId' = replace(x.need, ':entity.', ':query.') || '_get' AND q->>'lifecycle' = 'active') AS permission FROM (SELECT DISTINCT need FROM needs) x),
  passed AS MATERIALIZED (SELECT s.company, s.entity FROM sides s JOIN shaped h ON h.entity = s.entity
      WHERE h.shape IS NOT NULL AND coalesce(north_star_internal.intercompany_may(released, s.company, h.shape, false), false)
        AND NOT EXISTS (SELECT FROM needs n JOIN permits p ON p.need = n.need WHERE n.entity = s.entity
          AND NOT coalesce(north_star_internal.ledger_may(s.company, p.permission, n.need), false)))
    SELECT coalesce(jsonb_agg(to_jsonb(a)), '[]') INTO may FROM there a WHERE EXISTS (SELECT FROM passed p WHERE (p.company, p.entity) = (a.seller, a.invoice))
      AND EXISTS (SELECT FROM passed p WHERE (p.company, p.entity) = (a.buyer, a.bill));

  SELECT coalesce(jsonb_object_agg(concat_ws(' ', a.seller, a.invoice, a.buyer, a.bill), true), '{}') INTO known
    FROM jsonb_to_recordset(may) a(seller uuid, invoice text, buyer uuid, bill text);
  -- The pairs are asked as one yes or no (coalesce), not joined: PostgreSQL then expects about as many links as there
  -- are, and joins what follows by hash. Expecting one, it went through all of them again for each paper.
  WITH links AS MATERIALIZED (SELECT b.* FROM platform.intercompany_bills b WHERE (b.tenant_id, b.environment_id) = (t, e)
      AND coalesce(known ? concat_ws(' ', b.selling_company_id, b.invoice_entity_id, b.buying_company_id, b.bill_entity_id), false)),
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
        jsonb_agg(k.bill_record_id ORDER BY k.made_at, k.bill_record_id) AS bills,
        jsonb_agg(k.bill_entity_id ORDER BY k.made_at, k.bill_record_id) AS bill_types, bool_or(coalesce(s.stands, false)) AS stands,
        (array_agg(k.bill_entity_id ORDER BY k.replaced_at DESC NULLS FIRST))[1] AS bill_entity,
        (array_agg(k.bill_record_id ORDER BY k.replaced_at DESC NULLS FIRST))[1] AS bill
      FROM links k LEFT JOIN stands s ON (s.company_id, s.record_id) = (k.buying_company_id, k.bill_record_id) GROUP BY 1, 2, 3, 4)
  SELECT coalesce(jsonb_agg(jsonb_build_object('invoice', b.invoice, 'entity', b.entity, 'bill', b.bill, 'billEntity', b.bill_entity,
      'seller', b.seller, 'buyer', b.buyer, 'bills', b.bills, 'billTypes', b.bill_types,
      'standing', jsonb_build_array(coalesce(s.stands, false), b.stands), 'sold', coalesce(p.lines, '[]'), 'bought', coalesce(q.lines, '[]'), 'kept', coalesce(u.lines, '[]'),
      'goods', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', m.item, 'slip', g.quantity_line_id, 'quantity', trim_scale(g.quantity)::text,
            'amount', g.amount_minor::text) ORDER BY g.line_id), '[]')
          FROM platform.open_item_supplied_lines g CROSS JOIN LATERAL (SELECT f.item_id AS item FROM platform.inventory_movement_facts f
            WHERE (f.tenant_id, f.environment_id, f.company_id, f.source_line_id) = (t, e, b.seller, g.quantity_line_id) LIMIT 1) m
          WHERE (g.tenant_id, g.environment_id, g.legal_entity_id, g.item_id) = (t, e, b.seller, b.invoice)
            AND g.quantity_line_id IS NOT NULL AND g.issued_at IS NOT NULL
            -- Let go by a void of a later day: on this one it still billed them.
            AND (g.released_at IS NULL OR coalesce(s.stands, false)))) ORDER BY b.invoice), '[]')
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

  -- Issued invoices to one of these companies that no bill there stands for. What a type of bill looks like is asked
  -- once: it is read from the whole release.
  SELECT coalesce(jsonb_object_agg(x.bill, north_star_internal.intercompany_shape(released, x.bill)), '{}') INTO shapes
    FROM (SELECT DISTINCT b.bill_entity_id AS bill FROM platform.intercompany_bills b
      WHERE (b.tenant_id, b.environment_id) = (t, e) AND b.selling_company_id = ANY(companies) AND b.replaced_at IS NULL) x;
  -- By the type of the invoice: one that becomes another type of bill now than before is still named once.
  FOR kind IN SELECT DISTINCT a.invoice FROM jsonb_to_recordset(may) a(invoice text) LOOP
    shape := north_star_internal.intercompany_shape(released, kind);
    CONTINUE WHEN shape IS NULL;
    FOR pair IN SELECT p.company_id AS seller, p.counterparty_company_id AS buyer, p.party_record_id AS party FROM platform.intercompany_parties p
        WHERE (p.tenant_id, p.environment_id, p.side, p.party_entity_id) = (t, e, 'customer', shape->>'partyEntity') AND p.ended_at IS NULL
          AND p.company_id = ANY(companies) AND p.counterparty_company_id = ANY(companies)
          AND may @> jsonb_build_array(jsonb_build_object('seller', p.company_id, 'invoice', kind, 'buyer', p.counterparty_company_id)) LOOP
      EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''seller'', $3, ''buyer'', $4, ''invoice'', h.record_id, ''entity'', $7, ''number'', h.%I::text, ''amount'', h.%I::text, ''currency'', h.%I::text) ORDER BY h.%I::text), ''[]'')
          FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.%I, h.%I) = ($1, $2, $3, $5) AND h.archived_at IS NULL AND h.%I::text = ANY($6)
            AND EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.reason_code)
              = ($1, $2, $3, $7, h.record_id, ''openItem.issue'') AND x.accounting_date <= $8)
            AND NOT EXISTS (SELECT FROM platform.intercompany_bills b WHERE (b.tenant_id, b.environment_id, b.invoice_record_id) = ($1, $2, h.record_id) AND b.replaced_at IS NULL
              AND NOT north_star_internal.intercompany_bill_over($9->b.bill_entity_id, b.bill_record_id))',
          shape->>'number', shape->>'total', shape->>'currency', shape->>'number', shape->>'table', shape->>'company', shape->>'party', shape->>'state')
        INTO part USING t, e, pair.seller, pair.buyer, pair.party,
          ARRAY[shape#>>'{item,states,open}', shape#>>'{item,states,partiallySettled}', shape#>>'{item,states,settled}'], shape->>'entity', through_day, shapes;
      unbilled := unbilled || part;
      IF jsonb_array_length(unbilled) > most THEN RETURN '{"kind":"narrow"}'; END IF; END LOOP; END LOOP;

  -- What was credited of any of these papers, and what each credit posted.
  FOR pair IN SELECT v.entity, v.company, k, array_agg(DISTINCT v.record) AS records FROM (
        SELECT p->>'entity' AS entity, (p->>'seller')::uuid AS company, (p->>'invoice')::uuid AS record FROM jsonb_array_elements(papers || unbilled) p
        UNION ALL SELECT p->'billTypes'->>(b.n::integer - 1), (p->>'buyer')::uuid, b.id::uuid FROM jsonb_array_elements(papers) p
          CROSS JOIN LATERAL jsonb_array_elements_text(p->'bills') WITH ORDINALITY b(id, n)) v
      CROSS JOIN LATERAL jsonb_array_elements(kinds->v.entity) k GROUP BY 1, 2, 3 LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''paper'', x.paper, ''record'', x.record, ''used'', x.used, ''company'', $3, ''credit'', $5)), ''[]'')
        FROM (SELECT h.%I AS paper, h.%I AS record, %s AS used FROM north_star_module.%I h
          WHERE (h.tenant_id, h.environment_id, h.%I) = ($1, $2, $3) AND h.%I = ANY($4) AND h.archived_at IS NULL GROUP BY 1, 2) x',
        pair.k->>'link', coalesce(pair.k->>'source', 'record_id'), CASE WHEN pair.k->>'source' IS NULL THEN 'NULL' ELSE format('sum(h.%I)::text', pair.k->>'amount') END,
        pair.k->>'table', pair.k->>'company', pair.k->>'link')
      INTO part USING t, e, pair.company, pair.records, pair.k->>'credit';
    credits := credits || part;
    IF jsonb_array_length(credits) > most THEN RETURN '{"kind":"narrow"}'; END IF; END LOOP;
  -- And the credits that name no paper and are not all used on these: whoever they stand for is one of these companies.
  FOR pair IN SELECT s.side, s.of, k->>'credit' AS credit, jsonb_agg(DISTINCT jsonb_build_object('company', s.company, 'other', s.other)) AS pairs
      FROM jsonb_to_recordset(may) a(seller uuid, invoice text, buyer uuid, bill text)
      CROSS JOIN LATERAL (VALUES ('customer', 'seller', a.seller, a.buyer, a.invoice), ('supplier', 'buyer', a.buyer, a.seller, a.bill)) s(side, of, company, other, entity)
      CROSS JOIN LATERAL jsonb_array_elements(kinds->s.entity) k WHERE k->>'source' IS NOT NULL GROUP BY 1, 2, 3 LOOP
    SELECT o#>'{openItem,source}' INTO d FROM jsonb_array_elements(catalog) o
      WHERE o->>'lifecycle' = 'active' AND o#>>'{openItem,bindingVersion}' = 'openItem.apply/v1' AND o#>>'{openItem,source,entityId}' = pair.credit LIMIT 1;
    SELECT format('WITH named AS (SELECT DISTINCT ON (p.company_id, p.party_record_id) p.company_id, p.party_record_id, p.counterparty_company_id FROM platform.intercompany_parties p
          WHERE (p.tenant_id, p.environment_id, p.side, p.party_entity_id) = ($1, $2, $3, $7) AND p.company_id = ANY($6) ORDER BY 1, 2, p.ended_at DESC NULLS FIRST),
        used AS MATERIALIZED (SELECT x.record, sum(x.used::numeric) AS amount FROM jsonb_to_recordset($9) x(paper uuid, record uuid, used text) WHERE x.paper IS NOT NULL GROUP BY 1)
      SELECT coalesce(jsonb_agg(jsonb_build_object(''company'', h.%I, ''other'', p.counterparty_company_id, ''side'', $8, ''record'', h.record_id, ''used'', coalesce(u.amount, 0)::text, ''credit'', $5)), ''[]'')
        FROM named p JOIN jsonb_to_recordset($4) a(company uuid, other uuid) ON (a.company, a.other) = (p.company_id, p.counterparty_company_id)
        JOIN north_star_module.%I h ON (h.tenant_id, h.environment_id, h.%I, h.%I) = ($1, $2, p.company_id, p.party_record_id)
        LEFT JOIN used u ON u.record = h.record_id WHERE h.archived_at IS NULL AND coalesce(h.%I > coalesce(u.amount, 0), true)', n#>>'{legalEntity,column}', n->>'physicalTableName', n#>>'{legalEntity,column}',
        r#>>'{relationColumn,physicalName}', (SELECT v->>'physicalName' FROM jsonb_array_elements(n->'columns') v WHERE v->>'canonicalFieldId' = d->>'totalFieldId')), r->>'targetEntityId' INTO uses, kind
      FROM jsonb_array_elements(storage->'entities') n, jsonb_array_elements(storage->'relations') r
      WHERE n->>'entityId' = pair.credit AND n->>'lifecycle' = 'active' AND r->>'relationId' = d->>'counterpartyRelationId';
    EXECUTE uses INTO part USING t, e, pair.side, pair.pairs, pair.credit, companies, kind, pair.of, credits;
    credits := credits || part;
    IF jsonb_array_length(credits) > most THEN RETURN '{"kind":"narrow"}'; END IF; END LOOP;
  -- All of them in one step: a search for each credit would go through the whole journal every time.
  SELECT coalesce(jsonb_agg(w.one ORDER BY w.record, w.paper), '[]') INTO credits FROM (
    SELECT c.record, c.paper, jsonb_build_object('company', c.company, 'paper', c.paper, 'other', c.other, 'side', c.side, 'used', c.used,
        'lines', coalesce(jsonb_agg(p.line ORDER BY p.day, p.entry_id, p.line_number) FILTER (WHERE p.line IS NOT NULL), '[]')) AS one
      FROM ROWS FROM (jsonb_to_recordset(credits) AS (company uuid, paper uuid, other uuid, side text, record uuid, used text, credit text)) WITH ORDINALITY
          c(company, paper, other, side, record, used, credit, n)
        LEFT JOIN (SELECT x.company_id, x.record_id, x.source_type_id, x.accounting_date AS day, l.entry_id, l.line_number, jsonb_build_object(
              'day', x.accounting_date, 'account_id', a.account_id, 'code', a.account_code, 'label', a.label, 'group', a.kind_role_id, 'class', o.role_class,
              'amount', (CASE WHEN (l.side = 'D') = (o.role_class = 'expense') THEN l.amount ELSE -l.amount END)::text) AS line
            FROM platform.ledger_entries x JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, x.company_id, x.entry_id)
            JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, x.company_id, l.account_id)
            JOIN platform.ledger_core_roles o ON o.role_id = a.kind_role_id
            WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.company_id = ANY(companies) AND x.accounting_date <= through_day AND o.role_class IN ('income', 'expense')
              AND x.source_type_id IN (SELECT v->>'credit' FROM jsonb_array_elements(credits) v)) p
          ON (p.company_id, p.record_id, p.source_type_id) = (c.company, c.record, c.credit)
      GROUP BY c.n, c.company, c.paper, c.other, c.side, c.record, c.used) w;
  RETURN jsonb_build_object('kind', 'goods', 'papers', papers, 'credits', credits, 'unbilled', unbilled,
    'steps', (SELECT coalesce(jsonb_agg(v ORDER BY v->>'at', v->>'kind' DESC, v->'into' = 'null', v->>'company', (v->>'n')::bigint), '[]') FROM jsonb_array_elements(steps) v),
    'stock', (SELECT coalesce(jsonb_object_agg(s.company_id, jsonb_build_object('account_id', a.account_id, 'code', a.account_code, 'label', a.label, 'group', a.kind_role_id, 'class', 'asset')), '{}')
      FROM platform.stock_accounting_companies s JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, s.company_id, s.asset_account)
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.company_id = ANY(companies)),
    'hidden', (SELECT coalesce(jsonb_agg(x), '[]') FROM unnest(companies) x WHERE x <> ALL(readable))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_together_goods(uuid[], uuid, bigint, text, date, jsonb, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_together_goods(uuid[], uuid, bigint, text, date, jsonb, uuid[]) TO north_star_runtime;
