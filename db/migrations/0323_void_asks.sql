-- MONEY-ASKS-1: a void says why, and whether the work on it is billed again.
-- Append-only: "do not bill it again" is taken back by a second fact with its
-- own reason, never by a change. No role, permission, account or table grant.
CREATE TABLE platform.open_item_voids (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  company_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  -- False: its lines are marked as not to be billed again.
  bill_again boolean NOT NULL,
  recorded_by uuid NOT NULL, recorded_by_name text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The company's own day, or without its calendar the UTC day.
  recorded_on date NOT NULL, own_day boolean NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entity_id,record_id),
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE platform.open_item_void_undos (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  recorded_by uuid NOT NULL, recorded_by_name text,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_on date NOT NULL, own_day boolean NOT NULL,
  invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entity_id,record_id),
  FOREIGN KEY (tenant_id,environment_id,entity_id,record_id) REFERENCES platform.open_item_voids,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE platform.open_item_voids ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_voids FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_void_undos ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_void_undos FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_open_item_voids ON platform.open_item_voids USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_open_item_void_undos ON platform.open_item_void_undos USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No table grant to anyone: only the functions below touch them.
REVOKE ALL ON platform.open_item_voids, platform.open_item_void_undos FROM PUBLIC;
CREATE FUNCTION north_star_internal.open_item_void_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'openItem.voidImmutable'; END $$;
CREATE TRIGGER open_item_voids_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.open_item_voids
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_void_immutable();
CREATE TRIGGER open_item_void_undos_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.open_item_void_undos
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_void_immutable();

-- 0245's rule for whoever is recorded as the person: never a robot.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF recorded_by ON platform.open_item_voids
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('recorded_by');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF recorded_by ON platform.open_item_void_undos
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('recorded_by');

