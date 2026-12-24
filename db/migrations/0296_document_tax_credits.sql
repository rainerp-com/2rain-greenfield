-- SALES-TAX-T3A: the tax of a credit that takes back invoice lines
-- (lane-briefs/SALES-TAX-1-DESIGN.md section 6, T6's rule built here).
-- Provisional number (the brief reserves 0308; the stream must be contiguous).
-- It names no record type, rate or place.
--
-- 1. A credit whose lines each name an invoice line gives back the tax that
--    invoice was ISSUED with: the rates, exemptions, tax number and day are
--    read from the invoice's own stored evidence, never from today's catalog.
-- 2. Per tax: max(0, rounded tax on everything live and credited including this
--    credit, less the tax live credits already gave back). So the parts add up
--    to exactly the invoice's tax, whatever their order and whatever is voided
--    in between, and never to a cent more.
-- 3. An invoice issued before tax was turned on has no evidence: nothing is
--    given back, and the credit says so with an assessment without taxes.
-- 4. The entry goes back to the accounts the invoice was booked on, each tax to
--    its own; the invoice's total and every credit are compared with tax.
-- 5. `document_tax_printed`: what a paper says of the tax of an issued document.
--    It rides on the right to read that document. No role, permission, ledger
--    role or account kind is new, and no person is granted anything.
-- 6. `tax_credit_fit`: the most a credit of returned goods can still take back.
--
-- Lock order inside a credit's issue: 0241's (customer, credit and invoice),
-- then the invoice's assessment row, before the number counter.

ALTER TABLE platform.document_tax_assessments
  ADD COLUMN credited_assessment_id uuid,
  ADD CONSTRAINT document_tax_credited FOREIGN KEY (tenant_id, environment_id, credited_assessment_id)
    REFERENCES platform.document_tax_assessments (tenant_id, environment_id, assessment_id),
  ADD CONSTRAINT document_tax_credited_effect CHECK (credited_assessment_id IS NULL OR effect = 'credit'),
  DROP CONSTRAINT document_tax_assessments_tax_point_source_check,
  ADD CONSTRAINT document_tax_assessments_tax_point_source_check
    CHECK (tax_point_source IN ('declared', 'documentDate', 'creditedDocument')),
  ADD CONSTRAINT document_tax_credited_point CHECK ((tax_point_source = 'creditedDocument') = (credited_assessment_id IS NOT NULL));
CREATE INDEX document_tax_credits_of ON platform.document_tax_assessments
  (tenant_id, environment_id, credited_assessment_id) WHERE credited_assessment_id IS NOT NULL;
ALTER TABLE platform.document_tax_lines ADD COLUMN credited_line_id uuid;

-- The live assessment of one document; NULL when it was issued without tax.
CREATE FUNCTION north_star_internal.tax_live_assessment(company uuid, entity text, record uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.assessment_id FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id, a.company_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record, company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
        WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)) $$;

