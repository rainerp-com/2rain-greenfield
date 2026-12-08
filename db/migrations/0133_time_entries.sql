-- TIME-CLOCK slice 1: clock in and clock out on any record that declares a
-- time block (`time.entry/v1`). Server time and server identity only. One SQL
-- writer, append-only revisions, one lock per person. Design:
-- docs/design-notes/TIME-CLOCK.md §4 and §8, with the confirming read's A1-A5.

-- One row per person, created on first use. The writer locks it before it
-- reads the person's entries, so one person's time is serialized across every
-- record and company (as booking_owner_cursors serializes an owner).
CREATE TABLE platform.time_clock_people (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, principal_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,principal_id),
  FOREIGN KEY (tenant_id,environment_id,principal_id) REFERENCES platform.staff_accounts
);

-- Append-only: every clock event is a revision. Revision 1 opens the entry.
-- company_id is NULL only for a record type with no company, which booking
-- also admits; Customize offers the block on company-owned types only.
CREATE TABLE platform.time_entry_revisions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entry_id uuid NOT NULL, revision integer NOT NULL CHECK (revision >= 1),
  block_id text NOT NULL, company_id uuid,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  worker_entity_id text NOT NULL, worker_record_id uuid NOT NULL,
  started_at timestamptz NOT NULL, ended_at timestamptz,
  seconds bigint,
  work_day date NOT NULL, calendar_id uuid NOT NULL, calendar_version integer NOT NULL,
  state text NOT NULL CHECK (state IN ('open','closed')),
  cause text NOT NULL CHECK (cause IN ('clockIn','clockOut')),
  start_source text NOT NULL CHECK (start_source = 'clock'),
  end_source text CHECK (end_source IS NULL OR end_source = 'clock'),
  actor_principal_id uuid NOT NULL, recorded_at timestamptz NOT NULL,
  note text CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 200),
  release_id uuid NOT NULL, request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entry_id,revision),
  CHECK (date_trunc('second',started_at) = started_at),
  CHECK (ended_at IS NULL OR (ended_at >= started_at AND date_trunc('second',ended_at) = ended_at)),
  CHECK ((ended_at IS NULL) = (seconds IS NULL) AND (ended_at IS NULL) = (end_source IS NULL)),
  CHECK (seconds IS NULL OR seconds = extract(epoch FROM ended_at - started_at)::bigint),
  CHECK ((state = 'open') = (ended_at IS NULL)),
  FOREIGN KEY (tenant_id,environment_id,principal_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);

-- The current revision per entry, written only by the writer in the same
-- transaction and rebuildable from the revisions. Every read uses it.
CREATE TABLE platform.time_entry_heads (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, entry_id uuid NOT NULL,
  revision integer NOT NULL, state text NOT NULL, principal_id uuid NOT NULL,
  block_id text NOT NULL, entity_id text NOT NULL, record_id uuid NOT NULL, company_id uuid,
  started_at timestamptz NOT NULL, ended_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,entry_id),
  FOREIGN KEY (tenant_id,environment_id,entry_id,revision) REFERENCES platform.time_entry_revisions
);
-- "The same record twice" (the same type and record) is impossible in every overlap mode.
CREATE UNIQUE INDEX time_entry_open_here ON platform.time_entry_heads
  (tenant_id,environment_id,principal_id,entity_id,record_id) WHERE state = 'open';
CREATE INDEX time_entry_heads_person ON platform.time_entry_heads (tenant_id,environment_id,principal_id,state);
CREATE INDEX time_entry_heads_record ON platform.time_entry_heads (tenant_id,environment_id,entity_id,record_id);

