-- CREDIT-AMOUNT-TYPED-1. Record IDs can recur across credit types.
-- Exclude only the credit being posted. The matching application of a
-- whole line credit counts once. Every counted amount has the same owner.
CREATE FUNCTION north_star_internal.open_item_invoice_credits_typed(
  creditors jsonb, uses jsonb, storage jsonb, company uuid, invoice uuid, own uuid, own_entity text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  one jsonb; head jsonb; line jsonb; found jsonb; credits jsonb := '[]'; applied jsonb := '[]'; BEGIN
  IF own IS NOT NULL AND nullif(own_entity,'') IS NULL THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceUnavailable'; END IF;
  FOR one IN SELECT c FROM jsonb_array_elements(creditors) c LOOP
    head := north_star_internal.open_item_credit_names(storage, one->>'entityId');
    line := north_star_internal.open_item_credit_names(storage, one#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',k,''amount'',v) ORDER BY k),''[]'') FROM (
      SELECT h.record_id AS k, (sum(l.%I)+coalesce((SELECT a.tax_total FROM platform.document_tax_assessments a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.document_entity_id,a.record_id)=($1,$2,$3,$5,h.record_id)),0))::text AS v FROM north_star_module.%I h JOIN north_star_module.%I l
        ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I)=($1,$2,$3,$4) AND h.record_id IS DISTINCT FROM $6
        AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($7) GROUP BY 1) s',
      line#>>ARRAY['at', one#>>'{lines,amountFieldId}'], head->>'table', line->>'table', line#>>ARRAY['at', one#>>'{lines,relationId}'],
      head#>>ARRAY['at', one->>'invoiceRelationId'], head#>>ARRAY['at', one->>'stateFieldId'])
      INTO found USING t, e, company, invoice, one->>'entityId',
        CASE WHEN one->>'entityId'=own_entity THEN own END, ARRAY(SELECT jsonb_array_elements_text(one->'live'));
    credits := credits || found; END LOOP;
  -- An application of an issued line credit is already included in full.
  -- Other credits count only what they applied to this invoice, including
  -- separate applications of the same source through different types.
  FOR one IN SELECT u FROM jsonb_array_elements(uses) u LOOP
    head := north_star_internal.open_item_credit_names(storage, one#>>'{credit,entityId}');
    line := north_star_internal.open_item_credit_names(storage, one#>>'{application,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',k,''amount'',v) ORDER BY k),''[]'') FROM (
      SELECT a.%1$I AS k, sum(a.%2$I)::text AS v FROM north_star_module.%3$I a
      WHERE (a.tenant_id,a.environment_id,a.legal_entity_id,a.%4$I)=($1,$2,$3,$4) AND a.archived_at IS NULL
        AND a.%1$I IS DISTINCT FROM $6
        AND NOT $7 @> jsonb_build_array(jsonb_build_object(''entity'',$5,''record'',a.%1$I))
        AND EXISTS (SELECT FROM north_star_module.%5$I h
          WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,a.%1$I)
            AND h.archived_at IS NULL) GROUP BY 1) s',
      line#>>ARRAY['at', one#>>'{application,sourceRelationId}'], line#>>ARRAY['at', one#>>'{application,amountFieldId}'],
      line->>'table', line#>>ARRAY['at', one#>>'{application,targetRelationId}'], head->>'table')
      INTO found USING t, e, company, invoice, one#>>'{credit,entityId}',
        CASE WHEN one#>>'{credit,entityId}'=own_entity THEN own END, credits;
    applied := applied || found; END LOOP;
  -- Keep one amount per credit and the first appearance order of the plan.
  RETURN credits || (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'entity',kind,'record',paper,'amount',amount) ORDER BY first_seen),'[]')
    FROM (SELECT x->>'entity' AS kind, x->>'record' AS paper,
        sum((x->>'amount')::numeric)::text AS amount, min(n) AS first_seen
      FROM jsonb_array_elements(applied) WITH ORDINALITY AS a(x,n) GROUP BY 1,2) s); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_invoice_credits_typed(jsonb,jsonb,jsonb,uuid,uuid,uuid,text)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;

