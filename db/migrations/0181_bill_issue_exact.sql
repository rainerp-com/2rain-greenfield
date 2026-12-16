-- BILL-CLAIM-ISSUE-EXACT-1: the approved issue of an exact, full-quantity,
-- untaxed stock bill clears its receipts. One plan for preview and post; one
-- claim per issue grant; one writer call. Price or tax variance, partial
-- quantity, mixed or charge lines and a held receipt stay refused by the
-- ACCT-DOC-CORE stock expense guard, unchanged. Void of a claimed bill refuses
-- until BC-2 adds the void claim.
--
-- The three existing functions are moved, not replaced: each moved body still
-- runs on every path, so its guards and their controls stay live. A wrapper
-- takes the old name and only adds the claim.

-- 1. The receipt claims an exact bill makes, from the saved lines only. NULL
-- means "not this route": the caller's plan then refuses or posts as before.
CREATE FUNCTION north_star_internal.bill_issue_exact_claims(
  binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=binding#>'{item,posting,counterRole,stockLines}';
  child jsonb; receipt_type text; quantity_column text; parent_column text;
  quantities jsonb; cur text:=facts->>'currency'; scale smallint;
  saved jsonb; claims jsonb:='[]'; grp record; share record; BEGIN
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>>'{item,direction}' IS DISTINCT FROM 'payable'
     OR binding#>>'{item,side}' IS DISTINCT FROM 'debit'
     OR binding ? 'tax' OR stock IS NULL
     OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies s
       WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company))
     OR jsonb_typeof(facts->'lines') IS DISTINCT FROM 'array' OR facts->'lines'='[]'::jsonb
     -- Every line is a receipt-linked stock line: no charge, no mixed line.
     OR EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
       WHERE l->>'lineId' IS NULL OR l->>'receipt' IS NULL OR l->>'item' IS NULL
          OR NOT north_star_internal.open_item_stock_line(company,l)) THEN
    RETURN NULL; END IF;
  SELECT c INTO child FROM jsonb_array_elements(storage->'entities') c
    WHERE c->>'entityId'=binding#>>'{item,lines,entityId}' AND c ? 'legalEntity';
  SELECT f->>'physicalName' INTO quantity_column FROM jsonb_array_elements(child->'columns') f
    WHERE f->>'canonicalFieldId'=stock->>'quantityFieldId';
  SELECT r#>>'{relationColumn,physicalName}' INTO parent_column FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=binding#>>'{item,lines,relationId}' AND r->>'sourceEntityId'=child->>'entityId'
      AND r->>'targetEntityId'=binding#>>'{item,entityId}' AND r->>'ownership'='parentScopedChild';
  SELECT r->>'targetEntityId' INTO receipt_type FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'relationId'=stock->>'receiptLink' AND r->>'sourceEntityId'=child->>'entityId';
  SELECT c.minor_unit INTO scale FROM platform.ledger_currencies c WHERE c.currency_code=cur;
  IF quantity_column IS NULL OR parent_column IS NULL OR receipt_type IS NULL OR scale IS NULL THEN
    RETURN NULL; END IF;
  EXECUTE format('SELECT jsonb_object_agg(record_id,trim_scale(%I::numeric)::text)
    FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL',quantity_column,child->>'physicalTableName',parent_column)
    INTO quantities USING t,e,item_id,company;

  -- The same movement resolution as 0177, but an ambiguous or missing credit
  -- is "not this route", never an error in a preview.
  SELECT jsonb_agg(jsonb_build_object('id',l->>'lineId','quantity',quantities->>(l->>'lineId'),
      'cents',north_star_internal.ledger_minor_units((l->>'base')::numeric,scale),
      'movement',m.ids[1],'credits',coalesce(cardinality(m.ids),0)) ORDER BY l->>'lineId')
    INTO saved FROM jsonb_array_elements(facts->'lines') l
    CROSS JOIN LATERAL (
      SELECT array_agg(r.movement_id) AS ids FROM platform.stock_clearing_entitlements r
      JOIN platform.inventory_movement_facts f
        ON (f.tenant_id,f.environment_id,f.company_id,f.transaction_id,f.movement_id)=
           (r.tenant_id,r.environment_id,r.company_id,r.transaction_id,r.movement_id)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.currency_code)=(t,e,company,cur)
        AND f.source_line_entity_id=receipt_type
        AND r.source_line_id=(l->>'receipt')::uuid AND r.item_id=(l->>'item')::uuid) m;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved) s
      WHERE (s->>'credits')::int<>1 OR s->>'quantity' IS NULL
        OR s->>'quantity' !~ '^(0|[1-9][0-9]{0,19})([.][0-9]{1,18})?$' OR (s->>'quantity')::numeric<=0
        OR (s->>'cents')::bigint<=0) THEN
    RETURN NULL; END IF;

  -- Held-free, full quantity: each receipt is unretired and this bill takes
  -- all of what is still open on it, at exactly its share of the cost.
  FOR grp IN
    SELECT r.movement_id,r.clearing_account_id,r.original_entry_id,r.original_line_number,
           r.quantity-used.units AS open_quantity,(r.amount_minor-used.cents)::bigint AS open_minor,
           EXISTS (SELECT FROM platform.stock_clearing_retirements x
             WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,company,r.movement_id)) AS retired,
           lines.billed,lines.cents,lines.items
    FROM (SELECT (s->>'movement')::uuid AS movement_id,sum((s->>'quantity')::numeric) AS billed,
            sum((s->>'cents')::bigint) AS cents,
            jsonb_agg(jsonb_build_object('id',s->>'id','quantity',s->>'quantity')) AS items
          FROM jsonb_array_elements(saved) s GROUP BY 1) lines
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,company,lines.movement_id)
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
      FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,company,r.movement_id)
        AND s.reversal_of IS NULL AND NOT EXISTS (
          SELECT FROM platform.bill_clearing_settlements undo
          WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(t,e,company,s.settlement_id))
    ) used
    ORDER BY r.movement_id LOOP
    IF grp.retired OR grp.open_quantity<=0 OR grp.open_minor<=0
       OR grp.billed<>grp.open_quantity OR grp.cents<>grp.open_minor THEN
      RETURN NULL; END IF;
    FOR share IN SELECT * FROM north_star_internal.bill_clearing_relief(grp.open_quantity,grp.open_minor,grp.items) LOOP
      IF share.clearing_minor IS DISTINCT FROM (SELECT (s->>'cents')::bigint FROM jsonb_array_elements(saved) s
          WHERE s->>'id'=share.bill_line_id::text) THEN
        RETURN NULL; END IF;
      claims:=claims || jsonb_build_array(jsonb_build_object(
        'lineId',share.bill_line_id,'movementId',grp.movement_id,
        'quantity',(SELECT s->>'quantity' FROM jsonb_array_elements(saved) s WHERE s->>'id'=share.bill_line_id::text),
        'clearingMinor',share.clearing_minor::text,'clearingAccountId',grp.clearing_account_id,
        'originalEntryId',grp.original_entry_id,'originalLine',grp.original_line_number,
        'openQuantity',trim_scale(grp.open_quantity)::text,'openMinor',grp.open_minor::text)); END LOOP; END LOOP;
  IF jsonb_array_length(claims)<>jsonb_array_length(facts->'lines') THEN RETURN NULL; END IF;
  RETURN (SELECT jsonb_agg(c ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c); END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_issue_exact_claims(jsonb,jsonb,uuid,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 2. Facts carry the claims, so preview and post read one set.
ALTER FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_saved_facts;
CREATE FUNCTION north_star_internal.open_item_post_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE facts jsonb:=north_star_internal.open_item_post_saved_facts(binding,storage,item_id,company); claims jsonb; BEGIN
  claims:=north_star_internal.bill_issue_exact_claims(binding,storage,item_id,company,facts);
  RETURN CASE WHEN claims IS NULL THEN facts ELSE facts || jsonb_build_object('billClaims',claims) END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_facts(jsonb,jsonb,uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 3. The plan: the counter plan prices the payable; the claimed lines debit
-- their stored clearing accounts instead of a counter role. The claims, with
-- the open balance each was taken from, are inside the posting digest that the
-- approver confirms.
ALTER FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_counter_plan;
CREATE FUNCTION north_star_internal.open_item_post_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  claims jsonb:=facts->'billClaims'; saved jsonb:=facts-'billClaims'; plan jsonb; control jsonb; clearing jsonb; roles jsonb; BEGIN
  IF claims IS NULL THEN
    RETURN north_star_internal.open_item_post_counter_plan(binding,company,item_id,saved,components); END IF;
  IF components IS DISTINCT FROM '[]'::jsonb OR binding ? 'tax'
     OR (SELECT array_agg(l->>'lineId' ORDER BY l->>'lineId') FROM jsonb_array_elements(saved->'lines') l)
        IS DISTINCT FROM (SELECT array_agg(c->>'lineId' ORDER BY c->>'lineId') FROM jsonb_array_elements(claims) c) THEN
    RAISE EXCEPTION 'billClaim.linesChanged'; END IF;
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
  SELECT jsonb_agg(jsonb_build_object('accountId',a.account_id,'roleId',a.kind_role_id,'qualifier',NULL,
      'amount',c.amount::text,'side','D') ORDER BY a.account_id) INTO clearing
    FROM (SELECT (x->>'clearingAccountId')::uuid AS account_id,sum((x->>'clearingMinor')::bigint) AS amount
          FROM jsonb_array_elements(claims) x GROUP BY 1) c
    JOIN platform.ledger_accounts a
      ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,c.account_id) AND a.active;
  IF control->>'side' IS DISTINCT FROM 'C'
     OR jsonb_array_length(coalesce(clearing,'[]')) IS DISTINCT FROM
        (SELECT count(DISTINCT x->>'clearingAccountId')::int FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((x->>'clearingMinor')::bigint) FROM jsonb_array_elements(claims) x)
     OR (control->>'amount')::bigint IS DISTINCT FROM (SELECT sum((l->>'amount')::bigint) FROM jsonb_array_elements(plan->'legs') l
          WHERE l->>'side'='D') THEN
    RAISE EXCEPTION 'billClaim.exactCostRequired'; END IF;
  plan:=(plan-'postingDigest') || jsonb_build_object('legs',clearing || jsonb_build_array(control),'claims',claims);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 4. The issuer's claim arm (BILL-CLAIM 4.3).
CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.bill_clearing_claims;
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

-- 5. The post. The confirmed v2 body moves to north_star_internal under its own
-- name (it qualifies a parameter as open_item_post.item_id), after the v1/void
-- body there steps aside. The runtime keeps exactly its one entry point.
ALTER FUNCTION north_star_internal.open_item_post(uuid,uuid,text,uuid) RENAME TO open_item_post_v1;
ALTER FUNCTION platform.open_item_post(uuid,uuid,text,uuid) SET SCHEMA north_star_internal;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post(uuid,uuid,text,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

CREATE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  -- Until BC-2's void claim, a claimed bill's mirror would release no receipt.
  IF binding->>'bindingVersion' = 'openItem.void/v1' AND EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,binding#>>'{item,entityId}',item_id,'openItem.issue')) THEN
    RAISE EXCEPTION 'billClaim.voidUnavailable'; END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    -- The moved v2 body refuses any such grant itself; anything else is v1 or void.
    IF binding->>'bindingVersion' = 'openItem.issue/v2' THEN
      PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    ELSE PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id); END IF;
    RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NOT NULL THEN facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company); END IF;
  IF facts ? 'billClaims' THEN
    -- The receipts, in movement order, then the claims again from a fresh
    -- snapshot: a bill that committed meanwhile changes them, so the
    -- confirmed digest no longer matches and nothing is claimed.
    PERFORM FROM north_star_internal.bill_lock_receipts(company,facts->>'currency',
      ARRAY(SELECT DISTINCT (c->>'movementId')::uuid FROM jsonb_array_elements(facts->'billClaims') c));
    facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
    IF NOT facts ? 'billClaims' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
    plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,'[]');
    IF plan->>'disposition'='posted' AND g.input#>>'{arguments,postingDigest}' = plan->>'postingDigest' THEN
      -- The provenance is the confirmed body's own (0102), so the claim's
      -- digest is the entry's digest or the writer refuses.
      INSERT INTO platform.bill_clearing_claims
        (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
        VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,released,
          north_star_internal.ledger_entry_digest(company,'posting',facts->>'currency',
            north_star_internal.ledger_civil_date(facts->>'day'),plan->'legs',
            jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
              'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
              'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key)))
        RETURNING claim_id INTO claim; END IF; END IF;
  PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
  -- After the one writer call, so the confirmed body's own plan sees the
  -- receipts as approved. The deferred check below ties both to the entry.
  IF claim IS NOT NULL THEN
    INSERT INTO platform.bill_clearing_settlements
      (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
       quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
      SELECT t,e,company,claim,(c->>'movementId')::uuid,(c->>'lineId')::uuid,facts->>'currency',
        (c->>'quantity')::numeric,(c->>'clearingMinor')::bigint,(c->>'clearingMinor')::bigint,0,0
      FROM jsonb_array_elements(plan->'claims') c ORDER BY c->>'lineId'; END IF; END $$;
REVOKE ALL ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) FROM PUBLIC,north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) TO north_star_runtime;

-- 6. At commit, per claim: its entry moves each designated account by exactly
-- the settled amount, and no receipt is relieved past what it holds. This
-- route takes the whole receipt, so each one it touches ends fully billed.
CREATE FUNCTION north_star_internal.bill_claim_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE entry uuid; BEGIN
  IF NEW.reason_code <> 'openItem.issue' THEN RETURN NULL; END IF;
  SELECT d.entry_id INTO entry FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,NEW.reason_code,NEW.grant_id);
  IF entry IS NULL OR NOT EXISTS (SELECT FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)) THEN
    RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  IF EXISTS (SELECT FROM
      (SELECT l.account_id,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
       FROM platform.ledger_lines l JOIN platform.ledger_origin_accounts o
         ON (o.tenant_id,o.environment_id,o.company_id,o.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
       WHERE (l.tenant_id,l.environment_id,l.entry_id)=(NEW.tenant_id,NEW.environment_id,entry) GROUP BY 1) posted
      FULL JOIN
      (SELECT r.clearing_account_id AS account_id,sum(s.clearing_minor) AS net
       FROM platform.bill_clearing_settlements s JOIN platform.stock_clearing_entitlements r
         USING (tenant_id,environment_id,company_id,movement_id)
       WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)
       GROUP BY 1) settled USING (account_id)
      WHERE posted.net IS DISTINCT FROM settled.net) THEN
    RAISE EXCEPTION 'billClaim.clearingMismatch'; END IF;
  IF EXISTS (SELECT FROM platform.stock_clearing_entitlements r
      CROSS JOIN LATERAL (
        SELECT coalesce(sum(s.quantity),0) AS units,coalesce(sum(s.clearing_minor),0) AS cents
        FROM platform.bill_clearing_settlements s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(r.tenant_id,r.environment_id,r.company_id,r.movement_id)
          AND s.reversal_of IS NULL AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements undo
            WHERE (undo.tenant_id,undo.environment_id,undo.company_id,undo.reversal_of)=(s.tenant_id,s.environment_id,s.company_id,s.settlement_id))
      ) used
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
        AND r.movement_id IN (SELECT s.movement_id FROM platform.bill_clearing_settlements s
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id))
        AND (used.units IS DISTINCT FROM r.quantity OR used.cents IS DISTINCT FROM r.amount_minor)) THEN
    RAISE EXCEPTION 'billClaim.reliefExceeded'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_claim_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER bill_claim_complete AFTER INSERT ON platform.bill_clearing_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_claim_complete();

-- The deferred checks run at the runtime's commit, which cannot read the
-- dispositions or grants they compare; like every other ledger trigger
-- (e.g. stock_movement_complete) they read as their owner. No one can call a
-- trigger function directly.
ALTER FUNCTION north_star_internal.bill_claim_posted() SECURITY DEFINER;
