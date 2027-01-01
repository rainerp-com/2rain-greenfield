-- SETTLEMENT-COMPANY-1. The line table permits the same record ID in several
-- companies. Keep exactly the fresh rows this grant used, in the order asked.
-- Counting distinct IDs as well as rows rejects a repeated or missing line.
CREATE FUNCTION north_star_internal.currency_uses_bound(storage jsonb, binding jsonb,
    ids uuid[], paying uuid, applying boolean)
RETURNS TABLE(company uuid, pieces jsonb)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT min(u.company::text)::uuid,
    jsonb_agg(jsonb_build_object('id', u.id, 'target', u.target, 'amount', u.amount) ORDER BY u.n)
    FROM north_star_internal.currency_uses_stored(storage, binding, ids) u
   WHERE u.source = paying AND u.fresh AND u.archived <> applying AND u.company IS NOT NULL
   HAVING count(DISTINCT u.company) = 1 AND count(*) = cardinality(ids)
      AND count(DISTINCT u.id) = cardinality(ids)
$$;

-- The balance must be the one on the very paper whose ledger we just read.
CREATE FUNCTION north_star_internal.currency_owed(storage jsonb, item jsonb, company uuid, record uuid, currency text) RETURNS bigint
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE paper jsonb; owed numeric; BEGIN
  SELECT h INTO STRICT paper FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT (h.%I * 10::numeric ^ c.minor_unit) FROM north_star_module.%I h, platform.ledger_currencies c'
    ' WHERE (h.tenant_id, h.environment_id, h.legal_entity_id, h.record_id, c.currency_code) = ($1, $2, $3, $4, $5)',
    north_star_internal.ledger_bound_column(paper, item->>'balanceFieldId'), paper->>'physicalTableName')
    INTO owed USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, record, currency;
  RETURN owed::bigint; END $$;

-- Only the still-standing use of these two papers can give an ending its
-- date. With no exchange entry the use still stands and adds no date.
CREATE FUNCTION north_star_internal.currency_uses_to_end(company uuid, binding jsonb,
    paying uuid, pieces jsonb, currency text)
