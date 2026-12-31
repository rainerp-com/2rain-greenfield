-- CURRENCY-1 slice 3, first half: every reader of the books (docs/execution/packets/CURRENCY-1.md, section 8).
--
-- Rule one: without a home currency nothing is added up. Rule two: not asked for a currency, or
-- asked for the home one, a reader adds what each line is worth at home; asked for another, it
-- adds the amounts in that one. It never adds amounts of two currencies.
--
-- The rule stands once, in the three reads below, which have the columns of the tables they read;
-- a reader takes them instead of the table and is otherwise its old text. For a company in one
-- currency both are the same figure. They are plain SQL without settings of their own, so the
-- planner takes them apart and uses the same indexes.
CREATE FUNCTION north_star_internal.ledger_told_lines(unit text)
RETURNS TABLE (tenant_id uuid, environment_id uuid, entry_id uuid, line_number integer, company_id uuid, account_id uuid, role_id text,
  qualifier text, side text, currency_code text, amount bigint, dimension_set_id uuid, own_currency text, own_amount bigint)
LANGUAGE sql STABLE AS $$
  SELECT l.tenant_id, l.environment_id, l.entry_id, l.line_number, l.company_id, l.account_id, l.role_id, l.qualifier, l.side,
      CASE WHEN c.home_currency IS NULL OR unit <> c.home_currency THEN l.currency_code ELSE c.home_currency END,
      CASE WHEN c.home_currency IS NULL OR unit <> c.home_currency THEN l.amount ELSE l.home_amount END,
      l.dimension_set_id, l.currency_code, l.amount
    FROM platform.ledger_lines l JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (l.tenant_id, l.environment_id, l.company_id) $$;

CREATE FUNCTION north_star_internal.ledger_told_entries(unit text)
RETURNS TABLE (tenant_id uuid, environment_id uuid, entry_id uuid, company_id uuid, currency_code text, accounting_date date, recorded_at timestamptz,
  entry_kind text, source_type_id text, record_id uuid, source_header_revision bigint, reason_code text, entry_number bigint, reverses_entry_id uuid,
  own_currency text, rate numeric)
LANGUAGE sql STABLE AS $$
  SELECT x.tenant_id, x.environment_id, x.entry_id, x.company_id,
      CASE WHEN c.home_currency IS NULL OR unit <> c.home_currency THEN x.currency_code ELSE c.home_currency END,
      x.accounting_date, x.recorded_at, x.entry_kind, x.source_type_id, x.record_id, x.source_header_revision, x.reason_code, x.entry_number,
      x.reverses_entry_id, x.currency_code, x.rate
    FROM platform.ledger_entries x JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (x.tenant_id, x.environment_id, x.company_id) $$;

CREATE FUNCTION north_star_internal.ledger_told_balances(unit text)
RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid, account_id uuid, currency_code text, accounting_month date, debit_total bigint, credit_total bigint)
LANGUAGE sql STABLE AS $$
  SELECT s.tenant_id, s.environment_id, s.company_id, s.account_id, s.told, s.accounting_month, sum(s.debits)::bigint, sum(s.credits)::bigint
    FROM (SELECT b.tenant_id, b.environment_id, b.company_id, b.account_id, b.accounting_month,
        CASE WHEN c.home_currency IS NULL OR unit <> c.home_currency THEN b.currency_code ELSE c.home_currency END AS told,
        CASE WHEN c.home_currency IS NULL OR unit <> c.home_currency THEN b.debit_total ELSE b.home_debit_total END AS debits,
        CASE WHEN c.home_currency IS NULL OR unit <> c.home_currency THEN b.credit_total ELSE b.home_credit_total END AS credits
      FROM platform.ledger_balances b JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (b.tenant_id, b.environment_id, b.company_id)) s
    GROUP BY 1, 2, 3, 4, 5, 6 $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_told_lines(text), north_star_internal.ledger_told_entries(text),
  north_star_internal.ledger_told_balances(text) FROM PUBLIC, north_star_runtime, north_star_module_runtime;

