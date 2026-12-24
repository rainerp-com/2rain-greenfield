-- SALES-TAX-T1: the tax catalog made fit for a page, and its rights
-- (lane-briefs/SALES-TAX-1-DESIGN.md section 6). No rate, place name or
-- "taxed or not" is written here: each is data a person enters.
--
-- 1. Places are the tenant's own rows. The four IDs 0072 fixed are copied to a
--    tenant only when a proposal or the installer's starter names one.
-- 2. The newest version wins: on a day, the version entered last among those
--    that start on or before it. There is no withdrawal. A version that starts
--    on or before a live bill's day still refuses (0081), so what a bill was
--    issued with never changes.
-- 3. A tax's printed name, a place's name and a registration number may be
--    corrected while no live (not voided) bill carries them. Storage holds this.
-- 4. A review keeps what it was reviewed against; a confirm after another
--    person's change refuses.
-- 5. Rights (owner, 2026-12-24): the capability `ledger_account_put` brings the
--    four rights to read and enter rates and numbers. No role, permission,
--    ledger role or account kind is new. The tax's account rides on
--    "Put account" itself (`taxId`, `taxUse`). An AI employee has a tax right
--    only where the person who asks has it too.
-- 6. One place has a tax name once: two taxes of one name in one code would
--    charge one tax twice.
--
-- Lock order of a confirm: pointer, policy epoch, review, the catalog's
-- advisory lock, then one class of catalog rows (codes in code-ID order, or
-- one registration). An assessment takes codes, then registrations, FOR SHARE.

