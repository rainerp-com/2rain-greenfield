-- ACCT-TAX-RETURN-1: GST and PST return summary (read only; no filing, no posting).
-- Number 0138 is provisional; the integrator renumbers it at merge.
-- Platform-owned and general: nothing here names a declared record type, field
-- or module. It reads the frozen tax evidence (0081, 0085) and the posted
-- journal (0071) of ONE company for a civil-day period and returns:
--   gst     per currency and federal registration bucket (NULL = unregistered):
--           sales and other revenue, tax collected, input tax credits, net tax;
--   pst     per currency, provincial component and registration bucket: taxable
--           and exempt sales, tax collected, tax paid on purchases;
--   tieOut  per currency, component and tax role: the evidence figure beside
--           the period movement of the ledger tax lines, the difference, the
--           part of it explained by timing and the unexplained rest;
--   timing  the documents behind the explained timing, one row each;
--   unattributed  tax-account lines with no component (manual entries);
--   documents     the events behind every figure (drill-down).
-- Dating (design read amendment 8; fix round 1): a charge counts on its tax
-- point. A credit (credit note) counts in the period it is issued: the
-- accounting date of its issue entry, or with none, the company business day of
-- its assessment instant; never on its declared tax point, which names the
-- original's. A withdrawal (void) counts, reversed, on the later of its issue's
-- day and the day of its reversing journal entry (or, with none, the company
-- business day of the withdrawal instant): it never lands before the issue it
-- reverses, so a counted issue is never left without its void, and a void in a
-- later period never changes an earlier period's figures. Credit-effect
-- documents count negative. Every figure is an exact decimal printed to at
-- least the currency's minor unit; nothing is rounded away here.
-- Timing: an event counted in the period whose entry is dated outside it, or an
-- entry dated in the period whose event counts outside it. Its evidence amount
-- is the explained part of the tie-out difference; the rest is unexplained.
-- Access: the same gate as the trial balance (journal read on this company,
-- the pinned release and fence, the policy epoch, a live company) AND the
-- released report permission of the journal inquiry on the company master.
-- One statement snapshot: the function is STABLE, so every read below shares it.
-- More than 20,000 events in the period answers "narrow".

-- One printing of money: never rounded below its own scale, padded to the
-- currency's minor unit, so zero prints as 0.00 like every other figure.
CREATE FUNCTION north_star_internal.tax_return_money(amount numeric, minor integer) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT round(coalesce(amount, 0), greatest(coalesce(minor, 0), scale(coalesce(amount, 0))))::text $$;
REVOKE ALL ON FUNCTION north_star_internal.tax_return_money(numeric,integer) FROM PUBLIC;

