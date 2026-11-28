-- TAX-2 skeleton: document tax (docs/design-notes/TAX-2.md). Reserved number
-- 0080; 0079 on the branch because the stream must be contiguous; the
-- integrator renumbers. Platform-owned and general: nothing here names a
-- declared record type, field or module. A document of ANY declared type is
-- assessed once, at its issue, from its lines' taxable amounts and catalog
-- codes (0072), at the rate in force on its tax point, rounded once per
-- component per document, half away from zero. The result is kept as
-- append-only evidence, per company.
--
-- Lock order inside an issue: the issuing engine's grant (position 0), its
-- counterparty and header locks, then each named catalog code row FOR SHARE
-- sorted by code ID (here), then the engine's number counter LAST.
-- tax_put_code takes the code row FOR UPDATE before appending a version, so a
-- concurrent back-dated version either commits first and is read, or waits.

CREATE TABLE platform.document_tax_assessments (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  document_entity_id text NOT NULL CHECK (length(document_entity_id) BETWEEN 1 AND 200),
  record_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('output', 'input')),
  tax_point date NOT NULL CHECK (isfinite(tax_point)),
  tax_point_source text NOT NULL CHECK (tax_point_source IN ('declared', 'documentDate')),
  scale integer NOT NULL CHECK (scale BETWEEN 0 AND 6),
  subtotal numeric NOT NULL, tax_total numeric NOT NULL, grand_total numeric NOT NULL,
  CONSTRAINT document_tax_grand CHECK (grand_total = subtotal + tax_total),
  assessed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, assessment_id),
  CONSTRAINT document_tax_once UNIQUE (tenant_id, environment_id, document_entity_id, record_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
-- One row per (line, component). An exempt row keeps the rate it would have
-- borne, its base, unrounded 0, and the exemption's scope and reason.
CREATE TABLE platform.document_tax_line_components (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  line_id uuid NOT NULL, component_id text NOT NULL,
  code_id uuid NOT NULL, code_version integer NOT NULL,
  rate_percent numeric(9,6) NOT NULL, recoverable_percent numeric(9,6) NOT NULL,
  base numeric NOT NULL, unrounded numeric NOT NULL,
  exemption_scope text CHECK (exemption_scope IN ('line', 'party')),
  exemption_reason text CHECK (length(btrim(exemption_reason)) BETWEEN 1 AND 500),
  CONSTRAINT document_tax_exemption_reason CHECK ((exemption_scope IS NULL) = (exemption_reason IS NULL)),
  CONSTRAINT document_tax_exempt_zero CHECK (exemption_scope IS NULL OR unrounded = 0),
  PRIMARY KEY (tenant_id, environment_id, assessment_id, line_id, component_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id)
    REFERENCES platform.document_tax_assessments (tenant_id, environment_id, assessment_id),
  FOREIGN KEY (tenant_id, environment_id, code_id, code_version)
    REFERENCES platform.tax_catalog_versions (tenant_id, environment_id, code_id, version)
);
-- One row per component of the document: the one rounding.
CREATE TABLE platform.document_tax_component_totals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL,
  component_id text NOT NULL,
  taxable_base numeric NOT NULL, exempt_base numeric NOT NULL, unrounded numeric NOT NULL, tax numeric NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, assessment_id, component_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id)
    REFERENCES platform.document_tax_assessments (tenant_id, environment_id, assessment_id)
);
CREATE TRIGGER document_tax_assessments_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_assessments FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER document_tax_line_components_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_line_components FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER document_tax_component_totals_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_component_totals FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();

