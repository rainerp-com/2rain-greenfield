-- TAX-2: document tax (docs/design-notes/TAX-2.md, read: TAX-2-design-read.md).
-- Number 0080 (provisional; renumbered at merge if an earlier one lands).
-- Platform-owned and general: nothing here names a declared record type,
-- field or module. A document of ANY declared type is assessed once, at its
-- issue, from its lines' taxable amounts and catalog codes (0072), at the rate
-- in force on its tax point, rounded once per component per document, half
-- away from zero. The result is kept as append-only evidence, per company, in
-- the document's currency, with its effect (a charge or a credit; amounts are
-- never negative) and, per component, the recoverable share of input tax.
--
-- Lock order inside an issue: the issuing engine's grant (position 0), its
-- counterparty and header locks, then each named catalog code row FOR SHARE
-- sorted by code ID, then the company's registration rows FOR SHARE sorted by
-- registration ID (here), then the engine's number counter LAST.
-- tax_put_code takes the code row FOR UPDATE before appending a version, so a
-- concurrent version either commits first and is read, or waits; a version
-- that starts on or before a live assessment's tax point refuses (E8).

CREATE TABLE platform.document_tax_assessments (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  document_entity_id text NOT NULL CHECK (length(document_entity_id) BETWEEN 1 AND 200),
  record_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('output', 'input')),
  effect text NOT NULL CHECK (effect IN ('charge', 'credit')),
  currency_code text NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  tax_point date NOT NULL CHECK (isfinite(tax_point)),
  tax_point_source text NOT NULL CHECK (tax_point_source IN ('declared', 'documentDate')),
  scale integer NOT NULL CHECK (scale BETWEEN 0 AND 6),
  subtotal numeric NOT NULL CHECK (subtotal >= 0), tax_total numeric NOT NULL CHECK (tax_total >= 0),
  grand_total numeric NOT NULL,
  CONSTRAINT document_tax_grand CHECK (grand_total = subtotal + tax_total),
  assessed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, assessment_id),
  CONSTRAINT document_tax_once UNIQUE (tenant_id, environment_id, document_entity_id, record_id),
  CONSTRAINT document_tax_once_per_issue UNIQUE (tenant_id, environment_id, invocation_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
-- One row for EVERY line, whether its code's version has components or none
-- (T6: an exempt or zero-rated code), so every line's code is on record.
CREATE TABLE platform.document_tax_lines (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  line_id uuid NOT NULL, code_id uuid NOT NULL, code_version integer NOT NULL,
  base numeric NOT NULL CHECK (base >= 0),
  PRIMARY KEY (tenant_id, environment_id, assessment_id, line_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id)
    REFERENCES platform.document_tax_assessments (tenant_id, environment_id, assessment_id),
  FOREIGN KEY (tenant_id, environment_id, code_id, code_version)
    REFERENCES platform.tax_catalog_versions (tenant_id, environment_id, code_id, version)
);
-- One row per (line, component). An exempt row keeps the rate it would have
-- borne, unrounded 0, and the exemption's scope and reason.
CREATE TABLE platform.document_tax_line_components (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  line_id uuid NOT NULL, component_id text NOT NULL,
  rate_percent numeric(9,6) NOT NULL, recoverable_percent numeric(9,6) NOT NULL,
  unrounded numeric NOT NULL CHECK (unrounded >= 0),
  exemption_scope text CHECK (exemption_scope IN ('line', 'party')),
  exemption_reason text CHECK (length(btrim(exemption_reason)) BETWEEN 1 AND 500),
  CONSTRAINT document_tax_exemption_reason CHECK ((exemption_scope IS NULL) = (exemption_reason IS NULL)),
  CONSTRAINT document_tax_exempt_zero CHECK (exemption_scope IS NULL OR unrounded = 0),
  PRIMARY KEY (tenant_id, environment_id, assessment_id, line_id, component_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id, line_id)
    REFERENCES platform.document_tax_lines (tenant_id, environment_id, assessment_id, line_id)
);
-- One row per component of the document: the one rounding of the tax, and the
-- one rounding of its recoverable share (input tax only; output stores 0).
-- registration_id: the company's registration in the component's
-- jurisdiction in force on the tax point, when there is one.
CREATE TABLE platform.document_tax_component_totals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  component_id text NOT NULL, jurisdiction_id text NOT NULL REFERENCES platform.tax_jurisdictions,
  taxable_base numeric NOT NULL, exempt_base numeric NOT NULL, unrounded numeric NOT NULL, tax numeric NOT NULL,
  recoverable numeric NOT NULL,
  registration_id uuid,
  CONSTRAINT document_tax_recoverable_range CHECK (recoverable BETWEEN 0 AND tax),
  PRIMARY KEY (tenant_id, environment_id, assessment_id, component_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id)
    REFERENCES platform.document_tax_assessments (tenant_id, environment_id, assessment_id),
  FOREIGN KEY (tenant_id, environment_id, registration_id)
    REFERENCES platform.tax_registrations (tenant_id, environment_id, registration_id)
);
-- A withdrawn assessment (E9): its document was voided. It keeps its number
-- and is never reissued, so the assessment stays and is marked.
CREATE TABLE platform.document_tax_withdrawals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, assessment_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id)
    REFERENCES platform.document_tax_assessments (tenant_id, environment_id, assessment_id)
);
CREATE TRIGGER document_tax_assessments_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_assessments FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER document_tax_lines_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_lines FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER document_tax_line_components_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_line_components FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER document_tax_component_totals_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_component_totals FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER document_tax_withdrawals_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_withdrawals FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();

