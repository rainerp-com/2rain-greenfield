-- SALES-TAX-T8: the tax report of one company and its tie to the books
-- (lane-briefs/SALES-TAX-1-DESIGN.md sections 2.4 and 6). Functions that only
-- read; no table, role, permission, ledger role or account kind. Provisional
-- number; the join renumbers.
--
-- 0. Who: the engine right behind every ledger report (0106) AND the
--    application's own permission for its journal inquiry (the trial balance's),
--    both in this company. The engine right alone also comes with closing the
--    books and with entries between companies, and opens nothing here.
-- 1. By the accounting date of the entry: a bill's own date, and for a void the
--    day it was booked. Never by today's rates, codes or accounts.
-- 2. Tax on sales and to claim back are ledger lines (role and tax of the
--    line). Sales are the bills' stored evidence, a credit or a void as a
--    minus. Tax claimed back by hand (0317) has a figure of its own, beside the
--    difference. Sales whose document has no tax answer stand apart, from their
--    entry, and are never put under "without this tax".
-- 3. The tie, for each tax account and currency: tax stored with the bills, on
--    the account each bill's OWN entry used, plus entered by hand, plus brought
--    over, against every line of the account.
-- 4. What does not tie is a row of its own: a stored tax that differs from the
--    bill's lines, a tax line without stored tax, a bill with tax or a void
--    without its entry. Nothing is netted between bills or taxes. A bill older
--    than the books cannot be in them: it is named apart, once.
-- 5. Amounts are whole minor units of one currency; two are never added.
-- 6. With `ask` the same facts come back as the rows behind one figure, with
--    their count and sum. A document the reader may not open keeps its amount
--    and loses its name (ledger_visible_source, 0106).
-- Past the row budget the answer is {"kind":"narrow"} with the last day up to
-- which the period would fit, never a part of the figures.
CREATE FUNCTION north_star_internal.tax_report_queries(released uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb
    FROM platform.tenant_release_chunk_links l JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)
      AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload' LIMIT 1
$$;

-- The permission of the application's own ledger reports, held in this company.
-- An application without such a report refuses.
CREATE FUNCTION north_star_internal.tax_report_may_read(company uuid, queries jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(queries->'queries') q
    WHERE q#>>'{readModel,capability,targetId}'='northstar.ledger:capability.ledger_report_read'
      AND q#>>'{readModel,binding}'='northstar.ledger:read_model.journal_inquiry_v1' AND q->>'lifecycle'='active'
      AND north_star_internal.ledger_may(company,q->>'permissionId',q->>'sourceEntityId'))
$$;

