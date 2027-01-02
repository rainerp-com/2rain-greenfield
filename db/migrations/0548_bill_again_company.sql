-- BILL-AGAIN-COMPANY-1. "Bill it again" takes "do not bill it again" back. 0323 freed
-- every supplied line that had the document's ID, so a bill of another company, or of
-- another type, with that ID could be billed twice. The void now keeps the company of the
-- one live document it voided. "Bill it again" reads the company from there, locks the
-- document in it and frees only its own lines. The mark that a line is not to be billed
-- again is read in the line's own company too.
-- Signatures, grants and the order of locks stay. No new function or right.
CREATE OR REPLACE FUNCTION platform.open_item_note_void(grant_key uuid,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; v record; company uuid; words text; again text; company_day date; person text; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_void'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  IF g.input->'arguments' = '{}'::jsonb THEN RETURN; END IF;
  words := btrim(g.input#>>'{arguments,reason}'); again := coalesce(g.input#>>'{arguments,again}','bill');
  IF coalesce(char_length(words),0) NOT BETWEEN 1 AND 500 OR again NOT IN ('bill','notBilled') THEN
    RAISE EXCEPTION 'openItem.voidInput'; END IF;
  SELECT * INTO v FROM north_star_internal.open_item_void_target(t,e,g.release_id,g.operation_id);
  IF v.item IS NULL OR v.company_column IS NULL THEN RAISE EXCEPTION 'openItem.invalidOperation'; END IF;
  -- Only what a customer was billed for can be billed again or not.
  IF again='notBilled' AND (v.item->>'direction',v.item->>'side') IS DISTINCT FROM ('receivable','debit') THEN
    RAISE EXCEPTION 'openItem.voidNothingDue'; END IF;
  -- The one live paper with this ID, as the void itself found it. A removed one elsewhere has no say.
  EXECUTE format('SELECT min(%I::text)::uuid FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL HAVING count(*)=1',v.company_column,v.tab)
    INTO company USING t,e,record;
  IF company IS NULL THEN RAISE EXCEPTION 'openItem.recordMissing'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,company);
  INSERT INTO platform.open_item_voids
    (tenant_id,environment_id,entity_id,record_id,company_id,reason,bill_again,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    VALUES (t,e,v.item->>'entityId',record,company,words,again='bill',g.human_id,person,
      coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id); END $$;

CREATE OR REPLACE FUNCTION platform.open_item_bill_again(grant_key uuid,record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; v record; company uuid; archived timestamptz; state text; rev bigint; words text;
  company_day date; person text; freed integer; note jsonb; storage jsonb; owned uuid[]; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_bill_again'
     OR g.operation_id NOT LIKE '%.bill\_again'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  SELECT * INTO v FROM north_star_internal.open_item_void_target(t,e,g.release_id,regexp_replace(g.operation_id,'\.bill_again$',''));
  IF v.item IS NULL OR v.company_column IS NULL OR v.state_column IS NULL THEN RAISE EXCEPTION 'openItem.invalidOperation'; END IF;
  -- The void says whose document it was. Without one the refusals below stay in their order.
  SELECT x.company_id INTO company FROM platform.open_item_voids x
    WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,v.item->>'entityId',record);
  EXECUTE format('SELECT %1$I,archived_at,%2$I::text,revision FROM north_star_module.%3$I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND ($4 IS NULL OR %1$I=$4) FOR NO KEY UPDATE',
      v.company_column,v.state_column,v.tab)
    INTO company,archived,state,rev USING t,e,record,company;
  IF company IS NULL OR archived IS NOT NULL THEN RAISE EXCEPTION 'openItem.recordMissing'; END IF;
  -- Who may void this document, in this document's company, may take it back.
  IF NOT north_star_internal.time_holds(t,e,g.principal_id,company,v.op->>'permissionId',v.item->>'entityId',
      coalesce(v.op->'excludedRoleKeys','[]')) THEN RAISE EXCEPTION 'openItem.billAgainNotPermitted'; END IF;
  IF rev IS DISTINCT FROM (g.input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'openItem.recordChanged'; END IF;
  IF state IS DISTINCT FROM v.item#>>'{states,void}'
     OR NOT EXISTS (SELECT FROM platform.open_item_voids x
       WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,v.item->>'entityId',record) AND NOT x.bill_again)
     OR EXISTS (SELECT FROM platform.open_item_void_undos u
       WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=(t,e,v.item->>'entityId',record)) THEN
    RAISE EXCEPTION 'openItem.billAgainNone'; END IF;
  words := btrim(g.input#>>'{arguments,reason}');
  IF coalesce(char_length(words),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'openItem.voidInput'; END IF;
  -- As 0544 does for the void itself: the lines of this company that stand on this very document.
  SELECT p.note,p.storage INTO note,storage
    FROM north_star_internal.open_item_note_of(g.release_id,regexp_replace(g.operation_id,'\.bill_again$','')) p;
  owned := north_star_internal.open_item_paper_lines(g.release_id,note,storage,record,company,ARRAY(
    SELECT m.line_id FROM platform.open_item_supplied_lines m
      WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.item_id)=(t,e,company,record) AND m.released_at IS NULL));
  UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
    WHERE (s.tenant_id,s.environment_id,s.legal_entity_id,s.item_id)=(t,e,company,record)
      AND s.line_id = ANY(owned) AND s.released_at IS NULL;
  GET DIAGNOSTICS freed = ROW_COUNT;
  IF freed = 0 THEN RAISE EXCEPTION 'openItem.billAgainNone'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,company);
  INSERT INTO platform.open_item_void_undos
    (tenant_id,environment_id,entity_id,record_id,reason,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    VALUES (t,e,v.item->>'entityId',record,words,g.human_id,person,
      coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id);
  RETURN jsonb_build_object('revision',rev,'reason',words); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_lines_let_go(lines uuid[])
RETURNS TABLE (line_id uuid, item_id uuid, recorded_on text, recorded_by text, share_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, x.recorded_on || CASE WHEN x.own_day THEN '' ELSE ' (UTC)' END, x.recorded_by_name, s.share_minor
    FROM platform.open_item_supplied_lines s
    JOIN platform.open_item_voids x ON (x.tenant_id,x.environment_id,x.record_id)=(s.tenant_id,s.environment_id,s.item_id)
      AND x.company_id = s.legal_entity_id
    WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND s.line_id = ANY(lines) AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND NOT x.bill_again $$;
