-- SUPPLIER-CREDIT-1: a supplier's credit note for goods that went back after they
-- were billed (`item.returned` on the credit type's binding; operation reader rung
-- RETURNED_GOODS_OPERATION_READER). It names no record type. Absent the key, facts,
-- plan and digest are byte for byte what they were.
--
-- Dr payable (what the supplier credits), Cr clearing (the cents that wait on the
-- return, 0248), and what is between them on "Price difference" (0249).
-- The review and the post read the same functions, the second time under the locks
-- of the credit record and of the arrivals' clearing rows, so what a person
-- confirms is what is written:
--  * every line names a line of the one return the credit names, whose goods wait
--    for a credit; same company, supplier (the bill's) and currency; not dated
--    before the goods went back; quantity and amount above zero; no tax;
--  * never more units than went back less those credited or in stock again, and the
--    cents due for all of those, the last part taking what is left;
--  * a void is the exact mirror, use by use, and the return waits again.
-- Price difference is an origin account: the one ledger writer refuses it without
-- this credit's own claim, whoever writes and by whatever way.
-- No role, permission or table grant.

-- The credit's claim joins the two origins there are (0146, 0174, 0248).
CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.bill_clearing_claims WHERE reason_code<>'stock.return'
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.supplier_credit_claims WHERE reason_code<>'stock.takeBack';
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.ledger_price_difference_origin() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  INSERT INTO platform.ledger_origin_accounts VALUES (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.account_id) ON CONFLICT DO NOTHING;
  RETURN NULL; END $$;
CREATE TRIGGER price_difference_origin AFTER INSERT ON platform.ledger_accounts
  FOR EACH ROW WHEN (NEW.kind_role_id='northstar.ledger:role.purchase_price_variance')
  EXECUTE FUNCTION north_star_internal.ledger_price_difference_origin();
INSERT INTO platform.ledger_origin_accounts SELECT tenant_id,environment_id,company_id,account_id FROM platform.ledger_accounts
  WHERE kind_role_id='northstar.ledger:role.purchase_price_variance' ON CONFLICT DO NOTHING;

-- The other credits of this supplier that are not used up, to be read before one
-- more is entered: a typed credit for the same goods is the likely double.
CREATE FUNCTION north_star_internal.supplier_open_credits(back jsonb,storage jsonb,company uuid,party text,own uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); one jsonb; found jsonb; credits jsonb:='[]'; BEGIN
  FOR one IN SELECT c FROM jsonb_array_elements(back->'credits') c LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entity'',$5,''record'',record_id,''currency'',%I,''amount'',%I::text) ORDER BY record_id),''[]'')
        FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND %I::text=$4 AND record_id<>$6
          AND archived_at IS NULL AND %I=ANY($7)',
      north_star_internal.bill_issue_storage_field(storage,one->>'entityId',one->>'currencyFieldId'),
      north_star_internal.bill_issue_storage_field(storage,one->>'entityId',one->>'balanceFieldId'),
      north_star_internal.bill_issue_storage_table(storage,one->>'entityId'),
      north_star_internal.bill_issue_storage_relation(storage,one->>'counterpartyRelationId',one->>'entityId'),
      north_star_internal.bill_issue_storage_field(storage,one->>'entityId',one->>'stateFieldId'))
      INTO found USING t,e,company,party,one->>'entityId',own,ARRAY(SELECT jsonb_array_elements_text(one->'live'));
    credits:=credits||found; END LOOP;
  RETURN credits; END $$;

ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_base_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb,storage jsonb,item_id uuid,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  facts jsonb:=north_star_internal.open_item_post_base_facts(binding,storage,item_id,company);
  item jsonb:=binding->'item'; back jsonb:=item->'returned'; went jsonb:=back->'sendBack'; party text; sent uuid; lines jsonb; one jsonb; line jsonb; billed text; BEGIN
  IF back IS NULL THEN RETURN facts; END IF;
  EXECUTE format('SELECT %I::text,%I::uuid FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
      north_star_internal.bill_issue_storage_relation(storage,item->>'counterpartyRelationId',item->>'entityId'),
      north_star_internal.bill_issue_storage_relation(storage,back->>'returnRelationId',item->>'entityId'),
      north_star_internal.bill_issue_storage_table(storage,item->>'entityId'))
    INTO party,sent USING t,e,item_id,company;
  -- Each line, the return line it names, that line's own document, and what waits
  -- for it: the return's movement of the arrival line it sent back.
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''lineId'',l.record_id,''quantity'',l.%1$I::text,''credited'',l.%2$I::text,
        ''returnLine'',r.record_id,''document'',r.%3$I) || coalesce(to_jsonb(w),''{}'') ORDER BY l.record_id),''[]'')
      FROM north_star_module.%4$I l LEFT JOIN north_star_module.%5$I r
        ON (r.tenant_id,r.environment_id,r.legal_entity_id,r.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%6$I) AND r.archived_at IS NULL
      LEFT JOIN LATERAL (SELECT d.movement_id AS "movementId",d.receipt_movement_id AS "receiptMovement",trim_scale(d.quantity)::text AS "sentBack",
          d.amount_minor::text AS "dueMinor",d.currency_code AS "currency",d.clearing_account_id AS "accountId",
          north_star_internal.ledger_business_day($3,m.effective_at) AS "day",h.entity_id AS "billEntity",h.record_id AS "billId",
          trim_scale(coalesce(u.units,0))::text AS "usedUnits",coalesce(u.minor,0)::text AS "usedMinor"
        FROM platform.inventory_movement_facts m JOIN platform.stock_return_credits_due d USING(tenant_id,environment_id,company_id,movement_id)
        JOIN platform.bill_clearing_claims h ON (h.tenant_id,h.environment_id,h.company_id,h.claim_id)=($1,$2,$3,d.bill_claim_id)
        LEFT JOIN LATERAL (SELECT sum(x.quantity) AS units,sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=($1,$2,$3,d.movement_id)) u ON true
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_entity_id,m.source_record_id,m.source_line_id)=($1,$2,$3,$5,r.%3$I,r.%7$I)) w ON true
      WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%8$I)=($1,$2,$3,$4) AND l.archived_at IS NULL',
      north_star_internal.bill_issue_storage_field(storage,item#>>'{lines,entityId}',back->>'quantityFieldId'),
      north_star_internal.bill_issue_storage_field(storage,item#>>'{lines,entityId}',item#>>'{lines,amountFieldId}'),
      north_star_internal.bill_issue_storage_relation(storage,went->>'lineParentRelationId',went->>'lineEntityId'),
      north_star_internal.bill_issue_storage_table(storage,item#>>'{lines,entityId}'),
      north_star_internal.bill_issue_storage_table(storage,went->>'lineEntityId'),
      north_star_internal.bill_issue_storage_relation(storage,back->>'lineRelationId',item#>>'{lines,entityId}'),
      north_star_internal.bill_issue_storage_relation(storage,went->>'originalLineRelationId',went->>'lineEntityId'),
      north_star_internal.bill_issue_storage_relation(storage,item#>>'{lines,relationId}',item#>>'{lines,entityId}'))
    INTO lines USING t,e,company,item_id,went->>'entityId';
  -- The supplier of these goods is the one of the bill that billed them.
  FOR one IN SELECT DISTINCT jsonb_build_object('entity',l->'billEntity','record',l->'billId') FROM jsonb_array_elements(lines) l WHERE l ? 'billId' LOOP
    SELECT b INTO line FROM jsonb_array_elements(back->'bills') b WHERE b->>'entityId'=one->>'entity';
    billed:=NULL;
    IF line IS NOT NULL THEN
      EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
        north_star_internal.bill_issue_storage_relation(storage,line->>'counterpartyRelationId',line->>'entityId'),
        north_star_internal.bill_issue_storage_table(storage,line->>'entityId')) INTO billed USING t,e,(one->>'record')::uuid,company; END IF;
    SELECT jsonb_agg(CASE WHEN l->>'billId'=one->>'record' THEN l||jsonb_build_object('supplier',billed) ELSE l END ORDER BY n) INTO lines
      FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,n); END LOOP;
  RETURN facts||jsonb_build_object('returnedGoods',jsonb_build_object('returnId',sent,'supplier',party,'lines',lines,
    'otherCredits',north_star_internal.supplier_open_credits(back,storage,company,party,item_id))); END $$;

ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_base_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb,company uuid,item_id uuid,facts jsonb,components jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  goods jsonb:=facts->'returnedGoods'; plan jsonb; control jsonb; clearing jsonb; lines jsonb; over jsonb; total bigint; difference bigint; minor smallint;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; BEGIN
  IF NOT (binding->'item') ? 'returned' THEN
    RETURN north_star_internal.open_item_post_base_plan(binding,company,item_id,facts,components); END IF;
  IF binding ? 'tax' OR components IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'supplierCredit.taxed'; END IF;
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
  SELECT jsonb_agg(l||jsonb_build_object('creditedMinor',north_star_internal.ledger_minor_units((l->>'credited')::numeric,minor)::text,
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
  IF control->>'side' IS DISTINCT FROM 'D'
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'creditedMinor')::bigint) FROM jsonb_array_elements(lines) l)
     OR (SELECT count(*) FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance)<>1 OR jsonb_array_length(plan->'legs')<>2 THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  difference:=total-(control->>'amount')::bigint;
  plan:=(plan-'postingDigest')||jsonb_build_object('returnedGoods',goods||jsonb_build_object('lines',lines,'differenceMinor',difference::text),
    'legs',jsonb_build_array(control)||coalesce(clearing,'[]')||CASE WHEN difference=0 THEN '[]'::jsonb ELSE (
      SELECT jsonb_build_array(l||jsonb_build_object('amount',abs(difference)::text,'side',CASE WHEN difference>0 THEN 'D' ELSE 'C' END))
        FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=variance) END);
  RETURN plan||jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- A void is the exact mirror of the credit's entry and of each of its uses (0182).
CREATE FUNCTION north_star_internal.supplier_credit_void(grant_key uuid,released uuid,operation text,item_id uuid,binding jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; item jsonb:=binding->'item'; storage jsonb; company uuid; revision bigint; issue platform.supplier_credit_claims;
  original platform.ledger_entries; day date; mirror jsonb; claim uuid; undone integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_void'
     OR binding->>'bindingVersion' IS DISTINCT FROM 'openItem.void/v1'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
     OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  EXECUTE format('SELECT legal_entity_id,revision FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL AND xmin=pg_current_xact_id()::xid FOR NO KEY UPDATE',north_star_internal.bill_issue_storage_table(storage,item->>'entityId'))
    INTO company,revision USING t,e,item_id;
  IF company IS NULL OR revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1 THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  SELECT * INTO issue FROM platform.supplier_credit_claims c WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
    (t,e,company,item->>'entityId',item_id,'credit.issue');
  IF NOT FOUND THEN RAISE EXCEPTION 'supplierCredit.voidUnavailable'; END IF;
  SELECT x.* INTO original FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x
      ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code)=(t,e,company,d.entry_id,d.currency_code)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
        (t,e,company,item->>'entityId',item_id,'openItem.issue',issue.grant_id)
      AND x.entry_kind='posting' AND x.reason_code='openItem.issue' AND x.inputs_digest=issue.inputs_digest;
  IF NOT FOUND THEN RAISE EXCEPTION 'supplierCredit.voidUnavailable'; END IF;
  PERFORM FROM north_star_internal.bill_lock_receipts(company,original.currency_code,ARRAY(SELECT DISTINCT d.receipt_movement_id
    FROM platform.stock_return_credit_uses u JOIN platform.stock_return_credits_due d USING(tenant_id,environment_id,company_id,movement_id)
    WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,company,issue.claim_id)));
  day:=greatest(north_star_internal.ledger_business_day(company,clock_timestamp()),original.accounting_date);
  SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ORDER BY l.line_number) INTO mirror
    FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=
      (t,e,company,original.entry_id,original.currency_code);
  INSERT INTO platform.supplier_credit_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,original_entry_id,inputs_digest)
    VALUES (t,e,company,item->>'entityId',item_id,'credit.void',grant_key,released,original.entry_id,
      north_star_internal.ledger_entry_digest(company,'posting',original.currency_code,day,mirror,
        jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',revision,
          'sourceLineSetVersion',0,'ruleId',original.rule_id,'ruleVersion',original.rule_version,'reasonCode','openItem.void',
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key))) RETURNING claim_id INTO claim;
  PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id);
  INSERT INTO platform.stock_return_credit_uses(tenant_id,environment_id,company_id,claim_id,movement_id,line_id,kind,currency_code,
      quantity,clearing_minor,credited_minor,difference_minor,reversal_of)
    SELECT t,e,company,claim,u.movement_id,u.line_id,'credit',u.currency_code,-u.quantity,-u.clearing_minor,-u.credited_minor,-u.difference_minor,u.use_id
      FROM platform.stock_return_credit_uses u WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,company,issue.claim_id) ORDER BY u.line_id;
  GET DIAGNOSTICS undone=ROW_COUNT;
  IF undone=0 THEN RAISE EXCEPTION 'supplierCredit.voidUnavailable'; END IF; END $$;

