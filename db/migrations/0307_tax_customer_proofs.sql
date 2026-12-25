-- SALES-TAX-T5: customers without a tax (lane-briefs/SALES-TAX-1-DESIGN.md
-- section 6). Provisional number. No kind of customer, no reason and no tax is
-- written here: each is data a person enters. The table starts empty.
--
-- 1. A proof belongs to one company: a customer, a tax, the number or paper as
--    the company writes it, a first day, and a last day or none. That text is
--    the reason stored and printed. Two proofs of one customer for one tax
--    never share a day. A proof is only ever shortened, never changed.
-- 2. `tax_item_proofs` is the one answer for a bill: its customer from the
--    stored record, its taxes from the codes of its lines, on its tax date. The
--    review, the assessment and the post all ask it. Only proofs for taxes on
--    this bill are answered.
-- 3. Only a bill that charges follows a proof. What it answered is frozen with
--    the bill as the exemption of scope 'party' that 0081 already stores. A
--    credit of invoice lines reads that evidence (0297) and never asks here; a
--    credit that names no invoice keeps the tax its lines say, and its review
--    tells the person that there is a proof.
-- 4. Rights: a proof is entered, ended and read by whoever may enter and read
--    the company's tax numbers (0296). No role, permission, ledger role or
--    account kind is new, and no person is granted anything.
--
-- Lock order of a change: that of 0296's confirm, then the company's proof
-- lock, then the customer FOR SHARE. An issue holds that lock shared from its
-- assessment to its end, and takes codes and registrations after it.

CREATE TABLE platform.tax_customer_proofs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, proof_id uuid NOT NULL,
  company_id uuid NOT NULL, customer_entity_id text NOT NULL, customer_id uuid NOT NULL,
  component_id text NOT NULL,
  proof text NOT NULL CHECK (proof = btrim(proof) AND length(proof) BETWEEN 1 AND 200 AND proof !~ '[[:cntrl:]]'),
  effective_from date NOT NULL,
  -- The first day that no longer counts; equal to the first day: never counted.
  effective_to date,
  receipt_id uuid NOT NULL,
  ended_receipt_id uuid,
  PRIMARY KEY (tenant_id, environment_id, proof_id),
  CONSTRAINT tax_customer_proofs_range CHECK (isfinite(effective_from)
    AND (effective_to IS NULL OR (isfinite(effective_to) AND effective_to >= effective_from))),
  CONSTRAINT tax_customer_proofs_one_a_day EXCLUDE USING gist (
    tenant_id WITH =, environment_id WITH =, company_id WITH =, customer_id WITH =, component_id WITH =,
    daterange(effective_from, effective_to, '[)') WITH &&),
  FOREIGN KEY (tenant_id, environment_id, component_id) REFERENCES platform.tax_components (tenant_id, environment_id, component_id),
  FOREIGN KEY (tenant_id, environment_id, receipt_id) REFERENCES platform.tax_catalog_receipts (tenant_id, environment_id, receipt_id),
  FOREIGN KEY (tenant_id, environment_id, ended_receipt_id) REFERENCES platform.tax_catalog_receipts (tenant_id, environment_id, receipt_id)
);
CREATE INDEX tax_customer_proofs_customer ON platform.tax_customer_proofs (tenant_id, environment_id, customer_id);

-- Storage's own guard: a proof gets a last day, or an earlier one; nothing else.
CREATE FUNCTION north_star_internal.tax_proof_shorter() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF to_jsonb(NEW) - 'effective_to' - 'ended_receipt_id' <> to_jsonb(OLD) - 'effective_to' - 'ended_receipt_id'
     OR (NEW.effective_to IS NOT NULL AND NEW.ended_receipt_id IS NOT NULL
       AND (OLD.effective_to IS NULL OR NEW.effective_to < OLD.effective_to)) IS NOT TRUE THEN
    RAISE EXCEPTION 'tax.appendOnly' USING ERRCODE = '55000'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER tax_customer_proofs_shorter BEFORE UPDATE ON platform.tax_customer_proofs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.tax_proof_shorter();
CREATE TRIGGER tax_customer_proofs_append_only BEFORE DELETE OR TRUNCATE ON platform.tax_customer_proofs
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.tax_append_only();

