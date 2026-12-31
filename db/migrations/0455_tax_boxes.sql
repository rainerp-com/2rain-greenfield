-- TAX-BOXES-1 (docs/execution/packets/TAX-BOXES-1.md). Provisional number.
-- It names no rate, box, form, place or record type.
--
-- 1. A tax in a code may be one the company owes itself (`self_assessed`): on a
--    purchase it is owed and claimed in the entry of the bill, each side on its
--    own account, and stands in no total of the bill. A code without the mark
--    keeps every byte of its figures, entries and digests.
-- 2. The tax of the books as rows any report can add up (`tax_source_rows`):
--    each tax amount IS a ledger line, split over the codes of its paper by whole
--    cents, so any choice of rows equals its accounts.
-- 3. Returns that were filed: what was in them, one entry for what is owed, and
--    the days of one tax office that no other return may hold.
--
-- No role, permission, ledger role or account kind. The entry of a return goes
-- through the one writer. Lock order of a filing: the release pointer, the policy
-- epoch, the company row FOR UPDATE (as Close), then the writer's own.

ALTER TABLE platform.tax_catalog_version_components ADD COLUMN self_assessed boolean NOT NULL DEFAULT false;
ALTER TABLE platform.document_tax_component_totals ADD COLUMN self_assessed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN platform.document_tax_component_totals.self_assessed IS
  'The company owes this tax itself: it is not on the bill, and in no total of it.';

-- Whether a paper holds a tax the company owes itself.
CREATE FUNCTION north_star_internal.tax_owed_by_us(assessment uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.document_tax_component_totals k
    WHERE (k.tenant_id, k.environment_id, k.assessment_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), assessment)
      AND k.self_assessed AND k.tax > 0)
$$;

-- 0296's text; a tax in a code may be owed by the company itself.
CREATE OR REPLACE FUNCTION north_star_internal.tax_put_code(t uuid, e uuid, proposal jsonb, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  spec jsonb := proposal->'version'; code_key text := proposal->>'code';
  held_code platform.tax_catalog_codes; created boolean; start_day date; next_version integer; part jsonb;
  held platform.tax_components; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'code' - 'label' - 'active' - 'version' = '{}'::jsonb
      AND jsonb_typeof(proposal->'code') = 'string' AND jsonb_typeof(proposal->'label') = 'string'
      AND jsonb_typeof(proposal->'active') = 'boolean'
      AND (spec IS NULL OR (jsonb_typeof(spec) = 'object' AND spec - 'effectiveFrom' - 'components' = '{}'::jsonb
        AND jsonb_typeof(spec->'effectiveFrom') = 'string' AND spec->>'effectiveFrom' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        AND pg_input_is_valid(spec->>'effectiveFrom', 'date')
        AND jsonb_typeof(spec->'components') = 'array' AND jsonb_array_length(spec->'components') <= 8))) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.invalidCode'; END IF;
  INSERT INTO platform.tax_catalog_codes(tenant_id, environment_id, code_id, code, label, active, latest_version)
    VALUES (t, e, gen_random_uuid(), code_key, btrim(proposal->>'label'), (proposal->>'active')::boolean, 0)
    ON CONFLICT (tenant_id, environment_id, code) DO NOTHING RETURNING true INTO created;
  SELECT * INTO STRICT held_code FROM platform.tax_catalog_codes
    WHERE (tenant_id, environment_id, code) = (t, e, code_key) FOR UPDATE;
  IF created IS NULL THEN
    UPDATE platform.tax_catalog_codes SET label = btrim(proposal->>'label'), active = (proposal->>'active')::boolean
      WHERE (tenant_id, environment_id, code_id) = (t, e, held_code.code_id);
  ELSIF spec IS NULL THEN RAISE EXCEPTION 'tax.versionRequired'; END IF;
  next_version := held_code.latest_version;
  IF spec IS NOT NULL THEN
    start_day := (spec->>'effectiveFrom')::date;
    -- Any day may be entered again: the newest version counts from its day on.
    -- Only a live bill's day refuses (tax_version_after_assessed).
    IF (SELECT count(DISTINCT x->>'componentId') FROM jsonb_array_elements(spec->'components') x)
        <> jsonb_array_length(spec->'components') THEN RAISE EXCEPTION 'tax.taxTwice'; END IF;
    next_version := held_code.latest_version + 1;
    INSERT INTO platform.tax_catalog_versions(tenant_id, environment_id, code_id, version, effective_from, receipt_id)
      VALUES (t, e, held_code.code_id, next_version, start_day, receipt);
    FOR part IN SELECT value FROM jsonb_array_elements(spec->'components') ORDER BY value->>'componentId' LOOP
      IF (jsonb_typeof(part) = 'object'
          AND part - 'componentId' - 'jurisdictionId' - 'label' - 'ratePercent' - 'recoverablePercent' - 'ownedByUs' = '{}'::jsonb
          AND jsonb_typeof(part->'componentId') = 'string' AND jsonb_typeof(part->'jurisdictionId') = 'string'
          AND jsonb_typeof(part->'label') = 'string'
          AND coalesce(jsonb_typeof(part->'ownedByUs'), 'boolean') = 'boolean'
          AND jsonb_typeof(part->'ratePercent') = 'string' AND part->>'ratePercent' ~ '^[0-9]{1,3}(\.[0-9]{1,6})?$'
          AND jsonb_typeof(part->'recoverablePercent') = 'string'
          AND part->>'recoverablePercent' ~ '^[0-9]{1,3}(\.[0-9]{1,6})?$') IS NOT TRUE
        THEN RAISE EXCEPTION 'tax.invalidComponent'; END IF; BEGIN
        INSERT INTO platform.tax_components(tenant_id, environment_id, component_id, jurisdiction_id, label)
          VALUES (t, e, part->>'componentId', part->>'jurisdictionId', btrim(part->>'label'))
          ON CONFLICT (tenant_id, environment_id, component_id) DO NOTHING;
      EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'tax.taxNameTaken'; END;
      SELECT * INTO STRICT held FROM platform.tax_components
        WHERE (tenant_id, environment_id, component_id) = (t, e, part->>'componentId');
      IF held.jurisdiction_id <> part->>'jurisdictionId' THEN RAISE EXCEPTION 'tax.componentJurisdiction'; END IF;
      IF held.label <> btrim(part->>'label') THEN
        RAISE EXCEPTION 'tax.secondName' USING DETAIL = held.label; END IF;
      INSERT INTO platform.tax_catalog_version_components(tenant_id, environment_id, code_id, version, component_id,
          rate_percent, recoverable_percent, self_assessed)
        VALUES (t, e, held_code.code_id, next_version, held.component_id, (part->>'ratePercent')::numeric,
          (part->>'recoverablePercent')::numeric, coalesce((part->>'ownedByUs')::boolean, false)); END LOOP;
    UPDATE platform.tax_catalog_codes SET latest_version = next_version
      WHERE (tenant_id, environment_id, code_id) = (t, e, held_code.code_id); END IF;
  RETURN jsonb_build_object('codeId', held_code.code_id, 'version', next_version); END $$;

-- 0296's text; it says which tax the company owes itself.
CREATE OR REPLACE FUNCTION platform.tax_read_codes(at date)
RETURNS TABLE (code_id uuid, code text, label text, version integer, effective_from date, components jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF at IS NULL OR NOT north_star_internal.tax_granted(NULL, 'northstar.tax:permission.tax_catalog_read', 'any') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT c.code_id, c.code, c.label, v.version, v.effective_from,
      coalesce((SELECT jsonb_agg(jsonb_build_object('componentId', k.component_id, 'jurisdictionId', x.jurisdiction_id,
          'ratePercent', k.rate_percent::text, 'recoverablePercent', k.recoverable_percent::text) || CASE WHEN k.self_assessed THEN '{"ownedByUs":true}'::jsonb ELSE '{}'::jsonb END ORDER BY k.component_id)
        FROM platform.tax_catalog_version_components k JOIN platform.tax_components x USING (tenant_id, environment_id, component_id)
        WHERE (k.tenant_id, k.environment_id, k.code_id, k.version) = (c.tenant_id, c.environment_id, c.code_id, v.version)),
        '[]'::jsonb)
    FROM platform.tax_catalog_codes c
    CROSS JOIN LATERAL (SELECT w.version, w.effective_from FROM platform.tax_catalog_versions w
      WHERE (w.tenant_id, w.environment_id, w.code_id) = (c.tenant_id, c.environment_id, c.code_id)
        AND w.effective_from <= at ORDER BY w.version DESC LIMIT 1) v
    WHERE c.tenant_id = t AND c.environment_id = e AND c.active
    ORDER BY c.code; END $$;

-- 0296's text; it says which tax the company owes itself.
CREATE OR REPLACE FUNCTION platform.tax_read_code(chosen uuid, at date)
RETURNS TABLE (code_id uuid, code text, label text, version integer, effective_from date, components jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  held platform.tax_catalog_codes; BEGIN
  IF NOT north_star_internal.tax_granted(NULL, 'northstar.tax:permission.tax_catalog_read', 'any') OR at IS NULL THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  SELECT * INTO held FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id, c.code_id) = (t, e, chosen);
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.codeUnavailable'; END IF;
  IF NOT held.active THEN RAISE EXCEPTION 'tax.codeInactive'; END IF;
  RETURN QUERY SELECT held.code_id, held.code, held.label, v.version, v.effective_from,
      coalesce((SELECT jsonb_agg(jsonb_build_object('componentId', k.component_id, 'jurisdictionId', x.jurisdiction_id,
          'ratePercent', k.rate_percent::text, 'recoverablePercent', k.recoverable_percent::text) || CASE WHEN k.self_assessed THEN '{"ownedByUs":true}'::jsonb ELSE '{}'::jsonb END ORDER BY k.component_id)
        FROM platform.tax_catalog_version_components k JOIN platform.tax_components x USING (tenant_id, environment_id, component_id)
        WHERE (k.tenant_id, k.environment_id, k.code_id, k.version) = (t, e, held.code_id, v.version)), '[]'::jsonb)
    FROM platform.tax_catalog_versions v
    WHERE (v.tenant_id, v.environment_id, v.code_id) = (t, e, held.code_id) AND v.effective_from <= at
    ORDER BY v.version DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.noVersionInForce'; END IF; END $$;

-- 0296's text; it says which tax the company owes itself.
CREATE OR REPLACE FUNCTION platform.tax_settings_read(company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF company IS NULL OR NOT north_star_internal.tax_granted(company, 'northstar.tax:permission.tax_catalog_read', 'company')
     OR NOT north_star_internal.tax_granted(company, 'northstar.tax:permission.registration_read', 'company') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object('companyId', company,
    'places', (SELECT coalesce(jsonb_agg(jsonb_build_object('placeId', p.jurisdiction_id, 'label', p.label)
        ORDER BY p.label, p.jurisdiction_id), '[]'::jsonb)
      FROM platform.tax_places p WHERE (p.tenant_id, p.environment_id) = (t, e)),
    'taxes', (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', k.component_id, 'label', k.label,
        'placeId', k.jurisdiction_id) ORDER BY k.label, k.component_id), '[]'::jsonb)
      FROM platform.tax_components k WHERE (k.tenant_id, k.environment_id) = (t, e)),
    'codes', (SELECT coalesce(jsonb_agg(jsonb_build_object('codeId', c.code_id, 'code', c.code, 'label', c.label,
        'active', c.active, 'versions', (SELECT coalesce(jsonb_agg(jsonb_build_object('version', v.version,
            'effectiveFrom', v.effective_from::text, 'until', ended.day::text,
            'counts', ended.day IS NULL OR ended.day > v.effective_from,
            'enteredAt', v.recorded_at, 'enteredBy', q.principal_id,
            'components', (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', k.component_id, 'label', x.label,
                'ratePercent', k.rate_percent::text, 'recoverablePercent', k.recoverable_percent::text) || CASE WHEN k.self_assessed THEN '{"ownedByUs":true}'::jsonb ELSE '{}'::jsonb END
                ORDER BY k.component_id), '[]'::jsonb)
              FROM platform.tax_catalog_version_components k
              JOIN platform.tax_components x USING (tenant_id, environment_id, component_id)
              WHERE (k.tenant_id, k.environment_id, k.code_id, k.version) = (t, e, c.code_id, v.version)))
            ORDER BY v.version DESC), '[]'::jsonb)
          FROM platform.tax_catalog_versions v
          JOIN platform.tax_catalog_receipts q USING (tenant_id, environment_id, receipt_id)
          CROSS JOIN LATERAL (SELECT min(w.effective_from) AS day FROM platform.tax_catalog_versions w
            WHERE (w.tenant_id, w.environment_id, w.code_id) = (t, e, c.code_id) AND w.version > v.version) ended
          WHERE (v.tenant_id, v.environment_id, v.code_id) = (t, e, c.code_id))) ORDER BY c.code), '[]'::jsonb)
      FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id) = (t, e)),
    'numbers', (SELECT coalesce(jsonb_agg(jsonb_build_object('registrationId', g.registration_id,
        'placeId', g.jurisdiction_id, 'registrationNumber', g.registration_number,
        'effectiveFrom', g.effective_from::text, 'effectiveTo', g.effective_to::text)
        ORDER BY g.jurisdiction_id, g.effective_from), '[]'::jsonb)
      FROM platform.tax_registrations g WHERE (g.tenant_id, g.environment_id, g.company_id) = (t, e, company)),
    -- The newest 200 changes; the versions above are complete.
    'history', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', h.recorded_at, 'by', h.principal_id,
        'action', h.action, 'details', h.details) ORDER BY h.recorded_at DESC, h.receipt_id), '[]'::jsonb)
      FROM (SELECT q.* FROM platform.tax_catalog_receipts q
        WHERE (q.tenant_id, q.environment_id) = (t, e)
          AND CASE WHEN q.action IN ('putCode', 'putPlace', 'nameTax', 'starter') THEN true
            WHEN q.details ? 'registrationId' THEN EXISTS (SELECT FROM platform.tax_registrations g
              WHERE (g.tenant_id, g.environment_id, g.company_id) = (t, e, company)
                AND g.registration_id = north_star_internal.tax_id(q.details->>'registrationId'))
            ELSE north_star_internal.tax_id(q.details->>'companyId') = company END
        ORDER BY q.recorded_at DESC, q.receipt_id LIMIT 200) h)); END $$;

-- 0296's text; a tax the company owes itself is reckoned, rounded and split as any other, and stands in no total of the paper.
CREATE OR REPLACE FUNCTION north_star_internal.tax_compute_document(company uuid, requested_direction text, requested_effect text,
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
      ORDER BY w.version DESC LIMIT 1) v;
  -- Every (line, component) of the version in force, with its exemption. A
  -- line exemption wins over a party exemption for the reason kept. The
  -- product is exact numeric: nothing is rounded per line.
  SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', r.line_id, 'componentId', r.component_id,
      'jurisdictionId', r.jurisdiction_id, 'rate', r.rate_percent::text, 'recoverable', r.recoverable_percent::text,
      'base', r.base::text, 'scope', r.scope, 'reason', r.reason,
      'unrounded', (CASE WHEN r.scope IS NULL THEN r.base * r.rate_percent * 0.01 ELSE 0 END)::text)
      || CASE WHEN r.self_assessed THEN '{"self":true}'::jsonb ELSE '{}'::jsonb END
      ORDER BY r.line_id, r.component_id), '[]'::jsonb) INTO parts
    FROM (SELECT (l->>'lineId')::uuid AS line_id, (l->>'base')::numeric AS base, k.component_id, j.jurisdiction_id,
        k.rate_percent, k.recoverable_percent, k.self_assessed, ex.scope, ex.reason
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
  -- The seller charges it, or the company owes it itself: on one paper one of the two, and never on a sale.
  IF requested_direction = 'output' AND jsonb_path_exists(parts, '$[*].self') THEN RAISE EXCEPTION 'tax.selfOnSale'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(parts) d GROUP BY d->>'componentId' HAVING count(d->'self') NOT IN (0, count(*))) THEN
    RAISE EXCEPTION 'tax.selfAndCharged'; END IF;
  -- The one rounding per component, over the unrounded line products; the
  -- recoverable share is rounded once too, over the same products, and is
  -- zero when the company holds no registration in the component's
  -- jurisdiction on the tax point (input tax only; output tax stores 0).
  SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', g.component_id, 'jurisdictionId', g.jurisdiction_id,
      'taxableBase', g.taxable::text, 'exemptBase', g.exempt::text, 'unrounded', g.unrounded::text,
      'tax', g.tax::text,
      'recoverable', (CASE WHEN requested_direction = 'input' AND reg.registration_id IS NOT NULL
        THEN round(g.recoverable_unrounded, doc_scale) ELSE round(0::numeric, doc_scale) END)::text,
      'registrationId', reg.registration_id) || CASE WHEN g.self THEN '{"self":true}'::jsonb ELSE '{}'::jsonb END ORDER BY g.component_id), '[]'::jsonb) INTO totals
    FROM (SELECT d->>'componentId' AS component_id, d->>'jurisdictionId' AS jurisdiction_id,
        coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0) AS taxable,
        coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0) AS exempt,
        sum((d->>'unrounded')::numeric) AS unrounded, bool_or(d ? 'self') AS self,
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
  SELECT coalesce(sum((c->>'tax')::numeric), 0) INTO tax_sum FROM jsonb_array_elements(totals) c WHERE NOT c ? 'self';
  RETURN jsonb_build_object('companyId', company, 'direction', requested_direction, 'effect', requested_effect,
    'currency', currency, 'taxPoint', point::text, 'taxPointSource', point_source, 'scale', doc_scale,
    'subtotal', sub::text, 'taxTotal', tax_sum::text, 'grandTotal', (sub + tax_sum)::text,
    'lines', line_rows, 'parts', parts, 'components', totals); END $$;

