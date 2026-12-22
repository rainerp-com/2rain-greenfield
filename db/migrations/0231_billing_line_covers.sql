-- BILLING-FOLLOWUPS-1 round 2: a charge line says which days its amount is for.
--
-- Time is rated as one running total, so the dates printed on a line cannot say
-- it: a line that bills a voided first week again, or that corrects weeks already
-- billed, may be printed under other dates. Generate works the days out when it
-- drafts the line and stores them here: [[start, end], ...], instants, end
-- exclusive. A line written before this column has none (NULL) and is read as
-- covering every day up to its end: such a day is refused, never billed again.
--
-- The two functions are 0082's, word for word, with the new column written and
-- read. Also read: the line's currency, for the refusal that names a charge, and
-- when the line was drafted and released and by which press, which says whether
-- two charges ever stood side by side.
-- No grant changes: CREATE OR REPLACE keeps theirs.
ALTER TABLE platform.billing_charge_lines ADD COLUMN covers jsonb
  CHECK (covers IS NULL OR (jsonb_typeof(covers) = 'array' AND jsonb_array_length(covers) >= 1));

CREATE OR REPLACE FUNCTION platform.billing_coverage_state(company uuid, entity text, record uuid, plan text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'livePlans', coalesce((SELECT jsonb_agg(DISTINCT cs.plan_id) FROM platform.billing_charge_sets cs
        JOIN platform.billing_charge_lines l USING (tenant_id, environment_id, charge_set_id)
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
        WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity, cs.service_record)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record)
          AND s.released_at IS NULL), '[]'::jsonb),
    'sets', coalesce((SELECT jsonb_agg(jsonb_build_object('chargeSetId', cs.charge_set_id, 'cycleEnd', cs.cycle_end,
          'documentId', cs.document_id, 'pressId', cs.invocation_id, 'planDigest', cs.plan_digest) ORDER BY cs.created_at, cs.charge_set_id) FROM platform.billing_charge_sets cs
        WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity, cs.service_record, cs.plan_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record, plan)),
        '[]'::jsonb),
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('lineId', l.line_id, 'chargeSetId', l.charge_set_id,
          'documentId', s.item_id, 'lineRevision', s.line_revision, 'counterpartyId', s.counterparty_id,
          'componentId', l.component_id, 'occurrence', l.occurrence, 'periodStart', l.period_start,
          'periodEnd', l.period_end, 'covers', l.covers, 'cents', l.cents::text, 'currency', l.currency, 'fence', l.fence,
          'issued', s.issued_at IS NOT NULL, 'released', s.released_at IS NOT NULL,
          'suppliedAt', s.supplied_at, 'releasedAt', s.released_at, 'pressId', cs.invocation_id) ORDER BY l.line_id)
        FROM platform.billing_charge_lines l
        JOIN platform.billing_charge_sets cs USING (tenant_id, environment_id, charge_set_id)
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
        WHERE (cs.tenant_id, cs.environment_id, cs.legal_entity_id, cs.service_entity, cs.service_record, cs.plan_id)
          = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record, plan)),
        '[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION platform.billing_record_charge_set(operation text, request_key uuid, body jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key);
  company uuid := (body->>'legalEntityId')::uuid; set_id uuid := (body->>'chargeSetId')::uuid; changed integer; BEGIN
  IF invocation IS NULL THEN RAISE EXCEPTION 'billing.generateUnbound'; END IF;
  UPDATE platform.billing_service_coverage c SET revision = c.revision + 1, pins_customer = body->>'pinsCustomer',
      term_pins = body->'termPins'
    WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.service_entity, c.service_record, c.plan_id)
      = (tenant, environment, company, body->>'serviceEntity', (body->>'serviceRecord')::uuid, body->>'planId')
      AND c.revision = (body->>'expectedRevision')::bigint;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'billing.coverageChanged'; END IF;
  INSERT INTO platform.billing_charge_sets (tenant_id, environment_id, charge_set_id, legal_entity_id, service_entity,
      service_record, plan_id, plan_version, plan_digest, quote_digest, cycle_end, document_id, supplements, invocation_id)
    VALUES (tenant, environment, set_id, company, body->>'serviceEntity', (body->>'serviceRecord')::uuid, body->>'planId',
      body->>'planVersion', body->>'planDigest', body->>'quoteDigest', (body->>'cycleEnd')::timestamptz,
      (body->>'documentId')::uuid, body->'supplements', invocation);
  INSERT INTO platform.billing_charge_lines (tenant_id, environment_id, line_id, charge_set_id, component_id, occurrence,
      period_start, period_end, covers, cents, currency, tax_classification, fence)
    SELECT tenant, environment, (l->>'lineId')::uuid, set_id, l->>'componentId', l->>'occurrence',
      (l->>'periodStart')::timestamptz, (l->>'periodEnd')::timestamptz, l->'covers', (l->>'cents')::bigint, l->>'currency',
      l->>'taxClassification', l->'fence'
    FROM jsonb_array_elements(body->'lines') l; END $$;