ALTER TABLE platform.tax_catalog_receipts DROP CONSTRAINT tax_catalog_receipts_action_check,
  ADD CONSTRAINT tax_catalog_receipts_action_check
    CHECK (action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'putRule', 'putProof', 'endProof', 'starter'));
ALTER TABLE platform.tax_catalog_reviews DROP CONSTRAINT tax_catalog_reviews_action_check,
  ADD CONSTRAINT tax_catalog_reviews_action_check
    CHECK (action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'putRule', 'putProof', 'endProof'));

CREATE FUNCTION north_star_internal.tax_proof_lock(company uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT hashtextextended('northstar.tax-proofs:' || north_star_internal.trusted_tenant_id()::text || ':'
    || north_star_internal.trusted_environment_id()::text || ':' || company::text, 0)
$$;

-- The types a bill to a customer names as its customer, in the live release.
CREATE FUNCTION north_star_internal.tax_customer_types() RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT r->>'targetEntityId'), '{}') FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    CROSS JOIN LATERAL (SELECT coalesce(o#>'{openItem,issue,item}', o#>'{openItem,item}') AS item) b
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
      'northstar.compiler:projection-family.storage-target')->'relations') r
    WHERE (p.tenant_id, p.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
      AND o->>'lifecycle' = 'active' AND o#>>'{effect,capability,targetId}' = 'northstar.openitem:capability.open_item_issue'
      AND b.item->>'direction' = 'receivable' AND r->>'relationId' = b.item->>'counterpartyRelationId'
      AND r->>'sourceEntityId' = b.item->>'entityId'
$$;

-- A customer of this company that is there and not archived, held until commit.
CREATE FUNCTION north_star_internal.tax_customer_live(company uuid, entity text, customer uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stored jsonb; found_id uuid; BEGIN
  IF NOT entity = ANY (north_star_internal.tax_customer_types()) THEN RETURN false; END IF;
  SELECT s INTO stored FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(
      north_star_internal.ledger_release_projection(p.release_id, 'northstar.compiler:projection-family.storage-target')->'entities') s
    WHERE (p.tenant_id, p.environment_id) = (t, e) AND s->>'entityId' = entity;
  IF stored IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3)
      AND archived_at IS NULL %s FOR SHARE', stored->>'physicalTableName',
      CASE WHEN stored ? 'legalEntity' THEN format('AND %I = $4', stored#>>'{legalEntity,column}') ELSE 'AND $4 IS NOT NULL' END)
    INTO found_id USING t, e, customer, company;
  RETURN found_id IS NOT NULL; END $$;

-- One more proof: {companyId, customerEntityId, customerId, componentId, proof,
-- effectiveFrom, effectiveTo}; `effectiveTo` absent while it has no last day.
CREATE FUNCTION north_star_internal.tax_put_proof(t uuid, e uuid, proposal jsonb, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid := north_star_internal.tax_id(proposal->>'companyId'); customer uuid := north_star_internal.tax_id(proposal->>'customerId');
  chosen uuid := gen_random_uuid(); BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'companyId' - 'customerEntityId' - 'customerId' - 'componentId' - 'proof'
        - 'effectiveFrom' - 'effectiveTo' = '{}'::jsonb
      AND company IS NOT NULL AND customer IS NOT NULL AND jsonb_typeof(proposal->'customerEntityId') = 'string'
      AND jsonb_typeof(proposal->'componentId') = 'string' AND jsonb_typeof(proposal->'proof') = 'string'
      AND jsonb_typeof(proposal->'effectiveFrom') = 'string' AND proposal->>'effectiveFrom' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND pg_input_is_valid(proposal->>'effectiveFrom', 'date')
      AND (NOT proposal ? 'effectiveTo' OR (jsonb_typeof(proposal->'effectiveTo') = 'string'
        AND proposal->>'effectiveTo' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND pg_input_is_valid(proposal->>'effectiveTo', 'date')
        AND (proposal->>'effectiveTo')::date > (proposal->>'effectiveFrom')::date))) IS NOT TRUE THEN
    RAISE EXCEPTION 'tax.invalidProof'; END IF;
  IF NOT north_star_internal.tax_company_live(company, true) THEN RAISE EXCEPTION 'tax.companyUnavailable'; END IF;
  -- Bills that are being issued finish first; the next one reads this proof.
  PERFORM pg_advisory_xact_lock(north_star_internal.tax_proof_lock(company));
  IF NOT north_star_internal.tax_customer_live(company, proposal->>'customerEntityId', customer) THEN
    RAISE EXCEPTION 'tax.customerUnavailable'; END IF;
  IF NOT EXISTS (SELECT FROM platform.tax_components k
      WHERE (k.tenant_id, k.environment_id, k.component_id) = (t, e, proposal->>'componentId')) THEN RAISE EXCEPTION 'tax.taxUnknown'; END IF;
  INSERT INTO platform.tax_customer_proofs(tenant_id, environment_id, proof_id, company_id, customer_entity_id, customer_id,
      component_id, proof, effective_from, effective_to, receipt_id)
    VALUES (t, e, chosen, company, proposal->>'customerEntityId', customer, proposal->>'componentId', btrim(proposal->>'proof'),
      (proposal->>'effectiveFrom')::date, (proposal->>'effectiveTo')::date, receipt);
  RETURN jsonb_build_object('proofId', chosen); END $$;

-- A last day for a proof, or an earlier one: {companyId, proofId, effectiveTo},
-- the first day that no longer counts. Its own first day: it never counted.
CREATE FUNCTION north_star_internal.tax_end_proof(t uuid, e uuid, proposal jsonb, receipt uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE company uuid := north_star_internal.tax_id(proposal->>'companyId'); chosen uuid; BEGIN
  PERFORM north_star_internal.tax_require_writer();
  IF (jsonb_typeof(proposal) = 'object' AND proposal - 'companyId' - 'proofId' - 'effectiveTo' = '{}'::jsonb
      AND company IS NOT NULL AND north_star_internal.tax_id(proposal->>'proofId') IS NOT NULL
      AND jsonb_typeof(proposal->'effectiveTo') = 'string' AND proposal->>'effectiveTo' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      AND pg_input_is_valid(proposal->>'effectiveTo', 'date')) IS NOT TRUE THEN RAISE EXCEPTION 'tax.invalidProof'; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.tax_proof_lock(company));
  UPDATE platform.tax_customer_proofs f SET effective_to = (proposal->>'effectiveTo')::date, ended_receipt_id = receipt
    WHERE (f.tenant_id, f.environment_id, f.company_id, f.proof_id) = (t, e, company, north_star_internal.tax_id(proposal->>'proofId'))
      AND (f.effective_to IS NULL OR f.effective_to > (proposal->>'effectiveTo')::date) RETURNING f.proof_id INTO chosen;
  IF chosen IS NULL THEN RAISE EXCEPTION 'tax.proofNotOpen'; END IF;
  RETURN jsonb_build_object('proofId', chosen); END $$;

-- The proofs that bear on one bill: for each tax in the codes of its lines on
-- its tax date, the customer's latest proof that has begun by then. `counts`:
-- it covers the day; else it had ended. `codes`, in the answer: those of the
-- lines that hold this tax; asked for null: every tax, whatever the lines say.
-- Nothing for a bill from a supplier.
CREATE FUNCTION north_star_internal.tax_item_proofs(item jsonb, storage jsonb, record uuid, company uuid, at date, codes text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  rel jsonb; header jsonb; customer uuid; BEGIN
  IF item->>'direction' IS DISTINCT FROM 'receivable' OR at IS NULL OR NOT EXISTS (SELECT FROM platform.tax_customer_proofs f
      WHERE (f.tenant_id, f.environment_id, f.company_id) = (t, e, company)) THEN RETURN '[]'; END IF;
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = item->>'entityId' AND h ? 'legalEntity';
  SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId' = item->>'counterpartyRelationId' AND r->>'sourceEntityId' = item->>'entityId';
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    rel#>>'{relationColumn,physicalName}', header->>'physicalTableName') INTO customer USING t, e, record, company;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', k.component_id, 'taxName', k.label, 'proof', p.proof,
        'effectiveFrom', p.effective_from::text, 'effectiveTo', p.effective_to::text, 'counts', p.effective_to IS NULL OR p.effective_to > at, 'codes', on_lines.codes) ORDER BY k.label, k.component_id), '[]')
    FROM platform.tax_components k CROSS JOIN LATERAL (SELECT f.* FROM platform.tax_customer_proofs f
        WHERE (f.tenant_id, f.environment_id, f.company_id, f.customer_entity_id, f.customer_id, f.component_id)
            = (t, e, company, rel->>'targetEntityId', customer, k.component_id)
          AND f.effective_from <= at AND (f.effective_to IS NULL OR f.effective_to > f.effective_from)
        ORDER BY f.effective_from DESC LIMIT 1) p
    CROSS JOIN LATERAL (SELECT coalesce(jsonb_agg(c.code ORDER BY c.code), '[]') AS codes FROM platform.tax_catalog_codes c
      CROSS JOIN LATERAL (SELECT v.version FROM platform.tax_catalog_versions v WHERE (v.tenant_id, v.environment_id, v.code_id) = (t, e, c.code_id)
          AND v.effective_from <= at ORDER BY v.version DESC LIMIT 1) now
      JOIN platform.tax_catalog_version_components x
        ON (x.tenant_id, x.environment_id, x.code_id, x.version) = (t, e, c.code_id, now.version) AND x.component_id = k.component_id
      WHERE (c.tenant_id, c.environment_id) = (t, e) AND c.code = ANY (tax_item_proofs.codes)) on_lines
    WHERE (k.tenant_id, k.environment_id) = (t, e) AND (tax_item_proofs.codes IS NULL OR on_lines.codes <> '[]')); END $$;