ALTER FUNCTION north_star_internal.open_item_post_scheduled(uuid,uuid,text,uuid) RENAME TO open_item_post_claimed;
CREATE FUNCTION north_star_internal.open_item_post_scheduled(grant_key uuid,released uuid,operation text,item_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; company uuid; facts jsonb; plan jsonb; claim uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding:=north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  item:=binding->'item';
  IF binding->>'bindingVersion'='openItem.void/v1' AND EXISTS (SELECT FROM platform.supplier_credit_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=(t,e,item->>'entityId',item_id,'credit.issue')) THEN
    PERFORM north_star_internal.supplier_credit_void(grant_key,released,operation,item_id,binding); RETURN; END IF;
  IF NOT coalesce(item ? 'returned',false) OR binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue' OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    PERFORM north_star_internal.open_item_post_claimed(grant_key,released,operation,item_id); RETURN; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',north_star_internal.bill_issue_storage_table(storage,item->>'entityId')) INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL ORDER BY record_id FOR SHARE',
    north_star_internal.bill_issue_storage_table(storage,item#>>'{lines,entityId}'),
    north_star_internal.bill_issue_storage_relation(storage,item#>>'{lines,relationId}',item#>>'{lines,entityId}')) USING t,e,item_id,company;
  -- Refused in words before a lock is taken, then read and planned again after it:
  -- another credit, or goods in stock again, change the plan and so its digest.
  facts:=north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  PERFORM north_star_internal.open_item_post_plan(binding,company,item_id,facts,'[]');
  PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
    ARRAY(SELECT DISTINCT (l->>'receiptMovement')::uuid FROM jsonb_array_elements(facts#>'{returnedGoods,lines}') l));
  facts:=north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  plan:=north_star_internal.open_item_post_plan(binding,company,item_id,facts,'[]');
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  INSERT INTO platform.supplier_credit_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
    VALUES (t,e,company,item->>'entityId',item_id,'credit.issue',grant_key,released,
      north_star_internal.ledger_entry_digest(company,'posting',facts->>'currency',north_star_internal.ledger_civil_date(facts->>'day'),plan->'legs',
        jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
          'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)))
    RETURNING claim_id INTO claim;
  PERFORM north_star_internal.open_item_post_claimed(grant_key,released,operation,item_id);
  INSERT INTO platform.stock_return_credit_uses(tenant_id,environment_id,company_id,claim_id,movement_id,line_id,kind,currency_code,
      quantity,clearing_minor,credited_minor,difference_minor)
    SELECT t,e,company,claim,(l->>'movementId')::uuid,(l->>'lineId')::uuid,'credit',facts->>'currency',(l->>'quantity')::numeric,
        (l->>'clearingMinor')::bigint,(l->>'creditedMinor')::bigint,(l->>'clearingMinor')::bigint-(l->>'creditedMinor')::bigint
      FROM jsonb_array_elements(plan#>'{returnedGoods,lines}') l ORDER BY l->>'lineId'; END $$;

-- At commit: the claim has its one entry, its uses are whole, a void undoes each
-- use of its credit once and exactly, and what the entry moved on the clearing
-- accounts and on Price difference is what the uses say.
CREATE FUNCTION north_star_internal.supplier_credit_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.company_id; entry uuid; issue uuid;
  variance constant text:='northstar.ledger:role.purchase_price_variance'; difference constant uuid:='00000000-0000-0000-0000-000000000000'; BEGIN
  SELECT x.entry_id INTO entry FROM platform.open_item_post_dispositions d JOIN platform.ledger_entries x USING(tenant_id,environment_id,company_id,entry_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.grant_id,d.reason_code)=(t,e,c,NEW.entity_id,NEW.record_id,NEW.grant_id,
      CASE NEW.reason_code WHEN 'credit.issue' THEN 'openItem.issue' ELSE 'openItem.void' END) AND x.inputs_digest=NEW.inputs_digest;
  IF NEW.claimed_xact<>pg_current_xact_id() OR entry IS NULL OR NOT EXISTS (SELECT FROM platform.stock_return_credit_uses u
      WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id) AND u.kind='credit' AND (u.reversal_of IS NULL)=(NEW.reason_code='credit.issue')) THEN
    RAISE EXCEPTION 'supplierCredit.postingRequired'; END IF;
  IF NEW.reason_code='credit.void' THEN
    SELECT h.claim_id INTO issue FROM platform.supplier_credit_claims h WHERE (h.tenant_id,h.environment_id,h.company_id,h.entity_id,h.record_id,h.reason_code)=
      (t,e,c,NEW.entity_id,NEW.record_id,'credit.issue');
    IF EXISTS (SELECT FROM (SELECT * FROM platform.stock_return_credit_uses WHERE (tenant_id,environment_id,company_id,claim_id)=(t,e,c,issue)) o
        FULL JOIN (SELECT * FROM platform.stock_return_credit_uses WHERE (tenant_id,environment_id,company_id,claim_id)=(t,e,c,NEW.claim_id)) u ON u.reversal_of=o.use_id
        WHERE (o.movement_id,o.line_id,-o.quantity,-o.clearing_minor,-o.credited_minor,-o.difference_minor) IS DISTINCT FROM
          (u.movement_id,u.line_id,u.quantity,u.clearing_minor,u.credited_minor,u.difference_minor)) THEN
      RAISE EXCEPTION 'supplierCredit.postingRequired'; END IF; END IF;
  IF EXISTS (SELECT FROM
      (SELECT CASE WHEN a.kind_role_id=variance THEN difference ELSE l.account_id END AS account,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
        FROM platform.ledger_lines l JOIN platform.ledger_origin_accounts o USING(tenant_id,environment_id,company_id,account_id)
        JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
        WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,entry) GROUP BY 1) posted
      FULL JOIN (SELECT account,sum(net) AS net FROM (SELECT d.clearing_account_id AS account,-u.clearing_minor AS net
            FROM platform.stock_return_credit_uses u JOIN platform.stock_return_credits_due d USING(tenant_id,environment_id,company_id,movement_id)
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id)
          UNION ALL SELECT difference,u.difference_minor FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(t,e,c,NEW.claim_id)) x GROUP BY 1 HAVING sum(net)<>0) used USING (account)
      WHERE posted.net IS DISTINCT FROM used.net) THEN RAISE EXCEPTION 'supplierCredit.postingRequired'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER supplier_credit_complete AFTER INSERT ON platform.supplier_credit_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.reason_code IN ('credit.issue','credit.void'))
  EXECUTE FUNCTION north_star_internal.supplier_credit_complete();

-- "Returned, credit expected": every returned line of this return, arrival, order
-- or supplier that no credit has taken yet, for a person who may read all that
-- the return reads (inventory_valued_route). Reached through the one cost read
-- the runtime may already execute (0101), asked for by this name.
CREATE FUNCTION north_star_internal.supplier_credits_waiting(entity text,c uuid,r uuid,record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  storage jsonb; types jsonb; bills uuid[]; one record; found uuid[]; result jsonb; BEGIN
  storage:=north_star_internal.inventory_stock_plan(t,e,r);
  SELECT jsonb_agg(v#>>'{block,header,entity}') INTO types FROM jsonb_array_elements(storage#>'{documentStock,operations}') v
    WHERE v#>>'{block,effect}'='sendBack' AND north_star_internal.inventory_valued_route(v->>'operationId',c,r) IS NOT NULL;
  IF types IS NULL THEN RETURN NULL; END IF;
  -- A supplier's page: the bills of that supplier.
  FOR one IN SELECT DISTINCT op#>>'{openItem,item,entityId}' AS bill,rel#>>'{relationColumn,physicalName}' AS party
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,'northstar.compiler:projection-family.operation-catalog')->'operations') op
      JOIN jsonb_array_elements(storage->'relations') rel ON rel->>'relationId'=op#>>'{openItem,item,counterpartyRelationId}'
      WHERE op#>>'{openItem,item,direction}'='payable' AND op#>>'{openItem,item,side}'='debit' AND rel->>'targetEntityId'=entity LOOP
    EXECUTE format('SELECT array_agg(record_id) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND %I::text=$4',
      north_star_internal.bill_issue_storage_table(storage,one.bill),one.party) INTO found USING t,e,c,record::text;
    bills:=coalesce(bills,'{}')||coalesce(found,'{}'); END LOOP;
  SELECT jsonb_agg(jsonb_build_object('entity',m.source_entity_id,'record',m.source_record_id,'unit',m.base_unit_id,
      'sentBack',trim_scale(d.quantity)::text,'quantity',trim_scale(d.quantity-coalesce(u.units,0))::text,'currency',d.currency_code,
      'amountMinor',(d.amount_minor-coalesce(u.minor,0))::text,'minorUnit',k.minor_unit) ORDER BY m.effective_at,m.movement_id) INTO result
    FROM platform.stock_return_credits_due d JOIN platform.inventory_movement_facts m USING(tenant_id,environment_id,company_id,movement_id)
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,d.receipt_movement_id)
    JOIN platform.bill_clearing_claims h ON (h.tenant_id,h.environment_id,h.company_id,h.claim_id)=(t,e,c,d.bill_claim_id)
    JOIN platform.ledger_currencies k ON k.currency_code=d.currency_code
    LEFT JOIN LATERAL (SELECT sum(x.quantity) AS units,sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,c,d.movement_id)) u ON true
    WHERE (d.tenant_id,d.environment_id,d.company_id)=(t,e,c) AND types ? m.source_entity_id AND d.quantity>coalesce(u.units,0)
      AND ((m.source_entity_id,m.source_record_id)=(entity,record) OR (o.source_entity_id,o.source_record_id)=(entity,record)
        OR (o.cost_object_entity_id,o.cost_object_record_id)=(entity,record) OR h.record_id=ANY(bills));
  RETURN result; END $$;

-- How much of one arrival's line went back after its supplier had billed it: the
-- bill's page leaves those goods on the bill (a credit clears them). Nothing for
-- a person who may not read what the return reads.
CREATE FUNCTION north_star_internal.supplier_billed_returns(c uuid,r uuid,line uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT to_jsonb((SELECT trim_scale(coalesce(sum(d.quantity),0))::text FROM platform.stock_return_credits_due d
      JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=
        (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)
      WHERE (d.tenant_id,d.environment_id,d.company_id,o.source_line_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,line)))
    WHERE EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(
        north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),r)#>'{documentStock,operations}') v
      WHERE v#>>'{block,effect}'='sendBack' AND north_star_internal.inventory_valued_route(v->>'operationId',c,r) IS NOT NULL) $$;

-- 0101 whole, plus the two questions above.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_document_cost_read(entity text,c uuid,r uuid,q text,record uuid,revision bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_document_grants; route jsonb; result jsonb; BEGIN
  IF q='northstar.stock:question.credits_waiting' THEN RETURN north_star_internal.supplier_credits_waiting(entity,c,r,record); END IF;
  IF q='northstar.stock:question.billed_returns' THEN RETURN north_star_internal.supplier_billed_returns(c,r,record); END IF;
  SELECT * INTO a FROM platform.inventory_document_grants g WHERE
    (g.tenant_id,g.environment_id,g.company_id,g.source_entity_id,g.source_record_id)=(t,e,c,entity,record)
    AND g.consumed_at IS NOT NULL AND g.source_revision<$6;
  IF NOT FOUND THEN RETURN NULL; END IF;
  route:=north_star_internal.inventory_valued_route(a.operation_id,c,r);
  IF (route->>'factReadQueryId') IS DISTINCT FROM q OR q IS NULL OR route#>>'{block,header,entity}' IS DISTINCT FROM entity THEN RETURN NULL; END IF;
  SELECT CASE WHEN count(*)=jsonb_array_length(a.reviewed->'lines') AND bool_and(north_star_internal.inventory_cost_matches(a,m))
    THEN jsonb_agg(to_jsonb(m)||jsonb_build_object('quantity_delta',trim_scale(m.quantity_delta)::text,'source_revision',m.source_revision::text,
      'components',north_star_internal.inventory_frozen_cost(m)->'components') ORDER BY m.source_line_id) END INTO result
    FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id);
  RETURN result; END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['ledger_price_difference_origin()','supplier_open_credits(jsonb,jsonb,uuid,text,uuid)','supplier_credits_waiting(text,uuid,uuid,uuid)','supplier_billed_returns(uuid,uuid,uuid)',
      'open_item_post_facts(jsonb,jsonb,uuid,uuid)','open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)','open_item_post_scheduled(uuid,uuid,text,uuid)',
      'supplier_credit_void(uuid,uuid,text,uuid,jsonb)','supplier_credit_complete()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION north_star_internal.%s FROM PUBLIC,north_star_runtime,north_star_module_runtime',routine); END LOOP; END $access$;
