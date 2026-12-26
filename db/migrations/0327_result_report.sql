-- SHOP-RESULT-1B: income and cost of one period, a column for each shop, department
-- or place the company keeps apart (0325). Two reads beside the income statement
-- (0187), which stays as it is. They post nothing and add no right: the gate is
-- the statement's own (ledger_report_access), and who may not read the list of
-- shops is told so and gets no record of it.
--
-- The whole and its parts come from the same rows in one read. The marks are read
-- once for each set and then joined, never once for each line. Both reads are planned
-- for the company and the days they are asked for: a plan made for any company reads
-- the lines of a large one entry by entry.
--
-- `origin` says which door booked an amount without a mark, for the doors that can
-- name none yet: goods, the bank, assets, posting rules, a step between two
-- companies. An amount of any other door had a paper or a journal that named none.

-- The kind with this ID, named by the company, whose list this person may read.
-- {} when there is none, null when the list is not theirs to read.
CREATE FUNCTION north_star_internal.ledger_result_kind(company uuid, released uuid, wanted text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT CASE WHEN north_star_internal.ledger_may(company, d#>>'{read,permissionId}', d#>>'{read,resourceId}')
      THEN d ELSE 'null'::jsonb END
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{ledgerDimensions,kinds}') d
    WHERE d->>'dimensionId' = wanted AND d ? 'label'), '{}') $$;