-- The figures of one credit, computed and never stored, in the shape of
-- tax_compute_document, so the review and the assessment share one rule.
-- lines: [{lineId, creditedLine, base}]. `own`: the credit itself, never
-- counted among the earlier ones.
CREATE FUNCTION north_star_internal.tax_compute_credit(company uuid, credited_entity text, credited uuid, own uuid,
  currency text, document_date date, doc_scale integer, lines jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice platform.document_tax_assessments; line_rows jsonb := '[]'; parts jsonb := '[]'; totals jsonb := '[]';
  sub numeric; tax_sum numeric; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL AND credited IS NOT NULL AND own IS NOT NULL
      AND currency ~ '^[A-Z]{3}$' AND doc_scale BETWEEN 0 AND 6 AND document_date IS NOT NULL AND isfinite(document_date)
      AND jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 500) IS NOT TRUE
     OR EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE (l->>'base' ~ '^[0-9]{1,30}(\.[0-9]{1,18})?$' AND l->>'creditedLine' IS NOT NULL) IS NOT TRUE) THEN
    RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE (l->>'base')::numeric <> round((l->>'base')::numeric, doc_scale)) THEN
    RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  SELECT sum((l->>'base')::numeric) INTO sub FROM jsonb_array_elements(lines) l;
  SELECT a.* INTO invoice FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id)
    = (t, e, north_star_internal.tax_live_assessment(company, credited_entity, credited));
  IF invoice.assessment_id IS NOT NULL THEN
    IF (invoice.currency_code, invoice.scale, invoice.direction, invoice.effect) IS DISTINCT FROM (currency, doc_scale, 'output'::text, 'charge'::text)
       OR EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE NOT EXISTS (SELECT FROM platform.document_tax_lines d
          WHERE (d.tenant_id, d.environment_id, d.assessment_id, d.line_id) = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid))) THEN
      RAISE EXCEPTION 'tax.creditedDocumentUnavailable'; END IF;
    SELECT jsonb_agg(jsonb_build_object('lineId', l->>'lineId', 'creditedLine', d.line_id, 'codeId', d.code_id, 'code', c.code,
        'version', d.code_version, 'base', l->>'base') ORDER BY l->>'lineId') INTO line_rows
      FROM jsonb_array_elements(lines) l
      JOIN platform.document_tax_lines d ON (d.tenant_id, d.environment_id, d.assessment_id, d.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid)
      JOIN platform.tax_catalog_codes c ON (c.tenant_id, c.environment_id, c.code_id) = (t, e, d.code_id);
    SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l->>'lineId', 'componentId', p.component_id,
        'rate', p.rate_percent::text, 'recoverable', p.recoverable_percent::text, 'base', l->>'base',
        'scope', p.exemption_scope, 'reason', p.exemption_reason,
        'unrounded', (CASE WHEN p.exemption_scope IS NULL THEN (l->>'base')::numeric * p.rate_percent * 0.01 ELSE 0 END)::text)
        ORDER BY l->>'lineId', p.component_id), '[]') INTO parts
      FROM jsonb_array_elements(line_rows) l
      JOIN platform.document_tax_line_components p ON (p.tenant_id, p.environment_id, p.assessment_id, p.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid);
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', g.component_id, 'jurisdictionId', k.jurisdiction_id,
        'taxableBase', g.taxable::text, 'exemptBase', g.exempt::text, 'unrounded', g.unrounded::text,
        'tax', greatest(round(before.unrounded + g.unrounded, doc_scale) - before.tax, round(0::numeric, doc_scale))::text,
        'recoverable', round(0::numeric, doc_scale)::text, 'registrationId', k.registration_id,
        'left', (k.tax - before.tax)::text) ORDER BY g.component_id), '[]') INTO totals
      FROM (SELECT d->>'componentId' AS component_id,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0) AS taxable,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0) AS exempt,
          sum((d->>'unrounded')::numeric) AS unrounded
        FROM jsonb_array_elements(parts) d GROUP BY 1) g
      JOIN platform.document_tax_component_totals k ON (k.tenant_id, k.environment_id, k.assessment_id, k.component_id)
        = (t, e, invoice.assessment_id, g.component_id)
      -- What the credits that stand gave back of this tax: before the rounding, and in cents.
      CROSS JOIN LATERAL (SELECT coalesce(sum(b.unrounded), 0) AS unrounded, coalesce(sum(b.tax), 0) AS tax
        FROM platform.document_tax_component_totals b JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
        WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id, b.component_id) = (t, e, invoice.assessment_id, g.component_id)
          AND a.record_id <> own AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
            WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))) before; END IF;
  SELECT coalesce(sum((c->>'tax')::numeric), 0) INTO tax_sum FROM jsonb_array_elements(totals) c;
  RETURN jsonb_build_object('companyId', company, 'direction', 'output', 'effect', 'credit', 'currency', currency,
    'taxPoint', coalesce(invoice.tax_point, document_date)::text,
    'taxPointSource', CASE WHEN invoice.assessment_id IS NULL THEN 'documentDate' ELSE 'creditedDocument' END,
    'creditedAssessment', invoice.assessment_id, 'scale', doc_scale,
    'subtotal', sub::text, 'taxTotal', tax_sum::text, 'grandTotal', (sub + tax_sum)::text,
    'lines', line_rows, 'parts', parts, 'components', totals); END $$;