-- Those that count, as the engine takes them (0081); none on a credit.
CREATE FUNCTION north_star_internal.tax_party_exemptions(item jsonb, proofs jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('componentId', p->>'componentId', 'scope', 'party', 'reason', p->>'proof')
      ORDER BY p->>'componentId'), '[]') FROM jsonb_array_elements(proofs) p WHERE item->>'side' = 'debit' AND (p->>'counts')::boolean
$$;

-- What the preview (0297) adds to the exemptions typed on the lines.
CREATE FUNCTION north_star_internal.tax_with_proofs(exemptions jsonb, item jsonb, released uuid, record uuid, company uuid, at date, lines jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT exemptions || north_star_internal.tax_party_exemptions(item, north_star_internal.tax_item_proofs(item,
    north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target'), record, company, at,
    ARRAY(SELECT l->>'code' FROM jsonb_array_elements(lines) l)))
$$;

-- The same for a confirmed issue: no proof of this company changes until it has
-- ended. An exemption of the whole bill that the caller brings along (0081) is
-- refused by the post, unless exactly this proof gives it.
CREATE FUNCTION north_star_internal.tax_issue_exemptions(exemptions jsonb, item jsonb, released uuid, record uuid, company uuid, at date, lines jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (item->>'direction', item->>'side') IS DISTINCT FROM ('receivable', 'debit') THEN RETURN exemptions; END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.tax_proof_lock(company));
  RETURN north_star_internal.tax_with_proofs(exemptions, item, released, record, company, at, lines); END $$;

-- Asked by the post of the stored evidence: every tax not charged that no line
-- says is there by a proof of this customer, and every proof that counts was followed.
CREATE FUNCTION north_star_internal.tax_require_proofs(assessment platform.document_tax_assessments, item jsonb, storage jsonb, lines jsonb)
RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.document_tax_line_components c LEFT JOIN jsonb_to_recordset(north_star_internal.tax_party_exemptions(item,
      north_star_internal.tax_item_proofs(item, storage, assessment.record_id, assessment.company_id, assessment.tax_point,
        ARRAY(SELECT l->>'code' FROM jsonb_array_elements(lines) l)))) AS p("componentId" text, scope text, reason text)
      ON p."componentId" = c.component_id
    WHERE (c.tenant_id, c.environment_id, c.assessment_id) = (assessment.tenant_id, assessment.environment_id, assessment.assessment_id)
      AND c.exemption_scope IS DISTINCT FROM 'line' AND (c.exemption_scope, c.exemption_reason) IS DISTINCT FROM (p.scope, p.reason)) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END $$;