-- 0317's text; no supplier prints a tax the company owes itself.
CREATE OR REPLACE FUNCTION north_star_internal.tax_printed_figures(figures jsonb, printed text, limit_minor integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  doc_scale integer := (figures->>'scale')::integer; part text; typed text[]; amount numeric; named text[]; tax jsonb; ours numeric; claimed numeric;
  components jsonb := '[]'; one jsonb; stated jsonb := '{}'; said jsonb := '[]'; sum_tax numeric; split text[]; at integer; BEGIN
  IF printed IS NULL OR figures IS NULL THEN RETURN figures; END IF;
  IF figures->>'direction' IS DISTINCT FROM 'input' OR limit_minor IS NULL OR limit_minor < 0 THEN
    RAISE EXCEPTION 'tax.printedUnavailable'; END IF;
  -- A tax whose own name holds a comma or a semicolon is taken out whole first,
  -- the longest name before a shorter one, and put back once the text is apart.
  SELECT array_agg(k.label ORDER BY length(k.label) DESC, k.label) INTO split FROM jsonb_array_elements(figures->'components') c
    JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c->>'componentId') WHERE k.label ~ '[,;]';
  IF printed ~ '[\x01\x02]' THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
  FOR at IN 1 .. coalesce(cardinality(split), 0) LOOP
    printed := regexp_replace(printed, regexp_replace(regexp_replace(btrim(split[at]), '([^[:alnum:][:space:]])', '\\\1', 'g'), '[[:space:]]+', '[[:space:]]+', 'g'),
      E'\x01' || at || E'\x02', 'gi'); END LOOP;
  FOR part IN SELECT btrim(x, E' \t\r') FROM regexp_split_to_table(printed, E'[,;\n]') x LOOP
    CONTINUE WHEN part = '';
    typed := regexp_match(part, '^(.*[^[:space:]:=])[[:space:]:=]+([0-9]{1,15}([.][0-9]{1,6})?)$');
    IF typed IS NULL THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
    IF typed[1] ~ '^\x01[0-9]+\x02$' THEN typed[1] := split[btrim(typed[1], E'\x01\x02')::integer];
    ELSIF typed[1] ~ '[\x01\x02]' THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
    amount := typed[2]::numeric;
    IF amount <> round(amount, doc_scale) THEN RAISE EXCEPTION 'tax.printedUnreadable'; END IF;
    SELECT array_agg(k.component_id ORDER BY k.component_id) INTO named FROM jsonb_array_elements(figures->'components') c
      JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c->>'componentId')
      WHERE lower(regexp_replace(btrim(k.label), '[[:space:]]+', ' ', 'g')) = lower(regexp_replace(typed[1], '[[:space:]]+', ' ', 'g'))
        AND NOT c ? 'self';
    IF named IS NULL THEN RAISE EXCEPTION 'tax.printedUnknown: %', typed[1]; END IF;
    IF cardinality(named) > 1 THEN RAISE EXCEPTION 'tax.printedAmbiguous: %', typed[1]; END IF;
    IF stated ? named[1] THEN RAISE EXCEPTION 'tax.printedTwice: %', typed[1]; END IF;
    stated := stated || jsonb_build_object(named[1], round(amount, doc_scale)::text); END LOOP;
  IF stated = '{}' THEN RETURN figures; END IF;
  FOR tax IN SELECT c || jsonb_build_object('name', k.label) FROM jsonb_array_elements(figures->'components') WITH ORDINALITY x(c, n)
      JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, c->>'componentId') ORDER BY n LOOP
    one := tax - 'name';
    IF stated ? (tax->>'componentId') THEN
      amount := (stated->>(tax->>'componentId'))::numeric; ours := (tax->>'tax')::numeric;
      IF (tax->>'unrounded')::numeric = 0 AND amount <> 0 THEN RAISE EXCEPTION 'tax.printedNotBorne: %', tax->>'name'; END IF;
      IF abs(amount - ours) * power(10::numeric, doc_scale) > limit_minor THEN
        RAISE EXCEPTION 'tax.printedOverLimit: % % % %', amount, ours, round(limit_minor * power(10::numeric, -doc_scale), doc_scale), tax->>'name'; END IF;
      SELECT CASE WHEN tax->>'registrationId' IS NULL OR (tax->>'unrounded')::numeric = 0 THEN 0
          -- Our own figure typed again moves no cent.
          WHEN amount = ours THEN (tax->>'recoverable')::numeric
          ELSE amount * sum((p->>'unrounded')::numeric * (p->>'recoverable')::numeric) / (100 * (tax->>'unrounded')::numeric) END INTO claimed
        FROM jsonb_array_elements(figures->'parts') p WHERE p->>'componentId' = tax->>'componentId';
      one := one || jsonb_build_object('tax', amount::text, 'recoverable', round(claimed, doc_scale)::text, 'computed', ours::text);
      said := said || jsonb_build_array(jsonb_build_object('name', tax->'name', 'printed', amount::text, 'computed', ours::text)); END IF;
    components := components || jsonb_build_array(one); END LOOP;
  SELECT sum((c->>'tax')::numeric) INTO sum_tax FROM jsonb_array_elements(components) c WHERE NOT c ? 'self';
  RETURN figures || jsonb_build_object('components', components, 'printed', said, 'taxTotal', sum_tax::text,
    'grandTotal', ((figures->>'subtotal')::numeric + sum_tax)::text); END $$;

-- 0317's text; who owes the tax is kept with it.
CREATE OR REPLACE FUNCTION north_star_internal.tax_keep_evidence(figures jsonb, entity text, record uuid, invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  assessment uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.tax_require_writer();
  INSERT INTO platform.document_tax_assessments(tenant_id, environment_id, assessment_id, company_id, document_entity_id,
      record_id, invocation_id, direction, effect, currency_code, tax_point, tax_point_source, scale,
      subtotal, tax_total, grand_total, credited_assessment_id)
    VALUES (t, e, assessment, (figures->>'companyId')::uuid, entity, record, invocation, figures->>'direction', figures->>'effect',
      figures->>'currency', (figures->>'taxPoint')::date, figures->>'taxPointSource', (figures->>'scale')::integer, (figures->>'subtotal')::numeric,
      (figures->>'taxTotal')::numeric, (figures->>'grandTotal')::numeric, (figures->>'creditedAssessment')::uuid);
  INSERT INTO platform.document_tax_lines(tenant_id, environment_id, assessment_id, line_id, code_id, code_version, base, credited_line_id)
    SELECT t, e, assessment, (l->>'lineId')::uuid, (l->>'codeId')::uuid, (l->>'version')::integer, (l->>'base')::numeric, (l->>'creditedLine')::uuid
      FROM jsonb_array_elements(figures->'lines') l;
  INSERT INTO platform.document_tax_line_components(tenant_id, environment_id, assessment_id, line_id, component_id,
      rate_percent, recoverable_percent, unrounded, exemption_scope, exemption_reason, non_recoverable)
    SELECT t, e, assessment, (d->>'lineId')::uuid, d->>'componentId', (d->>'rate')::numeric,
        (d->>'recoverable')::numeric, (d->>'unrounded')::numeric, d->>'scope', d->>'reason', (d->>'nonRecoverable')::numeric
      FROM jsonb_array_elements(figures->'parts') d;
  INSERT INTO platform.document_tax_component_totals(tenant_id, environment_id, assessment_id, component_id,
      jurisdiction_id, taxable_base, exempt_base, unrounded, tax, recoverable, registration_id, computed_tax, self_assessed)
    SELECT t, e, assessment, c->>'componentId', c->>'jurisdictionId', (c->>'taxableBase')::numeric,
        (c->>'exemptBase')::numeric, (c->>'unrounded')::numeric, (c->>'tax')::numeric, (c->>'recoverable')::numeric,
        (c->>'registrationId')::uuid, (c->>'computed')::numeric, c ? 'self'
      FROM jsonb_array_elements(figures->'components') c;
  IF figures->>'direction' = 'input' AND EXISTS (
      SELECT FROM platform.document_tax_component_totals c
      LEFT JOIN platform.document_tax_line_components p USING (tenant_id, environment_id, assessment_id, component_id)
      WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, assessment)
      GROUP BY c.component_id, c.tax, c.recoverable
      HAVING count(p.non_recoverable) <> count(*) OR sum(p.non_recoverable) IS DISTINCT FROM c.tax - c.recoverable)
    THEN RAISE EXCEPTION 'tax.allocationMismatch'; END IF;
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

-- 0085's text; who owes the tax is kept with it.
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
      jurisdiction_id, taxable_base, exempt_base, unrounded, tax, recoverable, registration_id, self_assessed)
    SELECT t, e, assessment, c->>'componentId', c->>'jurisdictionId', (c->>'taxableBase')::numeric,
        (c->>'exemptBase')::numeric, (c->>'unrounded')::numeric, (c->>'tax')::numeric, (c->>'recoverable')::numeric,
        (c->>'registrationId')::uuid, c ? 'self'
      FROM jsonb_array_elements(figures->'components') c;
  IF requested_direction = 'input' AND EXISTS (
      SELECT FROM platform.document_tax_component_totals c
      LEFT JOIN platform.document_tax_line_components p USING (tenant_id, environment_id, assessment_id, component_id)
      WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, assessment)
      GROUP BY c.component_id, c.tax, c.recoverable
      HAVING count(p.non_recoverable) <> count(*) OR sum(p.non_recoverable) IS DISTINCT FROM c.tax - c.recoverable)
    THEN RAISE EXCEPTION 'tax.allocationMismatch'; END IF;
  RETURN north_star_internal.tax_assessment_json(t, e, assessment); END $$;

-- 0085's text; the same.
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
          'registrationId', c.registration_id) || CASE WHEN c.self_assessed THEN '{"self":true}'::jsonb ELSE '{}'::jsonb END ORDER BY c.component_id), '[]'::jsonb)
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

-- 0317's text; the same.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_assessed_tax(entity text, record uuid, company uuid, invocation uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object(
      'components', (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', c.component_id, 'tax', c.tax::text,
          'recoverable', c.recoverable::text) || CASE WHEN c.self_assessed THEN '{"self":true}'::jsonb ELSE '{}'::jsonb END ORDER BY c.component_id), '[]') FROM platform.document_tax_component_totals c
        WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)),
      'allocations', (SELECT coalesce(jsonb_agg(jsonb_build_object('lineId', p.line_id, 'componentId', p.component_id,
          'nonRecoverable', p.non_recoverable::text)), '[]') FROM platform.document_tax_line_components p
        WHERE (p.tenant_id, p.environment_id, p.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id)))
    FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id, a.company_id, a.invocation_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2, $3, $4)), '{"components":[]}') $$;

-- 0405's text; what the company owed itself is taken back in the shares of the bill, and stands in no total either.
CREATE OR REPLACE FUNCTION north_star_internal.tax_compute_credit(company uuid, credited_entity text, credited uuid, own uuid,
  currency text, document_date date, doc_scale integer, lines jsonb, own_direction text DEFAULT 'output')
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice platform.document_tax_assessments; line_rows jsonb := '[]'; parts jsonb := '[]'; totals jsonb := '[]';
  sub numeric; tax_sum numeric; over text; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND company IS NOT NULL AND credited IS NOT NULL AND own IS NOT NULL
      AND own_direction IN ('output', 'input') AND currency ~ '^[A-Z]{3}$' AND doc_scale BETWEEN 0 AND 6 AND document_date IS NOT NULL AND isfinite(document_date)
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
    IF (invoice.currency_code, invoice.scale, invoice.direction, invoice.effect) IS DISTINCT FROM (currency, doc_scale, own_direction, 'charge'::text)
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
        'nonRecoverable', CASE own_direction WHEN 'input' THEN round(0::numeric, doc_scale)::text END,
        'unrounded', (CASE WHEN p.exemption_scope IS NULL THEN (l->>'base')::numeric * p.rate_percent * 0.01 ELSE 0 END)::text)
        ORDER BY l->>'lineId', p.component_id), '[]') INTO parts
      FROM jsonb_array_elements(line_rows) l
      JOIN platform.document_tax_line_components p ON (p.tenant_id, p.environment_id, p.assessment_id, p.line_id)
        = (t, e, invoice.assessment_id, (l->>'creditedLine')::uuid);
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', g.component_id, 'jurisdictionId', k.jurisdiction_id,
        'taxableBase', g.taxable::text, 'exemptBase', g.exempt::text, 'unrounded', g.unrounded::text,
        'tax', given.tax::text, 'recoverable', (CASE own_direction WHEN 'input' THEN claimed.tax ELSE round(0::numeric, doc_scale) END)::text,
        'registrationId', k.registration_id,
        'left', (k.tax - before.tax)::text) || CASE own_direction WHEN 'output' THEN '{}'::jsonb ELSE jsonb_build_object(
          'overBill', before.unrounded + g.unrounded > k.unrounded) END
        || CASE WHEN k.self_assessed THEN '{"self":true}'::jsonb ELSE '{}'::jsonb END ORDER BY g.component_id), '[]') INTO totals
      FROM (SELECT d->>'componentId' AS component_id,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NULL), 0) AS taxable,
          coalesce(sum((d->>'base')::numeric) FILTER (WHERE d->>'scope' IS NOT NULL), 0) AS exempt,
          sum((d->>'unrounded')::numeric) AS unrounded,
          sum((d->>'unrounded')::numeric * (100 - (d->>'recoverable')::numeric) * 0.01) AS unclaimed
        FROM jsonb_array_elements(parts) d GROUP BY 1) g
      JOIN platform.document_tax_component_totals k ON (k.tenant_id, k.environment_id, k.assessment_id, k.component_id)
        = (t, e, invoice.assessment_id, g.component_id)
      -- What the credits that stand gave back of this tax: before the rounding, and in cents.
      CROSS JOIN LATERAL (SELECT coalesce(sum(b.unrounded), 0) AS unrounded, coalesce(sum(b.tax), 0) AS tax, coalesce(sum(b.recoverable), 0) AS recoverable
        FROM platform.document_tax_component_totals b JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
        WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id, b.component_id) = (t, e, invoice.assessment_id, g.component_id)
          AND a.record_id <> own AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
            WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))) before
      -- A supplier's credit that takes back the last of what was taxed takes
      -- exactly the rest, so a figure the bill printed goes back to the cent.
      CROSS JOIN LATERAL (SELECT CASE
          WHEN own_direction = 'input' AND before.unrounded + g.unrounded >= k.unrounded THEN k.tax - before.tax
          WHEN own_direction = 'input' AND round(before.unrounded + g.unrounded, doc_scale) > k.tax THEN k.tax - before.tax
          ELSE greatest(round(before.unrounded + g.unrounded, doc_scale) - before.tax, round(0::numeric, doc_scale)) END AS tax) given
      -- Of that, what the bill did not claim: each line's own part, rounded on all given back
      -- so far, and never more of either part than the bill has left; so all of it where the
      -- bill claimed nothing, for want of a number.
      CROSS JOIN LATERAL (SELECT g.unclaimed + coalesce((SELECT sum(p.unrounded * (100 - p.recoverable_percent) * 0.01)
          FROM platform.document_tax_line_components p JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
          WHERE (a.tenant_id, a.environment_id, a.credited_assessment_id, p.component_id) = (t, e, invoice.assessment_id, g.component_id)
            AND a.record_id <> own AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
              WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))), 0) AS exact) sofar
      CROSS JOIN LATERAL (SELECT given.tax - greatest(0, given.tax - (k.recoverable - before.recoverable), least(given.tax,
          k.tax - k.recoverable - (before.tax - before.recoverable),
          round(sofar.exact, doc_scale) - (before.tax - before.recoverable))) AS tax) claimed;
    -- And over the lines, to the cent, by 0317's own split. A cent can be left unclaimed though
    -- every line of this credit is claimed in full, where the bill's rounding left it: then no
    -- line weighs anything, and it is shared by the tax alone, as 0317 does without a number.
    IF own_direction = 'input' THEN
      parts := north_star_internal.tax_allocate_printed(jsonb_build_object('scale', doc_scale, 'direction', 'input', 'printed', '[]'::jsonb, 'parts', parts,
        'components', (SELECT coalesce(jsonb_agg(c || '{"computed":"-1"}' || CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(parts) p
              WHERE p->>'componentId' = c->>'componentId' AND (p->>'unrounded')::numeric * (100 - (p->>'recoverable')::numeric) > 0)
            THEN '{}'::jsonb ELSE '{"registrationId":null}' END), '[]') FROM jsonb_array_elements(totals) c)))->'parts'; END IF;
    SELECT 'taxOverBill: ' || n.label INTO over FROM jsonb_array_elements(totals) c
      JOIN platform.tax_components n ON (n.tenant_id, n.environment_id, n.component_id) = (t, e, c->>'componentId')
      WHERE (c->>'overBill')::boolean ORDER BY n.label LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'supplierCredit.%', over; END IF; END IF;
  SELECT coalesce(sum((c->>'tax')::numeric), 0) INTO tax_sum FROM jsonb_array_elements(totals) c WHERE NOT c ? 'self';
  RETURN jsonb_build_object('companyId', company, 'direction', own_direction, 'effect', 'credit', 'currency', currency,
    'taxPoint', coalesce(invoice.tax_point, document_date)::text,
    'taxPointSource', CASE WHEN invoice.assessment_id IS NULL THEN 'documentDate' ELSE 'creditedDocument' END,
    'creditedAssessment', invoice.assessment_id, 'scale', doc_scale,
    'subtotal', sub::text, 'taxTotal', tax_sum::text, 'grandTotal', (sub + tax_sum)::text,
    'lines', line_rows, 'parts', parts, 'components', totals); END $$;

