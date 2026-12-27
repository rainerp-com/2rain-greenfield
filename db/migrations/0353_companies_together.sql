-- INTERCO-REPORT-1: the statements of several companies side by side, and what
-- stands between them. Two functions that only read; no table, role,
-- permission, ledger role or account kind. Provisional number; the join
-- renumbers.
--
-- 1. Who: exactly who may open the statements of each company today: the engine
--    right of every ledger report (0106) AND the application's own permission
--    for its journal inquiry (0318), both in that company, which is live, on
--    the pinned release and the current policy epoch. The engine right alone
--    also comes with closing the books and with steps between companies, and
--    opens nothing here. One company that fails refuses the whole, and the
--    answer (NULL) does not say which one or why.
-- 2. A company's figures are the answers of platform.ledger_statement_page
--    (0187), called once for each statement. Nothing of it is stated again, so
--    a company's column can never differ from its own statement. All of it is
--    one statement of the database, so one snapshot.
-- 3. More than one currency among the companies is refused by name, before any
--    figure is given. Nothing is converted.
-- 4. `pairs`: the accounts two of the chosen companies set for each other
--    (0185). `steps`: the entries of a step between two of them (and of its
--    undoing) where one side's chosen account is an income and the other's a
--    cost, by the day of the entry. The reader adds up; ordinary documents are
--    not linked and are not here.
CREATE FUNCTION platform.ledger_together_companies(candidates uuid[], released uuid, pinned_fence bigint, epoch text)
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE queries jsonb := north_star_internal.tax_report_queries(released); BEGIN
  RETURN (SELECT coalesce(array_agg(c.company ORDER BY c.at),'{}') FROM unnest(candidates) WITH ORDINALITY c(company,at)
    WHERE platform.ledger_report_access(c.company,released,pinned_fence,epoch)
      AND north_star_internal.tax_report_may_read(c.company,queries)); END $$;