-- The plan of a bill (0297) with the proofs it follows, so that the yes covers
-- them: another reason at the same total is asked again. Without one the plan
-- and its digest stay as they were.
CREATE FUNCTION north_star_internal.tax_plan_with_proofs(plan jsonb, binding jsonb, storage jsonb, record uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE followed jsonb; BEGIN
  IF NOT binding ? 'tax' OR binding->'tax' ? 'fromInvoice' THEN RETURN plan; END IF;
  followed := north_star_internal.tax_party_exemptions(binding->'item', north_star_internal.tax_item_proofs(binding->'item', storage, record,
    company, coalesce(facts->>'taxPoint', facts->>'day')::date, ARRAY(SELECT l->>'code' FROM jsonb_array_elements(facts->'lines') l)));
  IF followed = '[]' THEN RETURN plan; END IF;
  plan := (plan - 'postingDigest') || jsonb_build_object('taxProofs', followed);
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- 0305's three steps of a change (0296, and a tax rule), whole, with two more kinds.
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
    WHEN requested_action = 'putProof' THEN (SELECT jsonb_agg(jsonb_build_object('proofId', f.proof_id, 'proof', f.proof,
          'effectiveFrom', f.effective_from, 'effectiveTo', f.effective_to) ORDER BY f.proof_id)
      FROM platform.tax_customer_proofs f WHERE (f.tenant_id, f.environment_id, f.component_id) = (t, e, proposal->>'componentId')
        AND f.company_id = north_star_internal.tax_id(proposal->>'companyId')
        AND f.customer_id = north_star_internal.tax_id(proposal->>'customerId'))
    WHEN requested_action = 'endProof' THEN (SELECT jsonb_build_object('proof', f.proof, 'effectiveFrom', f.effective_from,
          'effectiveTo', f.effective_to)
      FROM platform.tax_customer_proofs f WHERE (f.tenant_id, f.environment_id) = (t, e)
        AND f.company_id = north_star_internal.tax_id(proposal->>'companyId')
        AND f.proof_id = north_star_internal.tax_id(proposal->>'proofId'))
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
  IF (t IS NOT NULL AND e IS NOT NULL AND p IS NOT NULL AND requested_action IN ('putCode', 'putRegistration', 'putPlace', 'nameTax', 'correctNumber', 'putRule', 'putProof', 'endProof')
      AND jsonb_typeof(proposal) = 'object' AND octet_length(proposal::text) <= 16384) IS NOT TRUE
    THEN RAISE EXCEPTION 'tax.unavailable'; END IF;
  -- From here on an ID has one spelling: it is reviewed, digested and kept so.
  SELECT proposal || coalesce(jsonb_object_agg(k, north_star_internal.tax_id(proposal->>k)), '{}'::jsonb) INTO proposal
    FROM unnest(ARRAY['registrationId', 'companyId', 'proofId', 'customerId']) k WHERE north_star_internal.tax_id(proposal->>k) IS NOT NULL;
  PERFORM FROM platform.active_release_pointers
    WHERE (tenant_id, environment_id, release_id, fence) = (t, e, released, expected_fence);
  IF NOT FOUND THEN RAISE EXCEPTION 'tax.staleRelease'; END IF;
  IF NOT north_star_internal.tax_may_write(requested_action, proposal) THEN
    RAISE EXCEPTION 'tax.writeDenied' USING ERRCODE = '42501'; END IF;
  IF (requested_action IN ('putRule', 'putProof') OR requested_action = 'putRegistration' AND NOT proposal ? 'registrationId')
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
      r.proposal || CASE WHEN r.action IN ('nameTax', 'correctNumber', 'endProof') OR r.proposal ? 'placeId'
        THEN jsonb_build_object('prior', state) ELSE '{}'::jsonb END); BEGIN
  CASE r.action
    WHEN 'putCode' THEN done := north_star_internal.tax_put_code(t, e, r.proposal, receipt);
    WHEN 'putPlace' THEN done := north_star_internal.tax_put_place(t, e, r.proposal);
    WHEN 'nameTax' THEN done := north_star_internal.tax_name_tax(t, e, r.proposal);
    WHEN 'correctNumber' THEN done := north_star_internal.tax_correct_number(t, e, r.proposal);
    WHEN 'putRule' THEN done := north_star_internal.tax_put_rule(t, e, r.proposal, receipt);
    WHEN 'putProof' THEN done := north_star_internal.tax_put_proof(t, e, r.proposal, receipt);
    WHEN 'endProof' THEN done := north_star_internal.tax_end_proof(t, e, r.proposal, receipt);
    ELSE done := north_star_internal.tax_put_registration(t, e, r.proposal, receipt); END CASE;
  EXCEPTION
    WHEN exclusion_violation THEN GET STACKED DIAGNOSTICS refused_by = TABLE_NAME;
      IF refused_by = 'tax_customer_proofs' THEN RAISE EXCEPTION 'tax.proofOverlap'; END IF;
      RAISE EXCEPTION 'tax.registrationOverlap';
    -- A value that only the table refuses (a rate above 100, a code in small
    -- letters, a last day on or before the first) still has its reason.
    WHEN check_violation THEN GET STACKED DIAGNOSTICS refused_by = TABLE_NAME;
      CASE refused_by
        WHEN 'tax_catalog_codes' THEN RAISE EXCEPTION 'tax.invalidCode';
        WHEN 'tax_components', 'tax_catalog_version_components' THEN RAISE EXCEPTION 'tax.invalidComponent';
        WHEN 'tax_registrations' THEN RAISE EXCEPTION 'tax.invalidRegistration';
        WHEN 'tax_customer_proofs' THEN RAISE EXCEPTION 'tax.invalidProof';
        ELSE RAISE; END CASE; END;
  RETURN done || jsonb_build_object('receiptId', receipt); END $$;

