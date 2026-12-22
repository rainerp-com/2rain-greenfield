-- MARK-SENT-1: who sent an issued document, how, to whom and when. The
-- application sends nothing yet; a person says so. Append-only: a mistake is
-- taken back by a second fact with its reason, never by a change.
--
-- THE KEY is (document, send number). Send 1 of a document exists once,
-- whoever records it: a person here, an email send later (the same row, the
-- same key). Send n+1 exists only after send n was taken back.
CREATE TABLE platform.open_item_sends (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  send_no integer NOT NULL CHECK (send_no >= 1),
  company_id uuid NOT NULL,
  sent_on date NOT NULL,
  way text NOT NULL CHECK (way IN ('email','post','byHand','other')),
  sent_to text NOT NULL CHECK (char_length(sent_to) BETWEEN 1 AND 200),
  recorded_by uuid NOT NULL, recorded_by_name text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_on date NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entity_id,record_id,send_no),
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE platform.open_item_send_withdrawals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  send_no integer NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  recorded_by uuid NOT NULL, recorded_by_name text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_on date NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entity_id,record_id,send_no),
  FOREIGN KEY (tenant_id,environment_id,entity_id,record_id,send_no) REFERENCES platform.open_item_sends,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE platform.open_item_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_sends FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_send_withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_send_withdrawals FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_open_item_sends ON platform.open_item_sends USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_open_item_send_withdrawals ON platform.open_item_send_withdrawals USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No table grant to anyone: only the functions below touch them.
REVOKE ALL ON platform.open_item_sends, platform.open_item_send_withdrawals FROM PUBLIC;

CREATE FUNCTION north_star_internal.open_item_send_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'openItem.sendImmutable'; END $$;
CREATE TRIGGER open_item_sends_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.open_item_sends
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_send_immutable();
CREATE TRIGGER open_item_send_withdrawals_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.open_item_send_withdrawals
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_send_immutable();

-- The company's own day; null without a business calendar.
CREATE FUNCTION north_star_internal.open_item_send_today(t uuid,e uuid,company uuid) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (clock_timestamp() AT TIME ZONE v.time_zone)::date
    FROM north_star_internal.business_calendar_at(t,e,company,clock_timestamp()) v LIMIT 1 $$;