CREATE OR REPLACE FUNCTION platform.ledger_statement_page(company uuid, released uuid, pinned_fence bigint, epoch text, statement text, through_day date, since_day date, unit text, filter_record uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; cal record; span integer; prior_through date; prior_since date;
  catalog jsonb; storage jsonb; kind jsonb; target_sql text; hit text; member jsonb; record_label text;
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
      EXECUTE target_sql INTO hit USING t,e,company,filter_record;
      CONTINUE WHEN hit IS NULL;
      IF member IS NOT NULL THEN RETURN NULL; END IF;
      member := jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',kind->>'entityId','recordId',filter_record::text));
      record_label := hit; END LOOP;
    IF member IS NULL THEN RETURN NULL; END IF; END IF;
  WITH lines AS MATERIALIZED (
    SELECT l.account_id,l.currency_code,x.accounting_date AS day,
      CASE l.side WHEN 'D' THEN l.amount::numeric ELSE -l.amount::numeric END AS net
      FROM north_star_internal.ledger_told_entries(unit) x JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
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

CREATE OR REPLACE FUNCTION platform.ledger_report_page(company uuid, released uuid, pinned_fence bigint, epoch text, detail boolean, as_of date, since_day date, wanted_account uuid, unit text, show_zero boolean, basis text, seek jsonb, page_size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  cal record; fiscal date; opening_fiscal date; pivot_day date; whole_until date; edge_end date; books date; closed date;
  counter bigint; answer jsonb; meta jsonb; today date; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start, c.closed_through, n.last_number INTO books, closed, counter
    FROM platform.ledger_companies c JOIN platform.ledger_entry_counters n USING (tenant_id,environment_id,company_id)
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL OR counter IS NULL THEN RETURN NULL; END IF;
  today := north_star_internal.ledger_business_day(company,statement_timestamp());
  as_of := coalesce(as_of,today);
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,as_of);
  IF NOT FOUND THEN RETURN NULL; END IF;
  fiscal := north_star_internal.ledger_fiscal_start(as_of,cal.fiscal_month);
  IF detail THEN since_day := coalesce(since_day,fiscal); END IF;
  IF detail IS NULL OR show_zero IS NULL OR basis IS NULL OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 50 OR NOT isfinite(as_of) OR
     (detail AND (NOT isfinite(since_day) OR since_day>as_of)) OR
     (show_zero AND (detail OR unit IS NULL)) OR (NOT detail AND wanted_account IS NOT NULL) OR
     basis NOT IN ('ordinary','fiscal','earnings') OR (NOT detail AND basis <> 'ordinary') OR
     (basis='fiscal' AND since_day<>fiscal) THEN RETURN NULL; END IF;
  IF unit IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=unit) THEN RETURN NULL; END IF;
  opening_fiscal := CASE WHEN detail THEN (SELECT north_star_internal.ledger_fiscal_start(since_day,c.fiscal_month)
    FROM north_star_internal.calendar_for_civil_day(t,e,company,since_day) c) END;
  IF detail AND opening_fiscal IS NULL THEN RETURN NULL; END IF;
  IF wanted_account IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,wanted_account)) THEN RETURN NULL; END IF;
  -- A complete month is eligible only when its last day precedes the pivot.
  pivot_day := CASE WHEN detail THEN since_day ELSE as_of+1 END;
  whole_until := pivot_day - (extract(day FROM pivot_day)::integer-1);
  edge_end := as_of;
  meta := jsonb_build_object('company',company,'asOf',as_of,'from',since_day,'fiscal',fiscal,'openingFiscal',opening_fiscal,'booksStart',books,
    'closedThrough',closed,'calendar',cal.calendar_id,'calendarVersion',cal.version,'zone',cal.zone,'boundary',cal.boundary,
    'readInstant',statement_timestamp(),'entryCounter',counter::text);
  WITH months AS MATERIALIZED (
    SELECT b.account_id,b.currency_code,b.accounting_month AS day,b.debit_total::numeric AS dr,b.credit_total::numeric AS cr
    FROM north_star_internal.ledger_told_balances(unit) b
    WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month<whole_until
      AND (NOT detail OR basis<>'fiscal') AND (unit IS NULL OR b.currency_code=unit)
      AND (wanted_account IS NULL OR b.account_id=wanted_account)
    LIMIT 10001
  ), edges AS MATERIALIZED (
    SELECT l.account_id,l.currency_code,x.accounting_date AS day,l.entry_id,x.entry_number,l.line_number,l.role_id,l.qualifier,
      x.entry_kind,x.source_type_id,x.record_id,x.source_header_revision,l.own_currency,l.own_amount,x.rate,
      CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END AS dr,
      CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END AS cr
    FROM north_star_internal.ledger_told_entries(unit) x JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN whole_until AND edge_end
      AND (unit IS NULL OR x.currency_code=unit) AND (wanted_account IS NULL OR l.account_id=wanted_account)
      AND (basis<>'fiscal' OR x.accounting_date>=since_day)
    LIMIT 10001
  ), empty_accounts AS MATERIALIZED (
    SELECT a.account_id,unit AS currency_code FROM platform.ledger_accounts a
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company)
      AND (show_zero OR (detail AND wanted_account=a.account_id AND unit IS NOT NULL))
    LIMIT 501
  ), budget AS (
    SELECT (SELECT count(*) FROM months)+(SELECT count(*) + count(DISTINCT entry_id)
      + count(DISTINCT (source_type_id,record_id,source_header_revision)) FILTER
          (WHERE detail AND day>=since_day AND record_id IS NOT NULL) FROM edges)
      +(SELECT count(*) FROM empty_accounts)+(SELECT count(*) FROM
        (SELECT account_id,currency_code FROM months UNION SELECT account_id,currency_code FROM edges) joined_accounts)<=10000
      AND (SELECT count(*) FROM empty_accounts)<=500 AS ok
  ), facts AS (
    SELECT account_id,currency_code,day,dr,cr FROM months
    UNION ALL SELECT account_id,currency_code,day,dr,cr FROM edges
    UNION ALL SELECT account_id,currency_code,as_of,0,0 FROM empty_accounts
  ), classified AS (
    SELECT f.*,a.account_code,a.label,r.role_class,u.minor_unit,
      r.role_class IN ('income','expense') AS flow
    FROM facts f JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,f.account_id)
    JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
    JOIN platform.ledger_currencies u USING(currency_code)
    WHERE (SELECT ok FROM budget)
  ), grouped AS MATERIALIZED (
    SELECT currency_code,minor_unit,
      CASE WHEN NOT detail AND flow AND day<fiscal THEN NULL ELSE account_id END AS account_id,
      CASE WHEN NOT detail AND flow AND day<fiscal THEN '' ELSE account_code END AS code,
      CASE WHEN NOT detail AND flow AND day<fiscal THEN 'Prior years’ earnings' ELSE label END AS label,
      CASE WHEN NOT detail AND flow AND day<fiscal THEN 'equity' ELSE role_class END AS class,
      sum(CASE WHEN day<since_day AND (NOT flow OR basis='earnings' OR day>=opening_fiscal) THEN dr-cr ELSE 0 END) AS opening,
      sum(CASE WHEN detail AND day<since_day THEN 0 ELSE dr END) AS debits,
      sum(CASE WHEN detail AND day<since_day THEN 0 ELSE cr END) AS credits
    FROM classified WHERE basis='ordinary' OR flow
    GROUP BY 1,2,3,4,5,6 LIMIT 501
  ), balances AS (
    SELECT *,greatest(debits-credits,0) AS dr,greatest(credits-debits,0) AS cr FROM grouped
  ), totals AS (
    SELECT currency_code,minor_unit,sum(dr)::text AS dr,sum(cr)::text AS cr FROM balances GROUP BY 1,2
  ), tb_page AS (
    SELECT currency_code,minor_unit,account_id,code,label,class,dr::text,cr::text
    FROM balances WHERE NOT detail AND (dr<>cr OR (show_zero AND account_id IS NOT NULL))
      AND (seek IS NULL OR (currency_code COLLATE "C",account_id IS NULL,code COLLATE "C",coalesce(account_id::text,''))>
         (seek->>0,(seek->>1)::boolean,seek->>2,seek->>3))
    ORDER BY currency_code COLLATE "C",account_id IS NULL,code COLLATE "C",account_id LIMIT page_size+1
  ), movement AS (
    SELECT f.*,g.code,g.label,g.minor_unit,g.opening +
      sum(f.dr-f.cr) OVER (PARTITION BY f.currency_code,f.account_id ORDER BY f.entry_number,f.line_number ROWS UNBOUNDED PRECEDING) AS running
    FROM edges f JOIN grouped g USING (account_id,currency_code)
    WHERE detail AND f.day>=since_day
  ), gl_page AS (
    SELECT currency_code,minor_unit,account_id,code,label,day,entry_id,entry_number::text,line_number,role_id,qualifier,
      entry_kind,source_type_id,record_id,source_header_revision::text,dr::text,cr::text,running::text,own_currency,own_amount,rate
    FROM movement m WHERE seek IS NULL OR (currency_code COLLATE "C",m.entry_number,line_number)>(seek->>0,(seek->>1)::bigint,(seek->>2)::integer)
    ORDER BY currency_code COLLATE "C",m.entry_number,line_number LIMIT page_size+1
  ), source_keys AS MATERIALIZED (
    SELECT DISTINCT source_type_id,record_id,source_header_revision FROM movement WHERE record_id IS NOT NULL
  ), source_contract AS MATERIALIZED (
    SELECT north_star_internal.ledger_release_storage() AS storage,convert_from(b.canonical_bytes,'UTF8')::jsonb AS catalog
    FROM platform.tenant_release_chunk_links l JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(t,e,released) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload'
      AND EXISTS(SELECT FROM source_keys)
  ), sources AS MATERIALIZED (
    SELECT k.*,north_star_internal.ledger_visible_source(t,e,company,k.source_type_id,k.record_id,k.source_header_revision,
      sc.storage,sc.catalog) AS visible FROM source_keys k LEFT JOIN source_contract sc ON true
  ), safe_lines AS (
    SELECT p.*, (to_jsonb(p)-'source_type_id'-'record_id'-'source_header_revision'-'own_currency'-'own_amount'-'rate')
      -- CURRENCY-1: what it was in its own currency, and at which rate.
      || CASE WHEN p.own_currency<>p.currency_code THEN jsonb_build_object('own',jsonb_build_object('currency',p.own_currency,'amount',p.own_amount::text,
        'minor_unit',(SELECT k.minor_unit FROM platform.ledger_currencies k WHERE k.currency_code=p.own_currency),'rate',trim_scale(p.rate)::text)) ELSE '{}'::jsonb END || jsonb_build_object('has_source',p.record_id IS NOT NULL)
      || coalesce(s.visible,jsonb_build_object('source_type_id',NULL,'record_id',NULL,'source_header_revision',NULL)) AS body
    FROM gl_page p LEFT JOIN sources s ON (s.source_type_id,s.record_id,s.source_header_revision)=(p.source_type_id,p.record_id,p.source_header_revision::bigint)
  )
  SELECT CASE WHEN NOT budget.ok OR (SELECT count(*) FROM grouped)>500 THEN '{"kind":"narrow"}'::jsonb ELSE
    jsonb_build_object('kind','page','meta',meta,'rows',coalesce(CASE WHEN detail THEN (SELECT jsonb_agg(body ORDER BY currency_code COLLATE "C",entry_number::bigint,line_number) FROM safe_lines)
      ELSE (SELECT jsonb_agg(to_jsonb(p) ORDER BY currency_code COLLATE "C",account_id IS NULL,code COLLATE "C",account_id) FROM tb_page p) END,'[]'),
      'summary',coalesce(CASE WHEN detail THEN (SELECT jsonb_agg(jsonb_build_object('currency_code',currency_code,'minor_unit',minor_unit,'account_id',account_id,'code',code,'label',label,'class',class,
      'opening',opening::text,'debits',debits::text,'credits',credits::text,'closing',(opening+debits-credits)::text) ORDER BY currency_code COLLATE "C",code COLLATE "C",account_id) FROM grouped)
      ELSE (SELECT jsonb_agg(to_jsonb(p) ORDER BY currency_code COLLATE "C") FROM totals p) END,'[]'),
      'chartVersion',encode(sha256(convert_to(jsonb_build_array(
        (SELECT jsonb_agg(jsonb_build_array(account_id,code,label,class,currency_code,minor_unit)
           ORDER BY currency_code COLLATE "C",account_id) FROM grouped),
        (SELECT jsonb_agg(visible ORDER BY source_type_id COLLATE "C",record_id,source_header_revision) FROM sources)
      )::text,'UTF8')),'hex')) END INTO answer FROM budget;
  IF octet_length(answer::text)>2097152 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF;
  RETURN answer; END $$;