CREATE TABLE platform.time_receipts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, request_key uuid NOT NULL,
  actor_id uuid NOT NULL, operation_id text NOT NULL, input jsonb NOT NULL, release_id uuid NOT NULL,
  receipt_id uuid NOT NULL, result jsonb NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,request_key),
  UNIQUE (tenant_id,environment_id,receipt_id),
  FOREIGN KEY (tenant_id,environment_id,receipt_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE platform.time_clock_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_clock_people FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.time_entry_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_entry_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.time_entry_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_entry_heads FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.time_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_time_people ON platform.time_clock_people USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_time_revisions ON platform.time_entry_revisions USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_time_heads ON platform.time_entry_heads USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_time_receipts ON platform.time_receipts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.time_clock_people, platform.time_entry_revisions,
  platform.time_entry_heads, platform.time_receipts FROM PUBLIC;

-- Revisions and receipts are never rewritten; heads and people are never deleted.
CREATE FUNCTION north_star_internal.time_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'timeClock.historyImmutable'; END $$;
CREATE TRIGGER time_entry_revisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.time_entry_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();
CREATE TRIGGER time_receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.time_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();
CREATE TRIGGER time_entry_heads_kept BEFORE DELETE OR TRUNCATE ON platform.time_entry_heads
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();
CREATE TRIGGER time_clock_people_kept BEFORE DELETE OR TRUNCATE ON platform.time_clock_people
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();

-- The production time source is private. Tests replace it only in their isolated database.
CREATE FUNCTION north_star_internal.time_now() RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT clock_timestamp() $$;

-- A grant check that answers instead of raising (booking_require_permission's join).
CREATE FUNCTION north_star_internal.time_holds(
  t uuid,e uuid,actor uuid,company uuid,permission text,resource text,excluded_roles jsonb DEFAULT '[]'
) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT permission IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m
    JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,actor)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
      AND NOT (coalesce(excluded_roles,'[]'::jsonb) ? ro.role_key)
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company)
      AND (g.permission_id,g.resource_id)=(permission,resource)) $$;