RETURNS TABLE(id uuid, booked date)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.application_id, x.accounting_date
    FROM jsonb_array_elements(pieces) p
    JOIN platform.open_item_settlements s
      ON (s.tenant_id, s.environment_id, s.company_id, s.application_entity, s.application_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
         $1, binding#>>'{application,entityId}', (p->>'id')::uuid)
    JOIN platform.ledger_currencies c ON c.currency_code = s.currency_code
    LEFT JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) =
      (s.tenant_id, s.environment_id, s.company_id, s.consequence_entry)
   WHERE (s.source_entity, s.source_id, s.target_entity, s.target_id) =
      (binding#>>'{source,entityId}', paying, binding#>>'{target,entityId}', (p->>'target')::uuid)
     AND s.currency_code = currency AND s.undone_on IS NULL
     AND s.amount = north_star_internal.ledger_minor_units((p->>'amount')::numeric, c.minor_unit)
     AND (s.consequence_entry IS NULL OR x.entry_id IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION north_star_internal.currency_uses_bound(jsonb,jsonb,uuid[],uuid,boolean),
  north_star_internal.currency_owed(jsonb,jsonb,uuid,uuid,text),
  north_star_internal.currency_uses_to_end(uuid,jsonb,uuid,jsonb,text) FROM PUBLIC;

-- Keep 0451's exchange treatment and 0540's clock check intact. The writer
-- takes its ordered amounts directly from the checked batch, with no second
-- search by ID. For a reversal, every line must have its own matching use.
DO $migration$ DECLARE x record; body text; routine text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    (1, 'platform.open_item_settle(uuid,uuid)',
      $old$  ids uuid[]; paper record;$old$,
      $new$  ids uuid[]; pieces jsonb; paper record;$new$),
    (2, 'platform.open_item_settle(uuid,uuid)',
      $old$  SELECT min(u.company::text)::uuid, count(*) INTO company, n FROM north_star_internal.currency_uses_stored(storage, binding, ids) u
    WHERE u.source = paying AND u.fresh AND u.archived <> applying
    HAVING applying OR count(DISTINCT u.company) = 1;
  IF n IS DISTINCT FROM cardinality(ids) THEN$old$,
      $new$  SELECT b.company, b.pieces INTO company, pieces
    FROM north_star_internal.currency_uses_bound(storage, binding, ids, paying, applying) b;
  IF NOT FOUND THEN$new$),
    (3, 'platform.open_item_settle(uuid,uuid)',
      $old$          (SELECT jsonb_agg(jsonb_build_object('target', u.target, 'amount', north_star_internal.ledger_minor_units(u.amount, c.minor_unit)) ORDER BY u.n)
            FROM north_star_internal.currency_uses_stored(storage, binding, ids) u JOIN platform.ledger_currencies c ON c.currency_code = paper.currency)) w;$old$,
      $new$          (SELECT jsonb_agg(jsonb_build_object('target', u.p->>'target', 'amount',
              north_star_internal.ledger_minor_units((u.p->>'amount')::numeric, c.minor_unit)) ORDER BY u.n)
            FROM jsonb_array_elements(pieces) WITH ORDINALITY u(p,n)
            JOIN platform.ledger_currencies c ON c.currency_code = paper.currency)) w;$new$),
    (4, 'platform.open_item_settle(uuid,uuid)',
      $old$      WHERE (s.tenant_id, s.environment_id, s.grant_id) = (t, e, grant_key);$old$,
      $new$      WHERE (s.tenant_id, s.environment_id, s.company_id, s.grant_id) = (t, e, company, grant_key);$new$),
    (5, 'platform.open_item_settle(uuid,uuid)',
      $old$    SELECT greatest(day, max(x.accounting_date)) INTO day FROM platform.open_item_settlements s
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (s.tenant_id, s.environment_id, s.consequence_entry)
      WHERE (s.tenant_id, s.environment_id, s.application_entity) = (t, e, binding#>>'{application,entityId}') AND s.application_id = ANY (ids);$old$,
      $new$    SELECT greatest(day, max(s.booked)), count(*) INTO day, n
      FROM north_star_internal.currency_uses_to_end(company, binding, paying, pieces, paper.currency) s;
    IF n <> cardinality(ids) THEN RAISE EXCEPTION 'ledger.settlementMissing'; END IF;$new$),
    (6, 'platform.open_item_settle(uuid,uuid)',
      $old$        AND s.application_id = ANY (ids) AND s.undone_on IS NULL;$old$,
      $new$        AND (s.source_entity, s.target_entity) = (binding#>>'{source,entityId}', binding#>>'{target,entityId}')
        AND s.application_id = ANY (ids) AND s.undone_on IS NULL;$new$),
    (7, 'platform.open_item_settle(uuid,uuid)',
      $old$'target' END, one.record, paper.currency)$old$,
      $new$'target' END, company, one.record, paper.currency)$new$),
    -- A preview must not name the gain or loss of another kind of paper.
    (8, 'platform.open_item_settle_preview(uuid,text,uuid,uuid,jsonb)',
      $old$        AND s.undone_on IS NULL AND uses @>$old$,
      $new$        AND (s.application_entity, s.source_entity, s.target_entity) =
          (binding#>>'{application,entityId}', binding#>>'{source,entityId}', binding#>>'{target,entityId}')
        AND s.undone_on IS NULL AND uses @>$new$),
    -- At commit the receipt names the authorized company even when both the
    -- use and its reversal happened in this transaction. Compare the actual
    -- IDs, with their multiplicities, independently of the writer.
    (9, 'north_star_internal.open_item_verify_legs(platform.open_item_approval_grants)',
      $old$DECLARE binding jsonb; applying boolean :=$old$,
      $new$DECLARE held uuid; expected uuid[]; binding jsonb; applying boolean :=$new$),
    (10, 'north_star_internal.open_item_verify_legs(platform.open_item_approval_grants)',
      $old$  binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, g.capability_id);$old$,
      $new$  binding := north_star_internal.open_item_post_binding(g.release_id, g.operation_id, g.capability_id);
  SELECT (i.metadata#>>'{legalEntityId,value}')::uuid INTO held FROM platform.trust_action_invocations i
    WHERE (i.tenant_id, i.environment_id, i.invocation_id) = (g.tenant_id, g.environment_id, g.invocation_id);
  expected := CASE WHEN applying THEN ARRAY(SELECT (l->>'applicationId')::uuid
    FROM jsonb_array_elements(g.input#>'{arguments,lines}') l ORDER BY 1)
    ELSE ARRAY(SELECT id::uuid FROM jsonb_array_elements_text(g.input#>'{arguments,applicationIds}') id ORDER BY 1) END;
  IF held IS NULL OR EXISTS (SELECT FROM platform.open_item_settlements s
    WHERE (s.tenant_id, s.environment_id) = (g.tenant_id, g.environment_id)
      AND CASE WHEN applying THEN s.grant_id ELSE s.undo_grant END = g.grant_id
      AND (s.company_id, s.application_entity, s.source_entity, s.source_id, s.target_entity) IS DISTINCT FROM
       (held, binding#>>'{application,entityId}', binding#>>'{source,entityId}', (g.input->>'recordId')::uuid, binding#>>'{target,entityId}'))
    THEN RAISE EXCEPTION 'ledger.settlementDiverged'; END IF;$new$),
    (11, 'north_star_internal.open_item_verify_legs(platform.open_item_approval_grants)',
      $old$          AND d.reason_code IN ('openItem.issue', 'openItem.carryIn')$old$,
      $new$          AND d.company_id = held AND d.reason_code IN ('openItem.issue', 'openItem.carryIn')$new$),
    (12, 'north_star_internal.open_item_verify_legs(platform.open_item_approval_grants)',
      $old$     AND (SELECT count(*) FROM platform.open_item_settlements s WHERE (s.tenant_id, s.environment_id) = (g.tenant_id, g.environment_id)
        AND CASE WHEN applying THEN s.grant_id ELSE s.undo_grant END = g.grant_id)
       <> jsonb_array_length(coalesce(g.input#>'{arguments,lines}', g.input#>'{arguments,applicationIds}')) THEN$old$,
      $new$     AND ARRAY(SELECT s.application_id FROM platform.open_item_settlements s
       WHERE (s.tenant_id, s.environment_id, s.company_id) = (g.tenant_id, g.environment_id, held)
         AND CASE WHEN applying THEN s.grant_id ELSE s.undo_grant END = g.grant_id
       ORDER BY s.application_id) IS DISTINCT FROM expected THEN$new$)
  ) v(n,routine,was,becomes) ORDER BY n LOOP
    IF routine IS DISTINCT FROM x.routine THEN
      IF body IS NOT NULL THEN EXECUTE body; END IF;
      routine := x.routine;
      body := pg_catalog.pg_get_functiondef(routine::regprocedure); END IF;
    IF length(body)-length(replace(body,x.was,'')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'SETTLEMENT-COMPANY-1: predecessor % changed', x.n; END IF;
    body := replace(body,x.was,x.becomes); END LOOP;
  EXECUTE body; END $migration$;

DROP FUNCTION north_star_internal.currency_owed(jsonb,jsonb,uuid,text);