-- The figures of one document, computed and never stored (E7): STABLE and
-- lock-free, so a preview and the assessment share the one rounding rule. The
-- scope is the trusted request context. Decimals are returned as strings.
-- lines: [{lineId, code, base}] (code: the catalog code's business key; base:
--   a non-negative decimal string at most `scale` places, the line's own
--   rounded amount, never rounded again here)
-- exemptions: [{componentId, scope: 'line'|'party', lineId (line scope only), reason}]
CREATE FUNCTION north_star_internal.tax_compute_document(company uuid, requested_direction text, requested_effect text,
  currency text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  point date; point_source text; line_rows jsonb; parts jsonb; totals jsonb; sub numeric; tax_sum numeric; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL
      AND requested_direction IN ('output', 'input') AND requested_effect IN ('charge', 'credit')
      AND currency ~ '^[A-Z]{3}$' AND doc_scale BETWEEN 0 AND 6
      AND jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 500
      AND jsonb_typeof(exemptions) = 'array' AND jsonb_array_length(exemptions) <= 1000) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  -- CASE, not AND: SQL does not promise the order a conjunction evaluates in.
  -- A base is never negative (the issue refuses negative lines; a discount
  -- line is a later, stated widening).
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) x WHERE (CASE WHEN jsonb_typeof(x) = 'object'
        AND x - 'lineId' - 'code' - 'base' = '{}'::jsonb
        AND jsonb_typeof(x->'lineId') = 'string' AND pg_input_is_valid(x->>'lineId', 'uuid')
        AND jsonb_typeof(x->'base') = 'string' AND x->>'base' ~ '^[0-9]{1,30}(\.[0-9]{1,6})?$'
        THEN scale((x->>'base')::numeric) <= doc_scale ELSE false END) IS NOT TRUE)
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  -- Line IDs compare as uuids: two spellings of one line are one line.
  IF (SELECT count(DISTINCT (x->>'lineId')::uuid) FROM jsonb_array_elements(lines) x) <> jsonb_array_length(lines)
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  -- A line of a taxed document names a code; a blank one is never "untaxed".
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) x WHERE (CASE WHEN jsonb_typeof(x->'code') = 'string'
        THEN x->>'code' ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$' ELSE false END) IS NOT TRUE)
    THEN RAISE EXCEPTION 'tax.lineCodeMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(exemptions) x WHERE (CASE WHEN jsonb_typeof(x) <> 'object' THEN false
        ELSE x - 'componentId' - 'scope' - 'lineId' - 'reason' = '{}'::jsonb
        AND jsonb_typeof(x->'componentId') = 'string' AND jsonb_typeof(x->'reason') = 'string'
        AND length(btrim(x->>'reason')) BETWEEN 1 AND 500
        AND ((x->>'scope' = 'line' AND jsonb_typeof(x->'lineId') = 'string' AND pg_input_is_valid(x->>'lineId', 'uuid'))
          OR (x->>'scope' = 'party' AND NOT x ? 'lineId')) END) IS NOT TRUE)
    THEN RAISE EXCEPTION 'tax.exemptionInvalid'; END IF;
  IF (SELECT count(DISTINCT (x->>'scope', (x->>'lineId')::uuid, x->>'componentId')) FROM jsonb_array_elements(exemptions) x)
      <> jsonb_array_length(exemptions)
    THEN RAISE EXCEPTION 'tax.exemptionInvalid'; END IF;
  -- The tax point: the declared date when set, else the document date. Never
  -- the clock. A credit declares its own (E11): it is the original's tax
  -- point, so a credit never reverses at a rate the original did not bear.
  IF requested_effect = 'credit' AND declared_point IS NULL THEN RAISE EXCEPTION 'tax.taxPointMissing'; END IF;
  IF declared_point IS NOT NULL THEN point := declared_point; point_source := 'declared';
  ELSIF document_date IS NOT NULL THEN point := document_date; point_source := 'documentDate';
  ELSE RAISE EXCEPTION 'tax.taxPointMissing'; END IF;
  IF NOT isfinite(point) THEN RAISE EXCEPTION 'tax.taxPointMissing'; END IF;
  -- Each named code: present, active, with a version in force on the tax point.
  IF EXISTS (SELECT FROM (SELECT DISTINCT x->>'code' AS code FROM jsonb_array_elements(lines) x) n
      WHERE NOT EXISTS (SELECT FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, n.code)))
    THEN RAISE EXCEPTION 'tax.codeUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id) = (t, e) AND NOT c.active
      AND c.code IN (SELECT x->>'code' FROM jsonb_array_elements(lines) x))
    THEN RAISE EXCEPTION 'tax.codeInactive'; END IF;
  IF EXISTS (SELECT FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id) = (t, e)
      AND c.code IN (SELECT x->>'code' FROM jsonb_array_elements(lines) x)
      AND NOT EXISTS (SELECT FROM platform.tax_catalog_versions w
        WHERE (w.tenant_id, w.environment_id, w.code_id) = (t, e, c.code_id) AND w.effective_from <= point))
    THEN RAISE EXCEPTION 'tax.noVersionInForce'; END IF;
  -- Every line, with its code's version in force on the tax point.
  SELECT jsonb_agg(jsonb_build_object('lineId', l.line_id, 'codeId', c.code_id, 'code', c.code,
      'version', v.version, 'base', l.base::text) ORDER BY l.line_id) INTO line_rows
    FROM (SELECT (x->>'lineId')::uuid AS line_id, x->>'code' AS code, (x->>'base')::numeric AS base
            FROM jsonb_array_elements(lines) x) l
    JOIN platform.tax_catalog_codes c ON (c.tenant_id, c.environment_id, c.code) = (t, e, l.code)
    CROSS JOIN LATERAL (SELECT w.version FROM platform.tax_catalog_versions w
      WHERE (w.tenant_id, w.environment_id, w.code_id) = (t, e, c.code_id) AND w.effective_from <= point
      ORDER BY w.effective_from DESC LIMIT 1) v;
  -- Every (line, component) of the version in force, with its exemption. A
  -- line exemption wins over a party exemption for the reason kept. The
  -- product is exact numeric: nothing is rounded per line.
  SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', r.line_id, 'componentId', r.component_id,
      'jurisdictionId', r.jurisdiction_id, 'rate', r.rate_percent::text, 'recoverable', r.recoverable_percent::text,
      'base', r.base::text, 'scope', r.scope, 'reason', r.reason,
      'unrounded', (CASE WHEN r.scope IS NULL THEN r.base * r.rate_percent * 0.01 ELSE 0 END)::text)
      ORDER BY r.line_id, r.component_id), '[]'::jsonb) INTO parts
    FROM (SELECT (l->>'lineId')::uuid AS line_id, (l->>'base')::numeric AS base, k.component_id, j.jurisdiction_id,
        k.rate_percent, k.recoverable_percent, ex.scope, ex.reason
      FROM jsonb_array_elements(line_rows) l
      JOIN platform.tax_catalog_version_components k
        ON (k.tenant_id, k.environment_id, k.code_id, k.version) = (t, e, (l->>'codeId')::uuid, (l->>'version')::integer)
      JOIN platform.tax_components j ON (j.tenant_id, j.environment_id, j.component_id) = (t, e, k.component_id)
      LEFT JOIN LATERAL (SELECT x->>'scope' AS scope, btrim(x->>'reason') AS reason FROM jsonb_array_elements(exemptions) x
        WHERE x->>'componentId' = k.component_id
          AND (x->>'scope' = 'party' OR (x->>'lineId')::uuid = (l->>'lineId')::uuid)
        ORDER BY CASE x->>'scope' WHEN 'line' THEN 0 ELSE 1 END LIMIT 1) ex ON true) r;
  -- An exemption that matches no (line, component) of this document refuses:
  -- a mistyped component must never fall through to "taxed".
  IF EXISTS (SELECT FROM jsonb_array_elements(exemptions) x
      WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(parts) d
        WHERE d->>'componentId' = x->>'componentId'
          AND (x->>'scope' = 'party' OR (d->>'lineId')::uuid = (x->>'lineId')::uuid)))
    THEN RAISE EXCEPTION 'tax.exemptionUnmatched'; END IF;
  -- The one rounding per component, over the unrounded line products; the
  -- recoverable share is rounded once too, over the same products, and is
  -- zero when the company holds no registration in the component's
  -- jurisdiction on the tax point (input tax only; output tax stores 0).
  SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', g.component_id, 'jurisdictionId', g.jurisdiction_id,
      'taxableBase', g.taxable::text, 'exemptBase', g.exempt::text, 'unrounded', g.unrounded::text,
      'tax', g.tax::text,
      'recoverable', (CASE WHEN requested_direction = 'input' AND reg.registration_id IS NOT NULL
        THEN round(g.recoverable_unrounded, doc_scale) ELSE round(0::numeric, doc_scale) END)::text,
      'registrationId', reg.registration_id) ORDER BY g.component_id), '[]'::jsonb) INTO totals
    FROM (SELECT d->>'componentId' AS component_id, d->>'jurisdictionId' AS jurisdiction_id,
        coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0) AS taxable,
        coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0) AS exempt,
        sum((d->>'unrounded')::numeric) AS unrounded,
        round(sum((d->>'unrounded')::numeric), doc_scale) AS tax,
        sum((d->>'unrounded')::numeric * (d->>'recoverable')::numeric * 0.01) AS recoverable_unrounded
      FROM jsonb_array_elements(parts) d GROUP BY 1, 2) g
    LEFT JOIN LATERAL (SELECT r.registration_id FROM platform.tax_registrations r
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) = (t, e, company, g.jurisdiction_id)
        AND r.effective_from <= point AND (r.effective_to IS NULL OR r.effective_to > point)
      ORDER BY r.registration_id LIMIT 1) reg ON true;
  -- Output tax is charged only by a company registered for it on the tax point.
  IF requested_direction = 'output' AND EXISTS (SELECT FROM jsonb_array_elements(totals) c
      WHERE (c->>'unrounded')::numeric > 0 AND c->>'registrationId' IS NULL)
    THEN RAISE EXCEPTION 'tax.companyNotRegistered'; END IF;
  -- One value for the tax: the total and the component rows both read it (E5).
  SELECT sum((x->>'base')::numeric) INTO sub FROM jsonb_array_elements(line_rows) x;
  SELECT coalesce(sum((c->>'tax')::numeric), 0) INTO tax_sum FROM jsonb_array_elements(totals) c;
  RETURN jsonb_build_object('companyId', company, 'direction', requested_direction, 'effect', requested_effect,
    'currency', currency, 'taxPoint', point::text, 'taxPointSource', point_source, 'scale', doc_scale,
    'subtotal', sub::text, 'taxTotal', tax_sum::text, 'grandTotal', (sub + tax_sum)::text,
    'lines', line_rows, 'parts', parts, 'components', totals); END $$;