-- The four trust rows and the receipt, read back after the inserts (booking_evidence's shape).
CREATE FUNCTION north_star_internal.time_evidence(
  t uuid,e uuid,r uuid,actor jsonb,action text,key uuid,input jsonb,receipt uuid,
  entry uuid,rev integer,at_time timestamptz,event_payload jsonb,result jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE release_hash text; principal uuid := (actor->'executionPrincipal'->>'principalId')::uuid;
  change_id uuid := gen_random_uuid(); event_id uuid := gen_random_uuid(); outbox_id uuid := gen_random_uuid();
  classified jsonb; receipt_result jsonb; BEGIN
  SELECT content_hash INTO STRICT release_hash FROM platform.tenant_releases WHERE (tenant_id,environment_id,release_id)=(t,e,r);
  SELECT jsonb_object_agg(k,jsonb_build_object('classification','INTERNAL','representation','VALUE','value',v))
    INTO classified FROM jsonb_each(event_payload) fields(k,v);
  INSERT INTO platform.trust_action_invocations
    (tenant_id,environment_id,invocation_id,invocation_version,causation_id,request_id,action_id,channel,outcome,correlation_id,release_id,
     release_content_hash,execution_principal_kind,execution_principal_id,subject_principal_kind,subject_principal_id,
     initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,delegating_principal_id,
     delegated_to_principal_kind,delegated_to_principal_id,policy_evidence_version,policy_decision,
     policy_version,policy_evaluator_version,policy_inputs,metadata,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES (t,e,receipt,'northstar.action-invocation/v1',(actor->>'cause')::uuid,(actor->>'requestId')::uuid,action,actor->>'channel','SUCCEEDED',key,r,
     release_hash,actor->'executionPrincipal'->>'kind',principal,actor->'subject'->>'kind',(actor->'subject'->>'principalId')::uuid,
     (actor->>'initiatingHumanId')::uuid,(actor->>'approvingHumanId')::uuid,(actor->'delegation'->>'delegationId')::uuid,
     actor->'delegation'->'delegatingPrincipal'->>'kind',(actor->'delegation'->'delegatingPrincipal'->>'principalId')::uuid,
     actor->'delegation'->'delegatedTo'->>'kind',(actor->'delegation'->'delegatedTo'->>'principalId')::uuid,
     'northstar.policy-decision-evidence/v1','ALLOW',actor->>'policyVersion','northstar.time/v1','{}','{}',change_id,event_id,outbox_id,at_time);
  INSERT INTO platform.trust_business_change_documents
    (tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,correlation_id,
     release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
     subject_principal_kind,subject_principal_id,initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,
     delegating_principal_id,delegated_to_principal_kind,delegated_to_principal_id,domain_event_id,outbox_id,recorded_at)
    SELECT t,e,change_id,'northstar.business-change-document/v1',receipt,i.request_id,action,key,r,release_hash,
     'northstar.time:entity.entry',entry,rev,
     jsonb_build_array(jsonb_build_object('fieldId','northstar.time:field.revision',
       'oldState',CASE WHEN rev=1 THEN jsonb_build_object('state','ABSENT') ELSE
         jsonb_build_object('state','VALUE','representation','VALUE','value',rev-1) END,
       'classification','INTERNAL','newState',jsonb_build_object('state','VALUE','representation','VALUE','value',rev))),
     i.execution_principal_kind,i.execution_principal_id,i.subject_principal_kind,
     i.subject_principal_id,i.initiating_human_id,i.approving_human_id,i.delegation_id,i.delegating_principal_kind,
     i.delegating_principal_id,i.delegated_to_principal_kind,i.delegated_to_principal_id,i.domain_event_id,i.outbox_id,at_time
      FROM platform.trust_action_invocations i WHERE i.tenant_id=t AND i.environment_id=e AND i.invocation_id=receipt;
  INSERT INTO platform.trust_domain_events
    (tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES (t,e,event_id,'northstar.trust-domain-event/v1',receipt,change_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'time.entryChanged','time.entryChanged/v1',classified,outbox_id,at_time);
  INSERT INTO platform.trust_outbox
    (tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES (t,e,outbox_id,'northstar.trust-outbox/v1',receipt,change_id,event_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'time.entryChanged','time.entryChanged/v1','time/command/'||key,at_time);
  receipt_result := result || jsonb_build_object('invocationId',receipt,'changeDocumentId',change_id,'domainEventId',event_id,'outboxId',outbox_id);
  INSERT INTO platform.time_receipts VALUES (t,e,key,principal,action,input,r,receipt,receipt_result);
  INSERT INTO platform.semantic_operation_receipts
    (tenant_id,environment_id,principal_id,release_id,release_content_hash,action_id,idempotency_key,input_digest,mutation_result,
     invocation_id,correlation_id,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES (t,e,principal,r,release_hash,action,key,encode(sha256(convert_to(input::text,'UTF8')),'hex'),receipt_result,
      receipt,key,change_id,event_id,outbox_id,at_time);
  IF NOT EXISTS (
    SELECT FROM platform.time_receipts b
    JOIN platform.trust_action_invocations i ON (i.tenant_id,i.environment_id,i.invocation_id)=(b.tenant_id,b.environment_id,b.receipt_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.invocation_id,c.change_document_id)=(t,e,receipt,i.change_document_id)
    JOIN platform.trust_domain_events v ON (v.tenant_id,v.environment_id,v.invocation_id,v.change_document_id,v.domain_event_id)=(t,e,receipt,c.change_document_id,i.domain_event_id)
    JOIN platform.trust_outbox o ON (o.tenant_id,o.environment_id,o.invocation_id,o.change_document_id,o.domain_event_id,o.outbox_id)=(t,e,receipt,c.change_document_id,v.domain_event_id,i.outbox_id)
    JOIN platform.semantic_operation_receipts sr ON (sr.tenant_id,sr.environment_id,sr.invocation_id,sr.change_document_id,sr.domain_event_id,sr.outbox_id)=(t,e,receipt,c.change_document_id,v.domain_event_id,o.outbox_id)
    WHERE (b.tenant_id,b.environment_id,b.request_key,b.actor_id,b.result)=(t,e,key,principal,receipt_result)
      AND v.payload=classified AND sr.mutation_result=receipt_result
  ) THEN RAISE EXCEPTION 'timeClock.evidenceMismatch'; END IF;
  RETURN receipt_result; END $$;

-- THE writer. `own` is the indicator's clock-out (A1): the operation is the
-- clock-out of the entry's own block in the pinned catalog, the person is the
-- session principal, and only that person's open entry can be closed.
-- Order follows the latest booking_apply (0126): principal and request, the
-- release pointer at the fence, the operation from the pinned catalog, the
-- closed input, the request-key lock, the record, the policy epoch and the
-- permissions, then the receipt lookup, then the person's lock, then the decision.
CREATE FUNCTION north_star_internal.time_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb,own boolean
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; command text; rules jsonb; storage jsonb; spec jsonb; allowed text[];
  record_key uuid; company uuid; archived timestamptz; present boolean;
  prior platform.time_receipts; head platform.time_entry_heads; other platform.time_entry_heads;
  worker_entity text; worker_record uuid; at_now timestamptz; latest_end timestamptz;
  cal record; day date; entry uuid; next_rev integer; person_name text; receipt uuid := gen_random_uuid();
  fact platform.time_entry_revisions; result jsonb; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'timeClock.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object' OR own IS NULL
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; BEGIN
    -- Only a person clocks in or out; never an automation, and never someone else.
    IF actor->'executionPrincipal'->>'kind' IS DISTINCT FROM 'HUMAN' THEN RAISE EXCEPTION 'timeClock.humanOnly'; END IF;
    PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.staleRelease'; END IF;
    IF own THEN
      -- Discovery only; the person's lock below re-reads the head.
      SELECT * INTO head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
      IF NOT FOUND OR head.principal_id <> principal THEN RAISE EXCEPTION 'timeClock.notYourEntry'; END IF;
      SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
        WHERE value->>'lifecycle'='active' AND value->'effect'->'capability'->>'targetId'='northstar.time:capability.entries'
          AND value->'timeClock'->>'bindingVersion'='time.entry/v1' AND value->'timeClock'->>'operation'='clockOut'
          AND value->'timeClock'->>'blockId'=head.block_id AND value->'timeClock'->>'entityId'=head.entity_id;
      IF op IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
      action := op->>'operationId';
    ELSE
      SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
        WHERE value->>'operationId'=action AND value->>'lifecycle'='active'
          AND value->'effect'->'capability'->>'targetId'='northstar.time:capability.entries'
          AND value->'timeClock'->>'bindingVersion'='time.entry/v1';
      IF op IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; END IF;
    binding := op->'timeClock'; command := binding->>'operation';
    IF command IS NULL OR command NOT IN ('clockIn','clockOut') OR op->>'confirmation' IS DISTINCT FROM 'none'
      THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
    -- Always declared; there is no rule in code (C23).
    rules := storage->'timeClockRules';
    IF rules IS NULL OR jsonb_typeof(rules) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'timeClock.rulesUndeclared'; END IF;
    IF rules->>'overlap' IS DISTINCT FROM 'refuse' THEN RAISE EXCEPTION 'timeClock.rulesUnsupported'; END IF;
    -- The closed input: clock instants are never client input (C1).
    allowed := CASE WHEN command='clockIn' THEN ARRAY['recordId']
      WHEN own THEN ARRAY['entryId','entryRevision','note'] ELSE ARRAY['recordId','entryId','entryRevision','note'] END;
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
      OR (NOT own AND jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string')
      OR (command='clockOut' AND (jsonb_typeof(input->'entryId') IS DISTINCT FROM 'string'
        OR jsonb_typeof(input->'entryRevision') IS DISTINCT FROM 'number'
        OR (input->>'entryRevision')::numeric <> trunc((input->>'entryRevision')::numeric)
        OR (input->>'entryRevision')::numeric NOT BETWEEN 1 AND 2147483647
        OR (input ? 'note' AND jsonb_typeof(input->'note') NOT IN ('string','null'))
        OR char_length(input->>'note') NOT BETWEEN 1 AND 200))
      THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
    IF NOT own THEN record_key := (input->>'recordId')::uuid; END IF;
    -- A2: the request key is locked first, and the receipt is looked up only after
    -- the policy and permission steps below (booking_apply's order), so a double
    -- tap waits for the first and then replays its receipt, and a revoked
    -- permission is refused even on a retry.
    PERFORM pg_advisory_xact_lock(hashtextextended('time:'||t::text||e::text||key::text,0));
    IF command='clockIn' THEN
      -- The company is the record's own (legal_entity_id), read under lock and frozen (door 11).
      SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
        WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
      IF spec IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
      EXECUTE format('SELECT %s,archived_at,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
        CASE WHEN spec ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END,spec->>'physicalTableName')
        INTO company,archived,present USING t,e,record_key;
      IF present IS DISTINCT FROM true THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; END IF;
    -- A2: the policy epoch and the actor's policy version, then clock in's
    -- operation and record-read permissions in the record's company. Clock out of
    -- one's own entry needs neither (§6.4): the person can always stop their clock.
    IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
      THEN RAISE EXCEPTION 'timeClock.stalePolicy'; END IF;
    IF command='clockIn' AND (
      NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId'))
      THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    SELECT * INTO prior FROM platform.time_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
    IF FOUND THEN
      IF (prior.actor_id,prior.operation_id,prior.input,prior.release_id) IS DISTINCT FROM (principal,action,input,r)
        THEN RAISE EXCEPTION 'timeClock.requestKeyConflict'; END IF;
      RETURN prior.result; END IF;
    -- A replay of a first success is answered above even if the record was archived since.
    IF command='clockIn' AND archived IS NOT NULL THEN RAISE EXCEPTION 'timeClock.recordArchived'; END IF;
    IF command='clockIn' THEN
      -- The person is the session principal; the worker is the one linked now (C7).
      SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_linked_record() l;
      IF worker_record IS NULL THEN RAISE EXCEPTION 'worker.notLinked'; END IF; END IF;
    -- One lock per person, across every record and company (C2).
    INSERT INTO platform.time_clock_people VALUES (t,e,principal) ON CONFLICT DO NOTHING;
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) FOR UPDATE;
    IF command='clockIn' THEN
      SELECT * INTO other FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND entity_id=binding->>'entityId' AND record_id=record_key LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere','entryId',other.entry_id,'startedAt',other.started_at); END IF;
      SELECT * INTO other FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') ORDER BY started_at LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedIn','entryId',other.entry_id,
        'entityId',other.entity_id,'recordId',other.record_id,'startedAt',other.started_at); END IF;
      -- The host clock may step back: never start before the person's last end (C11).
      -- The clock is read once, under the person's lock, after the checks.
      SELECT max(ended_at) INTO latest_end FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id)=(t,e,principal);
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),latest_end);
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,at_now);
      entry := gen_random_uuid(); next_rev := 1;
      INSERT INTO platform.time_entry_revisions VALUES (t,e,entry,1,binding->>'blockId',company,binding->>'entityId',record_key,
        principal,worker_entity,worker_record,at_now,NULL,NULL,day,cal.calendar_id,cal.version,'open','clockIn','clock',NULL,
        principal,at_now,NULL,r,key,receipt) RETURNING * INTO STRICT fact;
      INSERT INTO platform.time_entry_heads VALUES (t,e,entry,1,'open',principal,binding->>'blockId',binding->>'entityId',
        record_key,company,at_now,NULL);
    ELSE
      SELECT * INTO head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
      -- Only the entry's own person closes it (C3), only on its record and block (C18).
      IF NOT FOUND OR head.principal_id IS DISTINCT FROM principal THEN RAISE EXCEPTION 'timeClock.notYourEntry'; END IF;
      IF head.block_id IS DISTINCT FROM binding->>'blockId' OR head.entity_id IS DISTINCT FROM binding->>'entityId'
        OR (NOT own AND head.record_id IS DISTINCT FROM record_key) THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF;
      IF head.state<>'open' THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedOut','entryId',head.entry_id,'endedAt',head.ended_at); END IF;
      IF head.revision<>(input->>'entryRevision')::integer THEN
        RETURN jsonb_build_object('refused','timeClock.entryChanged','entryId',head.entry_id); END IF;
      SELECT * INTO STRICT fact FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,head.entry_id,head.revision);
      -- A duration is never negative, whatever the host clock did (C11).
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),fact.started_at);
      entry := head.entry_id; next_rev := head.revision+1;
      INSERT INTO platform.time_entry_revisions VALUES (t,e,entry,next_rev,fact.block_id,fact.company_id,fact.entity_id,fact.record_id,
        fact.principal_id,fact.worker_entity_id,fact.worker_record_id,fact.started_at,at_now,extract(epoch FROM at_now-fact.started_at)::bigint,
        fact.work_day,fact.calendar_id,fact.calendar_version,'closed','clockOut','clock','clock',principal,at_now,
        nullif(input->>'note',''),r,key,receipt) RETURNING * INTO STRICT fact;
      UPDATE platform.time_entry_heads SET revision=next_rev,state='closed',ended_at=at_now
        WHERE (tenant_id,environment_id,entry_id)=(t,e,entry); END IF;
    SELECT display_name INTO person_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,principal);
    -- The reply names the person the server resolved and nothing read from the record.
    result := jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,
      'endedAt',fact.ended_at,'seconds',fact.seconds,'workDay',fact.work_day,'personName',person_name);
    RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
      jsonb_build_object('operation',command,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),result);
  EXCEPTION
    WHEN unique_violation THEN IF SQLERRM LIKE '%time_entry_open_here%' THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere'); END IF; RAISE;
    WHEN raise_exception THEN IF SQLERRM LIKE 'timeClock.%' OR SQLERRM='worker.notLinked' THEN
      IF SQLERRM IN ('timeClock.evidenceMismatch','timeClock.historyImmutable') THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_apply(uuid,bigint,text,uuid,jsonb,jsonb,boolean) FROM PUBLIC;

