-- G12 landing A. Old evidence has no allocation. Zero is an explicit
-- allocation for a newly assessed input line, including an exempt line.
ALTER TABLE platform.document_tax_line_components
  ADD COLUMN non_recoverable numeric CHECK (non_recoverable >= 0);
REVOKE ALL (non_recoverable) ON platform.document_tax_line_components FROM PUBLIC, north_star_runtime;

-- Look up live claims while holding the registration lock.
CREATE INDEX document_tax_recovery_registration ON platform.document_tax_component_totals
  (tenant_id, environment_id, registration_id, assessment_id) WHERE recoverable > 0;

CREATE OR REPLACE FUNCTION north_star_internal.tax_put_registration(t uuid, e uuid, proposal jsonb, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen uuid; closing platform.tax_registrations; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF jsonb_typeof(proposal) = 'object' AND proposal ? 'registrationId' THEN
    IF (proposal - 'registrationId' - 'effectiveTo' = '{}'::jsonb AND jsonb_typeof(proposal->'effectiveTo') = 'string'
        AND pg_input_is_valid(proposal->>'registrationId', 'uuid')
        AND proposal->>'effectiveTo' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        AND pg_input_is_valid(proposal->>'effectiveTo', 'date')) IS NOT TRUE THEN RAISE EXCEPTION 'tax.invalidRegistration'; END IF;
    -- The confirmed writer already holds this lock. Take it here too so every
    -- call reads claims in a fresh statement after any competing issue commits.
    SELECT * INTO closing FROM platform.tax_registrations r
      WHERE (r.tenant_id, r.environment_id, r.registration_id) = (t, e, (proposal->>'registrationId')::uuid)
        AND r.effective_to IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'tax.registrationNotOpen'; END IF;
    IF EXISTS (SELECT FROM platform.document_tax_component_totals c
        JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
        WHERE (a.tenant_id, a.environment_id) = (t, e)
          AND (a.company_id, c.registration_id) = (closing.company_id, closing.registration_id)
          AND a.direction = 'input' AND c.recoverable > 0
          AND a.tax_point >= (proposal->>'effectiveTo')::date
          AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
            WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id)))
      THEN RAISE EXCEPTION 'tax.registrationEndBeforeAssessed'; END IF;
    UPDATE platform.tax_registrations SET effective_to = (proposal->>'effectiveTo')::date, receipt_id = receipt
      WHERE (tenant_id, environment_id, registration_id) = (t, e, closing.registration_id);
    RETURN jsonb_build_object('registrationId', closing.registration_id); END IF;
  IF (jsonb_typeof(proposal) = 'object'
      AND proposal - 'companyId' - 'jurisdictionId' - 'registrationNumber' - 'effectiveFrom' - 'effectiveTo' = '{}'::jsonb
      AND pg_input_is_valid(proposal->>'companyId', 'uuid') AND jsonb_typeof(proposal->'jurisdictionId') = 'string'
      AND jsonb_typeof(proposal->'registrationNumber') = 'string'
      AND jsonb_typeof(proposal->'effectiveFrom') = 'string' AND proposal->>'effectiveFrom' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND pg_input_is_valid(proposal->>'effectiveFrom', 'date')
      AND (NOT proposal ? 'effectiveTo' OR (jsonb_typeof(proposal->'effectiveTo') = 'string'
        AND proposal->>'effectiveTo' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(proposal->>'effectiveTo', 'date')))) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.invalidRegistration'; END IF;
  -- The company must be a live legal entity of the active release, share-locked
  -- until commit (taken after the pointer, epoch and review locks).
  IF NOT north_star_internal.tax_company_live((proposal->>'companyId')::uuid, true) THEN
    RAISE EXCEPTION 'tax.companyUnavailable'; END IF;
  chosen := gen_random_uuid();
  INSERT INTO platform.tax_registrations(tenant_id, environment_id, registration_id, company_id, jurisdiction_id,
      registration_number, effective_from, effective_to, receipt_id)
    VALUES (t, e, chosen, (proposal->>'companyId')::uuid, proposal->>'jurisdictionId', btrim(proposal->>'registrationNumber'),
      (proposal->>'effectiveFrom')::date, (proposal->>'effectiveTo')::date, receipt);
  RETURN jsonb_build_object('registrationId', chosen); END $$;

