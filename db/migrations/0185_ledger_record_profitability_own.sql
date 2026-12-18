-- JOB-PROFITABILITY-2. A record's own profitability no longer depends on any
-- other record (JOB-PROFITABILITY-1 review, ruling 4): the company report
-- (ledger_read_cost_object_pl) withholds itself when ANY linked record in the
-- company is archived or unreadable, so one archived job blanked every other
-- job's panel. The record page now reads only its own lines and checks them
-- itself, and says which kinds of posting its figures come from.
--
-- Two checks, each with its own expected-red control, withhold the breakdown:
--   complete: every line of this company that names this record is on an
--             income or expense account (the writer and the role guard only
--             ever store such links, so a balance-sheet line naming the
--             record means the figures would silently leave it out);
--   tied:     for every account and currency this record touches, the sum of
--             the company's posted lines equals ledger_balances month by month.
--
-- Visibility is unchanged from 0102/0184: the company journal read, the active
-- release, the released exact get and this record's company-scoped target
-- read. Other records' visibility is irrelevant here. Lines match on the
-- member's fields (a stored member with an extra key still matches), only in
-- the entry company. Reversals are separate lines and net, never removed.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; target_sql text; visible boolean; complete boolean; tied boolean; cutover timestamptz;
  member jsonb := jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record_id::text));
  posting_cap constant integer := 200; answer jsonb; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN RETURN NULL; END IF;
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(catalog->'types') d WHERE d->>'entityId'=entity AND d#>>'{read,queryId}'=query_id)
    THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,entity);
  IF target_sql IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO visible USING t,e,company,record_id;
  IF NOT visible THEN RETURN NULL; END IF;
  SELECT NOT EXISTS (SELECT FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      LEFT JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') INTO complete;
  IF NOT complete THEN RETURN jsonb_build_object('status','withheld'); END IF;
  WITH touched AS (
    SELECT DISTINCT l.account_id,l.currency_code FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
  ), summed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN touched USING (account_id,currency_code)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total AS debits,b.credit_total AS credits
      FROM platform.ledger_balances b JOIN touched USING (account_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING (account_id,currency_code,month)
    WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debits,balances.credits)) INTO tied;
  IF NOT tied THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  -- One pass over this record's lines (amount keeps ledger_lines' bigint).
  WITH rl AS MATERIALIZED (
    SELECT l.entry_id,l.line_number,x.entry_number,x.accounting_date,x.entry_kind,x.reason_code,l.currency_code,c.minor_unit,
      a.account_code,a.label AS account_label,a.kind_role_id AS role_id,r.role_class,l.side,l.amount,
      CASE WHEN (r.role_class='income') = (l.side='C') THEN l.amount ELSE -l.amount END AS signed
      FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=l.currency_code
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IN ('income','expense')
  )
  SELECT jsonb_build_object('status','available','cutover',cutover,
    'months',(SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency_code,
        'income',round(income / power(10::numeric,minor_unit),minor_unit)::text,
        'expense',round(expense / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY month,currency_code),'[]')
      FROM (SELECT accounting_date-(extract(day FROM accounting_date)::int-1) AS month,currency_code,minor_unit,
          sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS income,
          sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS expense FROM rl GROUP BY 1,2,3) m),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'class',role_class,'group',role_id,
        'accountCode',account_code,'accountLabel',account_label,
        'amount',round(minor / power(10::numeric,minor_unit),minor_unit)::text)
        ORDER BY currency_code,role_class DESC,role_id,account_code),'[]')
      FROM (SELECT currency_code,minor_unit,role_class,role_id,account_code,account_label,sum(signed) AS minor
        FROM rl GROUP BY 1,2,3,4,5,6) g),
    'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,
        'revenue',round(revenue / power(10::numeric,minor_unit),minor_unit)::text,
        'cost',round(cost / power(10::numeric,minor_unit),minor_unit)::text,
        'margin',round((revenue - cost) / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY currency_code),'[]')
      FROM (SELECT currency_code,minor_unit,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
        sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM rl GROUP BY 1,2) g),
    'postings',(SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',entry_id,'entryNumber',entry_number::text,'line',line_number,
        'day',accounting_date,'kind',entry_kind,'accountCode',account_code,'currency',currency_code,
        'side',CASE side WHEN 'D' THEN 'debit' ELSE 'credit' END,
        'amount',round(amount / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY entry_number,line_number),'[]')
      FROM (SELECT * FROM rl ORDER BY entry_number,line_number LIMIT posting_cap) p),
    'postingsTruncated',(SELECT count(*) FROM rl) > posting_cap,
    -- What the figures are made of: 'document' for invoice and bill postings
    -- (open-item issue and void), 'journal' for everything else.
    'sources',(SELECT coalesce(jsonb_agg(DISTINCT CASE WHEN reason_code LIKE 'openItem.%' THEN 'document' ELSE 'journal' END),'[]')
      FROM rl))
    INTO answer;
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text) TO north_star_module_runtime;