-- Assess one document and keep the evidence. Granted to no one: an issuing
-- engine's own guarded function calls it (open items: open_item_assess_tax
-- below). The company, dates, currency and lines are the issuing engine's
-- stored values, read under its header lock; direction and effect are its
-- declaration's.
CREATE FUNCTION north_star_internal.tax_assess_document(company uuid, entity text, record uuid, invocation uuid,
  requested_direction text, requested_effect text, currency text, declared_point date, document_date date,
  doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  assessment uuid := gen_random_uuid(); figures jsonb; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL AND record IS NOT NULL AND invocation IS NOT NULL
      AND entity ~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$' AND length(entity) <= 200
      AND jsonb_typeof(lines) = 'array') IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  -- Each named code row FOR SHARE in code-ID order, then the company's
  -- registrations: what the figures read cannot change until commit.
  PERFORM 1 FROM platform.tax_catalog_codes c
    WHERE (c.tenant_id, c.environment_id) = (t, e)
      AND c.code IN (SELECT x->>'code' FROM jsonb_array_elements(lines) x WHERE jsonb_typeof(x) = 'object')
    ORDER BY c.code_id FOR SHARE;
  PERFORM 1 FROM platform.tax_registrations r
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)
    ORDER BY r.registration_id FOR SHARE;
  figures := north_star_internal.tax_compute_document(company, requested_direction, requested_effect, currency,
    declared_point, document_date, doc_scale, lines, exemptions);
  INSERT INTO platform.document_tax_assessments(tenant_id, environment_id, assessment_id, company_id, document_entity_id,
      record_id, invocation_id, direction, effect, currency_code, tax_point, tax_point_source, scale,
      subtotal, tax_total, grand_total)
    VALUES (t, e, assessment, company, entity, record, invocation, requested_direction, requested_effect, currency,
      (figures->>'taxPoint')::date, figures->>'taxPointSource', doc_scale, (figures->>'subtotal')::numeric,
      (figures->>'taxTotal')::numeric, (figures->>'grandTotal')::numeric);
  INSERT INTO platform.document_tax_lines(tenant_id, environment_id, assessment_id, line_id, code_id, code_version, base)
    SELECT t, e, assessment, (l->>'lineId')::uuid, (l->>'codeId')::uuid, (l->>'version')::integer, (l->>'base')::numeric
      FROM jsonb_array_elements(figures->'lines') l;
  INSERT INTO platform.document_tax_line_components(tenant_id, environment_id, assessment_id, line_id, component_id,
      rate_percent, recoverable_percent, unrounded, exemption_scope, exemption_reason)
    SELECT t, e, assessment, (d->>'lineId')::uuid, d->>'componentId', (d->>'rate')::numeric,
        (d->>'recoverable')::numeric, (d->>'unrounded')::numeric, d->>'scope', d->>'reason'
      FROM jsonb_array_elements(figures->'parts') d;
  INSERT INTO platform.document_tax_component_totals(tenant_id, environment_id, assessment_id, component_id,
      jurisdiction_id, taxable_base, exempt_base, unrounded, tax, recoverable, registration_id)
    SELECT t, e, assessment, c->>'componentId', c->>'jurisdictionId', (c->>'taxableBase')::numeric,
        (c->>'exemptBase')::numeric, (c->>'unrounded')::numeric, (c->>'tax')::numeric, (c->>'recoverable')::numeric,
        (c->>'registrationId')::uuid
      FROM jsonb_array_elements(figures->'components') c;
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