CREATE FUNCTION platform.tax_report_access(company uuid, released uuid, pinned_fence bigint, epoch text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.ledger_report_access(company,released,pinned_fence,epoch)
    AND north_star_internal.tax_report_may_read(company,north_star_internal.tax_report_queries(released))
$$;

CREATE FUNCTION platform.tax_report_page(company uuid, released uuid, pinned_fence bigint, epoch text,
  since_day date, through_day date, ask jsonb, first_row integer, page_size integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; cal record; storage jsonb; queries jsonb; answer jsonb; opened boolean := since_day IS NULL;
  most constant integer := 10000; longest date; BEGIN
  IF platform.tax_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.books_start,c.closed_through INTO books,closed FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF books IS NULL THEN RETURN '{"kind":"booksNotStarted"}'; END IF;
  through_day := coalesce(through_day,north_star_internal.ledger_business_day(company,statement_timestamp()));
  IF NOT isfinite(through_day) OR first_row IS NULL OR first_row < 0 OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 500
    THEN RETURN NULL; END IF;
  SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t,e,company,through_day);
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Opened without a day: the month of the last day, from the books' own start.
  since_day := coalesce(since_day,least(through_day,greatest(date_trunc('month',through_day)::date,books)));
  IF NOT isfinite(since_day) THEN RETURN NULL; END IF;
  IF since_day > through_day THEN RETURN '{"kind":"wrongDays"}'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  queries := north_star_internal.tax_report_queries(released);
  -- A name is looked up in both lists for every row (ledger_visible_source). Only the entries and words it reads are
  -- kept: with the whole design, 500 names on paper took longer than a report may.
  storage := jsonb_build_object('entities',(SELECT coalesce(jsonb_agg(jsonb_build_object('entityId',i->'entityId','legalEntity',i->'legalEntity',
      'physicalTableName',i->'physicalTableName','recordIdentity',i->'recordIdentity','archive',i->'archive')),'[]')
    FROM jsonb_array_elements(storage->'entities') i WHERE i#>>'{legalEntity,familyClassification}'='entityOwned'));
  queries := jsonb_build_object('queries',(SELECT coalesce(jsonb_agg(jsonb_build_object('permissionId',i->'permissionId','sourceEntityId',i->'sourceEntityId',
      'queryType',i->'queryType','tier',i->'tier','lifecycle',i->'lifecycle','legalEntityScope',i->'legalEntityScope','filter',i->'filter')),'[]')
    FROM jsonb_array_elements(queries->'queries') i WHERE i->>'queryType'='get' AND i->>'tier'='q0' AND i->>'lifecycle'='active' AND NOT (i ? 'readModel')));
  WITH lines AS MATERIALIZED (
    -- Every line of every tax account in the period, above zero on its normal side.
    SELECT x.entry_id,x.entry_number,x.accounting_date AS day,x.entry_kind,x.reason_code,x.source_type_id,x.record_id,
      l.currency_code,l.account_id,l.qualifier AS tax_id,a.kind_role_id='northstar.ledger:role.tax_payable' AS collects,
      CASE WHEN (l.side='C')=(a.kind_role_id='northstar.ledger:role.tax_payable') THEN l.amount ELSE -l.amount END::numeric AS amount,
      CASE WHEN x.entry_kind='opening' THEN 'opening' WHEN x.entry_kind IN ('posting','recognition') THEN 'bills' ELSE 'hand' END AS origin,
      -- What a line by hand says of itself; a reversal means what its entry meant.
      h.tax_use IS NOT DISTINCT FROM 'claimedBack' AS by_hand
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
      LEFT JOIN platform.ledger_hand_tax_lines h ON (h.tenant_id,h.environment_id,h.entry_id,h.line_number)
        =(t,e,coalesce(x.reverses_entry_id,x.entry_id),l.line_number)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
        AND a.kind_role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
      LIMIT most+1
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
      LIMIT most+1
  ), stored AS MATERIALIZED (
    SELECT d.*,1::bigint AS n,k.component_id AS tax_id,d.direction='output' AS collects,
      d.sign*power(10::numeric,d.minor_unit)*CASE d.direction WHEN 'output' THEN k.tax ELSE k.recoverable END AS booked_tax,
      d.sign*power(10::numeric,d.minor_unit)*k.taxable_base AS base,
      d.sign*power(10::numeric,d.minor_unit)*(k.tax-k.recoverable) AS unclaimed
      FROM assessed d JOIN platform.document_tax_component_totals k ON (k.tenant_id,k.environment_id,k.assessment_id)=(t,e,d.assessment_id)
      WHERE (SELECT count(*) FROM assessed)<=most AND (SELECT count(*) FROM lines)<=most LIMIT 3*most+1
  ), sales AS (
    -- A credit that takes back an invoice from before tax bears no tax answer.
    SELECT d.*,d.sign*power(10::numeric,d.minor_unit)*d.subtotal AS net FROM assessed d
      WHERE d.direction='output' AND d.entry_id IS NOT NULL
        AND EXISTS (SELECT FROM platform.document_tax_lines l WHERE (l.tenant_id,l.environment_id,l.assessment_id)=(t,e,d.assessment_id))
  ), bare AS MATERIALIZED (
    -- Sales without a tax answer: the entry has a customer's side and what was
    -- earned (or put off, or passed on), and no line of the document names a
    -- tax code. Money received and deposits earn nothing and are no sale.
    SELECT x.entry_number,x.accounting_date AS day,x.source_type_id AS document_entity_id,x.record_id,x.reason_code AS reason,x.currency_code,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::numeric AS net
      FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
      JOIN platform.ledger_core_roles r ON r.role_id=l.role_id
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
        AND x.entry_kind='posting' AND x.reason_code IN ('openItem.issue','openItem.void')
        AND (r.role_class IN ('income','expense') OR r.role_id='northstar.ledger:role.deferred_revenue')
        AND EXISTS (SELECT FROM platform.ledger_lines c WHERE (c.tenant_id,c.environment_id,c.entry_id)=(t,e,x.entry_id)
          AND c.role_id='northstar.ledger:role.receivable')
        AND NOT EXISTS (SELECT FROM platform.document_tax_assessments d JOIN platform.document_tax_lines k USING (tenant_id,environment_id,assessment_id)
          WHERE (d.tenant_id,d.environment_id,d.document_entity_id,d.record_id)=(t,e,x.source_type_id,x.record_id))
      GROUP BY x.entry_id,1,2,3,4,5,6 LIMIT most+1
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
  ), wrong AS (
    SELECT *,CASE WHEN entry_id IS NULL AND reason_code='openItem.void' THEN 'noVoidEntry' WHEN entry_id IS NULL THEN 'noEntry'
      WHEN evidence THEN 'differs' ELSE 'noStoredTax' END AS why FROM compared WHERE stored<>amount
  ), broken AS (
    SELECT * FROM wrong WHERE NOT (why='noEntry' AND day<books)
  ), early AS (
    SELECT currency_code,day,source_type_id,record_id,sum(stored) AS stored,
      row_number() OVER (ORDER BY day,source_type_id COLLATE "C",record_id) AS n FROM wrong WHERE why='noEntry' AND day<books GROUP BY 1,2,3,4
  ), taxes AS (
    SELECT currency_code,tax_id,sum(taxed) AS taxed,sum(collected) AS collected,sum(claimed) AS claimed,sum(unclaimed) AS unclaimed,sum(by_hand) AS by_hand FROM (
      SELECT currency_code,tax_id,CASE WHEN collects THEN base ELSE 0 END AS taxed,0 AS collected,0 AS claimed,
        CASE WHEN collects THEN 0 ELSE unclaimed END AS unclaimed,0 AS by_hand FROM stored WHERE entry_id IS NOT NULL
      UNION ALL SELECT currency_code,tax_id,0,CASE WHEN collects THEN amount ELSE 0 END,CASE WHEN collects THEN 0 ELSE amount END,0,0
        FROM lines WHERE origin='bills'
      UNION ALL SELECT currency_code,tax_id,0,0,0,0,CASE WHEN collects THEN -amount ELSE amount END FROM lines WHERE by_hand) f GROUP BY 1,2
  ), nets AS (
    SELECT currency_code,sum(net) AS net,sum(bare) AS bare,count(DISTINCT (document_entity_id,record_id)) FILTER (WHERE bare IS NOT NULL) AS bare_count FROM (
      SELECT currency_code,net,NULL::numeric AS bare,document_entity_id,record_id FROM sales
      UNION ALL SELECT currency_code,0,net,document_entity_id,record_id FROM bare) f GROUP BY 1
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
      SELECT 'sold' AS figure,currency_code,NULL::text AS tax_id,NULL::uuid AS account_id,entry_number,day,document_entity_id AS source_type_id,record_id,reason AS reason_code,'bills' AS origin,net AS amount FROM sales
      UNION ALL SELECT 'bare',currency_code,NULL,NULL,entry_number,day,document_entity_id,record_id,reason,'bills',net FROM bare
      UNION ALL SELECT 'all',currency_code,NULL,NULL,entry_number,day,document_entity_id,record_id,reason,'bills',net FROM sales
      UNION ALL SELECT 'all',currency_code,NULL,NULL,entry_number,day,document_entity_id,record_id,reason,'bills',net FROM bare
      UNION ALL SELECT 'taxed',currency_code,tax_id,NULL,entry_number,day,document_entity_id,record_id,reason,'bills',base FROM stored WHERE collects AND entry_id IS NOT NULL
      -- One sum for each bill, never a search through every bill for each.
      UNION ALL SELECT 'untaxed',currency_code,ask->>'tax',NULL,entry_number,day,document_entity_id,record_id,reason,'bills',sum(part) FROM (
        SELECT currency_code,entry_number,day,document_entity_id,record_id,reason,net AS part FROM sales
        UNION ALL SELECT currency_code,entry_number,day,document_entity_id,record_id,reason,-base FROM stored WHERE collects AND entry_id IS NOT NULL AND tax_id=ask->>'tax') u
        GROUP BY currency_code,entry_number,day,document_entity_id,record_id,reason
      UNION ALL SELECT 'collected',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin='bills' AND collects
      UNION ALL SELECT 'claimed',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin='bills' AND NOT collects
      UNION ALL SELECT 'difference',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,CASE WHEN collects THEN amount ELSE -amount END FROM lines WHERE origin='bills'
      UNION ALL SELECT 'claimedByHand',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,CASE WHEN collects THEN -amount ELSE amount END FROM lines WHERE by_hand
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
  SELECT CASE WHEN (SELECT count(*) FROM lines)>most OR (SELECT count(*) FROM assessed)>most OR (SELECT count(*) FROM bare)>most OR (SELECT count(*) FROM stored)>3*most
    THEN '{"kind":"narrow"}'::jsonb ELSE jsonb_build_object('kind','report',
    'meta',jsonb_build_object('company',company,'from',since_day,'through',through_day,'opened',opened,'booksStart',books,'closedThrough',closed,
      'zone',cal.zone,'boundary',cal.boundary,'readInstant',statement_timestamp()),
    'currencies',(SELECT coalesce(jsonb_object_agg(u.currency_code,u.minor_unit),'{}') FROM platform.ledger_currencies u
      WHERE u.currency_code IN (SELECT currency_code FROM lines UNION SELECT currency_code FROM assessed UNION SELECT currency_code FROM bare)),
    'sales',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'all',trim_scale(net+coalesce(bare,0))::text,'sold',trim_scale(net)::text,
        'bare',trim_scale(coalesce(bare,0))::text,'bareCount',bare_count) ORDER BY currency_code COLLATE "C"),'[]') FROM nets),
    'taxes',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',x.currency_code,'tax',x.tax_id,'label',c.label,'place',p.label,
        'taxed',trim_scale(x.taxed)::text,'untaxed',trim_scale(coalesce(n.net,0)-x.taxed)::text,'collected',x.collected::text,'claimed',x.claimed::text,
        'difference',(x.collected-x.claimed)::text,'unclaimed',trim_scale(x.unclaimed)::text,'claimedByHand',x.by_hand::text)
        ORDER BY x.currency_code COLLATE "C",x.tax_id IS NULL,c.label COLLATE "C",x.tax_id COLLATE "C"),'[]')
      FROM taxes x LEFT JOIN nets n USING (currency_code)
      LEFT JOIN platform.tax_components c ON (c.tenant_id,c.environment_id,c.component_id)=(t,e,x.tax_id)
      LEFT JOIN platform.tax_places p ON (p.tenant_id,p.environment_id,p.jurisdiction_id)=(t,e,c.jurisdiction_id)),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',x.currency_code,'account',x.account_id,'code',a.account_code,'label',a.label,
        'collects',a.kind_role_id='northstar.ledger:role.tax_payable','bills',trim_scale(x.bills)::text,'hand',x.hand::text,'opening',x.opening::text,
        'movement',x.movement::text,'difference',trim_scale(x.movement-x.bills-x.hand-x.opening)::text)
        ORDER BY x.currency_code COLLATE "C",a.account_code COLLATE "C",x.account_id),'[]')
      FROM accounts x JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,x.account_id)),
    'earlyCount',(SELECT count(*) FROM early),
    'early',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',y.currency_code,'day',y.day,'stored',trim_scale(y.stored)::text,
        'type',y.visible->>'source_type_id','record',y.visible->>'record_id') ORDER BY y.n),'[]') FROM (SELECT f.*,
          north_star_internal.ledger_visible_source(t,e,company,f.source_type_id,f.record_id,1,storage,queries) AS visible FROM early f WHERE f.n<=50) y),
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
  IF answer->>'kind' <> 'narrow' THEN RETURN answer; END IF;
  -- Too much: the day before the first one that no longer fits, if there is one.
  -- Counted as the limit above counts; what it does not count (money received, a
  -- supplier's bill without tax) never shortens the period.
  SELECT CASE WHEN min(f.day)>since_day THEN min(f.day)-1 END INTO longest FROM (
    SELECT c.day,sum(sum(c.lines)) OVER w AS lines,sum(sum(c.assessed)) OVER w AS assessed,sum(sum(c.taxes)) OVER w AS taxes,sum(sum(c.bare)) OVER w AS bare FROM (
      SELECT x.accounting_date AS day,count(*) AS lines,0::bigint AS assessed,0::bigint AS taxes,0::bigint AS bare
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
        JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE a.kind_role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
          AND (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day GROUP BY 1
      UNION ALL
      SELECT d.day,0,count(*),sum((SELECT count(*) FROM platform.document_tax_component_totals k
          WHERE (k.tenant_id,k.environment_id,k.assessment_id)=(t,e,d.assessment_id))),0 FROM (
        SELECT x.accounting_date AS day,s.assessment_id FROM platform.ledger_entries x JOIN platform.document_tax_assessments s
            ON (s.tenant_id,s.environment_id,s.document_entity_id,s.record_id,s.company_id,s.currency_code)
              =(x.tenant_id,x.environment_id,x.source_type_id,x.record_id,x.company_id,x.currency_code)
          WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
            AND x.reason_code IN ('openItem.issue','openItem.void') AND x.entry_kind='posting'
        UNION ALL
        SELECT s.tax_point,s.assessment_id FROM platform.document_tax_assessments s
          WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND s.tax_point BETWEEN since_day AND through_day
            AND NOT EXISTS (SELECT FROM platform.ledger_entries i
              WHERE (i.tenant_id,i.environment_id,i.company_id,i.source_type_id,i.record_id,i.currency_code)
                =(t,e,company,s.document_entity_id,s.record_id,s.currency_code) AND i.reason_code='openItem.issue' AND i.entry_kind='posting')) d GROUP BY 1
      UNION ALL
      SELECT x.accounting_date,0,0,0,count(*) FROM platform.ledger_entries x
        WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN since_day AND through_day
          AND x.reason_code IN ('openItem.issue','openItem.void') AND x.entry_kind='posting'
          AND EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_core_roles r ON r.role_id=l.role_id
            WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,x.entry_id)
              AND (r.role_id='northstar.ledger:role.deferred_revenue' OR r.role_class IN ('income','expense')))
          AND EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,x.entry_id)
            AND l.role_id='northstar.ledger:role.receivable')
          AND NOT EXISTS (SELECT FROM platform.document_tax_assessments s JOIN platform.document_tax_lines k USING (tenant_id,environment_id,assessment_id)
            WHERE (s.tenant_id,s.environment_id,s.document_entity_id,s.record_id)=(t,e,x.source_type_id,x.record_id)) GROUP BY 1) c
      GROUP BY c.day WINDOW w AS (ORDER BY c.day)) f
    WHERE f.lines>most OR f.assessed>most OR f.taxes>3*most OR f.bare>most;
  RETURN jsonb_build_object('kind','narrow','from',since_day,'longest',longest);