-- 0375's text; a tax the company owes itself adds the side it owes, and the paper is owed without it.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_account_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; posting jsonb := item->'posting'; currency text := facts->>'currency';
  day date := north_star_internal.ledger_civil_date(facts->>'day'); period platform.ledger_companies; map_version bigint; minor smallint;
  subtotal numeric; tax numeric; total numeric; control text; disposition text; leg record; account uuid; candidates uuid[];
  payable boolean := item->>'direction' = 'payable';
  control_role text := CASE WHEN payable THEN 'northstar.ledger:role.payable' ELSE 'northstar.ledger:role.receivable' END;
  allocations jsonb := coalesce(facts->'allocations','[]'); legs jsonb := '[]'; plan jsonb; account_role text; between_leg record; moved jsonb; BEGIN
  SELECT * INTO period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company);
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  IF map_version IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF (item->>'scale')::int > minor OR (binding ? 'tax' AND (item->>'scale')::int <> minor) THEN
    RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
  IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
  IF day > north_star_internal.ledger_business_day(company,statement_timestamp()) THEN RAISE EXCEPTION 'openItemPost.forwardDate'; END IF;
  IF day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %',period.closed_through; END IF;
  IF day < period.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  control := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
  IF payable THEN control := CASE control WHEN 'D' THEN 'C' WHEN 'C' THEN 'D' END; END IF;
  IF control IS NULL OR (item->>'direction' IN ('payable','receivable')) IS NOT TRUE OR posting IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  -- This applies even before books start and for a zero-total document.
  IF payable AND EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
      WHERE l->>'role' IN ('northstar.ledger:role.inventory_asset','northstar.ledger:role.cost_of_sales')) THEN
    RAISE EXCEPTION 'openItemPost.directStockCounter'; END IF;
  -- ACCT-DOC-CORE: a stock line, in a company enrolled in stock accounting,
  -- takes no expense counter until stock claims have an issuer.
  -- Opt-in: a posting rule declaring neither the flag nor stock lines reads nothing here.
  IF posting#>'{counterRole}' ?| ARRAY['stockLineFieldId','stockLines'] THEN
    SELECT min(r.role_id) INTO account_role FROM jsonb_array_elements(facts->'lines') l
      JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE r.role_class = 'expense' AND north_star_internal.open_item_stock_line(company,l);
    IF account_role IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.stockLineExpense: %',account_role; END IF; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE NOT EXISTS (SELECT FROM platform.ledger_core_roles r
      WHERE r.role_id=l->>'role' AND (r.control_subledger_id IS NULL OR (r.role_id='northstar.ledger:role.supplier_prepayments' AND binding#>>'{item,direction}'='payable'))
        AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')
        AND posting#>'{counterRole,allowedRoleIds}' ? r.role_id)) THEN RAISE EXCEPTION 'openItemPost.lineRoleInvalid'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l->>'base' IS NULL OR (l->>'base')::numeric < 0) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  SELECT coalesce(sum((c->>'tax')::numeric),0) INTO tax FROM jsonb_array_elements(components) c WHERE NOT c ? 'self';
  IF subtotal IS NULL THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  IF payable THEN
    -- An absent allocation on historical input evidence is unknown, including a fully recoverable line.
    IF EXISTS (SELECT FROM jsonb_array_elements(allocations) p WHERE p->>'nonRecoverable' IS NULL) THEN
      RAISE EXCEPTION 'openItemPost.allocationMissing'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(components) c FULL JOIN
        (SELECT p->>'componentId' AS component_id, sum((p->>'nonRecoverable')::numeric) AS cost
         FROM jsonb_array_elements(allocations) p GROUP BY 1) allocated ON allocated.component_id=c->>'componentId'
        WHERE allocated.cost IS DISTINCT FROM (c->>'tax')::numeric - (c->>'recoverable')::numeric) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  total := subtotal + tax;
  disposition := CASE WHEN period.books_start IS NULL THEN 'booksNotStarted' WHEN total=0 THEN 'zeroTotal' ELSE 'posted' END;
  IF disposition='posted' THEN
    FOR leg IN SELECT * FROM (
      SELECT l->>'role' AS role_id,NULL::text AS qualifier,(l->>'account')::uuid AS said,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l LEFT JOIN
          (SELECT p->>'lineId' AS line_id, sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(allocations) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        GROUP BY 1,3
      UNION ALL SELECT CASE WHEN payable THEN 'northstar.ledger:role.tax_recoverable' ELSE 'northstar.ledger:role.tax_payable' END,
        c->>'componentId',NULL, (CASE WHEN payable THEN c->>'recoverable' ELSE c->>'tax' END)::numeric FROM jsonb_array_elements(components) c
      UNION ALL SELECT 'northstar.ledger:role.tax_payable',c->>'componentId',NULL,(c->>'tax')::numeric FROM jsonb_array_elements(components) c WHERE payable AND c ? 'self'
      UNION ALL SELECT control_role,NULL,NULL,total
    ) amounts WHERE amounts.amount>0 ORDER BY role_id,qualifier,(SELECT x.account_code FROM platform.ledger_accounts x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,company,amounts.said)) LOOP
      account := CASE WHEN leg.said IS NOT NULL THEN leg.said WHEN leg.role_id='northstar.ledger:role.cash' AND leg.qualifier IS NULL
        THEN north_star_internal.open_item_chosen_cash(item_id) END;
      IF account IS NULL THEN
        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
            AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
            AND (b.currency_code=currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1; END IF;
      IF account IS NULL AND leg.qualifier IS NULL THEN
        SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active
            -- CURRENCY-1: a bank account in another currency is no choice for this paper.
            AND north_star_internal.currency_fits(a, period.home_currency, currency);
        IF cardinality(candidates)>1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF;
        account := candidates[1];
        -- None is in the currency of this paper: a person says which of the others, and what the bank shows.
        IF account IS NULL AND leg.role_id='northstar.ledger:role.cash' AND EXISTS (SELECT FROM platform.ledger_accounts a
            WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active
              AND coalesce(a.takes_currency,period.home_currency)=period.home_currency) THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',leg.role_id; END IF; END IF;
      IF account IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: % %',leg.role_id,coalesce(leg.qualifier,''); END IF;
      IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.kind_role_id)=
          (t,e,company,account,leg.role_id) AND a.active) THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
      -- CURRENCY-1: an account in the money of the books. The paper meets the account in between, and
      -- what the bank shows is a second entry (0451).
      IF leg.role_id='northstar.ledger:role.cash' AND leg.qualifier IS NULL AND NOT north_star_internal.currency_fits(
          (SELECT a FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,account)),period.home_currency,currency) THEN
        SELECT * INTO between_leg FROM north_star_internal.currency_cash_between(company,item_id,account,currency);
        moved := jsonb_build_object('accountId',account,'amount',between_leg.moved::text,'currency',between_leg.home);
        account := between_leg.between_id; leg.role_id := 'northstar.ledger:role.currency_clearing'; END IF;
      legs := legs || jsonb_build_array(jsonb_build_object('accountId',account,'roleId',leg.role_id,'qualifier',leg.qualifier,
        'amount',north_star_internal.ledger_minor_units(leg.amount,minor)::text,'side',CASE WHEN leg.role_id=control_role OR payable AND leg.role_id='northstar.ledger:role.tax_payable' THEN control
          WHEN control='D' THEN 'C' ELSE 'D' END)); END LOOP; END IF;
  plan := jsonb_build_object('tenant',t,'environment',e,'company',company,'entity',item->>'entityId','recordId',item_id,
    'currency',currency,'date',day,'mapVersion',map_version,'disposition',disposition,'legs',legs,'total',total::text)
    || CASE WHEN moved IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('moved',moved) END;
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0405's text; the side a company owes itself stands beside the arrivals like the tax it claims.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_claim_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  claims jsonb:=north_star_internal.bill_tax_claims(facts->'billClaims',facts->'allocations',facts->>'currency'); saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb;
  taxes jsonb; unclaimed bigint; difference jsonb; BEGIN
  IF claims IS NULL THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  IF (components<>'[]'::jsonb AND NOT binding ? 'tax')
     OR (SELECT array_agg(l->>'lineId' ORDER BY l->>'lineId') FROM jsonb_array_elements(saved->'lines') l)
        IS DISTINCT FROM (SELECT array_agg(c->>'lineId' ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c) THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF;
  SELECT sum((c->>'taxMinor')::bigint) INTO unclaimed FROM jsonb_array_elements(claims) c;
  -- Price each claimed line under its stored clearing account's own role, not
  -- an expense role: the counter plan then checks dates, scale, books and the
  -- payable exactly as for any bill, and its counter legs are replaced below.
  SELECT coalesce(jsonb_agg(DISTINCT to_jsonb(a.kind_role_id)),'[]') INTO roles
    FROM jsonb_array_elements(claims) x JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(x->>'clearingAccountId')::uuid);
  plan:=north_star_internal.open_item_post_counter_plan(
    jsonb_set(jsonb_set(binding,'{item,posting,counterRole}',
      (binding#>'{item,posting,counterRole}')-'stockLines'-'stockLineFieldId'),
      '{item,posting,counterRole,allowedRoleIds}',
      coalesce(binding#>'{item,posting,counterRole,allowedRoleIds}','[]') || roles),company,item_id,
    saved || jsonb_build_object('lines',(SELECT jsonb_agg(l || jsonb_build_object('role',a.kind_role_id) ORDER BY l->>'lineId')
      FROM jsonb_array_elements(saved->'lines') l
      JOIN jsonb_array_elements(claims) x ON x->>'lineId'=l->>'lineId'
      JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(x->>'clearingAccountId')::uuid))),
    components);
  -- No journal, no clearing: the stock guard decides as before.
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE (l->>'roleId',l->>'side') IN (('northstar.ledger:role.tax_recoverable','D'),('northstar.ledger:role.tax_payable','C'));
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,
      'amount',c.amount::text,'side','D') ORDER BY a.account_id) INTO clearing
    FROM (SELECT (x->>'clearingAccountId')::uuid AS account_id,sum((x->>'clearingMinor')::bigint) AS amount
          FROM jsonb_array_elements(claims) x GROUP BY 1) c
    JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  difference:=north_star_internal.bill_price_plan(company,north_star_internal.ledger_civil_date(facts->>'day'),facts->>'currency',claims);
  IF control->>'side' IS DISTINCT FROM 'C'
     OR jsonb_array_length(coalesce(clearing,'[]')) IS DISTINCT FROM
        (SELECT count(DISTINCT x->>'clearingAccountId')::int FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((x->>'clearingMinor')::bigint) FROM jsonb_array_elements(claims) x)
       + coalesce((difference->>'amount')::bigint,0)
       + (SELECT coalesce(sum(CASE l->>'side' WHEN 'D' THEN (l->>'amount')::bigint ELSE -(l->>'amount')::bigint END),0) FROM jsonb_array_elements(taxes) l)
     OR 0 IS DISTINCT FROM (SELECT sum(CASE l->>'side' WHEN 'D' THEN (l->>'amount')::bigint ELSE -(l->>'amount')::bigint END) FROM jsonb_array_elements(plan->'legs') l) THEN
    RAISE EXCEPTION 'billClaim.exactCostRequired'; END IF;
  clearing:=clearing || taxes || coalesce(difference->'legs','[]');
  IF unclaimed IS NOT NULL AND difference IS NOT NULL THEN
    difference:=difference || jsonb_build_object('lines',(SELECT jsonb_agg(l || CASE WHEN x ? 'taxMinor' THEN jsonb_build_object('tax',x->'taxMinor')
        ELSE '{}'::jsonb END ORDER BY n) FROM jsonb_array_elements(difference->'lines') WITH ORDINALITY y(l,n)
      JOIN jsonb_array_elements(claims) x ON x->>'lineId'=l->>'lineId')); END IF;
  -- The approver confirms the claims through the digest only. The runtime's
  -- review shows the ledger legs, never the receipts, splits or balances; the
  -- post settles from its own locked facts.
  plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control))
    || CASE WHEN difference IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('priceDifference',difference-'legs') END
    || CASE WHEN unclaimed IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('taxInCost',unclaimed::text) END;
  RETURN plan || jsonb_build_object('postingDigest',
    encode(sha256(convert_to((plan || jsonb_build_object('claims',claims))::text,'UTF8')),'hex')); END $$;