-- Assess one document. Granted to no one: an issuing engine's own guarded
-- function calls it (open items: platform.open_item_assess_tax below). The
-- scope is the trusted request context, never an argument; the company, the
-- dates and the lines are the issuing engine's stored values, read under its
-- header lock.
-- lines: [{lineId, codeId, base}] (base: a decimal string at most `scale`
--   places, the line's own rounded amount; never rounded again here)
-- exemptions: [{componentId, scope: 'line'|'party', lineId (line scope only), reason}]
CREATE FUNCTION north_star_internal.tax_assess_document(company uuid, entity text, record uuid, invocation uuid,
  requested_direction text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  point date; point_source text; assessment uuid := gen_random_uuid(); held_code platform.tax_catalog_codes;
  detail jsonb; unmatched integer; sub numeric; tax_sum numeric; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL AND record IS NOT NULL AND invocation IS NOT NULL
      AND entity ~ '^[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$' AND length(entity) <= 200
      AND requested_direction IN ('output', 'input') AND doc_scale BETWEEN 0 AND 6
      AND jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) BETWEEN 1 AND 500
      AND jsonb_typeof(exemptions) = 'array' AND jsonb_array_length(exemptions) <= 1000) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  -- CASE, not AND: SQL does not promise the order a conjunction evaluates in.
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) x WHERE (CASE WHEN jsonb_typeof(x) = 'object'
        AND x - 'lineId' - 'codeId' - 'base' = '{}'::jsonb
        AND pg_input_is_valid(x->>'lineId', 'uuid') AND pg_input_is_valid(x->>'codeId', 'uuid')
        AND jsonb_typeof(x->'base') = 'string' AND x->>'base' ~ '^-?[0-9]{1,30}(\.[0-9]{1,6})?$'
        THEN scale((x->>'base')::numeric) <= doc_scale ELSE false END) IS NOT TRUE)
     OR (SELECT count(DISTINCT x->>'lineId') FROM jsonb_array_elements(lines) x) <> jsonb_array_length(lines)
    THEN RAISE EXCEPTION 'tax.assessmentInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(exemptions) x WHERE (CASE WHEN jsonb_typeof(x) <> 'object' THEN false
        ELSE x - 'componentId' - 'scope' - 'lineId' - 'reason' = '{}'::jsonb
        AND jsonb_typeof(x->'componentId') = 'string' AND jsonb_typeof(x->'reason') = 'string'
        AND length(btrim(x->>'reason')) BETWEEN 1 AND 500
        AND ((x->>'scope' = 'line' AND pg_input_is_valid(x->>'lineId', 'uuid'))
          OR (x->>'scope' = 'party' AND NOT x ? 'lineId')) END) IS NOT TRUE)
     OR (SELECT count(DISTINCT (x->>'scope', x->>'lineId', x->>'componentId')) FROM jsonb_array_elements(exemptions) x)
        <> jsonb_array_length(exemptions)
    THEN RAISE EXCEPTION 'tax.exemptionInvalid'; END IF;
  -- The tax point: the declared date when set, else the document date. Never the clock.
  IF declared_point IS NOT NULL THEN point := declared_point; point_source := 'declared';
  ELSIF document_date IS NOT NULL THEN point := document_date; point_source := 'documentDate';
  ELSE RAISE EXCEPTION 'tax.taxPointMissing'; END IF;
  IF NOT isfinite(point) THEN RAISE EXCEPTION 'tax.taxPointMissing'; END IF;
  -- Each named code: present, active, share-locked in code-ID order, with a
  -- version in force on the tax point.
  FOR held_code IN SELECT c.* FROM platform.tax_catalog_codes c
      WHERE (c.tenant_id, c.environment_id) = (t, e)
        AND c.code_id IN (SELECT (x->>'codeId')::uuid FROM jsonb_array_elements(lines) x)
      ORDER BY c.code_id FOR SHARE LOOP
    IF NOT held_code.active THEN RAISE EXCEPTION 'tax.codeInactive'; END IF; END LOOP;
  IF (SELECT count(*) FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id) = (t, e)
        AND c.code_id IN (SELECT (x->>'codeId')::uuid FROM jsonb_array_elements(lines) x))
     <> (SELECT count(DISTINCT x->>'codeId') FROM jsonb_array_elements(lines) x)
    THEN RAISE EXCEPTION 'tax.codeUnavailable'; END IF;
  IF EXISTS (SELECT FROM (SELECT DISTINCT (x->>'codeId')::uuid AS code_id FROM jsonb_array_elements(lines) x) n
      WHERE NOT EXISTS (SELECT FROM platform.tax_catalog_versions w
        WHERE (w.tenant_id, w.environment_id, w.code_id) = (t, e, n.code_id) AND w.effective_from <= point))
    THEN RAISE EXCEPTION 'tax.noVersionInForce'; END IF;
  -- Every (line, component) of the version in force, with its exemption. A
  -- line exemption wins over a party exemption for the reason kept.
  SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', r.line_id, 'componentId', r.component_id,
      'codeId', r.code_id, 'version', r.version, 'rate', r.rate_percent, 'recoverable', r.recoverable_percent,
      'base', r.base, 'scope', r.scope, 'reason', r.reason,
      'unrounded', CASE WHEN r.scope IS NULL THEN r.base * r.rate_percent * 0.01 ELSE 0 END)
      ORDER BY r.line_id, r.component_id), '[]'::jsonb) INTO detail
    FROM (SELECT l.line_id, l.code_id, v.version, k.component_id, k.rate_percent, k.recoverable_percent, l.base,
        ex.scope, ex.reason
      FROM (SELECT (x->>'lineId')::uuid AS line_id, (x->>'codeId')::uuid AS code_id, (x->>'base')::numeric AS base
              FROM jsonb_array_elements(lines) x) l
      CROSS JOIN LATERAL (SELECT w.version FROM platform.tax_catalog_versions w
        WHERE (w.tenant_id, w.environment_id, w.code_id) = (t, e, l.code_id) AND w.effective_from <= point
        ORDER BY w.effective_from DESC LIMIT 1) v
      JOIN platform.tax_catalog_version_components k
        ON (k.tenant_id, k.environment_id, k.code_id, k.version) = (t, e, l.code_id, v.version)
      LEFT JOIN LATERAL (SELECT x->>'scope' AS scope, btrim(x->>'reason') AS reason FROM jsonb_array_elements(exemptions) x
        WHERE x->>'componentId' = k.component_id
          AND (x->>'scope' = 'party' OR (x->>'lineId')::uuid = l.line_id)
        ORDER BY CASE x->>'scope' WHEN 'line' THEN 0 ELSE 1 END LIMIT 1) ex ON true) r;
  -- An exemption that matches no (line, component) of this document refuses:
  -- a mistyped component must never fall through to "taxed".
  SELECT count(*) INTO unmatched FROM jsonb_array_elements(exemptions) x
    WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(detail) d
      WHERE d->>'componentId' = x->>'componentId'
        AND (x->>'scope' = 'party' OR d->>'lineId' = x->>'lineId'));
  IF unmatched > 0 THEN RAISE EXCEPTION 'tax.exemptionUnmatched'; END IF;
  SELECT sum((x->>'base')::numeric) INTO sub FROM jsonb_array_elements(lines) x;
  -- The one rounding: per component, over the unrounded line products.
  SELECT coalesce(sum(c.tax), 0) INTO tax_sum FROM (SELECT round(sum((d->>'unrounded')::numeric), doc_scale) AS tax
      FROM jsonb_array_elements(detail) d GROUP BY d->>'componentId') c;
  INSERT INTO platform.document_tax_assessments(tenant_id, environment_id, assessment_id, company_id, document_entity_id,
      record_id, invocation_id, direction, tax_point, tax_point_source, scale, subtotal, tax_total, grand_total)
    VALUES (t, e, assessment, company, entity, record, invocation, requested_direction, point, point_source, doc_scale,
      sub, tax_sum, sub + tax_sum);
  INSERT INTO platform.document_tax_line_components(tenant_id, environment_id, assessment_id, line_id, component_id,
      code_id, code_version, rate_percent, recoverable_percent, base, unrounded, exemption_scope, exemption_reason)
    SELECT t, e, assessment, (d->>'lineId')::uuid, d->>'componentId', (d->>'codeId')::uuid, (d->>'version')::integer,
        (d->>'rate')::numeric, (d->>'recoverable')::numeric, (d->>'base')::numeric, (d->>'unrounded')::numeric,
        d->>'scope', d->>'reason'
      FROM jsonb_array_elements(detail) d;
  INSERT INTO platform.document_tax_component_totals(tenant_id, environment_id, assessment_id, component_id,
      taxable_base, exempt_base, unrounded, tax)
    SELECT t, e, assessment, d->>'componentId',
        coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0),
        coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0),
        sum((d->>'unrounded')::numeric), round(sum((d->>'unrounded')::numeric), doc_scale)
      FROM jsonb_array_elements(detail) d GROUP BY d->>'componentId';
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

