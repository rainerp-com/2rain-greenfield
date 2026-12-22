-- BILL-CLAIM-VOID-1 (BC-2): the approved void of an issued exact stock bill.
-- The existing open-item void and its one writer call post the exact mirror of
-- the issue entry (0155). Before that call this claims the mirror under the
-- void grant, so the writer admits the receipt clearing legs (0146). After it,
-- each stored issue settlement is negated once from its own row (0174 checks
-- each mirror). Undoing the settlements reopens the receipts for billing.
-- A payment applied to the bill still blocks the void in the open-item core.
-- Nothing is repriced from current prices, role maps or open balances.

-- 1. The void of one claimed bill. Runs inside platform.open_item_post, as its
-- owner, in the caller's trusted transaction, after the core set the record
-- to Void. Lock order: the record, then its receipts in movement order (the
-- issue's and the stock mirror's order, 0164/0176), then the writer's own.
CREATE FUNCTION north_star_internal.bill_void_exact(
  grant_key uuid, released uuid, operation text, item_id uuid, binding jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  t uuid:=north_star_internal.trusted_tenant_id();
  e uuid:=north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; item jsonb:=binding->'item'; storage jsonb; header jsonb;
  company uuid; revision bigint; issue platform.bill_clearing_claims;
  prior platform.open_item_post_dispositions; original platform.ledger_entries;
  day date; mirror jsonb; provenance jsonb; claim uuid; undone integer; BEGIN
  -- The v1 body checks the same grant again; refuse here before any claim.
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_void'
     OR binding->>'bindingVersion' IS DISTINCT FROM 'openItem.void/v1'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
     OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  -- The core's own write in this transaction, at the approved revision.
  EXECUTE format('SELECT legal_entity_id,revision FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL AND xmin=pg_current_xact_id()::xid FOR NO KEY UPDATE',header->>'physicalTableName')
    INTO company,revision USING t,e,item_id;
  IF company IS NULL OR revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1 THEN
    RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  -- The one posted issue of this bill in this company, and no earlier void.
  SELECT * INTO issue FROM platform.bill_clearing_claims c
    WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
          (t,e,company,item->>'entityId',item_id,'openItem.issue');
  IF NOT FOUND THEN RAISE EXCEPTION 'billClaim.voidUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,company,item->>'entityId',item_id,'openItem.void')) THEN
    RAISE EXCEPTION 'billClaim.alreadyVoided'; END IF;
  SELECT * INTO prior FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (t,e,company,item->>'entityId',item_id,'openItem.issue',issue.grant_id);
  SELECT * INTO original FROM platform.ledger_entries x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code)=(t,e,company,prior.entry_id,prior.currency_code)
      AND x.entry_kind='posting' AND x.reason_code='openItem.issue'
      AND (x.source_type_id,x.record_id)=(item->>'entityId',item_id) AND x.inputs_digest=issue.inputs_digest;
  IF NOT FOUND THEN RAISE EXCEPTION 'billClaim.originChanged'; END IF;
  PERFORM FROM north_star_internal.bill_lock_receipts(company,original.currency_code,
    ARRAY(SELECT DISTINCT s.movement_id FROM platform.bill_clearing_settlements s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.claim_id)=(t,e,company,issue.claim_id) AND s.reversal_of IS NULL));
  -- The writer's own mirror, date and provenance for this void (0155), so the
  -- claim names the digest of the one entry the writer will accept.
  day:=greatest(north_star_internal.ledger_business_day(company,clock_timestamp()),original.accounting_date);
  SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
           'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
           CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
           ORDER BY l.line_number)
    INTO mirror FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original.entry_id,original.currency_code);
  provenance:=jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',0,'ruleId',original.rule_id,'ruleVersion',original.rule_version,'reasonCode','openItem.void',
    'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key);
  INSERT INTO platform.bill_clearing_claims
    (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,original_entry_id,inputs_digest)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.void',grant_key,released,original.entry_id,
      north_star_internal.ledger_entry_digest(company,'posting',original.currency_code,day,mirror,provenance))
    RETURNING claim_id INTO claim;
  PERFORM north_star_internal.open_item_post_v1(grant_key,released,operation,item_id);
  -- Each original settlement negated once from its own stored row, zero-cent
  -- shares included. The row trigger (0174) requires the exact mirror.
  INSERT INTO platform.bill_clearing_settlements
    (tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
     quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor,reversal_of)
    SELECT o.tenant_id,o.environment_id,o.company_id,claim,o.movement_id,o.bill_line_id,o.currency_code,
      -o.quantity,-o.clearing_minor,-o.line_cost_minor,-o.price_variance_minor,-o.tax_variance_minor,o.settlement_id
    FROM platform.bill_clearing_settlements o
    WHERE (o.tenant_id,o.environment_id,o.company_id,o.claim_id)=(t,e,company,issue.claim_id) AND o.reversal_of IS NULL
    ORDER BY o.settlement_id;
  GET DIAGNOSTICS undone = ROW_COUNT;
  IF undone=0 THEN RAISE EXCEPTION 'billClaim.postingRequired'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_void_exact(uuid,uuid,text,uuid,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 2. The post, as in 0181, except that a claimed bill's void now takes the
-- path above instead of refusing. Its grants are kept as they are.
CREATE OR REPLACE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; plan jsonb; claim uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id); END IF;
  -- BC-2: a claimed bill's void claims its exact mirror, then undoes every
  -- settlement of the issue, in the same writer call.
  IF binding->>'bindingVersion' = 'openItem.void/v1' AND EXISTS (SELECT FROM platform.bill_clearing_claims c
      WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id,c.reason_code)=
            (t,e,binding#>>'{item,entityId}',item_id,'openItem.issue')) THEN
    PERFORM north_star_internal.bill_void_exact(grant_key,released,operation,item_id,binding);
    RETURN; END IF;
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
    -- The compared records, then the receipts in movement order, then the
    -- claims again from a fresh snapshot: a supplier, order, unit or bill that
    -- changed after approval changes them, so the confirmed digest no longer
    -- matches and nothing is claimed.
    PERFORM north_star_internal.bill_issue_exact_lock(binding,storage,company,facts->'billClaims');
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
      FROM jsonb_array_elements(facts->'billClaims') c ORDER BY c->>'lineId'; END IF; END $$;


-- 3. At commit, per void claim: it names the posted issue entry, undoes every
-- issue settlement exactly once and nothing else, and its entry moves each
-- receipt clearing account by exactly the undone amount.
CREATE FUNCTION north_star_internal.bill_void_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE entry uuid; issue platform.bill_clearing_claims; issued uuid; BEGIN
  IF NEW.reason_code <> 'openItem.void' THEN RETURN NULL; END IF;
  SELECT d.entry_id INTO entry FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,NEW.reason_code,NEW.grant_id);
  SELECT * INTO issue FROM platform.bill_clearing_claims c
    WHERE (c.tenant_id,c.environment_id,c.company_id,c.entity_id,c.record_id,c.reason_code)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,'openItem.issue');
  SELECT d.entry_id INTO issued FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code,d.grant_id)=
          (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.entity_id,NEW.record_id,'openItem.issue',issue.grant_id);
  IF entry IS NULL OR issued IS NULL OR NEW.original_entry_id IS DISTINCT FROM issued THEN
    RAISE EXCEPTION 'billClaim.postingRequired'; END IF;
  IF EXISTS (SELECT FROM platform.bill_clearing_settlements o
      WHERE (o.tenant_id,o.environment_id,o.company_id,o.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,issue.claim_id)
        AND o.reversal_of IS NULL AND (SELECT count(*) FROM platform.bill_clearing_settlements u
          WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id,u.reversal_of)=
                (o.tenant_id,o.environment_id,o.company_id,NEW.claim_id,o.settlement_id))<>1)
     OR EXISTS (SELECT FROM platform.bill_clearing_settlements u
      WHERE (u.tenant_id,u.environment_id,u.company_id,u.claim_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.claim_id)
        AND NOT EXISTS (SELECT FROM platform.bill_clearing_settlements o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.settlement_id,o.claim_id)=
                (u.tenant_id,u.environment_id,u.company_id,u.reversal_of,issue.claim_id))) THEN
    RAISE EXCEPTION 'billClaim.voidIncomplete'; END IF;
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
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bill_void_complete() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER bill_void_complete AFTER INSERT ON platform.bill_clearing_claims
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.bill_void_complete();