-- 0405's text; both sides of a tax the company owed itself go back to the accounts of the bill.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_credit_plan(binding jsonb,company uuid,item_id uuid,facts jsonb,components jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  goods jsonb:=facts->'returnedGoods'; plan jsonb; control jsonb; clearing jsonb; lines jsonb; over jsonb; total bigint; difference bigint; minor smallint; taxes jsonb; booked jsonb := '[]'; tax_leg jsonb; kept uuid[]; retired text; apart jsonb;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; BEGIN
  IF NOT (binding->'item') ? 'returned' THEN
    RETURN north_star_internal.open_item_post_base_plan(binding,company,item_id,facts,components); END IF;
  -- A release without tax on this credit (one before tax was turned on, put
  -- back) would give back the price and keep the tax: refused, never in silence.
  IF NOT binding ? 'tax' AND (components IS DISTINCT FROM '[]'::jsonb OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=
        (t,e,north_star_internal.tax_live_assessment(company,l->>'billEntity',(l->>'billId')::uuid)) WHERE a.tax_total>0 OR north_star_internal.tax_owed_by_us(a.assessment_id))) THEN
    RAISE EXCEPTION 'supplierCredit.taxed'; END IF;
  IF goods IS NULL OR goods->>'returnId' IS NULL OR goods->'lines'='[]'::jsonb THEN RAISE EXCEPTION 'supplierCredit.returnMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'document' IS DISTINCT FROM goods->>'returnId') THEN
    RAISE EXCEPTION 'supplierCredit.lineOfAnotherReturn'; END IF;
  -- A company without stock in its books: nothing ever waits there, billed or not.
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies s WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company)) THEN
    RAISE EXCEPTION 'supplierCredit.stockNotInBooks'; END IF;
  -- Not billed when they went back, or sent back before stock was in the books.
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE NOT l ? 'movementId') THEN RAISE EXCEPTION 'supplierCredit.nothingWaits'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l GROUP BY l->>'movementId' HAVING count(*)>1) THEN
    RAISE EXCEPTION 'supplierCredit.lineTwice'; END IF;
  IF goods->>'supplier' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'supplier' IS DISTINCT FROM goods->>'supplier') THEN
    RAISE EXCEPTION 'supplierCredit.supplierDiffers'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE l->>'currency' IS DISTINCT FROM facts->>'currency') THEN
    RAISE EXCEPTION 'supplierCredit.currencyDiffers'; END IF;
  IF facts->>'day' IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE (facts->>'day')::date<(l->>'day')::date) THEN
    RAISE EXCEPTION 'supplierCredit.beforeReturn'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'quantity')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.quantityMissing'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(goods->'lines') l WHERE coalesce((l->>'credited')::numeric,0)<=0) THEN
    RAISE EXCEPTION 'supplierCredit.amountMissing'; END IF;
  SELECT l INTO over FROM jsonb_array_elements(goods->'lines') l
    WHERE (l->>'quantity')::numeric>(l->>'sentBack')::numeric-(l->>'usedUnits')::numeric ORDER BY l->>'lineId' LIMIT 1;
  IF over IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.moreThanReturned: % %',
    trim_scale((over->>'sentBack')::numeric-(over->>'usedUnits')::numeric),trim_scale((over->>'quantity')::numeric); END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code=facts->>'currency';
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  -- A difference needs its account: without one the credit is refused, even where
  -- this one happens to have none, so a company sets it up once.
  IF NOT EXISTS (SELECT FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,variance) AND a.active) THEN
    RAISE EXCEPTION 'supplierCredit.accountMissing'; END IF;
  SELECT jsonb_agg(l||jsonb_build_object('creditedMinor',north_star_internal.ledger_minor_units((l->>'credited')::numeric
        +coalesce((SELECT sum((a->>'nonRecoverable')::numeric) FROM jsonb_array_elements(facts->'allocations') a WHERE a->>'lineId'=l->>'lineId'),0),minor)::text,
      'clearingMinor',north_star_internal.stock_live_part((l->>'sentBack')::numeric,(l->>'dueMinor')::numeric,
        (l->>'usedUnits')::numeric,(l->>'usedMinor')::numeric,(l->>'quantity')::numeric)::text) ORDER BY l->>'lineId') INTO lines
    FROM jsonb_array_elements(goods->'lines') l;
  -- The plan of any credit checks dates, books, scale and the payable; its one
  -- counter leg is replaced by what the goods wait at, and what is between.
  plan:=north_star_internal.open_item_post_base_plan(binding,company,item_id,facts-'returnedGoods',components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RAISE EXCEPTION 'supplierCredit.notInBooks'; END IF;
  SELECT l INTO STRICT control FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'='northstar.ledger:role.payable';
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,'amount',c.amount::text,'side','C') ORDER BY a.account_id)
      FILTER (WHERE c.amount>0),sum(c.amount) INTO clearing,total
    FROM (SELECT (l->>'accountId')::uuid AS account_id,sum((l->>'clearingMinor')::bigint) AS amount FROM jsonb_array_elements(lines) l GROUP BY 1) c
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF total IS DISTINCT FROM (SELECT sum((l->>'clearingMinor')::bigint) FROM jsonb_array_elements(lines) l) THEN
    RAISE EXCEPTION 'supplierCredit.accountInactive'; END IF;
  SELECT coalesce(jsonb_agg(l),'[]') INTO taxes FROM jsonb_array_elements(plan->'legs') l
    WHERE (l->>'roleId',l->>'side') IN (('northstar.ledger:role.tax_recoverable','C'),('northstar.ledger:role.tax_payable','D'));
  IF control->>'side' IS DISTINCT FROM 'D'
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l)
       + (SELECT coalesce(sum(CASE l->>'side' WHEN 'C' THEN (l->>'amount')::bigint ELSE -(l->>'amount')::bigint END),0) FROM jsonb_array_elements(taxes) l)
     OR (SELECT count(*) FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance)<>1
     OR jsonb_array_length(plan->'legs')<>2+jsonb_array_length(taxes) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  difference:=total-(SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l);
  -- By what the goods were marked with when they came in; without any mark the one line there always was.
  IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE north_star_internal.stock_mark(company,(l->>'movementId')::uuid) IS NOT NULL) THEN
    SELECT coalesce(jsonb_agg(v||jsonb_build_object('amount',abs(d.net)::text,'side',CASE WHEN d.net>0 THEN 'D' ELSE 'C' END)
          ||CASE WHEN d.own IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('dimensions',d.own) END ORDER BY d.own::text COLLATE "C" NULLS FIRST),'[]') INTO apart
      FROM (SELECT north_star_internal.stock_mark(company,(l->>'movementId')::uuid) AS own,sum((l->>'clearingMinor')::bigint-(l->>'creditedMinor')::bigint) AS net
          FROM jsonb_array_elements(lines) l GROUP BY 1) d CROSS JOIN jsonb_array_elements(plan->'legs') v WHERE d.net<>0 AND v->>'roleId'=variance; END IF;
  -- Each tax goes back to the account the bill booked it on, whatever account is
  -- chosen for it today (as 0297 does for a customer's credit).
  FOR tax_leg IN SELECT l FROM jsonb_array_elements(taxes) l LOOP
    SELECT array_agg(DISTINCT l.account_id),min(a.account_code||' '||a.label) FILTER (WHERE NOT a.active) INTO kept,retired
      FROM (SELECT DISTINCT g->>'billEntity' AS entity,(g->>'billId')::uuid AS record FROM jsonb_array_elements(goods->'lines') g) b
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code,x.entry_kind)=
        (t,e,company,b.entity,b.record,'openItem.issue','posting')
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id,l.role_id,l.qualifier,l.side)=
        (t,e,x.entry_id,tax_leg->>'roleId',tax_leg->>'qualifier',CASE tax_leg->>'side' WHEN 'C' THEN 'D' ELSE 'C' END)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,l.account_id);
    IF coalesce(cardinality(kept),0)<>1 THEN RAISE EXCEPTION 'supplierCredit.taxAccount'; END IF;
    IF retired IS NOT NULL THEN RAISE EXCEPTION 'supplierCredit.taxAccountRetired: %',retired; END IF;
    booked:=booked||jsonb_build_array(tax_leg||jsonb_build_object('accountId',kept[1])); END LOOP;
  plan:=(plan-'postingDigest')||jsonb_build_object('returnedGoods',goods||jsonb_build_object('lines',lines,'differenceMinor',difference::text),
    'legs',jsonb_build_array(control)||coalesce(clearing,'[]')||booked||CASE WHEN apart IS NOT NULL THEN apart WHEN difference=0 THEN '[]'::jsonb ELSE (
      SELECT jsonb_build_array(l||jsonb_build_object('amount',abs(difference)::text,'side',CASE WHEN difference>0 THEN 'D' ELSE 'C' END))
        FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance) END);
  RETURN plan||jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0375's text; the same for a credit of any other paper.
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
      =(t,e,north_star_internal.tax_live_assessment(company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid)) AND (a.tax_total > 0 OR north_star_internal.tax_owed_by_us(a.assessment_id))) THEN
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
  SELECT sum((l->>'taken')::numeric) + (SELECT coalesce(sum((c->>'tax')::numeric), 0) FROM jsonb_array_elements(components) c WHERE NOT c ? 'self')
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
    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) AND NOT a.active
      AND (l.role_id IN ('northstar.ledger:role.receivable','northstar.ledger:role.tax_payable',
          'northstar.ledger:role.payable','northstar.ledger:role.tax_recoverable')
        OR l.role_id IN (SELECT c->>'role' FROM jsonb_array_elements(facts->'lines') c WHERE coalesce(c->>'account', l.account_id::text) = l.account_id::text)) ORDER BY a.account_code LIMIT 1;
  IF retired IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.creditAccountRetired: %', retired; END IF;
  -- The credit's own rule names one account, whatever the invoice's lines chose. What
  -- it may lower is exactly what its lines are proven to have been booked on.
  plan := north_star_internal.open_item_post_scheduled_plan(CASE WHEN entry IS NULL THEN binding
      ELSE jsonb_set(binding, '{item,posting,counterRole,allowedRoleIds}',
        (SELECT jsonb_agg(DISTINCT c->'role') FROM jsonb_array_elements(facts->'lines') c)) END,
    company, item_id, facts - 'creditedInvoice', components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF entry IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
  -- One leg for each kind of account the credited lines were booked on, and a tax
  -- by its own qualifier: each goes back to the one account the entry has for it.
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    SELECT array_agg(DISTINCT l.account_id) INTO booked FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id,l.role_id)=(t,e,entry,leg->>'roleId')
        AND l.qualifier IS NOT DISTINCT FROM leg->>'qualifier' AND l.side <> leg->>'side'
        AND (l.account_id = (leg->>'accountId')::uuid OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') c
          WHERE c->>'role' = leg->>'roleId' AND c ? 'account'));
    IF coalesce(cardinality(booked), 0) <> 1 THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
    legs := legs || jsonb_build_array(leg || jsonb_build_object('accountId', booked[1])); END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs', legs, 'creditedInvoice', invoice->'recordId',
    'otherCredits', invoice->'otherCredits');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- 0405's text; the paper is owed without what the company owes itself.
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
      again := north_star_internal.tax_compute_credit(company,coalesce(credit->>'entity',item#>>'{credits,invoice,entityId}'),(credit->>'invoice')::uuid,item_id,
        facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(item->>'scale')::int,credit->'lines',tax->>'direction')->'components';
      IF assessment.credited_assessment_id IS DISTINCT FROM north_star_internal.tax_live_assessment(company,coalesce(credit->>'entity',item#>>'{credits,invoice,entityId}'),(credit->>'invoice')::uuid)
         OR (assessment.credited_assessment_id IS NOT NULL AND EXISTS (SELECT FROM jsonb_array_elements(credit->'lines') l FULL JOIN
          (SELECT * FROM platform.document_tax_lines d WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) d
            ON d.line_id=(l->>'lineId')::uuid
          WHERE (d.credited_line_id,d.base) IS DISTINCT FROM ((l->>'creditedLine')::uuid,(l->>'base')::numeric)))
         OR (SELECT coalesce(jsonb_object_agg(c->>'componentId',ARRAY[trim_scale((c->>'tax')::numeric),trim_scale((c->>'recoverable')::numeric)]),'{}') FROM jsonb_array_elements(again) c)
           IS DISTINCT FROM (SELECT coalesce(jsonb_object_agg(c.component_id,ARRAY[trim_scale(c.tax),trim_scale(c.recoverable)]),'{}') FROM platform.document_tax_component_totals c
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
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope='line') assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF NOT tax ? 'fromInvoice' THEN PERFORM north_star_internal.tax_require_proofs(assessment,item,storage,facts->'lines'); END IF;
    IF assessment.direction='input' THEN
      -- Enumerate the frozen code version's components so even a missing zero-cost row refuses.
      SELECT facts || jsonb_build_object('allocations',coalesce(jsonb_agg(jsonb_build_object('lineId',d.line_id,
          'componentId',k.component_id,'nonRecoverable',p.non_recoverable::text)), '[]'))
        INTO facts FROM platform.document_tax_lines d JOIN platform.tax_catalog_version_components k
          ON (k.tenant_id,k.environment_id,k.code_id,k.version)=(d.tenant_id,d.environment_id,d.code_id,d.code_version)
        LEFT JOIN platform.document_tax_line_components p
          ON (p.tenant_id,p.environment_id,p.assessment_id,p.line_id,p.component_id)=(d.tenant_id,d.environment_id,d.assessment_id,d.line_id,k.component_id)
        WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text)
        || CASE WHEN c.self_assessed THEN '{"self":true}'::jsonb ELSE '{}'::jsonb END ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax) FILTER (WHERE NOT c.self_assessed),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.tax_plan_with_proofs(
    north_star_internal.open_item_post_plan(binding,company,item_id,facts,components),binding,storage,item_id,company,facts);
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

-- 0405's text; a tax the company owes itself is one too.
CREATE OR REPLACE FUNCTION north_star_internal.stock_bills_taxed(c uuid,receipt uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bill_clearing_settlements s JOIN platform.bill_clearing_claims h USING (tenant_id,environment_id,company_id,claim_id)
      JOIN platform.document_tax_assessments a ON (a.tenant_id,a.environment_id,a.assessment_id)=(h.tenant_id,h.environment_id,
        north_star_internal.tax_live_assessment(h.company_id,h.entity_id,h.record_id))
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,receipt)
      AND h.reason_code='openItem.issue' AND s.reversal_of IS NULL AND (a.tax_total<>0 OR north_star_internal.tax_owed_by_us(a.assessment_id)))
$$;

-- 0297's text; what the company owes itself stands on no paper.
CREATE OR REPLACE FUNCTION platform.document_tax_printed(released uuid, read_id text, record uuid) RETURNS jsonb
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
      WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (t, e, a.assessment_id) AND NOT c.self_assessed)); END $$;

