-- SALES-TAX-T4A: which tax code a line gets, and why
-- (lane-briefs/SALES-TAX-1-DESIGN.md sections 2.2 and 6). Provisional number.
-- No rule, place, kind of line or "taxed or not" is written here: each is data
-- a person enters. The table starts empty.
--
-- 1. A rule belongs to one company: a kind of line (the company's own word), a
--    place and a first day give one tax code, or "no answer from this day". It
--    is only ever added to. On a day, the rule entered last counts among those
--    that start on or before it, as for rates (0296).
-- 2. `tax_rule_lines` is the one answer for every line of one bill, however the
--    line arrived. Its place is that of its source record, else the bill's. The
--    review, the assessment and the post all ask it, so none can differ.
-- 3. What it answered is kept with the bill: rule, day, kind, place, and the
--    reason where a person chose another code. A later rule changes no bill.
-- 4. Rights: a rule is entered by whoever may enter the company's tax numbers
--    (0296). No role, permission, ledger role or account kind is new, and no
--    person is granted anything.
--
-- Lock order of a new rule: that of 0296's confirm, then the company's rule
-- lock, alone. An issue holds that lock shared from its first answer to its
-- end, and takes codes and registrations after it.

CREATE TABLE platform.tax_rules (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, rule_id uuid NOT NULL,
  company_id uuid NOT NULL, version integer NOT NULL CHECK (version > 0),
  kind text NOT NULL CHECK (kind = btrim(kind) AND length(kind) BETWEEN 1 AND 120),
  kind_key text NOT NULL GENERATED ALWAYS AS (lower(btrim(kind))) STORED,
  jurisdiction_id text NOT NULL, effective_from date NOT NULL CHECK (isfinite(effective_from)),
  -- Null: from this day there is no answer, and a line stops again.
  code_id uuid,
  receipt_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, rule_id),
  UNIQUE (tenant_id, environment_id, company_id, version),
  FOREIGN KEY (tenant_id, environment_id, jurisdiction_id) REFERENCES platform.tax_places,
  FOREIGN KEY (tenant_id, environment_id, code_id) REFERENCES platform.tax_catalog_codes (tenant_id, environment_id, code_id),
  FOREIGN KEY (tenant_id, environment_id, receipt_id) REFERENCES platform.tax_catalog_receipts (tenant_id, environment_id, receipt_id)
);
CREATE INDEX tax_rules_answer ON platform.tax_rules
  (tenant_id, environment_id, company_id, jurisdiction_id, kind_key, version DESC);
CREATE TRIGGER tax_rules_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.tax_rules FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();

-- Why one line of an issued bill has its code. `rule_id` null: a person chose
-- the code where no rule answers. `reason` set: a person chose it.
CREATE TABLE platform.document_tax_line_rules (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, assessment_id uuid NOT NULL, line_id uuid NOT NULL,
  line_number text, kind text, place text, rule_id uuid, rule_from date, rule_code text, reason text,
  CHECK (rule_id IS NOT NULL OR reason IS NOT NULL),
  CHECK ((rule_id IS NULL) = (rule_from IS NULL) AND (rule_id IS NULL) = (rule_code IS NULL)),
  PRIMARY KEY (tenant_id, environment_id, assessment_id, line_id),
  FOREIGN KEY (tenant_id, environment_id, assessment_id, line_id) REFERENCES platform.document_tax_lines,
  FOREIGN KEY (tenant_id, environment_id, rule_id) REFERENCES platform.tax_rules
);
CREATE TRIGGER document_tax_line_rules_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON platform.document_tax_line_rules FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();

ALTER TABLE platform.tax_catalog_receipts DROP CONSTRAINT tax_catalog_receipts_action_check,
  ADD CONSTRAINT tax_catalog_receipts_action_check
    CHECK (action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'putRule', 'starter'));
ALTER TABLE platform.tax_catalog_reviews DROP CONSTRAINT tax_catalog_reviews_action_check,
  ADD CONSTRAINT tax_catalog_reviews_action_check
    CHECK (action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'putRule'));