CREATE TABLE platform.tax_places (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  jurisdiction_id text NOT NULL CHECK (jurisdiction_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 120),
  PRIMARY KEY (tenant_id, environment_id, jurisdiction_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE UNIQUE INDEX tax_places_one_name ON platform.tax_places (tenant_id, environment_id, lower(btrim(label)));
INSERT INTO platform.tax_places(tenant_id, environment_id, jurisdiction_id, label)
  SELECT used.tenant_id, used.environment_id, j.jurisdiction_id, j.label
    FROM (SELECT tenant_id, environment_id, jurisdiction_id FROM platform.tax_components
          UNION SELECT tenant_id, environment_id, jurisdiction_id FROM platform.tax_registrations) used
    JOIN platform.tax_jurisdictions j USING (jurisdiction_id);
ALTER TABLE platform.tax_components DROP CONSTRAINT tax_components_jurisdiction_id_fkey,
  ADD CONSTRAINT tax_components_place FOREIGN KEY (tenant_id, environment_id, jurisdiction_id) REFERENCES platform.tax_places;
ALTER TABLE platform.tax_registrations DROP CONSTRAINT tax_registrations_jurisdiction_id_fkey,
  ADD CONSTRAINT tax_registrations_place FOREIGN KEY (tenant_id, environment_id, jurisdiction_id) REFERENCES platform.tax_places;
ALTER TABLE platform.document_tax_component_totals DROP CONSTRAINT document_tax_component_totals_jurisdiction_id_fkey,
  ADD CONSTRAINT document_tax_component_totals_place FOREIGN KEY (tenant_id, environment_id, jurisdiction_id)
    REFERENCES platform.tax_places;

CREATE FUNCTION north_star_internal.tax_place_known() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  INSERT INTO platform.tax_places(tenant_id, environment_id, jurisdiction_id, label)
    SELECT NEW.tenant_id, NEW.environment_id, j.jurisdiction_id, j.label FROM platform.tax_jurisdictions j
      WHERE j.jurisdiction_id = NEW.jurisdiction_id ON CONFLICT DO NOTHING;
  IF NOT EXISTS (SELECT FROM platform.tax_places p
      WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (NEW.tenant_id, NEW.environment_id, NEW.jurisdiction_id))
    THEN RAISE EXCEPTION 'tax.placeUnknown'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER tax_components_place_known BEFORE INSERT ON platform.tax_components
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_place_known();
CREATE TRIGGER tax_registrations_place_known BEFORE INSERT ON platform.tax_registrations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_place_known();

ALTER TABLE platform.tax_catalog_versions DROP CONSTRAINT tax_catalog_versions_one_per_day;
CREATE UNIQUE INDEX tax_components_one_name
  ON platform.tax_components (tenant_id, environment_id, jurisdiction_id, lower(btrim(label)));

-- An ID in any spelling PostgreSQL reads; null when it is none.
CREATE FUNCTION north_star_internal.tax_id(spelled text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN pg_input_is_valid(spelled, 'uuid') THEN spelled::uuid END
$$;

-- 0072's check, with ledger_may's clause (0157): an AI employee acts within the
-- grants of the person who asked, in the company it was opened for. A right for
-- the whole group needs a person who holds it for the whole group.
CREATE OR REPLACE FUNCTION north_star_internal.tax_granted(company uuid, permission text, scope text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (g.permission_id, g.resource_id) = (permission, 'northstar.tax:capability.tax_catalog')
      AND CASE scope WHEN 'any' THEN true
        WHEN 'tenant' THEN m.legal_entity_id IS NULL
        ELSE (m.legal_entity_id IS NULL OR m.legal_entity_id = company) END
      AND (NOT platform.is_ai_employee(m.tenant_id, m.environment_id, m.principal_id)
        OR EXISTS (
          SELECT FROM platform.ai_employee_issuances i
          WHERE (i.tenant_id, i.environment_id, i.principal_id) = (m.tenant_id, m.environment_id, m.principal_id)
            AND i.issuance_id = nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid
            AND (scope IN ('any', 'tenant') OR i.company_id = company)
            AND platform.ai_employee_may_act(i.issuance_id, i.human_id, i.company_id)
            AND EXISTS (
              SELECT FROM platform.ai_employee_person_grants(i.issuance_id, permission, 'northstar.tax:capability.tax_catalog') asker
              WHERE asker.legal_entity_id IS NULL OR (scope <> 'tenant' AND asker.legal_entity_id = i.company_id)
            )
        )))
$$;

-- The day of the newest live bill that carries this tax, this registration or
-- this place; null when none does.
CREATE FUNCTION north_star_internal.tax_live_bill(t uuid, e uuid, named_tax text, named_registration uuid, named_place text) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT max(a.tax_point) FROM platform.document_tax_component_totals c
    JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
    WHERE (c.tenant_id, c.environment_id) = (t, e)
      AND (c.component_id = named_tax OR c.registration_id = named_registration OR c.jurisdiction_id = named_place)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
        WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id))
$$;

-- Storage's own guard of a printed fact: a tax or a place changes nothing but
-- its name, a registration its number, and none of them under a live bill.
CREATE FUNCTION north_star_internal.tax_printed_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE billed date; BEGIN
  IF TG_TABLE_NAME = 'tax_registrations' THEN
    billed := north_star_internal.tax_live_bill(OLD.tenant_id, OLD.environment_id, NULL, OLD.registration_id, NULL);
    IF billed IS NOT NULL THEN RAISE EXCEPTION 'tax.numberOnBill' USING DETAIL = billed::text; END IF;
    RETURN NEW; END IF;
  IF to_jsonb(NEW) - 'label' <> to_jsonb(OLD) - 'label' OR NEW.label = OLD.label THEN
    RAISE EXCEPTION 'tax.appendOnly' USING ERRCODE = '55000'; END IF;
  IF TG_TABLE_NAME = 'tax_places' THEN
    billed := north_star_internal.tax_live_bill(OLD.tenant_id, OLD.environment_id, NULL, NULL, OLD.jurisdiction_id);
    IF billed IS NOT NULL THEN RAISE EXCEPTION 'tax.placeOnBill' USING DETAIL = billed::text; END IF;
  ELSE
    billed := north_star_internal.tax_live_bill(OLD.tenant_id, OLD.environment_id, OLD.component_id, NULL, NULL);
    IF billed IS NOT NULL THEN RAISE EXCEPTION 'tax.nameOnBill' USING DETAIL = billed::text; END IF; END IF;
  RETURN NEW; END $$;
DROP TRIGGER tax_components_append_only ON platform.tax_components;
CREATE TRIGGER tax_components_append_only BEFORE DELETE OR TRUNCATE
  ON platform.tax_components FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER tax_components_name_only BEFORE UPDATE
  ON platform.tax_components FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_printed_guard();
CREATE TRIGGER tax_places_append_only BEFORE DELETE OR TRUNCATE
  ON platform.tax_places FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();
CREATE TRIGGER tax_places_name_only BEFORE UPDATE
  ON platform.tax_places FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_printed_guard();
CREATE TRIGGER tax_registrations_number_guard BEFORE UPDATE ON platform.tax_registrations
  FOR EACH ROW WHEN (NEW.registration_number IS DISTINCT FROM OLD.registration_number)
  EXECUTE FUNCTION north_star_internal.tax_printed_guard();

ALTER TABLE platform.tax_catalog_receipts DROP CONSTRAINT tax_catalog_receipts_action_check,
  ADD CONSTRAINT tax_catalog_receipts_action_check
    CHECK (action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'starter'));