-- The stored assessment as JSON, decimals as strings.
CREATE FUNCTION north_star_internal.tax_assessment_json(t uuid, e uuid, assessment uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('assessmentId', a.assessment_id, 'companyId', a.company_id,
      'documentEntityId', a.document_entity_id, 'recordId', a.record_id, 'direction', a.direction,
      'taxPoint', a.tax_point::text, 'taxPointSource', a.tax_point_source, 'scale', a.scale,
      'subtotal', a.subtotal::text, 'taxTotal', a.tax_total::text, 'grandTotal', a.grand_total::text,
      'components', (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', c.component_id,
          'taxableBase', c.taxable_base::text, 'exemptBase', c.exempt_base::text,
          'unrounded', c.unrounded::text, 'tax', c.tax::text) ORDER BY c.component_id), '[]'::jsonb)
        FROM platform.document_tax_component_totals c
        WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, a.assessment_id)),
      'lines', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', l.line_id, 'componentId', l.component_id,
          'codeId', l.code_id, 'codeVersion', l.code_version, 'ratePercent', l.rate_percent::text,
          'recoverablePercent', l.recoverable_percent::text, 'base', l.base::text, 'unrounded', l.unrounded::text,
          'exemptionScope', l.exemption_scope, 'exemptionReason', l.exemption_reason)
          ORDER BY l.line_id, l.component_id), '[]'::jsonb)
        FROM platform.document_tax_line_components l
        WHERE (l.tenant_id, l.environment_id, l.assessment_id) = (t, e, a.assessment_id)))
  FROM platform.document_tax_assessments a
  WHERE (a.tenant_id, a.environment_id, a.assessment_id) = (t, e, assessment)
$$;

-- The open-item core's guard (open-item-owned; it names only its own grant
-- table and the tax engine's function, never the tax tables): only an issue
-- confirmed in THIS transaction for THIS record may be assessed, the number
-- allocator's rule (0076). The issue's invocation is the assessment's.
CREATE FUNCTION platform.open_item_assess_tax(grant_key uuid, company uuid, entity text, record uuid,
  requested_direction text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb)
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
  FOREACH tab IN ARRAY ARRAY['document_tax_assessments', 'document_tax_line_components', 'document_tax_component_totals'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', tab);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab); END LOOP;
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.tax_assess_document(uuid,text,uuid,uuid,text,date,date,integer,jsonb,jsonb)',
      'north_star_internal.tax_assessment_json(uuid,uuid,uuid)',
      'platform.open_item_assess_tax(uuid,uuid,text,uuid,text,date,date,integer,jsonb,jsonb)',
      'platform.document_tax_read(text,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_assess_tax(uuid,uuid,text,uuid,text,date,date,integer,jsonb,jsonb),
  platform.document_tax_read(text,uuid)
  TO north_star_runtime;
