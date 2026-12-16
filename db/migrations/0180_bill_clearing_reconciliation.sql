-- Private, read-only reconciliation of every receipt clearing account against
-- the journal, before any bill origin is admitted. It grants nothing, writes
-- nothing and admits no issuer. Scope is the trusted tenant and environment
-- and the named company on every join.
--
-- Designated receipt clearing accounts: the company's current clearing
-- account plus every account an entitlement was booked to (remaps keep their
-- history). Amounts are credit-positive minor units per account and currency.
-- An account with no line and no entitlement still returns one row with a
-- NULL currency and zero amounts.
--
-- A staged settlement whose claim has no posted journal is never treated as
-- relief on the books: it is reported as unposted and shows as a difference.

-- Every journal line on a designated account with each link that explains it.
-- A line with no link, or with more than one, is unmatched.
CREATE FUNCTION north_star_internal.bill_clearing_line_links(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,entry_id uuid,line_number integer,
  entry_kind text,credit_minor bigint,links text[])
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS MATERIALIZED (
    SELECT north_star_internal.trusted_tenant_id() AS t,
      north_star_internal.trusted_environment_id() AS e,company AS c
  ), accounts AS (
    SELECT b.clearing_account AS account_id FROM platform.stock_accounting_companies b,scope
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(scope.t,scope.e,scope.c)
    UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r,scope
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), lines AS (
    SELECT l.*,x.entry_kind,x.reverses_entry_id
    FROM platform.ledger_lines l JOIN accounts a USING(account_id)
    JOIN platform.ledger_entries x USING(tenant_id,environment_id,entry_id,company_id,currency_code)
    CROSS JOIN scope WHERE (l.tenant_id,l.environment_id,l.company_id)=(scope.t,scope.e,scope.c)
  ), receipts AS (
    -- The receipt credit the entitlement was booked with.
    SELECT r.original_entry_id AS entry_id,r.original_line_number AS line_number,'receipt' AS link
    FROM platform.stock_clearing_entitlements r JOIN lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=
         (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.original_line_number)
    WHERE l.account_id=r.clearing_account_id AND l.currency_code=r.currency_code
      AND l.side='C' AND l.amount=r.amount_minor
  ), booked AS (
    -- A retirement is booked once its mirror journal exists, either at once or
    -- through the release of a held mirror.
    SELECT x.*,r.clearing_account_id,r.amount_minor,r.original_line_number,
      coalesce(x.reversal_entry_id,rel.entry_id) AS booked_entry
    FROM platform.stock_clearing_retirements x
    JOIN platform.stock_clearing_entitlements r USING(tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=
         (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)
    CROSS JOIN scope WHERE (x.tenant_id,x.environment_id,x.company_id)=(scope.t,scope.e,scope.c)
  ), reversals AS (
    -- The mirror copies the original line order, so the debit sits at the
    -- entitlement's own clearing line number.
    SELECT b.booked_entry AS entry_id,b.original_line_number AS line_number,'reversal' AS link
    FROM booked b JOIN lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=
         (b.tenant_id,b.environment_id,b.company_id,b.booked_entry,b.original_line_number)
    WHERE l.account_id=b.clearing_account_id AND l.currency_code=b.currency_code
      AND l.side='D' AND l.amount=b.amount_minor
  ), claims AS (
    -- A bill journal is the posted disposition of the exact claim.
    SELECT h.tenant_id,h.environment_id,h.company_id,h.claim_id,d.entry_id
    FROM platform.bill_clearing_claims h JOIN platform.open_item_post_dispositions d
      ON (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
         (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,h.reason_code,h.grant_id)
    CROSS JOIN scope WHERE (h.tenant_id,h.environment_id,h.company_id)=(scope.t,scope.e,scope.c)
      AND d.entry_id IS NOT NULL
  ), relief AS (
    SELECT c.entry_id,r.clearing_account_id AS account_id,r.currency_code,
      -sum(s.clearing_minor) AS credit_minor
    FROM claims c JOIN platform.bill_clearing_settlements s
      USING(tenant_id,environment_id,company_id,claim_id)
    JOIN platform.stock_clearing_entitlements r USING(tenant_id,environment_id,company_id,movement_id)
    WHERE s.currency_code=r.currency_code
    GROUP BY c.entry_id,r.clearing_account_id,r.currency_code
  ), bills AS (
    -- The bill entry's lines on one account must equal the settlements the
    -- claim stored against entitlements on that account.
    SELECT l.entry_id,l.line_number,'bill' AS link FROM lines l JOIN relief f
      ON (f.entry_id,f.account_id,f.currency_code)=(l.entry_id,l.account_id,l.currency_code)
    WHERE f.credit_minor=(SELECT sum(CASE o.side WHEN 'C' THEN o.amount ELSE -o.amount END) FROM lines o
      WHERE (o.entry_id,o.account_id,o.currency_code)=(l.entry_id,l.account_id,l.currency_code))
  ), netted AS (
    -- An exact journal reversal, or a durable open-item issue and void pair,
    -- mirrors the same line with the opposite side. Both halves are netted.
    SELECT l.entry_id,l.line_number,'netted' AS link FROM lines l JOIN lines m
      ON (m.line_number,m.account_id,m.currency_code,m.amount)=(l.line_number,l.account_id,l.currency_code,l.amount)
     AND m.side<>l.side
    WHERE m.reverses_entry_id=l.entry_id OR l.reverses_entry_id=m.entry_id
      OR EXISTS (SELECT FROM platform.open_item_post_dispositions i
        JOIN platform.open_item_post_dispositions v
          USING(tenant_id,environment_id,company_id,entity_id,record_id,currency_code)
        WHERE (i.tenant_id,i.environment_id,i.company_id)=(l.tenant_id,l.environment_id,l.company_id)
          AND i.reason_code='openItem.issue' AND v.reason_code='openItem.void'
          AND ((i.entry_id,v.entry_id)=(l.entry_id,m.entry_id) OR (i.entry_id,v.entry_id)=(m.entry_id,l.entry_id)))
  ), links AS (
    SELECT * FROM receipts UNION ALL SELECT * FROM reversals
    UNION ALL SELECT * FROM bills UNION ALL SELECT DISTINCT * FROM netted
  )
  SELECT l.account_id,l.currency_code,l.entry_id,l.line_number,l.entry_kind,
    CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END,
    coalesce((SELECT array_agg(k.link ORDER BY k.link) FROM links k
      WHERE (k.entry_id,k.line_number)=(l.entry_id,l.line_number)),'{}')
  FROM lines l
$$;

-- Every row that does not reconcile, one per offending line, entitlement,
-- retirement or settlement. Nothing unmatched is folded into a total.
CREATE FUNCTION north_star_internal.bill_clearing_unmatched(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,problem text,entry_id uuid,line_number integer,
  movement_id uuid,settlement_id uuid,amount_minor bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS MATERIALIZED (
    SELECT north_star_internal.trusted_tenant_id() AS t,
      north_star_internal.trusted_environment_id() AS e,company AS c
  ), links AS MATERIALIZED (
    SELECT * FROM north_star_internal.bill_clearing_line_links(company)
  ), rights AS (
    SELECT r.* FROM platform.stock_clearing_entitlements r,scope
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), booked AS (
    SELECT x.movement_id,coalesce(x.reversal_entry_id,rel.entry_id) AS booked_entry
    FROM platform.stock_clearing_retirements x
    LEFT JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=
         (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)
    CROSS JOIN scope WHERE (x.tenant_id,x.environment_id,x.company_id)=(scope.t,scope.e,scope.c)
  ), settled AS (
    SELECT s.*,r.clearing_account_id,d.entry_id AS bill_entry
    FROM platform.bill_clearing_settlements s
    JOIN rights r USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,claim_id)
    LEFT JOIN platform.open_item_post_dispositions d
      ON (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
         (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,h.reason_code,h.grant_id)
  )
  SELECT k.account_id,k.currency_code,
    CASE WHEN cardinality(k.links)=0 THEN 'unexplainedLine' ELSE 'duplicateLink' END,
    k.entry_id,k.line_number,NULL::uuid,NULL::uuid,k.credit_minor
  FROM links k WHERE cardinality(k.links)<>1
  UNION ALL
  SELECT r.clearing_account_id,r.currency_code,'missingReceiptLine',r.original_entry_id,
    r.original_line_number,r.movement_id,NULL,r.amount_minor
  FROM rights r WHERE NOT EXISTS (SELECT FROM links k
    WHERE (k.entry_id,k.line_number)=(r.original_entry_id,r.original_line_number) AND 'receipt'=ANY(k.links))
  UNION ALL
  SELECT r.clearing_account_id,r.currency_code,'missingReversalLine',b.booked_entry,
    r.original_line_number,r.movement_id,NULL,-r.amount_minor
  FROM booked b JOIN rights r USING(movement_id)
  WHERE b.booked_entry IS NOT NULL AND NOT EXISTS (SELECT FROM links k
    WHERE (k.entry_id,k.line_number)=(b.booked_entry,r.original_line_number) AND 'reversal'=ANY(k.links))
  UNION ALL
  SELECT s.clearing_account_id,s.currency_code,
    CASE WHEN s.bill_entry IS NULL THEN 'unpostedSettlement' ELSE 'billMismatch' END,
    s.bill_entry,NULL,s.movement_id,s.settlement_id,-s.clearing_minor
  FROM settled s WHERE s.bill_entry IS NULL OR NOT EXISTS (SELECT FROM links k
    WHERE (k.entry_id,k.account_id,k.currency_code)=(s.bill_entry,s.clearing_account_id,s.currency_code)
      AND 'bill'=ANY(k.links))
$$;

-- One row per designated clearing account and currency.
--   expected_minor = entitlements - booked retirements - net settlements
--   difference     = ledger_minor - expected_minor
-- held_minor is retired stock whose mirror journal is still held; the credit
-- stays on the books until release. unbilled_minor is what suppliers have yet
-- to bill: entitlements less every retirement and every net settlement.
CREATE FUNCTION north_star_internal.bill_clearing_reconcile(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,ledger_minor bigint,opening_minor bigint,
  receipt_minor bigint,reversal_minor bigint,billed_minor bigint,netted_minor bigint,
  unexplained_minor bigint,entitlement_minor bigint,retired_minor bigint,held_minor bigint,
  settled_minor bigint,unbilled_minor bigint,expected_minor bigint,difference bigint,
  unmatched_count bigint,first_unmatched text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  WITH scope AS MATERIALIZED (
    SELECT north_star_internal.trusted_tenant_id() AS t,
      north_star_internal.trusted_environment_id() AS e,company AS c
  ), designated AS (
    SELECT b.clearing_account AS account_id FROM platform.stock_accounting_companies b,scope
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(scope.t,scope.e,scope.c)
    UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r,scope
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), links AS MATERIALIZED (
    SELECT * FROM north_star_internal.bill_clearing_line_links(company)
  ), problems AS MATERIALIZED (
    SELECT * FROM north_star_internal.bill_clearing_unmatched(company)
  ), rights AS (
    SELECT r.* FROM platform.stock_clearing_entitlements r,scope
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(scope.t,scope.e,scope.c)
  ), books AS (
    SELECT k.account_id,k.currency_code,sum(k.credit_minor) AS ledger,
      sum(k.credit_minor) FILTER (WHERE k.entry_kind='opening') AS opening,
      sum(k.credit_minor) FILTER (WHERE k.links='{receipt}') AS receipt,
      sum(k.credit_minor) FILTER (WHERE k.links='{reversal}') AS reversal,
      sum(k.credit_minor) FILTER (WHERE k.links='{bill}') AS billed,
      sum(k.credit_minor) FILTER (WHERE k.links='{netted}') AS netted,
      sum(k.credit_minor) FILTER (WHERE cardinality(k.links)<>1) AS unexplained
    FROM links k GROUP BY k.account_id,k.currency_code
  ), entitled AS (
    SELECT r.clearing_account_id AS account_id,r.currency_code,sum(r.amount_minor) AS minor
    FROM rights r GROUP BY 1,2
  ), retired AS (
    SELECT r.clearing_account_id AS account_id,r.currency_code,
      sum(r.amount_minor) FILTER (WHERE coalesce(x.reversal_entry_id,rel.entry_id) IS NOT NULL) AS booked,
      sum(r.amount_minor) FILTER (WHERE coalesce(x.reversal_entry_id,rel.entry_id) IS NULL) AS held
    FROM platform.stock_clearing_retirements x
    JOIN rights r USING(tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_releases rel
      ON (rel.tenant_id,rel.environment_id,rel.company_id,rel.transaction_id)=
         (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)
    GROUP BY 1,2
  ), settled AS (
    -- Voids carry negated rows, so the plain sum nets them. Account and
    -- currency come from the entitlement, never today's company mapping.
    SELECT r.clearing_account_id AS account_id,r.currency_code,sum(s.clearing_minor) AS minor
    FROM platform.bill_clearing_settlements s
    JOIN rights r USING(tenant_id,environment_id,company_id,movement_id)
    GROUP BY 1,2
  ), wrong AS (
    SELECT p.account_id,p.currency_code,count(*) AS n,
      min(p.problem||':'||coalesce(p.settlement_id,p.movement_id,p.entry_id)::text) AS first
    FROM problems p GROUP BY 1,2
  ), rows AS (
    SELECT a.account_id,c.currency_code FROM designated a
    LEFT JOIN (SELECT k.account_id,k.currency_code FROM links k
      UNION SELECT r.clearing_account_id,r.currency_code FROM rights r) c USING(account_id)
  ), totals AS (
    SELECT w.account_id,w.currency_code,coalesce(b.ledger,0) AS ledger,coalesce(b.opening,0) AS opening,
      coalesce(b.receipt,0) AS receipt,coalesce(b.reversal,0) AS reversal,coalesce(b.billed,0) AS billed,
      coalesce(b.netted,0) AS netted,coalesce(b.unexplained,0) AS unexplained,
      coalesce(n.minor,0) AS entitlement,coalesce(x.booked,0) AS booked,coalesce(x.held,0) AS held,
      coalesce(s.minor,0) AS settled,coalesce(p.n,0) AS problems,p.first
    FROM rows w
    LEFT JOIN books b ON (b.account_id,b.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN entitled n ON (n.account_id,n.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN retired x ON (x.account_id,x.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN settled s ON (s.account_id,s.currency_code)=(w.account_id,w.currency_code)
    LEFT JOIN wrong p ON (p.account_id,p.currency_code)=(w.account_id,w.currency_code)
  )
  SELECT account_id,currency_code,ledger::bigint,opening::bigint,receipt::bigint,reversal::bigint,
    billed::bigint,netted::bigint,unexplained::bigint,entitlement::bigint,booked::bigint,held::bigint,
    settled::bigint,(entitlement-booked-held-settled)::bigint,(entitlement-booked-settled)::bigint,
    (ledger-(entitlement-booked-settled))::bigint,problems::bigint,first
  FROM totals ORDER BY account_id,currency_code NULLS FIRST
$$;
REVOKE ALL ON FUNCTION north_star_internal.bill_clearing_line_links(uuid),
  north_star_internal.bill_clearing_unmatched(uuid),north_star_internal.bill_clearing_reconcile(uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