-- 0304's preview, whole: the customer's proofs beside the exemptions typed on lines.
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
    SELECT north_star_internal.tax_compute_credit(company,coalesce(c->>'entity',binding#>>'{item,credits,invoice,entityId}'),(c->>'invoice')::uuid,item_id,
      facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),(binding#>>'{item,scale}')::int,c->'lines',tax->>'direction') INTO assessment
      FROM (SELECT north_star_internal.open_item_credit_tax_lines(binding->'item',north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target'),item_id,company) AS c) stored
      -- A credit without an invoice, a date or a line is refused in words by the plan.
      WHERE c->>'invoice' IS NOT NULL AND facts->>'day' IS NOT NULL AND jsonb_array_length(c->'lines')>0;
    IF binding#>>'{item,direction}'='payable' THEN facts := facts || jsonb_build_object('allocations',coalesce(assessment->'parts','[]')); END IF;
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
      north_star_internal.tax_with_proofs(exemptions,binding->'item',released,item_id,company,
        coalesce(facts->>'taxPoint',facts->>'day')::date,facts->'lines')) INTO assessment;
    IF binding#>>'{item,direction}'='payable' THEN
      assessment := north_star_internal.tax_printed_figures(assessment,north_star_internal.open_item_printed_tax(binding,
        north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),item_id,company),
        (tax->>'printedTaxLimitMinor')::int);
      facts := facts || jsonb_build_object('allocations',north_star_internal.tax_allocate_printed(assessment)->'parts'); END IF; END IF;
  RETURN north_star_internal.tax_plan_with_proofs(
    north_star_internal.open_item_post_plan(binding,company,item_id,facts,coalesce(assessment->'components','[]')),binding,
    north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'),item_id,company,facts)
    -- What a person reads beside the entry: each printed figure and ours.
    || CASE WHEN assessment ? 'printed' THEN jsonb_build_object('printedTax',assessment->'printed') ELSE '{}'::jsonb END; END $$;

-- 0304's assessment of a confirmed issue, whole, with the same proofs.
CREATE OR REPLACE FUNCTION platform.open_item_assess_tax(grant_key uuid, company uuid, entity text, record uuid, requested_direction text, requested_effect text, currency text, declared_point date, document_date date, doc_scale integer, lines jsonb, exemptions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.open_item_approval_grants; binding jsonb; credit jsonb; storage jsonb; printed text; BEGIN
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
    RETURN north_star_internal.tax_assess_credit(company, entity, record, g.invocation_id, coalesce(credit->>'entity', binding#>>'{item,credits,invoice,entityId}'),
      (credit->>'invoice')::uuid, currency, document_date, doc_scale, credit->'lines', binding#>>'{tax,direction}'); END IF;
  -- One question for both ways on, the printed tax too: the post refuses what no proof of this bill gives.
  exemptions := north_star_internal.tax_issue_exemptions(exemptions,binding->'item',g.release_id,record,company,coalesce(declared_point,document_date),lines);
  -- So is what the supplier printed: from the draft, never from the caller.
  IF binding->'tax' ? 'printedTaxFieldId' THEN
    storage := north_star_internal.ledger_release_projection(g.release_id,'northstar.compiler:projection-family.storage-target');
    printed := north_star_internal.open_item_printed_tax(binding,storage,record,company);
    IF printed IS NOT NULL THEN
      RETURN north_star_internal.tax_assess_printed(company, entity, record, g.invocation_id, requested_effect, currency,
        declared_point, document_date, doc_scale, lines, exemptions, printed, (binding#>>'{tax,printedTaxLimitMinor}')::int); END IF; END IF;
  RETURN north_star_internal.tax_assess_document(company, entity, record, g.invocation_id, requested_direction,
    requested_effect, currency, declared_point, document_date, doc_scale, lines, exemptions); END $$;

-- 0304's posting body, whole: it asks again what was not charged, and why.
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
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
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

-- What the review of an issue says of the customer's proofs, for a person who
-- may issue this bill. `exemptions`: as the engine takes them, for a bill
-- whose type has no posting and so no plan (0081's preview).
CREATE FUNCTION platform.open_item_tax_proofs(released uuid, operation text, item_id uuid, company uuid, at date, codes text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE op jsonb; item jsonb; proofs jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id) =
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue';
  item := coalesce(op#>'{openItem,issue,item}', op#>'{openItem,item}');
  IF item IS NULL OR NOT north_star_internal.ledger_may(company,op->>'permissionId',item->>'entityId') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  proofs := north_star_internal.tax_item_proofs(item, north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target'), item_id, company, at, codes);
  RETURN jsonb_build_object('proofs', proofs, 'exemptions', north_star_internal.tax_party_exemptions(item, proofs)); END $$;

-- The proofs that count for the customer of a draft on its tax date, whatever
-- codes its lines have, for whoever may read that draft: said on its page, so
-- that nobody types a code without tax as well. Not on a credit. It rides on the right to read
-- the document, as the printed tax does (0297). NULL: not a draft of a taxed
-- bill to a customer, or this person may not read it.
CREATE FUNCTION platform.document_tax_proofs(released uuid, read_id text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  reading jsonb; binding jsonb; storage jsonb; names jsonb; head jsonb; company uuid; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id) = (t, e, released)) THEN
    RETURN NULL; END IF;
  SELECT q INTO reading FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE q->>'queryId' = read_id AND q->>'lifecycle' = 'active' AND q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND NOT q ? 'readModel';
  SELECT b.issue INTO binding FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    CROSS JOIN LATERAL (SELECT coalesce(o#>'{openItem,issue}', o->'openItem') AS issue) b
    WHERE o->>'lifecycle' = 'active' AND o#>>'{effect,capability,targetId}' = 'northstar.openitem:capability.open_item_issue'
      AND b.issue#>>'{item,entityId}' = reading->>'sourceEntityId' AND b.issue ? 'tax' AND NOT b.issue->'tax' ? 'fromInvoice'
      AND b.issue#>>'{item,side}' = 'debit' LIMIT 1;
  IF binding IS NULL THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  names := north_star_internal.open_item_credit_names(storage, reading->>'sourceEntityId');
  EXECUTE format('SELECT to_jsonb(h) FROM north_star_module.%I h WHERE (h.tenant_id, h.environment_id, h.record_id) = ($1, $2, $3)
    AND h.archived_at IS NULL', names->>'table') INTO head USING t, e, record;
  company := (head->>'legal_entity_id')::uuid;
  IF company IS NULL OR head->>(names#>>ARRAY['at', binding#>>'{item,stateFieldId}']) IS DISTINCT FROM binding#>>'{item,states,draft}'
     OR NOT north_star_internal.ledger_may(company, reading->>'permissionId', reading->>'sourceEntityId') THEN RETURN NULL; END IF;
  RETURN north_star_internal.tax_item_proofs(binding->'item', storage, record, company, coalesce(
    head->>(names#>>ARRAY['at', binding#>>'{tax,taxPointFieldId}']), head->>(names#>>ARRAY['at', binding#>>'{tax,documentDateFieldId}']))::date,
    NULL); END $$;

-- The proofs of one company for the Sales tax page, those without a last day
-- first: of these customers, or of all (null). At most 100, and how many there are.
CREATE FUNCTION platform.tax_proofs_read(company uuid, customers uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF company IS NULL OR NOT north_star_internal.tax_granted(company, 'northstar.tax:permission.registration_read', 'company') THEN
    RAISE EXCEPTION 'tax.readUnavailable' USING ERRCODE = '42501'; END IF;
  RETURN (WITH mine AS (SELECT f.* FROM platform.tax_customer_proofs f
      WHERE (f.tenant_id, f.environment_id, f.company_id) = (t, e, company) AND (customers IS NULL OR f.customer_id = ANY (customers)))
    SELECT jsonb_build_object('customerTypes', to_jsonb(north_star_internal.tax_customer_types()),
      'count', (SELECT count(*) FROM mine),
      'proofs', (SELECT coalesce(jsonb_agg(jsonb_build_object('proofId', x.proof_id, 'customerEntityId', x.customer_entity_id,
          'customerId', x.customer_id, 'componentId', x.component_id, 'proof', x.proof, 'effectiveFrom', x.effective_from::text,
          'effectiveTo', x.effective_to::text, 'enteredAt', q.recorded_at, 'enteredBy', q.principal_id)
          ORDER BY x.effective_to DESC NULLS FIRST, q.recorded_at DESC, x.proof_id), '[]')
        FROM (SELECT m.* FROM mine m ORDER BY m.effective_to DESC NULLS FIRST, m.effective_from DESC, m.proof_id LIMIT 100) x
        JOIN platform.tax_catalog_receipts q USING (tenant_id, environment_id, receipt_id)))); END $$;

-- Whether a record has a proof that counts or is still to count, in any
-- company: a merge asks it before the record goes. From the day after a proof's
-- last day, by that company's own calendar (0243), it stands no more.
CREATE FUNCTION north_star_internal.tax_proof_stands(entity text, record uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.tax_customer_proofs f
    WHERE (f.tenant_id, f.environment_id, f.customer_entity_id, f.customer_id)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity, record)
      AND (f.effective_to IS NULL OR (f.effective_to > f.effective_from
        AND f.effective_to > coalesce(north_star_internal.open_item_send_today(f.tenant_id, f.environment_id, f.company_id),
          (clock_timestamp() AT TIME ZONE 'UTC')::date))))
$$;

ALTER TABLE platform.tax_customer_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.tax_customer_proofs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.tax_customer_proofs FROM PUBLIC, north_star_runtime;
DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['north_star_internal.tax_proof_shorter()', 'north_star_internal.tax_proof_lock(uuid)',
      'north_star_internal.tax_customer_types()', 'north_star_internal.tax_customer_live(uuid,text,uuid)',
      'north_star_internal.tax_put_proof(uuid,uuid,jsonb,uuid)', 'north_star_internal.tax_end_proof(uuid,uuid,jsonb,uuid)',
      'north_star_internal.tax_item_proofs(jsonb,jsonb,uuid,uuid,date,text[])', 'north_star_internal.tax_party_exemptions(jsonb,jsonb)',
      'north_star_internal.tax_plan_with_proofs(jsonb,jsonb,jsonb,uuid,uuid,jsonb)',
      'north_star_internal.tax_with_proofs(jsonb,jsonb,uuid,uuid,uuid,date,jsonb)',
      'north_star_internal.tax_issue_exemptions(jsonb,jsonb,uuid,uuid,uuid,date,jsonb)',
      'north_star_internal.tax_require_proofs(platform.document_tax_assessments,jsonb,jsonb,jsonb)',
      'platform.document_tax_proofs(uuid,text,uuid)', 'north_star_internal.tax_proof_stands(text,uuid)', 'platform.open_item_tax_proofs(uuid,text,uuid,uuid,date,text[])',
      'platform.tax_proofs_read(uuid,uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_tax_proofs(uuid,text,uuid,uuid,date,text[]), platform.tax_proofs_read(uuid,uuid[]),
  platform.document_tax_proofs(uuid,text,uuid) TO north_star_runtime;
-- Asked beside require_record_archivable, by the same role.
GRANT EXECUTE ON FUNCTION north_star_internal.tax_proof_stands(text,uuid) TO north_star_module_runtime;
