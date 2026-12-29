-- LEDGER-FILE-1. The whole ledger of one company for a file: every account
-- with its opening balance, each line of the period, and its closing balance.
-- It posts nothing and gives no right: both doors stand behind the gate of the
-- trial balance (ledger_report_access, 0106: journal read in the company, the
-- pinned release and fence, the current policy epoch, a live company), asked
-- again for every part.
--
-- One snapshot. ledger_file_accounts and every ledger_file_lines of one file
-- are read in one REPEATABLE READ transaction of the caller, so an entry
-- posted meanwhile is in none of them. The balances here are worked out apart
-- from the lines, and the caller adds the lines up against them.
--
-- One financial year. Balances are those of the trial balance (0106): income
-- and cost from the first day of the year, and what they were before it on one
-- line, "Prior years' earnings". Days of two years have no such balance, so
-- they are refused by name, as is a period with more lines than one file holds.

-- The record types among `types` whose records this person may open here: the
-- rule of ledger_visible_source (0106), asked once for a type. Whether one
-- record is there and may be opened is asked by the caller's own read.
CREATE FUNCTION north_star_internal.ledger_readable_types(company uuid, released uuid, types text[])
RETURNS text[] LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH storage AS MATERIALIZED (SELECT north_star_internal.ledger_release_storage() AS plan),
  catalog AS MATERIALIZED (
    SELECT north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog') AS plan
  ), owned AS (
    SELECT item->>'entityId' AS entity FROM storage, jsonb_array_elements(plan->'entities') item
      WHERE item->>'entityId'=ANY(types) AND item#>>'{legalEntity,familyClassification}'='entityOwned'
  ), reads AS (
    SELECT item->>'sourceEntityId' AS entity, min(item->>'permissionId') AS permission
      FROM catalog, jsonb_array_elements(plan->'queries') item
      WHERE item->>'sourceEntityId'=ANY(types) AND item->>'queryType'='get' AND item->>'tier'='q0'
        AND item->>'lifecycle'='active' AND NOT (item ? 'readModel') AND item#>>'{legalEntityScope,cardinality}'='exactlyOne'
        AND item#>>'{filter,kind}'='booleanPredicate' AND item#>>'{filter,value}'='true'
      GROUP BY 1 HAVING count(*)=1
  )
  SELECT coalesce(array_agg(entity ORDER BY entity COLLATE "C"),'{}') FROM owned JOIN reads USING (entity)
    WHERE north_star_internal.ledger_may(company,permission,entity)
$$;

CREATE FUNCTION platform.ledger_file_accounts(company uuid, released uuid, pinned_fence bigint, epoch text,
  since_day date, through_day date, unit text, most integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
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
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
        AND (unit IS NULL OR x.currency_code=unit) GROUP BY 1) days;
  IF held>most THEN
    RETURN jsonb_build_object('kind','tooMany','lines',held,'most',most,'from',since_day,'fits',fits); END IF;
  month_start := since_day - (extract(day FROM since_day)::integer-1);
  WITH facts AS (
    -- Whole months before the first day, then the days of its own month.
    SELECT b.account_id,b.currency_code,b.accounting_month AS day,b.debit_total::numeric AS dr,b.credit_total::numeric AS cr,0 AS n
      FROM platform.ledger_balances b
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month<month_start
        AND (unit IS NULL OR b.currency_code=unit)
    UNION ALL
    SELECT l.account_id,l.currency_code,x.accounting_date,CASE l.side WHEN 'D' THEN l.amount::numeric ELSE 0 END,
        CASE l.side WHEN 'C' THEN l.amount::numeric ELSE 0 END,1
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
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

-- One part of the lines, by currency, account and entry, after `seek`; of one
-- account, or of income and cost only, where the ledger page asks for that. A
-- line names its document only when its type may be opened by this person.
CREATE FUNCTION platform.ledger_file_lines(company uuid, released uuid, pinned_fence bigint, epoch text,
  since_day date, through_day date, unit text, wanted_account uuid, only_flow boolean, seek jsonb, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  IF since_day IS NULL OR through_day IS NULL OR only_flow IS NULL OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 5000 THEN RETURN NULL; END IF;
  WITH part AS MATERIALIZED (
    SELECT l.currency_code,a.account_code,l.account_id,x.entry_number,l.line_number,x.accounting_date,x.entry_kind,
        x.source_type_id,x.record_id,x.source_header_revision,l.side,l.amount,a.label,l.role_id,l.qualifier,l.entry_id
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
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
      ORDER BY currency_code COLLATE "C",account_code COLLATE "C",account_id,entry_number,line_number),'[]')
    INTO answer FROM part CROSS JOIN seen;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_readable_types(uuid,uuid,text[]),
  platform.ledger_file_accounts(uuid,uuid,bigint,text,date,date,text,integer),
  platform.ledger_file_lines(uuid,uuid,bigint,text,date,date,text,uuid,boolean,jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_file_accounts(uuid,uuid,bigint,text,date,date,text,integer),
  platform.ledger_file_lines(uuid,uuid,bigint,text,date,date,text,uuid,boolean,jsonb,integer) TO north_star_runtime;