CREATE OR REPLACE FUNCTION platform.ledger_file_accounts(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date, unit text, most integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  cal record; fiscal date; since_fiscal date; month_start date; books date; closed date;
  held bigint; fits date; answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start,c.closed_through INTO books,closed FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL THEN RETURN NULL; END IF;
  through_day := coalesce(through_day,north_star_internal.ledger_business_day(company,statement_timestamp()));
  IF most IS NULL OR most NOT BETWEEN 1 AND 50000 OR NOT isfinite(through_day)
    OR (since_day IS NOT NULL AND (NOT isfinite(since_day) OR since_day>through_day)) THEN RETURN NULL; END IF;
  IF unit IS NOT NULL AND NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=unit) THEN RETURN NULL; END IF;
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,through_day);
  IF NOT FOUND THEN RETURN NULL; END IF;
  fiscal := north_star_internal.ledger_fiscal_start(through_day,cal.fiscal_month);
  since_day := coalesce(since_day,fiscal);
  SELECT north_star_internal.ledger_fiscal_start(since_day,c.fiscal_month) INTO since_fiscal
    FROM north_star_internal.calendar_for_civil_day(t,e,company,since_day) c;
  IF since_fiscal IS DISTINCT FROM fiscal THEN
    RETURN jsonb_build_object('kind','twoYears','from',since_day,'through',through_day,'fiscal',fiscal); END IF;
  SELECT coalesce(sum(n),0),max(day) FILTER (WHERE sofar<=most) INTO held,fits FROM (
    SELECT x.accounting_date AS day,count(*) AS n,sum(count(*)) OVER (ORDER BY x.accounting_date) AS sofar
      FROM north_star_internal.ledger_told_entries(unit) x JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
        AND (unit IS NULL OR x.currency_code=unit) GROUP BY 1) days;
  IF held>most THEN
    RETURN jsonb_build_object('kind','tooMany','lines',held,'most',most,'from',since_day,'fits',fits); END IF;
  month_start := since_day - (extract(day FROM since_day)::integer-1);
  WITH facts AS (
    -- Whole months before the first day, then the days of its own month.
    SELECT b.account_id,b.currency_code,b.accounting_month AS day,b.debit_total::numeric AS dr,b.credit_total::numeric AS cr,0 AS n
      FROM north_star_internal.ledger_told_balances(unit) b
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month<month_start
        AND (unit IS NULL OR b.currency_code=unit)
    UNION ALL
    SELECT l.account_id,l.currency_code,x.accounting_date,CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END,
        CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END,1
      FROM north_star_internal.ledger_told_entries(unit) x JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN month_start AND through_day
        AND (unit IS NULL OR x.currency_code=unit)
  ), classed AS (
    SELECT f.*,u.minor_unit,a.account_code,a.label,r.role_class IN ('income','expense') AND f.day<fiscal AS before_year
      FROM facts f JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,f.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies u USING (currency_code)
  ), accounts AS (
    SELECT currency_code,minor_unit,CASE WHEN before_year THEN NULL ELSE account_id END AS account_id,
      CASE WHEN before_year THEN '' ELSE account_code END AS code,
      CASE WHEN before_year THEN 'Prior years’ earnings' ELSE label END AS label,
      sum(CASE WHEN day<since_day THEN dr-cr ELSE 0 END) AS opening,
      sum(CASE WHEN day<since_day THEN 0 ELSE dr END) AS debits,
      sum(CASE WHEN day<since_day THEN 0 ELSE cr END) AS credits,
      sum(CASE WHEN day<since_day THEN 0 ELSE n END) AS lines
      FROM classed GROUP BY 1,2,3,4,5
  )
  SELECT jsonb_build_object('kind','accounts','from',since_day,'through',through_day,'fiscal',fiscal,'booksStart',books,
    'closedThrough',closed,'zone',cal.zone,'boundary',cal.boundary,'readInstant',statement_timestamp(),'lines',held,
    'accounts',coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'minorUnit',minor_unit,'account',account_id,
      'code',code,'label',label,'opening',opening::text,'debits',debits::text,'credits',credits::text,
      'closing',(opening+debits-credits)::text,'lines',lines)
      ORDER BY currency_code COLLATE "C",account_id IS NULL,code COLLATE "C",account_id)
      FILTER (WHERE opening<>0 OR lines>0),'[]')) INTO answer FROM accounts;
  RETURN answer; END $$;