-- The record-page Task path: the gateway has already checked the operation's
-- permission; the writer checks it again for clock in.
CREATE FUNCTION platform.time_apply(r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT north_star_internal.time_apply(r,expected_fence,action,key,input,actor,false) $$;
-- A1: the indicator's clock-out of the caller's own open entry. No record
-- permission: the person comes from the trusted request context and only that
-- person's open entry can be closed. Release, fence, catalogued operation,
-- actor envelope and the four trust rows are the same as the Task path.
CREATE FUNCTION platform.time_own_clock_out(r uuid,expected_fence bigint,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT north_star_internal.time_apply(r,expected_fence,NULL,key,input,actor,true) $$;
REVOKE ALL ON FUNCTION platform.time_apply(uuid,bigint,text,uuid,jsonb,jsonb),
  platform.time_own_clock_out(uuid,bigint,uuid,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_apply(uuid,bigint,text,uuid,jsonb,jsonb),
  platform.time_own_clock_out(uuid,bigint,uuid,jsonb,jsonb) TO north_star_runtime;

-- The viewer's own open entries (indicator and T7). The person comes from the
-- trusted request context; no client argument names anyone (C14). The release
-- is the request's pinned one, for the declared open-too-long limit.
CREATE FUNCTION platform.time_my_open_entries(r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  at_now := north_star_internal.time_now();
  RETURN jsonb_build_object(
    'name',(SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)),
    'flagOpenAfterHours',(rules->>'flagOpenAfterHours')::integer,
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'revision',h.revision,'entityId',h.entity_id,
        'recordId',h.record_id,'blockId',h.block_id,'companyId',h.company_id,'startedAt',h.started_at,'zone',c.time_zone,
        'stale',rules IS NOT NULL AND at_now-h.started_at > make_interval(hours=>(rules->>'flagOpenAfterHours')::integer))
        ORDER BY h.started_at,h.entry_id)
      FROM platform.time_entry_heads h
      JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
      LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
      WHERE (h.tenant_id,h.environment_id,h.principal_id,h.state)=(t,e,p,'open')),'[]'::jsonb)); END $$;