CREATE FUNCTION platform.ledger_result_page(company uuid, released uuid, pinned_fence bigint, epoch text,
  wanted text, through_day date, since_day date, unit text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET plan_cache_mode = force_custom_plan AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; cal record; kind jsonb; answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  kind := north_star_internal.ledger_result_kind(company,released,wanted);
  IF kind = '{}' THEN RETURN NULL; END IF;
  IF kind = 'null' THEN RETURN '{"kind":"listHidden"}'; END IF;
  -- The period, as 0187 works it out.
  SELECT c.books_start,c.closed_through INTO books,closed FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL THEN RETURN NULL; END IF;
  through_day := coalesce(through_day,north_star_internal.ledger_business_day(company,statement_timestamp()));
  IF NOT isfinite(through_day) THEN RETURN NULL; END IF;
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,through_day);
  IF NOT FOUND THEN RETURN NULL; END IF;
  since_day := coalesce(since_day,north_star_internal.ledger_fiscal_start(through_day,cal.fiscal_month));
  IF NOT isfinite(since_day) OR since_day > through_day OR since_day <= date '0001-01-01' THEN RETURN NULL; END IF;
  IF unit IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=unit) THEN RETURN NULL; END IF;
  WITH steps AS MATERIALIZED (
    SELECT unnest(ARRAY[i.from_entry_id,i.to_entry_id]) AS entry_id FROM platform.ledger_intercompany_transactions i
      WHERE (i.tenant_id,i.environment_id)=(t,e) AND company IN (i.from_company_id,i.to_company_id)
    UNION SELECT unnest(ARRAY[i.from_entry_id,i.to_entry_id]) FROM platform.ledger_intercompany_reversals i
      WHERE (i.tenant_id,i.environment_id)=(t,e) AND company IN (i.from_company_id,i.to_company_id)
  ), accounts AS MATERIALIZED (
    SELECT a.account_id,a.account_code AS code,a.label,a.kind_role_id,r.role_class AS class FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company)
  ), members AS MATERIALIZED (
    -- A set holds one member of a kind at most (0145), so no line is counted twice.
    SELECT s.set_id,m->>'recordId' AS record FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'=wanted
  ), entries AS MATERIALIZED (
    -- First, so that a month of long books reads the lines of that month only.
    SELECT y.entry_id,y.company_id,y.currency_code,y.accounting_date AS day,
      CASE WHEN y.reason_code LIKE 'stock.%' OR y.source_type_id LIKE 'northstar.stock:%' THEN 'goods'
        WHEN y.reason_code LIKE 'bank.%' AND y.source_type_id IS NULL THEN 'bank'
        WHEN y.reason_code LIKE 'fixedAsset.%' THEN 'assets'
        WHEN y.reason_code LIKE 'postingRule.%' THEN 'rules'
        WHEN y.entry_kind='manual' AND y.source_type_id IS NULL AND y.entry_id IN (SELECT i.entry_id FROM steps i) THEN 'companies' END AS origin
      FROM platform.ledger_entries y
      WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND y.accounting_date BETWEEN since_day AND through_day
  ), sums AS MATERIALIZED (
    -- A full join is never done line by line, whatever is guessed of the number of
    -- marks; a mark without a line has no account and is left out of `parts`.
    SELECT x.account_id,x.currency_code,m.record,CASE WHEN m.record IS NULL THEN x.origin END AS origin,min(x.day) AS first_day,
      sum(CASE x.side WHEN 'D' THEN x.amount::numeric ELSE -x.amount::numeric END) AS net
      FROM (SELECT l.account_id,l.currency_code,l.side,l.amount,l.dimension_set_id,n.day,n.origin
          FROM entries n JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)=
            (t,e,n.entry_id,n.company_id,n.currency_code)
          WHERE CASE WHEN l.account_id IN (SELECT a.account_id FROM accounts a) THEN true ELSE false END) x
        FULL JOIN members m ON m.set_id=x.dimension_set_id
      GROUP BY 1,2,3,4
  ), parts AS MATERIALIZED (
    SELECT f.currency_code,u.minor_unit,a.class,f.account_id,a.code,a.label,f.record,
      -- A price difference on goods sent back is booked by the credit note itself, and
      -- by nothing else: no journal by hand or posting rule may name that account (0251).
      CASE WHEN f.record IS NULL AND a.kind_role_id='northstar.ledger:role.purchase_price_variance' THEN 'goods' ELSE f.origin END AS origin,
      CASE a.class WHEN 'expense' THEN f.net ELSE -f.net END AS amount
      FROM sums f JOIN accounts a USING (account_id) JOIN platform.ledger_currencies u USING (currency_code)
  ), marked AS (
    -- The first day on which an amount names one, in any currency: within the period, else before it. The
    -- oldest entries are looked at first; only when none of them is marked, all marks.
    SELECT least((SELECT min(first_day) FROM sums WHERE record IS NOT NULL),coalesce(
      (SELECT min(x.day) FROM (SELECT y.entry_id,y.accounting_date AS day FROM platform.ledger_entries y
          WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND y.accounting_date<since_day
          ORDER BY y.accounting_date LIMIT 1000) x
        JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id)=(t,e,x.entry_id)
        WHERE CASE WHEN l.dimension_set_id IN (SELECT m.set_id FROM members m) THEN true ELSE false END),
      (SELECT min(x.accounting_date) FROM platform.ledger_entries x
        JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
        WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date<since_day
          AND CASE WHEN l.dimension_set_id IN (SELECT m.set_id FROM members m) THEN true ELSE false END))) AS since
  ), sizes AS (
    -- Over every currency of the period, also when one is asked for: the page and an
    -- amount opened from it, which asks for its own, must name the same columns.
    SELECT record,row_number() OVER (ORDER BY sum(abs(amount)/(10::numeric^minor_unit)) DESC,record) AS place
      FROM (SELECT record,currency_code,minor_unit,account_id,sum(amount) AS amount FROM parts WHERE record IS NOT NULL
        GROUP BY 1,2,3,4) one GROUP BY record
  ), placed AS (
    -- Beyond the first 30 a shop is not named one by one: `rest` holds them all.
    SELECT p.*,CASE WHEN p.record IS NULL THEN 'none' WHEN s.place<=30 THEN p.record ELSE 'rest' END AS at
      FROM parts p LEFT JOIN sizes s USING (record) WHERE unit IS NULL OR p.currency_code=unit
  ), cells AS (
    SELECT currency_code,minor_unit,class,account_id,code,label,at,sum(amount) AS amount FROM placed GROUP BY 1,2,3,4,5,6,7
  ), rows AS MATERIALIZED (
    SELECT currency_code,minor_unit,class,account_id,code,label,sum(amount) AS whole,jsonb_object_agg(at,amount::text) AS parts
      FROM cells GROUP BY 1,2,3,4,5,6 HAVING bool_or(amount<>0)
  )
  SELECT CASE WHEN (SELECT count(*) FROM rows) > 500 THEN '{"kind":"narrow"}'::jsonb ELSE jsonb_build_object('kind','result',
    'meta',jsonb_build_object('company',company,'from',since_day,'through',through_day,'booksStart',books,'closedThrough',closed,
      'zone',cal.zone,'boundary',cal.boundary,'markedSince',(SELECT since FROM marked),'readInstant',statement_timestamp()),
    'marks',coalesce((SELECT jsonb_agg(record ORDER BY place) FROM sizes WHERE place<=30),'[]'),
    'rest',(SELECT count(*) FROM sizes WHERE place>30),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('currency_code',currency_code,'minor_unit',minor_unit,'class',class,
        'account_id',account_id,'code',code,'label',label,'whole',whole::text,'parts',parts)
        ORDER BY currency_code COLLATE "C",class DESC,code COLLATE "C",account_id) FROM rows),'[]'),
    'undivided',coalesce((SELECT jsonb_agg(jsonb_build_object('origin',origin,'currency_code',currency_code,'minor_unit',minor_unit,
        'income',income::text,'expense',expense::text) ORDER BY origin,currency_code COLLATE "C") FROM (
        SELECT origin,currency_code,minor_unit,sum(CASE class WHEN 'income' THEN amount ELSE 0 END) AS income,
          sum(CASE class WHEN 'expense' THEN amount ELSE 0 END) AS expense
          FROM parts WHERE origin IS NOT NULL AND (unit IS NULL OR currency_code=unit) GROUP BY 1,2,3) o WHERE income<>0 OR expense<>0),'[]')) END INTO answer;
  RETURN answer; END $$;