CREATE OR REPLACE FUNCTION platform.ledger_file_lines(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date, unit text, wanted_account uuid, only_flow boolean, seek jsonb, page_size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  IF since_day IS NULL OR through_day IS NULL OR only_flow IS NULL OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 5000 THEN RETURN NULL; END IF;
  WITH part AS MATERIALIZED (
    SELECT l.currency_code,a.account_code,l.account_id,x.entry_number,l.line_number,x.accounting_date,x.entry_kind,
        x.source_type_id,x.record_id,x.source_header_revision,l.side,l.amount,a.label,l.role_id,l.qualifier,l.entry_id,l.own_currency,l.own_amount,x.rate
      FROM north_star_internal.ledger_told_entries(unit) x JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
        AND (unit IS NULL OR x.currency_code=unit)
        AND (wanted_account IS NULL OR l.account_id=wanted_account)
        AND (NOT only_flow OR EXISTS (SELECT FROM platform.ledger_core_roles r
          WHERE r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')))
        AND (seek IS NULL OR (l.currency_code COLLATE "C",a.account_code COLLATE "C",l.account_id,x.entry_number,l.line_number)
          >(seek->>0,seek->>1,(seek->>2)::uuid,(seek->>3)::bigint,(seek->>4)::integer))
      ORDER BY l.currency_code COLLATE "C",a.account_code COLLATE "C",l.account_id,x.entry_number,l.line_number LIMIT page_size
  ), seen AS MATERIALIZED (
    SELECT north_star_internal.ledger_readable_types(company,released,
      (SELECT array_agg(DISTINCT source_type_id) FROM part WHERE record_id IS NOT NULL)) AS types
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'code',account_code,'account',account_id,
      'entry',entry_number::text,'line',line_number,'day',accounting_date,'kind',entry_kind,'source',record_id IS NOT NULL,
      'type',CASE WHEN source_type_id=ANY(types) THEN source_type_id END,
      'record',CASE WHEN source_type_id=ANY(types) THEN record_id END,
      'revision',CASE WHEN source_type_id=ANY(types) THEN source_header_revision::text END,
      'label',label,'role',role_id,'qualifier',qualifier,'entryId',entry_id,'side',side,'amount',amount::text)
      || CASE WHEN own_currency<>currency_code THEN jsonb_build_object('own',jsonb_build_object('currency',own_currency,'amount',own_amount::text,
        'minorUnit',(SELECT k.minor_unit FROM platform.ledger_currencies k WHERE k.currency_code=own_currency),'rate',trim_scale(rate)::text)) ELSE '{}'::jsonb END
      ORDER BY currency_code COLLATE "C",account_code COLLATE "C",account_id,entry_number,line_number),'[]')
    INTO answer FROM part CROSS JOIN seen;
  RETURN answer; END $$;

CREATE OR REPLACE FUNCTION platform.ledger_result_page(company uuid, released uuid, pinned_fence bigint, epoch text, wanted text, through_day date, since_day date, unit text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET plan_cache_mode TO 'force_custom_plan'
AS $$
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
      FROM north_star_internal.ledger_told_entries(unit) y
      WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND y.accounting_date BETWEEN since_day AND through_day
  ), sums AS MATERIALIZED (
    -- A full join is never done line by line, whatever is guessed of the number of
    -- marks; a mark without a line has no account and is left out of `parts`.
    SELECT x.account_id,x.currency_code,m.record,CASE WHEN m.record IS NULL THEN x.origin END AS origin,min(x.day) AS first_day,
      sum(CASE x.side WHEN 'D' THEN x.amount::numeric ELSE -x.amount::numeric END) AS net
      FROM (SELECT l.account_id,l.currency_code,l.side,l.amount,l.dimension_set_id,n.day,n.origin
          FROM entries n JOIN north_star_internal.ledger_told_lines(unit) l ON (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)=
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
      (SELECT min(x.day) FROM (SELECT y.entry_id,y.accounting_date AS day FROM north_star_internal.ledger_told_entries(unit) y
          WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND y.accounting_date<since_day
          ORDER BY y.accounting_date LIMIT 1000) x
        JOIN north_star_internal.ledger_told_lines(unit) l ON (l.tenant_id,l.environment_id,l.entry_id)=(t,e,x.entry_id)
        WHERE CASE WHEN l.dimension_set_id IN (SELECT m.set_id FROM members m) THEN true ELSE false END),
      (SELECT min(x.accounting_date) FROM north_star_internal.ledger_told_entries(unit) x
        JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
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

CREATE OR REPLACE FUNCTION platform.ledger_result_entries(company uuid, released uuid, pinned_fence bigint, epoch text, wanted text, through_day date, since_day date, unit text, wanted_account uuid, including uuid[], excluding uuid[], after_entry bigint, after_line integer, page_size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET plan_cache_mode TO 'force_custom_plan'
AS $$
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
      FROM north_star_internal.ledger_told_entries(unit) x JOIN north_star_internal.ledger_told_lines(unit) l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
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

CREATE OR REPLACE FUNCTION north_star_internal.ledger_own_result_lines(company uuid, wanted text, own uuid, since_day date, through_day date)
 RETURNS TABLE(entry_id uuid, line_number integer, day date, entry_kind text, account_id uuid, code text, label text, class text, currency_code text, side text, amount bigint, goods boolean, source_type_id text, record_id uuid, source_header_revision bigint)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET plan_cache_mode TO 'force_custom_plan'
AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  -- Written as 0327 is, and planned for this company and these days: the entries of the
  -- period first, then their lines, so that no wrong guess reads line by line.
  RETURN QUERY WITH sets AS MATERIALIZED (
    SELECT s.set_id FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'=wanted AND m->>'recordId'=own::text
  ), accounts AS MATERIALIZED (
    SELECT a.account_id,a.account_code AS code,a.label,a.kind_role_id,r.role_class AS class FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company)
  ), entries AS MATERIALIZED (
    SELECT y.entry_id,y.currency_code,y.accounting_date AS day,y.entry_kind,y.source_type_id,y.record_id,y.source_header_revision,
      coalesce(y.reason_code LIKE 'stock.%',false) OR coalesce(y.source_type_id LIKE 'northstar.stock:%',false) AS stock
      FROM north_star_internal.ledger_told_entries(NULL) y WHERE (y.tenant_id,y.environment_id,y.company_id)=(t,e,company) AND y.accounting_date BETWEEN since_day AND through_day
  ), lines AS MATERIALIZED (
    SELECT n.*,l.line_number,l.account_id,l.side,l.amount FROM entries n
      JOIN north_star_internal.ledger_told_lines(NULL) l ON (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)=(t,e,n.entry_id,company,n.currency_code)
      WHERE CASE WHEN l.dimension_set_id IN (SELECT s.set_id FROM sets s) THEN true ELSE false END
  )
  SELECT l.entry_id,l.line_number,l.day,l.entry_kind,a.account_id,a.code,a.label,a.class,l.currency_code,l.side,l.amount,
      a.class='expense' AND (l.stock OR a.kind_role_id IN ('northstar.ledger:role.cost_of_sales','northstar.ledger:role.purchase_price_variance','northstar.ledger:role.stock_differences')),
      l.source_type_id,l.record_id,l.source_header_revision
    FROM lines l JOIN accounts a ON a.account_id=l.account_id; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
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
  SELECT NOT EXISTS (SELECT FROM north_star_internal.ledger_told_lines(NULL) l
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
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits,
      sum(CASE WHEN l.side='D' THEN l.home_amount ELSE 0 END) AS home_debits,sum(CASE WHEN l.side='C' THEN l.home_amount ELSE 0 END) AS home_credits
      FROM platform.ledger_lines l JOIN touched USING (account_id,currency_code)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total AS debits,b.credit_total AS credits,b.home_debit_total AS home_debits,b.home_credit_total AS home_credits
      FROM platform.ledger_balances b JOIN touched USING (account_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING (account_id,currency_code,month)
    WHERE (summed.debits,summed.credits,summed.home_debits,summed.home_credits) IS DISTINCT FROM (balances.debits,balances.credits,balances.home_debits,balances.home_credits)) INTO tied;
  IF NOT tied THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  -- One pass over this record's lines (amount keeps ledger_lines' bigint).
  WITH rl AS MATERIALIZED (
    SELECT l.entry_id,l.line_number,x.entry_number,x.accounting_date,x.entry_kind,x.reason_code,x.record_id AS source_record,
      CASE WHEN x.reason_code LIKE 'openItem.%' OR x.reason_code LIKE 'postingRule.%' THEN 'document'
        WHEN x.reason_code LIKE 'stock.%' THEN 'stock' ELSE 'journal' END AS source,
      l.currency_code,c.minor_unit,
      a.account_code,a.label AS account_label,a.kind_role_id AS role_id,r.role_class,l.side,l.amount,
      CASE WHEN (r.role_class='income') = (l.side='C') THEN l.amount ELSE -l.amount END AS signed
      FROM north_star_internal.ledger_told_lines(NULL) l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      JOIN north_star_internal.ledger_told_entries(NULL) x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=l.currency_code
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IN ('income','expense')
  )
  SELECT jsonb_build_object('status','available','cutover',cutover,
    -- COST-OBJECT-SOURCES-2 (review L1): parts still out on this record
    -- whose cost is not among these lines: issue lines naming it that put
    -- backs have not fully reversed (RETURN-PART-1), with stock accounting off, a take not recording its
    -- record, or a held journal. A zero-value take is included (it has no
    -- cost to post); a take that was put back is not counted.
    'partsNotIncluded',(SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,company,entity,record_id)
        AND m.effect='issue'
        AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,company,m.movement_id)),0)<-m.quantity_delta
        AND NOT EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=m.transaction_id)
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))),
    -- Put backs of a take whose cost is among these lines, waiting to post
    -- (held): the figures still show the take's cost.
    'putBacksWaiting',(SELECT count(*) FROM platform.inventory_movement_facts m
      JOIN platform.inventory_movement_facts i ON (i.tenant_id,i.environment_id,i.company_id,i.movement_id)=
        (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,company,entity,record_id)
        AND m.effect='return'
        AND EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=i.transaction_id)
        AND NOT EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=m.transaction_id)
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))),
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
    -- Parts are the cost lines of stock postings; other cost is every other
    -- cost line. Each line is in exactly one, so parts + other = cost.
    'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,
        'revenue',round(revenue / power(10::numeric,minor_unit),minor_unit)::text,
        'parts',round(parts / power(10::numeric,minor_unit),minor_unit)::text,
        'otherCost',round((cost - parts) / power(10::numeric,minor_unit),minor_unit)::text,
        'cost',round(cost / power(10::numeric,minor_unit),minor_unit)::text,
        'margin',round((revenue - cost) / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY currency_code),'[]')
      FROM (SELECT currency_code,minor_unit,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
        sum(CASE WHEN role_class='expense' AND source='stock' THEN signed ELSE 0 END) AS parts,
        sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM rl GROUP BY 1,2) g),
    'postings',(SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',entry_id,'entryNumber',entry_number::text,'line',line_number,
        'day',accounting_date,'kind',entry_kind,'source',source,'accountCode',account_code,'currency',currency_code,
        'side',CASE side WHEN 'D' THEN 'debit' ELSE 'credit' END,
        'amount',round(amount / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY entry_number,line_number),'[]')
      FROM (SELECT * FROM rl ORDER BY entry_number,line_number LIMIT posting_cap) p),
    'postingsTruncated',(SELECT count(*) FROM rl) > posting_cap,
    -- What the figures are made of: 'document' for invoice and bill postings
    -- (open-item issue and void) and an owner's posting rule (post and
    -- reverse), 'stock' for stock taken (issue, return, held release),
    -- 'journal' for everything else.
    'sources',(SELECT coalesce(jsonb_agg(DISTINCT source),'[]') FROM rl))
    INTO answer;
  RETURN answer; END $$;