-- 0318's text; a tax the company owes itself is on both sides of the tie and a figure of its own (`owed`), never tax on sales.
CREATE OR REPLACE FUNCTION platform.tax_report_page(company uuid, released uuid, pinned_fence bigint, epoch text,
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
  ), bought AS MATERIALIZED (
    -- The entries of what was bought: tax to pay in one of them is owed by the company itself.
    SELECT DISTINCT entry_id FROM assessed WHERE direction='input' AND entry_id IS NOT NULL
  ), stored AS MATERIALIZED (
    SELECT d.*,1::bigint AS n,k.component_id AS tax_id,sides.collects,
      d.sign*power(10::numeric,d.minor_unit)*CASE WHEN sides.collects THEN k.tax ELSE k.recoverable END AS booked_tax,
      CASE WHEN d.direction='output' THEN d.sign*power(10::numeric,d.minor_unit)*k.taxable_base ELSE 0 END AS base,
      d.sign*power(10::numeric,d.minor_unit)*(k.tax-k.recoverable) AS unclaimed
      FROM assessed d JOIN platform.document_tax_component_totals k ON (k.tenant_id,k.environment_id,k.assessment_id)=(t,e,d.assessment_id)
      -- What the company owes itself was booked twice: owed, and the claimed share.
      CROSS JOIN LATERAL (SELECT d.direction='output' AS collects UNION ALL SELECT true WHERE k.self_assessed) sides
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
      coalesce(b.collects,s.collects) AND (coalesce(s.direction='input',false) OR coalesce(b.entry_id IN (SELECT entry_id FROM bought),false)) AS owed,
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
    SELECT currency_code,tax_id,sum(taxed) AS taxed,sum(collected) AS collected,sum(owed) AS owed,sum(claimed) AS claimed,sum(unclaimed) AS unclaimed,sum(by_hand) AS by_hand FROM (
      SELECT currency_code,tax_id,CASE WHEN collects THEN base ELSE 0 END AS taxed,0 AS collected,0 AS owed,0 AS claimed,
        CASE WHEN collects THEN 0 ELSE unclaimed END AS unclaimed,0 AS by_hand FROM stored WHERE entry_id IS NOT NULL
      UNION ALL SELECT currency_code,tax_id,0,CASE WHEN collects AND b.entry_id IS NULL THEN amount ELSE 0 END,
        CASE WHEN collects AND b.entry_id IS NOT NULL THEN amount ELSE 0 END,CASE WHEN collects THEN 0 ELSE amount END,0,0
        FROM lines LEFT JOIN bought b USING (entry_id) WHERE origin='bills'
      UNION ALL SELECT currency_code,tax_id,0,0,0,0,0,CASE WHEN collects THEN -amount ELSE amount END FROM lines WHERE by_hand) f GROUP BY 1,2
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
      UNION ALL SELECT 'collected',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin='bills' AND collects AND entry_id NOT IN (SELECT entry_id FROM bought)
      UNION ALL SELECT 'owed',currency_code,tax_id,NULL,entry_number,day,source_type_id,record_id,reason_code,origin,amount FROM lines WHERE origin='bills' AND collects AND entry_id IN (SELECT entry_id FROM bought)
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
        'taxed',trim_scale(x.taxed)::text,'untaxed',trim_scale(coalesce(n.net,0)-x.taxed)::text,'collected',x.collected::text,'owed',x.owed::text,'claimed',x.claimed::text,
        'difference',(x.collected+x.owed-x.claimed)::text,'unclaimed',trim_scale(x.unclaimed)::text,'claimedByHand',x.by_hand::text)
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
        'void',coalesce(l.reason_code='openItem.void',false),'tax',l.tax_id,'label',c.label,'account',a.account_code,'collects',l.collects,'owed',l.owed,'stored',trim_scale(l.stored)::text,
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
-- ---- Returns that were filed ------------------------------------------------
CREATE TABLE platform.tax_returns (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, return_id uuid NOT NULL,
  company_id uuid NOT NULL,
  -- The tax office is a place of the company's own list.
  jurisdiction_id text NOT NULL,
  office text NOT NULL CHECK (length(btrim(office)) BETWEEN 1 AND 120),
  form_id text NOT NULL CHECK (length(form_id) BETWEEN 1 AND 200),
  form_label text NOT NULL CHECK (length(btrim(form_label)) BETWEEN 1 AND 240),
  since date NOT NULL CHECK (isfinite(since)), through date NOT NULL CHECK (isfinite(through)),
  currency_code text NOT NULL REFERENCES platform.ledger_currencies (currency_code),
  -- The boxes with their names and amounts, as they were; and how the form was made.
  boxes jsonb NOT NULL CHECK (jsonb_typeof(boxes) = 'array' AND jsonb_array_length(boxes) BETWEEN 1 AND 60),
  form jsonb NOT NULL CHECK (jsonb_typeof(form) = 'object'),
  owed_box text NOT NULL,
  owed_minor bigint NOT NULL,
  rows_digest text NOT NULL CHECK (rows_digest ~ '^[0-9a-f]{64}$'),
  entry_day date NOT NULL CHECK (isfinite(entry_day)),
  -- None where the return holds no tax to move.
  entry_id uuid,
  filed_by uuid NOT NULL, filed_at timestamptz NOT NULL DEFAULT clock_timestamp(), filed_request uuid NOT NULL,
  undone_by uuid, undone_at timestamptz, undone_request uuid, undone_entry_id uuid,
  PRIMARY KEY (tenant_id, environment_id, return_id),
  UNIQUE (tenant_id, environment_id, filed_request),
  CONSTRAINT tax_returns_days CHECK (through >= since AND entry_day >= through),
  CONSTRAINT tax_returns_undone CHECK ((undone_at IS NULL) = (undone_by IS NULL) AND (undone_at IS NULL) = (undone_request IS NULL)
    AND (undone_entry_id IS NOT NULL) = (undone_at IS NOT NULL AND entry_id IS NOT NULL)),
  -- A day of one office stands in one return at most.
  CONSTRAINT tax_returns_once EXCLUDE USING gist (tenant_id WITH =, environment_id WITH =, company_id WITH =, jurisdiction_id WITH =,
    daterange(since, through, '[]') WITH &&) WHERE (undone_at IS NULL),
  FOREIGN KEY (tenant_id, environment_id, company_id) REFERENCES platform.ledger_companies,
  FOREIGN KEY (tenant_id, environment_id, jurisdiction_id) REFERENCES platform.tax_places (tenant_id, environment_id, jurisdiction_id),
  FOREIGN KEY (tenant_id, environment_id, entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id),
  FOREIGN KEY (tenant_id, environment_id, undone_entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id)
);
CREATE INDEX tax_returns_entry ON platform.tax_returns (tenant_id, environment_id, entry_id) WHERE entry_id IS NOT NULL;
CREATE UNIQUE INDEX tax_returns_undone_request ON platform.tax_returns (tenant_id, environment_id, undone_request) WHERE undone_request IS NOT NULL;
-- Every entry a return holds. `late`: its day is in the days of an earlier one.
CREATE TABLE platform.tax_return_entries (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, return_id uuid NOT NULL,
  company_id uuid NOT NULL, jurisdiction_id text NOT NULL, entry_id uuid NOT NULL,
  late boolean NOT NULL,
  -- False once its return was taken back.
  live boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, environment_id, return_id, entry_id),
  FOREIGN KEY (tenant_id, environment_id, return_id) REFERENCES platform.tax_returns (tenant_id, environment_id, return_id),
  FOREIGN KEY (tenant_id, environment_id, entry_id) REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id)
);
-- An entry stands in one return of an office at most.
CREATE UNIQUE INDEX tax_return_entries_once ON platform.tax_return_entries
  (tenant_id, environment_id, company_id, jurisdiction_id, entry_id) WHERE live;

-- What was filed never changes; a return is taken back once, whole.
CREATE FUNCTION north_star_internal.tax_returns_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'tax.appendOnly' USING ERRCODE = '55000'; END IF;
  IF TG_TABLE_NAME = 'tax_returns' THEN
    IF OLD.undone_at IS NOT NULL OR NEW.undone_at IS NULL
       OR to_jsonb(NEW) - 'undone_by' - 'undone_at' - 'undone_request' - 'undone_entry_id'
          IS DISTINCT FROM to_jsonb(OLD) - 'undone_by' - 'undone_at' - 'undone_request' - 'undone_entry_id' THEN
      RAISE EXCEPTION 'tax.appendOnly' USING ERRCODE = '55000'; END IF;
  ELSIF NOT OLD.live OR NEW.live OR to_jsonb(NEW) - 'live' IS DISTINCT FROM to_jsonb(OLD) - 'live'
     OR NOT EXISTS (SELECT FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id, r.return_id) =
       (NEW.tenant_id, NEW.environment_id, NEW.return_id) AND r.undone_at IS NOT NULL) THEN
    RAISE EXCEPTION 'tax.appendOnly' USING ERRCODE = '55000'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER tax_returns_kept BEFORE UPDATE OR DELETE ON platform.tax_returns FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_returns_kept();
CREATE TRIGGER tax_returns_kept_whole BEFORE TRUNCATE ON platform.tax_returns FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_returns_kept();
CREATE TRIGGER tax_return_entries_kept BEFORE UPDATE OR DELETE ON platform.tax_return_entries FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_returns_kept();
CREATE TRIGGER tax_return_entries_kept_whole BEFORE TRUNCATE ON platform.tax_return_entries FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_returns_kept();