-- The most of these invoice lines that a credit can still take back, so that
-- with its tax it stays within `room`: what is left of the invoice's total once
-- every credit is off it, a line credit by its lines alone. The tax those gave
-- back comes off here. NULL for an invoice without tax. It asks the reckoning
-- above for each sum it tries, so the button and the Issue cannot disagree.
-- lines: [{line, amount}] in the order they are filled; amounts come back in it.
CREATE FUNCTION north_star_internal.tax_credit_fit(company uuid, entity text, record uuid, room numeric, lines jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice platform.document_tax_assessments; one numeric; low bigint := 0; high bigint; try bigint; taken jsonb; figures jsonb;
  best jsonb := '[]'; best_tax numeric := 0; best_total numeric := 0; whole numeric; BEGIN
  SELECT a.* INTO invoice FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id)
    = (t, e, north_star_internal.tax_live_assessment(company, entity, record));
  IF NOT FOUND THEN RETURN NULL; END IF;
  one := power(10::numeric, -invoice.scale);
  SELECT room - coalesce(sum(a.tax_total), 0) INTO room FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id) = (t, e, invoice.assessment_id)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id));
  SELECT coalesce(sum((l->>'amount')::numeric), 0) / one INTO high FROM jsonb_array_elements(lines) l;
  -- The whole first, then halves: more given back never bears less tax.
  try := high;
  WHILE low < high OR whole IS NULL LOOP
    SELECT jsonb_agg(jsonb_build_object('lineId', n::text, 'creditedLine', line, 'base', round(amount, invoice.scale)::text) ORDER BY n) INTO taken
      FROM (SELECT x.n, x.l->>'line' AS line, least((x.l->>'amount')::numeric, try * one
          - coalesce(sum((x.l->>'amount')::numeric) OVER (ORDER BY x.n ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)) AS amount
        FROM jsonb_array_elements(lines) WITH ORDINALITY x(l, n)) f WHERE amount > 0;
    IF taken IS NULL THEN EXIT; END IF;
    figures := north_star_internal.tax_compute_credit(company, entity, record, gen_random_uuid(), invoice.currency_code,
      invoice.tax_point, invoice.scale, taken);
    whole := coalesce(whole, (figures->>'grandTotal')::numeric);
    IF (figures->>'grandTotal')::numeric <= room THEN
      low := try; best := taken; best_tax := (figures->>'taxTotal')::numeric; best_total := (figures->>'grandTotal')::numeric;
    ELSE high := try - 1; END IF;
    try := (low + high + 1) / 2; END LOOP;
  RETURN jsonb_build_object('room', greatest(room, 0)::text, 'whole', coalesce(whole, 0)::text, 'tax', best_tax::text, 'total', best_total::text,
    'amounts', (SELECT coalesce(jsonb_agg(coalesce(b.v->>'base', '0') ORDER BY x.n), '[]')
      FROM jsonb_array_elements(lines) WITH ORDINALITY x(l, n) LEFT JOIN jsonb_array_elements(best) b(v) ON b.v->>'lineId' = x.n::text)); END $$;

-- Assess one credit and keep the evidence, as tax_assess_document does for
-- every other document. Granted to no one. The invoice's own assessment row is
-- held to commit, so of two credits the second counts the first.
CREATE FUNCTION north_star_internal.tax_assess_credit(company uuid, entity text, record uuid, invocation uuid,
  credited_entity text, credited uuid, currency text, document_date date, doc_scale integer, lines jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  assessment uuid := gen_random_uuid(); figures jsonb; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (record IS NOT NULL AND invocation IS NOT NULL
      AND entity ~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$' AND length(entity) <= 200) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  PERFORM 1 FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id)
    = (t, e, north_star_internal.tax_live_assessment(company, credited_entity, credited)) FOR UPDATE;
  figures := north_star_internal.tax_compute_credit(company, credited_entity, credited, record, currency, document_date, doc_scale, lines);
  INSERT INTO platform.document_tax_assessments(tenant_id, environment_id, assessment_id, company_id, document_entity_id,
      record_id, invocation_id, direction, effect, currency_code, tax_point, tax_point_source, scale,
      subtotal, tax_total, grand_total, credited_assessment_id)
    VALUES (t, e, assessment, company, entity, record, invocation, 'output', 'credit', currency,
      (figures->>'taxPoint')::date, figures->>'taxPointSource', doc_scale, (figures->>'subtotal')::numeric,
      (figures->>'taxTotal')::numeric, (figures->>'grandTotal')::numeric, (figures->>'creditedAssessment')::uuid);
  INSERT INTO platform.document_tax_lines(tenant_id, environment_id, assessment_id, line_id, code_id, code_version, base, credited_line_id)
    SELECT t, e, assessment, (l->>'lineId')::uuid, (l->>'codeId')::uuid, (l->>'version')::integer, (l->>'base')::numeric, (l->>'creditedLine')::uuid
      FROM jsonb_array_elements(figures->'lines') l;
  INSERT INTO platform.document_tax_line_components(tenant_id, environment_id, assessment_id, line_id, component_id,
      rate_percent, recoverable_percent, unrounded, exemption_scope, exemption_reason)
    SELECT t, e, assessment, (d->>'lineId')::uuid, d->>'componentId', (d->>'rate')::numeric,
        (d->>'recoverable')::numeric, (d->>'unrounded')::numeric, d->>'scope', d->>'reason'
      FROM jsonb_array_elements(figures->'parts') d;
  INSERT INTO platform.document_tax_component_totals(tenant_id, environment_id, assessment_id, component_id,
      jurisdiction_id, taxable_base, exempt_base, unrounded, tax, recoverable, registration_id)
    SELECT t, e, assessment, c->>'componentId', c->>'jurisdictionId', (c->>'taxableBase')::numeric,
        (c->>'exemptBase')::numeric, (c->>'unrounded')::numeric, (c->>'tax')::numeric, 0, (c->>'registrationId')::uuid
      FROM jsonb_array_elements(figures->'components') c;
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

-- The stored lines of a credit, each with the invoice line it takes back, and
-- the invoice it names: the open-item engine's side of the two above.
CREATE FUNCTION north_star_internal.open_item_credit_tax_lines(item jsonb, storage jsonb, item_id uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  head jsonb; line jsonb; invoice uuid; lines jsonb; BEGIN
  head := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  line := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT %I FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    head#>>ARRAY['at', item#>>'{credits,invoiceRelationId}'], head->>'table') INTO invoice USING t, e, item_id, company;
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''lineId'',l.record_id,''creditedLine'',l.%I,''base'',l.%I::text)
      ORDER BY l.record_id),''[]'') FROM north_star_module.%I l
    WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',
    line#>>ARRAY['at', item#>>'{credits,lineRelationId}'], line#>>ARRAY['at', item#>>'{lines,amountFieldId}'],
    line->>'table', line#>>ARRAY['at', item#>>'{lines,relationId}']) INTO lines USING t, e, company, item_id;
  RETURN jsonb_build_object('invoice', invoice, 'lines', lines); END $$;

-- 0241's own text; a line credit now counts with the tax it gave back, as the
-- invoice's total and what is used of any other credit do.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_invoice_credits(creditors jsonb, uses jsonb, storage jsonb, company uuid, invoice uuid, own uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  one jsonb; head jsonb; line jsonb; found jsonb; credits jsonb := '[]'; BEGIN
  FOR one IN SELECT c FROM jsonb_array_elements(creditors) c LOOP
    head := north_star_internal.open_item_credit_names(storage, one->>'entityId');
    line := north_star_internal.open_item_credit_names(storage, one#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',k,''amount'',v) ORDER BY k),''[]'') FROM (
      SELECT h.record_id AS k, (sum(l.%I)+coalesce((SELECT a.tax_total FROM platform.document_tax_assessments a
          WHERE (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id)=($1,$2,$5,h.record_id)),0))::text AS v FROM north_star_module.%I h JOIN north_star_module.%I l
        ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I)=($1,$2,$3,$4) AND h.record_id IS DISTINCT FROM $6
        AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($7) GROUP BY 1) s',
      line#>>ARRAY['at', one#>>'{lines,amountFieldId}'], head->>'table', line->>'table', line#>>ARRAY['at', one#>>'{lines,relationId}'],
      head#>>ARRAY['at', one->>'invoiceRelationId'], head#>>ARRAY['at', one->>'stateFieldId'])
      INTO found USING t, e, company, invoice, one->>'entityId', own, ARRAY(SELECT jsonb_array_elements_text(one->'live'));
    credits := credits || found; END LOOP;
  FOR one IN SELECT u FROM jsonb_array_elements(uses) u LOOP
    line := north_star_internal.open_item_credit_names(storage, one#>>'{application,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',k,''amount'',v) ORDER BY k),''[]'') FROM (
      SELECT a.%1$I AS k, sum(a.%2$I)::text AS v FROM north_star_module.%3$I a
      WHERE (a.tenant_id,a.environment_id,a.legal_entity_id,a.%4$I)=($1,$2,$3,$4) AND a.archived_at IS NULL
        AND a.%1$I IS DISTINCT FROM $6 AND NOT $7 @> jsonb_build_array(jsonb_build_object(''record'',a.%1$I)) GROUP BY 1) s',
      line#>>ARRAY['at', one#>>'{application,sourceRelationId}'], line#>>ARRAY['at', one#>>'{application,amountFieldId}'],
      line->>'table', line#>>ARRAY['at', one#>>'{application,targetRelationId}'])
      INTO found USING t, e, company, invoice, one#>>'{credit,entityId}', own, credits;
    credits := credits || found; END LOOP;
  RETURN credits; END $$;