CREATE OR REPLACE FUNCTION platform.ledger_read_cost_object_pl(company uuid, from_month date, through_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; catalog jsonb; storage jsonb; grouped jsonb; row_data jsonb; result jsonb := '[]';
  object_member jsonb; label text; target_sql text; reconciled boolean; cutover timestamptz; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF;
  IF from_month IS NULL OR through_month IS NULL OR through_month<from_month
    OR extract(day FROM from_month)<>1 OR extract(day FROM through_month)<>1 THEN RAISE EXCEPTION 'ledger.invalidPeriod'; END IF;
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  IF catalog IS NULL THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  WITH accounts AS (
    SELECT a.account_id,r.role_class FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company) AND r.role_class IN ('income','expense')
  ), attributed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      a.role_class,jsonb_path_query_first(s.members,'$[*] ? (@.dimensionId == "costObject")') AS member,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM north_star_internal.ledger_told_lines(NULL) l JOIN accounts a USING(account_id)
      JOIN north_star_internal.ledger_told_entries(NULL) x USING(tenant_id,environment_id,entry_id,company_id,currency_code)
      LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND x.accounting_date>=from_month
        AND x.accounting_date<through_month + interval '1 month'
      GROUP BY l.account_id,l.currency_code,month,a.role_class,member
  ), summed AS (
    SELECT account_id,currency_code,month,sum(debits) AS debits,sum(credits) AS credits FROM attributed GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total,b.credit_total
      FROM north_star_internal.ledger_told_balances(NULL) b JOIN accounts a USING(account_id)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month BETWEEN from_month AND through_month
  ), breakdown AS (
    SELECT month,currency_code,member,
      sum(CASE WHEN role_class='income' THEN credits-debits ELSE 0 END) AS income,
      sum(CASE WHEN role_class='expense' THEN debits-credits ELSE 0 END) AS expense
      FROM attributed GROUP BY month,currency_code,member
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING(account_id,currency_code,month)
      WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debit_total,balances.credit_total)),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency_code,'costObject',member,
      'incomeMinor',income::text,'expenseMinor',expense::text) ORDER BY month,currency_code,member NULLS LAST),'[]') FROM breakdown)
    INTO reconciled,grouped;
  -- In the currency of each entry too, not only at home.
  IF reconciled THEN SELECT NOT EXISTS (SELECT FROM (SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
        sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      JOIN platform.ledger_entries x USING(tenant_id,environment_id,entry_id,company_id,currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND x.accounting_date>=from_month AND x.accounting_date<through_month + interval '1 month'
      GROUP BY 1,2,3) summed FULL JOIN (SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total,b.credit_total FROM platform.ledger_balances b
      JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id) JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class IN ('income','expense')
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month BETWEEN from_month AND through_month) balances USING(account_id,currency_code,month)
    WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debit_total,balances.credit_total)) INTO reconciled; END IF;
  IF NOT reconciled THEN RETURN jsonb_build_object('status','withheld'); END IF;
  FOR row_data IN SELECT value FROM jsonb_array_elements(grouped) LOOP
    object_member := row_data->'costObject';
    IF object_member <> 'null'::jsonb THEN
      target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,object_member->>'entityId');
      IF target_sql IS NULL THEN RETURN jsonb_build_object('status','withheld'); END IF;
      EXECUTE target_sql INTO label USING t,e,company,(object_member->>'recordId')::uuid;
      IF label IS NULL THEN RETURN jsonb_build_object('status','withheld'); END IF;
    ELSE label := 'Unassigned'; END IF;
    result := result || jsonb_build_array(row_data || jsonb_build_object('label',label)); END LOOP;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  RETURN jsonb_build_object('status','available','cutover',cutover,'rows',result); END $$;