-- Mark a document's assessment withdrawn (its document was voided). Granted to
-- no one; false when the document was never assessed.
CREATE FUNCTION north_star_internal.tax_withdraw_document(entity text, record uuid, invocation uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  chosen uuid; BEGIN
  SELECT a.assessment_id INTO chosen FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) = (t, e, entity, record);
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO platform.document_tax_withdrawals(tenant_id, environment_id, assessment_id, invocation_id)
    VALUES (t, e, chosen, invocation);
  RETURN true; END $$;

-- E8: a version that starts on or before the tax point of a live (not
-- withdrawn) assessment of its code refuses, so stored evidence never
-- disagrees with the catalog. tax_put_code holds the code row FOR UPDATE and
-- an assessment holds it FOR SHARE, so the check is exact.
CREATE FUNCTION north_star_internal.tax_version_after_assessed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.document_tax_lines l
      JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
      WHERE (l.tenant_id, l.environment_id, l.code_id) = (NEW.tenant_id, NEW.environment_id, NEW.code_id)
        AND a.tax_point >= NEW.effective_from
        AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
          WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)))
    THEN RAISE EXCEPTION 'tax.versionBeforeAssessed'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER tax_catalog_versions_after_assessed BEFORE INSERT ON platform.tax_catalog_versions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_version_after_assessed();

