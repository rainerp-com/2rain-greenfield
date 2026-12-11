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
--           the period movement of the ledger tax lines, and the difference;
--   unattributed  tax-account lines with no component (manual entries);
--   documents     the events behind every figure (drill-down).
-- Dating (design read amendment 8): an issued document counts on its tax point;
-- a withdrawal (void) counts, reversed, on the day of its reversing journal
-- entry, or when it has none, on the later of its tax point and the company
-- business day of the withdrawal instant. A void in a later period therefore
-- never changes an earlier period's figures. Credit-effect documents count
-- negative. Every figure is an exact decimal; nothing is rounded here.
-- Access: the same gate as the trial balance (journal read on this company,
-- the pinned release and fence, the policy epoch, a live company) AND the
-- released report permission of the journal inquiry on the company master.
-- One statement snapshot: the function is STABLE, so every read below shares it.

CREATE FUNCTION platform.ledger_tax_return(company uuid, released uuid, pinned_fence bigint, epoch text,
  from_day date, to_day date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books date; closed date; counter bigint; storage jsonb; catalog jsonb; report_permission text; master text;
  candidates bigint; answer jsonb; BEGIN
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
  SELECT count(*) INTO candidates FROM platform.document_tax_assessments a
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company) AND a.tax_point <= to_day;
  IF candidates > 20000 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF;
  WITH assessed AS MATERIALIZED (
    SELECT a.*, i.entry_number AS issue_entry, i.source_header_revision AS issue_revision,
      v.entry_number AS void_entry, v.accounting_date AS void_day, w.withdrawn_at
    FROM platform.document_tax_assessments a
    LEFT JOIN platform.ledger_entries i ON (i.tenant_id,i.environment_id,i.company_id,i.source_type_id,i.record_id,i.reason_code)
      = (t,e,company,a.document_entity_id,a.record_id,'openItem.issue')
    LEFT JOIN platform.ledger_entries v ON (v.tenant_id,v.environment_id,v.company_id,v.source_type_id,v.record_id,v.reason_code)
      = (t,e,company,a.document_entity_id,a.record_id,'openItem.void')
    LEFT JOIN platform.document_tax_withdrawals w ON (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id)
    WHERE a.company_id=company AND (a.tenant_id,a.environment_id)=(t,e) AND a.tax_point <= to_day
  ), events AS MATERIALIZED (
    SELECT x.*, 'issue'::text AS event, x.tax_point AS day, x.issue_entry AS entry_number,
      CASE x.effect WHEN 'charge' THEN 1 ELSE -1 END AS sign
    FROM assessed x WHERE x.tax_point BETWEEN from_day AND to_day
    UNION ALL
    SELECT x.*, 'withdrawal', d.day, x.void_entry, CASE x.effect WHEN 'charge' THEN -1 ELSE 1 END
    FROM assessed x CROSS JOIN LATERAL (SELECT coalesce(x.void_day,
      greatest(x.tax_point,north_star_internal.ledger_business_day(company,x.withdrawn_at))) AS day) d
    WHERE x.withdrawn_at IS NOT NULL AND d.day BETWEEN from_day AND to_day
  ), parts AS MATERIALIZED (
    SELECT ev.assessment_id, ev.event, ev.currency_code, ev.direction, ev.sign, c.component_id, c.jurisdiction_id,
      c.registration_id, ev.sign*c.taxable_base AS taxable, ev.sign*c.exempt_base AS exempt, ev.sign*c.tax AS tax,
      ev.sign*c.recoverable AS recoverable, ev.sign*(c.tax-c.recoverable) AS non_recoverable
    FROM events ev JOIN platform.document_tax_component_totals c
      ON (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,ev.assessment_id)
  ), federal_bucket AS MATERIALIZED (
    -- A document's federal bucket: its frozen federal component registration,
    -- or, with no federal component (exempt), the registration in force on its tax point.
    SELECT ev.assessment_id, ev.event, coalesce(
      (SELECT min(p.registration_id::text)::uuid FROM parts p WHERE (p.assessment_id,p.event)=(ev.assessment_id,ev.event)
         AND p.jurisdiction_id='ca'),
      (SELECT r.registration_id FROM platform.tax_registrations r
         WHERE (r.tenant_id,r.environment_id,r.company_id,r.jurisdiction_id)=(t,e,company,'ca')
           AND daterange(r.effective_from,r.effective_to,'[)') @> ev.tax_point)) AS registration_id
    FROM events ev
  ), gst AS (
    SELECT ev.currency_code, b.registration_id,
      sum(ev.sign*ev.subtotal) FILTER (WHERE ev.direction='output') AS line101,
      coalesce((SELECT sum(p.tax) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='output' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id),0) AS line103,
      coalesce((SELECT sum(p.recoverable) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='input' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id),0) AS line106,
      coalesce((SELECT sum(p.non_recoverable) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='input' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id),0) AS non_recoverable,
      coalesce((SELECT sum(p.taxable) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='output' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id),0) AS taxable,
      coalesce((SELECT sum(p.exempt) FROM parts p
        WHERE p.jurisdiction_id='ca' AND p.direction='output' AND p.currency_code=ev.currency_code
          AND p.registration_id IS NOT DISTINCT FROM b.registration_id),0) AS exempt
    FROM events ev JOIN federal_bucket b USING (assessment_id,event)
    GROUP BY ev.currency_code, b.registration_id
  ), pst AS (
    SELECT p.currency_code, p.jurisdiction_id, p.component_id, p.registration_id,
      coalesce(sum(p.taxable) FILTER (WHERE p.direction='output'),0) AS taxable,
      coalesce(sum(p.exempt) FILTER (WHERE p.direction='output'),0) AS exempt,
      coalesce(sum(p.tax) FILTER (WHERE p.direction='output'),0) AS collected,
      coalesce(sum(p.non_recoverable) FILTER (WHERE p.direction='input'),0) AS paid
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
    WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND x.accounting_date BETWEEN from_day AND to_day
      AND l.role_id IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable') AND l.qualifier IS NOT NULL
    GROUP BY 1,2,3
  ), tie AS (
    SELECT coalesce(v.currency_code,g.currency_code) AS currency_code, coalesce(v.component_id,g.component_id) AS component_id,
      coalesce(v.role_id,g.role_id) AS role_id, coalesce(v.amount,0) AS evidence,
      coalesce(g.minor,0)::numeric / power(10::numeric,u.minor_unit) AS ledger, u.minor_unit
    FROM (SELECT * FROM evidence WHERE amount IS NOT NULL) v
    FULL JOIN posted g USING (currency_code,component_id,role_id)
    JOIN platform.ledger_currencies u ON u.currency_code=coalesce(v.currency_code,g.currency_code)
    WHERE coalesce(v.amount,0) <> 0 OR coalesce(g.minor,0) <> 0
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
  ), source_keys AS MATERIALIZED (
    SELECT DISTINCT document_entity_id, record_id, coalesce(issue_revision,0) AS revision FROM events
  ), sources AS MATERIALIZED (
    SELECT k.*, north_star_internal.ledger_visible_source(t,e,company,k.document_entity_id,k.record_id,k.revision,storage,catalog) AS visible
    FROM source_keys k
  ), listed AS (
    SELECT ev.*, s.visible, row_number() OVER (ORDER BY ev.day, ev.event, ev.assessment_id) AS position
    FROM events ev JOIN sources s USING (document_entity_id, record_id)
  )
  SELECT jsonb_build_object('kind','page',
    'meta',jsonb_build_object('company',company,'from',from_day,'to',to_day,'booksStart',books,'closedThrough',closed,
      'entryCounter',counter::text,'readInstant',statement_timestamp()),
    'coverage',jsonb_build_object(
      'documentsWithoutEntry',(SELECT count(*) FROM events WHERE event='issue' AND issue_entry IS NULL),
      'withdrawalsWithoutEntry',(SELECT count(*) FROM events WHERE event='withdrawal' AND void_entry IS NULL)),
    'gst',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',g.currency_code,'registrationId',g.registration_id,
        'registrationNumber',r.registration_number,
        'line101',coalesce(g.line101,0)::text,'line103',g.line103::text,'line104','0','line105',g.line103::text,
        'line106',g.line106::text,'line107','0','line108',g.line106::text,'line109',(g.line103-g.line106)::text,
        'taxableBase',g.taxable::text,'exemptBase',g.exempt::text,'nonRecoverable',g.non_recoverable::text)
        ORDER BY g.currency_code COLLATE "C", g.registration_id IS NULL, g.registration_id)
      FROM gst g LEFT JOIN platform.tax_registrations r ON (r.tenant_id,r.environment_id,r.registration_id)=(t,e,g.registration_id)),'[]'),
    'pst',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',p.currency_code,'jurisdictionId',p.jurisdiction_id,
        'jurisdiction',j.label,'componentId',p.component_id,'registrationId',p.registration_id,'registrationNumber',r.registration_number,
        'taxableSales',p.taxable::text,'exemptSales',p.exempt::text,'collected',p.collected::text,'paidOnPurchases',p.paid::text,
        'selfAssessed',NULL)
        ORDER BY p.currency_code COLLATE "C", p.jurisdiction_id COLLATE "C", p.component_id COLLATE "C", p.registration_id IS NULL, p.registration_id)
      FROM pst p JOIN platform.tax_jurisdictions j USING (jurisdiction_id)
      LEFT JOIN platform.tax_registrations r ON (r.tenant_id,r.environment_id,r.registration_id)=(t,e,p.registration_id)),'[]'),
    'tieOut',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency_code,'componentId',component_id,'roleId',role_id,
        'evidence',evidence::text,'ledger',round(ledger,minor_unit)::text,'difference',(evidence-round(ledger,minor_unit))::text)
        ORDER BY currency_code COLLATE "C", component_id COLLATE "C", role_id COLLATE "C") FROM tie),'[]'),
    'unattributed',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',currency_code,'accountId',account_id,'code',account_code,
        'label',label,'debitNet',round(minor::numeric/power(10::numeric,minor_unit),minor_unit)::text)
        ORDER BY currency_code COLLATE "C", account_code COLLATE "C", account_id) FROM loose),'[]'),
    'documents',coalesce((SELECT jsonb_agg(jsonb_build_object('event',d.event,'day',d.day,'taxPoint',d.tax_point,
        'direction',d.direction,'effect',d.effect,'currency',d.currency_code,'subtotal',(d.sign*d.subtotal)::text,
        'tax',(d.sign*d.tax_total)::text,'entryNumber',d.entry_number::text,
        'sourceTypeId',d.visible->>'source_type_id','recordId',d.visible->>'record_id','withheld',d.visible IS NULL,
        'components',(SELECT jsonb_agg(jsonb_build_object('componentId',p.component_id,'tax',p.tax::text,
            'recoverable',p.recoverable::text,'registrationId',p.registration_id) ORDER BY p.component_id COLLATE "C")
          FROM parts p WHERE (p.assessment_id,p.event)=(d.assessment_id,d.event)))
        ORDER BY d.position) FROM listed d WHERE d.position <= 500),'[]'),
    'documentsOmitted',greatest((SELECT count(*) FROM events)-500,0))
  INTO answer;
  IF octet_length(answer::text)>2097152 THEN RETURN '{"kind":"narrow"}'::jsonb; END IF;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION platform.ledger_tax_return(uuid,uuid,bigint,text,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_tax_return(uuid,uuid,bigint,text,date,date) TO north_star_runtime;
