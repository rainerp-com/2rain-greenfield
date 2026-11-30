-- Company-leading ranges for the complete months and the two civil-date edges.
CREATE INDEX ledger_balances_company_month ON platform.ledger_balances
  (tenant_id, environment_id, company_id, accounting_month, currency_code, account_id);
CREATE INDEX ledger_entries_company_day ON platform.ledger_entries
  (tenant_id, environment_id, company_id, accounting_date, currency_code, entry_number);

-- A calendar version starts at a business-day boundary. Select the version
-- actually in force at its candidate boundary, preferring the company's own.
CREATE FUNCTION north_star_internal.calendar_for_civil_day(t uuid, e uuid, company uuid, day date)
RETURNS TABLE (calendar_id uuid, version integer, zone text, boundary time, fiscal_month smallint)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v.calendar_id, v.version, v.time_zone, v.business_day_boundary, v.fiscal_year_start_month
  FROM platform.business_calendars c
  JOIN platform.business_calendar_versions v USING (tenant_id, calendar_id)
  WHERE c.tenant_id=t AND ((c.environment_id=e AND c.company_id=company) OR c.company_id IS NULL)
    AND north_star_internal.business_day_of(v.time_zone,v.business_day_boundary,
          v.effective_from - interval '1 microsecond') < day
  ORDER BY c.company_id IS NULL, v.effective_from DESC LIMIT 1
$$;

-- The earliest supported civil day clips a fiscal year that began before AD 1.
CREATE FUNCTION north_star_internal.ledger_fiscal_start(day date, fiscal_month smallint)
RETURNS date LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN extract(year FROM day)=1 AND extract(month FROM day)<fiscal_month THEN date '0001-01-01'
    ELSE make_date(extract(year FROM day)::integer - (extract(month FROM day)<fiscal_month)::integer,fiscal_month,1) END
$$;

CREATE FUNCTION platform.ledger_report_access(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_may_read(company)
    AND EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence) =
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released,pinned_fence))
    AND epoch = 'northstar.current-policy/' || coalesce((SELECT policy_version::text FROM platform.current_policy_epochs
      WHERE (tenant_id,environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())), '0')
    AND north_star_internal.ledger_company_live(company,false) IS NOT NULL
$$;

-- Provenance is a separate read. Resolve an active, unfiltered, company-scoped
-- get and its stored owner before returning any of the three identifiers.
CREATE FUNCTION north_star_internal.ledger_visible_source(t uuid,e uuid,company uuid,
  source_entity text,source_record uuid,source_revision bigint,storage jsonb,catalog jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE entity jsonb; permission text; visible boolean; BEGIN
  IF source_entity IS NULL OR source_record IS NULL OR source_revision IS NULL THEN RETURN NULL; END IF;
  SELECT item INTO STRICT entity FROM jsonb_array_elements(storage->'entities') item
    WHERE item->>'entityId'=source_entity AND item#>>'{legalEntity,familyClassification}'='entityOwned';
  SELECT item->>'permissionId' INTO STRICT permission FROM jsonb_array_elements(catalog->'queries') item
    WHERE item->>'sourceEntityId'=source_entity AND item->>'queryType'='get' AND item->>'tier'='q0'
      AND item->>'lifecycle'='active' AND NOT (item ? 'readModel') AND item#>>'{legalEntityScope,cardinality}'='exactlyOne'
      AND item#>>'{filter,kind}'='booleanPredicate' AND item#>>'{filter,value}'='true';
  IF NOT north_star_internal.ledger_may(company,permission,source_entity) THEN RETURN NULL; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4 AND %I IS NULL)',
    entity->>'physicalTableName',entity#>>'{legalEntity,column}',entity#>>'{recordIdentity,column}',entity#>>'{archive,archivedAtColumn}')
    INTO visible USING t,e,company,source_record;
  IF visible THEN RETURN jsonb_build_object('source_type_id',source_entity,'record_id',source_record,'source_header_revision',source_revision::text); END IF;
  RETURN NULL;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RETURN NULL; END $$;

-- All financial operands, labels, the entry counter and coverage share this
-- STABLE statement snapshot, including the reads made by the SQL functions.
CREATE FUNCTION platform.ledger_report_page(company uuid, released uuid, pinned_fence bigint, epoch text,
  detail boolean, as_of date, since_day date, wanted_account uuid, unit text, show_zero boolean,
  basis text, seek jsonb, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
    FROM platform.ledger_balances b
    WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month<whole_until
      AND (NOT detail OR basis<>'fiscal') AND (unit IS NULL OR b.currency_code=unit)
      AND (wanted_account IS NULL OR b.account_id=wanted_account)
    LIMIT 10001
  ), edges AS MATERIALIZED (
    SELECT l.account_id,l.currency_code,x.accounting_date AS day,l.entry_id,x.entry_number,l.line_number,l.role_id,l.qualifier,
      x.entry_kind,x.source_type_id,x.record_id,x.source_header_revision,
      CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END AS dr,
      CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END AS cr
    FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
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
      entry_kind,source_type_id,record_id,source_header_revision::text,dr::text,cr::text,running::text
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
    SELECT p.*, (to_jsonb(p)-'source_type_id'-'record_id'-'source_header_revision') || jsonb_build_object('has_source',p.record_id IS NOT NULL)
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

REVOKE ALL ON FUNCTION north_star_internal.ledger_visible_source(uuid,uuid,uuid,text,uuid,bigint,jsonb,jsonb),
  north_star_internal.ledger_fiscal_start(date,smallint),
  north_star_internal.calendar_for_civil_day(uuid,uuid,uuid,date),
  platform.ledger_report_access(uuid,uuid,bigint,text),
  platform.ledger_report_page(uuid,uuid,bigint,text,boolean,date,date,uuid,text,boolean,text,jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_report_access(uuid,uuid,bigint,text),
  platform.ledger_report_page(uuid,uuid,bigint,text,boolean,date,date,uuid,text,boolean,text,jsonb,integer) TO north_star_runtime;