CREATE FUNCTION north_star_internal.tax_rule_lock(company uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT hashtextextended('northstar.tax-rules:' || north_star_internal.trusted_tenant_id()::text || ':'
    || north_star_internal.trusted_environment_id()::text || ':' || company::text, 0)
$$;

-- One more rule: {companyId, kind, placeId, effectiveFrom, code}; `code` null
-- for "no answer from this day".
CREATE FUNCTION north_star_internal.tax_put_rule(t uuid, e uuid, proposal jsonb, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid := north_star_internal.tax_id(proposal->>'companyId'); chosen uuid; rule uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'companyId' - 'kind' - 'placeId' - 'effectiveFrom' - 'code' = '{}'::jsonb
      AND company IS NOT NULL AND jsonb_typeof(proposal->'kind') = 'string' AND length(btrim(proposal->>'kind')) BETWEEN 1 AND 120
      AND jsonb_typeof(proposal->'placeId') = 'string' AND jsonb_typeof(proposal->'effectiveFrom') = 'string'
      AND proposal->>'effectiveFrom' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(proposal->>'effectiveFrom', 'date')
      AND jsonb_typeof(proposal->'code') IN ('string', 'null')) IS NOT TRUE THEN RAISE EXCEPTION 'tax.invalidRule'; END IF;
  IF NOT north_star_internal.tax_company_live(company, true) THEN RAISE EXCEPTION 'tax.companyUnavailable'; END IF;
  IF NOT EXISTS (SELECT FROM platform.tax_places p WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, proposal->>'placeId'))
    THEN RAISE EXCEPTION 'tax.placeUnknown'; END IF;
  IF proposal->>'code' IS NOT NULL THEN
    SELECT c.code_id INTO chosen FROM platform.tax_catalog_codes c
      WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, proposal->>'code') AND c.active;
    IF chosen IS NULL THEN RAISE EXCEPTION 'tax.ruleCodeUnknown'; END IF; END IF;
  -- Bills that are being issued finish first; the next one reads this rule.
  PERFORM pg_advisory_xact_lock(north_star_internal.tax_rule_lock(company));
  INSERT INTO platform.tax_rules(tenant_id, environment_id, rule_id, company_id, version, kind, jurisdiction_id, effective_from, code_id, receipt_id)
    SELECT t, e, rule, company, coalesce(max(r.version), 0) + 1, btrim(proposal->>'kind'), proposal->>'placeId',
        (proposal->>'effectiveFrom')::date, chosen, receipt
      FROM platform.tax_rules r WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company);
  RETURN jsonb_build_object('ruleId', rule); END $$;

-- 0296's three steps of a change, with one more kind of change.
CREATE OR REPLACE FUNCTION north_star_internal.tax_subject_state(t uuid, e uuid, requested_action text, proposal jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE
    WHEN requested_action = 'putCode' THEN (SELECT jsonb_build_object('label', c.label, 'active', c.active, 'version', c.latest_version)
      FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, proposal->>'code'))
    WHEN requested_action = 'putPlace' THEN (SELECT jsonb_build_object('label', p.label)
      FROM platform.tax_places p WHERE (p.tenant_id, p.environment_id, p.jurisdiction_id) = (t, e, proposal->>'placeId'))
    WHEN requested_action = 'nameTax' THEN (SELECT jsonb_build_object('label', k.label)
      FROM platform.tax_components k WHERE (k.tenant_id, k.environment_id, k.component_id) = (t, e, proposal->>'componentId'))
    WHEN requested_action = 'putRule' THEN (SELECT jsonb_build_object('newest', max(r.version))
      FROM platform.tax_rules r WHERE (r.tenant_id, r.environment_id, r.jurisdiction_id, r.kind_key) =
          (t, e, proposal->>'placeId', lower(btrim(proposal->>'kind')))
        AND r.company_id = north_star_internal.tax_id(proposal->>'companyId'))
    WHEN proposal ? 'registrationId' THEN (SELECT jsonb_build_object('registrationNumber', g.registration_number, 'effectiveTo', g.effective_to)
      FROM platform.tax_registrations g WHERE (g.tenant_id, g.environment_id) = (t, e)
        AND g.registration_id = north_star_internal.tax_id(proposal->>'registrationId'))
    ELSE (SELECT jsonb_agg(jsonb_build_object('registrationId', g.registration_id, 'registrationNumber', g.registration_number,
          'effectiveFrom', g.effective_from, 'effectiveTo', g.effective_to) ORDER BY g.registration_id)
      FROM platform.tax_registrations g WHERE (g.tenant_id, g.environment_id, g.jurisdiction_id) = (t, e, proposal->>'jurisdictionId')
        AND g.company_id = north_star_internal.tax_id(proposal->>'companyId')) END, '{}'::jsonb)