CREATE FUNCTION platform.ledger_tax_return(company uuid, released uuid, pinned_fence bigint, epoch text,
  from_day date, to_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; counter bigint; storage jsonb; catalog jsonb; report_permission text; master text;
  answer jsonb; BEGIN
  IF platform.ledger_report_access(company,released,pinned_fence,epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  IF from_day IS NULL OR to_day IS NULL OR NOT isfinite(from_day) OR NOT isfinite(to_day) OR from_day > to_day
     OR to_day - from_day > 366 THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_storage();
  SELECT convert_from(b.canonical_bytes,'UTF8')::jsonb INTO catalog
    FROM platform.tenant_release_chunk_links l JOIN platform.tenant_release_projection_links p USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=l.chunk_hash AND b.artifact_kind='projectionChunk'
    WHERE (l.tenant_id,l.environment_id,l.release_id)=(t,e,released) AND p.projection_family_id='northstar.compiler:projection-family.query-catalog'
      AND convert_from(b.canonical_bytes,'UTF8')::jsonb->>'kind'='queryCatalogPayload';
  -- The bookkeeping report permission is the one the released journal inquiry
  -- declares, held on the company master entity; resolved by binding, never by name.
  SELECT min(q->>'permissionId') INTO report_permission FROM jsonb_array_elements(catalog->'queries') q
    WHERE q#>>'{readModel,binding}'='northstar.ledger:read_model.journal_inquiry_v1'
    HAVING count(DISTINCT q->>'permissionId')=1;
  SELECT min(v->>'entityId') INTO master FROM jsonb_array_elements(storage->'entities') v
    WHERE v ? 'legalEntityMaster' HAVING count(*)=1;
  IF report_permission IS NULL OR master IS NULL
     OR NOT north_star_internal.ledger_may(company,report_permission,master) THEN RETURN NULL; END IF;
  SELECT c.books_start, c.closed_through, n.last_number INTO books, closed, counter
    FROM platform.ledger_companies c JOIN platform.ledger_entry_counters n USING (tenant_id,environment_id,company_id)
    WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  IF counter IS NULL THEN RETURN NULL; END IF;
  WITH assessed AS MATERIALIZED (
    -- Only what can land in the period: a tax point in it, a credit, a withdrawal,
    -- or an issue or void entry dated in it. The one posting row per document
    -- and reason is unique only for entry_kind 'posting' (0083).
    SELECT a.*, i.entry_number AS issue_entry, i.accounting_date AS issue_entry_day, i.source_header_revision AS issue_revision,
      v.entry_number AS void_entry, v.accounting_date AS void_entry_day, w.withdrawn_at, u.minor_unit AS minor,
      CASE a.effect WHEN 'charge' THEN a.tax_point
        ELSE coalesce(i.accounting_date, north_star_internal.ledger_business_day(company,a.assessed_at)) END AS issue_day
    FROM platform.document_tax_assessments a
    LEFT JOIN platform.ledger_entries i ON (i.tenant_id,i.environment_id,i.company_id,i.source_type_id,i.record_id,i.reason_code,i.entry_kind)
      = (t,e,company,a.document_entity_id,a.record_id,'openItem.issue','posting')
    LEFT JOIN platform.ledger_entries v ON (v.tenant_id,v.environment_id,v.company_id,v.source_type_id,v.record_id,v.reason_code,v.entry_kind)
      = (t,e,company,a.document_entity_id,a.record_id,'openItem.void','posting')
    LEFT JOIN platform.document_tax_withdrawals w ON (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id)
    LEFT JOIN platform.ledger_currencies u ON u.currency_code=a.currency_code
    WHERE a.company_id=company AND (a.tenant_id,a.environment_id)=(t,e)
      AND (a.tax_point BETWEEN from_day AND to_day OR a.effect='credit' OR w.assessment_id IS NOT NULL
        OR i.accounting_date BETWEEN from_day AND to_day OR v.accounting_date BETWEEN from_day AND to_day)
  ), dated AS MATERIALIZED (
    SELECT x.*, 'issue'::text AS event, x.issue_day AS day, x.issue_entry AS entry_number, x.issue_entry_day AS entry_day,
      CASE x.effect WHEN 'charge' THEN 1 ELSE -1 END AS sign
    FROM assessed x
    UNION ALL
    SELECT x.*, 'withdrawal',
      greatest(x.issue_day, coalesce(x.void_entry_day, north_star_internal.ledger_business_day(company,x.withdrawn_at))),
      x.void_entry, x.void_entry_day, CASE x.effect WHEN 'charge' THEN -1 ELSE 1 END
    FROM assessed x WHERE x.withdrawn_at IS NOT NULL
  ), events AS MATERIALIZED (
    SELECT * FROM dated WHERE day BETWEEN from_day AND to_day
  ), parts AS MATERIALIZED (
    SELECT ev.assessment_id, ev.event, ev.currency_code, ev.minor, ev.direction, ev.sign, c.component_id, c.jurisdiction_id,
      c.registration_id, ev.sign*c.taxable_base AS taxable, ev.sign*c.exempt_base AS exempt, ev.sign*c.tax AS tax,
      ev.sign*c.recoverable AS recoverable, ev.sign*(c.tax-c.recoverable) AS non_recoverable
    FROM events ev JOIN platform.document_tax_component_totals c
      ON (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,ev.assessment_id)
  ), federal_parts AS MATERIALIZED (
    SELECT p.assessment_id, p.event, min(p.registration_id::text)::uuid AS registration_id
    FROM parts p WHERE p.jurisdiction_id='ca' GROUP BY 1,2
  ), federal_bucket AS MATERIALIZED (
    -- A document's federal bucket: its frozen federal component's own registration
    -- (NULL when assessed unregistered, even if a registration is back-dated over
    -- it later), or, with no federal component (exempt), the registration in
    -- force on its tax point.
    SELECT ev.assessment_id, ev.event, CASE WHEN f.assessment_id IS NOT NULL THEN f.registration_id ELSE
      (SELECT r.registration_id FROM platform.tax_registrations r
         WHERE (r.tenant_id,r.environment_id,r.company_id,r.jurisdiction_id)=(t,e,company,'ca')
           AND daterange(r.effective_from,r.effective_to,'[)') @> ev.tax_point) END AS registration_id
    FROM events ev LEFT JOIN federal_parts f USING (assessment_id,event)
  ), gst AS (
    SELECT ev.currency_code, b.registration_id, max(ev.minor) AS minor,
      sum(ev.sign*ev.subtotal) FILTER (WHERE ev.direction='output') AS line101,
      (SELECT sum(p.tax) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='output' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id) AS line103,
      (SELECT sum(p.recoverable) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='input' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id) AS line106,
      (SELECT sum(p.non_recoverable) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='input' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id) AS non_recoverable,
      (SELECT sum(p.taxable) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='output' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id) AS taxable,
      (SELECT sum(p.exempt) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='output' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id) AS exempt
    FROM events ev JOIN federal_bucket b USING (assessment_id,event)
    GROUP BY ev.currency_code, b.registration_id
  ), pst AS (
    SELECT p.currency_code, max(p.minor) AS minor, p.jurisdiction_id, p.component_id, p.registration_id,
      sum(p.taxable) FILTER (WHERE p.direction='output') AS taxable,
      sum(p.exempt) FILTER (WHERE p.direction='output') AS exempt,
      sum(p.tax) FILTER (WHERE p.direction='output') AS collected,
      sum(p.non_recoverable) FILTER (WHERE p.direction='input') AS paid
    FROM parts p WHERE p.jurisdiction_id <> 'ca'
    GROUP BY p.currency_code, p.jurisdiction_id, p.component_id, p.registration_id
  ), evidence AS (
    SELECT currency_code, component_id, 'northstar.ledger:role.tax_payable'::text AS role_id,
      sum(tax) FILTER (WHERE direction='output') AS amount FROM parts GROUP BY 1,2
    UNION ALL
    SELECT currency_code, component_id, 'northstar.ledger:role.tax_recoverable', sum(recoverable) FILTER (WHERE direction='input')
    FROM parts GROUP BY 1,2
  ), posted AS (
    SELECT l.currency_code, l.qualifier AS component_id, l.role_id,
      sum(CASE WHEN (l.side='C') = (l.role_id='northstar.ledger:role.tax_payable') THEN l.amount ELSE -l.amount END) AS minor
    FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
    WHERE x.company_id=company AND (x.tenant_id,x.environment_id)=(t,e) AND x.accounting_date BETWEEN from_day AND to_day
      AND l.role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable') AND l.qualifier IS NOT NULL
    GROUP BY 1,2,3
  ), timing AS MATERIALIZED (
    -- Counted here, posted in another period; or posted here, counted in another.
    SELECT d.*, 'return'::text AS in_period FROM events d WHERE d.entry_day NOT BETWEEN from_day AND to_day
    UNION ALL
    SELECT d.*, 'ledger' FROM dated d WHERE d.entry_day BETWEEN from_day AND to_day AND d.day NOT BETWEEN from_day AND to_day
  ), timed AS (
    SELECT m.currency_code, c.component_id,
      CASE m.direction WHEN 'output' THEN 'northstar.ledger:role.tax_payable' ELSE 'northstar.ledger:role.tax_recoverable' END AS role_id,
      sum(CASE m.in_period WHEN 'return' THEN 1 ELSE -1 END * m.sign
        * CASE m.direction WHEN 'output' THEN c.tax ELSE c.recoverable END) AS amount
    FROM timing m JOIN platform.document_tax_component_totals c ON (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,m.assessment_id)
    GROUP BY 1,2,3
  ), tie AS (
    SELECT currency_code, component_id, role_id, coalesce(v.amount,0) AS evidence,
      round(coalesce(g.minor,0)::numeric / power(10::numeric,coalesce(u.minor_unit,0)),coalesce(u.minor_unit,0)) AS ledger,
      coalesce(m.amount,0) AS timing, u.minor_unit
    FROM (SELECT * FROM evidence WHERE amount IS NOT NULL) v
    FULL JOIN posted g USING (currency_code,component_id,role_id)
    FULL JOIN timed m USING (currency_code,component_id,role_id)
    LEFT JOIN platform.ledger_currencies u USING (currency_code)
    WHERE coalesce(v.amount,0) <> 0 OR coalesce(g.minor,0) <> 0 OR coalesce(m.amount,0) <> 0
  ), loose AS (
    -- Lines on tax accounts that name no component: manual or opening entries.
    SELECT l.currency_code, a.account_id, a.account_code, a.label, u.minor_unit,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS minor
    FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id,currency_code)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,l.account_id)
    JOIN platform.ledger_currencies u ON u.currency_code=l.currency_code
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN from_day AND to_day
      AND a.kind_role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable') AND l.qualifier IS NULL
    GROUP BY 1,2,3,4,5
  ), listed AS MATERIALIZED (
    -- The source identity check runs only for the rows the page lists.
    SELECT n.*, north_star_internal.ledger_visible_source(t,e,company,n.document_entity_id,n.record_id,
        coalesce(n.issue_revision,0),storage,catalog) AS visible
    FROM (SELECT ev.*, row_number() OVER (ORDER BY ev.day, ev.event, ev.assessment_id) AS position FROM events ev) n
    WHERE n.position <= 500
  ), timing_listed AS MATERIALIZED (
    SELECT n.*, north_star_internal.ledger_visible_source(t,e,company,n.document_entity_id,n.record_id,
        coalesce(n.issue_revision,0),storage,catalog) AS visible
    FROM (SELECT m.*, row_number() OVER (ORDER BY m.in_period, m.day, m.event, m.assessment_id) AS position FROM timing m) n
    WHERE n.position <= 500
  )
  SELECT CASE WHEN (SELECT count(*) FROM events) > 20000 THEN '{"kind":"narrow"}'::jsonb ELSE jsonb_build_object('kind','page',
    'meta',jsonb_build_object('company',company,'from',from_day,'to',to_day,'booksStart',books,'closedThrough',closed,
      'entryCounter',counter::text,'readInstant',statement_timestamp()),
    'coverage',jsonb_build_object(
      'documentsWithoutEntry',(SELECT count(*) FROM events WHERE event='issue' AND issue_entry IS NULL),
      'withdrawalsWithoutEntry',(SELECT count(*) FROM events WHERE event='withdrawal' AND void_entry IS NULL)),
    'gst',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',g.currency_code,'registrationId',g.registration_id,
        'registrationNumber',r.registration_number,
        'line101',north_star_internal.tax_return_money(g.line101,g.minor),
        'line103',north_star_internal.tax_return_money(g.line103,g.minor),
        'line104',north_star_internal.tax_return_money(0,g.minor),
        'line105',north_star_internal.tax_return_money(g.line103,g.minor),
        'line106',north_star_internal.tax_return_money(g.line106,g.minor),
        'line107',north_star_internal.tax_return_money(0,g.minor),
        'line108',north_star_internal.tax_return_money(g.line106,g.minor),
        'line109',north_star_internal.tax_return_money(coalesce(g.line103,0)-coalesce(g.line106,0),g.minor),
        'taxableBase',north_star_internal.tax_return_money(g.taxable,g.minor),
        'exemptBase',north_star_internal.tax_return_money(g.exempt,g.minor),
        'nonRecoverable',north_star_internal.tax_return_money(g.non_recoverable,g.minor))
        ORDER BY g.currency_code COLLATE "C", g.registration_id IS NULL, g.registration_id)
      FROM gst g LEFT JOIN platform.tax_registrations r ON (r.tenant_id,r.environment_id,r.registration_id)=(t,e,g.registration_id)),'[]'),
    'pst',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',p.currency_code,'jurisdictionId',p.jurisdiction_id,
        'jurisdiction',j.label,'componentId',p.component_id,'registrationId',p.registration_id,'registrationNumber',r.registration_number,
        'taxableSales',north_star_internal.tax_return_money(p.taxable,p.minor),
        'exemptSales',north_star_internal.tax_return_money(p.exempt,p.minor),
        'collected',north_star_internal.tax_return_money(p.collected,p.minor),
        'paidOnPurchases',north_star_internal.tax_return_money(p.paid,p.minor),
        'selfAssessed',NULL)
        ORDER BY p.currency_code COLLATE "C", p.jurisdiction_id COLLATE "C", p.component_id COLLATE "C", p.registration_id IS NULL, p.registration_id)
      FROM pst p JOIN platform.tax_jurisdictions j USING (jurisdiction_id)
      LEFT JOIN platform.tax_registrations r ON (r.tenant_id,r.environment_id,r.registration_id)=(t,e,p.registration_id)),'[]'),
    'tieOut',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency_code,'componentId',component_id,'roleId',role_id,
        'evidence',north_star_internal.tax_return_money(evidence,minor_unit),
        'ledger',north_star_internal.tax_return_money(ledger,minor_unit),
        'difference',north_star_internal.tax_return_money(evidence-ledger,minor_unit),
        'timing',north_star_internal.tax_return_money(timing,minor_unit),
        'unexplained',north_star_internal.tax_return_money(evidence-ledger-timing,minor_unit))
        ORDER BY currency_code COLLATE "C", component_id COLLATE "C", role_id COLLATE "C") FROM tie),'[]'),
    'timing',coalesce((SELECT jsonb_agg(jsonb_build_object('inPeriod',d.in_period,'event',d.event,'day',d.day,
        'entryDay',d.entry_day,'entryNumber',d.entry_number::text,'direction',d.direction,'effect',d.effect,'currency',d.currency_code,
        'tax',north_star_internal.tax_return_money(d.sign*d.tax_total,d.minor),
        'sourceTypeId',d.visible->>'source_type_id','recordId',d.visible->>'record_id','withheld',d.visible IS NULL)
        ORDER BY d.position) FROM timing_listed d),'[]'),
    'timingOmitted',greatest((SELECT count(*) FROM timing)-500,0),
    'unattributed',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency_code,'accountId',account_id,'code',account_code,
        'label',label,'debitNet',north_star_internal.tax_return_money(round(minor::numeric/power(10::numeric,minor_unit),minor_unit),minor_unit))
        ORDER BY currency_code COLLATE "C", account_code COLLATE "C", account_id) FROM loose),'[]'),
    'documents',coalesce((SELECT jsonb_agg(jsonb_build_object('event',d.event,'day',d.day,'taxPoint',d.tax_point,
        'entryDay',d.entry_day,'direction',d.direction,'effect',d.effect,'currency',d.currency_code,
        'subtotal',north_star_internal.tax_return_money(d.sign*d.subtotal,d.minor),
        'tax',north_star_internal.tax_return_money(d.sign*d.tax_total,d.minor),'entryNumber',d.entry_number::text,
        'sourceTypeId',d.visible->>'source_type_id','recordId',d.visible->>'record_id','withheld',d.visible IS NULL,
        'components',(SELECT jsonb_agg(jsonb_build_object('componentId',c.component_id,
            'tax',north_star_internal.tax_return_money(d.sign*c.tax,d.minor),
            'recoverable',north_star_internal.tax_return_money(d.sign*c.recoverable,d.minor),
            'registrationId',c.registration_id) ORDER BY c.component_id COLLATE "C")
          FROM platform.document_tax_component_totals c WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,d.assessment_id)))
        ORDER BY d.position) FROM listed d),'[]'),
    'documentsOmitted',greatest((SELECT count(*) FROM events)-500,0)) END
  INTO answer;
  IF octet_length(answer::text)>2097152 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION platform.ledger_tax_return(uuid,uuid,bigint,text,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_tax_return(uuid,uuid,bigint,text,date,date) TO north_star_runtime;