-- 0241's plan (since 0251 under this name), with tax: the credit's own tax is in
-- what it takes, and each tax goes back to the account it was booked on.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_base_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice jsonb := facts->'creditedInvoice'; plan jsonb; over record; entry uuid; legs jsonb := '[]'; leg jsonb; booked uuid[]; retired text; own numeric; others numeric; BEGIN
  IF NOT (binding->'item') ? 'credits' THEN
    RETURN north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts, components); END IF;
  IF invoice IS NULL OR (invoice->>'found')::boolean IS DISTINCT FROM true OR (invoice->>'live')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceUnavailable'; END IF;
  IF (invoice->>'sameParty')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditPartyDiffers'; END IF;
  IF (invoice->>'sameCurrency')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditCurrencyDiffers'; END IF;
  IF invoice->>'day' IS NULL OR facts->>'day' IS NULL OR (facts->>'day')::date < (invoice->>'day')::date THEN
    RAISE EXCEPTION 'openItemPost.creditBeforeInvoice'; END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id,a.environment_id,a.assessment_id)
      =(t,e,north_star_internal.tax_live_assessment(company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid)) AND a.tax_total > 0) THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceTaxed'; END IF;
  IF jsonb_array_length(invoice->'lines') = 0 OR EXISTS (SELECT FROM jsonb_array_elements(invoice->'lines') l
      WHERE l->>'document' IS DISTINCT FROM invoice->>'recordId' OR l->>'billed' IS NULL) THEN
    RAISE EXCEPTION 'openItemPost.creditLineOfAnotherInvoice'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(invoice->'lines') l WHERE l->>'taken' IS NULL OR (l->>'taken')::numeric <= 0) THEN
    RAISE EXCEPTION 'openItemPost.creditAmountMissing'; END IF;
  SELECT s.taken, greatest(s.billed - s.prior, 0) AS remaining INTO over FROM (
    SELECT sum((l->>'taken')::numeric) AS taken, max((l->>'billed')::numeric) AS billed,
        max(coalesce((invoice->'prior'->>(l->>'line'))::numeric, 0)) AS prior
      FROM jsonb_array_elements(invoice->'lines') l GROUP BY l->>'line') s
    WHERE s.taken + s.prior > s.billed ORDER BY s.billed - s.prior LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverLine: % % %', facts->>'currency', over.remaining, over.taken; END IF;
  SELECT sum((l->>'taken')::numeric) + (SELECT coalesce(sum((c->>'tax')::numeric), 0) FROM jsonb_array_elements(components) c)
    INTO own FROM jsonb_array_elements(invoice->'lines') l;
  SELECT coalesce(sum((c->>'amount')::numeric), 0) INTO others FROM jsonb_array_elements(invoice->'otherCredits') c;
  IF own + others > (invoice->>'billed')::numeric IS NOT FALSE THEN
    RAISE EXCEPTION 'openItemPost.creditOverInvoice: % % %', facts->>'currency',
      greatest((invoice->>'billed')::numeric - others, 0), own; END IF;
  SELECT x.entry_id INTO entry FROM platform.ledger_entries x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code)=
      (t,e,company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid,'openItem.issue')
      AND x.entry_kind = 'posting';
  SELECT a.account_code || ' ' || a.label INTO retired FROM platform.ledger_lines l
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) AND NOT a.active ORDER BY a.account_code LIMIT 1;
  IF retired IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.creditAccountRetired: %', retired; END IF;
  plan := north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts - 'creditedInvoice', components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF entry IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
  -- The entry holds one amount per account and names no invoice line; a tax is
  -- named by its own qualifier below.
  IF (SELECT count(DISTINCT (l.role_id, l.account_id)) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) AND l.role_id <> 'northstar.ledger:role.tax_payable') <> 2 THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    SELECT array_agg(DISTINCT l.account_id) INTO booked FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id,l.role_id)=(t,e,entry,leg->>'roleId')
        AND l.qualifier IS NOT DISTINCT FROM leg->>'qualifier' AND l.side <> leg->>'side';
    IF coalesce(cardinality(booked), 0) <> 1 THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
    legs := legs || jsonb_build_array(leg || jsonb_build_object('accountId', booked[1])); END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs', legs, 'creditedInvoice', invoice->'recordId',
    'otherCredits', invoice->'otherCredits');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- 0183's preview; a credit of invoice lines reads the invoice's evidence.