-- 0262's text whole; only the branch of a void is longer. The grants stay.
CREATE OR REPLACE FUNCTION platform.open_item_mark_supplied(grant_key uuid, item uuid, lines uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; changed integer; note jsonb; storage jsonb; over record; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a
    WHERE (a.tenant_id, a.environment_id, a.grant_id) = (tenant, environment, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.input->>'recordId' IS DISTINCT FROM item::text THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF g.capability_id = 'northstar.openitem:capability.open_item_issue' THEN
    PERFORM north_star_internal.open_item_lock_origins(ARRAY(
      SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item) AND s.released_at IS NULL));
    IF lines IS NULL OR EXISTS (SELECT FROM platform.open_item_supplied_lines s
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
          AND s.issued_at IS NULL AND s.released_at IS NULL AND s.line_id <> ALL(lines)) THEN
      RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
    IF EXISTS (SELECT FROM platform.open_item_supplied_lines s,
          LATERAL north_star_internal.stock_line_out(s.legal_entity_id, ARRAY[s.quantity_line_id]) o
        WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
          AND s.quantity_line_id IS NOT NULL AND s.issued_at IS NULL AND s.released_at IS NULL
          AND s.quantity > o.quantity_out) THEN
      RAISE EXCEPTION 'openItem.supplyOverTaken'; END IF;
    UPDATE platform.open_item_supplied_lines s SET issued_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
        AND s.line_id = ANY(lines) AND s.issued_at IS NULL AND s.released_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> coalesce(array_length(lines, 1), 0) THEN RAISE EXCEPTION 'openItem.lineSourceChanged'; END IF;
    SELECT coalesce(op#>'{openItem,issue,item}', op#>'{openItem,item}') INTO note FROM jsonb_array_elements(
      north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
      WHERE op->>'operationId' = g.operation_id;
    IF note ? 'credits' THEN
      storage := north_star_internal.ledger_release_projection(g.release_id, 'northstar.compiler:projection-family.storage-target');
      PERFORM north_star_internal.open_item_lock_origins(ARRAY(
        SELECT c.origin::text FROM north_star_internal.open_item_credit_claims(note, storage, item) c));
      IF EXISTS (SELECT FROM north_star_internal.open_item_credit_claims(note, storage, item) c WHERE c.taken <= 0) THEN
        RAISE EXCEPTION 'openItemPost.creditQuantityInvalid'; END IF;
      -- Never more than was billed, over every credit of the line.
      SELECT greatest(max(c.claimed - c.earlier), 0) AS remaining, sum(c.taken) AS taken INTO over
        FROM north_star_internal.open_item_credit_claims(note, storage, item) c GROUP BY c.line_id
        HAVING sum(c.taken) > max(c.claimed - c.earlier) LIMIT 1;
      IF FOUND THEN RAISE EXCEPTION 'openItemPost.creditOverQuantity: % %', trim_scale(over.remaining), trim_scale(over.taken); END IF;
      INSERT INTO platform.open_item_credited_claims
          (tenant_id, environment_id, legal_entity_id, credit_id, credit_line_id, line_id, quantity, amount_minor, beside)
        SELECT tenant, environment, c.company, item, c.credit_line_id, c.line_id, c.taken, round(c.amount * 100)::bigint,
          ARRAY(SELECT o.line_id FROM platform.open_item_supplied_lines o
            WHERE (o.tenant_id, o.environment_id, o.legal_entity_id, o.origin_line_id) = (tenant, environment, c.company, c.origin)
              AND o.released_at IS NULL
              AND NOT EXISTS (SELECT FROM platform.open_item_credited_claims p
                WHERE (p.tenant_id, p.environment_id, p.line_id) = (tenant, environment, c.line_id)
                  AND p.released_at IS NULL AND p.quantity IS NOT NULL AND o.line_id <> ALL (p.beside)))
        FROM north_star_internal.open_item_credit_claims(note, storage, item) c; END IF;
  ELSIF g.capability_id = 'northstar.openitem:capability.open_item_void' AND lines IS NULL THEN
    PERFORM north_star_internal.open_item_lock_origins(ARRAY(
      SELECT s.origin_line_id::text FROM platform.open_item_credited_claims c
        JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
        WHERE (c.tenant_id, c.environment_id, c.credit_id) = (tenant, environment, item) AND c.released_at IS NULL));
    IF EXISTS (SELECT FROM platform.open_item_credited_claims c
          JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
          CROSS JOIN LATERAL north_star_internal.stock_line_out(s.legal_entity_id, ARRAY[s.quantity_line_id]) o
          JOIN platform.open_item_supplied_lines n ON (n.tenant_id, n.environment_id, n.legal_entity_id, n.origin_line_id)
              = (s.tenant_id, s.environment_id, s.legal_entity_id, s.origin_line_id)
            AND n.released_at IS NULL AND n.line_id <> ALL (c.beside)
        WHERE (c.tenant_id, c.environment_id, c.credit_id) = (tenant, environment, item) AND c.released_at IS NULL
          AND c.quantity IS NOT NULL AND s.released_at IS NULL
          AND s.quantity - north_star_internal.open_item_credited(s.line_id, item) > o.quantity_out) THEN
      RAISE EXCEPTION 'openItem.creditVoidBilledSince'; END IF;
    UPDATE platform.open_item_credited_claims c SET released_at = clock_timestamp()
      WHERE (c.tenant_id, c.environment_id, c.credit_id) = (tenant, environment, item) AND c.released_at IS NULL;
    -- MONEY-ASKS-1: "do not bill it again" is in the input the person confirmed. The lines stay
    -- issued and unreleased, so everything that asks what is billed goes on finding them billed.
    IF g.input#>>'{arguments,again}' = 'notBilled' THEN
      IF NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
          WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item)
            AND s.issued_at IS NOT NULL AND s.released_at IS NULL) THEN
        RAISE EXCEPTION 'openItem.voidNothingDue'; END IF;
      RETURN; END IF;
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id, s.item_id) = (tenant, environment, item) AND s.released_at IS NULL;
  ELSE RAISE EXCEPTION 'openItem.supplyUnbound'; END IF; END $$;