$$;

CREATE OR REPLACE FUNCTION platform.tax_review(released uuid, expected_fence bigint, requested_action text, proposal jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  review uuid := gen_random_uuid(); digest text; BEGIN
  IF (t IS NOT NULL AND e IS NOT NULL AND p IS NOT NULL AND requested_action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'putRule')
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
  IF (requested_action = 'putRule' OR requested_action = 'putRegistration' AND NOT proposal ? 'registrationId')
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
    WHEN 'putRule' THEN done := north_star_internal.tax_put_rule(t, e, r.proposal, receipt);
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

-- The rule that counts on one day among those entered up to `entered` (null:
-- all of them); no row when none does.
CREATE FUNCTION north_star_internal.tax_rule_on(company uuid, asked_kind text, asked_place text, point date, entered timestamptz)
RETURNS TABLE (rule_id uuid, effective_from date, code text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.rule_id, r.effective_from, c.code FROM (SELECT * FROM platform.tax_rules x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.jurisdiction_id, x.kind_key) =
          (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, asked_place, lower(btrim(asked_kind)))
        AND x.effective_from <= point AND (entered IS NULL OR x.recorded_at <= entered)
      ORDER BY x.version DESC LIMIT 1) r
    LEFT JOIN platform.tax_catalog_codes c USING (tenant_id, environment_id, code_id)
$$;

-- One stored text of one record, by its field; null when it is blank.
CREATE FUNCTION north_star_internal.tax_stored_text(storage jsonb, entity text, field text, record uuid) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE stored jsonb; physical text; value text; BEGIN
  SELECT s INTO stored FROM jsonb_array_elements(storage->'entities') s WHERE s->>'entityId' = entity;
  SELECT c->>'physicalName' INTO physical FROM jsonb_array_elements(stored->'columns') c WHERE c->>'canonicalFieldId' = field;
  IF physical IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3)',
      physical, stored->>'physicalTableName') INTO value
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record;
  RETURN nullif(btrim(value), ''); END $$;

-- The record one record is a line of: {entityId, recordId}; null for no line.
CREATE FUNCTION north_star_internal.tax_parent_of(storage jsonb, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE link jsonb; parent uuid; BEGIN
  SELECT r INTO link FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'sourceEntityId' = entity AND r->>'ownership' = 'parentScopedChild' AND r#>>'{relationColumn,physicalName}' IS NOT NULL
    ORDER BY r->>'relationId' LIMIT 1;
  IF link IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3)',
      link#>>'{relationColumn,physicalName}', (SELECT s->>'physicalTableName' FROM jsonb_array_elements(storage->'entities') s
        WHERE s->>'entityId' = entity)) INTO parent
    USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), record;
  RETURN CASE WHEN parent IS NOT NULL THEN jsonb_build_object('entityId', link->>'targetEntityId', 'recordId', parent) END; END $$;

-- The places what one bill line was drafted from says: each source's own, else
-- that of the record it is a line of. A record named beside its own line is not
-- asked twice, so a line's place comes before its order's.
CREATE FUNCTION north_star_internal.tax_source_places(storage jsonb, places jsonb, sources jsonb) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH named AS (SELECT s->>'entityId' AS entity, (s->>'recordId')::uuid AS record,
      north_star_internal.tax_parent_of(storage, s->>'entityId', (s->>'recordId')::uuid) AS parent
    FROM jsonb_array_elements(coalesce(sources, '[]')) s WHERE places IS NOT NULL)
  SELECT array_agg(DISTINCT said.place) FROM named n CROSS JOIN LATERAL (SELECT coalesce(
      (SELECT north_star_internal.tax_stored_text(storage, n.entity, p->>'fieldId', n.record)
        FROM jsonb_array_elements(places) p WHERE p->>'entityId' = n.entity),
      (SELECT north_star_internal.tax_stored_text(storage, n.parent->>'entityId', p->>'fieldId', (n.parent->>'recordId')::uuid)
        FROM jsonb_array_elements(places) p WHERE p->>'entityId' = n.parent->>'entityId')) AS place) said
    WHERE said.place IS NOT NULL AND NOT EXISTS (SELECT FROM named line WHERE (line.parent->>'recordId')::uuid = n.record)
$$;

