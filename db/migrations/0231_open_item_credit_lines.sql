-- CREDIT-PART-1: a credit note whose every line names the invoice line it takes
-- back (`item.credits` on the credit type's binding; operation reader rung
-- CREDIT_LINES_OPERATION_READER). It names no record type. Absent the key,
-- facts, plan and digest are byte for byte what they were.
--
-- Why a migration: the credit must reverse the accounts the invoice was BOOKED
-- on, and only the owner role reads ledger_lines. The same functions serve the
-- review and the post, so what a person confirms and what is written pass the
-- same checks, the second time under the invoice's row lock:
--  * the invoice is issued, not void, of the credit's company, customer and
--    currency, and not later than the credit;
--  * every credit line names a line of that invoice, and this credit plus every
--    credit issued before it (of every credit type on that invoice type, void
--    ones left out) takes at most what the line was billed;
--  * each leg goes back to the account of the invoice's own entry, whatever the
--    account map says now; an invoice with no entry cannot be credited in books
--    that have started.
-- No table, role, grant or permission.

-- The stored names of one record type: its table, and one column per field or link.
CREATE FUNCTION north_star_internal.open_item_credit_names(storage jsonb, entity text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE header jsonb; names jsonb; links jsonb; BEGIN
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  SELECT coalesce(jsonb_object_agg(c->>'canonicalFieldId', c->>'physicalName'), '{}') INTO names
    FROM jsonb_array_elements(header->'columns') c WHERE c->>'canonicalFieldId' IS NOT NULL;
  SELECT coalesce(jsonb_object_agg(r->>'relationId', r#>>'{relationColumn,physicalName}'), '{}') INTO links
    FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'sourceEntityId' = entity AND r#>>'{relationColumn,physicalName}' IS NOT NULL;
  RETURN jsonb_build_object('table', header->>'physicalTableName', 'at', names || links); END $$;

ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_scheduled_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_post_scheduled_facts(binding, storage, item_id, company);
  item jsonb := binding->'item'; credits jsonb := item->'credits'; invoice jsonb := credits->'invoice'; own jsonb; other jsonb; line jsonb;
  head jsonb; billed jsonb; lines jsonb; creditor jsonb; taken jsonb; prior jsonb := '{}'; BEGIN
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
  DECLARE target jsonb := north_star_internal.open_item_credit_names(storage, invoice#>>'{lines,entityId}'); BEGIN
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''line'',b.record_id,''document'',b.%I,''billed'',b.%I::text,''taken'',l.%I::text)
        ORDER BY l.record_id),''[]'')
      FROM north_star_module.%I l LEFT JOIN north_star_module.%I b
        ON (b.tenant_id,b.environment_id,b.legal_entity_id,b.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I) AND b.archived_at IS NULL
      WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',
      target#>>ARRAY['at', invoice#>>'{lines,relationId}'], target#>>ARRAY['at', invoice#>>'{lines,amountFieldId}'],
      line#>>ARRAY['at', item#>>'{lines,amountFieldId}'], line->>'table', target->>'table',
      line#>>ARRAY['at', credits->>'lineRelationId'], line#>>ARRAY['at', item#>>'{lines,relationId}'])
      INTO lines USING t, e, company, item_id; END;
  -- What every other issued credit of this invoice already takes, per invoice line.
  FOR creditor IN SELECT c FROM jsonb_array_elements(credits->'creditors') c LOOP
    own := north_star_internal.open_item_credit_names(storage, creditor->>'entityId');
    line := north_star_internal.open_item_credit_names(storage, creditor#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_object_agg(k,v),''{}'') FROM (SELECT l.%I::text AS k, sum(l.%I)::text AS v
      FROM north_star_module.%I l JOIN north_star_module.%I h
        ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I)=($1,$2,$3,$4) AND h.record_id<>$5
        AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($6) GROUP BY 1) s',
      line#>>ARRAY['at', creditor->>'lineRelationId'], line#>>ARRAY['at', creditor#>>'{lines,amountFieldId}'],
      line->>'table', own->>'table', line#>>ARRAY['at', creditor#>>'{lines,relationId}'],
      own#>>ARRAY['at', creditor->>'invoiceRelationId'], own#>>ARRAY['at', creditor->>'stateFieldId'])
      INTO taken USING t, e, company, (billed->>'record_id')::uuid, item_id,
        ARRAY(SELECT jsonb_array_elements_text(creditor->'live'));
    SELECT coalesce(jsonb_object_agg(k, (coalesce((prior->>k)::numeric, 0) + coalesce((taken->>k)::numeric, 0))::text), '{}') INTO prior
      FROM (SELECT jsonb_object_keys(prior || taken) AS k) keys; END LOOP;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  RETURN facts || jsonb_build_object('creditedInvoice', jsonb_build_object('found', true, 'recordId', billed->'record_id',
    'live', coalesce(invoice->'live' ? (billed->>(other#>>ARRAY['at', invoice->>'stateFieldId'])), false),
    'sameParty', (billed->>(other#>>ARRAY['at', invoice->>'counterpartyRelationId']))
      IS NOT DISTINCT FROM (head->>(own#>>ARRAY['at', item->>'counterpartyRelationId'])),
    'sameCurrency', (billed->>(other#>>ARRAY['at', invoice->>'currencyFieldId'])) IS NOT DISTINCT FROM (facts->>'currency'),
    'day', billed->(other#>>ARRAY['at', invoice->>'documentDateFieldId']), 'lines', lines, 'prior', prior)); END $$;

ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_scheduled_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  invoice jsonb := facts->'creditedInvoice'; plan jsonb; over record; entry uuid; legs jsonb := '[]'; leg jsonb; booked uuid[]; BEGIN
  IF NOT (binding->'item') ? 'credits' THEN
    RETURN north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts, components); END IF;
  IF invoice IS NULL OR (invoice->>'found')::boolean IS DISTINCT FROM true OR (invoice->>'live')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceUnavailable'; END IF;
  IF (invoice->>'sameParty')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditPartyDiffers'; END IF;
  IF (invoice->>'sameCurrency')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'openItemPost.creditCurrencyDiffers'; END IF;
  IF invoice->>'day' IS NULL OR facts->>'day' IS NULL OR (facts->>'day')::date < (invoice->>'day')::date THEN
    RAISE EXCEPTION 'openItemPost.creditBeforeInvoice'; END IF;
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
  plan := north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts - 'creditedInvoice', components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  SELECT x.entry_id INTO entry FROM platform.ledger_entries x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code)=
      (t,e,company,binding#>>'{item,credits,invoice,entityId}',(invoice->>'recordId')::uuid,'openItem.issue')
      AND x.entry_kind = 'posting';
  IF entry IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    SELECT array_agg(DISTINCT l.account_id) INTO booked FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id,l.role_id)=(t,e,entry,leg->>'roleId')
        AND l.qualifier IS NOT DISTINCT FROM leg->>'qualifier' AND l.side <> leg->>'side';
    IF coalesce(cardinality(booked), 0) <> 1 THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
    legs := legs || jsonb_build_array(leg || jsonb_build_object('accountId', booked[1])); END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs', legs, 'creditedInvoice', invoice->'recordId');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['open_item_credit_names(jsonb,text)', 'open_item_post_facts(jsonb,jsonb,uuid,uuid)',
      'open_item_post_scheduled_facts(jsonb,jsonb,uuid,uuid)', 'open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)',
      'open_item_post_scheduled_plan(jsonb,uuid,uuid,jsonb,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION north_star_internal.%s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine);
  END LOOP; END $access$;
