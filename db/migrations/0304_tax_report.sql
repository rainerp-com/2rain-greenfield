-- SALES-TAX-T8: the tax report of one company and its tie to the books
-- (lane-briefs/SALES-TAX-1-DESIGN.md sections 2.4 and 6). Two functions that
-- only read; no table, role, permission, ledger role or account kind. Both run
-- under the gate of every other ledger report (0106), so who may read those
-- reads this, and nobody else. Provisional number; the join renumbers.
--
-- 1. By the accounting date of the entry: a bill's own date, and for a void the
--    day it was booked. Never by today's rates, codes or accounts.
-- 2. Collected and claimed are ledger lines (role and tax of the line). Sales
--    are the bills' stored evidence, a credit or a void as a minus.
-- 3. The tie, for each tax account and currency: tax stored with the bills, on
--    the account each bill's OWN entry used, plus entered by hand, plus brought
--    over, against every line of the account.
-- 4. What does not tie is a row of its own: a stored tax that differs from the
--    bill's lines, a tax line without stored tax, a bill with tax or a void
--    without its entry. Nothing is netted between bills or taxes.
-- 5. Amounts are whole minor units of one currency; two are never added.
-- 6. With `ask` the same facts come back as the rows behind one figure, with
--    their count and sum. A document the reader may not open keeps its amount
--    and loses its name (ledger_visible_source, 0106).
-- Past the row budget the answer is {"kind":"narrow"}, never a part of it.
CREATE FUNCTION platform.tax_report_page(company uuid, released uuid, pinned_fence bigint, epoch text,
  since_day date, through_day date, ask jsonb, first_row integer, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; cal record; storage jsonb; queries jsonb; answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start,c.closed_through INTO books,closed FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL THEN RETURN '{"kind":"booksNotStarted"}'; END IF;
  through_day := coalesce(through_day,north_star_internal.ledger_business_day(company,statement_timestamp()));
  IF NOT isfinite(through_day) OR first_row IS NULL OR first_row < 0 OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 500
    THEN RETURN NULL; END IF;
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,through_day);
  IF NOT FOUND THEN RETURN NULL; END IF;
  since_day := coalesce(since_day,north_star_internal.ledger_fiscal_start(through_day,cal.fiscal_month));
  IF NOT isfinite(since_day) THEN RETURN NULL; END IF;
  IF since_day > through_day THEN RETURN '{"kind":"wrongDays"}'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb INTO queries
    FROM platform.tenant_release_chunk_links l JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(t,e,released) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload' LIMIT 1;
  WITH lines AS MATERIALIZED (
    -- Every line of every tax account in the period, above zero on its normal side.
    SELECT x.entry_id,x.entry_number,x.accounting_date AS day,x.entry_kind,x.reason_code,x.source_type_id,x.record_id,
      l.currency_code,l.account_id,l.qualifier AS tax_id,a.kind_role_id='northstar.ledger:role.tax_payable' AS collects,
      CASE WHEN (l.side='C')=(a.kind_role_id='northstar.ledger:role.tax_payable') THEN l.amount ELSE -l.amount END::numeric AS amount,
      CASE WHEN x.entry_kind='opening' THEN 'opening' WHEN x.entry_kind IN ('posting','recognition') THEN 'bills' ELSE 'hand' END AS origin
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
        AND a.kind_role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
      LIMIT 10001
  ), assessed AS MATERIALIZED (
    -- Each document with stored tax, once for its issue and once for its void:
    -- by its entry's day, or, without the entry it should have, by its own.
    SELECT a.assessment_id,a.document_entity_id,a.record_id,a.direction,a.currency_code,u.minor_unit,a.subtotal,v.reason,
      CASE v.reason WHEN 'openItem.void' THEN -1 ELSE 1 END*CASE a.effect WHEN 'charge' THEN 1 ELSE -1 END AS sign,
      v.entry_id,v.entry_number,v.day
      FROM (
        SELECT d.assessment_id,x.reason_code AS reason,x.entry_id,x.entry_number,x.accounting_date AS day
          FROM platform.ledger_entries x JOIN platform.document_tax_assessments d
            ON (d.tenant_id,d.environment_id,d.document_entity_id,d.record_id,d.company_id,d.currency_code)
              =(x.tenant_id,x.environment_id,x.source_type_id,x.record_id,x.company_id,x.currency_code)
          WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
            AND x.entry_kind='posting' AND x.reason_code IN ('openItem.issue','openItem.void')
        UNION ALL
        -- A bill from before the books started, voided since, was never in them.
        SELECT d.assessment_id,'openItem.issue',NULL,NULL,d.tax_point FROM platform.document_tax_assessments d
          WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,company) AND d.tax_point BETWEEN since_day AND through_day
            AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
              WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,d.assessment_id))
            AND NOT EXISTS (SELECT FROM platform.ledger_entries i
              WHERE (i.tenant_id,i.environment_id,i.company_id,i.source_type_id,i.record_id,i.currency_code)
                =(t,e,company,d.document_entity_id,d.record_id,d.currency_code) AND i.entry_kind='posting' AND i.reason_code='openItem.issue')
        UNION ALL
        SELECT m.assessment_id,'openItem.void',NULL,NULL,m.day FROM (
          SELECT d.assessment_id,greatest(d.tax_point,north_star_internal.ledger_business_day(company,w.withdrawn_at)) AS day
            FROM platform.document_tax_assessments d JOIN platform.document_tax_withdrawals w USING (tenant_id,environment_id,assessment_id)
            WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,company)
              AND NOT EXISTS (SELECT FROM platform.ledger_entries i
                WHERE (i.tenant_id,i.environment_id,i.company_id,i.source_type_id,i.record_id)
                  =(t,e,company,d.document_entity_id,d.record_id) AND i.entry_kind='posting' AND i.reason_code='openItem.void')
              AND EXISTS (SELECT FROM platform.ledger_entries i
                WHERE (i.tenant_id,i.environment_id,i.company_id,i.source_type_id,i.record_id)
                  =(t,e,company,d.document_entity_id,d.record_id) AND i.entry_kind='posting' AND i.reason_code='openItem.issue')) m
          WHERE m.day BETWEEN since_day AND through_day) v
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=(t,e,v.assessment_id)
      JOIN platform.ledger_currencies u USING (currency_code)
      LIMIT 10001
  ), stored AS MATERIALIZED (
    SELECT d.*,1::bigint AS n,k.component_id AS tax_id,d.direction='output' AS collects,
      d.sign*power(10::numeric,d.minor_unit)*CASE d.direction WHEN 'output' THEN k.tax ELSE k.recoverable END AS booked_tax,
      d.sign*power(10::numeric,d.minor_unit)*k.taxable_base AS base,
      d.sign*power(10::numeric,d.minor_unit)*(k.tax-k.recoverable) AS unclaimed
      FROM assessed d JOIN platform.document_tax_component_totals k ON (k.tenant_id,k.environment_id,k.assessment_id)=(t,e,d.assessment_id)
      WHERE (SELECT count(*) FROM assessed)<=10000 AND (SELECT count(*) FROM lines)<=10000 LIMIT 30001
  ), sales AS (
    -- A credit that takes back an invoice from before tax bears no tax answer.
    SELECT d.*,d.sign*power(10::numeric,d.minor_unit)*d.subtotal AS net FROM assessed d
      WHERE d.direction='output' AND d.entry_id IS NOT NULL
        AND EXISTS (SELECT FROM platform.document_tax_lines l WHERE (l.tenant_id,l.environment_id,l.assessment_id)=(t,e,d.assessment_id))
  ), booked AS (
    -- One bill's lines of one tax; its stored tax belongs to the first account.
    SELECT entry_id,entry_number,day,source_type_id,record_id,reason_code,currency_code,tax_id,collects,account_id,sum(amount) AS amount,
      row_number() OVER (PARTITION BY entry_id,tax_id,collects ORDER BY account_id) AS n
      FROM lines WHERE origin='bills' GROUP BY 1,2,3,4,5,6,7,8,9,10
  ), compared AS MATERIALIZED (
    SELECT coalesce(b.entry_id,s.entry_id) AS entry_id,coalesce(b.entry_number,s.entry_number) AS entry_number,coalesce(b.day,s.day) AS day,
      coalesce(b.source_type_id,s.document_entity_id) AS source_type_id,coalesce(b.record_id,s.record_id) AS record_id,
      coalesce(b.reason_code,s.reason) AS reason_code,coalesce(b.currency_code,s.currency_code) AS currency_code,
      coalesce(b.tax_id,s.tax_id) AS tax_id,coalesce(b.collects,s.collects) AS collects,b.account_id,
      coalesce(s.booked_tax,0) AS stored,coalesce(b.amount,0) AS amount,s.assessment_id IS NOT NULL AS evidence
      FROM booked b FULL JOIN stored s ON (s.entry_id,s.tax_id,s.collects,s.n)=(b.entry_id,b.tax_id,b.collects,b.n)
  ), broken AS (
    SELECT *,CASE WHEN entry_id IS NULL AND reason_code='openItem.void' THEN 'noVoidEntry' WHEN entry_id IS NULL THEN 'noEntry'
      WHEN evidence THEN 'differs' ELSE 'noStoredTax' END AS why FROM compared WHERE stored<>amount
  ), taxes AS (
    SELECT currency_code,tax_id,sum(taxed) AS taxed,sum(collected) AS collected,sum(claimed) AS claimed,sum(unclaimed) AS unclaimed FROM (
      SELECT currency_code,tax_id,CASE WHEN collects THEN base ELSE 0 END AS taxed,0 AS collected,0 AS claimed,
        CASE WHEN collects THEN 0 ELSE unclaimed END AS unclaimed FROM stored WHERE entry_id IS NOT NULL
      UNION ALL SELECT currency_code,tax_id,0,CASE WHEN collects THEN amount ELSE 0 END,CASE WHEN collects THEN 0 ELSE amount END,0
        FROM lines WHERE origin='bills') f GROUP BY 1,2
  ), nets AS (
    SELECT currency_code,sum(net) AS net FROM sales GROUP BY 1
  ), accounts AS (
    SELECT coalesce(m.currency_code,s.currency_code) AS currency_code,coalesce(m.account_id,s.account_id) AS account_id,
      coalesce(s.stored,0) AS bills,m.hand,m.opening,m.movement
      FROM (SELECT currency_code,account_id,sum(CASE origin WHEN 'hand' THEN amount ELSE 0 END) AS hand,
          sum(CASE origin WHEN 'opening' THEN amount ELSE 0 END) AS opening,sum(amount) AS movement FROM lines GROUP BY 1,2) m
      LEFT JOIN (SELECT currency_code,account_id,sum(stored) AS stored FROM compared WHERE account_id IS NOT NULL GROUP BY 1,2) s
        USING (currency_code,account_id)
  ), behind AS (
    -- The rows behind the one figure asked for.
    SELECT f.* FROM (
      SELECT 'sales' AS figure,currency_code,NULL::text AS tax_id,NULL::uuid AS account_id,entry_number,day,document_entity_id AS source_type_id,record_id,reason AS reason_code,'bills' AS origin,net AS amount FROM sales
      UNION ALL SELECT 'taxed',currency_code,tax_id,NULL,entry_number,day,document_entity_id,record_id,reason,'bills',base FROM stored WHERE collects AND entry_id IS NOT NULL
      UNION ALL SELECT 'untaxed',s.currency_code,ask->>'tax',NULL,s.entry_number,s.day,s.document_entity_id,s.record_id,s.reason,'bills',
        s.net-coalesce((SELECT k.base FROM stored k WHERE (k.assessment_id,k.reason,k.tax_id)=(s.assessment_id,s.reason,ask->>'tax')),0) FROM sales s
      UNION ALL SELECT 'collected',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin='bills' AND collects
      UNION ALL SELECT 'claimed',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin='bills' AND NOT collects
      UNION ALL SELECT 'difference',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,CASE WHEN collects THEN amount ELSE -amount END FROM lines WHERE origin='bills'
      UNION ALL SELECT 'unclaimed',currency_code,tax_id,NULL,entry_number,day,document_entity_id,record_id,reason,'bills',unclaimed FROM stored WHERE NOT collects AND entry_id IS NOT NULL
      UNION ALL SELECT 'bills',currency_code,NULL,account_id,entry_number,day,source_type_id,record_id,reason_code,'bills',stored FROM compared WHERE account_id IS NOT NULL
      UNION ALL SELECT origin,currency_code,NULL,account_id,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin<>'bills'
      UNION ALL SELECT 'movement',currency_code,NULL,account_id,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines) f
      WHERE ask IS NOT NULL AND f.figure=ask->>'figure' AND f.currency_code=ask->>'currency' AND f.amount<>0
        AND f.tax_id IS NOT DISTINCT FROM ask->>'tax' AND f.account_id::text IS NOT DISTINCT FROM ask->>'account'
  ), shown AS (
    SELECT b.*,row_number() OVER (ORDER BY day,entry_number,source_type_id COLLATE "C",record_id,amount) AS n FROM behind b
  ), named AS (
    SELECT s.*,north_star_internal.ledger_visible_source(t,e,company,s.source_type_id,s.record_id,1,storage,queries) AS visible
      FROM shown s WHERE s.n>first_row AND s.n<=first_row+page_size
  ), listed AS (
    SELECT b.*,row_number() OVER (ORDER BY currency_code COLLATE "C",day,entry_number NULLS FIRST,record_id,tax_id COLLATE "C",collects,account_id) AS n FROM broken b
  ), listed_named AS (
    SELECT l.*,north_star_internal.ledger_visible_source(t,e,company,l.source_type_id,l.record_id,1,storage,queries) AS visible FROM listed l WHERE l.n<=50
  )
  SELECT CASE WHEN (SELECT count(*) FROM lines)>10000 OR (SELECT count(*) FROM assessed)>10000 OR (SELECT count(*) FROM stored)>30000
    THEN '{"kind":"narrow"}'::jsonb ELSE jsonb_build_object('kind','report',
    'meta',jsonb_build_object('company',company,'from',since_day,'through',through_day,'booksStart',books,'closedThrough',closed,
      'zone',cal.zone,'boundary',cal.boundary,'readInstant',statement_timestamp()),
    'currencies',(SELECT coalesce(jsonb_object_agg(u.currency_code,u.minor_unit),'{}') FROM platform.ledger_currencies u
      WHERE u.currency_code IN (SELECT currency_code FROM lines UNION SELECT currency_code FROM assessed)),
    'sales',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'net',trim_scale(net)::text) ORDER BY currency_code COLLATE "C"),'[]') FROM nets),
    'taxes',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',x.currency_code,'tax',x.tax_id,'label',c.label,'place',p.label,
        'taxed',trim_scale(x.taxed)::text,'untaxed',trim_scale(coalesce(n.net,0)-x.taxed)::text,'collected',x.collected::text,'claimed',x.claimed::text,
        'difference',(x.collected-x.claimed)::text,'unclaimed',trim_scale(x.unclaimed)::text)
        ORDER BY x.currency_code COLLATE "C",x.tax_id IS NULL,c.label COLLATE "C",x.tax_id COLLATE "C"),'[]')
      FROM taxes x LEFT JOIN nets n USING (currency_code)
      LEFT JOIN platform.tax_components c ON (c.tenant_id,c.environment_id,c.component_id)=(t,e,x.tax_id)
      LEFT JOIN platform.tax_places p ON (p.tenant_id,p.environment_id,p.jurisdiction_id)=(t,e,c.jurisdiction_id)),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',x.currency_code,'account',x.account_id,'code',a.account_code,'label',a.label,
        'collects',a.kind_role_id='northstar.ledger:role.tax_payable','bills',trim_scale(x.bills)::text,'hand',x.hand::text,'opening',x.opening::text,
        'movement',x.movement::text,'difference',trim_scale(x.movement-x.bills-x.hand-x.opening)::text)
        ORDER BY x.currency_code COLLATE "C",a.account_code COLLATE "C",x.account_id),'[]')
      FROM accounts x JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,x.account_id)),
    'brokenCount',(SELECT count(*) FROM broken),
    'broken',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',l.currency_code,'why',l.why,'day',l.day,'entry',l.entry_number::text,
        'void',coalesce(l.reason_code='openItem.void',false),'tax',l.tax_id,'label',c.label,'account',a.account_code,'collects',l.collects,'stored',trim_scale(l.stored)::text,
        'booked',l.amount::text,'type',l.visible->>'source_type_id','record',l.visible->>'record_id') ORDER BY l.n),'[]')
      FROM listed_named l LEFT JOIN platform.tax_components c ON (c.tenant_id,c.environment_id,c.component_id)=(t,e,l.tax_id)
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,l.account_id)))
    || CASE WHEN ask IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('behind',jsonb_build_object(
      'count',(SELECT count(*) FROM behind),'sum',(SELECT trim_scale(coalesce(sum(amount),0))::text FROM behind),
      'rows',(SELECT coalesce(jsonb_agg(jsonb_build_object('day',day,'entry',entry_number::text,'origin',origin,'void',coalesce(reason_code='openItem.void',false),
        'source',record_id IS NOT NULL,'type',visible->>'source_type_id','record',visible->>'record_id','amount',trim_scale(amount)::text) ORDER BY n),'[]') FROM named))) END END INTO answer;
  RETURN answer;
-- No calendar resolves a void's day: the report is unavailable, never a part.
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM = 'calendar.undeclared' THEN RETURN NULL; END IF; RAISE; END $$;

-- Whether the menu names the page: a company whose books this person may read.
-- It says nothing else and gives nothing; the report decides again.
CREATE FUNCTION platform.tax_report_offered() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND north_star_internal.ledger_may_read(c.company_id))
$$;

REVOKE ALL ON FUNCTION platform.tax_report_page(uuid,uuid,bigint,text,date,date,jsonb,integer,integer),
  platform.tax_report_offered() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.tax_report_page(uuid,uuid,bigint,text,date,date,jsonb,integer,integer),
  platform.tax_report_offered() TO north_star_runtime;