-- The tax of a line that names none (brought over, or older than the naming): the
-- first tax of its account, where all taxes of it are of one office. Else NULL.
CREATE FUNCTION north_star_internal.tax_of_account(company uuid, account uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(DISTINCT k.jurisdiction_id) = 1 THEN min(k.component_id) END FROM platform.tax_components k
    WHERE (k.tenant_id, k.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND k.component_id IN (SELECT north_star_internal.ledger_account_taxes($1, $2))
$$;

-- ---- The tax of the books, as rows ------------------------------------------
-- One row: one entry, one tax, one code of its paper, one kind of figure, and the
-- `day` it counts on. `amount` is whole minor units: a tax to pay is above zero and
-- what is claimed below it; what was sold and bought stands as it is, a void or a
-- credit as a minus.
CREATE TYPE north_star_internal.tax_row AS (entry_id uuid, entry_number bigint, entry_day date, day date, late_since date, late_through date, what text,
  component_id text, jurisdiction_id text, code text, rate numeric, account_id uuid, currency_code text, amount numeric,
  source_type_id text, record_id uuid, owes boolean, held text);

-- A supplier's paper that moves money and buys nothing: a payment, money paid ahead of
-- a bill, money the supplier pays back. The design says so, whatever account the money
-- goes by: such a paper has one amount and no lines, and it takes off what is owed, or
-- is issued with a payment used on it. A bill of one amount is neither. A type that the
-- design of today does not know is read from the design its last paper was issued under.
CREATE FUNCTION north_star_internal.tax_money_types(company uuid, released uuid) RETURNS text[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  design uuid := released; known text[] := '{}'; moving text[] := '{}'; asked text; types record; BEGIN
  LOOP
    SELECT coalesce(array_agg(DISTINCT i.item->>'entityId'), '{}') AS types, coalesce(array_agg(DISTINCT i.item->>'entityId') FILTER (WHERE
        i.item->>'direction' = 'payable' AND NOT i.item ? 'lines' AND (i.item->>'side' = 'credit' OR i.binding = 'openItem.issueApply/v2')), '{}') AS moves INTO types
      FROM (SELECT coalesce(o#>'{openItem,issue,item}', o#>'{openItem,item}') AS item, o#>>'{openItem,bindingVersion}' AS binding
        FROM jsonb_array_elements(north_star_internal.ledger_release_projection(design, 'northstar.compiler:projection-family.operation-catalog')->'operations') o
        WHERE o ? 'openItem') i WHERE i.item IS NOT NULL;
    moving := moving || ARRAY(SELECT m FROM unnest(types.moves) m WHERE m <> ALL (known));
    known := known || types.types;
    IF asked IS NOT NULL THEN known := known || asked; END IF;
    SELECT d.entity_id, g.release_id INTO asked, design FROM platform.open_item_post_dispositions d
      JOIN platform.open_item_approval_grants g USING (tenant_id, environment_id, grant_id)
      WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company) AND d.entry_id IS NOT NULL AND d.entity_id <> ALL (known)
      ORDER BY g.attested_at DESC, g.grant_id LIMIT 1;
    EXIT WHEN NOT FOUND; END LOOP;
  RETURN moving; END $$;

-- The tax of the books of one company, on the days each row counts on. An entry in
-- filed days that its return does not hold is late: it counts on the day after the
-- last return of that office, and once a return holds it, on that one's first day.
-- `named`: these entries alone. `moving`: the types of paper that only move money
-- (tax_money_types). What a filing itself booked is in no row. Granted to no one.
CREATE FUNCTION north_star_internal.tax_rows_of(company uuid, moving text[], since_day date, through_day date, named uuid[] DEFAULT NULL)
RETURNS SETOF north_star_internal.tax_row
LANGUAGE sql STABLE ROWS 20000 SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
  WITH scope AS MATERIALIZED (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e),
  returns AS MATERIALIZED (SELECT r.return_id, r.jurisdiction_id, r.since, r.through, r.entry_id, r.undone_at IS NULL AS live FROM scope CROSS JOIN platform.tax_returns r
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)),
  -- The filed days of an office have no gap: each return starts where the last one ended.
  offices AS MATERIALIZED (SELECT r.jurisdiction_id, min(r.since) AS since, max(r.through) AS through FROM returns r WHERE r.live GROUP BY 1),
  booked AS MATERIALIZED (SELECT r.entry_id FROM returns r WHERE r.entry_id IS NOT NULL),
  held AS MATERIALIZED (SELECT m.entry_id, m.jurisdiction_id, m.return_id, m.late FROM scope CROSS JOIN platform.tax_return_entries m
    WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company) AND m.live),
  tax_accounts AS MATERIALIZED (SELECT a.account_id, a.kind_role_id = 'northstar.ledger:role.tax_payable' AS collects FROM scope CROSS JOIN platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.kind_role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable')),
  every AS MATERIALIZED (SELECT x.entry_id, x.entry_number, x.accounting_date AS entry_day, x.entry_kind, x.reason_code, x.currency_code,
      x.source_type_id, x.record_id, x.reverses_entry_id, x.entry_kind = 'posting' AND x.reason_code IN ('openItem.issue', 'openItem.void') AS paper
    FROM scope CROSS JOIN platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
      AND x.accounting_date <= through_day AND (named IS NULL OR x.entry_id = ANY (named))
      AND (x.accounting_date >= since_day OR EXISTS (SELECT FROM offices))),
  -- Of days that were filed: what a return of the days asked for holds, and what is
  -- late and counts on a day that is asked for. Nothing else of them is read again.
  picked AS MATERIALIZED (
    SELECT x.entry_id FROM every x WHERE x.entry_day >= since_day
    UNION SELECT h.entry_id FROM held h JOIN returns r ON r.return_id = h.return_id WHERE h.late AND r.since BETWEEN since_day AND through_day
    UNION SELECT x.entry_id FROM offices o CROSS JOIN every x LEFT JOIN held h ON (h.jurisdiction_id, h.entry_id) = (o.jurisdiction_id, x.entry_id)
      WHERE x.entry_day < since_day AND x.entry_day BETWEEN o.since AND o.through AND o.through + 1 BETWEEN since_day AND through_day AND h.entry_id IS NULL
        AND (x.paper OR x.entry_id IN (SELECT l.entry_id FROM scope CROSS JOIN platform.ledger_lines l JOIN tax_accounts a ON a.account_id = l.account_id
          WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)))),
  entries AS MATERIALIZED (SELECT x.* FROM every x JOIN picked p ON p.entry_id = x.entry_id
    WHERE x.entry_id NOT IN (SELECT b.entry_id FROM booked b)
      AND (x.reverses_entry_id IS NULL OR x.reverses_entry_id NOT IN (SELECT b.entry_id FROM booked b))),
  -- The paper of each issue and void, its stored tax and its sign.
  papers AS MATERIALIZED (SELECT x.entry_id, d.assessment_id, d.direction, u.minor_unit,
      CASE x.reason_code WHEN 'openItem.void' THEN -1 ELSE 1 END * CASE d.effect WHEN 'charge' THEN 1 ELSE -1 END AS sign
    FROM scope CROSS JOIN entries x JOIN platform.document_tax_assessments d
      ON (d.tenant_id, d.environment_id, d.company_id, d.document_entity_id, d.record_id, d.currency_code) = (t, e, company, x.source_type_id, x.record_id, x.currency_code)
    JOIN platform.ledger_currencies u ON u.currency_code = d.currency_code WHERE x.paper),
  -- Each line of each paper with its code and every tax the code bears.
  paper_lines AS MATERIALIZED (SELECT p.entry_id, p.assessment_id, p.direction, p.minor_unit, p.sign, l.line_id, l.base, c.code
    FROM scope CROSS JOIN papers p JOIN platform.document_tax_lines l ON (l.tenant_id, l.environment_id, l.assessment_id) = (t, e, p.assessment_id)
    JOIN platform.tax_catalog_codes c ON (c.tenant_id, c.environment_id, c.code_id) = (t, e, l.code_id)),
  borne AS MATERIALIZED (SELECT l.entry_id, l.line_id, l.code, l.direction, l.sign, l.minor_unit, k.component_id, k.rate_percent, k.recoverable_percent, k.unrounded,
      k.exemption_scope, k.non_recoverable, coalesce(o.self_assessed, false) AS self
    FROM scope CROSS JOIN paper_lines l JOIN platform.document_tax_line_components k ON (k.tenant_id, k.environment_id, k.assessment_id, k.line_id) =
        (t, e, l.assessment_id, l.line_id)
    LEFT JOIN platform.document_tax_component_totals o ON (o.tenant_id, o.environment_id, o.assessment_id, o.component_id) = (t, e, l.assessment_id, k.component_id)),
  -- The taxes this company has to do with: of a place it has a number for, or with an account.
  taxes AS MATERIALIZED (SELECT k.component_id, k.jurisdiction_id FROM scope CROSS JOIN platform.tax_components k
    WHERE (k.tenant_id, k.environment_id) = (t, e) AND (
      k.jurisdiction_id IN (SELECT g.jurisdiction_id FROM scope CROSS JOIN platform.tax_registrations g WHERE (g.tenant_id, g.environment_id, g.company_id) = (t, e, company))
      OR k.component_id IN (SELECT b.qualifier FROM scope CROSS JOIN platform.ledger_account_bindings b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)
        AND b.role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable') AND b.qualifier IS NOT NULL)
      OR k.component_id IN (SELECT b.component_id FROM borne b))),
  -- What was sold and bought, with each tax and without it.
  bases AS (SELECT l.entry_id, x.component_id, l.code, max(b.rate_percent) AS rate,
      CASE WHEN l.direction = 'output' THEN CASE WHEN b.self IS NULL THEN 'soldWithout' ELSE 'soldWith' END
        WHEN b.self IS NULL THEN 'boughtWithout' WHEN b.self THEN 'boughtOwing' ELSE 'boughtWith' END AS what,
      sum(l.sign * l.base * power(10::numeric, l.minor_unit)) AS amount
    FROM paper_lines l CROSS JOIN taxes x
    LEFT JOIN borne b ON (b.entry_id, b.line_id, b.component_id) = (l.entry_id, l.line_id, x.component_id) AND b.exemption_scope IS NULL
    GROUP BY l.entry_id, x.component_id, l.code, l.direction, b.self),
  -- Papers without tax settings name no code. A sale is what it earns, or puts off;
  -- a purchase is what the supplier is owed, whatever it was bought for; to pay a
  -- supplier, before or after the bill, and to get money back is no purchase.
  bare AS (SELECT x.entry_id, 'soldWithout' AS what, sum(CASE WHEN r.role_id <> 'northstar.ledger:role.receivable' THEN CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END END)::numeric AS amount
    FROM scope CROSS JOIN entries x JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (t, e, x.entry_id)
    JOIN platform.ledger_core_roles r ON r.role_id = l.role_id
    WHERE x.paper AND x.entry_id NOT IN (SELECT p.entry_id FROM paper_lines p)
      AND (r.role_class IN ('income', 'expense') OR r.role_id IN ('northstar.ledger:role.deferred_revenue', 'northstar.ledger:role.receivable'))
    GROUP BY 1 HAVING bool_or(r.role_id = 'northstar.ledger:role.receivable')
    UNION ALL SELECT x.entry_id, 'boughtWithout', sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::numeric
    FROM scope CROSS JOIN entries x JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (t, e, x.entry_id)
    WHERE x.paper AND x.entry_id NOT IN (SELECT p.entry_id FROM paper_lines p) AND l.role_id = 'northstar.ledger:role.payable'
      AND x.source_type_id <> ALL (moving) GROUP BY 1),
  -- The unrounded tax of each paper by tax and code: what a line of the books is split by.
  mixed AS MATERIALIZED (SELECT b.entry_id, b.component_id, b.code, max(b.rate_percent) AS rate, sum(b.unrounded) AS charged,
      sum(b.unrounded * b.recoverable_percent * 0.01) AS claimed, bool_or(b.self) AS self FROM borne b GROUP BY 1, 2, 3),
  -- Every line of every tax account.
  lines AS MATERIALIZED (SELECT x.entry_id, x.entry_kind, l.line_number, coalesce(l.qualifier, north_star_internal.tax_of_account(company, l.account_id)) AS component_id,
      l.account_id, a.collects, h.tax_use, CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END::numeric AS amount
    FROM scope CROSS JOIN entries x JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.entry_id) = (t, e, x.entry_id)
    JOIN tax_accounts a ON a.account_id = l.account_id
    LEFT JOIN platform.ledger_hand_tax_lines h ON (h.tenant_id, h.environment_id, h.entry_id, h.line_number) =
      (t, e, coalesce(x.reverses_entry_id, x.entry_id), l.line_number)),
  -- Split over the codes of the paper by whole minor units, the largest rest first: the parts are the line.
  weights AS (SELECT l.*, m.code, m.rate, coalesce(m.self, false) AS self, coalesce(CASE WHEN l.collects THEN m.charged ELSE m.claimed END, 0) AS weight,
      sum(coalesce(CASE WHEN l.collects THEN m.charged ELSE m.claimed END, 0)) OVER of_line AS whole,
      row_number() OVER (PARTITION BY l.entry_id, l.line_number ORDER BY m.code COLLATE "C") AS n
    FROM lines l LEFT JOIN mixed m ON (m.entry_id, m.component_id) = (l.entry_id, l.component_id)
    WINDOW of_line AS (PARTITION BY l.entry_id, l.line_number)),
  shares AS (SELECT *, CASE WHEN whole = 0 THEN CASE n WHEN 1 THEN abs(amount) ELSE 0 END ELSE div(abs(amount) * weight, whole) END AS part,
      CASE WHEN whole = 0 THEN 0 ELSE mod(abs(amount) * weight, whole) END AS rest FROM weights),
  split AS (SELECT entry_id, component_id, code, rate, account_id, CASE WHEN entry_kind = 'opening' THEN 'broughtOver'
        WHEN entry_kind NOT IN ('posting', 'recognition') THEN CASE WHEN tax_use = 'claimedBack' THEN 'claimedByHand' ELSE 'byHand' END
        WHEN self THEN CASE WHEN collects THEN 'owing' ELSE 'owingClaimed' END WHEN collects THEN 'taxSold' ELSE 'claimed' END AS what,
      sign(amount) * (part + CASE WHEN row_number() OVER (PARTITION BY entry_id, line_number ORDER BY rest DESC, n)
        <= abs(amount) - sum(part) OVER (PARTITION BY entry_id, line_number) THEN 1 ELSE 0 END) AS amount FROM shares),
  told AS (
    SELECT s.entry_id, s.what, s.component_id, s.code, s.rate, s.account_id, s.amount FROM split s WHERE s.amount <> 0
    UNION ALL SELECT b.entry_id, b.what, b.component_id, b.code, b.rate, NULL, b.amount FROM bases b WHERE b.amount <> 0
    UNION ALL SELECT b.entry_id, b.what, x.component_id, NULL, NULL, NULL, b.amount FROM bare b CROSS JOIN taxes x WHERE b.amount <> 0
    UNION ALL SELECT b.entry_id, 'notClaimed', b.component_id, b.code, max(b.rate_percent), NULL,
        sum(b.sign * b.non_recoverable * power(10::numeric, b.minor_unit)) FROM borne b
      WHERE b.direction = 'input' GROUP BY 1, 3, 4 HAVING sum(b.non_recoverable) <> 0),
  -- The day each one counts on, by the returns of its own tax office.
  counted AS (SELECT r.*, x.entry_number, x.entry_day, x.currency_code, x.source_type_id, x.record_id, k.jurisdiction_id, inside.return_id IS NOT NULL AS inside,
      own.jurisdiction_id IS NOT NULL AND (inside.return_id IS NULL OR h.late) AS late, x.entry_day < f.since AS earlier,
      CASE WHEN inside.return_id IS NOT NULL THEN greatest(x.entry_day, inside.since) WHEN own.jurisdiction_id IS NOT NULL THEN own.through + 1 ELSE x.entry_day END AS day
    FROM scope CROSS JOIN told r JOIN entries x ON x.entry_id = r.entry_id
    JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, r.component_id)
    LEFT JOIN held h ON (h.entry_id, h.jurisdiction_id) = (r.entry_id, k.jurisdiction_id)
    LEFT JOIN returns inside ON inside.return_id = h.return_id
    LEFT JOIN offices f ON f.jurisdiction_id = k.jurisdiction_id
    LEFT JOIN offices own ON own.jurisdiction_id = k.jurisdiction_id AND x.entry_day BETWEEN own.since AND own.through)
  SELECT c.entry_id, c.entry_number, c.entry_day, c.day, d.since, d.through, c.what, c.component_id, c.jurisdiction_id, c.code, c.rate, c.account_id,
      c.currency_code, c.amount, c.source_type_id, c.record_id, c.what IN ('taxSold', 'owing', 'claimed', 'owingClaimed', 'claimedByHand'),
      CASE WHEN c.inside THEN 'filed' WHEN c.late THEN 'late' WHEN c.earlier THEN 'before' ELSE 'open' END
    -- A late one says which filed days are its own.
    FROM counted c LEFT JOIN returns d ON c.late AND d.live AND d.jurisdiction_id = c.jurisdiction_id AND c.entry_day BETWEEN d.since AND d.through
    WHERE c.day BETWEEN since_day AND through_day
$$;

-- The types whose papers this person may open in this company, by the one plain
-- read of each, as the drill of the general ledger finds it (0387).
CREATE FUNCTION north_star_internal.tax_types_seen(company uuid, released uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(r.type_id), '{}') FROM (
    SELECT q->>'sourceEntityId' AS type_id
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel')
        AND q#>>'{legalEntityScope,cardinality}' = 'exactlyOne' AND q#>>'{filter,kind}' = 'booleanPredicate' AND q#>>'{filter,value}' = 'true'
      GROUP BY 1 HAVING count(*) = 1 AND bool_and(north_star_internal.ledger_may(company, q->>'permissionId', q->>'sourceEntityId'))) r
$$;

-- The rows a report reads, behind the gate of the tax report. What a paper is, is
-- told only to who may read that type; for another it reads `hidden`.
CREATE FUNCTION north_star_internal.tax_source_rows(company uuid, released uuid, pinned_fence bigint, epoch text, since_day date, through_day date)
RETURNS TABLE (row_id text, day date, entry_day date, entry text, late_for text, what text, tax text, office text, code text, rate numeric,
  account text, currency text, amount numeric, from_type text, from_record uuid, held text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); seen text[]; BEGIN
  IF platform.tax_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  seen := north_star_internal.tax_types_seen(company, released);
  RETURN QUERY SELECT concat_ws('/', r.entry_number, r.what, r.component_id, r.code, r.account_id), r.day, r.entry_day, r.entry_number::text,
      CASE WHEN r.late_since IS NOT NULL THEN r.late_since || ' to ' || r.late_through END, r.what, k.label, p.label, r.code, r.rate,
      a.account_code || ' ' || a.label, r.currency_code, round(r.amount / 10::numeric ^ u.minor_unit, u.minor_unit),
      CASE WHEN r.source_type_id = ANY (seen) THEN r.source_type_id WHEN r.source_type_id IS NOT NULL THEN 'hidden' END,
      CASE WHEN r.source_type_id = ANY (seen) THEN r.record_id END, r.held
    FROM north_star_internal.tax_rows_of(company, north_star_internal.tax_money_types(company, released), since_day, through_day) r
    JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, r.component_id)
    JOIN platform.tax_places p ON (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, r.jurisdiction_id)
    JOIN platform.ledger_currencies u ON u.currency_code = r.currency_code
    LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, r.account_id); END $$;

-- The returns of a company, each with its entry and what became of it.
CREATE FUNCTION north_star_internal.tax_source_returns(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS TABLE (row_id text, form text, office text, since date, through date, owed numeric, currency text, entry text, standing text,
  filed_on date, filed_by text, undone_on date, may_undo boolean, boxes jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF platform.tax_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT r.return_id::text, r.form_label, r.office, r.since, r.through, round(r.owed_minor / 10::numeric ^ u.minor_unit, u.minor_unit),
      r.currency_code, x.entry_number::text, CASE WHEN r.undone_at IS NULL THEN 'filed' ELSE 'undone' END,
      north_star_internal.ledger_business_day(company, r.filed_at), p.display_name, CASE WHEN r.undone_at IS NOT NULL THEN north_star_internal.ledger_business_day(company, r.undone_at) END,
      r.undone_at IS NULL AND NOT EXISTS (SELECT FROM platform.tax_returns n WHERE (n.tenant_id, n.environment_id, n.company_id, n.jurisdiction_id) =
        (t, e, company, r.jurisdiction_id) AND n.undone_at IS NULL AND n.since > r.since), r.boxes
    FROM platform.tax_returns r JOIN platform.ledger_currencies u ON u.currency_code = r.currency_code
    LEFT JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, r.entry_id)
    LEFT JOIN platform.staff_accounts p ON (p.tenant_id, p.environment_id, p.principal_id) = (t, e, r.filed_by)
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company); END $$;

-- ---- Filing -------------------------------------------------------------------
-- Who may: whoever may read the tax report AND post journals, both in this company.
CREATE FUNCTION north_star_internal.tax_return_may(company uuid, released uuid, pinned_fence bigint, epoch text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.tax_report_access(company, released, pinned_fence, epoch) IS TRUE
    AND north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
$$;

-- The currency of the next return of an office. `fixed`: that of the last one that
-- booked something, or that of the books where they know it. Else `offered`: every currency its tax stands in, the one of most
-- papers first; a person says which where there are more than one.
CREATE FUNCTION north_star_internal.tax_return_currencies(company uuid, place text, OUT fixed text, OUT offered text[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  SELECT r.currency_code INTO fixed FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) = (t, e, company, place)
    AND r.undone_at IS NULL AND r.entry_id IS NOT NULL ORDER BY r.since DESC LIMIT 1;
  -- Books that know their currency hold tax in no other one (CURRENCY-1).
  IF fixed IS NULL THEN SELECT c.home_currency INTO fixed FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company); END IF;
  IF fixed IS NOT NULL THEN offered := '{}'; RETURN; END IF;
  WITH accounts AS MATERIALIZED (SELECT a.account_id, north_star_internal.tax_of_account(company, a.account_id) AS tax FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.kind_role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable')),
  taxed AS (SELECT x.currency_code, a.account_id, k.component_id, count(DISTINCT x.record_id) AS n
      FROM accounts a JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (t, e, company, a.account_id)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, l.entry_id)
      JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.jurisdiction_id, k.component_id) = (t, e, place, coalesce(l.qualifier, a.tax))
      WHERE x.entry_kind = 'posting' GROUP BY 1, 2, 3 HAVING sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) <> 0)
  SELECT coalesce(array_agg(c.currency_code ORDER BY c.n DESC, c.held DESC, c.currency_code), '{}') INTO offered
    FROM (SELECT s.currency_code, max(s.n) AS n, (SELECT count(*) FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code) =
        (t, e, company, s.currency_code)) AS held FROM taxed s GROUP BY 1) c; END $$;