-- Both preview and issue use the same component totals and line products.
-- Work in exact units of the declared scale until the final decimal amount.
CREATE FUNCTION north_star_internal.tax_allocate_input(figures jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
DECLARE doc_scale integer := (figures->>'scale')::integer;
  factor numeric := power(10::numeric, doc_scale);
  unit_value numeric := power(0.1::numeric, doc_scale);
  allocated jsonb; BEGIN
  IF figures->>'direction' <> 'input' THEN RETURN figures; END IF;
  WITH weights AS (
    SELECT part, c."componentId" AS component_id, (part->>'lineId')::uuid AS line_id,
      (c.tax - c.recoverable) * factor AS target,
      (part->>'unrounded')::numeric * factor * CASE WHEN c."registrationId" IS NULL THEN 1
          ELSE 1 - (part->>'recoverable')::numeric * 0.01 END AS weight
    FROM jsonb_array_elements(figures->'parts') part
    JOIN jsonb_to_recordset(figures->'components')
      AS c("componentId" text, tax numeric, recoverable numeric, "registrationId" uuid)
      ON c."componentId" = part->>'componentId'
  ), shares AS (
    SELECT *, floor(weight) AS whole, weight - floor(weight) AS remainder FROM weights
  ), ranked AS (
    SELECT *, target - sum(whole) OVER (PARTITION BY component_id) AS outstanding,
      row_number() OVER (PARTITION BY component_id ORDER BY remainder DESC, line_id ASC) AS position
    FROM shares
  )
  SELECT coalesce(jsonb_agg(part || jsonb_build_object('nonRecoverable',
      round((whole + CASE WHEN remainder > 0 AND position <= outstanding THEN 1 ELSE 0 END)
        * unit_value, doc_scale)::text) ORDER BY line_id, component_id), '[]'::jsonb)
    INTO allocated FROM ranked;
  RETURN jsonb_set(figures, '{parts}', allocated); END $$;
REVOKE ALL ON FUNCTION north_star_internal.tax_allocate_input(jsonb) FROM PUBLIC, north_star_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.tax_assessment_json(t uuid, e uuid, assessment uuid) RETURNS jsonb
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
          || CASE WHEN p.non_recoverable IS NULL THEN '{}'::jsonb
                  ELSE jsonb_build_object('nonRecoverable', p.non_recoverable::text) END
          ORDER BY p.line_id, p.component_id), '[]'::jsonb)
        FROM platform.document_tax_line_components p
        JOIN platform.document_tax_lines l USING (tenant_id, environment_id, assessment_id, line_id)
        WHERE (p.tenant_id, p.environment_id, p.assessment_id) = (t, e, a.assessment_id)))
  FROM platform.document_tax_assessments a
  WHERE (a.tenant_id, a.environment_id, a.assessment_id) = (t, e, assessment)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.tax_assess_document(company uuid, entity text, record uuid, invocation uuid,
  requested_direction text, requested_effect text, currency text, declared_point date, document_date date,
  doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  assessment uuid := gen_random_uuid(); figures jsonb; locked_codes integer; locked_registrations uuid[]; BEGIN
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
  GET DIAGNOSTICS locked_codes = ROW_COUNT;
  IF locked_codes < (SELECT count(DISTINCT x->>'code') FROM jsonb_array_elements(lines) x
      WHERE x->>'code' ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$') THEN RAISE EXCEPTION 'tax.codeUnavailable'; END IF;
  SELECT ARRAY(SELECT r.registration_id FROM platform.tax_registrations r
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)
    ORDER BY r.registration_id FOR SHARE) INTO locked_registrations;
  figures := north_star_internal.tax_compute_document(company, requested_direction, requested_effect, currency,
    declared_point, document_date, doc_scale, lines, exemptions);
  IF EXISTS (SELECT FROM jsonb_array_elements(figures->'components') c
      WHERE (c->>'registrationId')::uuid <> ALL(locked_registrations) AND c->>'registrationId' IS NOT NULL)
    THEN RAISE EXCEPTION 'tax.registrationChanged'; END IF;
  figures := north_star_internal.tax_allocate_input(figures);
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
      rate_percent, recoverable_percent, unrounded, exemption_scope, exemption_reason, non_recoverable)
    SELECT t, e, assessment, (d->>'lineId')::uuid, d->>'componentId', (d->>'rate')::numeric,
        (d->>'recoverable')::numeric, (d->>'unrounded')::numeric, d->>'scope', d->>'reason', (d->>'nonRecoverable')::numeric
      FROM jsonb_array_elements(figures->'parts') d;
  INSERT INTO platform.document_tax_component_totals(tenant_id, environment_id, assessment_id, component_id,
      jurisdiction_id, taxable_base, exempt_base, unrounded, tax, recoverable, registration_id)
    SELECT t, e, assessment, c->>'componentId', c->>'jurisdictionId', (c->>'taxableBase')::numeric,
        (c->>'exemptBase')::numeric, (c->>'unrounded')::numeric, (c->>'tax')::numeric, (c->>'recoverable')::numeric,
        (c->>'registrationId')::uuid
      FROM jsonb_array_elements(figures->'components') c;
  IF requested_direction = 'input' AND EXISTS (
      SELECT FROM platform.document_tax_component_totals c
      LEFT JOIN platform.document_tax_line_components p USING (tenant_id, environment_id, assessment_id, component_id)
      WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, assessment)
      GROUP BY c.component_id, c.tax, c.recoverable
      HAVING count(p.non_recoverable) <> count(*) OR sum(p.non_recoverable) IS DISTINCT FROM c.tax - c.recoverable)
    THEN RAISE EXCEPTION 'tax.allocationMismatch'; END IF;
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

CREATE OR REPLACE FUNCTION platform.document_tax_preview(company uuid, requested_direction text, requested_effect text,
  currency text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF company IS NULL OR NOT north_star_internal.tax_granted(company, 'northstar.tax:permission.document_tax_read', 'company') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN north_star_internal.tax_allocate_input(north_star_internal.tax_compute_document(company, requested_direction, requested_effect, currency,
    declared_point, document_date, doc_scale, lines, exemptions)); END $$;