REVOKE ALL ON FUNCTION platform.time_my_open_entries(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_my_open_entries(uuid) TO north_star_runtime;

-- The Time list of one record: heads only (C9), in the reader's company only
-- (C4), under the list's own read permission. The marks are computed here
-- as text: "Open too long" past the declared limit, and A5's "Closed after
-- N h M min" for a clock-closed entry longer than it. The worker is the one
-- frozen on the entry, never the link as it is now (C27).
CREATE FUNCTION platform.time_entries_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; limit_s bigint; BEGIN
  IF p IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  IF rules IS NULL THEN RAISE EXCEPTION 'timeClock.rulesUndeclared'; END IF;
  limit_s := (rules->>'flagOpenAfterHours')::bigint*3600; at_now := north_star_internal.time_now();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',v.entry_id,'revision',v.revision,'state',v.state,
      'principalId',v.principal_id,'personName',a.display_name,'workerEntityId',v.worker_entity_id,'workerRecordId',v.worker_record_id,
      'workDay',v.work_day,'zone',c.time_zone,'startedAt',v.started_at,'endedAt',v.ended_at,'seconds',v.seconds,
      'startSource',v.start_source,'endSource',v.end_source,
      'marks',CASE WHEN v.state='open' AND extract(epoch FROM at_now-v.started_at)>limit_s THEN jsonb_build_array('Open too long')
        WHEN v.state='closed' AND v.end_source='clock' AND v.seconds>limit_s THEN
          jsonb_build_array(format('Closed after %s h %s min',v.seconds/3600,(v.seconds%3600)/60))
        ELSE '[]'::jsonb END)
      ORDER BY v.started_at,v.entry_id)
    FROM platform.time_entry_heads h
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.principal_id)
    LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
    WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,record)
      AND h.company_id IS NOT DISTINCT FROM company),'[]'::jsonb); END $$;
REVOKE ALL ON FUNCTION platform.time_entries_for_record(uuid,text,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_entries_for_record(uuid,text,text,uuid,uuid) TO north_star_runtime;