-- What a return of these days holds and books, and its rows. It holds every entry
-- with a row of the office, taxed or not. `hand`: money paid by hand is moved, only
-- where the box of the form that says what is owed counts it. The same for the
-- review and, under the company's lock, for the filing. Every refusal by its name.
CREATE FUNCTION north_star_internal.tax_return_plan(company uuid, released uuid, place text, since_day date, through_day date, account_code text, on_day date, hand boolean, chosen text,
  OUT plan jsonb, OUT kept north_star_internal.tax_row[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; last date; today date; held record; money record; currency text; minor smallint; control platform.ledger_accounts;
  owed bigint; legs jsonb; digest text; BEGIN
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books.books_start IS NULL THEN RAISE EXCEPTION 'taxReturn.booksNotStarted'; END IF;
  IF hand IS NULL THEN RAISE EXCEPTION 'taxReturn.boxDiffers'; END IF;
  IF NOT EXISTS (SELECT FROM platform.tax_places p WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, place)) THEN
    RAISE EXCEPTION 'taxReturn.officeUnknown'; END IF;
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  IF since_day IS NULL OR through_day IS NULL OR on_day IS NULL OR since_day > through_day OR since_day < books.books_start THEN
    RAISE EXCEPTION 'taxReturn.days: %', books.books_start; END IF;
  IF through_day >= today THEN RAISE EXCEPTION 'taxReturn.notOver: %', today; END IF;
  IF on_day < through_day OR on_day > today THEN RAISE EXCEPTION 'taxReturn.entryDay: % %', through_day, today; END IF;
  IF on_day <= books.closed_through THEN RAISE EXCEPTION 'taxReturn.closed: %', books.closed_through; END IF;
  SELECT max(r.through) INTO last FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) =
    (t, e, company, place) AND r.undone_at IS NULL;
  IF since_day <> last + 1 THEN RAISE EXCEPTION 'taxReturn.notNext: %', last + 1; END IF;
  SELECT coalesce(array_agg(r), '{}') INTO kept
    FROM north_star_internal.tax_rows_of(company, north_star_internal.tax_money_types(company, released), since_day, through_day) r WHERE r.jurisdiction_id = place;
  -- A paper whose stored tax is not what its entry booked, or that has no entry, is put right first.
  SELECT string_agg(DISTINCT n.named, ', ') INTO held FROM (
    SELECT 'entry ' || x.entry_number AS named FROM (
        SELECT r.entry_id, r.component_id, r.what IN ('taxSold', 'owing') AS collects, sum(r.amount) AS booked
          FROM unnest(kept) r WHERE r.what IN ('taxSold', 'owing', 'claimed', 'owingClaimed') GROUP BY 1, 2, 3) b
      FULL JOIN (SELECT d.entry_id, k.component_id, sides.collects, d.sign * power(10::numeric, d.minor_unit)
            * CASE WHEN sides.collects THEN k.tax ELSE -k.recoverable END AS stored
          FROM (SELECT DISTINCT r.entry_id, a.assessment_id, a.direction, u.minor_unit, CASE x.reason_code WHEN 'openItem.void' THEN -1 ELSE 1 END
                * CASE a.effect WHEN 'charge' THEN 1 ELSE -1 END AS sign
              FROM (SELECT DISTINCT i.entry_id FROM unnest(kept) i) r
              JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, r.entry_id)
              JOIN platform.document_tax_assessments a ON (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) =
                (t, e, x.source_type_id, x.record_id) AND x.reason_code IN ('openItem.issue', 'openItem.void')
              JOIN platform.ledger_currencies u ON u.currency_code = a.currency_code) d
          JOIN platform.document_tax_component_totals k ON (k.tenant_id, k.environment_id, k.assessment_id, k.jurisdiction_id) = (t, e, d.assessment_id, place)
          CROSS JOIN LATERAL (SELECT d.direction = 'output' AS collects UNION ALL SELECT true WHERE k.self_assessed) sides) s
        USING (entry_id, component_id, collects)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (t, e, coalesce(b.entry_id, s.entry_id))
      WHERE coalesce(b.booked, 0) <> coalesce(s.stored, 0)
    UNION ALL SELECT 'a paper of ' || a.tax_point || ' that is not in the books' FROM platform.document_tax_assessments a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.tax_point BETWEEN greatest(since_day, books.books_start) AND through_day
        AND EXISTS (SELECT FROM platform.document_tax_component_totals k WHERE (k.tenant_id, k.environment_id, k.assessment_id, k.jurisdiction_id) =
          (t, e, a.assessment_id, place))
        AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (t, e, a.assessment_id))
        AND a.grand_total <> 0
        AND NOT EXISTS (SELECT FROM platform.ledger_entries i WHERE (i.tenant_id, i.environment_id, i.company_id, i.source_type_id, i.record_id) =
          (t, e, company, a.document_entity_id, a.record_id) AND i.entry_kind = 'posting' AND i.reason_code = 'openItem.issue')
    LIMIT 5) n;
  IF held.string_agg IS NOT NULL THEN RAISE EXCEPTION 'taxReturn.notTied: %', held.string_agg; END IF;
  -- A return is in one currency: that of the last one that booked something, else that
  -- of the books, else the one a person chose among those its tax stands in, else the
  -- one the form says (the first of them), else that of most of its tax, else that of all its rows, else what the books hold most of.
  -- An entry in another currency is held too, so it stops no later return, and counts in
  -- no box. One that bears tax has to be taken back first: a paper by its void, an entry
  -- by its reversal, on any day; the two of them bear nothing together.
  SELECT * INTO money FROM north_star_internal.tax_return_currencies(company, place);
  IF chosen IS NOT NULL AND (chosen = money.fixed OR chosen = ANY (money.offered)) IS NOT TRUE THEN RAISE EXCEPTION 'taxReturn.currency'; END IF;
  WITH taxed AS (SELECT r.entry_id, r.entry_number, r.entry_day, r.currency_code FROM unnest(kept) r WHERE r.owes OR r.what = 'notClaimed' GROUP BY 1, 2, 3, 4),
  stands AS MATERIALIZED (SELECT x.*, i.source_type_id, i.record_id FROM taxed x JOIN platform.ledger_entries i ON (i.tenant_id, i.environment_id, i.entry_id) = (t, e, x.entry_id)
    WHERE i.reverses_entry_id IS NULL AND i.reason_code IS DISTINCT FROM 'openItem.void'
      AND NOT EXISTS (SELECT FROM platform.ledger_entries v WHERE (v.tenant_id, v.environment_id, v.company_id, v.reverses_entry_id) = (t, e, company, i.entry_id))
      AND NOT EXISTS (SELECT FROM platform.ledger_entries v WHERE (v.tenant_id, v.environment_id, v.company_id, v.source_type_id, v.record_id) =
        (t, e, company, i.source_type_id, i.record_id) AND i.reason_code = 'openItem.issue' AND v.entry_kind = 'posting' AND v.reason_code = 'openItem.void')),
  most AS (SELECT b.currency_code, count(*) AS n FROM platform.ledger_balances b WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company) GROUP BY 1),
  own AS MATERIALIZED (SELECT coalesce(money.fixed, chosen, money.offered[1],
      (SELECT x.currency_code FROM stands x LEFT JOIN most m ON m.currency_code = x.currency_code GROUP BY 1 ORDER BY count(*) DESC, max(m.n) DESC NULLS LAST, 1 LIMIT 1),
      (SELECT min(r.currency_code) FROM unnest(kept) r HAVING count(DISTINCT r.currency_code) = 1),
      (SELECT m.currency_code FROM most m ORDER BY m.n DESC, 1 LIMIT 1)) AS code),
  -- A credit is named with the paper it credits: both have to be taken back.
  others AS MATERIALIZED (SELECT x.*, o.entry_id AS billed FROM stands x CROSS JOIN own
    LEFT JOIN platform.document_tax_assessments a ON (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) = (t, e, x.source_type_id, x.record_id)
    LEFT JOIN platform.document_tax_assessments b ON (b.tenant_id, b.environment_id, b.assessment_id) = (t, e, a.credited_assessment_id)
    LEFT JOIN stands o ON (o.source_type_id, o.record_id) = (b.document_entity_id, b.record_id) WHERE x.currency_code <> own.code),
  credits AS (SELECT o.billed, string_agg('entry ' || o.entry_number || ' of ' || o.entry_day, ', ' ORDER BY o.entry_number) AS named FROM others o
    WHERE o.billed IS NOT NULL GROUP BY 1),
  papers AS (SELECT 'entry ' || o.entry_number || ' of ' || o.entry_day || ' in ' || o.currency_code || coalesce(' with its credit, ' || c.named, '') AS named,
      c.billed IS NOT NULL AS credited, count(*) OVER () AS every, row_number() OVER (ORDER BY o.entry_day, o.entry_number) AS n
    FROM others o LEFT JOIN credits c ON c.billed = o.entry_id WHERE o.billed IS NULL)
  SELECT own.code, p.named, p.credited INTO held FROM own CROSS JOIN (SELECT string_agg(o.named, ', ' ORDER BY o.n) FILTER (WHERE o.n <= 5)
      || CASE WHEN max(o.every) > 5 THEN ' and ' || max(o.every) - 5 || ' more' ELSE '' END AS named,
      coalesce(bool_or(o.credited) FILTER (WHERE o.n <= 5), false) AS credited FROM papers o) p;
  IF held.code IS NULL THEN RAISE EXCEPTION 'taxReturn.booksNotStarted'; END IF;
  IF held.named IS NOT NULL THEN RAISE EXCEPTION 'taxReturn.currencies: %', jsonb_build_object('own', held.code, 'papers', held.named,
    'credited', held.credited,
    -- The returns that hold the currency: from the first one that booked something on.
    'returns', (SELECT count(*) FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) = (t, e, company, place)
      AND r.undone_at IS NULL AND r.since >= f.since), 'since', f.since, 'through', f.through)
    FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT r.since, r.through FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) =
      (t, e, company, place) AND r.undone_at IS NULL AND r.entry_id IS NOT NULL ORDER BY r.since LIMIT 1) f ON true; END IF;
  currency := held.code;
  SELECT coalesce(sum(r.amount) FILTER (WHERE r.currency_code = currency AND (r.owes OR hand AND r.what = 'byHand')), 0)::bigint AS owed,
      encode(sha256(convert_to(coalesce(string_agg(concat_ws('|', r.entry_id, r.what, r.component_id, r.code, r.account_id, r.amount, r.day, r.held, r.late_since), E'\n'
        ORDER BY r.entry_id, r.what, r.component_id, r.code COLLATE "C", r.account_id, r.amount), ''), 'UTF8')), 'hex') AS digest
    INTO held FROM unnest(kept) r;
  owed := held.owed; digest := held.digest;
  SELECT a.* INTO control FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
    AND a.account_code = tax_return_plan.account_code AND a.active
    AND a.kind_role_id IN ('northstar.ledger:role.other_current_liability', 'northstar.ledger:role.other_current_asset')
    AND NOT EXISTS (SELECT FROM north_star_internal.ledger_account_taxes(company, a.account_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'taxReturn.account'; END IF;
  -- Each tax account is emptied by what the return holds of it, against the chosen one.
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', s.account_id, 'qualifier', s.component_id, 'side', CASE WHEN s.amount > 0 THEN 'D' ELSE 'C' END,
      'amount', abs(s.amount)::bigint) ORDER BY a.account_code COLLATE "C", s.component_id COLLATE "C"), '[]') INTO legs
    FROM (SELECT r.account_id, r.component_id, sum(r.amount) AS amount FROM unnest(kept) r
        WHERE r.currency_code = currency AND (r.owes OR hand AND r.what = 'byHand') GROUP BY 1, 2 HAVING sum(r.amount) <> 0) s
    JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, s.account_id);
  IF owed <> 0 THEN legs := legs || jsonb_build_array(jsonb_build_object('accountId', control.account_id, 'side', CASE WHEN owed > 0 THEN 'C' ELSE 'D' END,
    'amount', abs(owed))); END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = currency;
  plan := jsonb_build_object('company', company, 'office', place, 'officeLabel', (SELECT p.label FROM platform.tax_places p
      WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, place)), 'since', since_day, 'through', through_day, 'entryDay', on_day, 'currency', currency,
    'minorUnit', minor, 'owedMinor', owed::text, 'account', control.account_id, 'hand', hand, 'legs', legs, 'rows', digest, 'closedThrough', books.closed_through);
  plan := plan || jsonb_build_object('digest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- Entries by name for a person: the day, the days they belong to, their tax and
-- what was sold or bought. A paper this person may not open keeps its amounts and
-- loses its name. Fifty by name; the count is of all, or `every` where it is given.
CREATE FUNCTION north_star_internal.tax_entries_named(company uuid, released uuid, kept north_star_internal.tax_row[], every bigint DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH seen AS MATERIALIZED (SELECT north_star_internal.tax_types_seen(company, released) AS types),
  found AS (SELECT r.entry_id, r.entry_number, r.entry_day, r.source_type_id, r.record_id, r.currency_code, min(r.late_since) AS late_since, min(r.late_through) AS late_through,
      coalesce(sum(r.amount) FILTER (WHERE r.account_id IS NOT NULL), 0) AS tax,
      coalesce(sum(r.amount) FILTER (WHERE r.account_id IS NULL AND r.what <> 'notClaimed' AND r.component_id = r.first_tax), 0) AS base,
      row_number() OVER (ORDER BY r.entry_day, r.entry_number) AS n
    FROM (SELECT x.*, min(x.component_id) OVER (PARTITION BY x.entry_id) AS first_tax FROM unnest(kept) x) r GROUP BY 1, 2, 3, 4, 5, 6)
  SELECT jsonb_build_object('count', coalesce(every, count(*)), 'rows', coalesce(jsonb_agg(jsonb_build_object('entry', f.entry_number::text, 'day', f.entry_day,
      'of', f.late_since || ' to ' || f.late_through, 'taxMinor', f.tax::bigint::text, 'baseMinor', f.base::bigint::text,
      'currency', f.currency_code, 'minorUnit', (SELECT u.minor_unit FROM platform.ledger_currencies u WHERE u.currency_code = f.currency_code),
      'type', CASE WHEN f.source_type_id = ANY (s.types) THEN f.source_type_id END,
      'record', CASE WHEN f.source_type_id = ANY (s.types) THEN f.record_id END) ORDER BY f.n) FILTER (WHERE f.n <= 50), '[]'))
    FROM found f CROSS JOIN seen s
$$;

-- What lies before the first return of an office, and what was brought over when
-- the books started, by name: no return can hold it. The rows of the first fifty
-- entries are worked out; the others are counted.
CREATE FUNCTION north_star_internal.tax_entries_before(company uuid, released uuid, place text, first date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET jit = off SET enable_nestloop = off SET enable_mergejoin = off AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); found record; kept north_star_internal.tax_row[];
  moving text[] := north_star_internal.tax_money_types(company, released); BEGIN
  WITH taxes AS MATERIALIZED (SELECT k.component_id FROM platform.tax_components k WHERE (k.tenant_id, k.environment_id, k.jurisdiction_id) = (t, e, place)),
  had AS (
    SELECT l.entry_id, bool_or(a.kind_role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable')
          AND coalesce(l.qualifier, north_star_internal.tax_of_account(company, l.account_id)) IN (SELECT k.component_id FROM taxes k)) AS taxed,
        bool_or(r.role_id = 'northstar.ledger:role.payable') OR bool_or(r.role_id = 'northstar.ledger:role.receivable')
          AND bool_or(r.role_class IN ('income', 'expense') OR r.role_id = 'northstar.ledger:role.deferred_revenue') AS traded
      FROM platform.ledger_lines l JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id = l.role_id WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company) GROUP BY 1)
  SELECT count(*) AS every, (array_agg(x.entry_id ORDER BY x.accounting_date, x.entry_number))[1:50] AS ids INTO found
    FROM platform.ledger_entries x JOIN had h ON h.entry_id = x.entry_id WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date < first
      -- The months of old books (BOOKS-IN-1) stand with their exact opposite and hold no tax here.
      AND coalesce(x.reason_code, '') NOT LIKE 'opening.history%'
      AND (h.taxed OR x.entry_kind = 'posting' AND x.reason_code IN ('openItem.issue', 'openItem.void') AND (h.traded AND x.source_type_id <> ALL (moving) OR (x.source_type_id, x.record_id) IN (
        SELECT d.document_entity_id, d.record_id FROM platform.document_tax_assessments d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company))));
  IF found.every = 0 THEN RETURN '{"count":0,"rows":[]}'; END IF;
  SELECT array_agg(r) INTO kept FROM north_star_internal.tax_rows_of(company, moving, '0001-01-01', first - 1, found.ids) r WHERE r.jurisdiction_id = place;
  RETURN north_star_internal.tax_entries_named(company, released, coalesce(kept, '{}'), found.every); END $$;

