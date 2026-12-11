-- ACCT-STATEMENTS-1: profit and loss over a civil-date range and the balance
-- sheet as at a civil date, per company and currency, beside ledger_report_page
-- (0106), whose signature and basis values are unchanged (design read amendment 1).
-- Same access function, same company predicates, same calendar and fiscal start,
-- one statement snapshot. Amounts are integer minor units, debit positive.
--
-- Period arithmetic (amendment 2): whole months come from ledger_balances only
-- when the month lies strictly inside [since_day, as_of]; the leading and the
-- trailing partial months are read from journal lines. A balance sheet has no
-- lower bound. Income and expense fold into two computed equity rows on the
-- balance sheet: prior years' earnings (before the fiscal start of as_of) and
-- current-year earnings, so every currency nets to zero by construction.
--
-- Coverage (amendment 5): "posted through" is the transaction start of the held
-- read, and the count of issues in the window whose open-item type declared no
-- posting. Issued documents that record no posting outcome at all are not
-- countable generically yet; the record names that as a stop.

CREATE FUNCTION platform.ledger_statement_page(company uuid, released uuid, pinned_fence bigint, epoch text,
  shape text, since_day date, as_of date, unit text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  cal record; fiscal date; next_month date; whole_from date; whole_until date; books date; closed date; counter bigint;
  unposted bigint; meta jsonb; answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start, c.closed_through, n.last_number INTO books, closed, counter
    FROM platform.ledger_companies c JOIN platform.ledger_entry_counters n USING (tenant_id,environment_id,company_id)
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL OR counter IS NULL THEN RETURN NULL; END IF;
  as_of := coalesce(as_of,north_star_internal.ledger_business_day(company,statement_timestamp()));
  IF shape IS NULL OR shape NOT IN ('profitLoss','balanceSheet') OR NOT isfinite(as_of) THEN RETURN NULL; END IF;
  IF unit IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=unit) THEN RETURN NULL; END IF;
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,as_of);
  IF NOT FOUND THEN RETURN NULL; END IF;
  fiscal := north_star_internal.ledger_fiscal_start(as_of,cal.fiscal_month);
  IF shape='profitLoss' THEN since_day := coalesce(since_day,fiscal);
  ELSIF since_day IS NOT NULL THEN RETURN NULL; END IF;
  IF shape='profitLoss' AND (NOT isfinite(since_day) OR since_day>as_of) THEN RETURN NULL; END IF;
  -- A month is whole when it starts on or after since_day and ends on or before as_of.
  next_month := since_day-extract(day FROM since_day)::integer+32;
  whole_from := CASE WHEN since_day IS NULL THEN date '-infinity'
    WHEN extract(day FROM since_day)=1 THEN since_day
    ELSE next_month-(extract(day FROM next_month)::integer-1) END;
  whole_until := as_of+1-(extract(day FROM as_of+1)::integer-1);
  SELECT count(*) INTO unposted FROM (SELECT FROM platform.open_item_post_dispositions d
    JOIN platform.open_item_approval_grants g USING (tenant_id,environment_id,grant_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,company) AND d.reason_code='openItem.issue'
      AND d.not_posted='undeclared' AND (unit IS NULL OR d.currency_code=unit)
      AND CASE WHEN g.consumed_at IS NOT NULL THEN north_star_internal.ledger_business_day(company,g.consumed_at) END
        BETWEEN coalesce(since_day,date '-infinity') AND as_of
    LIMIT 10001) counted;
  meta := jsonb_build_object('company',company,'shape',shape,'from',since_day,'asOf',as_of,'fiscal',fiscal,
    'booksStart',books,'closedThrough',closed,'calendar',cal.calendar_id,'calendarVersion',cal.version,'zone',cal.zone,
    'boundary',cal.boundary,'postedThrough',transaction_timestamp(),'readInstant',statement_timestamp(),
    'entryCounter',counter::text,'unposted',unposted);
  WITH months AS MATERIALIZED (
    SELECT b.account_id,b.currency_code,b.accounting_month AS day,b.debit_total::numeric-b.credit_total::numeric AS net
    FROM platform.ledger_balances b
    WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
      AND b.accounting_month>=whole_from AND b.accounting_month<whole_until
      AND (unit IS NULL OR b.currency_code=unit)
    LIMIT 10001
  ), edges AS MATERIALIZED (
    SELECT l.account_id,l.currency_code,x.accounting_date AS day,
      CASE l.side WHEN 'D' THEN l.amount::numeric ELSE -l.amount::numeric END AS net
    FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company)
      AND x.accounting_date BETWEEN coalesce(since_day,date '-infinity') AND as_of
      AND (x.accounting_date<whole_from OR x.accounting_date>=whole_until)
      AND (unit IS NULL OR x.currency_code=unit)
    LIMIT 10001
  ), budget AS (
    SELECT (SELECT count(*) FROM months)+(SELECT count(*) FROM edges)<=10000 AS ok
  ), classified AS (
    SELECT f.currency_code,u.minor_unit,f.account_id,a.account_code,a.label,r.role_class,a.kind_role_id,f.day,f.net,
      r.role_class IN ('income','expense') AS flow
    FROM (SELECT * FROM months UNION ALL SELECT * FROM edges) f
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,f.account_id)
    JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
    JOIN platform.ledger_currencies u ON u.currency_code=f.currency_code
    WHERE (SELECT ok FROM budget)
  ), folded AS (
    SELECT currency_code,minor_unit,net,
      CASE WHEN flow THEN NULL ELSE account_id END AS account_id,
      CASE WHEN flow THEN '' ELSE account_code END AS code,
      CASE WHEN NOT flow THEN label WHEN day<fiscal THEN 'Prior years’ earnings' ELSE 'Current-year earnings' END AS label,
      CASE WHEN flow THEN 'equity' ELSE role_class END AS class,
      CASE WHEN NOT flow THEN kind_role_id WHEN day<fiscal THEN 'priorEarnings' ELSE 'currentEarnings' END AS role
    FROM classified WHERE shape='balanceSheet'
    UNION ALL
    SELECT currency_code,minor_unit,net,account_id,account_code,label,role_class,kind_role_id
    FROM classified WHERE shape='profitLoss' AND role_class IN ('income','expense')
  ), grouped AS MATERIALIZED (
    SELECT currency_code,minor_unit,account_id,code,label,class,role,sum(net)::text AS net
    FROM folded GROUP BY 1,2,3,4,5,6,7 LIMIT 501
  )
  SELECT CASE WHEN NOT budget.ok OR (SELECT count(*) FROM grouped)>500 THEN '{"kind":"narrow"}'::jsonb ELSE
    jsonb_build_object('kind','page','meta',meta,'rows',coalesce((SELECT jsonb_agg(to_jsonb(g)
      ORDER BY currency_code COLLATE "C",account_id IS NULL,code COLLATE "C",role COLLATE "C",account_id) FROM grouped g),'[]')) END
    INTO answer FROM budget;
  IF octet_length(answer::text)>2097152 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION platform.ledger_statement_page(uuid,uuid,bigint,text,text,date,date,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_statement_page(uuid,uuid,bigint,text,text,date,date,text) TO north_star_runtime;