-- 4. Reconciliation (0180): a claimed bill's issue and void lines are each
-- explained once, by their own claim's settlements, not also as a netted pair.
-- The 0180 body is kept, renamed, and its links are read through unchanged
-- except that a claimed bill's entry loses the netted pair link. A bill entry
-- is a posting, never a reversal (0155), so its only netting is that pair.
ALTER FUNCTION north_star_internal.bill_clearing_line_links(uuid) RENAME TO bill_clearing_line_links_v1;
CREATE FUNCTION north_star_internal.bill_clearing_line_links(company uuid)
RETURNS TABLE(account_id uuid,currency_code text,entry_id uuid,line_number integer,
  entry_kind text,credit_minor bigint,links text[])
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  SELECT k.account_id,k.currency_code,k.entry_id,k.line_number,k.entry_kind,k.credit_minor,
    CASE WHEN EXISTS (SELECT FROM platform.open_item_post_dispositions d
        JOIN platform.bill_clearing_claims h USING(tenant_id,environment_id,company_id,entity_id,record_id)
        WHERE (d.tenant_id,d.environment_id,d.company_id,d.entry_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company,k.entry_id))
      THEN array_remove(k.links,'netted') ELSE k.links END
  FROM north_star_internal.bill_clearing_line_links_v1(company) k
$$;
REVOKE ALL ON FUNCTION north_star_internal.bill_clearing_line_links(uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