-- The review: the plan, with what a person reads beside the boxes. NULL: not theirs.
CREATE FUNCTION platform.tax_return_review(company uuid, released uuid, pinned_fence bigint, epoch text, place text, since_day date, through_day date,
  account_code text, on_day date, hand boolean, chosen text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); plan jsonb; books platform.ledger_companies;
  first date; kept north_star_internal.tax_row[]; BEGIN
  IF NOT north_star_internal.tax_return_may(company, released, pinned_fence, epoch) THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  -- Without days: what the form can offer.
  IF place IS NULL OR through_day IS NULL THEN RETURN jsonb_build_object(
    'today', north_star_internal.ledger_business_day(company, statement_timestamp()), 'booksStart', books.books_start, 'closedThrough', books.closed_through,
    'offices', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.jurisdiction_id, 'label', p.label, 'next', (SELECT max(r.through) + 1 FROM platform.tax_returns r
          WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) = (t, e, company, p.jurisdiction_id) AND r.undone_at IS NULL),
        'currency', m.fixed, 'currencies', to_jsonb(m.offered)) ORDER BY p.label, p.jurisdiction_id), '[]')
      FROM platform.tax_places p CROSS JOIN LATERAL north_star_internal.tax_return_currencies(company, p.jurisdiction_id) m
        WHERE (p.tenant_id, p.environment_id) = (t, e) AND EXISTS (SELECT FROM platform.tax_components k
        WHERE (k.tenant_id, k.environment_id, k.jurisdiction_id) = (t, e, p.jurisdiction_id))),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label) ORDER BY a.account_code COLLATE "C"), '[]')
      FROM platform.ledger_accounts a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.active
        AND a.kind_role_id IN ('northstar.ledger:role.other_current_liability', 'northstar.ledger:role.other_current_asset')
        AND NOT EXISTS (SELECT FROM north_star_internal.ledger_account_taxes(company, a.account_id)))); END IF;
  SELECT p.plan, p.kept INTO plan, kept FROM north_star_internal.tax_return_plan(company, released, place, since_day, through_day, account_code, on_day, hand, chosen) p;
  SELECT coalesce(min(r.since), since_day) INTO first FROM platform.tax_returns r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) = (t, e, company, place) AND r.undone_at IS NULL;
  RETURN plan || jsonb_build_object('revision', north_star_internal.ledger_company_live(company, false),
    'names', (SELECT coalesce(jsonb_object_agg(a.account_id, a.account_code || ' ' || a.label), '{}') FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company) AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(plan->'legs') l)),
    -- What could be counted beside the tax of the papers; and whether it holds anything.
    'handMinor', (SELECT coalesce(sum(r.amount), 0)::bigint::text FROM unnest(kept) r WHERE r.what = 'byHand' AND r.currency_code = plan->>'currency'),
    'holds', EXISTS (SELECT FROM unnest(kept) r WHERE r.currency_code = plan->>'currency'),
    -- Each tax account of the office: what stands on it, what this return moves, what stays.
    'stands', (SELECT coalesce(jsonb_agg(jsonb_build_object('account', a.account_code || ' ' || a.label, 'tax', coalesce(k.label, 'No tax was named'), 'stoodMinor', h.stood::bigint::text,
          'movesMinor', coalesce((SELECT sum(CASE l->>'side' WHEN 'D' THEN (l->>'amount')::numeric ELSE -(l->>'amount')::numeric END) FROM jsonb_array_elements(plan->'legs') l
            WHERE l->>'accountId' = h.account_id::text AND l->>'qualifier' = h.qualifier), 0)::bigint::text) ORDER BY a.account_code COLLATE "C", k.label, h.qualifier), '[]')
      FROM (SELECT l.account_id, coalesce(l.qualifier, north_star_internal.tax_of_account(company, l.account_id)) AS qualifier,
          sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::numeric AS stood
          FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
          JOIN platform.ledger_accounts o USING (tenant_id, environment_id, company_id, account_id)
          WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company) AND x.accounting_date <= on_day AND x.currency_code = plan->>'currency'
            AND o.kind_role_id IN ('northstar.ledger:role.tax_payable', 'northstar.ledger:role.tax_recoverable') GROUP BY 1, 2) h
      LEFT JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, h.qualifier)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, h.account_id)
      -- An amount that names no tax, on an account of taxes of several offices, is said at each of them.
      WHERE k.jurisdiction_id = place OR (h.qualifier IS NULL AND EXISTS (SELECT FROM platform.tax_components o WHERE (o.tenant_id, o.environment_id, o.jurisdiction_id) =
        (t, e, place) AND o.component_id IN (SELECT north_star_internal.ledger_account_taxes(company, h.account_id))))),
    'late', north_star_internal.tax_entries_named(company, released, ARRAY(SELECT r FROM unnest(kept) r WHERE r.late_since IS NOT NULL)),
    'byHand', north_star_internal.tax_entries_named(company, released, ARRAY(SELECT r FROM unnest(kept) r WHERE r.what = 'byHand' AND r.currency_code = plan->>'currency')),
    'apart', north_star_internal.tax_entries_named(company, released, ARRAY(SELECT r FROM unnest(kept) r WHERE r.currency_code <> plan->>'currency')),
    'before', north_star_internal.tax_entries_before(company, released, place, first)); END $$;

-- What a return says of itself, for the page that filed it or took it back.
CREATE FUNCTION north_star_internal.tax_return_told(company uuid, filed uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('returnId', r.return_id, 'company', r.company_id, 'form', r.form_label, 'office', r.office, 'since', r.since, 'through', r.through,
      'entry', x.entry_number::text, 'undone', r.undone_at IS NOT NULL, 'undoneEntry', y.entry_number::text)
    FROM platform.tax_returns r
    LEFT JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (r.tenant_id, r.environment_id, r.entry_id)
    LEFT JOIN platform.ledger_entries y ON (y.tenant_id, y.environment_id, y.entry_id) = (r.tenant_id, r.environment_id, r.undone_entry_id)
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.return_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2)
$$;

-- Files it: the plan again under the company's lock, and nothing if it is another one.
CREATE FUNCTION north_star_internal.tax_return_file(company uuid, released uuid, person uuid, invocation uuid, request uuid, said jsonb) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  plan jsonb; kept north_star_internal.tax_row[]; entry uuid; filed uuid := gen_random_uuid(); owed_box jsonb; BEGIN
  SELECT p.plan, p.kept INTO plan, kept FROM north_star_internal.tax_return_plan(company, released, said->>'office', north_star_internal.ledger_civil_date(said->>'since'),
    north_star_internal.ledger_civil_date(said->>'through'), said->>'account', north_star_internal.ledger_civil_date(said->>'entryDay'),
    (said->>'hand')::boolean, said->>'currency') p;
  IF plan->>'digest' IS DISTINCT FROM said->>'digest' THEN RAISE EXCEPTION 'taxReturn.changed'; END IF;
  -- The box that says what is owed is what the tax accounts say, or nothing is filed.
  SELECT b INTO owed_box FROM jsonb_array_elements(said->'boxes') b WHERE b->>'id' = said->>'owedBox';
  IF owed_box IS NULL OR (owed_box->>'amount')::numeric * 10::numeric ^ (plan->>'minorUnit')::int IS DISTINCT FROM (plan->>'owedMinor')::numeric THEN
    RAISE EXCEPTION 'taxReturn.boxDiffers'; END IF;
  IF plan->'legs' <> '[]'::jsonb THEN
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', plan->>'entryDay'), plan->>'currency', plan->'legs',
      jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1, 'reasonCode', 'tax.returnFiled'), NULL);
    INSERT INTO platform.ledger_hand_tax_lines (tenant_id, environment_id, company_id, entry_id, line_number, component_id, tax_use)
      SELECT t, e, company, entry, n, l->>'qualifier', 'payment' FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n) WHERE l->>'qualifier' IS NOT NULL; END IF;
  INSERT INTO platform.tax_returns (tenant_id, environment_id, return_id, company_id, jurisdiction_id, office, form_id, form_label, since, through, currency_code,
      boxes, form, owed_box, owed_minor, rows_digest, entry_day, entry_id, filed_by, filed_request)
    SELECT t, e, filed, company, p.jurisdiction_id, p.label, said->>'formId', said->>'formLabel', (plan->>'since')::date, (plan->>'through')::date,
        plan->>'currency', said->'boxes', said->'form', said->>'owedBox', (plan->>'owedMinor')::bigint, plan->>'rows', (plan->>'entryDay')::date, entry, person, request
      FROM platform.tax_places p WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, plan->>'office');
  INSERT INTO platform.tax_return_entries (tenant_id, environment_id, return_id, company_id, jurisdiction_id, entry_id, late)
    SELECT t, e, filed, company, plan->>'office', r.entry_id, bool_or(r.late_since IS NOT NULL) FROM unnest(kept) r GROUP BY r.entry_id;
  RETURN filed; END $$;

-- What taking a return back would do. NULL: not theirs, or there is none.
CREATE FUNCTION platform.tax_return_undo_review(company uuid, released uuid, pinned_fence bigint, epoch text, filed uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN north_star_internal.tax_return_may(company, released, pinned_fence, epoch) THEN (
    SELECT north_star_internal.tax_return_told(company, r.return_id) || jsonb_build_object('revision', north_star_internal.ledger_company_live(company, false), 'entryDay', r.entry_day, 'owedMinor', r.owed_minor::text,
        'currency', r.currency_code, 'minorUnit', u.minor_unit, 'today', north_star_internal.ledger_business_day(company, statement_timestamp()),
        'closedThrough', (SELECT c.closed_through FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (r.tenant_id, r.environment_id, r.company_id)),
        'later', EXISTS (SELECT FROM platform.tax_returns n WHERE (n.tenant_id, n.environment_id, n.company_id, n.jurisdiction_id) =
          (r.tenant_id, r.environment_id, r.company_id, r.jurisdiction_id) AND n.undone_at IS NULL AND n.since > r.since))
      FROM platform.tax_returns r JOIN platform.ledger_currencies u ON u.currency_code = r.currency_code
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.return_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, filed)) END
$$;

-- Takes the last return of an office back: its entry turned back on a day, what it
-- held free again, and the return stays with who took it back and when.
CREATE FUNCTION north_star_internal.tax_return_undo(company uuid, released uuid, person uuid, request uuid, filed uuid, on_day date) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); r platform.tax_returns; mirror uuid; BEGIN
  SELECT * INTO r FROM platform.tax_returns x WHERE (x.tenant_id, x.environment_id, x.company_id, x.return_id) = (t, e, company, filed) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF r.undone_at IS NOT NULL THEN RAISE EXCEPTION 'taxReturn.undone'; END IF;
  IF EXISTS (SELECT FROM platform.tax_returns n WHERE (n.tenant_id, n.environment_id, n.company_id, n.jurisdiction_id) = (t, e, company, r.jurisdiction_id)
      AND n.undone_at IS NULL AND n.since > r.since) THEN RAISE EXCEPTION 'taxReturn.laterFiled'; END IF;
  IF r.entry_id IS NOT NULL THEN
    IF on_day IS NULL OR on_day < r.entry_day OR on_day > north_star_internal.ledger_business_day(company, statement_timestamp()) THEN
      RAISE EXCEPTION 'taxReturn.undoDay: %', r.entry_day; END IF;
    -- The writer takes a reversal only with its row for that very day (0402 does the same).
    INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
      VALUES (t, e, company, r.entry_id, r.currency_code, on_day, 'due');
    mirror := north_star_internal.ledger_write_entry(released, company, 'reversal', jsonb_build_object('civil', to_char(on_day, 'YYYY-MM-DD')), r.currency_code,
      NULL, jsonb_build_object('reversesEntryId', r.entry_id), r.entry_id);
    UPDATE platform.ledger_scheduled_reversals SET state = 'posted', reversal_entry_id = mirror
      WHERE (tenant_id, environment_id, company_id, original_entry_id) = (t, e, company, r.entry_id); END IF;
  UPDATE platform.tax_returns SET undone_by = person, undone_at = clock_timestamp(), undone_request = request, undone_entry_id = mirror
    WHERE (tenant_id, environment_id, return_id) = (t, e, filed);
  UPDATE platform.tax_return_entries SET live = false WHERE (tenant_id, environment_id, return_id) = (t, e, filed) AND live;
  RETURN filed; END $$;

-- The one way in for both, on the journal's own Post: its permission, and the
-- single-use confirmation of the press, consumed here as every posting does. The
-- record is the company; `taxReturn` holds what the person said yes to.
CREATE FUNCTION platform.tax_return_apply(grant_key uuid, released uuid, expected_fence bigint, operation text, request_key uuid, channel text,
  policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; company uuid; said jsonb; invocation uuid; locked text; stored bigint; filed uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR NOT coalesce(pg_input_is_valid(input->>'recordId', 'uuid'), false) OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object' OR (input->'arguments') - 'taxReturn' <> '{}'
     OR NOT coalesce(pg_input_is_valid(input#>>'{arguments,taxReturn}', 'jsonb'), false) THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid; said := (input#>>'{arguments,taxReturn}')::jsonb;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger', released, expected_fence, operation,
    request_key, input, channel);
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(t, e);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF person IS NULL OR NOT north_star_internal.tax_return_may(company, released, expected_fence, policy_version) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  stored := north_star_internal.ledger_company_live(company, true);
  IF stored IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  -- As Close: every writer of the ledger is before this, or waits for it.
  PERFORM FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR UPDATE;
  IF said->>'act' = 'file' THEN filed := north_star_internal.tax_return_file(company, released, person, invocation, request_key, said);
  ELSIF said->>'act' = 'undo' AND pg_input_is_valid(said->>'return', 'uuid') THEN
    filed := north_star_internal.tax_return_undo(company, released, person, request_key, (said->>'return')::uuid, north_star_internal.ledger_civil_date(said->>'day'));
  ELSE RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked, 'revision', stored,
    'changes', jsonb_build_array(jsonb_build_object('fact', CASE said->>'act' WHEN 'file' THEN 'taxReturnFiled' ELSE 'taxReturnTakenBack' END, 'old', NULL, 'new', filed))); END $$;

-- A return is turned back through its own act alone: by any other door its entry
-- would go and the return would stay.
CREATE FUNCTION north_star_internal.tax_return_entry_stands() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id, r.entry_id) = (NEW.tenant_id, NEW.environment_id, NEW.reverses_entry_id)
      AND r.undone_entry_id IS DISTINCT FROM NEW.entry_id) THEN RAISE EXCEPTION 'taxReturn.filedEntry'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_tax_return_stands AFTER INSERT ON platform.ledger_entries DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.reverses_entry_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.tax_return_entry_stands();

-- What THIS person's form did already. It tells nobody else's.
CREATE FUNCTION platform.tax_return_did(request uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.tax_return_told(r.company_id, r.return_id) || jsonb_build_object('undo', r.undone_request IS NOT DISTINCT FROM request)
    FROM platform.tax_returns r WHERE (r.tenant_id, r.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND nullif(current_setting('north_star.principal_id', true), '')::uuid = CASE WHEN r.filed_request = request THEN r.filed_by
        WHEN r.undone_request = request THEN r.undone_by END
$$;
-- The companies this person may file in.
CREATE FUNCTION platform.tax_return_companies(released uuid, pinned_fence bigint, epoch text) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.company_id FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id) =
      (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id()) AND c.books_start IS NOT NULL
    AND north_star_internal.tax_return_may(c.company_id, released, pinned_fence, epoch) ORDER BY c.company_id
$$;

DO $access$ DECLARE tab text; routine regprocedure; BEGIN
  FOREACH tab IN ARRAY ARRAY['tax_returns', 'tax_return_entries'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', tab);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab); END LOOP;
  FOR routine IN SELECT p.oid::regprocedure FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname IN ('platform', 'north_star_internal') AND p.proname IN ('tax_owed_by_us', 'tax_returns_kept', 'tax_of_account', 'tax_money_types', 'tax_return_currencies', 'tax_rows_of', 'tax_source_rows',
        'tax_source_returns', 'tax_return_may', 'tax_return_plan', 'tax_return_told', 'tax_return_review', 'tax_return_file', 'tax_return_undo_review',
        'tax_return_undo', 'tax_return_apply', 'tax_types_seen', 'tax_entries_named', 'tax_entries_before', 'tax_return_entry_stands', 'tax_return_did', 'tax_return_companies') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION north_star_internal.tax_source_rows(uuid,uuid,bigint,text,date,date),
  north_star_internal.tax_source_returns(uuid,uuid,bigint,text) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.tax_return_review(uuid,uuid,bigint,text,text,date,date,text,date,boolean,text),
  platform.tax_return_undo_review(uuid,uuid,bigint,text,uuid), platform.tax_return_apply(uuid,uuid,bigint,text,uuid,text,text,jsonb), platform.tax_return_did(uuid),
  platform.tax_return_companies(uuid,bigint,text) TO north_star_runtime;