CREATE OR REPLACE FUNCTION platform.ledger_read_consolidated_trial_balance(companies uuid[], currency text, through_month date, released uuid, pinned_fence bigint, epoch text)
 RETURNS TABLE(row_kind text, company_id uuid, counterparty_company_id uuid, account_id uuid, account_code text, account_label text, role_id text, debit bigint, credit bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); c uuid; BEGIN
  IF companies IS NULL OR cardinality(companies) NOT BETWEEN 1 AND 50 OR array_position(companies, NULL) IS NOT NULL
     OR (SELECT count(DISTINCT x) FROM unnest(companies) x) <> cardinality(companies)
     OR through_month IS NULL OR NOT isfinite(through_month) OR extract(day FROM through_month) <> 1
     OR NOT EXISTS (SELECT FROM platform.ledger_currencies k WHERE k.currency_code = currency)
    THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  FOREACH c IN ARRAY companies LOOP
    IF platform.ledger_report_access(c, released, pinned_fence, epoch) IS NOT TRUE THEN
      RAISE EXCEPTION 'ledger.readUnavailable'; END IF; END LOOP;
  IF EXISTS (SELECT FROM north_star_internal.ledger_told_balances(NULL) b WHERE (b.tenant_id, b.environment_id) = (t, e)
      AND b.company_id = ANY (companies) AND b.accounting_month <= through_month AND b.currency_code <> currency
      GROUP BY b.company_id, b.account_id, b.currency_code HAVING sum(b.debit_total - b.credit_total) <> 0)
    THEN RAISE EXCEPTION 'ledger.consolidationMixedCurrency'; END IF;
  RETURN QUERY
  WITH net AS (
    SELECT b.company_id, b.account_id, sum(b.debit_total - b.credit_total)::bigint AS amount
      FROM north_star_internal.ledger_told_balances(NULL) b
      WHERE (b.tenant_id, b.environment_id, b.currency_code) = (t, e, currency)
        AND b.company_id = ANY (companies) AND b.accounting_month <= through_month
      GROUP BY b.company_id, b.account_id),
  -- Each designated account with its direction (owed, owing).
  designated AS (
    SELECT d.company_id, d.counterparty_company_id, a.account_id, a.owed, a.owing
      FROM platform.ledger_intercompany_accounts d
      CROSS JOIN LATERAL (VALUES (d.due_from_account_id, d.company_id, d.counterparty_company_id),
        (d.due_to_account_id, d.counterparty_company_id, d.company_id)) a(account_id, owed, owing)
      WHERE (d.tenant_id, d.environment_id) = (t, e)
        AND d.company_id = ANY (companies) AND d.counterparty_company_id = ANY (companies)),
  eliminated AS (
    SELECT g.company_id, g.counterparty_company_id, g.account_id, g.owed, g.owing, -coalesce(n.amount, 0) AS amount
      FROM designated g LEFT JOIN net n USING (company_id, account_id)),
  rows AS (
    SELECT 'account'::text AS kind, n.company_id, NULL::uuid AS counterparty, n.account_id, n.amount FROM net n
    UNION ALL
    SELECT 'elimination', x.company_id, x.counterparty_company_id, x.account_id, x.amount FROM eliminated x
    UNION ALL
    -- Per direction: what eliminating the owed company's due-from and the
    -- owing company's due-to leaves.
    SELECT 'difference', x.owed, x.owing, NULL::uuid, -sum(x.amount)::bigint
      FROM eliminated x GROUP BY x.owed, x.owing)
  SELECT r.kind, r.company_id, r.counterparty, r.account_id, a.account_code, a.label, a.kind_role_id,
      greatest(r.amount, 0)::bigint, greatest(-r.amount, 0)::bigint
    FROM rows r LEFT JOIN platform.ledger_accounts a
      ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, r.company_id, r.account_id)
    WHERE r.amount <> 0
    ORDER BY CASE r.kind WHEN 'account' THEN 1 WHEN 'elimination' THEN 2 ELSE 3 END, r.company_id, a.account_code,
      r.counterparty; END $$;

CREATE OR REPLACE FUNCTION platform.intercompany_bill_facts(released uuid, company uuid, entity text, record uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice jsonb; bill jsonb; said jsonb; buyer uuid; supplier uuid; made platform.intercompany_bills; BEGIN
  SELECT d INTO said FROM jsonb_array_elements(north_star_internal.intercompany_declared(released)) d WHERE d->>'invoiceEntityId' = entity;
  invoice := north_star_internal.intercompany_shape(released, entity);
  bill := north_star_internal.intercompany_shape(released, said->>'billEntityId');
  IF invoice IS NULL OR bill IS NULL OR NOT north_star_internal.intercompany_may(released, company, invoice, false) THEN RETURN NULL; END IF;
  EXECUTE format('SELECT jsonb_build_object(''revision'', h.revision, ''party'', h.%I, ''state'', h.%I::text, ''currency'', h.%I::text,
        ''total'', h.%I::text, ''subtotal'', h.%I::text, ''number'', h.%I::text,
        ''lines'', (SELECT count(*) FROM north_star_module.%I l WHERE (l.tenant_id, l.environment_id, l.%I) = ($1, $2, h.record_id) AND l.archived_at IS NULL))
      FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id, h.%I) = ($1, $2, $3, $4) AND h.archived_at IS NULL',
      invoice->>'party', invoice->>'state', invoice->>'currency', invoice->>'total', invoice->>'subtotal', invoice->>'number',
      invoice->>'lineTable', invoice->>'parent', invoice->>'table', invoice->>'company')
    INTO said USING t, e, record, company;
  IF said IS NULL THEN RETURN NULL; END IF;
  SELECT p.counterparty_company_id INTO buyer FROM platform.intercompany_parties p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.side, p.party_entity_id, p.party_record_id)
      = (t, e, company, 'customer', invoice->>'partyEntity', (said->>'party')::uuid) AND p.ended_at IS NULL;
  IF buyer IS NULL OR NOT north_star_internal.intercompany_may(released, buyer, bill, true) THEN RETURN NULL; END IF;
  SELECT p.party_record_id INTO supplier FROM platform.intercompany_parties p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.counterparty_company_id, p.side, p.party_entity_id)
      = (t, e, buyer, company, 'supplier', bill->>'partyEntity') AND p.ended_at IS NULL;
  SELECT * INTO made FROM platform.intercompany_bills b
    WHERE (b.tenant_id, b.environment_id, b.invoice_record_id) = (t, e, record) AND b.replaced_at IS NULL;
  RETURN jsonb_build_object('buyer', buyer, 'billEntity', bill->>'entity', 'supplierEntity', bill->>'partyEntity', 'supplier', supplier,
    'revision', said->'revision', 'number', said->'number', 'currency', said->'currency', 'total', said->'total', 'lines', said->'lines',
    'issued', coalesce(said->>'state' IN (invoice#>>'{item,states,open}', invoice#>>'{item,states,partiallySettled}', invoice#>>'{item,states,settled}'), false),
    -- How tax applies between two own companies is not decided (companies_taxed): any registration, any assessment,
    -- also of 0.00, or an amount beside the lines, whatever release worked it out.
    'taxed', coalesce(north_star_internal.companies_taxed(company, buyer, entity, record),
      CASE WHEN (said->>'total')::numeric IS DISTINCT FROM (said->>'subtotal')::numeric THEN 'document' END),
    -- CURRENCY-1: both books are kept in the currency of the invoice. Books without one of their own
    -- go by what they hold, as the consolidated read does (0189).
    'otherCurrency', EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id) = (t, e) AND c.company_id IN (company, buyer)
      AND CASE WHEN c.home_currency IS NOT NULL THEN c.home_currency IS DISTINCT FROM said->>'currency'
        ELSE EXISTS (SELECT FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, c.company_id)
          AND b.currency_code IS DISTINCT FROM said->>'currency'
          GROUP BY b.account_id, b.currency_code HAVING sum(b.debit_total - b.credit_total) <> 0) END),
    'bill', made.bill_record_id, 'requestKey', made.request_key,
    'standing', made.bill_record_id IS NOT NULL
      AND NOT north_star_internal.intercompany_bill_over(north_star_internal.intercompany_shape(released, made.bill_entity_id), made.bill_record_id)); END $$;