-- THE writer, for both facts. Everything it writes is what the person
-- confirmed: it reads the grant that open_item_consume_grant (0076) spent in
-- THIS transaction, so it can record nothing without one, and nothing twice.
-- The document row is locked first: a void, a payment and a second person
-- all wait here, and the state, the permission in the document's own company
-- and "already sent" are read behind that lock.
CREATE FUNCTION platform.open_item_send_apply(grant_key uuid,record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; undo boolean; op jsonb; item jsonb; spec jsonb; state_column text;
  company uuid; archived timestamptz; state text; rev bigint; args jsonb; live integer; last_no integer;
  own_day date; today date; person text; day date; words text; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_send'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN
    RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  undo := g.operation_id LIKE '%.mark\_not\_sent';
  IF NOT undo AND g.operation_id NOT LIKE '%.mark\_sent' THEN RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  -- The document's own Issue, from the release the person confirmed under.
  SELECT value INTO op FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,g.release_id,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=regexp_replace(g.operation_id,'\.mark_(not_)?sent$','')
      AND value->>'lifecycle'='active'
      AND value->'effect'->'capability'->>'targetId'='northstar.openitem:capability.open_item_issue';
  item := coalesce(op->'openItem'->'item',op->'openItem'->'issue'->'item');
  SELECT value INTO spec FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,g.release_id,'storageTargetPayload')->'entities')
    WHERE value->>'entityId'=item->>'entityId' AND value->>'lifecycle'='active';
  SELECT c->>'physicalName' INTO state_column FROM jsonb_array_elements(spec->'columns') c
    WHERE c->>'canonicalFieldId'=item->>'stateFieldId';
  IF state_column IS NULL OR NOT spec ? 'legalEntity' THEN RAISE EXCEPTION 'openItem.invalidOperation'; END IF;
  EXECUTE format('SELECT %I,archived_at,%I::text,revision FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) FOR NO KEY UPDATE',
    spec->'legalEntity'->>'column',state_column,spec->>'physicalTableName') INTO company,archived,state,rev USING t,e,record;
  IF company IS NULL OR archived IS NOT NULL THEN RAISE EXCEPTION 'openItem.recordMissing'; END IF;
  -- Who may issue this document, in this document's company, may say so.
  IF NOT north_star_internal.time_holds(t,e,g.principal_id,company,op->>'permissionId',item->>'entityId',
      coalesce(op->'excludedRoleKeys','[]')) THEN RAISE EXCEPTION 'openItem.sendNotPermitted'; END IF;
  IF rev IS DISTINCT FROM (g.input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'openItem.recordChanged'; END IF;
  SELECT max(s.send_no),max(s.send_no) FILTER (WHERE w.send_no IS NULL) INTO last_no,live
    FROM platform.open_item_sends s LEFT JOIN platform.open_item_send_withdrawals w
      USING (tenant_id,environment_id,entity_id,record_id,send_no)
    WHERE (s.tenant_id,s.environment_id,s.entity_id,s.record_id)=(t,e,item->>'entityId',record);
  SELECT a.display_name INTO person FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  own_day := north_star_internal.open_item_send_today(t,e,company);
  today := coalesce(own_day,(clock_timestamp() AT TIME ZONE 'UTC')::date);
  args := g.input->'arguments';
  IF undo THEN
    -- A voided document's mistake may still be put right.
    IF live IS NULL THEN RAISE EXCEPTION 'openItem.sendNone'; END IF;
    words := btrim(args->>'reason');
    IF coalesce(char_length(words),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'openItem.sendInput'; END IF;
    INSERT INTO platform.open_item_send_withdrawals
      (tenant_id,environment_id,entity_id,record_id,send_no,reason,recorded_by,recorded_by_name,recorded_on,invocation_id)
      VALUES (t,e,item->>'entityId',record,live,words,g.human_id,person,today,g.invocation_id);
    RETURN jsonb_build_object('sendNo',live,'revision',rev,'reason',words); END IF;
  IF state = item->'states'->>'draft' THEN RAISE EXCEPTION 'openItem.sendDraft'; END IF;
  IF state = item->'states'->>'void' THEN RAISE EXCEPTION 'openItem.sendVoid'; END IF;
  IF live IS NOT NULL THEN RAISE EXCEPTION 'openItem.sendAlready'; END IF;
  words := btrim(args->>'sentTo');
  IF coalesce(args->>'sentOn','') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(char_length(words),0) NOT BETWEEN 1 AND 200
     OR coalesce(args->>'way','') NOT IN ('email','post','byHand','other') THEN RAISE EXCEPTION 'openItem.sendInput'; END IF;
  day := (args->>'sentOn')::date;
  -- With no calendar it may already be tomorrow there, so the furthest zone decides.
  IF day > coalesce(own_day,(clock_timestamp() AT TIME ZONE 'UTC' + interval '14 hours')::date) THEN RAISE EXCEPTION 'openItem.sendFuture'; END IF;
  INSERT INTO platform.open_item_sends
    (tenant_id,environment_id,entity_id,record_id,send_no,company_id,sent_on,way,sent_to,recorded_by,recorded_by_name,recorded_on,invocation_id)
    VALUES (t,e,item->>'entityId',record,coalesce(last_no,0)+1,company,day,args->>'way',words,g.human_id,person,today,g.invocation_id);
  RETURN jsonb_build_object('sendNo',coalesce(last_no,0)+1,'revision',rev,'sentOn',day,'way',args->>'way','sentTo',words); END $$;

-- What was recorded for the documents a page already shows, in its companies.
-- The page read each of them under the viewer's own rights first.
CREATE FUNCTION platform.open_item_sends_of(entity text,companies uuid[],records uuid[])
RETURNS TABLE (record_id uuid,send_no integer,sent_on text,way text,sent_to text,recorded_by text,recorded_on text,
  withdrawn_reason text,withdrawn_by text,withdrawn_on text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.record_id,s.send_no,s.sent_on::text,s.way,s.sent_to,s.recorded_by_name,s.recorded_on::text,
      w.reason,w.recorded_by_name,w.recorded_on::text
    FROM platform.open_item_sends s LEFT JOIN platform.open_item_send_withdrawals w
      USING (tenant_id,environment_id,entity_id,record_id,send_no)
    WHERE (s.tenant_id,s.environment_id,s.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND s.company_id = ANY(companies) AND s.record_id = ANY(records)
    ORDER BY s.record_id,s.send_no DESC $$;

-- For the "Issued, not sent" filter: which documents of a type count as sent
-- now. IDs only; the list keeps its own company scope and its own rights.
CREATE FUNCTION north_star_internal.open_items_sent(entity text) RETURNS TABLE (record_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.record_id FROM platform.open_item_sends s
    WHERE (s.tenant_id,s.environment_id,s.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND NOT EXISTS (SELECT FROM platform.open_item_send_withdrawals w
        WHERE (w.tenant_id,w.environment_id,w.entity_id,w.record_id,w.send_no)
             =(s.tenant_id,s.environment_id,s.entity_id,s.record_id,s.send_no)) $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_send_immutable() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_send_today(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_send_apply(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_sends_of(text,uuid[],uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_items_sent(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_send_apply(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_sends_of(text,uuid[],uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.open_items_sent(text) TO north_star_module_runtime;