-- s1 ride-along d: a component ID the starter template fixes belongs to the
-- starter's jurisdiction in every tenant (component IDs key every stored total).
CREATE FUNCTION north_star_internal.tax_component_starter_jurisdiction() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.tax_starter_components s
      WHERE s.component_id = NEW.component_id AND s.jurisdiction_id <> NEW.jurisdiction_id)
    THEN RAISE EXCEPTION 'tax.componentJurisdiction'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER tax_components_starter_jurisdiction BEFORE INSERT ON platform.tax_components
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_component_starter_jurisdiction();

-- The stored assessment as JSON, decimals as strings.
CREATE FUNCTION north_star_internal.tax_assessment_json(t uuid, e uuid, assessment uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('assessmentId', a.assessment_id, 'companyId', a.company_id,
      'documentEntityId', a.document_entity_id, 'recordId', a.record_id, 'direction', a.direction,
      'effect', a.effect, 'currency', a.currency_code,
      'taxPoint', a.tax_point::text, 'taxPointSource', a.tax_point_source, 'scale', a.scale,
      'subtotal', a.subtotal::text, 'taxTotal', a.tax_total::text, 'grandTotal', a.grand_total::text,
      'withdrawn', EXISTS (SELECT FROM platform.document_tax_withdrawals w
        WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id)),
      'components', (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', c.component_id,
          'jurisdictionId', c.jurisdiction_id, 'taxableBase', c.taxable_base::text, 'exemptBase', c.exempt_base::text,
          'unrounded', c.unrounded::text, 'tax', c.tax::text, 'recoverable', c.recoverable::text,
          'registrationId', c.registration_id) ORDER BY c.component_id), '[]'::jsonb)
        FROM platform.document_tax_component_totals c
        WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, a.assessment_id)),
      'documentLines', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l.line_id, 'codeId', l.code_id,
          'codeVersion', l.code_version, 'base', l.base::text) ORDER BY l.line_id), '[]'::jsonb)
        FROM platform.document_tax_lines l
        WHERE (l.tenant_id, l.environment_id, l.assessment_id) = (t, e, a.assessment_id)),
      'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', p.line_id, 'componentId', p.component_id,
          'codeId', l.code_id, 'codeVersion', l.code_version, 'ratePercent', p.rate_percent::text,
          'recoverablePercent', p.recoverable_percent::text, 'base', l.base::text, 'unrounded', p.unrounded::text,
          'exemptionScope', p.exemption_scope, 'exemptionReason', p.exemption_reason)
          ORDER BY p.line_id, p.component_id), '[]'::jsonb)
        FROM platform.document_tax_line_components p
        JOIN platform.document_tax_lines l USING (tenant_id, environment_id, assessment_id, line_id)
        WHERE (p.tenant_id, p.environment_id, p.assessment_id) = (t, e, a.assessment_id)))
  FROM platform.document_tax_assessments a
  WHERE (a.tenant_id, a.environment_id, a.assessment_id) = (t, e, assessment)
