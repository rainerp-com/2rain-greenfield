-- X41, quantity custody. Approval attests the resolved source occurrence and its
-- operands. Only its exact, scoped effect may be appended. The consumption and its receipt belong to the
-- transaction that inserts the event.
CREATE TABLE platform.custody_grants (
  grant_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  human_id uuid NOT NULL,
  release_id uuid NOT NULL,
  fence bigint NOT NULL,
  policy_version text NOT NULL,
  operation_id text NOT NULL,
  request_key uuid NOT NULL,
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  channel text NOT NULL,
  effect jsonb NOT NULL CHECK (jsonb_typeof(effect) = 'object'),
  attested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);

CREATE TABLE platform.custody_grant_uses (
  grant_id uuid PRIMARY KEY REFERENCES platform.custody_grants,
  invocation_id uuid NOT NULL UNIQUE,
  consumed_xact xid8 NOT NULL DEFAULT pg_current_xact_id()
);

-- Each page is one parent for the declared aggregate. An issue reserves
-- enough free child rows for its units to come back one at a time.
CREATE TABLE platform.custody_positions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  position_id uuid NOT NULL DEFAULT gen_random_uuid(),
  position_type text NOT NULL,
  party_type text NOT NULL,
  holder_id uuid NOT NULL,
  kind_type text NOT NULL,
  kind_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('out','in')),
  count_unit text NOT NULL CHECK (length(count_unit) BETWEEN 1 AND 180),
  page integer NOT NULL CHECK (page >= 1),
  maximum_lines integer NOT NULL CHECK (maximum_lines BETWEEN 2 AND 100000),
  PRIMARY KEY (tenant_id, environment_id, legal_entity_id, position_id),
  UNIQUE (tenant_id, environment_id, legal_entity_id, position_type, party_type,
          holder_id, kind_type, kind_id, direction, count_unit, page),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