ALTER TABLE platform.tax_catalog_reviews DROP CONSTRAINT tax_catalog_reviews_action_check,
  ADD CONSTRAINT tax_catalog_reviews_action_check
    CHECK (action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber')),
  ADD COLUMN seen jsonb;

-- 0081's guard, now telling the day of the bill.
CREATE OR REPLACE FUNCTION north_star_internal.tax_version_after_assessed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ DECLARE billed date; BEGIN
  SELECT max(a.tax_point) INTO billed FROM platform.document_tax_lines l
      JOIN platform.document_tax_assessments a USING (tenant_id, environment_id, assessment_id)
      WHERE (l.tenant_id, l.environment_id, l.code_id) = (NEW.tenant_id, NEW.environment_id, NEW.code_id)
        AND a.tax_point >= NEW.effective_from
        AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w
          WHERE (w.tenant_id, w.environment_id, w.assessment_id) = (a.tenant_id, a.environment_id, a.assessment_id));
  IF billed IS NOT NULL THEN
    RAISE EXCEPTION 'tax.versionBeforeAssessed' USING DETAIL = billed::text; END IF;
  RETURN NEW; END $$;

-- 0072's setter: the newest version wins, and a second name for a tax refuses.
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
          AND part - 'componentId' - 'jurisdictionId' - 'label' - 'ratePercent' - 'recoverablePercent' = '{}'::jsonb
          AND jsonb_typeof(part->'componentId') = 'string' AND jsonb_typeof(part->'jurisdictionId') = 'string'
          AND jsonb_typeof(part->'label') = 'string'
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
          rate_percent, recoverable_percent)
        VALUES (t, e, held_code.code_id, next_version, held.component_id, (part->>'ratePercent')::numeric,
          (part->>'recoverablePercent')::numeric); END LOOP;
    UPDATE platform.tax_catalog_codes SET latest_version = next_version
      WHERE (tenant_id, environment_id, code_id) = (t, e, held_code.code_id); END IF;
  RETURN jsonb_build_object('codeId', held_code.code_id, 'version', next_version); END $$;

-- A place a person names: {label}, or {placeId, label} to correct its name.
CREATE FUNCTION north_star_internal.tax_put_place(t uuid, e uuid, proposal jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen text; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'placeId' - 'label' = '{}'::jsonb
      AND (NOT proposal ? 'placeId' OR jsonb_typeof(proposal->'placeId') = 'string')
      AND jsonb_typeof(proposal->'label') = 'string'
      AND length(btrim(proposal->>'label')) BETWEEN 1 AND 120) IS NOT TRUE THEN RAISE EXCEPTION 'tax.invalidPlace'; END IF; BEGIN
    IF proposal ? 'placeId' THEN
      PERFORM 1 FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id) = (t, e)
        ORDER BY c.code_id FOR UPDATE;
      UPDATE platform.tax_places p SET label = btrim(proposal->>'label')
        WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, proposal->>'placeId')
          AND p.label <> btrim(proposal->>'label') RETURNING p.jurisdiction_id INTO chosen;
      IF chosen IS NULL THEN RAISE EXCEPTION 'tax.nothingToCorrect'; END IF;
    ELSE
      INSERT INTO platform.tax_places(tenant_id, environment_id, jurisdiction_id, label)
        VALUES (t, e, 'place-' || gen_random_uuid()::text, btrim(proposal->>'label')) RETURNING jurisdiction_id INTO chosen; END IF;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'tax.placeNameTaken'; END;
  RETURN jsonb_build_object('placeId', chosen); END $$;

-- Correct a tax's printed name: {componentId, label}. Every code row is locked
-- first: an assessment holds its codes FOR SHARE, so none can be under way.
CREATE FUNCTION north_star_internal.tax_name_tax(t uuid, e uuid, proposal jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen text; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'componentId' - 'label' = '{}'::jsonb
      AND jsonb_typeof(proposal->'componentId') = 'string' AND jsonb_typeof(proposal->'label') = 'string'
      AND length(btrim(proposal->>'label')) BETWEEN 1 AND 120) IS NOT TRUE THEN RAISE EXCEPTION 'tax.invalidComponent'; END IF;
  PERFORM 1 FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id) = (t, e)
    ORDER BY c.code_id FOR UPDATE; BEGIN
    UPDATE platform.tax_components c SET label = btrim(proposal->>'label')
      WHERE (c.tenant_id, c.environment_id, c.component_id) = (t, e, proposal->>'componentId')
        AND c.label <> btrim(proposal->>'label') RETURNING c.component_id INTO chosen;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'tax.taxNameTaken'; END;
  IF chosen IS NULL THEN RAISE EXCEPTION 'tax.nothingToCorrect'; END IF;
  RETURN jsonb_build_object('componentId', chosen); END $$;

