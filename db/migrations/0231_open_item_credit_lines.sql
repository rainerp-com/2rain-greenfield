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
--  * every credit counts, whatever its kind: this credit, the other line credits
--    of the invoice and every other credit note used on it take together at most
--    what the invoice billed (`creditors` and `uses` on the binding). The review
--    names them from the same plan, so its digest changes when one is added;
--  * each leg goes back to the account of the invoice's own entry, whatever the
--    account map says now; an invoice with no entry cannot be credited in books
--    that have started, nor one booked on several accounts (the entry does not
--    say which line went where) or on an account no longer in use.
-- The other order is held to the same total: a credit note applied to an invoice
-- that has line credits is checked by a deferred trigger on its confirmed grant,
-- under the row lock the application holds on the invoice to commit.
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

-- Every credit note that takes something off one invoice, once each: a line
-- credit issued for it with its whole amount, used or not, and any other credit
-- note with what is used on it. `own` is the credit being issued, left out.
CREATE FUNCTION north_star_internal.open_item_invoice_credits(creditors jsonb, uses jsonb, storage jsonb, company uuid, invoice uuid, own uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  one jsonb; head jsonb; line jsonb; found jsonb; credits jsonb := '[]'; BEGIN
  FOR one IN SELECT c FROM jsonb_array_elements(creditors) c LOOP
    head := north_star_internal.open_item_credit_names(storage, one->>'entityId');
    line := north_star_internal.open_item_credit_names(storage, one#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',k,''amount'',v) ORDER BY k),''[]'') FROM (
      SELECT h.record_id AS k, sum(l.%I)::text AS v FROM north_star_module.%I h JOIN north_star_module.%I l
        ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I)=($1,$2,$3,$4) AND h.record_id IS DISTINCT FROM $6
        AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($7) GROUP BY 1) s',
      line#>>ARRAY['at', one#>>'{lines,amountFieldId}'], head->>'table', line->>'table', line#>>ARRAY['at', one#>>'{lines,relationId}'],
      head#>>ARRAY['at', one->>'invoiceRelationId'], head#>>ARRAY['at', one->>'stateFieldId'])
      INTO found USING t, e, company, invoice, one->>'entityId', own, ARRAY(SELECT jsonb_array_elements_text(one->'live'));
    credits := credits || found; END LOOP;
  FOR one IN SELECT u FROM jsonb_array_elements(uses) u LOOP
    line := north_star_internal.open_item_credit_names(storage, one#>>'{application,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',k,''amount'',v) ORDER BY k),''[]'') FROM (
      SELECT a.%1$I AS k, sum(a.%2$I)::text AS v FROM north_star_module.%3$I a
      WHERE (a.tenant_id,a.environment_id,a.legal_entity_id,a.%4$I)=($1,$2,$3,$4) AND a.archived_at IS NULL
        AND a.%1$I IS DISTINCT FROM $6 AND NOT $7 @> jsonb_build_array(jsonb_build_object(''record'',a.%1$I)) GROUP BY 1) s',
      line#>>ARRAY['at', one#>>'{application,sourceRelationId}'], line#>>ARRAY['at', one#>>'{application,amountFieldId}'],
      line->>'table', line#>>ARRAY['at', one#>>'{application,targetRelationId}'])
      INTO found USING t, e, company, invoice, one#>>'{credit,entityId}', own, credits;
    credits := credits || found; END LOOP;
  RETURN credits; END $$;

ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_scheduled_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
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
    'day', billed->(other#>>ARRAY['at', invoice->>'documentDateFieldId']), 'lines', lines, 'prior', prior,
    'billed', billed->>(other#>>ARRAY['at', invoice->>'totalFieldId']),
    'otherCredits', north_star_internal.open_item_invoice_credits(credits->'creditors', credits->'uses', storage, company,
      (billed->>'record_id')::uuid, item_id))); END $$;

ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_scheduled_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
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
  SELECT sum((l->>'taken')::numeric) INTO own FROM jsonb_array_elements(invoice->'lines') l;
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
    WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) AND NOT a.active ORDER BY a.account_code LIMIT 1;
  IF retired IS NOT NULL THEN RAISE EXCEPTION 'openItemPost.creditAccountRetired: %', retired; END IF;
  plan := north_star_internal.open_item_post_scheduled_plan(binding, company, item_id, facts - 'creditedInvoice', components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF entry IS NULL THEN RAISE EXCEPTION 'openItemPost.creditInvoiceNotPosted'; END IF;
  -- The entry holds one amount per account and names no invoice line.
  IF (SELECT count(DISTINCT (l.role_id, l.account_id)) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry)) <> 2 THEN
    RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    SELECT array_agg(DISTINCT l.account_id) INTO booked FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.entry_id,l.role_id)=(t,e,entry,leg->>'roleId')
        AND l.qualifier IS NOT DISTINCT FROM leg->>'qualifier' AND l.side <> leg->>'side';
    IF coalesce(cardinality(booked), 0) <> 1 THEN RAISE EXCEPTION 'openItemPost.creditInvoiceAccounts'; END IF;
    legs := legs || jsonb_build_array(leg || jsonb_build_object('accountId', booked[1])); END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs', legs, 'creditedInvoice', invoice->'recordId',
    'otherCredits', invoice->'otherCredits');
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- A credit note used on an invoice that has line credits: the same total, checked
-- once its application lines are written, by commit at the latest.
CREATE FUNCTION north_star_internal.open_item_verify_credits() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; storage jsonb; names jsonb; line jsonb; doc record; taken numeric; BEGIN
  IF NEW.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_apply' THEN RETURN NULL; END IF;
  binding := north_star_internal.open_item_post_binding(NEW.release_id, NEW.operation_id, NEW.capability_id);
  IF NOT binding ? 'creditors' THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(NEW.release_id, 'northstar.compiler:projection-family.storage-target');
  names := north_star_internal.open_item_credit_names(storage, binding#>>'{target,entityId}');
  FOR line IN SELECT l FROM jsonb_array_elements(NEW.input#>'{arguments,lines}') l LOOP
    EXECUTE format('SELECT legal_entity_id AS company, %I::numeric AS billed, %I::text AS currency FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)', names#>>ARRAY['at', binding#>>'{target,totalFieldId}'],
      names#>>ARRAY['at', binding#>>'{target,currencyFieldId}'], names->>'table')
      INTO doc USING NEW.tenant_id, NEW.environment_id, (line->>'target')::uuid;
    SELECT coalesce(sum((c->>'amount')::numeric), 0) INTO taken FROM jsonb_array_elements(
      north_star_internal.open_item_invoice_credits(binding->'creditors', binding->'creditUses', storage, doc.company,
        (line->>'target')::uuid, NULL)) c;
    IF taken > doc.billed IS NOT FALSE THEN
      RAISE EXCEPTION 'openItemPost.creditUseOverInvoice: % % %', doc.currency,
        greatest(doc.billed - taken + (line->>'amount')::numeric, 0), line->>'amount'; END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER open_item_verify_credits AFTER UPDATE ON platform.open_item_approval_grants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_verify_credits();

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['open_item_credit_names(jsonb,text)', 'open_item_verify_credits()',
      'open_item_invoice_credits(jsonb,jsonb,jsonb,uuid,uuid,uuid)', 'open_item_post_facts(jsonb,jsonb,uuid,uuid)',
      'open_item_post_scheduled_facts(jsonb,jsonb,uuid,uuid)', 'open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)',
      'open_item_post_scheduled_plan(jsonb,uuid,uuid,jsonb,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION north_star_internal.%s FROM PUBLIC, north_star_runtime, north_star_module_runtime', routine); END LOOP; END $access$;