CREATE TABLE platform.custody_events (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  legal_entity_id uuid NOT NULL,
  event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  position_id uuid NOT NULL,
  lot_id uuid NOT NULL,
  obligor_id uuid NOT NULL,
  grant_id uuid NOT NULL UNIQUE REFERENCES platform.custody_grants,
  invocation_id uuid NOT NULL UNIQUE,
  principal_id uuid NOT NULL,
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  line_type text NOT NULL,
  line_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('issue','return','forfeit')),
  quantity integer NOT NULL CHECK (quantity > 0),
  effective_at jsonb NOT NULL CHECK (
    (jsonb_typeof(effective_at) = 'object'
      AND effective_at->>'schemaVersion' = 'northstar.date-time-value/v1'
      AND effective_at->>'instant' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$') IS TRUE),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reason text CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  CHECK (action <> 'forfeit' OR reason IS NOT NULL),
  CHECK ((action = 'issue') = (event_id = lot_id)),
  PRIMARY KEY (tenant_id, environment_id, legal_entity_id, event_id),
  UNIQUE (tenant_id, environment_id, legal_entity_id, line_type, line_id, action),
  FOREIGN KEY (tenant_id, environment_id, legal_entity_id, position_id)
    REFERENCES platform.custody_positions,
  FOREIGN KEY (tenant_id, environment_id, legal_entity_id, lot_id)
    REFERENCES platform.custody_events
);
CREATE INDEX custody_lot_history ON platform.custody_events
  (tenant_id, environment_id, legal_entity_id, lot_id);
CREATE INDEX custody_position_history ON platform.custody_events
  (tenant_id, environment_id, legal_entity_id, position_id);

CREATE FUNCTION north_star_internal.custody_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'custody.immutable';
END $$;

CREATE FUNCTION platform.custody_attest(
  grant_key uuid, tenant uuid, environment uuid, company uuid, principal uuid, human_id uuid,
  released uuid, fence bigint, policy_version text, operation_id text, request_key uuid,
  input_digest text, channel text, effect jsonb
) RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.custody_grants (grant_id, tenant_id, environment_id, legal_entity_id,
    principal_id, human_id, release_id, fence, policy_version, operation_id, request_key,
    input_digest, channel, effect)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
  ON CONFLICT (grant_id) DO NOTHING
$$;

-- A source reader authorizes all operands at the attested policy epoch and
-- rechecks its source revisions under the party lock before appending.
CREATE FUNCTION platform.custody_lock(grant_key uuid, company uuid, request_key uuid,
  digest text, effect jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  g platform.custody_grants;
  party uuid;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'custody.isolationUnsupported';
  END IF;
  SELECT * INTO g FROM platform.custody_grants a
    WHERE (a.tenant_id,a.environment_id,a.legal_entity_id,a.grant_id) = (t,e,company,grant_key)
      AND a.principal_id = nullif(current_setting('north_star.principal_id', true),'')::uuid
      AND (a.request_key,a.input_digest,a.effect) = (custody_lock.request_key,digest,custody_lock.effect)
      AND a.attested_at >= clock_timestamp() - interval '15 minutes' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'custody.unavailable'; END IF;
  PERFORM FROM platform.active_release_pointers p WHERE
    (p.tenant_id,p.environment_id,p.release_id,p.fence) = (t,e,g.release_id,g.fence) FOR SHARE;
  IF NOT FOUND OR 'northstar.current-policy/' || platform.lock_current_policy_epoch(t,e)
      IS DISTINCT FROM g.policy_version THEN RAISE EXCEPTION 'custody.unavailable'; END IF;
  -- Keep this key byte-for-byte identical to the open-item counterparty key.
  FOR party IN SELECT DISTINCT id FROM unnest(ARRAY[
      (effect->>'holderId')::uuid,(effect->>'obligorId')::uuid]) AS ids(id) ORDER BY id
  LOOP
    IF party IS NULL THEN RAISE EXCEPTION 'custody.unavailable'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(
      'northstar.openitem:counterparty:' || t::text || ':' || e::text || ':' || company::text || ':' || party::text, 0));
  END LOOP;
END $$;

CREATE FUNCTION platform.custody_append(grant_key uuid, company uuid, request_key uuid,
  digest text, effect jsonb) RETURNS TABLE(event_id uuid, position_id uuid, invocation_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  who uuid := nullif(current_setting('north_star.principal_id', true),'')::uuid;
  position platform.custody_positions;
  lot platform.custody_events;
  holder uuid := (effect->>'holderId')::uuid;
  obligor uuid := (effect->>'obligorId')::uuid;
  kind uuid := (effect->>'kindId')::uuid;
  action_name text := effect->>'action';
  units integer := (effect->>'quantity')::integer;
  line_cap integer := (effect->>'maximumLines')::integer;
  occupancy bigint;
  remaining bigint;
BEGIN
  PERFORM platform.custody_lock(grant_key,company,request_key,digest,effect);
  IF units IS NULL OR units <= 0 OR line_cap IS NULL OR line_cap NOT BETWEEN 2 AND 100000 THEN
    RAISE EXCEPTION 'custody.invalidQuantity';
  END IF;
  event_id := gen_random_uuid();
  invocation_id := gen_random_uuid();
  INSERT INTO platform.custody_grant_uses (grant_id,invocation_id) VALUES (grant_key,invocation_id);
  IF action_name = 'issue' THEN
    IF effect->>'lotId' IS NOT NULL OR units >= line_cap THEN RAISE EXCEPTION 'custody.lineCapacity'; END IF;
    SELECT * INTO position FROM platform.custody_positions p
      WHERE (p.tenant_id,p.environment_id,p.legal_entity_id,p.position_type,p.party_type,p.holder_id,
             p.kind_type,p.kind_id,p.direction,p.count_unit)
          = (t,e,company,effect->>'positionType',effect->>'partyType',holder,
             effect->>'kindType',kind,effect->>'direction',effect->>'countUnit')
      ORDER BY p.page DESC LIMIT 1 FOR NO KEY UPDATE;
    IF FOUND THEN
      SELECT count(*) + sum(CASE WHEN v.action = 'issue' THEN v.quantity ELSE -v.quantity END)
        INTO occupancy FROM platform.custody_events v WHERE
        (v.tenant_id,v.environment_id,v.legal_entity_id,v.position_id) = (t,e,company,position.position_id);
    END IF;
    IF position.position_id IS NULL OR position.maximum_lines <> line_cap OR occupancy + units + 1 > line_cap THEN
      INSERT INTO platform.custody_positions (tenant_id,environment_id,legal_entity_id,position_type,
        party_type,holder_id,kind_type,kind_id,direction,count_unit,page,maximum_lines)
      VALUES (t,e,company,effect->>'positionType',effect->>'partyType',holder,effect->>'kindType',kind,
        effect->>'direction',effect->>'countUnit',coalesce(position.page,0)+1,line_cap)
      RETURNING * INTO position;
    END IF;
    lot.event_id := event_id;
  ELSE
    SELECT v.* INTO lot FROM platform.custody_events v JOIN platform.custody_positions p
      USING (tenant_id,environment_id,legal_entity_id,position_id)
      WHERE (v.tenant_id,v.environment_id,v.legal_entity_id,v.event_id,v.obligor_id,v.action)
          = (t,e,company,(effect->>'lotId')::uuid,obligor,'issue')
        AND (p.position_type,p.party_type,p.holder_id,p.kind_type,p.kind_id,p.direction,p.count_unit)
          = (effect->>'positionType',effect->>'partyType',holder,effect->>'kindType',kind,
             effect->>'direction',effect->>'countUnit') FOR NO KEY UPDATE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'custody.unavailable'; END IF;
    IF (effect->'effectiveAt'->>'instant')::timestamptz < (lot.effective_at->>'instant')::timestamptz THEN
      RAISE EXCEPTION 'custody.beforeIssue';
    END IF;
    SELECT sum(CASE WHEN v.action = 'issue' THEN v.quantity ELSE -v.quantity END)
      INTO remaining FROM platform.custody_events v
      WHERE (v.tenant_id,v.environment_id,v.legal_entity_id,v.lot_id) = (t,e,company,lot.event_id);
    IF remaining IS NULL OR units > remaining THEN RAISE EXCEPTION 'custody.exceedsIssue'; END IF;
    position.position_id := lot.position_id;
  END IF;
  position_id := position.position_id;
  INSERT INTO platform.custody_events (tenant_id,environment_id,legal_entity_id,event_id,position_id,lot_id,
    obligor_id,grant_id,invocation_id,principal_id,source_type,source_id,line_type,line_id,action,quantity,effective_at,reason)
  VALUES (t,e,company,event_id,position_id,lot.event_id,obligor,grant_key,invocation_id,who,
    effect->>'sourceType',(effect->>'sourceId')::uuid,effect->>'lineType',(effect->>'lineId')::uuid,
    action_name,units,effect->'effectiveAt',effect->>'reason');
  RETURN NEXT;
END $$;

-- Every inserted event, including a row inserted outside the writer, must be
-- the exact consumption of a confirmed grant and have its successful receipt.
CREATE FUNCTION north_star_internal.custody_verify_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM platform.custody_grants g
    JOIN platform.custody_grant_uses u ON u.grant_id = g.grant_id AND u.invocation_id = NEW.invocation_id
      AND u.consumed_xact = pg_current_xact_id()
    JOIN platform.custody_positions p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.position_id) =
      (NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id,NEW.position_id)
    JOIN platform.semantic_operation_receipts r ON (r.tenant_id,r.environment_id,r.principal_id,
        r.release_id,r.action_id,r.idempotency_key,r.input_digest,r.invocation_id) =
      (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.operation_id,g.request_key,g.input_digest,NEW.invocation_id)
    JOIN platform.trust_action_invocations i ON (i.tenant_id,i.environment_id,i.invocation_id) =
      (r.tenant_id,r.environment_id,r.invocation_id)
    JOIN platform.trust_business_change_documents d ON (d.tenant_id,d.environment_id,d.invocation_id) =
      (i.tenant_id,i.environment_id,i.invocation_id)
    WHERE (g.grant_id,g.tenant_id,g.environment_id,g.legal_entity_id,g.principal_id) =
          (NEW.grant_id,NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id,NEW.principal_id)
      AND (i.outcome,i.channel,i.action_id,i.execution_principal_id,i.release_id,i.policy_version) =
          ('SUCCEEDED',g.channel,g.operation_id,g.principal_id,g.release_id,g.policy_version)
      AND coalesce(i.approving_human_id, CASE WHEN i.execution_principal_kind = 'HUMAN' THEN i.execution_principal_id END) = g.human_id
      AND (d.record_type,d.record_id) = (NEW.source_type,NEW.source_id::text)
      AND g.effect @> jsonb_build_object('positionType',p.position_type,'kindType',p.kind_type,'kindId',p.kind_id,
        'partyType',p.party_type,'holderId',p.holder_id,'obligorId',NEW.obligor_id,'countUnit',p.count_unit,
        'direction',p.direction,'sourceType',NEW.source_type,'sourceId',NEW.source_id,'lineType',NEW.line_type,
        'lineId',NEW.line_id,'action',NEW.action,'quantity',NEW.quantity,'effectiveAt',NEW.effective_at)
      AND g.effect->>'reason' IS NOT DISTINCT FROM NEW.reason
      AND g.effect->>'lotId' IS NOT DISTINCT FROM CASE WHEN NEW.action <> 'issue' THEN NEW.lot_id::text END
  ) THEN RAISE EXCEPTION 'custody.unverified'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER custody_event_confirmed AFTER INSERT ON platform.custody_events
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.custody_verify_event();

DO $access$ DECLARE target text; BEGIN
  FOREACH target IN ARRAY ARRAY['custody_grants','custody_grant_uses','custody_positions','custody_events'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC',target);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',target);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',target);
    EXECUTE format('CREATE TRIGGER custody_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.custody_immutable()',target);
  END LOOP;
END $access$;
REVOKE ALL ON FUNCTION north_star_internal.custody_immutable(), north_star_internal.custody_verify_event(),
  platform.custody_lock(uuid,uuid,uuid,text,jsonb), platform.custody_append(uuid,uuid,uuid,text,jsonb),
  platform.custody_attest(uuid,uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,text,uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.custody_attest(uuid,uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,text,uuid,text,text,jsonb)
  TO north_star_approval_issuer;
GRANT EXECUTE ON FUNCTION platform.custody_lock(uuid,uuid,uuid,text,jsonb), platform.custody_append(uuid,uuid,uuid,text,jsonb)
  TO north_star_runtime;
