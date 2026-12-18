-- JOB-PROFITABILITY-2 (FIN-STATEMENTS). An income statement and a balance
-- sheet for one company, each beside the period before it, as two more outputs
-- of the journal inquiry read model (the same owner-declarable report queries
-- as the trial balance and general-ledger detail). It posts nothing and adds no
-- grant: it runs under the same gate as ledger_report_page
-- (ledger_report_access: journal read in the company, the pinned release and
-- fence, the current policy epoch, a live company).
--
-- Periods. The current period is from..through (from defaults to the start of
-- the fiscal year of through). The prior period is the same number of days
-- immediately before it. The balance sheet is as at through, compared with the
-- day before from.
--
-- Figures are recomputed from posted lines of this company only. Each account
-- reads in its natural sign: income credits less debits, expense debits less
-- credits, asset debits less credits, liability and equity credits less debits.
-- The balance sheet carries earnings not yet closed into equity (every income
-- and expense line up to the date) so it balances by construction; its check
-- row proves that per currency instead of assuming it.
--
-- Record filter (income statement only, ruling 7): one record ID; it must be a
-- live record of a declared cost-object type that the viewer may read in this
-- company, or the statement is hidden. Lines match on the member's fields.
CREATE FUNCTION platform.ledger_statement_page(company uuid, released uuid, pinned_fence bigint, epoch text,
  statement text, through_day date, since_day date, unit text, filter_record uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; cal record; span integer; prior_through date; prior_since date;
  catalog jsonb; storage jsonb; kind jsonb; target_sql text; visible boolean; label text; member jsonb; record_label text;
  answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start,c.closed_through INTO books,closed FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL THEN RETURN NULL; END IF;
  through_day := coalesce(through_day,north_star_internal.ledger_business_day(company,statement_timestamp()));
  IF statement IS NULL OR statement NOT IN ('income','balance') OR NOT isfinite(through_day)
     OR (filter_record IS NOT NULL AND statement <> 'income') THEN RETURN NULL; END IF;
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,through_day);
  IF NOT FOUND THEN RETURN NULL; END IF;
  since_day := coalesce(since_day,north_star_internal.ledger_fiscal_start(through_day,cal.fiscal_month));
  IF NOT isfinite(since_day) OR since_day > through_day OR since_day <= date '0001-01-01' THEN RETURN NULL; END IF;
  IF unit IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=unit) THEN RETURN NULL; END IF;
  span := through_day - since_day + 1;
  prior_through := since_day - 1;
  prior_since := greatest(since_day - span,date '0001-01-01');
  IF filter_record IS NOT NULL THEN
    catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    FOR kind IN SELECT d FROM jsonb_array_elements(coalesce(catalog->'types','[]')) d ORDER BY d->>'entityId' COLLATE "C" LOOP
      target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,kind->>'entityId');
      CONTINUE WHEN target_sql IS NULL;
      EXECUTE target_sql INTO label USING t,e,company,filter_record;
      CONTINUE WHEN label IS NULL;
      IF member IS NOT NULL THEN RETURN NULL; END IF;
      member := jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',kind->>'entityId','recordId',filter_record::text));
      record_label := label; END LOOP;
    IF member IS NULL THEN RETURN NULL; END IF; END IF;
  WITH lines AS MATERIALIZED (
    SELECT l.account_id,l.currency_code,x.accounting_date AS day,
      CASE l.side WHEN 'D' THEN l.amount::numeric ELSE -l.amount::numeric END AS net
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND (unit IS NULL OR x.currency_code=unit)
        AND x.accounting_date <= through_day
        AND (statement='balance' OR x.accounting_date >= prior_since)
        AND (member IS NULL OR s.members @> member)
  ), classified AS (
    SELECT f.*,a.account_code,a.label,a.kind_role_id,r.role_class,u.minor_unit,
      CASE WHEN r.role_class IN ('asset','expense') THEN 1 ELSE -1 END AS sign
      FROM lines f JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,f.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies u USING (currency_code)
  ), accounts AS (
    SELECT currency_code,minor_unit,role_class,kind_role_id,account_id,account_code,label,
      sum(CASE WHEN statement='income' AND day >= since_day THEN sign*net
               WHEN statement='balance' THEN sign*net ELSE 0 END) AS current,
      sum(CASE WHEN statement='income' AND day <= prior_through THEN sign*net
               WHEN statement='balance' AND day <= prior_through THEN sign*net ELSE 0 END) AS prior
      FROM classified
      WHERE (statement='income') = (role_class IN ('income','expense'))
      GROUP BY 1,2,3,4,5,6,7
  ), earnings AS (
    -- Balance sheet only: income less expense up to each date, inside equity.
    SELECT currency_code,minor_unit,sum(-net) AS current,sum(CASE WHEN day <= prior_through THEN -net ELSE 0 END) AS prior
      FROM classified WHERE statement='balance' AND role_class IN ('income','expense') GROUP BY 1,2
  ), shown AS (
    SELECT currency_code,minor_unit,role_class AS class,kind_role_id AS group_id,account_id,account_code AS code,label,current,prior
      FROM accounts WHERE current <> 0 OR prior <> 0
    UNION ALL
    SELECT currency_code,minor_unit,'equity',NULL,NULL,'','Earnings not yet closed',current,prior
      FROM earnings WHERE current <> 0 OR prior <> 0
  ), totals AS (
    SELECT currency_code,minor_unit,
      sum(CASE WHEN class='income' THEN current ELSE 0 END) AS income_now,
      sum(CASE WHEN class='income' THEN prior ELSE 0 END) AS income_before,
      sum(CASE WHEN class='expense' THEN current ELSE 0 END) AS expense_now,
      sum(CASE WHEN class='expense' THEN prior ELSE 0 END) AS expense_before,
      sum(CASE WHEN class='asset' THEN current ELSE 0 END) AS asset_now,
      sum(CASE WHEN class='asset' THEN prior ELSE 0 END) AS asset_before,
      sum(CASE WHEN class IN ('liability','equity') THEN current ELSE 0 END) AS claims_now,
      sum(CASE WHEN class IN ('liability','equity') THEN prior ELSE 0 END) AS claims_before
      FROM shown GROUP BY 1,2
  )
  SELECT CASE WHEN (SELECT count(*) FROM shown) > 500 THEN '{"kind":"narrow"}'::jsonb ELSE jsonb_build_object('kind','statement',
    'meta',jsonb_build_object('company',company,'statement',statement,'from',since_day,'through',through_day,
      'priorFrom',CASE WHEN statement='income' THEN prior_since END,'priorThrough',prior_through,
      'booksStart',books,'closedThrough',closed,'zone',cal.zone,'boundary',cal.boundary,
      'record',filter_record,'recordLabel',record_label,'readInstant',statement_timestamp()),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('currency_code',currency_code,'minor_unit',minor_unit,'class',class,
        'group',group_id,'account_id',account_id,'code',code,'label',label,'current',current::text,'prior',prior::text)
        ORDER BY currency_code COLLATE "C",CASE class WHEN 'income' THEN 1 WHEN 'expense' THEN 2 WHEN 'asset' THEN 3
          WHEN 'liability' THEN 4 ELSE 5 END,account_id IS NULL,code COLLATE "C",account_id) FROM shown),'[]'),
    'totals',coalesce((SELECT jsonb_agg(jsonb_build_object('currency_code',currency_code,'minor_unit',minor_unit,
        'income',jsonb_build_array(income_now::text,income_before::text),
        'expense',jsonb_build_array(expense_now::text,expense_before::text),
        'net',jsonb_build_array((income_now-expense_now)::text,(income_before-expense_before)::text),
        'assets',jsonb_build_array(asset_now::text,asset_before::text),
        'claims',jsonb_build_array(claims_now::text,claims_before::text),
        'difference',jsonb_build_array((asset_now-claims_now)::text,(asset_before-claims_before)::text))
        ORDER BY currency_code COLLATE "C") FROM totals),'[]')) END INTO answer;
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION platform.ledger_statement_page(uuid,uuid,bigint,text,text,date,date,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_statement_page(uuid,uuid,bigint,text,text,date,date,text,uuid) TO north_star_runtime;
