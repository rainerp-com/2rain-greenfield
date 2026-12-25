-- SHOP-RESULT-1B: income and cost of one period, a column for each shop, department
-- or place the company keeps apart (0325). Two reads beside the income statement
-- (0187), which stays as it is. They post nothing and add no right: the gate is
-- the statement's own (ledger_report_access), and who may not read the list of
-- shops is told so and gets no record of it.
--
-- The whole and its parts come from the same rows in one read. A line is summed by
-- its account and its set first; the shop is taken from the set after that, so a
-- mark is read once for each set and never once for each line.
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
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; cal record; kind jsonb; marked_since date; answer jsonb; BEGIN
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
  -- The first day on which an amount names one. Without a set there is none to look for.
  IF EXISTS (SELECT FROM platform.ledger_dimension_sets s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)
      AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId',wanted))) THEN
    SELECT x.accounting_date INTO marked_since FROM platform.ledger_entries x
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND EXISTS (SELECT FROM platform.ledger_lines l
        JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
          (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(x.tenant_id,x.environment_id,x.entry_id)
          AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId',wanted)))
      ORDER BY x.accounting_date LIMIT 1; END IF;
  WITH steps AS MATERIALIZED (
    SELECT unnest(ARRAY[i.from_entry_id,i.to_entry_id]) AS entry_id FROM platform.ledger_intercompany_transactions i
      WHERE (i.tenant_id,i.environment_id)=(t,e) AND company IN (i.from_company_id,i.to_company_id)
    UNION SELECT unnest(ARRAY[i.from_entry_id,i.to_entry_id]) FROM platform.ledger_intercompany_reversals i
      WHERE (i.tenant_id,i.environment_id)=(t,e) AND company IN (i.from_company_id,i.to_company_id)
  ), sums AS MATERIALIZED (
    SELECT l.account_id,l.currency_code,l.dimension_set_id,x.origin,
      sum(CASE l.side WHEN 'D' THEN l.amount::numeric ELSE -l.amount::numeric END) AS net
      FROM (SELECT y.tenant_id,y.environment_id,y.company_id,y.entry_id,y.currency_code,
          CASE WHEN y.reason_code LIKE 'stock.%' OR y.source_type_id LIKE 'northstar.stock:%' THEN 'goods'
            WHEN y.reason_code LIKE 'bank.%' AND y.source_type_id IS NULL THEN 'bank'
            WHEN y.reason_code LIKE 'fixedAsset.%' THEN 'assets'
            WHEN y.reason_code LIKE 'postingRule.%' THEN 'rules'
            WHEN i.entry_id IS NOT NULL THEN 'companies' END AS origin
          FROM platform.ledger_entries y LEFT JOIN steps i ON i.entry_id=y.entry_id
          WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND (unit IS NULL OR y.currency_code=unit)
            AND y.accounting_date BETWEEN since_day AND through_day) x
      JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      GROUP BY 1,2,3,4
  ), members AS (
    SELECT s.set_id,m->>'recordId' AS record FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'=wanted
  ), parts AS (
    SELECT f.currency_code,u.minor_unit,r.role_class AS class,f.account_id,a.account_code AS code,a.label,m.record,
      -- A price difference on goods sent back is booked by the credit note itself.
      CASE WHEN m.record IS NULL THEN CASE WHEN a.kind_role_id='northstar.ledger:role.purchase_price_variance' THEN 'goods' ELSE f.origin END END AS origin,
      sum(CASE r.role_class WHEN 'expense' THEN f.net ELSE -f.net END) AS amount
      FROM sums f JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,f.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      JOIN platform.ledger_currencies u USING (currency_code)
      LEFT JOIN members m ON m.set_id=f.dimension_set_id
      GROUP BY 1,2,3,4,5,6,7,8
  ), sizes AS (
    SELECT record,row_number() OVER (ORDER BY sum(abs(amount)/(10::numeric^minor_unit)) DESC,record) AS place
      FROM (SELECT record,currency_code,minor_unit,account_id,sum(amount) AS amount FROM parts WHERE record IS NOT NULL
        GROUP BY 1,2,3,4) one GROUP BY record
  ), placed AS (
    -- Beyond the first 60 a shop is not named one by one: `rest` holds them all.
    SELECT p.*,CASE WHEN p.record IS NULL THEN 'none' WHEN s.place<=60 THEN p.record ELSE 'rest' END AS at
      FROM parts p LEFT JOIN sizes s USING (record)
  ), cells AS (
    SELECT currency_code,minor_unit,class,account_id,code,label,at,sum(amount) AS amount FROM placed GROUP BY 1,2,3,4,5,6,7
  ), shown AS (
    -- The whole is summed over the lines, and never over what is shown of them.
    SELECT f.currency_code,f.account_id,sum(CASE r.role_class WHEN 'expense' THEN f.net ELSE -f.net END) AS whole
      FROM sums f JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,f.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense') GROUP BY 1,2
  ), rows AS (
    SELECT c.currency_code,c.minor_unit,c.class,c.account_id,c.code,c.label,w.whole,
      jsonb_object_agg(c.at,c.amount::text) AS parts
      FROM cells c JOIN shown w USING (currency_code,account_id) GROUP BY 1,2,3,4,5,6,7
      HAVING w.whole<>0 OR bool_or(c.amount<>0)
  )
  SELECT CASE WHEN (SELECT count(*) FROM rows) > 500 THEN '{"kind":"narrow"}'::jsonb ELSE jsonb_build_object('kind','result',
    'meta',jsonb_build_object('company',company,'from',since_day,'through',through_day,'booksStart',books,'closedThrough',closed,
      'zone',cal.zone,'boundary',cal.boundary,'markedSince',marked_since,'readInstant',statement_timestamp()),
    'marks',coalesce((SELECT jsonb_agg(record ORDER BY place) FROM sizes WHERE place<=60),'[]'),
    'rest',(SELECT count(*) FROM sizes WHERE place>60),
    'rows',coalesce((SELECT jsonb_agg(jsonb_build_object('currency_code',currency_code,'minor_unit',minor_unit,'class',class,
        'account_id',account_id,'code',code,'label',label,'whole',whole::text,'parts',parts)
        ORDER BY currency_code COLLATE "C",class DESC,code COLLATE "C",account_id) FROM rows),'[]'),
    'undivided',coalesce((SELECT jsonb_agg(jsonb_build_object('origin',origin,'currency_code',currency_code,'minor_unit',minor_unit,
        'income',income::text,'expense',expense::text) ORDER BY origin,currency_code COLLATE "C") FROM (
        SELECT origin,currency_code,minor_unit,sum(CASE class WHEN 'income' THEN amount ELSE 0 END) AS income,
          sum(CASE class WHEN 'expense' THEN amount ELSE 0 END) AS expense
          FROM parts WHERE origin IS NOT NULL GROUP BY 1,2,3) o WHERE income<>0 OR expense<>0),'[]')) END INTO answer;
  RETURN answer; END $$;

-- The lines behind one column of one account. `including` names the records of the
-- column; `excluding` is the column of all the others; neither: what is not marked.
CREATE FUNCTION platform.ledger_result_entries(company uuid, released uuid, pinned_fence bigint, epoch text,
  wanted text, through_day date, since_day date, unit text, wanted_account uuid, including uuid[], excluding uuid[],
  after_entry bigint, after_line integer, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
      LEFT JOIN sets s ON s.set_id=l.dimension_set_id
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.currency_code)=(t,e,company,unit) AND l.account_id=wanted_account
        AND x.accounting_date BETWEEN since_day AND through_day
        AND CASE WHEN including IS NOT NULL THEN s.record = ANY(including)
          WHEN excluding IS NOT NULL THEN s.record <> ALL(excluding) ELSE s.record IS NULL END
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
