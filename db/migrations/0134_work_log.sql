-- WORK-LOG slice 1: a work log on any company-owned record type built in
-- Customize (`worklog.entry/v1`). Server time and server identity only. One SQL
-- writer, immutable entries, one lock per record's log. Design:
-- docs/design-notes/WORK-LOG.md §4 and §8, with the confirming read's
-- amendments 2-5, 8, 10 and 11 (company_id is NOT NULL: Q13).

-- One row per (block, record), created on first write. The writer locks it
-- before it assigns entry_no, so one record's log is serialized.
CREATE TABLE platform.work_log_records (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  block_id text NOT NULL, record_id uuid NOT NULL,
  last_entry_no integer NOT NULL DEFAULT 0 CHECK (last_entry_no >= 0),
  PRIMARY KEY (tenant_id,environment_id,block_id,record_id)
);

-- Append-only. The order of the log is entry_no, never the time (W14).
CREATE TABLE platform.work_log_entries (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  block_id text NOT NULL,
  company_id uuid NOT NULL,
  entity_id text NOT NULL, record_id uuid NOT NULL,
  entry_no integer NOT NULL CHECK (entry_no >= 1),
  kind text NOT NULL CHECK (kind = 'entry'),
  category_id text,
  category_label text,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  author_principal_id uuid NOT NULL,
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 120),
  worker_entity_id text, worker_record_id uuid,
  channel text NOT NULL CHECK (channel IN ('person','assistant')),
  recorded_at timestamptz NOT NULL,
  recorded_zone text NOT NULL,
  release_id uuid NOT NULL, request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entry_id),
  UNIQUE (tenant_id,environment_id,block_id,record_id,entry_no),
  CHECK (date_trunc('second',recorded_at) = recorded_at),
  CHECK ((category_id IS NULL) = (category_label IS NULL)),
  CHECK ((worker_entity_id IS NULL) = (worker_record_id IS NULL)),
  FOREIGN KEY (tenant_id,environment_id,block_id,record_id)
    REFERENCES platform.work_log_records,
  FOREIGN KEY (tenant_id,environment_id,author_principal_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX work_log_entries_record ON platform.work_log_entries
  (tenant_id,environment_id,entity_id,record_id,entry_no DESC);

-- The receipt keeps a digest of the input, never its text (amendment 3).
CREATE TABLE platform.work_log_receipts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, request_key uuid NOT NULL,
  actor_id uuid NOT NULL, operation_id text NOT NULL, input_digest text NOT NULL, release_id uuid NOT NULL,
  receipt_id uuid NOT NULL, entry_id uuid NOT NULL, result jsonb NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,request_key),
  UNIQUE (tenant_id,environment_id,receipt_id),
  FOREIGN KEY (tenant_id,environment_id,receipt_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE platform.work_log_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_log_records FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.work_log_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_log_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.work_log_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_log_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_work_log_records ON platform.work_log_records USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_work_log_entries ON platform.work_log_entries USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_work_log_receipts ON platform.work_log_receipts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No grants at all: only the definer functions below touch the tables, and
-- nothing is granted to the serving, workflow or contact roles (W10).
REVOKE ALL ON platform.work_log_records, platform.work_log_entries, platform.work_log_receipts FROM PUBLIC;

-- Entries and receipts are never rewritten or removed (W2); the lock row is never deleted.
CREATE FUNCTION north_star_internal.worklog_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'workLog.historyImmutable'; END $$;
CREATE TRIGGER work_log_entries_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.work_log_entries
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.worklog_immutable();
CREATE TRIGGER work_log_receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.work_log_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.worklog_immutable();
CREATE TRIGGER work_log_records_kept BEFORE DELETE OR TRUNCATE ON platform.work_log_records
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.worklog_immutable();

-- The production time source is private. Tests replace it only in their isolated database.
CREATE FUNCTION north_star_internal.worklog_now() RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT clock_timestamp() $$;

-- The four trust rows and the receipt, read back after the inserts. The change
-- document, the event and the outbox carry ids, kind, category and a salted
-- digest of the text, never the text (§7.5, door e, amendment 3).
CREATE FUNCTION north_star_internal.worklog_evidence(
  t uuid,e uuid,r uuid,actor jsonb,action text,key uuid,input_digest text,receipt uuid,
  entry uuid,entry_no integer,at_time timestamptz,event_payload jsonb,result jsonb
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
     'northstar.policy-decision-evidence/v1','ALLOW',actor->>'policyVersion','northstar.worklog/v1','{}','{}',change_id,event_id,outbox_id,at_time);
  INSERT INTO platform.trust_business_change_documents
    (tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,correlation_id,
     release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
     subject_principal_kind,subject_principal_id,initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,
     delegating_principal_id,delegated_to_principal_kind,delegated_to_principal_id,domain_event_id,outbox_id,recorded_at)
    SELECT t,e,change_id,'northstar.business-change-document/v1',receipt,i.request_id,action,key,r,release_hash,
     'northstar.worklog:entity.entry',entry,entry_no,
     jsonb_build_array(jsonb_build_object('fieldId','northstar.worklog:field.entry_no',
       'oldState',jsonb_build_object('state','ABSENT'),
       'classification','INTERNAL','newState',jsonb_build_object('state','VALUE','representation','VALUE','value',entry_no))),
     i.execution_principal_kind,i.execution_principal_id,i.subject_principal_kind,
     i.subject_principal_id,i.initiating_human_id,i.approving_human_id,i.delegation_id,i.delegating_principal_kind,
     i.delegating_principal_id,i.delegated_to_principal_kind,i.delegated_to_principal_id,i.domain_event_id,i.outbox_id,at_time
      FROM platform.trust_action_invocations i WHERE i.tenant_id=t AND i.environment_id=e AND i.invocation_id=receipt;
  INSERT INTO platform.trust_domain_events
    (tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES (t,e,event_id,'northstar.trust-domain-event/v1',receipt,change_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'worklog.entryAdded','worklog.entryAdded/v1',classified,outbox_id,at_time);
  INSERT INTO platform.trust_outbox
    (tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES (t,e,outbox_id,'northstar.trust-outbox/v1',receipt,change_id,event_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'worklog.entryAdded','worklog.entryAdded/v1','worklog/command/'||key,at_time);
  receipt_result := result || jsonb_build_object('invocationId',receipt,'changeDocumentId',change_id,'domainEventId',event_id,'outboxId',outbox_id);
  INSERT INTO platform.work_log_receipts VALUES (t,e,key,principal,action,input_digest,r,receipt,entry,receipt_result);
  INSERT INTO platform.semantic_operation_receipts
    (tenant_id,environment_id,principal_id,release_id,release_content_hash,action_id,idempotency_key,input_digest,mutation_result,
     invocation_id,correlation_id,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES (t,e,principal,r,release_hash,action,key,input_digest,receipt_result,
      receipt,key,change_id,event_id,outbox_id,at_time);
  IF NOT EXISTS (
    SELECT FROM platform.work_log_receipts b
    JOIN platform.trust_action_invocations i ON (i.tenant_id,i.environment_id,i.invocation_id)=(b.tenant_id,b.environment_id,b.receipt_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.invocation_id,c.change_document_id)=(t,e,receipt,i.change_document_id)
    JOIN platform.trust_domain_events v ON (v.tenant_id,v.environment_id,v.invocation_id,v.change_document_id,v.domain_event_id)=(t,e,receipt,c.change_document_id,i.domain_event_id)
    JOIN platform.trust_outbox o ON (o.tenant_id,o.environment_id,o.invocation_id,o.change_document_id,o.domain_event_id,o.outbox_id)=(t,e,receipt,c.change_document_id,v.domain_event_id,i.outbox_id)
    JOIN platform.semantic_operation_receipts sr ON (sr.tenant_id,sr.environment_id,sr.invocation_id,sr.change_document_id,sr.domain_event_id,sr.outbox_id)=(t,e,receipt,c.change_document_id,v.domain_event_id,o.outbox_id)
    WHERE (b.tenant_id,b.environment_id,b.request_key,b.actor_id,b.result)=(t,e,key,principal,receipt_result)
      AND v.payload=classified AND sr.mutation_result=receipt_result
  ) THEN RAISE EXCEPTION 'workLog.evidenceMismatch'; END IF;
  RETURN receipt_result; END $$;

-- THE writer. Order follows the latest time_apply (0131) / booking_apply
-- (0126): principal and request, humanOnly, the release pointer at the fence,
-- the operation and its rules from the pinned catalog, the closed input, the
-- request-key lock, the record row (company read from it), the policy epoch
-- and the permissions IN SQL, then the receipt lookup (amendment 4: a revoked
-- permission is refused even on a replay), then the archived and author
-- checks, text, the log lock, the insert.
CREATE FUNCTION north_star_internal.worklog_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; rules jsonb; storage jsonb; spec jsonb; allowed text[]; cat jsonb;
  record_key uuid; company uuid; archived timestamptz; present boolean;
  prior platform.work_log_receipts; digest text; chan text; body text; category text; category_label text;
  worker_entity text; worker_record uuid; at_now timestamptz; cal record; person_name text; account_status text;
  last_no integer; entry uuid := gen_random_uuid(); receipt uuid := gen_random_uuid(); result jsonb; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'workLog.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'workLog.endpointUnavailable'; END IF; BEGIN
    -- Only a person writes (W17); never an automation, and never someone else.
    IF actor->'executionPrincipal'->>'kind' IS DISTINCT FROM 'HUMAN' THEN RAISE EXCEPTION 'workLog.humanOnly'; END IF;
    -- How it was entered: the person's own screen, or the assistant (confirm A2c).
    chan := CASE actor->>'channel' WHEN 'UI' THEN 'person' WHEN 'AGENT' THEN 'assistant' END;
    IF chan IS NULL THEN RAISE EXCEPTION 'workLog.channelRefused'; END IF;
    PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'workLog.staleRelease'; END IF;
    SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'operationId'=action AND value->>'lifecycle'='active'
        AND value->'effect'->'capability'->>'targetId'='northstar.worklog:capability.entries'
        AND value->'workLog'->>'bindingVersion'='worklog.entry/v1';
    IF op IS NULL OR op->>'confirmation' IS DISTINCT FROM 'none' THEN RAISE EXCEPTION 'workLog.endpointUnavailable'; END IF;
    binding := op->'workLog';
    IF binding->>'operation' IS DISTINCT FROM 'add' THEN RAISE EXCEPTION 'workLog.endpointUnavailable'; END IF;
    -- Always declared on the binding; there is no rule in code (W15).
    rules := binding->'rules';
    IF rules IS NULL OR jsonb_typeof(rules) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'workLog.rulesUndeclared'; END IF;
    -- The closed input: no time and no author is ever client input (W1).
    allowed := ARRAY['recordId','categoryId','body'];
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
      OR jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string'
      OR jsonb_typeof(input->'body') IS DISTINCT FROM 'string'
      OR (input ? 'categoryId' AND jsonb_typeof(input->'categoryId') NOT IN ('string','null'))
      THEN RAISE EXCEPTION 'workLog.inputRefused'; END IF;
    record_key := (input->>'recordId')::uuid;
    digest := encode(sha256(convert_to(input::text,'UTF8')),'hex');
    -- A double tap serializes on the key first, then replays the receipt (W28).
    PERFORM pg_advisory_xact_lock(hashtextextended('worklog:'||t::text||e::text||key::text,0));
    -- The company is the record's own (legal_entity_id), read under lock and frozen (door 4, W20).
    storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
    IF spec IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' OR NOT spec ? 'legalEntity'
      THEN RAISE EXCEPTION 'workLog.endpointUnavailable'; END IF;
    EXECUTE format('SELECT legal_entity_id,archived_at,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
      spec->>'physicalTableName') INTO company,archived,present USING t,e,record_key;
    IF present IS DISTINCT FROM true OR company IS NULL THEN RAISE EXCEPTION 'workLog.endpointUnavailable'; END IF;
    -- The policy epoch and the actor's policy version, then the write, log-read and
    -- record-read permissions in the record's company (W21), before any receipt.
    IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
      THEN RAISE EXCEPTION 'workLog.stalePolicy'; END IF;
    IF NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'logReadPermission',binding->>'entityId')
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId')
      THEN RAISE EXCEPTION 'workLog.notPermitted'; END IF;
    SELECT * INTO prior FROM platform.work_log_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
    IF FOUND THEN
      IF (prior.actor_id,prior.operation_id,prior.input_digest,prior.release_id) IS DISTINCT FROM (principal,action,digest,r)
        THEN RAISE EXCEPTION 'workLog.requestKeyConflict'; END IF;
      RETURN prior.result; END IF;
    -- A replay of a first success is answered above even if the record was archived since.
    IF archived IS NOT NULL THEN RAISE EXCEPTION 'workLog.recordArchived'; END IF;
    -- The author: the session principal, active, named as of now (door 5).
    SELECT display_name,status INTO person_name,account_status FROM platform.staff_accounts
      WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) FOR SHARE;
    IF NOT FOUND OR account_status <> 'active' THEN RAISE EXCEPTION 'workLog.notPermitted'; END IF;
    SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_linked_record() l;
    IF worker_record IS NULL AND rules->>'writers'='permittedLinkedWorkers' THEN RAISE EXCEPTION 'worker.notLinked'; END IF;
    -- Text: CRLF and lone CR become a newline, a tab is kept, other control characters and
    -- bidirectional override and isolate characters are refused (W29, amendment 18).
    body := btrim(replace(replace(input->>'body',E'\r\n',E'\n'),E'\r',E'\n'));
    -- A body of only spaces, tabs or newlines is empty.
    IF btrim(body,E' \t\n') = '' THEN RAISE EXCEPTION 'workLog.textInvalid'; END IF;
    IF body ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f\u0080-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]'
      OR char_length(body) = 0 THEN RAISE EXCEPTION 'workLog.textInvalid'; END IF;
    IF char_length(body) > 4000 THEN RAISE EXCEPTION 'workLog.textTooLong'; END IF;
    -- The category: declared, live, required per the rules; its label as written now.
    category := nullif(input->>'categoryId','');
    IF rules->'categories' IS NULL OR jsonb_typeof(rules->'categories')='null' THEN
      IF category IS NOT NULL THEN RAISE EXCEPTION 'workLog.categoryUnknown'; END IF;
    ELSE
      IF category IS NULL THEN
        IF (rules->'categories'->>'required')::boolean THEN RAISE EXCEPTION 'workLog.categoryRequired'; END IF;
      ELSE
        SELECT value INTO cat FROM jsonb_array_elements(rules->'categories'->'options') WHERE value->>'categoryId'=category;
        IF cat IS NULL OR (cat->>'retired')::boolean THEN RAISE EXCEPTION 'workLog.categoryUnknown'; END IF;
        category_label := cat->>'label'; END IF; END IF;
    SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,north_star_internal.worklog_now());
    IF NOT FOUND THEN RAISE EXCEPTION 'workLog.calendarMissing'; END IF;
    -- The log lock: one record's log is one line of entry numbers.
    INSERT INTO platform.work_log_records (tenant_id,environment_id,block_id,record_id)
      VALUES (t,e,binding->>'blockId',record_key) ON CONFLICT DO NOTHING;
    SELECT last_entry_no INTO STRICT last_no FROM platform.work_log_records
      WHERE (tenant_id,environment_id,block_id,record_id)=(t,e,binding->>'blockId',record_key) FOR UPDATE;
    -- The server's instant, whole second, raw: no floor, order is entry_no (W14).
    at_now := date_trunc('second',north_star_internal.worklog_now());
    INSERT INTO platform.work_log_entries VALUES (t,e,entry,binding->>'blockId',company,binding->>'entityId',record_key,last_no+1,'entry',
      category,category_label,body,principal,person_name,worker_entity,worker_record,chan,at_now,cal.time_zone,r,key,receipt);
    UPDATE platform.work_log_records SET last_entry_no=last_no+1
      WHERE (tenant_id,environment_id,block_id,record_id)=(t,e,binding->>'blockId',record_key);
    result := jsonb_build_object('entryId',entry,'entryNo',last_no+1,'authorName',person_name,'categoryLabel',category_label,
      'channel',chan,'recordedAt',at_now,'zone',cal.time_zone,
      'whenText',to_char(at_now AT TIME ZONE cal.time_zone,'Dy FMDD Mon, HH24:MI'));
    RETURN north_star_internal.worklog_evidence(t,e,r,actor,action,key,digest,receipt,entry,last_no+1,at_now,
      jsonb_build_object('operation','add','entryId',entry,'entryNo',last_no+1,'recordId',record_key,'kind','entry',
        'categoryId',category,'textDigest',encode(sha256(convert_to(entry::text||body,'UTF8')),'hex')),result);
  EXCEPTION
    WHEN raise_exception THEN IF SQLERRM LIKE 'workLog.%' OR SQLERRM='worker.notLinked' THEN
      IF SQLERRM IN ('workLog.evidenceMismatch','workLog.historyImmutable') THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation THEN RAISE EXCEPTION 'workLog.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.worklog_apply(uuid,bigint,text,uuid,jsonb,jsonb) FROM PUBLIC;