CREATE OR REPLACE FUNCTION platform.open_item_post_preview(released uuid, operation text, item_id uuid, company uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  op jsonb; binding jsonb; facts jsonb; assessment jsonb; exemptions jsonb; tax jsonb; minor smallint; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' AND o->>'confirmation'='humanRequired';
  binding := CASE WHEN op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2' THEN op#>'{openItem,issue}'
    ELSE op->'openItem' END; tax := binding->'tax';
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' OR NOT north_star_internal.ledger_may(company,op->>'permissionId',binding#>>'{item,entityId}') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'),item_id,company);
  -- First use provisions the period and map together; an existing period never repairs a missing map.
  IF NOT EXISTS (SELECT FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company)) THEN
    PERFORM north_star_internal.ledger_provision_company(company); END IF;
  IF tax ? 'fromInvoice' THEN
    SELECT north_star_internal.tax_compute_credit(company,binding#>>'{item,credits,invoice,entityId}',(c->>'invoice')::uuid,item_id,
      facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(binding#>>'{item,scale}')::int,c->'lines') INTO assessment
      FROM (SELECT north_star_internal.open_item_credit_tax_lines(binding->'item',north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target'),item_id,company) AS c) stored
      -- A credit without an invoice, a date or a line is refused in words by the plan.
      WHERE c->>'invoice' IS NOT NULL AND facts->>'day' IS NOT NULL AND jsonb_array_length(c->'lines')>0;
  ELSIF tax IS NOT NULL THEN
    SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
    IF (binding#>>'{item,scale}')::int <> minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',component,'scope','line','lineId',l->>'lineId','reason',l->>'reason')),'[]')
      INTO exemptions FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
      regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component<>'';
    SELECT north_star_internal.tax_compute_document(company,tax->>'direction',tax->>'effect',facts->>'currency',(facts->>'taxPoint')::date,
      (facts->>'day')::date,(binding#>>'{item,scale}')::int,
      (SELECT jsonb_agg(jsonb_build_object('lineId',l->>'lineId','code',l->>'code','base',l->>'base')) FROM jsonb_array_elements(facts->'lines') l),
      exemptions) INTO assessment;
    IF binding#>>'{item,direction}'='payable' THEN
      facts := facts || jsonb_build_object('allocations',north_star_internal.tax_allocate_input(assessment)->'parts'); END IF; END IF;
  RETURN north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]')); END $$;

-- 0093's assessment of a confirmed issue, with the credit's own path.
CREATE OR REPLACE FUNCTION platform.open_item_assess_tax(grant_key uuid, company uuid, entity text, record uuid, requested_direction text, requested_effect text, currency text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; binding jsonb; credit jsonb; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  binding := north_star_internal.open_item_post_binding(g.release_id,g.operation_id,g.capability_id);
  IF binding->>'bindingVersion'='openItem.issue/v2'
     AND NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code=currency AND c.minor_unit=doc_scale) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  -- What a credit takes back is read here from the stored lines, never taken
  -- from the caller.
  IF binding->'tax' ? 'fromInvoice' THEN
    credit := north_star_internal.open_item_credit_tax_lines(binding->'item',north_star_internal.ledger_release_projection(g.release_id,
      'northstar.compiler:projection-family.storage-target'),record,company);
    RETURN north_star_internal.tax_assess_credit(company, entity, record, g.invocation_id, binding#>>'{item,credits,invoice,entityId}',
      (credit->>'invoice')::uuid, currency, document_date, doc_scale, credit->'lines'); END IF;
  RETURN north_star_internal.tax_assess_document(company, entity, record, g.invocation_id, requested_direction,
    requested_effect, currency, declared_point, document_date, doc_scale, lines, exemptions); END $$;

-- 0102's posting body; a credit's evidence is checked against its invoice's.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; tax jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; assessment platform.document_tax_assessments; components jsonb := '[]'; subtotal numeric; tax_sum numeric := 0;
  plan jsonb; entry uuid; credit jsonb; again jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' THEN
    PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    RETURN; END IF;
  IF g.capability_id <> 'northstar.openitem:capability.open_item_issue' THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; tax := binding->'tax';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  IF (facts->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (facts->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1
      OR facts->>'state' IS DISTINCT FROM (CASE WHEN (facts->>'total')::numeric=0 THEN item#>>'{states,settled}' ELSE item#>>'{states,open}' END)
      THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE
      (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id)=(t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  PERFORM FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  PERFORM FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,open_item_post.item_id)
      AND s.released_at IS NULL AND (s.earned_through IS NULL OR s.earned_through > north_star_internal.ledger_civil_date(facts->>'day'))) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  IF tax IS NOT NULL THEN
    SELECT a.* INTO assessment FROM platform.document_tax_assessments a WHERE
      (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id,a.invocation_id,a.company_id)=(t,e,item->>'entityId',item_id,g.invocation_id,company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id));
    IF NOT FOUND OR (assessment.currency_code,assessment.scale,assessment.direction,assessment.effect,assessment.subtotal,
          CASE WHEN tax ? 'fromInvoice' THEN NULL ELSE assessment.tax_point END)
        IS DISTINCT FROM (facts->>'currency',(item->>'scale')::int,CASE item->>'direction' WHEN 'payable' THEN 'input' ELSE 'output' END,tax->>'effect',subtotal,
          CASE WHEN tax ? 'fromInvoice' THEN NULL ELSE north_star_internal.ledger_civil_date(coalesce(facts->>'taxPoint',facts->>'day')) END)
        OR NOT tax ? 'fromInvoice' AND assessment.tax_point_source IS DISTINCT FROM (CASE WHEN facts->>'taxPoint' IS NULL THEN 'documentDate' ELSE 'declared' END)
        THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF tax ? 'fromInvoice' THEN
      -- The evidence is that of the invoice this credit names, line for line,
      -- and says what the same reckoning says now.
      credit := north_star_internal.open_item_credit_tax_lines(item,storage,item_id,company);
      again := north_star_internal.tax_compute_credit(company,item#>>'{credits,invoice,entityId}',(credit->>'invoice')::uuid,item_id,
        facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(item->>'scale')::int,credit->'lines')->'components';
      IF assessment.credited_assessment_id IS DISTINCT FROM north_star_internal.tax_live_assessment(company,item#>>'{credits,invoice,entityId}',(credit->>'invoice')::uuid)
         OR (assessment.credited_assessment_id IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(credit->'lines') l FULL JOIN
          (SELECT * FROM platform.document_tax_lines d WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) d
            ON d.line_id=(l->>'lineId')::uuid
          WHERE (d.credited_line_id,d.base) IS DISTINCT FROM ((l->>'creditedLine')::uuid,(l->>'base')::numeric)))
         OR (SELECT coalesce(jsonb_object_agg(c->>'componentId',trim_scale((c->>'tax')::numeric)),'{}') FROM jsonb_array_elements(again) c)
           IS DISTINCT FROM (SELECT coalesce(jsonb_object_agg(c.component_id,trim_scale(c.tax)),'{}') FROM platform.document_tax_component_totals c
            WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id)) THEN
        RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    ELSIF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l FULL JOIN
        (SELECT d.line_id,d.base,c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id,environment_id,code_id)
          WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) assessed
        ON assessed.line_id=(l->>'lineId')::uuid
        WHERE assessed.line_id IS NULL OR l IS NULL OR assessed.base IS DISTINCT FROM (l->>'base')::numeric
          OR assessed.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF NOT tax ? 'fromInvoice' AND EXISTS (SELECT FROM
        (SELECT (l->>'lineId')::uuid AS line_id, component AS component_id, l->>'reason' AS reason
          FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
            regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component <> '') stored
        FULL JOIN (SELECT c.line_id,c.component_id,c.exemption_scope,c.exemption_reason FROM platform.document_tax_line_components c
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope IS NOT NULL) assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF assessment.direction='input' THEN
      -- Enumerate the frozen code version's components so even a missing zero-cost row refuses.
      SELECT facts || jsonb_build_object('allocations',coalesce(jsonb_agg(jsonb_build_object('lineId',d.line_id,
          'componentId',k.component_id,'nonRecoverable',p.non_recoverable::text)), '[]'))
        INTO facts FROM platform.document_tax_lines d JOIN platform.tax_catalog_version_components k
          ON (k.tenant_id,k.environment_id,k.code_id,k.version)=(d.tenant_id,d.environment_id,d.code_id,d.code_version)
        LEFT JOIN platform.document_tax_line_components p
          ON (p.tenant_id,p.environment_id,p.assessment_id,p.line_id,p.component_id)=(d.tenant_id,d.environment_id,d.assessment_id,d.line_id,k.component_id)
        WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,components);
  -- The plan keeps each line within what was billed, so this can not happen; it
  -- is asked all the same, because a cent too much would be paid out.
  IF EXISTS (SELECT FROM jsonb_array_elements(again) c WHERE (c->>'tax')::numeric > (c->>'left')::numeric) THEN
    RAISE EXCEPTION 'tax.creditOverDocument'; END IF;
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF plan->>'disposition'='posted' THEN
    entry := north_star_internal.ledger_write_entry(released,company,'posting',jsonb_build_object('civil',facts->>'day'),facts->>'currency',plan->'legs',
      jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
        'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
        'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key),NULL); END IF;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,entry,facts->>'currency',nullif(plan->>'disposition','posted')); END $$;

-- 0096's review; a tax is shown by its name, never by its ID.
CREATE OR REPLACE FUNCTION platform.open_item_issue_posting_review(released uuid, operation text, item_id uuid, company uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; rows jsonb; minor smallint; BEGIN
  plan := platform.open_item_post_preview(released, operation, item_id, company);
  SELECT jsonb_agg(leg || jsonb_build_object('code', a.account_code, 'label', a.label)
      || CASE WHEN k.label IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('taxName', k.label) END ORDER BY n)
    INTO rows FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY AS legs(leg,n)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,(leg->>'accountId')::uuid)
    LEFT JOIN platform.tax_components k ON (k.tenant_id,k.environment_id,k.component_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),leg->>'qualifier');
  rows := coalesce(rows,'[]');
  IF jsonb_array_length(rows) <> jsonb_array_length(plan->'legs') THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
  SELECT minor_unit INTO STRICT minor FROM platform.ledger_currencies WHERE currency_code = plan->>'currency';
  RETURN plan || jsonb_build_object('legs',rows,'minorUnit',minor); END $$;

-- What a paper says of the tax of one issued document, as it was issued: each
-- tax by name, its rates with the amounts they were taken on, the tax, what
-- was not taxed and why, and the company's own numbers. The reader names the
-- released read the document was read with; the right to that read, in the
-- document's company, is the whole right (owner, 2026-12-24). NULL: no tax was
-- assessed, or this person may not read the document. A voided document still
-- says what it said.
CREATE FUNCTION platform.document_tax_printed(released uuid, read_id text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  reading jsonb; a platform.document_tax_assessments; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RETURN NULL; END IF;
  SELECT q INTO reading FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE q->>'queryId' = read_id AND q->>'lifecycle' = 'active' AND q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND NOT q ? 'readModel';
  IF reading IS NULL THEN RETURN NULL; END IF;
  SELECT x.* INTO a FROM platform.document_tax_assessments x
    WHERE (x.tenant_id, x.environment_id, x.document_entity_id, x.record_id) = (t, e, reading->>'sourceEntityId', record);
  IF NOT FOUND OR NOT north_star_internal.ledger_may(a.company_id, reading->>'permissionId', reading->>'sourceEntityId') THEN
    RETURN NULL; END IF;
  RETURN jsonb_build_object('taxes', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', k.label, 'place', p.label,
        'number', r.registration_number, 'tax', c.tax::text,
        'rates', (SELECT coalesce(jsonb_agg(jsonb_build_object('rate', trim_scale(x.rate_percent)::text, 'base', x.base::text) ORDER BY x.rate_percent), '[]')
          FROM (SELECT l.rate_percent, sum(d.base) AS base FROM platform.document_tax_line_components l
              JOIN platform.document_tax_lines d USING (tenant_id, environment_id, assessment_id, line_id)
              WHERE (l.tenant_id, l.environment_id, l.assessment_id, l.component_id) = (t, e, a.assessment_id, c.component_id)
                AND l.exemption_scope IS NULL GROUP BY 1) x),
        'notTaxed', (SELECT coalesce(jsonb_agg(jsonb_build_object('reason', x.reason, 'base', x.base::text) ORDER BY x.reason), '[]')
          FROM (SELECT l.exemption_reason AS reason, sum(d.base) AS base FROM platform.document_tax_line_components l
              JOIN platform.document_tax_lines d USING (tenant_id, environment_id, assessment_id, line_id)
              WHERE (l.tenant_id, l.environment_id, l.assessment_id, l.component_id) = (t, e, a.assessment_id, c.component_id)
                AND l.exemption_scope IS NOT NULL GROUP BY 1) x)) ORDER BY k.label, c.component_id), '[]')
      FROM platform.document_tax_component_totals c
      JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c.component_id)
      JOIN platform.tax_places p ON (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, c.jurisdiction_id)
      LEFT JOIN platform.tax_registrations r ON (r.tenant_id, r.environment_id, r.registration_id) = (t, e, c.registration_id)
      WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, a.assessment_id))); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['tax_live_assessment(uuid,text,uuid)',
      'tax_compute_credit(uuid,text,uuid,uuid,text,date,integer,jsonb)',
      'tax_assess_credit(uuid,text,uuid,uuid,text,uuid,text,date,integer,jsonb)',
      'open_item_credit_tax_lines(jsonb,jsonb,uuid,uuid)', 'tax_credit_fit(uuid,text,uuid,numeric,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION north_star_internal.%s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine); END LOOP; END $access$;
REVOKE ALL ON FUNCTION platform.document_tax_printed(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_tax_printed(uuid,text,uuid) TO north_star_runtime;
-- Read by the button that credits returned goods, as the readers beside it are.
GRANT EXECUTE ON FUNCTION north_star_internal.tax_credit_fit(uuid,text,uuid,numeric,jsonb) TO north_star_module_runtime;