-- Correct a mistyped registration number: {registrationId, registrationNumber}.
-- The confirm holds the registration row FOR UPDATE, an assessment FOR SHARE.
CREATE FUNCTION north_star_internal.tax_correct_number(t uuid, e uuid, proposal jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE chosen uuid; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'registrationId' - 'registrationNumber' = '{}'::jsonb
      AND pg_input_is_valid(proposal->>'registrationId', 'uuid') AND jsonb_typeof(proposal->'registrationNumber') = 'string'
      AND length(btrim(proposal->>'registrationNumber')) BETWEEN 1 AND 64) IS NOT TRUE THEN
    RAISE EXCEPTION 'tax.invalidRegistration'; END IF;
  UPDATE platform.tax_registrations g SET registration_number = btrim(proposal->>'registrationNumber')
    WHERE (g.tenant_id, g.environment_id, g.registration_id) = (t, e, (proposal->>'registrationId')::uuid)
      AND g.registration_number <> btrim(proposal->>'registrationNumber') RETURNING g.registration_id INTO chosen;
  IF chosen IS NULL THEN RAISE EXCEPTION 'tax.nothingToCorrect'; END IF;
  RETURN jsonb_build_object('registrationId', chosen); END $$;

-- What a proposal would change, as it stands now. The review keeps it, the
-- confirm compares it, and a correction's receipt keeps it as the prior value.
CREATE FUNCTION north_star_internal.tax_subject_state(t uuid, e uuid, requested_action text, proposal jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE
    WHEN requested_action = 'putCode' THEN (SELECT jsonb_build_object('label', c.label, 'active', c.active, 'version', c.latest_version)
      FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, proposal->>'code'))
    WHEN requested_action = 'putPlace' THEN (SELECT jsonb_build_object('label', p.label)
      FROM platform.tax_places p WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, proposal->>'placeId'))
    WHEN requested_action = 'nameTax' THEN (SELECT jsonb_build_object('label', k.label)
      FROM platform.tax_components k WHERE (k.tenant_id, k.environment_id, k.component_id) = (t, e, proposal->>'componentId'))
    WHEN proposal ? 'registrationId' THEN (SELECT jsonb_build_object('registrationNumber', g.registration_number, 'effectiveTo', g.effective_to)
      FROM platform.tax_registrations g WHERE (g.tenant_id, g.environment_id) = (t, e)
        AND g.registration_id = north_star_internal.tax_id(proposal->>'registrationId'))
    ELSE (SELECT jsonb_agg(jsonb_build_object('registrationId', g.registration_id, 'registrationNumber', g.registration_number,
          'effectiveFrom', g.effective_from, 'effectiveTo', g.effective_to) ORDER BY g.registration_id)
      FROM platform.tax_registrations g WHERE (g.tenant_id, g.environment_id, g.jurisdiction_id) = (t, e, proposal->>'jurisdictionId')
        AND g.company_id = north_star_internal.tax_id(proposal->>'companyId')) END, '{}'::jsonb)
$$;