$$;

-- The open-item core's guards (open-item-owned; they name only their own grant
-- table and the tax engine's functions, never the tax tables): only an issue
-- (or a void) confirmed in THIS transaction for THIS record may be assessed
-- (or withdrawn), the number allocator's rule (0076). The confirmed
-- operation's invocation is the evidence's.
CREATE FUNCTION platform.open_item_assess_tax(grant_key uuid, company uuid, entity text, record uuid,
  requested_direction text, requested_effect text, currency text, declared_point date, document_date date,
  doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  RETURN north_star_internal.tax_assess_document(company, entity, record, g.invocation_id, requested_direction,
    requested_effect, currency, declared_point, document_date, doc_scale, lines, exemptions); END $$;
CREATE FUNCTION platform.open_item_withdraw_tax(grant_key uuid, entity text, record uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_void'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  RETURN north_star_internal.tax_withdraw_document(entity, record, g.invocation_id); END $$;

-- A document's figures before it is issued (the preview the person confirms):
-- the same computation, nothing stored. Refuses unless the principal's
-- membership covers the company and holds the document-tax read grant.
CREATE FUNCTION platform.document_tax_preview(company uuid, requested_direction text, requested_effect text,
  currency text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF company IS NULL OR NOT north_star_internal.tax_granted(company, 'northstar.tax:permission.document_tax_read', 'company') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN north_star_internal.tax_compute_document(company, requested_direction, requested_effect, currency,
    declared_point, document_date, doc_scale, lines, exemptions); END $$;

-- A document's assessment. Refuses (never answers empty) unless the
-- principal's membership covers the assessment's company and holds the
-- document-tax read grant; an unknown document refuses the same way.
CREATE FUNCTION platform.document_tax_read(entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.document_tax_assessments; BEGIN
  SELECT * INTO a FROM platform.document_tax_assessments x
    WHERE (x.tenant_id, x.environment_id, x.document_entity_id, x.record_id) = (t, e, entity, record);
  IF NOT FOUND OR NOT north_star_internal.tax_granted(a.company_id, 'northstar.tax:permission.document_tax_read', 'company') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN north_star_internal.tax_assessment_json(t, e, a.assessment_id); END $$;

DO $access$ DECLARE tab text; routine text; BEGIN
  FOREACH tab IN ARRAY ARRAY['document_tax_assessments', 'document_tax_lines', 'document_tax_line_components',
      'document_tax_component_totals', 'document_tax_withdrawals'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', tab);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab); END LOOP;
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.tax_compute_document(uuid,text,text,text,date,date,integer,jsonb,jsonb)',
      'north_star_internal.tax_assess_document(uuid,text,uuid,uuid,text,text,text,date,date,integer,jsonb,jsonb)',
      'north_star_internal.tax_withdraw_document(text,uuid,uuid)',
      'north_star_internal.tax_version_after_assessed()',
      'north_star_internal.tax_component_starter_jurisdiction()',
      'north_star_internal.tax_assessment_json(uuid,uuid,uuid)',
      'platform.open_item_assess_tax(uuid,uuid,text,uuid,text,text,text,date,date,integer,jsonb,jsonb)',
      'platform.open_item_withdraw_tax(uuid,text,uuid)',
      'platform.document_tax_preview(uuid,text,text,text,date,date,integer,jsonb,jsonb)',
      'platform.document_tax_read(text,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_assess_tax(uuid,uuid,text,uuid,text,text,text,date,date,integer,jsonb,jsonb),
  platform.open_item_withdraw_tax(uuid,text,uuid),
  platform.document_tax_preview(uuid,text,text,text,date,date,integer,jsonb,jsonb),
  platform.document_tax_read(text,uuid)
  TO north_star_runtime;