-- The two sources of the shared lists tell both: the columns of before keep the currency of the
-- entry, and more say it at home. ledger_source_lines is stated whole over its text of 0417: that
-- one's `marks` and who may read them, unchanged, then the columns at home.
-- Without JIT: PostgreSQL compiled the statement anew for every call, 0.7 s each for a dozen accounts
-- where the sum itself takes 0.02 s.
DROP FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date);
DROP FUNCTION north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date);

CREATE FUNCTION north_star_internal.ledger_source_lines(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date)
 RETURNS TABLE(row_id text, entry text, day date, code text, account text, kind text, class text, currency text, debit numeric, credit numeric, net numeric, how text, takes_back text, from_type text, from_record uuid, job_type text, job_record uuid, marks jsonb, home_debit numeric, home_credit numeric, home_net numeric, home_currency text, booked_with text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET enable_nestloop TO 'off'
 SET jit TO 'off'
AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; seen text[]; shown text[]; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog');
  -- The one plain read of a type, as the drill of the general ledger finds it (ledger_visible_source, 0106).
  SELECT coalesce(array_agg(r.type_id), '{}') INTO seen FROM (
    SELECT q->>'sourceEntityId' AS type_id FROM jsonb_array_elements(catalog->'queries') q
      WHERE q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
        AND q#>>'{legalEntityScope,cardinality}' = 'exactlyOne' AND q#>>'{filter,kind}' = 'booleanPredicate' AND q#>>'{filter,value}' = 'true'
        AND q->>'sourceEntityId' IN (
          SELECT x.source_type_id FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
            AND x.accounting_date BETWEEN since_day AND through_day AND x.source_type_id IS NOT NULL
          UNION SELECT m->>'entityId' FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
            WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company))
      GROUP BY 1 HAVING count(*) = 1 AND bool_and(north_star_internal.ledger_may(company, q->>'permissionId', q->>'sourceEntityId'))) r;
  -- The kinds this release declares whose list this person may read in this company, as the page of one asks.
  SELECT coalesce(array_agg(k->>'dimensionId'), '{}') INTO shown
    FROM jsonb_array_elements(coalesce(catalog#>'{ledgerDimensions,kinds}', '[]')) k
    WHERE north_star_internal.ledger_may(company, k#>>'{read,permissionId}', k#>>'{read,resourceId}');
  RETURN QUERY
    SELECT x.entry_number || '/' || l.line_number, x.entry_number::text, x.accounting_date, a.account_code, a.account_code || ' ' || a.label,
        split_part(a.kind_role_id, ':role.', 2), k.role_class, l.currency_code, d.debit, d.credit, d.debit - d.credit, x.entry_kind,
        CASE WHEN x.reverses_entry_id IS NOT NULL OR coalesce(x.reason_code, '') IN ('openItem.void', 'openItem.carryInVoid', 'postingRule.reverse', 'currency.exchangeVoid')
          THEN 'yes' ELSE 'no' END,
        CASE WHEN x.source_type_id = ANY (seen) THEN x.source_type_id WHEN x.source_type_id IS NOT NULL THEN 'hidden' END,
        CASE WHEN x.source_type_id = ANY (seen) THEN x.record_id END,
        CASE WHEN j.type_id = ANY (seen) THEN j.type_id WHEN j.type_id IS NOT NULL THEN 'hidden' END,
        CASE WHEN j.type_id = ANY (seen) THEN j.record_id END,
        CASE WHEN l.dimension_set_id IS NOT NULL THEN (
          SELECT jsonb_object_agg(m->>'dimensionId', CASE WHEN m->>'dimensionId' = ANY (shown) THEN m->>'recordId' ELSE 'hidden' END)
          FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
          WHERE (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (t, e, company, l.dimension_set_id)
            AND m->>'dimensionId' <> 'costObject') END,
        h.debit, h.credit, h.debit - h.credit, coalesce(c.home_currency, l.currency_code),
        -- Money that changed its currency is two entries of one act; so is what took it back.
        coalesce((SELECT f.entry_number::text FROM platform.currency_exchanges r JOIN platform.ledger_entries f
            ON (f.tenant_id, f.environment_id, f.entry_id) = (r.tenant_id, r.environment_id, CASE WHEN x.entry_id IN (r.from_entry, r.to_entry) THEN r.from_entry ELSE r.undo_from_entry END)
          WHERE (x.reason_code IN ('currency.exchange', 'currency.exchangeVoid') OR (x.reason_code IN ('openItem.issue', 'openItem.void') AND x.rate_from IN ('arrived', 'entry')))
            AND (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)
            AND x.entry_id IN (r.from_entry, r.to_entry, r.undo_from_entry, r.undo_to_entry)), x.entry_number::text)
      FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      CROSS JOIN LATERAL (SELECT
        round(CASE l.side WHEN 'D' THEN l.amount ELSE 0 END / 10::numeric ^ u.minor_unit, u.minor_unit) AS debit,
        round(CASE l.side WHEN 'C' THEN l.amount ELSE 0 END / 10::numeric ^ u.minor_unit, u.minor_unit) AS credit) d
      JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (x.tenant_id, x.environment_id, x.company_id)
      JOIN platform.ledger_currencies v ON v.currency_code = coalesce(c.home_currency, l.currency_code)
      CROSS JOIN LATERAL (SELECT
        round(CASE l.side WHEN 'D' THEN l.home_amount ELSE 0 END / 10::numeric ^ v.minor_unit, v.minor_unit) AS debit,
        round(CASE l.side WHEN 'C' THEN l.home_amount ELSE 0 END / 10::numeric ^ v.minor_unit, v.minor_unit) AS credit) h
      LEFT JOIN LATERAL (SELECT m->>'entityId' AS type_id, (m->>'recordId')::uuid AS record_id
        FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (t, e, company, l.dimension_set_id)
          AND m->>'dimensionId' = 'costObject' LIMIT 1) j ON true
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date BETWEEN since_day AND through_day; END $$;

CREATE FUNCTION north_star_internal.ledger_source_balances(company uuid, released uuid, pinned_fence bigint, epoch text, through_day date)
 RETURNS TABLE(row_id text, code text, account text, kind text, class text, currency text, debit numeric, credit numeric, net numeric, this_year text, home_debit numeric, home_credit numeric, home_net numeric, home_currency text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET enable_nestloop TO 'off'
 SET jit TO 'off'
AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); fiscal date; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  SELECT north_star_internal.ledger_fiscal_start(through_day, c.fiscal_month) INTO fiscal
    FROM north_star_internal.calendar_for_civil_day(t, e, company, through_day) c;
  RETURN QUERY
    SELECT a.account_id || '/' || h.currency_code || '/' || h.this_year, a.account_code, a.account_code || ' ' || a.label,
        split_part(a.kind_role_id, ':role.', 2), k.role_class, h.currency_code,
        round(h.debit / 10::numeric ^ u.minor_unit, u.minor_unit), round(h.credit / 10::numeric ^ u.minor_unit, u.minor_unit),
        round((h.debit - h.credit) / 10::numeric ^ u.minor_unit, u.minor_unit), h.this_year,
        round(h.home_debit / 10::numeric ^ v.minor_unit, v.minor_unit), round(h.home_credit / 10::numeric ^ v.minor_unit, v.minor_unit),
        round((h.home_debit - h.home_credit) / 10::numeric ^ v.minor_unit, v.minor_unit), v.currency_code
      FROM (SELECT l.account_id, l.currency_code, sum(CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END) AS debit,
          sum(CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END) AS credit,
          sum(CASE l.side WHEN 'D' THEN l.home_amount::numeric ELSE 0 END) AS home_debit, sum(CASE l.side WHEN 'C' THEN l.home_amount::numeric ELSE 0 END) AS home_credit,
          CASE WHEN r.role_class NOT IN ('income', 'expense') OR x.accounting_date >= fiscal THEN 'yes' ELSE 'no' END AS this_year
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id, currency_code)
        JOIN platform.ledger_accounts o USING (tenant_id, environment_id, company_id, account_id)
        JOIN platform.ledger_core_roles r ON r.role_id = o.kind_role_id
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date <= through_day
        GROUP BY 1, 2, this_year) h
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, h.account_id)
      JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
      JOIN platform.ledger_currencies u ON u.currency_code = h.currency_code
      JOIN platform.ledger_companies c ON (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
      JOIN platform.ledger_currencies v ON v.currency_code = coalesce(c.home_currency, h.currency_code); END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date),
  north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date) FROM PUBLIC, north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date),
  north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date) TO north_star_module_runtime;