-- The type and the storage of the document that a void operation voids, from the
-- release the person confirmed under.
CREATE FUNCTION north_star_internal.open_item_void_target(t uuid,e uuid,released uuid,operation text)
RETURNS TABLE (item jsonb,op jsonb,tab text,company_column text,state_column text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT o->'openItem'->'item',o,s->>'physicalTableName',s->'legalEntity'->>'column',
      (SELECT c->>'physicalName' FROM jsonb_array_elements(s->'columns') c
        WHERE c->>'canonicalFieldId'=o#>>'{openItem,item,stateFieldId}')
    FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,released,'operationCatalogPayload')->'operations') o
    JOIN jsonb_array_elements(north_star_internal.booking_projection(t,e,released,'storageTargetPayload')->'entities') s
      ON s->>'entityId'=o#>>'{openItem,item,entityId}' AND s->>'lifecycle'='active'
    WHERE o->>'operationId'=operation AND o->>'lifecycle'='active'
      AND o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_void' $$;

-- The void's own words, from the grant that is spent in THIS transaction. A void
-- without words (a step of another press, an older client) keeps none.
CREATE FUNCTION platform.open_item_note_void(grant_key uuid,record uuid) RETURNS void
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
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',v.company_column,v.tab)
    INTO company USING t,e,record;
  IF company IS NULL THEN RAISE EXCEPTION 'openItem.recordMissing'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,company);
  INSERT INTO platform.open_item_voids
    (tenant_id,environment_id,entity_id,record_id,company_id,reason,bill_again,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    VALUES (t,e,v.item->>'entityId',record,company,words,again='bill',g.human_id,person,
      coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id); END $$;

-- "Bill it again": releases the lines as the void would have. The document's row is
-- locked first; its state, the permission in its own company and the mark are read
-- behind that lock, so of two people one takes it back.
CREATE FUNCTION platform.open_item_bill_again(grant_key uuid,record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; v record; company uuid; archived timestamptz; state text; rev bigint; words text;
  company_day date; person text; freed integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_bill_again'
     OR g.operation_id NOT LIKE '%.bill\_again'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.approvalRequired'; END IF;
  SELECT * INTO v FROM north_star_internal.open_item_void_target(t,e,g.release_id,regexp_replace(g.operation_id,'\.bill_again$',''));
  IF v.item IS NULL OR v.company_column IS NULL OR v.state_column IS NULL THEN RAISE EXCEPTION 'openItem.invalidOperation'; END IF;
  EXECUTE format('SELECT %I,archived_at,%I::text,revision FROM north_star_module.%I
      WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) FOR NO KEY UPDATE',v.company_column,v.state_column,v.tab)
    INTO company,archived,state,rev USING t,e,record;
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
  UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
    WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,record) AND s.released_at IS NULL;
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

-- What a void said, for documents a page already read under the viewer's own rights.
CREATE FUNCTION platform.open_item_voids_of(entity text,companies uuid[],records uuid[])
RETURNS TABLE (record_id uuid,reason text,bill_again boolean,recorded_by text,recorded_on text,
  undone_reason text,undone_by text,undone_on text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.record_id,x.reason,x.bill_again,x.recorded_by_name,x.recorded_on || CASE WHEN x.own_day THEN '' ELSE ' (UTC)' END,
      u.reason,u.recorded_by_name,u.recorded_on || CASE WHEN u.own_day THEN '' ELSE ' (UTC)' END
    FROM platform.open_item_voids x LEFT JOIN platform.open_item_void_undos u USING (tenant_id,environment_id,entity_id,record_id)
    WHERE (x.tenant_id,x.environment_id,x.entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity)
      AND x.company_id = ANY(companies) AND x.record_id = ANY(records) $$;

-- Of these billed lines, those that a void left as not to be billed again: the
-- one question for whatever gives back, credits, or takes a deposit off.
CREATE FUNCTION north_star_internal.open_item_lines_let_go(lines uuid[])
RETURNS TABLE (line_id uuid, item_id uuid, recorded_on text, recorded_by text, share_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.line_id, s.item_id, x.recorded_on || CASE WHEN x.own_day THEN '' ELSE ' (UTC)' END, x.recorded_by_name, s.share_minor
    FROM platform.open_item_supplied_lines s
    JOIN platform.open_item_voids x ON (x.tenant_id,x.environment_id,x.record_id)=(s.tenant_id,s.environment_id,s.item_id)
    WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND s.line_id = ANY(lines) AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND NOT x.bill_again $$;

-- 0280's text whole; only rule 3 has one condition more. The grants stay.
CREATE OR REPLACE FUNCTION platform.open_item_supply_lines(supplier text, operation text, request_key uuid,
  rows jsonb, withdrawn uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key); changed integer; BEGIN
  IF invocation IS NULL OR supplier !~ '^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$'
     OR supplier LIKE 'northstar.openitem:%' THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  -- Rule 5: before any row, the origins supplied here and those withdrawn.
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(
    SELECT (r->>'originLineId')::uuid::text FROM jsonb_array_elements(rows) r WHERE r ? 'originLineId'
    UNION ALL SELECT s->>'recordId' FROM jsonb_array_elements(rows) r, jsonb_array_elements(r->'sources') s
      WHERE NOT r ? 'originLineId' AND coalesce((r->>'consumeOnce')::boolean, false)
    UNION ALL SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)));
  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)
        AND s.supplier = open_item_supply_lines.supplier AND s.released_at IS NULL AND s.issued_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> array_length(withdrawn, 1) THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF; END IF;
  <<supply>> BEGIN
    INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id, line_id,
        line_revision, counterparty_id, currency, supplier, supply_key, sources, use_fences, invocation_id, earned_through,
        consume_once, header_fence, hold, declaration_digest, quantity_line_id, origin_line_id, quantity, amount_minor,
        share_line_id, share_from, share_percent, share_agreed_minor, share_minor, share_deposit_agreed_minor, share_deposit_minor)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END,
        coalesce((r->>'consumeOnce')::boolean, false), coalesce(r->'headerFence', '[]'::jsonb),
        CASE WHEN jsonb_typeof(r->'hold') = 'object' THEN r->'hold' END, r->>'declarationDigest',
        (r->>'quantityLineId')::uuid, (r->>'originLineId')::uuid, (r->>'quantity')::numeric, (r->>'amountMinor')::bigint,
        (r->>'shareLineId')::uuid, (r->>'shareFrom')::numeric, (r->>'sharePercent')::numeric, (r->>'shareAgreedMinor')::bigint, (r->>'shareMinor')::bigint,
        (r->>'shareDepositAgreedMinor')::bigint, (r->>'shareDepositMinor')::bigint
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END;
  -- Rule 4, both directions, over the rows just written.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines w ON (w.tenant_id, w.environment_id, w.legal_entity_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id)
        AND w.sources @> jsonb_build_array(jsonb_build_object('recordId', n.origin_line_id::text))
        AND w.released_at IS NULL AND w.consume_once AND w.quantity_line_id IS NULL
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.quantity_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r))
     OR EXISTS (SELECT FROM platform.open_item_supplied_lines n, jsonb_array_elements(n.sources) o
      JOIN platform.open_item_supplied_lines c ON (c.tenant_id, c.environment_id) = (tenant, environment)
        AND c.origin_line_id = (o->>'recordId')::uuid AND c.released_at IS NULL
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND c.legal_entity_id = n.legal_entity_id
        AND n.quantity_line_id IS NULL AND n.consume_once
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)) THEN
    RAISE EXCEPTION 'openItem.supplyBilledOtherWay'; END IF;
  -- MANY-MAKERS-1: a line billed whole stands on one bill, whatever kind of bill it is.
  IF EXISTS (SELECT FROM (SELECT (r->>'legalEntityId')::uuid AS company,
          array_agg(DISTINCT r->'sources'->0->>'recordId') AS records, array_agg((r->>'lineId')::uuid) AS made
        FROM jsonb_array_elements(rows) r WHERE coalesce((r->>'consumeOnce')::boolean, false)
          AND NOT r ? 'originLineId' GROUP BY 1) n
      CROSS JOIN LATERAL platform.open_item_billed_twice(n.company, n.records) t
      WHERE t.line_id = ANY(n.made)) THEN
    RAISE EXCEPTION 'openItem.supplyBilledElsewhere'; END IF;
  -- Rule 2.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n,
        LATERAL north_star_internal.stock_line_out(n.legal_entity_id, ARRAY[n.quantity_line_id]) o
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.quantity_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND n.quantity > o.quantity_out) THEN
    RAISE EXCEPTION 'openItem.supplyOverTaken'; END IF;
  -- Rule 3.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines c ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.origin_line_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id, n.origin_line_id)
        AND c.released_at IS NULL AND c.line_id <> n.line_id
      CROSS JOIN LATERAL north_star_internal.stock_line_out(c.legal_entity_id, ARRAY[c.quantity_line_id]) o
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment)
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        -- MONEY-ASKS-1: a line let go charges nobody, so what came back of it is settled.
        AND NOT EXISTS (SELECT FROM north_star_internal.open_item_lines_let_go(ARRAY[c.line_id]))
        AND c.quantity - north_star_internal.open_item_credited(c.line_id) > o.quantity_out) THEN
    RAISE EXCEPTION 'openItem.supplyReturnedUnsettled'; END IF;
  -- Rule 7: a line billed in shares is billed in no other way.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines w ON (w.tenant_id, w.environment_id, w.legal_entity_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id)
        AND w.sources @> jsonb_build_array(jsonb_build_object('recordId', coalesce(n.share_line_id::text, n.sources#>>'{0,recordId}')))
        AND w.released_at IS NULL AND w.consume_once
        AND (w.share_line_id IS NULL) <> (n.share_line_id IS NULL)
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.consume_once
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)) THEN
    RAISE EXCEPTION 'openItem.supplyBilledOtherWay'; END IF;
  -- Rule 8: the live shares of a line, drafts and issued bills together, are
  -- never more than 100 %, than the agreed amount or than the agreed deposit
  -- of the share supplied now; at 100 % they are exactly the agreed amount.
  -- Each share starts where the others end, so two presses that did not see
  -- each other never both bill "up to 40 %".
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.share_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND n.share_from <> (SELECT coalesce(sum(c.share_percent), 0) FROM platform.open_item_supplied_lines c
          WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.share_line_id)
              = (n.tenant_id, n.environment_id, n.legal_entity_id, n.share_line_id)
            AND c.released_at IS NULL AND c.line_id <> n.line_id)) THEN
    RAISE EXCEPTION 'openItem.supplyShareMoved'; END IF;
  -- Rule 9: the shares of a line go to one customer, in one currency.
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      JOIN platform.open_item_supplied_lines c ON (c.tenant_id, c.environment_id, c.legal_entity_id, c.share_line_id)
          = (n.tenant_id, n.environment_id, n.legal_entity_id, n.share_line_id)
        AND c.released_at IS NULL AND c.line_id <> n.line_id
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.share_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND (c.currency <> n.currency OR north_star_internal.open_item_party_now(c.counterparty_id)
          <> north_star_internal.open_item_party_now(n.counterparty_id))) THEN
    RAISE EXCEPTION 'openItem.supplyOtherParty'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines n
      CROSS JOIN LATERAL (SELECT sum(c.share_percent) AS percent, sum(c.share_minor) AS minor,
            sum(coalesce(c.share_deposit_minor, 0)) AS deposit
          FROM platform.open_item_supplied_lines c
          WHERE (c.tenant_id, c.environment_id, c.legal_entity_id, c.share_line_id)
              = (n.tenant_id, n.environment_id, n.legal_entity_id, n.share_line_id) AND c.released_at IS NULL) live
      WHERE (n.tenant_id, n.environment_id) = (tenant, environment) AND n.share_line_id IS NOT NULL
        AND n.line_id IN (SELECT (r->>'lineId')::uuid FROM jsonb_array_elements(rows) r)
        AND (live.percent > 100 OR live.minor > n.share_agreed_minor
          OR (live.percent = 100 AND live.minor <> n.share_agreed_minor)
          OR live.deposit > coalesce(n.share_deposit_agreed_minor, 0))) THEN
    RAISE EXCEPTION 'openItem.supplyOverAgreed'; END IF; END $$;

REVOKE ALL ON FUNCTION north_star_internal.open_item_void_immutable() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_void_target(uuid,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_note_void(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_bill_again(uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_voids_of(text,uuid[],uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_lines_let_go(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_note_void(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_bill_again(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_voids_of(text,uuid[],uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.open_item_lines_let_go(uuid[]) TO north_star_module_runtime, north_star_runtime;