-- The answer for each live line of one bill, in the order of their IDs:
-- {lineId, number, kind, place, code, ruleId, ruleFrom, ruleCode, reason} and,
-- where a line has no answer, `problem` with what it is about in `named`.
CREATE FUNCTION north_star_internal.tax_rule_lines(binding jsonb, storage jsonb, item_id uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; tax jsonb := binding->'tax'; rules jsonb := binding#>'{tax,rules}';
  names jsonb; stored jsonb; one record; point date; bill_place text; answers jsonb := '[]';
  said text[]; place_id text; place_label text; problem text; named text; rule record; before record; answer jsonb; BEGIN
  point := north_star_internal.ledger_civil_date(coalesce(
    north_star_internal.tax_stored_text(storage, item->>'entityId', tax->>'taxPointFieldId', item_id),
    north_star_internal.tax_stored_text(storage, item->>'entityId', tax->>'documentDateFieldId', item_id)));
  bill_place := north_star_internal.tax_stored_text(storage, item->>'entityId', rules->>'placeFieldId', item_id);
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.record_id), ''[]'') FROM north_star_module.%I l
      WHERE (l.tenant_id, l.environment_id, l.legal_entity_id, l.%I) = ($1, $2, $3, $4) AND l.archived_at IS NULL',
      names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}']) INTO stored USING t, e, company, item_id;
  FOR one IN SELECT (l->>'record_id')::uuid AS line_id,
        nullif(btrim(l->>(names#>>ARRAY['at', tax->>'lineTaxCodeFieldId'])), '') AS code,
        nullif(btrim(l->>(names#>>ARRAY['at', rules->>'lineKindFieldId'])), '') AS kind,
        nullif(btrim(l->>(names#>>ARRAY['at', rules->>'lineReasonFieldId'])), '') AS reason,
        l->>(names#>>ARRAY['at', rules->>'lineNumberFieldId']) AS number, s.sources,
        -- A line typed by a person was drafted when it was first saved.
        coalesce(s.supplied_at, (SELECT min(d.recorded_at) FROM platform.trust_business_change_documents d
          WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, item#>>'{lines,entityId}', l->>'record_id'))) AS drafted
      FROM jsonb_array_elements(stored) l
      LEFT JOIN platform.open_item_supplied_lines s ON (s.tenant_id, s.environment_id, s.line_id) = (t, e, (l->>'record_id')::uuid)
        AND s.released_at IS NULL LOOP
    problem := NULL; named := NULL; place_id := NULL; place_label := NULL;
    -- The place: what the line was drafted from says it, else the bill does.
    said := coalesce(north_star_internal.tax_source_places(storage, rules->'sources', one.sources), CASE WHEN bill_place IS NULL THEN '{}'::text[] ELSE ARRAY[bill_place] END);
    IF point IS NULL THEN problem := 'date';
    ELSIF one.kind IS NULL THEN problem := 'kind';
    ELSIF cardinality(said) = 0 THEN problem := 'place';
    ELSIF (SELECT count(DISTINCT lower(p)) FROM unnest(said) p) > 1 THEN problem := 'places'; named := array_to_string(said, ', ');
    ELSE
      SELECT p.jurisdiction_id, p.label INTO place_id, place_label FROM platform.tax_places p
        WHERE (p.tenant_id, p.environment_id) = (t, e) AND lower(btrim(p.label)) = lower(said[1]);
      IF place_id IS NULL THEN problem := 'placeUnknown'; named := said[1]; END IF; END IF;
    SELECT * INTO rule FROM north_star_internal.tax_rule_on(company, one.kind, place_id, point, NULL);
    IF problem IS NULL AND rule.code IS NULL THEN problem := 'rule'; END IF;
    answer := jsonb_build_object('lineId', one.line_id, 'number', one.number, 'kind', one.kind, 'place', coalesce(place_label, said[1]),
      'code', one.code, 'ruleId', NULL, 'ruleFrom', NULL, 'ruleCode', NULL, 'reason', NULL);
    IF rule.code IS NOT NULL THEN
      answer := answer || jsonb_build_object('ruleId', rule.rule_id, 'ruleFrom', rule.effective_from::text, 'ruleCode', rule.code); END IF;
    IF one.code IS NOT NULL AND one.reason IS NOT NULL AND one.code IS DISTINCT FROM rule.code THEN
      -- A person's own choice, with its reason: it stands without a rule too.
      answer := answer || jsonb_build_object('reason', one.reason); problem := NULL;
    ELSIF problem IS NULL AND one.code IS NULL THEN
      SELECT * INTO before FROM north_star_internal.tax_rule_on(company, one.kind, place_id, point, one.drafted);
      IF before.code <> rule.code THEN problem := 'changed'; named := before.code;
      ELSE answer := answer || jsonb_build_object('code', rule.code); END IF;
    ELSIF problem IS NULL AND one.code <> rule.code THEN problem := 'differs'; named := one.code; END IF;
    IF problem IS NOT NULL THEN
      answer := answer || jsonb_build_object('code', NULL, 'problem', problem, 'named', named); END IF;
    answers := answers || answer; END LOOP;
  RETURN answers; END $$;

-- The active issue operation of a document type that works with rules.
CREATE FUNCTION north_star_internal.tax_rules_operation(released uuid, entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('permissionId', x.op->>'permissionId', 'binding', x.binding) FROM (
    SELECT o AS op, CASE WHEN o#>>'{openItem,bindingVersion}' IN ('openItem.issueApply/v1', 'openItem.issueApply/v2')
        THEN o#>'{openItem,issue}' ELSE o->'openItem' END AS binding
      FROM platform.active_release_pointers p, jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o
      WHERE (p.tenant_id, p.environment_id, p.release_id) =
          (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), released)
        AND o->>'lifecycle' = 'active' AND o#>>'{effect,capability,targetId}' = 'northstar.openitem:capability.open_item_issue') x
    WHERE x.binding#>>'{item,entityId}' = entity AND x.binding#>'{tax,rules}' IS NOT NULL
    ORDER BY x.op->>'operationId' LIMIT 1
$$;

-- The answers of one draft, for a person who may issue it. No rule of the
-- company can be entered from here until the end of the transaction.
CREATE FUNCTION platform.open_item_tax_answers(released uuid, entity text, item_id uuid, company uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE op jsonb := north_star_internal.tax_rules_operation(released, entity); BEGIN
  IF op IS NULL OR NOT north_star_internal.ledger_may(company, op->>'permissionId', entity) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.tax_rule_lock(company));
  RETURN north_star_internal.tax_rule_lines(op->'binding', north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'), item_id, company); END $$;

-- Keep why each line of the bill being issued has its code. It is asked anew
-- here and must be what was assessed, so the caller cannot tell another story.
CREATE FUNCTION platform.open_item_keep_tax_rules(grant_key uuid, company uuid, record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; assessed uuid; answers jsonb; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, g.capability_id);
  SELECT a.assessment_id INTO assessed FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id, a.invocation_id, a.company_id)
        = (t, e, binding#>>'{item,entityId}', record, g.invocation_id, company);
  IF assessed IS NULL OR binding#>'{tax,rules}' IS NULL THEN RAISE EXCEPTION 'openItem.taxUnbound'; END IF;
  answers := north_star_internal.tax_rule_lines(binding, north_star_internal.ledger_release_projection(g.release_id,
    'northstar.compiler:projection-family.storage-target'), record, company);
  IF EXISTS (SELECT FROM jsonb_array_elements(answers) l FULL JOIN
      (SELECT d.line_id, c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id, environment_id, code_id)
        WHERE (d.tenant_id, d.environment_id, d.assessment_id) = (t, e, assessed)) d ON d.line_id = (l->>'lineId')::uuid
      WHERE d.code IS NULL OR d.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'tax.ruleChanged'; END IF;
  INSERT INTO platform.document_tax_line_rules(tenant_id, environment_id, assessment_id, line_id, line_number, kind, place, rule_id, rule_from, rule_code, reason)
    SELECT t, e, assessed, (l->>'lineId')::uuid, l->>'number', l->>'kind', l->>'place', (l->>'ruleId')::uuid, (l->>'ruleFrom')::date, l->>'ruleCode', l->>'reason'
      FROM jsonb_array_elements(answers) l; END $$;

-- 0262's facts, where a type works with rules: each line has the code of its
-- answer. Once a bill is issued, that is the kept one, whatever the rules say
-- later. A line without an answer has no code, which every reader refuses.
ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_typed_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE facts jsonb := north_star_internal.open_item_post_typed_facts(binding, storage, item_id, company); codes jsonb; BEGIN
  IF binding#>'{tax,rules}' IS NULL OR facts IS NULL THEN RETURN facts; END IF;
  SELECT jsonb_object_agg(d.line_id, c.code) INTO codes FROM platform.document_tax_line_rules r
    JOIN platform.document_tax_lines d USING (tenant_id, environment_id, assessment_id, line_id)
    JOIN platform.tax_catalog_codes c USING (tenant_id, environment_id, code_id)
    WHERE (r.tenant_id, r.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND r.assessment_id = north_star_internal.tax_live_assessment(company, binding#>>'{item,entityId}', item_id);
  IF codes IS NULL THEN
    SELECT jsonb_object_agg(l->>'lineId', l->'code') INTO codes
      FROM jsonb_array_elements(north_star_internal.tax_rule_lines(binding, storage, item_id, company)) l; END IF;
  RETURN jsonb_set(facts, '{lines}', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('code', codes->(l->>'lineId')) ORDER BY n), '[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS lines(l, n))); END $$;

-- The rules of one company, newest first, for the Sales tax page.
CREATE FUNCTION platform.tax_rules_read(company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF company IS NULL OR NOT north_star_internal.tax_granted(company, 'northstar.tax:permission.registration_read', 'company') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('ruleId', r.rule_id, 'version', r.version, 'kind', r.kind, 'placeId', r.jurisdiction_id,
      'effectiveFrom', r.effective_from::text, 'until', ended.day::text, 'counts', ended.day IS NULL OR ended.day > r.effective_from,
      'code', c.code, 'enteredAt', r.recorded_at, 'enteredBy', q.principal_id) ORDER BY r.version DESC), '[]'::jsonb)
    FROM platform.tax_rules r JOIN platform.tax_catalog_receipts q USING (tenant_id, environment_id, receipt_id)
    LEFT JOIN platform.tax_catalog_codes c USING (tenant_id, environment_id, code_id)
    CROSS JOIN LATERAL (SELECT min(w.effective_from) AS day FROM platform.tax_rules w
      WHERE (w.tenant_id, w.environment_id, w.company_id, w.jurisdiction_id, w.kind_key) = (t, e, company, r.jurisdiction_id, r.kind_key)
        AND w.version > r.version) ended
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company)); END $$;

-- Why each line of one bill has its tax code: as it was issued, else as it
-- stands for a draft. It rides on the right to read that bill, as the printed
-- tax does (0297). Null: this bill has no rules, or this person may not read it.
CREATE FUNCTION platform.document_tax_reasons(released uuid, read_id text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  reading jsonb; entity text; storage jsonb; names jsonb; head jsonb; company uuid; op jsonb; binding jsonb; assessed uuid; lines jsonb; point date; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RETURN NULL; END IF;
  SELECT q INTO reading FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE q->>'queryId' = read_id AND q->>'lifecycle' = 'active' AND q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND NOT q ? 'readModel';
  entity := reading->>'sourceEntityId';
  SELECT a.assessment_id, a.company_id INTO assessed, company FROM platform.document_tax_assessments a
    WHERE (a.tenant_id, a.environment_id, a.document_entity_id, a.record_id) = (t, e, entity, record)
      AND EXISTS (SELECT FROM platform.document_tax_line_rules r
        WHERE (r.tenant_id, r.environment_id, r.assessment_id) = (t, e, a.assessment_id));
  IF assessed IS NOT NULL THEN
    IF NOT north_star_internal.ledger_may(company, reading->>'permissionId', entity) THEN RETURN NULL; END IF;
    SELECT jsonb_agg(jsonb_build_object('lineId', r.line_id, 'number', r.line_number, 'kind', r.kind, 'place', r.place, 'code', c.code,
        'ruleFrom', r.rule_from::text, 'ruleCode', r.rule_code, 'reason', r.reason,
        -- BATCH-272: a tax this line was not charged says why, as the paper does.
        'taxes', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', k.label, 'rate', trim_scale(x.rate_percent)::text)
              || CASE WHEN x.exemption_scope IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('notCharged', x.exemption_reason) END ORDER BY k.label, k.component_id), '[]')
          FROM platform.document_tax_line_components x JOIN platform.tax_components k USING (tenant_id, environment_id, component_id)
          WHERE (x.tenant_id, x.environment_id, x.assessment_id, x.line_id) = (t, e, assessed, r.line_id))) ORDER BY r.line_id) INTO lines
      FROM platform.document_tax_line_rules r JOIN platform.document_tax_lines d USING (tenant_id, environment_id, assessment_id, line_id)
      JOIN platform.tax_catalog_codes c USING (tenant_id, environment_id, code_id)
      WHERE (r.tenant_id, r.environment_id, r.assessment_id) = (t, e, assessed);
    RETURN jsonb_build_object('issued', true, 'lines', lines); END IF;
  op := north_star_internal.tax_rules_operation(released, entity);
  IF op IS NULL THEN RETURN NULL; END IF;
  binding := op->'binding';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  names := north_star_internal.open_item_credit_names(storage, entity);
  EXECUTE format('SELECT to_jsonb(h) FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3)
    AND h.archived_at IS NULL', names->>'table') INTO head USING t, e, record;
  company := (head->>'legal_entity_id')::uuid;
  IF company IS NULL OR head->>(names#>>ARRAY['at', binding#>>'{item,stateFieldId}']) IS DISTINCT FROM binding#>>'{item,states,draft}'
     OR NOT north_star_internal.ledger_may(company, reading->>'permissionId', entity) THEN RETURN NULL; END IF;
  point := north_star_internal.ledger_civil_date(coalesce(head->>(names#>>ARRAY['at', binding#>>'{tax,taxPointFieldId}']),
    head->>(names#>>ARRAY['at', binding#>>'{tax,documentDateFieldId}'])));
  SELECT coalesce(jsonb_agg(l || jsonb_build_object('taxes', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', k.label,
          'rate', trim_scale(x.rate_percent)::text) ORDER BY k.label, k.component_id), '[]')
        FROM platform.tax_catalog_codes c CROSS JOIN LATERAL (SELECT v.version FROM platform.tax_catalog_versions v
            WHERE (v.tenant_id, v.environment_id, v.code_id) = (t, e, c.code_id) AND v.effective_from <= point ORDER BY v.version DESC LIMIT 1) v
          JOIN platform.tax_catalog_version_components x ON (x.tenant_id, x.environment_id, x.code_id, x.version) = (t, e, c.code_id, v.version)
          JOIN platform.tax_components k ON (k.tenant_id, k.environment_id, k.component_id) = (t, e, x.component_id)
          WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, l->>'code')),
        -- A code that Issue would refuse is never shown as "no tax".
        'unusable', CASE WHEN l->>'code' IS NULL THEN NULL
          WHEN NOT EXISTS (SELECT FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, l->>'code')) THEN 'unknown'
          WHEN NOT EXISTS (SELECT FROM platform.tax_catalog_codes c WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, l->>'code') AND c.active) THEN 'retired'
          WHEN NOT EXISTS (SELECT FROM platform.tax_catalog_codes c JOIN platform.tax_catalog_versions v USING (tenant_id, environment_id, code_id)
            WHERE (c.tenant_id, c.environment_id, c.code) = (t, e, l->>'code') AND v.effective_from <= point) THEN 'noRate' END) ORDER BY n), '[]') INTO lines
    FROM jsonb_array_elements(north_star_internal.tax_rule_lines(binding, storage, record, company)) WITH ORDINALITY AS answers(l, n);
  RETURN jsonb_build_object('issued', false, 'lines', lines); END $$;

DO $access$ DECLARE tab text; routine text; BEGIN
  FOREACH tab IN ARRAY ARRAY['tax_rules', 'document_tax_line_rules'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', tab);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab); END LOOP;
  FOREACH routine IN ARRAY ARRAY['north_star_internal.tax_rule_lock(uuid)', 'north_star_internal.tax_put_rule(uuid,uuid,jsonb,uuid)',
      'north_star_internal.tax_rule_on(uuid,text,text,date,timestamptz)', 'north_star_internal.tax_stored_text(jsonb,text,text,uuid)',
      'north_star_internal.tax_parent_of(jsonb,text,uuid)', 'north_star_internal.tax_source_places(jsonb,jsonb,jsonb)',
      'north_star_internal.tax_rule_lines(jsonb,jsonb,uuid,uuid)', 'north_star_internal.tax_rules_operation(uuid,text)',
      'north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid)',
      'platform.open_item_tax_answers(uuid,text,uuid,uuid)', 'platform.open_item_keep_tax_rules(uuid,uuid,uuid)',
      'platform.tax_rules_read(uuid)', 'platform.document_tax_reasons(uuid,text,uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_tax_answers(uuid,text,uuid,uuid), platform.open_item_keep_tax_rules(uuid,uuid,uuid),
  platform.tax_rules_read(uuid), platform.document_tax_reasons(uuid,text,uuid) TO north_star_runtime;