-- No calendar resolves a void's day: the report is unavailable, never a part.
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM = 'calendar.undeclared' THEN RETURN NULL; END IF; RAISE; END $$;

-- Whether the menu names the page: a company whose ledger reports this person
-- may read. `inquiries` are the [permission, record type] pairs of the pinned
-- application's own ledger reports. It gives nothing; the report decides again.
CREATE FUNCTION platform.tax_report_offered(inquiries jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ledger_companies c
    WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND north_star_internal.ledger_may_read(c.company_id)
      AND EXISTS (SELECT FROM jsonb_array_elements(inquiries) i WHERE north_star_internal.ledger_may(c.company_id,i->>0,i->>1)))
$$;

REVOKE ALL ON FUNCTION north_star_internal.tax_report_queries(uuid),
  north_star_internal.tax_report_may_read(uuid,jsonb),
  platform.tax_report_access(uuid,uuid,bigint,text),
  platform.tax_report_page(uuid,uuid,bigint,text,date,date,jsonb,integer,integer),
  platform.tax_report_offered(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.tax_report_access(uuid,uuid,bigint,text),
  platform.tax_report_page(uuid,uuid,bigint,text,date,date,jsonb,integer,integer),
  platform.tax_report_offered(jsonb) TO north_star_runtime;