-- CARD-1 (0440): whether a line and its paper would count one purchase twice. The entries of a paper can be in
-- two currencies, so what is left of it is kept apart by currency; 0440's two texts are otherwise as they were.
CREATE OR REPLACE FUNCTION north_star_internal.bank_paper_part(design jsonb, company uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  own uuid[]; paid uuid[]; gone uuid[]; last text; number text; BEGIN
  SELECT array_agg(x.entry_id), (array_agg(x.reason_code ORDER BY x.entry_number DESC))[1] INTO own, last FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) = (t, e, company, entity, record);
  IF own IS NOT NULL THEN
    paid := ARRAY(SELECT x.entry_id FROM north_star_internal.bank_paper_settled_by(design->'paid', company, record) p JOIN platform.ledger_entries x
      ON (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id) = (t, e, company, p.entity_id, p.record_id));
    -- What takes an entry back is of its record or names the entry. The journal is read only where there is such a one.
    gone := ARRAY(SELECT n.id FROM north_star_internal.bank_undone_pairs(company) p CROSS JOIN LATERAL (VALUES (p.entry_id), (p.undo_id)) n(id)
      WHERE n.id = ANY (own || paid) AND (EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (own || paid)
          GROUP BY x.source_type_id, x.record_id HAVING count(*) > 1)
        OR EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.reverses_entry_id = ANY (own || paid))));
    own := ARRAY(SELECT x FROM unnest(own) x WHERE x <> ALL (gone));
    paid := ARRAY(SELECT x FROM unnest(paid) x WHERE x <> ALL (gone));
    SELECT min(x.entry_number)::text INTO number FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id) = (t, e) AND x.entry_id = ANY (own)
      AND north_star_internal.bank_entry_counts(company, x.entry_id); END IF;
  IF number IS NULL AND ((own IS NOT NULL AND (cardinality(own) > 0 OR last IS DISTINCT FROM 'postingRule.reverse')) OR NOT (design->>'posts')::boolean) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('booked', coalesce(number, 'will'), 'entries', to_jsonb(coalesce(own || paid, '{}')),
    'left', (SELECT coalesce(jsonb_agg(jsonb_build_object('account', z.account_id, 'currency', z.currency_code, 'net', z.net)), '[]') FROM (
      SELECT j.account_id, j.currency_code, sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) AS net FROM platform.ledger_lines j
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (j.tenant_id, j.environment_id, j.company_id, j.account_id)
        JOIN platform.ledger_core_roles k ON k.role_id = a.kind_role_id
        WHERE (j.tenant_id, j.environment_id) = (t, e) AND j.entry_id = ANY (own || paid) AND k.role_class IN ('asset', 'liability') AND k.control_subledger_id IS NULL
        GROUP BY 1, 2 HAVING sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) <> 0) z)); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_counts_twice(company uuid, line uuid, part jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH of_line AS MATERIALIZED (SELECT DISTINCT x.entry_id, x.entry_number, x.reason_code, sign(l.amount) AS way
      FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
      JOIN platform.bank_lines l ON (l.tenant_id, l.environment_id, l.line_id) = (m.tenant_id, m.environment_id, m.line_id)
      WHERE $3 IS NOT NULL AND (m.tenant_id, m.environment_id, m.company_id, m.line_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2) AND m.live),
    pays AS MATERIALIZED (SELECT o.entry_id, bool_or(abs(n.net) >= abs(w.net)) AS whole FROM of_line o
      CROSS JOIN LATERAL (SELECT j.account_id, j.currency_code, sum(CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) AS net FROM platform.ledger_lines j
        WHERE (j.tenant_id, j.environment_id, j.entry_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), o.entry_id) GROUP BY 1, 2) n
      JOIN jsonb_to_recordset($3->'left') AS w(account uuid, currency text, net numeric) ON (w.account, w.currency) = (n.account_id, n.currency_code) AND sign(w.net) = o.way AND sign(n.net) = -o.way
      GROUP BY 1)
  SELECT min(o.entry_number) || ' ' || ($3->>'booked') FROM of_line o
    WHERE o.reason_code IS DISTINCT FROM 'bank.difference' AND NOT EXISTS (SELECT FROM pays p WHERE p.entry_id = o.entry_id)
      AND north_star_internal.bank_entry_counts($1, o.entry_id)
      AND NOT EXISTS (SELECT FROM of_line y WHERE $3->'entries' ? y.entry_id::text) AND NOT EXISTS (SELECT FROM pays p WHERE p.whole)
$$;