CREATE FUNCTION platform.ledger_companies_together(companies uuid[], released uuid, pinned_fence bigint, epoch text,
  since_day date, through_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  most constant integer := 500; c uuid; income jsonb; balance jsonb; held jsonb; every jsonb := '[]'; units jsonb := '[]';
  waiting jsonb; pairs jsonb; steps jsonb; BEGIN
  IF companies IS NULL OR cardinality(companies) NOT BETWEEN 2 AND 50 OR array_position(companies,NULL) IS NOT NULL
     OR (SELECT count(DISTINCT x) FROM unnest(companies) x) <> cardinality(companies)
     OR since_day IS NULL OR through_day IS NULL OR NOT isfinite(since_day) OR NOT isfinite(through_day) OR since_day > through_day
    THEN RETURN NULL; END IF;
  IF platform.ledger_together_companies(companies,released,pinned_fence,epoch) IS DISTINCT FROM companies THEN RETURN NULL; END IF;
  SELECT jsonb_agg(x.company ORDER BY x.at) INTO waiting FROM unnest(companies) WITH ORDINALITY x(company,at)
    WHERE NOT EXISTS (SELECT FROM platform.ledger_companies b
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,x.company) AND b.books_start IS NOT NULL);
  IF waiting IS NOT NULL THEN RETURN jsonb_build_object('kind','booksNotStarted','companies',waiting); END IF;
  FOREACH c IN ARRAY companies LOOP
    income := platform.ledger_statement_page(c,released,pinned_fence,epoch,'income',through_day,since_day,NULL,NULL);
    balance := platform.ledger_statement_page(c,released,pinned_fence,epoch,'balance',through_day,since_day,NULL,NULL);
    IF income IS NULL OR balance IS NULL THEN RETURN '{"kind":"failed"}'; END IF;
    IF income->>'kind' <> 'statement' OR balance->>'kind' <> 'statement' THEN
      RETURN jsonb_build_object('kind','narrow','companies',jsonb_build_array(c)); END IF;
    SELECT coalesce(jsonb_agg(DISTINCT r->>'currency_code'),'[]') INTO held
      FROM jsonb_array_elements((income->'rows')||(balance->'rows')) r WHERE r->>'current' <> '0';
    units := units || jsonb_build_object('company',c,'currencies',held);
    every := every || jsonb_build_object('company',c,'income',income,'balance',balance); END LOOP;
  IF (SELECT count(DISTINCT k) FROM jsonb_array_elements(units) u, jsonb_array_elements_text(u->'currencies') k) > 1 THEN
    RETURN jsonb_build_object('kind','currencies','companies',units); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('company',d.company_id,'other',d.counterparty_company_id,
      'dueFrom',d.due_from_account_id,'dueTo',d.due_to_account_id) ORDER BY d.company_id,d.counterparty_company_id),'[]') INTO pairs
    FROM platform.ledger_intercompany_accounts d
    WHERE (d.tenant_id,d.environment_id)=(t,e) AND d.company_id=ANY(companies) AND d.counterparty_company_id=ANY(companies);
  WITH booked AS (
    SELECT s.transaction_id,v.undone,s.currency_code,v.entry_id,v.other_id,v.company,v.other
      FROM platform.ledger_intercompany_transactions s
      LEFT JOIN platform.ledger_intercompany_reversals r USING (tenant_id,environment_id,transaction_id)
      CROSS JOIN LATERAL (VALUES (false,s.from_entry_id,s.to_entry_id,s.from_company_id,s.to_company_id),
        (true,r.from_entry_id,r.to_entry_id,s.from_company_id,s.to_company_id)) v(undone,entry_id,other_id,company,other)
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.from_company_id=ANY(companies) AND s.to_company_id=ANY(companies)
        AND v.entry_id IS NOT NULL
        AND s.currency_code IN (SELECT k FROM jsonb_array_elements(units) u, jsonb_array_elements_text(u->'currencies') k)
  ), sides AS (
    -- The chosen account of each side: the pair's own accounts are never an income or a cost.
    SELECT b.transaction_id,b.undone,x.accounting_date AS day,w.leads,x.company_id,o.role_class,
      jsonb_build_object('company',x.company_id,'account_id',a.account_id,'code',a.account_code,'label',a.label,
        'group',a.kind_role_id,'class',o.role_class,'amount',
        (CASE WHEN (l.side='D')=(o.role_class='expense') THEN l.amount ELSE -l.amount END)::text) AS side
      FROM booked b CROSS JOIN LATERAL (VALUES (true,b.entry_id,b.company),(false,b.other_id,b.other)) w(leads,entry_id,company)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id)=(t,e,w.entry_id,w.company)
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,x.company_id,x.entry_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,x.company_id,l.account_id)
      JOIN platform.ledger_core_roles o ON o.role_id=a.kind_role_id
      WHERE o.role_class IN ('income','expense') AND x.accounting_date BETWEEN since_day AND through_day
  ), twice AS (
    SELECT f.transaction_id,f.undone,f.day,f.side AS one,g.side AS two FROM sides f JOIN sides g USING (transaction_id,undone)
      WHERE f.leads AND NOT g.leads AND f.role_class <> g.role_class
  )
  SELECT CASE WHEN count(*) <= most THEN coalesce(jsonb_agg(jsonb_build_object('step',transaction_id,'undone',undone,'day',day,
      'sides',jsonb_build_array(one,two)) ORDER BY day,transaction_id,undone),'[]') END INTO steps FROM twice;
  IF steps IS NULL THEN RETURN jsonb_build_object('kind','narrow','companies','[]'::jsonb); END IF;
  RETURN jsonb_build_object('kind','together','from',since_day,'through',through_day,'readInstant',statement_timestamp(),
    'companies',every,'pairs',pairs,'steps',steps); END $$;
REVOKE ALL ON FUNCTION platform.ledger_together_companies(uuid[],uuid,bigint,text),
  platform.ledger_companies_together(uuid[],uuid,bigint,text,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_together_companies(uuid[],uuid,bigint,text),
  platform.ledger_companies_together(uuid[],uuid,bigint,text,date,date) TO north_star_runtime;