-- The versions a new one puts out of use altogether (they start on its day or
-- later), so the person confirms that too and a planned later rate never
-- disappears unseen.
CREATE FUNCTION north_star_internal.tax_replaced_versions(t uuid, e uuid, requested_action text, proposal jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object('replaces', jsonb_agg(jsonb_build_object('version', v.version,
        'effectiveFrom', v.effective_from::text) ORDER BY v.version))
      FROM platform.tax_catalog_codes c JOIN platform.tax_catalog_versions v USING (tenant_id, environment_id, code_id)
      WHERE requested_action = 'putCode' AND (c.tenant_id, c.environment_id, c.code) = (t, e, proposal->>'code')
        AND CASE WHEN proposal#>>'{version,effectiveFrom}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
              AND pg_input_is_valid(proposal#>>'{version,effectiveFrom}', 'date')
            THEN v.effective_from >= (proposal#>>'{version,effectiveFrom}')::date ELSE false END
        AND NOT EXISTS (SELECT FROM platform.tax_catalog_versions w
          WHERE (w.tenant_id, w.environment_id, w.code_id) = (v.tenant_id, v.environment_id, v.code_id)
            AND w.version > v.version AND w.effective_from <= v.effective_from)
      HAVING count(*) > 0), '{}'::jsonb)
$$;

-- 0072's authority: places and names are shared like codes; a number's
-- company is the stored row's.
CREATE OR REPLACE FUNCTION north_star_internal.tax_may_write(requested_action text, proposal jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid; BEGIN
  IF requested_action IN ('putCode', 'putPlace', 'nameTax') THEN
    RETURN north_star_internal.tax_granted(NULL, 'northstar.tax:permission.tax_catalog_write', 'tenant'); END IF;
  IF proposal ? 'registrationId' THEN
    IF pg_input_is_valid(proposal->>'registrationId', 'uuid') THEN
      SELECT g.company_id INTO company FROM platform.tax_registrations g
        WHERE (g.tenant_id, g.environment_id, g.registration_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), (proposal->>'registrationId')::uuid); END IF;
  ELSIF pg_input_is_valid(proposal->>'companyId', 'uuid') THEN company := (proposal->>'companyId')::uuid; END IF;
  RETURN company IS NOT NULL
    AND north_star_internal.tax_granted(company, 'northstar.tax:permission.registration_write', 'company'); END $$;

CREATE OR REPLACE FUNCTION platform.tax_review(released uuid, expected_fence bigint, requested_action text, proposal jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  review uuid := gen_random_uuid(); digest text; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND p IS NOT NULL AND requested_action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber')
      AND jsonb_typeof(proposal) = 'object' AND octet_length(proposal::text) <= 16384) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.unavailable'; END IF;
  -- From here on an ID has one spelling: it is reviewed, digested and kept so.
  SELECT proposal || coalesce(jsonb_object_agg(k, north_star_internal.tax_id(proposal->>k)), '{}'::jsonb) INTO proposal
    FROM unnest(ARRAY['registrationId', 'companyId']) k WHERE north_star_internal.tax_id(proposal->>k) IS NOT NULL;
  PERFORM FROM platform.active_release_pointers
    WHERE (tenant_id, environment_id, release_id, fence) = (t, e, released, expected_fence);
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.staleRelease'; END IF;
  IF NOT north_star_internal.tax_may_write(requested_action, proposal) THEN
    RAISE EXCEPTION 'tax.writeDenied' USING ERRCODE = '42501'; END IF;
  IF requested_action = 'putRegistration' AND NOT proposal ? 'registrationId'
     AND NOT north_star_internal.tax_company_live((proposal->>'companyId')::uuid, false) THEN
    RAISE EXCEPTION 'tax.companyUnavailable'; END IF;
  digest := encode(sha256(convert_to(requested_action || chr(10) || proposal::text, 'UTF8')), 'hex');
  INSERT INTO platform.tax_catalog_reviews(tenant_id, environment_id, review_id, principal_id, release_id, fence,
      action, proposal, digest, seen)
    VALUES (t, e, review, p, released, expected_fence, requested_action, proposal, digest,
      north_star_internal.tax_subject_state(t, e, requested_action, proposal));
  RETURN jsonb_build_object('reviewId', review, 'digest', digest, 'action', requested_action, 'proposal', proposal)
    || north_star_internal.tax_replaced_versions(t, e, requested_action, proposal); END $$;

CREATE OR REPLACE FUNCTION platform.tax_confirm(review uuid, reviewed_digest text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  r platform.tax_catalog_reviews; receipt uuid := gen_random_uuid(); state jsonb; done jsonb; refused_by text; BEGIN
  SELECT * INTO r FROM platform.tax_catalog_reviews
    WHERE (tenant_id, environment_id, review_id, principal_id) = (t, e, review, p);
  IF NOT FOUND OR r.digest IS DISTINCT FROM reviewed_digest THEN RAISE EXCEPTION 'tax.reviewUnavailable'; END IF;
  PERFORM FROM platform.active_release_pointers
    WHERE (tenant_id, environment_id, release_id, fence) = (t, e, r.release_id, r.fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.staleRelease'; END IF;
  PERFORM platform.lock_current_policy_epoch(t, e);
  SELECT * INTO r FROM platform.tax_catalog_reviews
    WHERE (tenant_id, environment_id, review_id) = (t, e, review) AND consumed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.reviewUnavailable'; END IF;
  -- One catalog change at a time in a company group: the second waits here, and
  -- then finds that what it was reviewed against has changed.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.tax-catalog:' || t::text || ':' || e::text, 0));
  IF r.proposal ? 'registrationId' AND pg_input_is_valid(r.proposal->>'registrationId', 'uuid') THEN
    PERFORM FROM platform.tax_registrations g
      WHERE (g.tenant_id, g.environment_id, g.registration_id) = (t, e, (r.proposal->>'registrationId')::uuid) FOR UPDATE; END IF;
  IF NOT north_star_internal.tax_may_write(r.action, r.proposal) THEN
    RAISE EXCEPTION 'tax.writeDenied' USING ERRCODE = '42501'; END IF;
  state := north_star_internal.tax_subject_state(t, e, r.action, r.proposal);
  IF state IS DISTINCT FROM r.seen THEN RAISE EXCEPTION 'tax.changedSinceReview'; END IF;
  UPDATE platform.tax_catalog_reviews SET consumed_at = clock_timestamp()
    WHERE (tenant_id, environment_id, review_id) = (t, e, review);
  INSERT INTO platform.tax_catalog_receipts(tenant_id, environment_id, receipt_id, principal_id, release_id, fence,
      action, digest, details)
    VALUES (t, e, receipt, p, r.release_id, r.fence, r.action, r.digest,
      r.proposal || CASE WHEN r.action IN ('nameTax', 'correctNumber') OR r.proposal ? 'placeId'
        THEN jsonb_build_object('prior', state) ELSE '{}'::jsonb END); BEGIN
  CASE r.action
    WHEN 'putCode' THEN done := north_star_internal.tax_put_code(t, e, r.proposal, receipt);
    WHEN 'putPlace' THEN done := north_star_internal.tax_put_place(t, e, r.proposal);
    WHEN 'nameTax' THEN done := north_star_internal.tax_name_tax(t, e, r.proposal);
    WHEN 'correctNumber' THEN done := north_star_internal.tax_correct_number(t, e, r.proposal);
    ELSE done := north_star_internal.tax_put_registration(t, e, r.proposal, receipt); END CASE;
  EXCEPTION
    WHEN exclusion_violation THEN RAISE EXCEPTION 'tax.registrationOverlap';
    -- A value that only the table refuses (a rate above 100, a code in small
    -- letters, a last day on or before the first) still has its reason.
    WHEN check_violation THEN GET STACKED DIAGNOSTICS refused_by = TABLE_NAME;
      CASE refused_by
        WHEN 'tax_catalog_codes' THEN RAISE EXCEPTION 'tax.invalidCode';
        WHEN 'tax_components', 'tax_catalog_version_components' THEN RAISE EXCEPTION 'tax.invalidComponent';
        WHEN 'tax_registrations' THEN RAISE EXCEPTION 'tax.invalidRegistration';
        ELSE RAISE; END CASE; END;
  RETURN done || jsonb_build_object('receiptId', receipt); END $$;

-- 0072's and 0081's readings, with the newest version in force on the day.
CREATE OR REPLACE FUNCTION platform.tax_read_codes(at date)
RETURNS TABLE (code_id uuid, code text, label text, version integer, effective_from date, components jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF at IS NULL OR NOT north_star_internal.tax_granted(NULL, 'northstar.tax:permission.tax_catalog_read', 'any') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT c.code_id, c.code, c.label, v.version, v.effective_from,
      coalesce((SELECT jsonb_agg(jsonb_build_object('componentId', k.component_id, 'jurisdictionId', x.jurisdiction_id,
          'ratePercent', k.rate_percent::text, 'recoverablePercent', k.recoverable_percent::text) ORDER BY k.component_id)
        FROM platform.tax_catalog_version_components k JOIN platform.tax_components x USING (tenant_id, environment_id, component_id)
        WHERE (k.tenant_id, k.environment_id, k.code_id, k.version) = (c.tenant_id, c.environment_id, c.code_id, v.version)),
        '[]'::jsonb)
    FROM platform.tax_catalog_codes c
    CROSS JOIN LATERAL (SELECT w.version, w.effective_from FROM platform.tax_catalog_versions w
      WHERE (w.tenant_id, w.environment_id, w.code_id) = (c.tenant_id, c.environment_id, c.code_id)
        AND w.effective_from <= at ORDER BY w.version DESC LIMIT 1) v
    WHERE c.tenant_id = t AND c.environment_id = e AND c.active
    ORDER BY c.code; END $$;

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
          'ratePercent', k.rate_percent::text, 'recoverablePercent', k.recoverable_percent::text) ORDER BY k.component_id)
        FROM platform.tax_catalog_version_components k JOIN platform.tax_components x USING (tenant_id, environment_id, component_id)
        WHERE (k.tenant_id, k.environment_id, k.code_id, k.version) = (t, e, held.code_id, v.version)), '[]'::jsonb)
    FROM platform.tax_catalog_versions v
    WHERE (v.tenant_id, v.environment_id, v.code_id) = (t, e, held.code_id) AND v.effective_from <= at
    ORDER BY v.version DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.noVersionInForce'; END IF; END $$;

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