-- The deferred application check has no current credit to leave out.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_invoice_credits(
  creditors jsonb, uses jsonb, storage jsonb, company uuid, invoice uuid, own uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.open_item_invoice_credits_typed(creditors, uses, storage, company, invoice, own, NULL) $$;

-- 0241, now named open_item_post_base_facts. The amount already taken
-- on a line and the amount already taken on the invoice exclude the same
-- pair of credit type and record, including during final verification.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_base_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_post_scheduled_facts(binding, storage, item_id, company);
  item jsonb := binding->'item'; credits jsonb := item->'credits'; invoice jsonb := credits->'invoice'; own jsonb; other jsonb; line jsonb;
  head jsonb; billed jsonb; lines jsonb; creditor jsonb; taken jsonb; target jsonb; prior jsonb := '{}'; BEGIN
  IF credits IS NULL THEN RETURN facts; END IF;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT to_jsonb(h) FROM north_star_module.%I h
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL', own->>'table')
    INTO head USING t, e, item_id, company;
  other := north_star_internal.open_item_credit_names(storage, invoice->>'entityId');
  EXECUTE format('SELECT to_jsonb(h) FROM north_star_module.%I h
    WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL', other->>'table')
    INTO billed USING t, e, (head->>(own#>>ARRAY['at', credits->>'invoiceRelationId']))::uuid, company;
  IF billed IS NULL THEN RETURN facts || jsonb_build_object('creditedInvoice', jsonb_build_object('found', false)); END IF;
  -- This credit's lines, each with the invoice line it names and that line's own document.
  line := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  target := north_star_internal.open_item_credit_names(storage, invoice#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''line'',b.record_id,''document'',b.%I,''billed'',b.%I::text,''taken'',l.%I::text)
        ORDER BY l.record_id),''[]'')
      FROM north_star_module.%I l LEFT JOIN north_star_module.%I b
        ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I) AND b.archived_at IS NULL
      WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',
      target#>>ARRAY['at', invoice#>>'{lines,relationId}'], target#>>ARRAY['at', invoice#>>'{lines,amountFieldId}'],
      line#>>ARRAY['at', item#>>'{lines,amountFieldId}'], line->>'table', target->>'table',
      line#>>ARRAY['at', credits->>'lineRelationId'], line#>>ARRAY['at', item#>>'{lines,relationId}'])
      INTO lines USING t, e, company, item_id;
  -- What every other issued credit of this invoice already takes, per invoice line.
  FOR creditor IN SELECT c FROM jsonb_array_elements(credits->'creditors') c LOOP
    own := north_star_internal.open_item_credit_names(storage, creditor->>'entityId');
    line := north_star_internal.open_item_credit_names(storage, creditor#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_object_agg(k,v),''{}'') FROM (SELECT l.%I::text AS k, sum(l.%I)::text AS v
      FROM north_star_module.%I l JOIN north_star_module.%I h
        ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I)=($1,$2,$3,$4) AND h.record_id IS DISTINCT FROM $5
        AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($6) GROUP BY 1) s',
      line#>>ARRAY['at', creditor->>'lineRelationId'], line#>>ARRAY['at', creditor#>>'{lines,amountFieldId}'],
      line->>'table', own->>'table', line#>>ARRAY['at', creditor#>>'{lines,relationId}'],
      own#>>ARRAY['at', creditor->>'invoiceRelationId'], own#>>ARRAY['at', creditor->>'stateFieldId'])
      INTO taken USING t, e, company, (billed->>'record_id')::uuid,
        CASE WHEN creditor->>'entityId'=item->>'entityId' THEN item_id END,
        ARRAY(SELECT jsonb_array_elements_text(creditor->'live'));
    SELECT coalesce(jsonb_object_agg(k, (coalesce((prior->>k)::numeric, 0) + coalesce((taken->>k)::numeric, 0))::text), '{}') INTO prior
      FROM (SELECT jsonb_object_keys(prior || taken) AS k) keys; END LOOP;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  RETURN facts || jsonb_build_object('creditedInvoice', jsonb_build_object('found', true, 'recordId', billed->'record_id',
    'live', coalesce(invoice->'live' ? (billed->>(other#>>ARRAY['at', invoice->>'stateFieldId'])), false),
    'sameParty', (billed->>(other#>>ARRAY['at', invoice->>'counterpartyRelationId']))
      IS NOT DISTINCT FROM (head->>(own#>>ARRAY['at', item->>'counterpartyRelationId'])),
    'sameCurrency', (billed->>(other#>>ARRAY['at', invoice->>'currencyFieldId'])) IS NOT DISTINCT FROM (facts->>'currency'),
    'day', billed->(other#>>ARRAY['at', invoice->>'documentDateFieldId']), 'lines', lines, 'prior', prior,
    'billed', billed->>(other#>>ARRAY['at', invoice->>'totalFieldId']),
    'otherCredits', north_star_internal.open_item_invoice_credits_typed(credits->'creditors', credits->'uses', storage, company,
      (billed->>'record_id')::uuid, item_id, item->>'entityId'))); END $$;