-- The record-page Task path: the gateway has already checked the operation's
-- permission; the writer checks it again in SQL.
CREATE FUNCTION platform.worklog_apply(r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT north_star_internal.worklog_apply(r,expected_fence,action,key,input,actor) $$;
REVOKE ALL ON FUNCTION platform.worklog_apply(uuid,bigint,text,uuid,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.worklog_apply(uuid,bigint,text,uuid,jsonb,jsonb) TO north_star_runtime;

-- The work log of one record, newest first by entry_no, in the reader's
-- companies only (W6: the record's own company among those the reader's scope
-- names, where the reader holds the log's permission), under the log's own read permission. The text is
-- formatted in each entry's stored zone, and the author's name and worker are
-- the ones frozen at write (W7). Never granted to north_star_contact (W10).
CREATE FUNCTION platform.work_log_for_record(r uuid,permission text,entity text,record uuid,companies uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; holds uuid[]; BEGIN
  IF p IS NOT NULL THEN
    holds := array(SELECT DISTINCT c FROM unnest(companies) AS c
      WHERE c IS NOT NULL AND north_star_internal.time_holds(t,e,p,c,permission,entity)); END IF;
  IF p IS NULL OR coalesce(cardinality(holds),0) = 0 THEN RAISE EXCEPTION 'workLog.readRefused'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',n.entry_id,'entryNo',n.entry_no,'kind',n.kind,
      'categoryId',n.category_id,'categoryLabel',n.category_label,'body',n.body,'authorName',n.author_name,
      'workerName',NULL::text,'workerLinked',n.worker_record_id IS NOT NULL,'channel',n.channel,
      'whenText',to_char(n.recorded_at AT TIME ZONE n.recorded_zone,'Dy FMDD Mon, HH24:MI'),
      'recordedAt',n.recorded_at,'zone',n.recorded_zone) ORDER BY n.entry_no DESC)
    FROM platform.work_log_entries n
    WHERE (n.tenant_id,n.environment_id,n.entity_id,n.record_id)=(t,e,entity,record)
      AND n.company_id=ANY(holds)),'[]'::jsonb); END $$;
REVOKE ALL ON FUNCTION platform.work_log_for_record(uuid,text,text,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.work_log_for_record(uuid,text,text,uuid,uuid[]) TO north_star_runtime;

-- The generic viewer value (amendment 14): the signed-in person's own display
-- name. The person comes from the trusted request context; no argument names anyone.
CREATE FUNCTION platform.viewer_display_name() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT display_name FROM platform.staff_accounts
   WHERE (tenant_id,environment_id,principal_id)=(north_star_internal.trusted_tenant_id(),
     north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid) $$;
REVOKE ALL ON FUNCTION platform.viewer_display_name() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.viewer_display_name() TO north_star_runtime;