-- Everything the Sales tax page shows for one company, in one snapshot: the
-- shared places, taxes and codes with every version, this company's own
-- numbers, and who entered what. A version that `counts` = false is in force
-- on no day: a newer one starts on or before its day. Another company's
-- number or its receipts are never in it.
CREATE FUNCTION platform.tax_settings_read(company uuid) RETURNS jsonb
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
                'ratePercent', k.rate_percent::text, 'recoverablePercent', k.recoverable_percent::text)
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

-- The account chosen for each tax in one company, for a person who may set up
-- its accounts; null for anybody else.
CREATE FUNCTION platform.ledger_tax_accounts(company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure',
      'northstar.ledger:capability.books') THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('taxId', b.qualifier,
        'taxUse', CASE b.role_id WHEN 'northstar.ledger:role.tax_payable' THEN 'collected' ELSE 'paid' END,
        'currency', b.currency_code, 'code', a.account_code, 'label', a.label, 'active', a.active)
        ORDER BY b.qualifier, b.role_id, b.currency_code NULLS FIRST), '[]'::jsonb)
      FROM platform.ledger_account_bindings b
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      WHERE (b.tenant_id, b.environment_id, b.company_id) = (north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), company) AND b.qualifier IS NOT NULL) END
$$;

-- "Put account" (0074), which may also choose the account for one tax:
-- taxId, taxUse ('collected' or 'paid') and expectedTaxAccount, the code of the
-- account chosen now (empty for none). Only the two tax roles 0093 already has,
-- and only for a named tax. Without them every step is as it was.
CREATE OR REPLACE FUNCTION platform.ledger_apply_account_put(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; put_epoch text; put_revision bigint; kind_id text;
  was platform.ledger_accounts; put_row platform.ledger_accounts; account uuid;
  component text := nullif(args->>'taxId', ''); tax_role text; prior_tax platform.ledger_accounts; map_version bigint;
  tax_facts jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object'
     OR args - 'code' - 'kind' - 'label' - 'active' - 'expectedLabel' - 'expectedActive'
          - 'taxId' - 'taxUse' - 'expectedTaxAccount' <> '{}'
     OR jsonb_typeof(args->'code') IS DISTINCT FROM 'string' OR btrim(args->>'code') <> args->>'code'
     OR args->>'code' = '' OR length(args->>'code') > 32
     OR jsonb_typeof(args->'kind') IS DISTINCT FROM 'string' OR args->>'kind' !~ '^[a-z][a-z_]*$'
     OR jsonb_typeof(args->'label') IS DISTINCT FROM 'string' OR btrim(args->>'label') = ''
     OR length(args->>'label') > 200
     OR coalesce(args->>'active', '') NOT IN ('yes', 'no')
     OR coalesce(jsonb_typeof(args->'expectedLabel'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'expectedActive'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'taxId'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'expectedTaxAccount'), 'null') NOT IN ('null', 'string')
     OR (component IS NOT NULL AND coalesce(args->>'taxUse', '') NOT IN ('collected', 'paid'))
     OR (component IS NULL AND coalesce(args->>'taxUse', '') || coalesce(args->>'expectedTaxAccount', '') <> '') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  kind_id := 'northstar.ledger:role.' || (args->>'kind');
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_account_put',
    released, expected_fence, operation, request_key, input, channel);
  SELECT put_access.policy_epoch, put_access.revision INTO put_epoch, put_revision
    FROM north_star_internal.ledger_operation_access(company, released, expected_fence, true) put_access;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || put_epoch THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF put_revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  -- Lock 3, FOR SHARE: the books must have started.
  PERFORM FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) AND c.books_start IS NOT NULL
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- The account of one tax (SALES-TAX-T1): the map before the account, the
  -- order ledger_apply_map_put and every Issue take them in.
  IF component IS NOT NULL THEN
    tax_role := CASE args->>'taxUse' WHEN 'collected' THEN 'northstar.ledger:role.tax_payable'
      ELSE 'northstar.ledger:role.tax_recoverable' END;
    IF kind_id <> tax_role THEN RAISE EXCEPTION 'ledger.taxAccountKind'; END IF;
    IF args->>'active' <> 'yes' THEN RAISE EXCEPTION 'ledger.taxAccountInactive'; END IF;
    IF NOT EXISTS (SELECT FROM platform.tax_components c
        WHERE (c.tenant_id, c.environment_id, c.component_id) = (tenant, environment, component)) THEN
      RAISE EXCEPTION 'ledger.taxUnknown'; END IF;
    SELECT m.version INTO map_version FROM platform.ledger_account_maps m
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (tenant, environment, company) FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
    SELECT a.* INTO prior_tax FROM platform.ledger_account_bindings b
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id, b.qualifier)
          = (tenant, environment, company, tax_role, component) AND b.currency_code IS NULL;
    IF prior_tax.account_code IS DISTINCT FROM nullif(args->>'expectedTaxAccount', '') THEN
      RAISE EXCEPTION 'ledger.taxAccountChanged'; END IF; END IF;
  SELECT * INTO was FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, args->>'code')
    FOR UPDATE;
  IF (was.label, CASE WHEN was.active THEN 'yes' WHEN NOT was.active THEN 'no' END)
       IS DISTINCT FROM (nullif(args->>'expectedLabel', ''), nullif(args->>'expectedActive', '')) THEN
    RAISE EXCEPTION 'ledger.priorChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = kind_id) THEN
    RAISE EXCEPTION 'ledger.unknownAccountKind'; END IF;
  account := coalesce(was.account_id, gen_random_uuid()); BEGIN
    PERFORM north_star_internal.ledger_put_account(company, account, args->>'code', kind_id, args->>'label',
      args->>'active' = 'yes');
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'ledger.priorChanged'; END;
  -- The facts as stored, read under the row lock this transaction now holds.
  SELECT * INTO put_row FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (tenant, environment, company, account);
  IF component IS NOT NULL THEN
    INSERT INTO platform.ledger_account_bindings(tenant_id, environment_id, company_id, role_id, qualifier, currency_code, account_id)
      VALUES (tenant, environment, company, tax_role, component, NULL, account)
      ON CONFLICT (tenant_id, environment_id, company_id, role_id, qualifier, currency_code)
      DO UPDATE SET account_id = EXCLUDED.account_id;
    UPDATE platform.ledger_account_maps m SET version = map_version + 1
      WHERE (m.tenant_id, m.environment_id, m.company_id) = (tenant, environment, company);
    INSERT INTO platform.ledger_account_map_receipts
      VALUES (tenant, environment, company, map_version + 1, grant_key, tax_role, component, NULL, prior_tax.account_id, account);
    tax_facts := jsonb_build_array(jsonb_build_object('fact', 'taxAccount',
      'old', prior_tax.account_code, 'new', put_row.account_code)); END IF;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || put_epoch,
    'revision', put_revision, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'accountId', 'old', was.account_id::text, 'new', put_row.account_id::text),
      jsonb_build_object('fact', 'accountCode', 'old', was.account_code, 'new', put_row.account_code),
      jsonb_build_object('fact', 'accountKind', 'old', was.kind_role_id, 'new', put_row.kind_role_id),
      jsonb_build_object('fact', 'accountLabel', 'old', was.label, 'new', put_row.label),
      jsonb_build_object('fact', 'accountActive',
        'old', CASE WHEN was.active THEN 'yes' WHEN NOT was.active THEN 'no' END,
        'new', CASE WHEN put_row.active THEN 'yes' ELSE 'no' END)) || tax_facts); END $$;

