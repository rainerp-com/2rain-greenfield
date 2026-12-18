-- JOB-PROFITABILITY-1. A record an owner declared as a cost object (Customize:
-- declareJournalCostObject) shows its profitability on its own released get:
-- revenue and cost by account group (the account's kind role) and account, the
-- margin per currency, and the posted journal lines behind them. It names no
-- record type and posts nothing.
--
-- Reconciliation: the per-account figures are recomputed from this record's
-- posted lines and must equal the record's rows of ledger_read_cost_object_pl,
-- which itself withholds unless every income and expense account ties to
-- ledger_balances. Any difference withholds the whole breakdown.
--
-- Visibility is unchanged from 0102: the company journal read, the active
-- release, the released exact get, the record's company-scoped target read and
-- every labelled member of the company report. Only lines of the entry company
-- whose stored dimension set contains this exact member are read; reversals are
-- separate lines and net to zero, never removed.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; target_sql text; visible boolean; report jsonb; months jsonb;
  member jsonb := jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record_id::text);
  posting_cap constant integer := 200; reconciled boolean; accounts jsonb; totals jsonb; postings jsonb;
  posting_count bigint; lines jsonb; BEGIN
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
  report := platform.ledger_read_cost_object_pl(company,'0001-01-01','9999-12-01');
  IF report->>'status' <> 'available' THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('month',v->>'month','currency',v->>'currency',
      'income',round((v->>'incomeMinor')::numeric / power(10::numeric,c.minor_unit),c.minor_unit)::text,
      'expense',round((v->>'expenseMinor')::numeric / power(10::numeric,c.minor_unit),c.minor_unit)::text)
      ORDER BY v->>'month',v->>'currency'),'[]') INTO months
    FROM jsonb_array_elements(report->'rows') v JOIN platform.ledger_currencies c ON c.currency_code=v->>'currency'
    WHERE v#>>'{costObject,entityId}'=entity AND v#>>'{costObject,recordId}'=record_id::text;
  SELECT coalesce(jsonb_agg(jsonb_build_object('entry_id',l.entry_id,'line_number',l.line_number,
      'entry_number',x.entry_number,'accounting_date',x.accounting_date,'entry_kind',x.entry_kind,
      'currency_code',l.currency_code,'minor_unit',c.minor_unit,'account_code',a.account_code,'account_label',a.label,
      'role_id',a.kind_role_id,'role_class',r.role_class,'side',l.side,'amount',l.amount,
      'signed',CASE WHEN (r.role_class='income') = (l.side='C') THEN l.amount ELSE -l.amount END)),'[]') INTO lines
      FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=l.currency_code
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> jsonb_build_array(member)
        AND r.role_class IN ('income','expense');
  WITH by_currency AS (
    SELECT currency_code,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
      sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM jsonb_to_recordset(lines) AS p(entry_id uuid,line_number integer,
        entry_number bigint,accounting_date date,entry_kind text,currency_code text,minor_unit integer,account_code text,
        account_label text,role_id text,role_class text,side text,amount bigint,signed bigint) GROUP BY 1
  ), from_report AS (
    SELECT v->>'currency' AS currency_code,sum((v->>'incomeMinor')::numeric) AS revenue,
      sum((v->>'expenseMinor')::numeric) AS cost FROM jsonb_array_elements(report->'rows') v
      WHERE v->'costObject' = member GROUP BY 1
  )
  SELECT NOT EXISTS (SELECT FROM by_currency FULL JOIN from_report USING(currency_code)
    WHERE (by_currency.revenue,by_currency.cost) IS DISTINCT FROM (from_report.revenue,from_report.cost)) INTO reconciled;
  IF NOT reconciled THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'class',role_class,'group',role_id,
      'accountCode',account_code,'accountLabel',account_label,
      'amount',round(minor / power(10::numeric,minor_unit),minor_unit)::text)
      ORDER BY currency_code,role_class DESC,role_id,account_code),'[]') INTO accounts
    FROM (SELECT currency_code,minor_unit,role_class,role_id,account_code,account_label,sum(signed) AS minor
      FROM jsonb_to_recordset(lines) AS p(entry_id uuid,line_number integer,
        entry_number bigint,accounting_date date,entry_kind text,currency_code text,minor_unit integer,account_code text,
        account_label text,role_id text,role_class text,side text,amount bigint,signed bigint) GROUP BY 1,2,3,4,5,6) g;
  SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,
      'revenue',round(revenue / power(10::numeric,minor_unit),minor_unit)::text,
      'cost',round(cost / power(10::numeric,minor_unit),minor_unit)::text,
      'margin',round((revenue - cost) / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY currency_code),'[]') INTO totals
    FROM (SELECT currency_code,minor_unit,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
      sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM jsonb_to_recordset(lines) AS p(entry_id uuid,line_number integer,
        entry_number bigint,accounting_date date,entry_kind text,currency_code text,minor_unit integer,account_code text,
        account_label text,role_id text,role_class text,side text,amount bigint,signed bigint) GROUP BY 1,2) g;
  posting_count := jsonb_array_length(lines);
  SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',entry_id,'entryNumber',entry_number::text,'line',line_number,
      'day',accounting_date,'kind',entry_kind,'accountCode',account_code,'currency',currency_code,
      'side',CASE side WHEN 'D' THEN 'debit' ELSE 'credit' END,
      'amount',round(amount / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY entry_number,line_number),'[]')
    INTO postings FROM (SELECT * FROM jsonb_to_recordset(lines) AS p(entry_id uuid,line_number integer,
        entry_number bigint,accounting_date date,entry_kind text,currency_code text,minor_unit integer,account_code text,
        account_label text,role_id text,role_class text,side text,amount bigint,signed bigint) ORDER BY entry_number,line_number LIMIT posting_cap) p;
  RETURN jsonb_build_object('status','available','cutover',report->>'cutover','months',months,'accounts',accounts,
    'totals',totals,'postings',postings,'postingsTruncated',posting_count > posting_cap); END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text) TO north_star_module_runtime;