-- The lines behind one column of one account. `including` names the records of the
-- column; `excluding` is the column of all the others; neither: what is not marked.
CREATE FUNCTION platform.ledger_result_entries(company uuid, released uuid, pinned_fence bigint, epoch text,
  wanted text, through_day date, since_day date, unit text, wanted_account uuid, including uuid[], excluding uuid[],
  after_entry bigint, after_line integer, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET plan_cache_mode = force_custom_plan AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  kind jsonb; storage jsonb; catalog jsonb; answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE OR through_day IS NULL OR since_day IS NULL
     OR unit IS NULL OR wanted_account IS NULL OR page_size NOT BETWEEN 1 AND 50 THEN RETURN NULL; END IF;
  kind := north_star_internal.ledger_result_kind(company,released,wanted);
  IF kind IN ('{}','null') THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog');
  WITH sets AS MATERIALIZED (
    SELECT s.set_id,(m->>'recordId')::uuid AS record FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'=wanted
  ), lines AS MATERIALIZED (
    SELECT x.entry_id,x.entry_number,l.line_number,x.accounting_date AS day,x.entry_kind,
      x.source_type_id,x.record_id,x.source_header_revision,l.side,l.amount
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.currency_code)=(t,e,company,unit) AND l.account_id=wanted_account
        AND x.accounting_date BETWEEN since_day AND through_day
        AND CASE WHEN including IS NULL AND excluding IS NULL THEN l.dimension_set_id IS NULL OR l.dimension_set_id NOT IN (SELECT s.set_id FROM sets s)
          ELSE l.dimension_set_id IN (SELECT s.set_id FROM sets s WHERE s.record=ANY(including) OR s.record<>ALL(excluding)) END
  ), page AS (
    SELECT * FROM lines WHERE after_entry IS NULL OR (entry_number,line_number)>(after_entry,after_line)
      ORDER BY entry_number,line_number LIMIT page_size+1
  )
  SELECT jsonb_build_object('kind','entries','code',a.account_code,'label',a.label,'class',r.role_class,'minor_unit',u.minor_unit,
    'readInstant',statement_timestamp(),
    'total',(SELECT coalesce(sum(CASE WHEN (side='D')=(r.role_class='expense') THEN amount::numeric ELSE -amount::numeric END),0)::text FROM lines),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('entry_id',p.entry_id,'entry_number',p.entry_number::text,'line_number',p.line_number,
        'day',p.day,'entry_kind',p.entry_kind,'has_source',p.record_id IS NOT NULL,
        'dr',CASE p.side WHEN 'D' THEN p.amount ELSE 0 END::text,'cr',CASE p.side WHEN 'C' THEN p.amount ELSE 0 END::text)
        || coalesce(north_star_internal.ledger_visible_source(t,e,company,p.source_type_id,p.record_id,p.source_header_revision,storage,catalog),
          '{"source_type_id":null,"record_id":null,"source_header_revision":null}') ORDER BY p.entry_number,p.line_number) FROM page p),'[]'))
    INTO answer FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      CROSS JOIN platform.ledger_currencies u
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,wanted_account) AND u.currency_code=unit;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_result_kind(uuid,uuid,text),
  platform.ledger_result_page(uuid,uuid,bigint,text,text,date,date,text),
  platform.ledger_result_entries(uuid,uuid,bigint,text,text,date,date,text,uuid,uuid[],uuid[],bigint,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_result_page(uuid,uuid,bigint,text,text,date,date,text),
  platform.ledger_result_entries(uuid,uuid,bigint,text,text,date,date,text,uuid,uuid[],uuid[],bigint,integer,integer) TO north_star_runtime;