INSERT INTO platform.capability_engine_grants(capability_id, binding, permission_id, resource_id) VALUES
  ('northstar.ledger:capability.ledger_account_put', '', 'northstar.tax:permission.tax_catalog_read', 'northstar.tax:capability.tax_catalog'),
  ('northstar.ledger:capability.ledger_account_put', '', 'northstar.tax:permission.tax_catalog_write', 'northstar.tax:capability.tax_catalog'),
  ('northstar.ledger:capability.ledger_account_put', '', 'northstar.tax:permission.registration_read', 'northstar.tax:capability.tax_catalog'),
  ('northstar.ledger:capability.ledger_account_put', '', 'northstar.tax:permission.registration_write', 'northstar.tax:capability.tax_catalog');

ALTER TABLE platform.tax_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.tax_places FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.tax_places FROM PUBLIC, north_star_runtime;
REVOKE ALL ON FUNCTION north_star_internal.tax_place_known(),
  north_star_internal.tax_live_bill(uuid,uuid,text,uuid,text),
  north_star_internal.tax_printed_guard(),
  north_star_internal.tax_put_place(uuid,uuid,jsonb),
  north_star_internal.tax_name_tax(uuid,uuid,jsonb),
  north_star_internal.tax_correct_number(uuid,uuid,jsonb),
  north_star_internal.tax_subject_state(uuid,uuid,text,jsonb),
  north_star_internal.tax_replaced_versions(uuid,uuid,text,jsonb),
  north_star_internal.tax_id(text),
  platform.tax_settings_read(uuid), platform.ledger_tax_accounts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.tax_settings_read(uuid), platform.ledger_tax_accounts(uuid) TO north_star_runtime;
