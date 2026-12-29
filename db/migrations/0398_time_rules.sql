-- TIME-RULES-1 (docs/execution/packets/TIME-RULES-1.md): what a company asks of clocked time. All of it is
-- chosen in `asks` of a type's Clock in; without it every function answers as before.
--
-- 1. Breaks. `seconds` of a revision is the time without its break, so what bills, costs and totals it needs
--    to know nothing of breaks. One trigger works it out for every writer: a pressed break and the
--    one the rule takes off are never added up, the longer counts. `break_rule`: the rule the time was
--    first ended under, which every later version of it goes by. `breaks_back`: somebody who may
--    correct time counted it again, with a reason.
-- 2. What is asked and what was said (time_entry_words) stands beside the entry, append-only: saying
--    it later makes no new version of the time, so no bill has to be drafted again for it.
-- 3. Approved hours (time_approvals). One trigger refuses every new version of an entry on an approved
--    day, whoever writes it. Taking the approval back is a row of its own, with a reason.
--
-- No right is new: approving, filling in for others and putting a break back ask the type's own
-- "Correct ... time" (0303). One function more may be called by the application's login
-- (north_star_runtime): platform.time_periods, the hours of a period, for whoever holds that right.
ALTER TABLE platform.time_entry_revisions
  DROP CONSTRAINT time_entry_revisions_cause_check, DROP CONSTRAINT time_entry_revisions_stated_check,
  DROP CONSTRAINT time_entry_revisions_check2,
  ADD COLUMN breaks jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(breaks)='array'),
  ADD COLUMN break_seconds bigint NOT NULL DEFAULT 0 CHECK (break_seconds>=0),
  ADD COLUMN break_rule jsonb CHECK (break_rule IS NULL OR (state<>'open' AND jsonb_typeof(break_rule)='object')),
  ADD COLUMN breaks_back boolean NOT NULL DEFAULT false;
ALTER TABLE platform.time_entry_revisions
  ADD CONSTRAINT time_entry_revisions_cause_check CHECK (cause IN ('clockIn','clockOut','correct','add','void','breakStart','breakEnd')),
  ADD CONSTRAINT time_entry_revisions_stated_check CHECK (
    cause IN ('correct','add','void','breakStart','breakEnd') OR (start_source='clock' AND coalesce(end_source,'clock')='clock')),
  ADD CONSTRAINT time_entry_revisions_seconds_check CHECK (
    seconds IS NULL OR (seconds>=0 AND seconds=extract(epoch FROM ended_at-started_at)::bigint-break_seconds)),
  ADD CONSTRAINT time_entry_revisions_break_check CHECK (
    (break_seconds=0 OR (state='closed' AND NOT breaks_back)) AND (cause NOT IN ('breakStart','breakEnd') OR state='open'));

-- What was asked of an entry (`value` is null) and what was said. `about`: a field of the record type,
-- $late or $over. The last row of each is what stands.
CREATE TABLE platform.time_entry_words (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, entry_id uuid NOT NULL,
  about text NOT NULL CHECK (char_length(about) BETWEEN 1 AND 180), seq integer NOT NULL CHECK (seq>=1),
  value text CHECK (value IS NULL OR char_length(value) BETWEEN 1 AND 500),
  said_by uuid NOT NULL, said_at timestamptz NOT NULL,
  request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,entry_id,about,seq),
  CHECK (value IS NOT NULL OR seq=1),
  FOREIGN KEY (tenant_id,environment_id,said_by) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id) DEFERRABLE INITIALLY DEFERRED
);
-- One person's hours of one record type in one company, from one day to another, both in it.
CREATE TABLE platform.time_approvals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, approval_id uuid NOT NULL,
  block_id text NOT NULL, entity_id text NOT NULL, company_id uuid NOT NULL, principal_id uuid NOT NULL,
  from_day date NOT NULL, to_day date NOT NULL CHECK (to_day>=from_day),
  entries integer NOT NULL CHECK (entries>=1), seconds bigint NOT NULL CHECK (seconds>=0),
  approved_by uuid NOT NULL, approved_at timestamptz NOT NULL,
  request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,approval_id),
  FOREIGN KEY (tenant_id,environment_id,principal_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,approved_by) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX time_approvals_person ON platform.time_approvals (tenant_id,environment_id,principal_id,block_id,company_id,from_day);
CREATE TABLE platform.time_approvals_back (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, approval_id uuid NOT NULL,
  taken_by uuid NOT NULL, taken_at timestamptz NOT NULL, reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
  request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,approval_id),
  FOREIGN KEY (tenant_id,environment_id,approval_id) REFERENCES platform.time_approvals,
  FOREIGN KEY (tenant_id,environment_id,taken_by) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id) DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE platform.time_entry_words ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_entry_words FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.time_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_approvals FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.time_approvals_back ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.time_approvals_back FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_time_words ON platform.time_entry_words USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_time_approvals ON platform.time_approvals USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_time_approvals_back ON platform.time_approvals_back USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.time_entry_words, platform.time_approvals, platform.time_approvals_back FROM PUBLIC;
CREATE TRIGGER time_entry_words_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.time_entry_words
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();
CREATE TRIGGER time_approvals_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.time_approvals
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();
CREATE TRIGGER time_approvals_back_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.time_approvals_back
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.time_immutable();

-- What the clock of a block asks in this release; null where the company chose nothing.
CREATE FUNCTION north_star_internal.time_asks(t uuid,e uuid,r uuid,block text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT o.value->'timeClock'->'asks' FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') o
    WHERE o.value->>'lifecycle'='active' AND o.value->'timeClock'->>'operation'='clockIn' AND o.value->'timeClock'->>'blockId'=block LIMIT 1 $$;

-- Pressed breaks up to a moment, in whole seconds.
CREATE FUNCTION north_star_internal.time_pressed_seconds(breaks jsonb,upto bigint) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(sum(greatest(0,coalesce((b->>'to')::bigint,upto)-(b->>'from')::bigint)),0)::bigint FROM jsonb_array_elements(breaks) b $$;

-- The break of a time that ran `elapsed` seconds: the pressed one or the one the rule takes off,
-- whichever is longer, never both. The same sum as breakSecondsOf in clock-asks.ts.
CREATE FUNCTION north_star_internal.time_break_seconds(rule jsonb,pressed bigint,elapsed bigint) RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT least(elapsed,greatest(pressed,CASE WHEN elapsed>(rule->>'afterSeconds')::bigint
    THEN (rule->>'offSeconds')::bigint ELSE 0 END)) $$;

-- Every new version of an entry passes here, whoever writes it: behind the person's lock, which an
-- approval of their hours takes too.
CREATE FUNCTION north_star_internal.time_entry_rules() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE was platform.time_entry_revisions; held record; s bigint; f bigint; BEGIN
  IF NEW.revision>1 THEN
    SELECT * INTO was FROM platform.time_entry_revisions v
      WHERE (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(NEW.tenant_id,NEW.environment_id,NEW.entry_id,NEW.revision-1);
    IF NEW.cause NOT IN ('breakStart','breakEnd') THEN NEW.breaks := coalesce(was.breaks,'[]'); END IF;
    NEW.breaks_back := NEW.breaks_back OR coalesce(was.breaks_back,false); END IF;
  -- Neither the day it leaves nor the day it comes to.
  SELECT a.approved_at,w.display_name INTO held FROM platform.time_approvals a
    JOIN platform.staff_accounts w ON (w.tenant_id,w.environment_id,w.principal_id)=(a.tenant_id,a.environment_id,a.approved_by)
    WHERE (a.tenant_id,a.environment_id,a.principal_id,a.block_id,a.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.principal_id,NEW.block_id,NEW.company_id)
      AND (NEW.work_day BETWEEN a.from_day AND a.to_day OR was.work_day BETWEEN a.from_day AND a.to_day)
      AND NOT EXISTS (SELECT FROM platform.time_approvals_back b WHERE (b.tenant_id,b.environment_id,b.approval_id)=(a.tenant_id,a.environment_id,a.approval_id))
    ORDER BY a.approved_at LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION 'timeClock.hoursApproved' USING DETAIL=jsonb_build_object('by',held.display_name,'at',held.approved_at)::text; END IF;
  -- The rule a time was first ended under stays with it, or that there was none: a rule that is taken
  -- off, new or stricter later changes no time that had ended, whatever is corrected on it.
  NEW.break_rule := CASE WHEN was.state='closed' THEN was.break_rule WHEN NEW.state='closed' THEN
    north_star_internal.time_asks(NEW.tenant_id,NEW.environment_id,NEW.release_id,NEW.block_id)#>'{breaks,rule}' END;
  IF NEW.state='closed' THEN
    s := extract(epoch FROM NEW.started_at)::bigint; f := extract(epoch FROM NEW.ended_at)::bigint;
    -- A break lies inside its time: one still running ends with it, and what a correction leaves outside is gone.
    SELECT coalesce(jsonb_agg(jsonb_build_object('from',x.a,'to',x.b) ORDER BY x.a),'[]') INTO NEW.breaks
      FROM (SELECT greatest((b->>'from')::bigint,s) AS a,least(coalesce((b->>'to')::bigint,f),f) AS b FROM jsonb_array_elements(NEW.breaks) b) x
      WHERE x.b>x.a;
    NEW.break_seconds := CASE WHEN NEW.breaks_back THEN 0 ELSE north_star_internal.time_break_seconds(NEW.break_rule,
      north_star_internal.time_pressed_seconds(NEW.breaks,f),f-s) END;
    NEW.seconds := f-s-NEW.break_seconds; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER time_entry_rules BEFORE INSERT ON platform.time_entry_revisions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.time_entry_rules();

-- What the clock asks of an entry, written down when it is asked: a rule that changes later neither
-- asks more of it nor less. A clock that somebody else ends owes the same as any other.
CREATE FUNCTION north_star_internal.time_entry_asked() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE asks jsonb; asked text[] := '{}'; was_state text; named timestamptz; spec jsonb; col text; planned numeric; before bigint; BEGIN
  IF NEW.cause='clockIn' THEN
    asks := north_star_internal.time_asks(NEW.tenant_id,NEW.environment_id,NEW.release_id,NEW.block_id);
    IF asks ? 'late' THEN
      SELECT ((NEW.work_day+CASE WHEN (asks#>>'{late,after}')::time<c.business_day_boundary THEN 1 ELSE 0 END)
          +(asks#>>'{late,after}')::time) AT TIME ZONE c.time_zone INTO named
        FROM platform.business_calendar_versions c WHERE (c.calendar_id,c.version)=(NEW.calendar_id,NEW.calendar_version);
      -- The first clock of that person's day there; who goes on after a break or on another job is not late.
      IF date_trunc('minute',NEW.started_at)>named AND NOT EXISTS (SELECT FROM platform.time_entry_heads h
          JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
          WHERE (h.tenant_id,h.environment_id,h.principal_id)=(NEW.tenant_id,NEW.environment_id,NEW.principal_id)
            AND h.company_id IS NOT DISTINCT FROM NEW.company_id AND h.is_day=NEW.is_day AND h.state<>'void'
            AND h.entry_id<>NEW.entry_id AND v.work_day=NEW.work_day) THEN asked := ARRAY['$late']; END IF; END IF;
  ELSIF NEW.state='closed' THEN
    SELECT v.state INTO was_state FROM platform.time_entry_revisions v
      WHERE (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(NEW.tenant_id,NEW.environment_id,NEW.entry_id,NEW.revision-1);
    IF was_state IS DISTINCT FROM 'closed' THEN
      asks := north_star_internal.time_asks(NEW.tenant_id,NEW.environment_id,NEW.release_id,NEW.block_id);
      SELECT coalesce(array_agg(f->>'fieldId'),'{}') INTO asked FROM jsonb_array_elements(coalesce(asks->'atEnd','[]')) f;
      IF asks ? 'over' THEN
        -- Two people who end theirs together are counted one after the other.
        PERFORM pg_advisory_xact_lock(hashtextextended('time-over:'||NEW.tenant_id::text||NEW.environment_id::text||NEW.record_id::text,0));
        SELECT value INTO spec FROM jsonb_array_elements(north_star_internal.booking_projection(NEW.tenant_id,NEW.environment_id,NEW.release_id,'storageTargetPayload')->'entities')
          WHERE value->>'entityId'=NEW.entity_id;
        SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'columns','[]')) WHERE value->>'canonicalFieldId'=asks#>>'{over,fieldId}';
        IF col IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
        EXECUTE format('SELECT %I::numeric FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
          col,spec->>'physicalTableName') INTO planned USING NEW.tenant_id,NEW.environment_id,NEW.record_id;
        SELECT coalesce(sum(v.seconds),0) INTO before FROM platform.time_entry_heads h
          JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
          WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(NEW.tenant_id,NEW.environment_id,NEW.entity_id,NEW.record_id)
            AND h.state='closed' AND h.entry_id<>NEW.entry_id;
        -- Asked once, of the time that passes the plan.
        IF before<=planned*3600 AND before+NEW.seconds>planned*3600 THEN asked := asked||'$over'::text; END IF; END IF; END IF; END IF;
  INSERT INTO platform.time_entry_words
    SELECT NEW.tenant_id,NEW.environment_id,NEW.entry_id,a,1,NULL,NEW.actor_principal_id,NEW.recorded_at,NEW.request_key,NEW.invocation_id
      FROM unnest(asked) a ON CONFLICT DO NOTHING;
  RETURN NULL; END $$;
CREATE TRIGGER time_entry_asked AFTER INSERT ON platform.time_entry_revisions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.time_entry_asked();

-- 0133's body, for evidence about something else than an entry too.
CREATE FUNCTION north_star_internal.time_evidence_of(
  t uuid,e uuid,r uuid,actor jsonb,action text,key uuid,input jsonb,receipt uuid,
  entry uuid,rev integer,at_time timestamptz,event_payload jsonb,result jsonb,about text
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
     about,entry,rev,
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
REVOKE ALL ON FUNCTION north_star_internal.time_evidence_of(uuid,uuid,uuid,jsonb,text,uuid,jsonb,uuid,uuid,integer,timestamptz,jsonb,jsonb,text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION north_star_internal.time_evidence(
  t uuid,e uuid,r uuid,actor jsonb,action text,key uuid,input jsonb,receipt uuid,
  entry uuid,rev integer,at_time timestamptz,event_payload jsonb,result jsonb
) RETURNS jsonb LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.time_evidence_of(t,e,r,actor,action,key,input,receipt,entry,rev,at_time,event_payload,result,
    'northstar.time:entity.entry') $$;

-- Whether this person can answer on the record of their clock: it is there, not archived, and they may
-- still open it and clock on it. Else nothing is asked of who only wants to stop.
CREATE FUNCTION north_star_internal.time_can_answer(t uuid,e uuid,person uuid,op jsonb,head platform.time_entry_heads,storage jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE spec jsonb; there boolean; BEGIN
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=head.entity_id AND value->>'lifecycle'='active';
  IF spec IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT archived_at IS NULL FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
    spec->>'physicalTableName') INTO there USING t,e,head.record_id;
  RETURN coalesce(there,false)
    AND north_star_internal.time_holds(t,e,person,head.company_id,op->>'permissionId',head.entity_id,coalesce(op->'excludedRoleKeys','[]'))
    AND north_star_internal.time_holds(t,e,person,head.company_id,op#>>'{timeClock,recordReadPermission}',head.entity_id)
    AND NOT platform.record_kept_from_roles(coalesce(head.company_id::text,'shared'),head.entity_id,head.record_id); END $$;

-- Whether who is signed in can add a picture to the record of their clock in one field now: what
-- document_publish_stage and stage_document_upload (0370, 0136) ask of an upload, asked beforehand.
-- They may add files there, the field takes a picture and has a place left, and the company's file
-- space has room for one of the largest size a camera makes (10 MB) or the field takes.
CREATE FUNCTION north_star_internal.time_picture_possible(t uuid,e uuid,head platform.time_entry_heads,field text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE scope text := coalesce(head.company_id::text,'shared'); fields jsonb := platform.document_fields(scope,head.entity_id,'upload');
  room bigint; BEGIN
  IF fields IS NULL THEN RETURN false; END IF;
  room := least(104857600-(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
        JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest) WHERE (v.tenant_id,v.environment_id)=(t,e))
      -(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.unversioned_reserve),
    41943040-(SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.retired_at IS NULL AND x.expires_at>clock_timestamp()));
  RETURN EXISTS (SELECT FROM (SELECT NULL::text AS category,'image/png' AS mime,10485760::bigint AS largest
      UNION ALL SELECT c->>'categoryId',m,least((c->>'maxBytes')::bigint,10485760)
        FROM jsonb_array_elements(fields->'categories') c,jsonb_array_elements_text(c->'contentTypes') m
        WHERE c->>'fieldId'=field AND m LIKE 'image/%') way
    CROSS JOIN LATERAL platform.document_file_policy(fields,field,way.category,way.mime,1) allowed
    WHERE allowed IS NOT NULL AND way.largest<=room
      AND (SELECT count(*)<(allowed->>'fieldLimit')::integer
          AND (way.category IS NULL OR count(*) FILTER (WHERE v.category_id=way.category)<(allowed->>'categoryLimit')::integer)
        FROM platform.document_versions v
        WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.field_id)=(t,e,scope,head.entity_id,head.record_id,field)
          AND NOT platform.document_link_off(v.tenant_id,v.environment_id,v.link_id))); END $$;

-- Whether one answer is one: a few words, a choice the field has, or a picture that one of `people`
-- added to the record in that field since the clock began and that was not taken off.
CREATE FUNCTION north_star_internal.time_answered(
  t uuid,e uuid,field jsonb,answer text,head platform.time_entry_heads,people uuid[],storage jsonb
) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE field->>'kind'
    WHEN 'text' THEN char_length(btrim(coalesce(answer,''))) BETWEEN 1 AND 500
    WHEN 'choice' THEN EXISTS (SELECT FROM jsonb_array_elements(storage->'entities') x
      CROSS JOIN LATERAL jsonb_path_query(x.value,'$.**{0 to 4} ? (@.canonicalFieldId==$f).enumOptionIds[*]',jsonb_build_object('f',field->>'fieldId')) o
      WHERE x.value->>'entityId'=head.entity_id AND o#>>'{}'=answer)
    ELSE EXISTS (SELECT FROM platform.document_versions d
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.field_id)=(t,e,head.entity_id,head.record_id,field->>'fieldId')
        AND d.actor_id=ANY(people) AND d.created_at>=head.started_at AND b.content_type LIKE 'image/%'
        AND NOT coalesce((SELECT o.taken_off FROM platform.document_link_events o
          WHERE (o.tenant_id,o.environment_id,o.link_id)=(d.tenant_id,d.environment_id,d.link_id) ORDER BY o.event_no DESC LIMIT 1),false)) END $$;

-- What holds a clock: what is asked and was not said. A picture that who clocks out cannot add holds
-- nobody; the time then says that it is to be filled in.
CREATE FUNCTION north_star_internal.time_missing(
  t uuid,e uuid,asks jsonb,answers jsonb,head platform.time_entry_heads,people uuid[],storage jsonb
) RETURNS text[] LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(f->>'fieldId'),'{}') FROM jsonb_array_elements(coalesce(asks->'atEnd','[]')) f
    WHERE CASE WHEN north_star_internal.time_answered(t,e,f,answers->>(f->>'fieldId'),head,people,storage) THEN false
      WHEN f->>'kind'='photo' THEN north_star_internal.time_picture_possible(t,e,head,f->>'fieldId') ELSE true END $$;

-- Keeps what was said. What was asked of an entry stays asked until there is an answer; nothing else is
-- taken, and what was said once is not said over. The number of answers it kept.
CREATE FUNCTION north_star_internal.time_say(
  t uuid,e uuid,asks jsonb,answers jsonb,head platform.time_entry_heads,people uuid[],speaker uuid,storage jsonb,key uuid,receipt uuid,at_now timestamptz
) RETURNS integer LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE asked record; field jsonb; answer text; kept integer := 0; BEGIN
  IF EXISTS (SELECT FROM jsonb_each(answers) a WHERE jsonb_typeof(a.value) NOT IN ('string','null') OR char_length(a.value#>>'{}')>500)
    THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
  FOR asked IN SELECT w.about,max(w.seq) AS seq FROM platform.time_entry_words w
      WHERE (w.tenant_id,w.environment_id,w.entry_id)=(t,e,head.entry_id) GROUP BY w.about HAVING count(w.value)=0 ORDER BY w.about LOOP
    answer := btrim(coalesce(answers->>asked.about,''));
    IF asked.about IN ('$late','$over') THEN CONTINUE WHEN answer='';
    ELSE
      SELECT value INTO field FROM jsonb_array_elements(coalesce(asks->'atEnd','[]')) WHERE value->>'fieldId'=asked.about;
      -- A field the company asks for no longer takes words.
      IF field IS NULL THEN field := jsonb_build_object('fieldId',asked.about,'kind','text'); END IF;
      CONTINUE WHEN NOT north_star_internal.time_answered(t,e,field,answer,head,people,storage);
      IF field->>'kind'='photo' THEN answer := 'added'; END IF; END IF;
    INSERT INTO platform.time_entry_words VALUES (t,e,head.entry_id,asked.about,asked.seq+1,answer,speaker,at_now,key,receipt);
    kept := kept+1; END LOOP;
  RETURN kept; END $$;

-- What was left open is filled in, by the person whose time it is or by who may correct it. The time
-- does not change, so an approval or a bill is not in the way.
CREATE FUNCTION north_star_internal.time_fill(
  t uuid,e uuid,r uuid,principal uuid,asks jsonb,action text,key uuid,input jsonb,actor jsonb,head platform.time_entry_heads,storage jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE receipt uuid := gen_random_uuid(); at_now timestamptz := date_trunc('second',north_star_internal.time_now()); kept integer; BEGIN
  IF head.state='void' THEN RAISE EXCEPTION 'timeClock.entryRemoved'; END IF;
  IF jsonb_typeof(input->'answers') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
  IF NOT EXISTS (SELECT FROM platform.time_entry_words w WHERE (w.tenant_id,w.environment_id,w.entry_id)=(t,e,head.entry_id)
      GROUP BY w.about HAVING count(w.value)=0) THEN RAISE EXCEPTION 'timeClock.nothingToFillIn'; END IF;
  kept := north_star_internal.time_say(t,e,asks,input->'answers',head,ARRAY[head.principal_id,principal],principal,storage,key,receipt,at_now);
  IF kept=0 THEN RAISE EXCEPTION 'timeClock.fillEmpty'; END IF;
  RETURN north_star_internal.time_evidence_of(t,e,r,actor,action,key,input,receipt,head.entry_id,
    (SELECT count(*)::integer FROM platform.time_entry_words w WHERE (w.tenant_id,w.environment_id,w.entry_id)=(t,e,head.entry_id)),at_now,
    jsonb_build_object('operation','fill','entryId',head.entry_id,'answers',kept),
    jsonb_build_object('act','fill','entryId',head.entry_id,'revision',head.revision,'state',head.state,'startedAt',head.started_at,
      'endedAt',head.ended_at,'seconds',NULL,'workDay',NULL,'personName',
      (SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,head.principal_id))),
    'northstar.time:entity.entry-words'); END $$;

-- A break begins or ends: a new version of the running clock, which runs on.
CREATE FUNCTION north_star_internal.time_break(
  t uuid,e uuid,r uuid,principal uuid,asks jsonb,action text,key uuid,input jsonb,actor jsonb,was platform.time_entry_revisions,at_now timestamptz
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE act text := input->>'act'; now_s bigint := extract(epoch FROM at_now)::bigint; last jsonb := was.breaks->-1; breaks jsonb;
  receipt uuid := gen_random_uuid(); fact platform.time_entry_revisions; BEGIN
  IF act='breakStart' THEN
    IF NOT coalesce((asks#>>'{breaks,pressed}')::boolean,false) THEN RAISE EXCEPTION 'timeClock.noBreaks'; END IF;
    IF last IS NOT NULL AND last->>'to' IS NULL THEN RAISE EXCEPTION 'timeClock.onBreak'; END IF;
    breaks := was.breaks||jsonb_build_object('from',greatest(now_s,(last->>'to')::bigint),'to',NULL);
  ELSE
    IF last IS NULL OR last->>'to' IS NOT NULL THEN RAISE EXCEPTION 'timeClock.notOnBreak'; END IF;
    breaks := jsonb_set(was.breaks,'{-1,to}',to_jsonb(greatest(now_s,(last->>'from')::bigint))); END IF;
  INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
      started_at,work_day,calendar_id,calendar_version,state,cause,start_source,actor_principal_id,recorded_at,note,release_id,request_key,invocation_id,is_day,breaks)
    VALUES (t,e,was.entry_id,was.revision+1,was.block_id,was.company_id,was.entity_id,was.record_id,was.principal_id,was.worker_entity_id,was.worker_record_id,
      was.started_at,was.work_day,was.calendar_id,was.calendar_version,'open',act,was.start_source,principal,at_now,was.note,r,key,receipt,was.is_day,breaks)
    RETURNING * INTO STRICT fact;
  UPDATE platform.time_entry_heads SET revision=fact.revision WHERE (tenant_id,environment_id,entry_id)=(t,e,fact.entry_id);
  RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
    jsonb_build_object('operation',act,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),
    jsonb_build_object('act',act,'at',at_now,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,
      'endedAt',NULL,'seconds',NULL,'workDay',fact.work_day,'personName',
      (SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,principal)))); END $$;

-- The company's period a day lies in, both ends in it. The same as timePeriodOf in clock-asks.ts.
CREATE FUNCTION north_star_internal.time_period_from(rule jsonb,day date) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE rule->>'every' WHEN 'month' THEN
      (date_trunc('month',day::timestamp)-CASE WHEN extract(day FROM day)<extract(day FROM (rule->>'from')::date) THEN interval '1 month' ELSE interval '0' END)::date
        +(extract(day FROM (rule->>'from')::date)::integer-1)
    ELSE day-(((day-(rule->>'from')::date)%n.days+n.days)%n.days) END FROM (SELECT CASE rule->>'every' WHEN 'week' THEN 7 ELSE 14 END AS days) n $$;
CREATE FUNCTION north_star_internal.time_period_to(rule jsonb,begins date) RETURNS date
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE rule->>'every' WHEN 'month' THEN (begins::timestamp+interval '1 month')::date-1 WHEN 'week' THEN begins+6 ELSE begins+13 END $$;

-- The hours of each person on one record type in one company in some days.
CREATE FUNCTION north_star_internal.time_hours_of(t uuid,e uuid,block text,company uuid,begins date,ends date)
RETURNS TABLE(person uuid,entries integer,seconds bigint,running integer) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT h.principal_id,(count(*) FILTER (WHERE h.state='closed'))::integer,coalesce(sum(v.seconds),0)::bigint,(count(*) FILTER (WHERE h.state='open'))::integer
    FROM platform.time_entry_heads h JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    WHERE (h.tenant_id,h.environment_id,h.block_id,h.company_id)=(t,e,block,company) AND h.state<>'void' AND v.work_day BETWEEN begins AND ends
    GROUP BY h.principal_id $$;

-- Whether who is signed in sees only their own records of a type in a company (READ-SCOPE-1). The hours
-- of a period are everybody's, so they neither read nor approve them, whatever way they come.
CREATE FUNCTION north_star_internal.time_only_own(t uuid,e uuid,entity text,company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(reads) v WHERE v->>'entityId'=entity AND jsonb_typeof(v->'own')='object')
      THEN platform.only_own_records(reads,platform.roles_that_read(platform.document_app(t,e),entity,company::text),entity) ELSE false END
    FROM (SELECT platform.live_role_reads() AS reads) live $$;

-- The acts of who may correct time that change no instant. Called by time_correct after it asked the
-- release, the record, its company, the rights and the receipt.
CREATE FUNCTION north_star_internal.time_rule_act(
  t uuid,e uuid,r uuid,principal uuid,binding jsonb,action text,key uuid,input jsonb,actor jsonb,record_key uuid,company uuid,storage jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE act text := input->>'act'; block text := binding->>'blockId'; asks jsonb := north_star_internal.time_asks(t,e,r,binding->>'blockId');
  at_now timestamptz := date_trunc('second',north_star_internal.time_now()); receipt uuid := gen_random_uuid(); head platform.time_entry_heads;
  was platform.time_entry_revisions; fact platform.time_entry_revisions; closed_day date; one platform.time_approvals; asked record; found_hours record;
  begins date; ends date; today date; people uuid[]; ids uuid[] := '{}'; id uuid; there jsonb; BEGIN
  IF act IN ('approve','takeBack') AND north_star_internal.time_only_own(t,e,binding->>'entityId',company)
    THEN RAISE EXCEPTION 'timeClock.notYourHours'; END IF;
  IF act IN ('breakBack','fill') THEN
    SELECT * INTO head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid)
      AND (block_id,entity_id,record_id)=(block,binding->>'entityId',record_key) AND company_id=company;
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF;
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,head.principal_id) FOR UPDATE;
    SELECT * INTO STRICT head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,head.entry_id);
    IF act='fill' THEN RETURN north_star_internal.time_fill(t,e,r,principal,asks,action,key,input,actor,head,storage); END IF;
    IF head.state='void' THEN RAISE EXCEPTION 'timeClock.entryRemoved'; END IF;
    IF head.revision<>(input->>'entryRevision')::integer THEN RAISE EXCEPTION 'timeClock.entryChanged'; END IF;
    IF head.state='open' THEN RAISE EXCEPTION 'timeClock.stillRunning'; END IF;
    SELECT * INTO STRICT was FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,head.entry_id,head.revision);
    IF was.break_seconds=0 THEN RAISE EXCEPTION 'timeClock.noBreakTaken'; END IF;
    SELECT closed_through INTO closed_day FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,company) FOR SHARE;
    IF was.work_day<=closed_day THEN RAISE EXCEPTION 'timeClock.booksClosed'; END IF;
    -- A correction like any other to whatever bills it: the same times, and more of them counts.
    INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
        started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
        note,release_id,request_key,invocation_id,is_day,reason,breaks_back)
      VALUES (t,e,was.entry_id,was.revision+1,was.block_id,was.company_id,was.entity_id,was.record_id,was.principal_id,was.worker_entity_id,was.worker_record_id,
        was.started_at,was.ended_at,was.seconds,was.work_day,was.calendar_id,was.calendar_version,'closed','correct',was.start_source,was.end_source,
        principal,at_now,was.note,r,key,receipt,was.is_day,btrim(input->>'reason'),true) RETURNING * INTO STRICT fact;
    UPDATE platform.time_entry_heads SET revision=fact.revision WHERE (tenant_id,environment_id,entry_id)=(t,e,fact.entry_id);
    RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
      jsonb_build_object('operation',act,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),
      jsonb_build_object('act',act,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,'endedAt',fact.ended_at,
        'seconds',fact.seconds,'workDay',fact.work_day,'personName',
        (SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,fact.principal_id)))); END IF;
  IF act='takeBack' THEN
    SELECT * INTO one FROM platform.time_approvals a WHERE (a.tenant_id,a.environment_id,a.approval_id)=(t,e,(input->>'approvalId')::uuid)
      AND (a.block_id,a.company_id)=(block,company);
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF;
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,one.principal_id) FOR UPDATE;
    IF EXISTS (SELECT FROM platform.time_approvals_back b WHERE (b.tenant_id,b.environment_id,b.approval_id)=(t,e,one.approval_id))
      THEN RAISE EXCEPTION 'timeClock.approvalGone'; END IF;
    INSERT INTO platform.time_approvals_back VALUES (t,e,one.approval_id,principal,at_now,btrim(input->>'reason'),key,receipt);
    ids := ARRAY[one.approval_id];
  ELSE
    IF NOT asks ? 'approve' THEN RAISE EXCEPTION 'timeClock.noApproval'; END IF;
    IF NOT pg_input_is_valid(coalesce(input->>'from',''),'date') OR NOT pg_input_is_valid(coalesce(input->>'to',''),'date')
      OR jsonb_typeof(input->'people') IS DISTINCT FROM 'array' OR jsonb_array_length(input->'people') NOT BETWEEN 1 AND 500
      THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
    begins := (input->>'from')::date; ends := (input->>'to')::date;
    IF north_star_internal.time_period_from(asks->'approve',begins)<>begins OR north_star_internal.time_period_to(asks->'approve',begins)<>ends
      THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
    SELECT north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,at_now) INTO today
      FROM north_star_internal.business_calendar_at(t,e,company,at_now) c;
    IF today IS NULL THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
    IF ends>=today THEN RAISE EXCEPTION 'timeClock.periodRuns'; END IF;
    SELECT array_agg(DISTINCT (p->>'principalId')::uuid) INTO people FROM jsonb_array_elements(input->'people') p;
    IF cardinality(people)<>jsonb_array_length(input->'people') THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
    -- One order for all: whoever writes an entry of one of them waits, or was there first and is counted.
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id)=(t,e) AND principal_id=ANY(people) ORDER BY principal_id FOR UPDATE;
    SELECT jsonb_build_object('name',w.display_name,'from',a.from_day,'to',a.to_day) INTO there FROM platform.time_approvals a
      JOIN platform.staff_accounts w ON (w.tenant_id,w.environment_id,w.principal_id)=(a.tenant_id,a.environment_id,a.principal_id)
      WHERE (a.tenant_id,a.environment_id,a.block_id,a.company_id)=(t,e,block,company)
        AND a.principal_id=ANY(people) AND a.from_day<=ends AND a.to_day>=begins
        AND NOT EXISTS (SELECT FROM platform.time_approvals_back b WHERE (b.tenant_id,b.environment_id,b.approval_id)=(t,e,a.approval_id))
      ORDER BY a.from_day,w.display_name LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'timeClock.alreadyApproved' USING DETAIL=there::text; END IF;
    FOR asked IN SELECT (p->>'principalId')::uuid AS person,(p->>'entries')::integer AS entries,(p->>'seconds')::bigint AS seconds
        FROM jsonb_array_elements(input->'people') p ORDER BY 1 LOOP
      SELECT * INTO found_hours FROM north_star_internal.time_hours_of(t,e,block,company,begins,ends) x WHERE x.person=asked.person;
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.hoursChanged'; END IF;
      IF found_hours.running>0 THEN RAISE EXCEPTION 'timeClock.clockRuns'; END IF;
      IF (found_hours.entries,found_hours.seconds) IS DISTINCT FROM (asked.entries,asked.seconds) THEN RAISE EXCEPTION 'timeClock.hoursChanged'; END IF;
      id := gen_random_uuid(); ids := ids||id;
      INSERT INTO platform.time_approvals VALUES (t,e,id,block,binding->>'entityId',company,asked.person,begins,ends,asked.entries,asked.seconds,
        principal,at_now,key,receipt); END LOOP; END IF;
  RETURN north_star_internal.time_evidence_of(t,e,r,actor,action,key,input,receipt,ids[1],CASE act WHEN 'approve' THEN 1 ELSE 2 END,at_now,
    jsonb_build_object('operation',act,'approvals',to_jsonb(ids)),jsonb_build_object('act',act,'approvals',to_jsonb(ids),'at',at_now),
    'northstar.time:entity.approved-period'); END $$;

-- For whoever may correct time there: the periods in which an approval stands, every one of them; and of
-- the days that are asked for the hours of each person, every approval that stands, and those taken
-- back, the last 200 and how many there are. No rate and no cost. The right is the release's own.
CREATE FUNCTION platform.time_periods(r uuid,entity text,company uuid,begins date,ends date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; op jsonb; block text; BEGIN
  SELECT o.value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') o
    WHERE o.value->>'lifecycle'='active' AND o.value->'timeClock'->>'operation'='correct' AND o.value->'timeClock'->>'entityId'=entity;
  IF p IS NULL OR op IS NULL OR company IS NULL
    OR NOT north_star_internal.time_holds(t,e,p,company,op->>'permissionId',entity,coalesce(op->'excludedRoleKeys','[]'))
    OR NOT north_star_internal.time_holds(t,e,p,company,op#>>'{timeClock,timeReadPermission}',entity)
    OR north_star_internal.time_only_own(t,e,entity,company) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  block := op#>>'{timeClock,blockId}';
  RETURN jsonb_build_object(
    'today',(SELECT north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,north_star_internal.time_now())
      FROM north_star_internal.business_calendar_at(t,e,company,north_star_internal.time_now()) c),
    'zone',(SELECT c.time_zone FROM north_star_internal.business_calendar_at(t,e,company,north_star_internal.time_now()) c),
    'people',coalesce((SELECT jsonb_agg(jsonb_build_object('principalId',x.person,'name',a.display_name,'entries',x.entries,'seconds',x.seconds,'running',x.running,
        'record',(SELECT h.record_id FROM platform.time_entry_heads h JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
          WHERE (h.tenant_id,h.environment_id,h.block_id,h.company_id,h.principal_id)=(t,e,block,company,x.person) AND h.state<>'void'
            AND v.work_day BETWEEN begins AND ends ORDER BY h.started_at,h.entry_id LIMIT 1),
        'toFillIn',(SELECT count(DISTINCT w.entry_id) FROM platform.time_entry_heads h JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
          JOIN platform.time_entry_words w USING (tenant_id,environment_id,entry_id)
          WHERE (h.tenant_id,h.environment_id,h.block_id,h.company_id,h.principal_id)=(t,e,block,company,x.person) AND h.state='closed'
            AND v.work_day BETWEEN begins AND ends AND w.value IS NULL AND NOT EXISTS (SELECT FROM platform.time_entry_words s
              WHERE (s.tenant_id,s.environment_id,s.entry_id,s.about)=(w.tenant_id,w.environment_id,w.entry_id,w.about) AND s.value IS NOT NULL)))
        ORDER BY a.display_name,x.person)
      FROM north_star_internal.time_hours_of(t,e,block,company,begins,ends) x
      JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(t,e,x.person)),'[]'),
    'standing',coalesce((SELECT jsonb_agg(jsonb_build_object('from',x.from_day,'to',x.to_day,'people',x.people) ORDER BY x.from_day DESC,x.to_day DESC)
      FROM (SELECT o.from_day,o.to_day,count(*) AS people FROM platform.time_approvals o
        WHERE (o.tenant_id,o.environment_id,o.block_id,o.company_id)=(t,e,block,company)
          AND NOT EXISTS (SELECT FROM platform.time_approvals_back b WHERE (b.tenant_id,b.environment_id,b.approval_id)=(t,e,o.approval_id))
        GROUP BY o.from_day,o.to_day) x),'[]'),
    'takenBack',(SELECT count(*) FROM platform.time_approvals o JOIN platform.time_approvals_back b USING (tenant_id,environment_id,approval_id)
      WHERE (o.tenant_id,o.environment_id,o.block_id,o.company_id)=(t,e,block,company) AND o.from_day<=ends AND o.to_day>=begins),
    'approvals',coalesce((SELECT jsonb_agg(z.told ORDER BY z.back,z.at DESC,z.name) FROM (SELECT b.approval_id IS NOT NULL AS back,o.approved_at AS at,a.display_name AS name,
        row_number() OVER (PARTITION BY b.approval_id IS NOT NULL ORDER BY o.approved_at DESC,o.approval_id) AS place,
        jsonb_build_object('approvalId',o.approval_id,'principalId',o.principal_id,'name',a.display_name,'from',o.from_day,'to',o.to_day,
          'entries',o.entries,'seconds',o.seconds,'by',w.display_name,'at',o.approved_at,
          'record',(SELECT h.record_id FROM platform.time_entry_heads h JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
            WHERE (h.tenant_id,h.environment_id,h.block_id,h.company_id,h.principal_id)=(t,e,block,company,o.principal_id) AND h.state<>'void'
              AND v.work_day BETWEEN o.from_day AND o.to_day ORDER BY h.started_at,h.entry_id LIMIT 1))
        ||CASE WHEN b.approval_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('backBy',y.display_name,'backAt',b.taken_at,'reason',b.reason) END AS told
      FROM platform.time_approvals o
      JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(o.tenant_id,o.environment_id,o.principal_id)
      JOIN platform.staff_accounts w ON (w.tenant_id,w.environment_id,w.principal_id)=(o.tenant_id,o.environment_id,o.approved_by)
      LEFT JOIN platform.time_approvals_back b ON (b.tenant_id,b.environment_id,b.approval_id)=(o.tenant_id,o.environment_id,o.approval_id)
      LEFT JOIN platform.staff_accounts y ON (y.tenant_id,y.environment_id,y.principal_id)=(b.tenant_id,b.environment_id,b.taken_by)
      WHERE (o.tenant_id,o.environment_id,o.block_id,o.company_id)=(t,e,block,company) AND o.from_day<=ends AND o.to_day>=begins) z
      WHERE NOT z.back OR z.place<=200),'[]')); END $$;
REVOKE ALL ON FUNCTION platform.time_periods(uuid,text,uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_periods(uuid,text,uuid,date,date) TO north_star_runtime;

-- What an entry has to tell beside its times: its break, what was asked and said, who approved it.
CREATE FUNCTION north_star_internal.time_told(v platform.time_entry_revisions,at_now timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'breakSeconds',nullif(CASE WHEN v.state='open' THEN north_star_internal.time_pressed_seconds(v.breaks,extract(epoch FROM at_now)::bigint) ELSE v.break_seconds END,0),
    'breaks',CASE WHEN v.breaks<>'[]' THEN (SELECT jsonb_agg(jsonb_build_object('from',(b->>'from')::bigint,'to',(b->>'to')::bigint)) FROM jsonb_array_elements(v.breaks) b) END,
    'onBreakSince',CASE WHEN v.state='open' AND v.breaks->-1->>'to' IS NULL THEN to_timestamp((v.breaks->-1->>'from')::bigint) END,
    'breakRule',v.break_rule,'breakBack',CASE WHEN v.breaks_back THEN true END,
    'said',(SELECT jsonb_object_agg(w.about,w.value) FROM (SELECT DISTINCT ON (x.about) x.about,x.value FROM platform.time_entry_words x
      WHERE (x.tenant_id,x.environment_id,x.entry_id)=(v.tenant_id,v.environment_id,v.entry_id) ORDER BY x.about,x.seq DESC) w WHERE w.value IS NOT NULL),
    'owed',(SELECT jsonb_agg(w.about ORDER BY w.about) FROM (SELECT x.about FROM platform.time_entry_words x
      WHERE (x.tenant_id,x.environment_id,x.entry_id)=(v.tenant_id,v.environment_id,v.entry_id) GROUP BY x.about HAVING count(x.value)=0) w),
    'approved',(SELECT jsonb_build_object('by',w.display_name,'at',a.approved_at) FROM platform.time_approvals a
      JOIN platform.staff_accounts w ON (w.tenant_id,w.environment_id,w.principal_id)=(a.tenant_id,a.environment_id,a.approved_by)
      WHERE (a.tenant_id,a.environment_id,a.principal_id,a.block_id,a.company_id)=(v.tenant_id,v.environment_id,v.principal_id,v.block_id,v.company_id)
        AND v.work_day BETWEEN a.from_day AND a.to_day AND NOT EXISTS (SELECT FROM platform.time_approvals_back b
          WHERE (b.tenant_id,b.environment_id,b.approval_id)=(a.tenant_id,a.environment_id,a.approval_id)) LIMIT 1))) $$;
REVOKE ALL ON FUNCTION north_star_internal.time_asks(uuid,uuid,uuid,text),north_star_internal.time_pressed_seconds(jsonb,bigint),
  north_star_internal.time_break_seconds(jsonb,bigint,bigint),north_star_internal.time_entry_rules(),north_star_internal.time_entry_asked(),
  north_star_internal.time_can_answer(uuid,uuid,uuid,jsonb,platform.time_entry_heads,jsonb),
  north_star_internal.time_answered(uuid,uuid,jsonb,text,platform.time_entry_heads,uuid[],jsonb),
  north_star_internal.time_missing(uuid,uuid,jsonb,jsonb,platform.time_entry_heads,uuid[],jsonb),
  north_star_internal.time_picture_possible(uuid,uuid,platform.time_entry_heads,text),
  north_star_internal.time_only_own(uuid,uuid,text,uuid),
  north_star_internal.time_say(uuid,uuid,jsonb,jsonb,platform.time_entry_heads,uuid[],uuid,jsonb,uuid,uuid,timestamptz),
  north_star_internal.time_fill(uuid,uuid,uuid,uuid,jsonb,text,uuid,jsonb,jsonb,platform.time_entry_heads,jsonb),
  north_star_internal.time_break(uuid,uuid,uuid,uuid,jsonb,text,uuid,jsonb,jsonb,platform.time_entry_revisions,timestamptz),
  north_star_internal.time_period_from(jsonb,date),north_star_internal.time_period_to(jsonb,date),
  north_star_internal.time_hours_of(uuid,uuid,text,uuid,date,date),
  north_star_internal.time_rule_act(uuid,uuid,uuid,uuid,jsonb,text,uuid,jsonb,jsonb,uuid,uuid,jsonb),
  north_star_internal.time_told(platform.time_entry_revisions,timestamptz) FROM PUBLIC;

-- 0359's bodies whole, with the blocks marked TIME-RULES-1. CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.time_correct(
  t uuid,e uuid,r uuid,principal uuid,op jsonb,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  binding jsonb := op->'timeClock'; act text := input->>'act'; allowed text[]; storage jsonb; spec jsonb;
  record_key uuid; company uuid; archived timestamptz; present boolean; prior platform.time_receipts;
  head platform.time_entry_heads; was platform.time_entry_revisions; fact platform.time_entry_revisions;
  subject uuid; worker_entity text; worker_record uuid; cal record; zone text; at_now timestamptz; begins timestamptz; ends timestamptz;
  day date; closed_day date; person_name text; receipt uuid := gen_random_uuid(); other platform.time_entry_heads; result jsonb;
  is_day boolean := coalesce((binding->>'day')::boolean,false); at_day platform.time_entry_heads; BEGIN
  -- A person's own yes on the page: an assistant may point out an entry, never write one.
  IF actor->>'channel'='AGENT' THEN RAISE EXCEPTION 'timeClock.humanOnly'; END IF;
  allowed := CASE act WHEN 'correct' THEN ARRAY['recordId','act','reason','entryId','entryRevision','startedAt','endedAt']
    WHEN 'add' THEN ARRAY['recordId','act','reason','workerRecordId','startedAt','endedAt']
    WHEN 'remove' THEN ARRAY['recordId','act','reason','entryId','entryRevision']
    -- TIME-RULES-1: the same right puts a break back, fills in and approves.
    WHEN 'breakBack' THEN ARRAY['recordId','act','reason','entryId','entryRevision']
    WHEN 'fill' THEN ARRAY['recordId','act','entryId','entryRevision','answers']
    WHEN 'approve' THEN ARRAY['recordId','act','from','to','people']
    WHEN 'takeBack' THEN ARRAY['recordId','act','reason','approvalId'] END;
  IF allowed IS NULL OR EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
    OR jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string'
    OR (act NOT IN ('add','approve','takeBack') AND (jsonb_typeof(input->'entryId') IS DISTINCT FROM 'string'
      OR coalesce(input->>'entryRevision','') !~ '^[1-9][0-9]{0,8}$'))
    OR (act='add' AND jsonb_typeof(input->'workerRecordId') IS DISTINCT FROM 'string')
    THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
  IF act NOT IN ('fill','approve') AND (jsonb_typeof(input->'reason') IS DISTINCT FROM 'string' OR char_length(btrim(input->>'reason')) NOT BETWEEN 1 AND 200)
    THEN RAISE EXCEPTION 'timeClock.reasonRequired'; END IF;
  record_key := (input->>'recordId')::uuid;
  PERFORM pg_advisory_xact_lock(hashtextextended('time:'||t::text||e::text||key::text,0));
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
  IF spec IS NULL OR NOT spec ? 'legalEntity' OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$'
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  EXECUTE format('SELECT legal_entity_id,archived_at,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
    spec->>'physicalTableName') INTO company,archived,present USING t,e,record_key;
  IF present IS DISTINCT FROM true OR company IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
    THEN RAISE EXCEPTION 'timeClock.stalePolicy'; END IF;
  IF NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
    OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'timeReadPermission',binding->>'entityId')
    OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId')
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  SELECT * INTO prior FROM platform.time_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior.actor_id,prior.operation_id,prior.input,prior.release_id) IS DISTINCT FROM (principal,action,input,r)
      THEN RAISE EXCEPTION 'timeClock.requestKeyConflict'; END IF;
    RETURN prior.result; END IF;
  IF act IN ('breakBack','fill','approve','takeBack') THEN
    RETURN north_star_internal.time_rule_act(t,e,r,principal,binding,action,key,input,actor,record_key,company,storage); END IF;
  IF act='add' AND archived IS NOT NULL THEN RAISE EXCEPTION 'timeClock.recordArchived'; END IF;
  at_now := date_trunc('second',north_star_internal.time_now());
  SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
  IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
  zone := cal.time_zone;
  IF act='add' THEN
    begins := north_star_internal.time_stated(input->>'startedAt',zone,NULL);
    -- The person is whose sign-in was linked to that worker when the time began.
    SELECT l.principal_id,l.entity_id,l.record_id INTO subject,worker_entity,worker_record FROM platform.staff_record_links l
      WHERE (l.tenant_id,l.environment_id,l.record_id)=(t,e,(input->>'workerRecordId')::uuid)
        AND l.linked_at<=begins AND (l.unlinked_at IS NULL OR l.unlinked_at>begins) ORDER BY l.link_id DESC LIMIT 1 FOR SHARE;
    IF NOT FOUND OR north_star_internal.staff_record_target(t,e,worker_record,false) IS DISTINCT FROM worker_entity
      THEN RAISE EXCEPTION 'worker.notLinkedAt'; END IF;
  ELSE
    -- Discovery only; read again under the person's lock.
    SELECT principal_id INTO subject FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid)
      AND (block_id,entity_id,record_id)=(binding->>'blockId',binding->>'entityId',record_key) AND company_id=company;
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF; END IF;
  INSERT INTO platform.time_clock_people VALUES (t,e,subject) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,subject) FOR UPDATE;
  IF act<>'add' THEN
    SELECT * INTO STRICT head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
    IF head.state='void' THEN RAISE EXCEPTION 'timeClock.entryRemoved'; END IF;
    IF head.revision<>(input->>'entryRevision')::integer THEN RAISE EXCEPTION 'timeClock.entryChanged'; END IF;
    SELECT * INTO STRICT was FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,head.entry_id,head.revision);
    worker_entity := was.worker_entity_id; worker_record := was.worker_record_id;
    -- The page showed the entry's own wall clock, whatever zone the company has moved to since.
    SELECT v.time_zone INTO STRICT zone FROM platform.business_calendar_versions v
      WHERE (v.calendar_id,v.version)=(was.calendar_id,was.calendar_version); END IF;
  IF act='remove' THEN
    IF head.state='open' THEN RAISE EXCEPTION 'timeClock.stillRunning'; END IF;
    begins := was.started_at; ends := was.started_at; day := was.work_day;
    -- CLOCKS-1: a day that jobs were done in is not taken away from under them.
    IF is_day AND north_star_internal.time_day_operation(t,e,r,'clockIn') IS NOT NULL
      AND EXISTS (SELECT FROM platform.time_entry_heads j WHERE (j.tenant_id,j.environment_id,j.principal_id)=(t,e,subject)
        AND NOT j.is_day AND j.state<>'void' AND j.started_at<was.ended_at AND coalesce(j.ended_at,'infinity')>was.started_at)
      THEN RAISE EXCEPTION 'timeClock.dayHasJobs'; END IF;
  ELSE
    begins := coalesce(begins,north_star_internal.time_stated(input->>'startedAt',zone,was.started_at));
    ends := north_star_internal.time_stated(input->>'endedAt',zone,was.ended_at);
    IF ends<=begins THEN RAISE EXCEPTION 'timeClock.statedTimeBackwards'; END IF;
    IF ends>north_star_internal.time_now() THEN RAISE EXCEPTION 'timeClock.statedTimeAhead'; END IF;
    IF act='correct' AND (begins,ends) IS NOT DISTINCT FROM (was.started_at,was.ended_at) THEN RAISE EXCEPTION 'timeClock.nothingChanged'; END IF;
    -- Another entry of the same person, a running clock too; a day meets only a day.
    IF EXISTS (SELECT FROM platform.time_entry_heads o WHERE (o.tenant_id,o.environment_id,o.principal_id)=(t,e,subject)
        AND o.state<>'void' AND o.is_day=coalesce((binding->>'day')::boolean,false) AND o.entry_id IS DISTINCT FROM head.entry_id
        AND o.started_at<ends AND coalesce(o.ended_at,'infinity')>begins)
      THEN RAISE EXCEPTION 'timeClock.overlapsOtherEntry'; END IF;
    -- CLOCKS-1: the time on a job stays inside the day of that person.
    IF north_star_internal.time_day_operation(t,e,r,'clockIn') IS NOT NULL THEN
      IF is_day AND EXISTS (SELECT FROM platform.time_entry_heads j WHERE (j.tenant_id,j.environment_id,j.principal_id)=(t,e,subject)
          AND NOT j.is_day AND j.state<>'void'
          AND (j.started_at<ends AND coalesce(j.ended_at,'infinity')>begins
            OR act='correct' AND j.started_at<coalesce(was.ended_at,'infinity') AND coalesce(j.ended_at,'infinity')>was.started_at)
          AND (j.started_at<begins OR coalesce(j.ended_at,'infinity')>ends))
        THEN RAISE EXCEPTION 'timeClock.dayHasJobs'; END IF;
      IF NOT is_day THEN
        at_day := north_star_internal.time_day_around(t,e,subject,was.started_at,begins,ends,
          (SELECT north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,begins)
             FROM north_star_internal.business_calendar_at(t,e,company,begins) c));
        IF at_day.entry_id IS NOT NULL THEN
          PERFORM north_star_internal.time_move_day(t,e,r,principal,at_day,head.entry_id,was.started_at,was.ended_at,begins,ends,
            key,input,actor,storage,at_now); END IF; END IF; END IF;
    IF begins IS DISTINCT FROM was.started_at THEN
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,begins);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,begins);
      -- The worker the person was at the new start, when that was another one.
      IF act='correct' THEN
        SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_record_links l
          WHERE (l.tenant_id,l.environment_id,l.principal_id)=(t,e,subject) AND l.linked_at<=begins
            AND (l.unlinked_at IS NULL OR l.unlinked_at>begins) ORDER BY l.link_id DESC LIMIT 1 FOR SHARE;
        IF NOT FOUND THEN worker_entity := was.worker_entity_id; worker_record := was.worker_record_id; END IF; END IF;
    ELSE day := was.work_day; cal.calendar_id := was.calendar_id; cal.version := was.calendar_version; END IF; END IF;
  -- The cost of a closed month stays: neither the day it leaves nor the day it comes to.
  SELECT closed_through INTO closed_day FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,company) FOR SHARE;
  IF day<=closed_day OR was.work_day<=closed_day THEN RAISE EXCEPTION 'timeClock.booksClosed'; END IF;
  INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,
      worker_entity_id,worker_record_id,started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,
      actor_principal_id,recorded_at,note,release_id,request_key,invocation_id,is_day,reason)
    VALUES (t,e,coalesce(head.entry_id,gen_random_uuid()),coalesce(head.revision,0)+1,binding->>'blockId',company,binding->>'entityId',record_key,subject,
      worker_entity,worker_record,begins,ends,extract(epoch FROM ends-begins)::bigint,day,
      CASE act WHEN 'remove' THEN was.calendar_id ELSE cal.calendar_id END,CASE act WHEN 'remove' THEN was.calendar_version ELSE cal.version END,
      CASE act WHEN 'remove' THEN 'void' ELSE 'closed' END,CASE act WHEN 'remove' THEN 'void' ELSE act END,
      CASE WHEN begins=was.started_at THEN was.start_source ELSE 'stated' END,CASE WHEN ends=was.ended_at THEN was.end_source ELSE 'stated' END,
      principal,at_now,was.note,r,key,receipt,coalesce((binding->>'day')::boolean,false),btrim(input->>'reason'))
    RETURNING * INTO STRICT fact;
  IF act='add' THEN
    INSERT INTO platform.time_entry_heads VALUES (t,e,fact.entry_id,1,'closed',subject,fact.block_id,fact.entity_id,record_key,company,begins,ends,fact.is_day);
  ELSE
    UPDATE platform.time_entry_heads SET revision=fact.revision,state=fact.state,started_at=begins,ended_at=ends
      WHERE (tenant_id,environment_id,entry_id)=(t,e,fact.entry_id); END IF;
  -- HAPPENED-1: a running clock that this ends has been clocked out, once.
  IF head.state='open' THEN PERFORM north_star_internal.time_emit_clock_fact(fact,storage); END IF;
  SELECT display_name INTO person_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,subject);
  result := jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,
    'endedAt',fact.ended_at,'seconds',fact.seconds,'workDay',fact.work_day,'personName',person_name);
  RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
    jsonb_build_object('operation',act,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),result); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.time_apply(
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
  fact platform.time_entry_revisions; result jsonb; link jsonb; owner uuid; day_clock boolean;
  day_op jsonb; job platform.time_entry_heads;
  asks jsonb; act text; missing text[]; said text; BEGIN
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
    -- CLOCK-FIX-1: a person named for it puts recorded time right.
    IF command='correct' AND NOT own AND op->>'confirmation'='none' THEN
      RETURN north_star_internal.time_correct(t,e,r,principal,op,action,key,input,actor); END IF;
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
    -- CLOCKS-1: the day that starts with the clock on a job names that clock, never an instant; and
    -- who ends the day says yes to ending the clock on a job too.
    IF binding ? 'startsWithJob' THEN allowed := allowed||'withJob'::text; END IF;
    IF binding ? 'jobAtEnd' THEN allowed := allowed||'jobToo'::text; END IF;
    -- TIME-RULES-1: answers and breaks, only where the company asks for them.
    asks := north_star_internal.time_asks(t,e,r,binding->>'blockId'); act := input->>'act';
    IF asks IS NOT NULL AND command='clockOut' AND NOT own THEN allowed := allowed||ARRAY['answers','act']; END IF;
    -- Who is on a break can always end it, also where breaks were taken off meanwhile.
    IF command='clockOut' AND act='breakEnd' THEN allowed := allowed||'act'::text; END IF;
    IF (input ? 'answers' AND jsonb_typeof(input->'answers') IS DISTINCT FROM 'object')
      OR (input ? 'act' AND (act IS NULL OR act NOT IN ('breakStart','breakEnd','fill')))
      THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
      OR (NOT own AND jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string')
      OR (input ? 'withJob' AND jsonb_typeof(input->'withJob') IS DISTINCT FROM 'string')
      OR (input ? 'jobToo' AND jsonb_typeof(input->'jobToo') IS DISTINCT FROM 'boolean')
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
      IF present IS DISTINCT FROM true THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
      -- BATCH-263: of a line its record too, in the same mode, and after the line (ADR-0094
      -- point 9). Closing that record then comes before this clock or after it, never beside it.
      SELECT value INTO link FROM jsonb_array_elements(coalesce(storage->'relations','[]'))
        WHERE value->>'sourceEntityId'=binding->>'entityId' AND value->>'ownership'='parentScopedChild';
      IF link IS NOT NULL THEN
        EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
          link#>>'{relationColumn,physicalName}',spec->>'physicalTableName') INTO owner USING t,e,record_key;
        SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=link->>'targetEntityId';
        EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
          spec->>'physicalTableName') USING t,e,owner; END IF; END IF;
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
    -- CLOCK-FIX-1: a clock starts only at the stages the owner chose. Read here, under the
    -- locks taken above, so a move of the record comes before this clock or after it.
    IF command='clockIn' AND NOT north_star_internal.time_stage_allows(t,e,storage,binding,link,record_key,owner)
      THEN RAISE EXCEPTION 'timeClock.stageNotAllowed'; END IF;
    IF command='clockIn' THEN
      -- The person is the session principal; the worker is the one linked now (C7).
      SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_linked_record() l;
      IF worker_record IS NULL THEN RAISE EXCEPTION 'worker.notLinked'; END IF; END IF;
    -- One lock per person, across every record and company (C2).
    INSERT INTO platform.time_clock_people VALUES (t,e,principal) ON CONFLICT DO NOTHING;
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) FOR UPDATE;
    day_clock := coalesce((binding->>'day')::boolean,false);
    IF command='clockIn' THEN
      SELECT * INTO other FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND entity_id=binding->>'entityId' AND record_id=record_key LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere','entryId',other.entry_id,'startedAt',other.started_at); END IF;
      SELECT * INTO other FROM platform.time_entry_heads
        -- CLOCK-FIX-1: a day and a job run side by side; two days or two jobs never.
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND is_day=day_clock ORDER BY started_at LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedIn','entryId',other.entry_id,
        'entityId',other.entity_id,'recordId',other.record_id,'startedAt',other.started_at); END IF;
      -- CLOCKS-1: where the day starts with the first job, a day left running past the owner's own
      -- length is asked about first: this job would else belong to the day before.
      day_op := north_star_internal.time_day_operation(t,e,r,'clockIn');
      IF day_op IS NOT NULL AND NOT day_clock THEN
        SELECT * INTO other FROM platform.time_entry_heads
          WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND is_day
            AND north_star_internal.time_now()-started_at>make_interval(hours=>(rules->>'flagOpenAfterHours')::integer) LIMIT 1;
        IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.dayLeftOpen','entryId',other.entry_id,
          'entityId',other.entity_id,'recordId',other.record_id,'startedAt',other.started_at); END IF; END IF;
      -- The host clock may step back: never start before the person's last end (C11).
      -- The clock is read once, under the person's lock, after the checks.
      SELECT max(ended_at) INTO latest_end FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) AND is_day=day_clock AND state<>'void';
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),latest_end);
      -- CLOCKS-1: the same moment as the person's own clock on a job that runs now.
      IF input ? 'withJob' THEN
        SELECT * INTO job FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'withJob')::uuid)
          AND principal_id=principal AND state='open' AND NOT is_day;
        IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
        IF job.started_at<latest_end THEN RETURN jsonb_build_object('refused','timeClock.dayStarted'); END IF;
        at_now := job.started_at; END IF;
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,at_now);
      IF input ? 'withJob' AND north_star_internal.time_day_known(t,e,principal,day)
        THEN RETURN jsonb_build_object('refused','timeClock.dayStarted'); END IF;
      entry := gen_random_uuid(); next_rev := 1;
      INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
        started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
        note,release_id,request_key,invocation_id,is_day)
        VALUES (t,e,entry,1,binding->>'blockId',company,binding->>'entityId',record_key,
        principal,worker_entity,worker_record,at_now,NULL,NULL,day,cal.calendar_id,cal.version,'open','clockIn','clock',NULL,
        principal,at_now,NULL,r,key,receipt,day_clock) RETURNING * INTO STRICT fact;
      INSERT INTO platform.time_entry_heads VALUES (t,e,entry,1,'open',principal,binding->>'blockId',binding->>'entityId',
        record_key,company,at_now,NULL,day_clock);
    ELSE
      SELECT * INTO head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
      -- Only the entry's own person closes it (C3), only on its record and block (C18).
      IF NOT FOUND OR head.principal_id IS DISTINCT FROM principal THEN RAISE EXCEPTION 'timeClock.notYourEntry'; END IF;
      IF head.block_id IS DISTINCT FROM binding->>'blockId' OR head.entity_id IS DISTINCT FROM binding->>'entityId'
        OR (NOT own AND head.record_id IS DISTINCT FROM record_key) THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF;
      -- TIME-RULES-1: what is still to be filled in may be said once the clock has ended.
      IF act='fill' THEN
        RETURN north_star_internal.time_fill(t,e,r,principal,asks,action,key,input,actor,head,storage); END IF;
      IF head.state<>'open' THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedOut','entryId',head.entry_id,'endedAt',head.ended_at); END IF;
      IF head.revision<>(input->>'entryRevision')::integer THEN
        RETURN jsonb_build_object('refused','timeClock.entryChanged','entryId',head.entry_id); END IF;
      SELECT * INTO STRICT fact FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,head.entry_id,head.revision);
      -- A duration is never negative, whatever the host clock did (C11).
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),fact.started_at);
      IF act IS NOT NULL THEN
        RETURN north_star_internal.time_break(t,e,r,principal,asks,action,key,input,actor,fact,at_now); END IF;
      -- TIME-RULES-1: left empty, the clock runs on. Who may no longer open the record can always stop
      -- their clock (§6.4); the time then says that it is to be filled in.
      missing := north_star_internal.time_missing(t,e,asks,coalesce(input->'answers','{}'),head,ARRAY[principal],storage);
      IF cardinality(missing)>0 AND north_star_internal.time_can_answer(t,e,principal,op,head,storage) THEN
        RETURN jsonb_build_object('refused',CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(asks->'atEnd') f
            WHERE f->>'fieldId'=ANY(missing) AND f->>'kind'<>'photo') THEN 'timeClock.toFillIn' ELSE 'timeClock.photoMissing' END,
          'missing',to_jsonb(missing),'entryId',head.entry_id,'entityId',head.entity_id,'recordId',head.record_id); END IF;
      -- CLOCKS-1: the day takes the clock on a job with it, as the owner chose, at one moment and
      -- under this person's lock; or it asks, and nothing ends until they say so.
      IF binding ? 'jobAtEnd' THEN
        SELECT * INTO job FROM platform.time_entry_heads
          WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND NOT is_day;
        IF FOUND THEN
          IF binding->>'jobAtEnd'<>'ends' AND NOT coalesce((input->>'jobToo')::boolean,false) THEN
            RETURN jsonb_build_object('refused','timeClock.jobRunning','entryId',job.entry_id,
              'entityId',job.entity_id,'recordId',job.record_id,'startedAt',job.started_at); END IF;
          -- TIME-RULES-1: a job that asks something is ended on its own page, where it can be answered.
          IF cardinality(north_star_internal.time_missing(t,e,north_star_internal.time_asks(t,e,r,job.block_id),'{}',job,ARRAY[principal],storage))>0
            AND north_star_internal.time_can_answer(t,e,principal,(SELECT o.value
              FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') o
              WHERE o.value->>'lifecycle'='active' AND o.value->'timeClock'->>'operation'='clockOut'
                AND o.value->'timeClock'->>'blockId'=job.block_id),job,storage) THEN
            RETURN jsonb_build_object('refused','timeClock.jobToFillIn','entryId',job.entry_id,
              'entityId',job.entity_id,'recordId',job.record_id,'startedAt',job.started_at); END IF;
          at_now := greatest(at_now,job.started_at);
          PERFORM north_star_internal.time_end_job(t,e,r,principal,job,at_now,key,action,actor,storage); END IF; END IF;
      entry := head.entry_id; next_rev := head.revision+1;
      INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
        started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
        note,release_id,request_key,invocation_id,is_day)
        VALUES (t,e,entry,next_rev,fact.block_id,fact.company_id,fact.entity_id,fact.record_id,
        fact.principal_id,fact.worker_entity_id,fact.worker_record_id,fact.started_at,at_now,extract(epoch FROM at_now-fact.started_at)::bigint,
        fact.work_day,fact.calendar_id,fact.calendar_version,'closed','clockOut','clock','clock',principal,at_now,
        nullif(input->>'note',''),r,key,receipt,fact.is_day) RETURNING * INTO STRICT fact;
      UPDATE platform.time_entry_heads SET revision=next_rev,state='closed',ended_at=at_now
        WHERE (tenant_id,environment_id,entry_id)=(t,e,entry);
      PERFORM north_star_internal.time_say(t,e,asks,coalesce(input->'answers','{}'),head,ARRAY[principal],principal,storage,key,receipt,at_now); END IF;
    -- HAPPENED-1: said here, once per written revision, under this write's own receipt.
    PERFORM north_star_internal.time_emit_clock_fact(fact,storage);
    SELECT display_name INTO person_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,principal);
    -- The reply names the person the server resolved and nothing read from the record.
    result := jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,
      'endedAt',fact.ended_at,'seconds',fact.seconds,'workDay',fact.work_day,'personName',person_name);
    RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
      jsonb_build_object('operation',command,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),result);
  EXCEPTION
    WHEN unique_violation THEN IF SQLERRM LIKE '%time_entry_open_here%' THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere'); END IF; RAISE;
    WHEN raise_exception THEN IF SQLERRM LIKE 'timeClock.%' OR SQLERRM IN ('worker.notLinked','worker.notLinkedAt') THEN
      IF SQLERRM IN ('timeClock.evidenceMismatch','timeClock.historyImmutable') THEN RAISE; END IF;
      -- TIME-RULES-1: who approved the hours, and when; or whose hours of which period are in the way.
      GET STACKED DIAGNOSTICS said = PG_EXCEPTION_DETAIL;
      RETURN jsonb_build_object('refused',SQLERRM)||CASE WHEN SQLERRM IN ('timeClock.hoursApproved','timeClock.alreadyApproved') THEN jsonb_build_object('said',said::jsonb) ELSE '{}' END; END IF;
      RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END $$;

-- 0307's body whole: what is due is asked of the time without its break.
CREATE OR REPLACE FUNCTION north_star_internal.time_still_due(entity text,record uuid,party uuid,money text,since timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH lines AS MATERIALIZED (SELECT s.line_id,s.supply_key,s.counterparty_id,s.currency,s.sources->0 AS source
      FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND s.supplier='northstar.docgen:capability.generate'
        AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',entity,'recordId',record::text))
    ), billed AS (SELECT coalesce(l.source->>'corrects',l.line_id::text) AS base,l.*,
        (l.source->>'cents')::numeric-coalesce((SELECT sum((b.source->>'cents')::numeric) FROM lines b
          WHERE starts_with(b.supply_key,'["$timeback",') AND b.source->>'corrects'=l.line_id::text),0) AS stands
      FROM lines l WHERE starts_with(l.supply_key,'["$time",') AND l.source ? 'rate' AND l.source ? 'rounding' AND l.source ? 'cents'
    ), chains AS (SELECT base,sum(stands) AS stands,min(source->>'rate')::numeric AS rate,min(source->>'rounding') AS rounding
      FROM billed GROUP BY base HAVING bool_and(counterparty_id=party AND currency=money)
    ), entries AS (SELECT b.base,k.key::uuid AS entry,max((k.value->>'revision')::integer) AS revision
      FROM billed b CROSS JOIN LATERAL jsonb_each(b.source->'entries') k GROUP BY 1,2
    ), now AS (SELECT c.base,c.stands,c.rate,sum(CASE c.rounding WHEN 'exact' THEN t.seconds ELSE ceil(t.seconds/900)*900 END)*c.rate*100 AS owed,
        coalesce(bool_or(h.revision<>x.revision AND h.state<>'void' AND NOT north_star_internal.time_approved(h,since)),false) AS late
      FROM chains c JOIN entries x USING (base)
      LEFT JOIN platform.time_entry_heads h ON (h.tenant_id,h.environment_id,h.entry_id,h.entity_id,h.record_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),x.entry,entity,record)
      CROSS JOIN LATERAL (SELECT coalesce((SELECT v.seconds FROM platform.time_entry_revisions v
          WHERE (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)),0)::numeric AS seconds) t
      GROUP BY c.base,c.stands,c.rate
    ) SELECT EXISTS (SELECT FROM now CROSS JOIN LATERAL (SELECT div(owed,3600) AS whole,owed-div(owed,3600)*3600 AS rest) d
      WHERE NOT now.late AND d.whole+CASE WHEN d.rest*2>3600 OR (d.rest*2=3600 AND d.whole%2=1) THEN 1 ELSE 0 END>now.stands)
$$;

-- 0359's body whole.
CREATE OR REPLACE FUNCTION platform.time_running_for_records(
  r uuid, permission text, entity text, records uuid[], companies uuid[], counted boolean[]
) RETURNS TABLE(record uuid, clocks bigint, seconds numeric, forgotten bigint, after_hours integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  WITH n AS MATERIALIZED (SELECT north_star_internal.time_read_at() AS at,
      (north_star_internal.booking_projection(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), r, 'storageTargetPayload')
        #>>'{timeClockRules,flagOpenAfterHours}')::integer AS after_hours),
  runs AS (
    SELECT h.record_id, n.after_hours, greatest(0, floor(extract(epoch FROM n.at - v.started_at)))::numeric AS elapsed,
           -- TIME-RULES-1: a break that was started is not in it.
           greatest(0, floor(extract(epoch FROM n.at - v.started_at))
             - north_star_internal.time_pressed_seconds(v.breaks, extract(epoch FROM n.at)::bigint))::numeric AS seconds
      FROM platform.time_seconds_for_records(r, permission, entity, records, companies, counted) shown
      JOIN (SELECT DISTINCT a.record_id, a.company_id
              FROM unnest(records, companies, counted) AS a(record_id, company_id, counted)
             WHERE a.counted) asked ON asked.record_id = shown.record
      CROSS JOIN n
      JOIN platform.time_entry_heads h
        ON (h.tenant_id, h.environment_id, h.entity_id, h.record_id, h.company_id) =
           (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
            entity, asked.record_id, asked.company_id)
       AND h.state = 'open'
      JOIN platform.time_entry_revisions v
        ON (v.tenant_id, v.environment_id, v.entry_id, v.revision) =
           (h.tenant_id, h.environment_id, h.entry_id, h.revision))
  SELECT runs.record_id, count(*),
         coalesce(sum(runs.seconds) FILTER (WHERE runs.elapsed <= runs.after_hours * 3600), 0)::numeric,
         count(*) FILTER (WHERE runs.elapsed > runs.after_hours * 3600), max(runs.after_hours)
    FROM runs GROUP BY runs.record_id $$;

-- 0303's bodies whole, with what TIME-RULES-1 tells of an entry; nothing where there is nothing.
CREATE OR REPLACE FUNCTION platform.time_entries_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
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
      'startSource',v.start_source,'endSource',v.end_source,'note',v.note,
      'marks',CASE WHEN v.state='open' AND extract(epoch FROM at_now-v.started_at)>limit_s THEN jsonb_build_array('Open too long')
        WHEN v.state='closed' AND v.end_source='clock' AND v.seconds>limit_s THEN
          jsonb_build_array(format('Closed after %s h %s min',v.seconds/3600,(v.seconds%3600)/60))
        ELSE '[]'::jsonb END || CASE v.cause WHEN 'correct' THEN '["Corrected"]'::jsonb WHEN 'add' THEN '["Added"]'::jsonb ELSE '[]'::jsonb END)
        || CASE WHEN v.cause IN ('correct','add') THEN jsonb_build_object('statedAt',v.recorded_at) ELSE '{}'::jsonb END
        || north_star_internal.time_told(v,at_now)
      ORDER BY v.started_at,v.entry_id)
    FROM platform.time_entry_heads h
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.principal_id)
    LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
    WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,record)
      AND h.company_id IS NOT DISTINCT FROM company AND h.state<>'void'),'[]'::jsonb); END $$;

CREATE OR REPLACE FUNCTION platform.time_my_open_entries(r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  at_now := north_star_internal.time_now();
  RETURN jsonb_build_object(
    'name',(SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)),
    'flagOpenAfterHours',(rules->>'flagOpenAfterHours')::integer,'now',at_now,
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'revision',h.revision,'entityId',h.entity_id,
        'recordId',h.record_id,'blockId',h.block_id,'companyId',h.company_id,'day',h.is_day,'startedAt',h.started_at,'zone',c.time_zone,
        'stale',rules IS NOT NULL AND at_now-h.started_at > make_interval(hours=>(rules->>'flagOpenAfterHours')::integer))
          ||north_star_internal.time_told(v,at_now)
        ORDER BY h.started_at,h.entry_id)
      FROM platform.time_entry_heads h
      JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
      LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
      WHERE (h.tenant_id,h.environment_id,h.principal_id,h.state)=(t,e,p,'open')),'[]'::jsonb),
    'recent',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',m.entry_id,'entityId',m.entity_id,
        'recordId',m.record_id,'companyId',m.company_id,'day',m.is_day,'startedAt',m.started_at,'endedAt',m.ended_at)
          ||(SELECT CASE WHEN x.off>0 THEN jsonb_build_object('breakSeconds',x.off) ELSE '{}' END FROM (SELECT
            CASE WHEN w.state='open' THEN north_star_internal.time_pressed_seconds(w.breaks,extract(epoch FROM at_now)::bigint) ELSE w.break_seconds END AS off
            FROM platform.time_entry_revisions w WHERE (w.tenant_id,w.environment_id,w.entry_id,w.revision)=(t,e,m.entry_id,m.revision)) x)
        ORDER BY m.started_at DESC,m.entry_id)
      FROM (SELECT o.entry_id,o.revision,o.entity_id,o.record_id,o.company_id,o.started_at,o.ended_at,o.is_day FROM platform.time_entry_heads o
        WHERE (o.tenant_id,o.environment_id,o.principal_id)=(t,e,p) AND o.state<>'void'
        ORDER BY o.started_at DESC,o.entry_id LIMIT 41) m),'[]'::jsonb)); END $$;

CREATE OR REPLACE FUNCTION platform.time_corrections_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF p IS NULL OR r IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  RETURN jsonb_build_object('zone',(SELECT cal.time_zone FROM north_star_internal.business_calendar_at(t,e,company,north_star_internal.time_now()) cal),
    'corrected',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'removed',h.state='void','personName',a.display_name,
      'revisions',(SELECT jsonb_agg(jsonb_build_object('revision',v.revision,'cause',v.cause,'startedAt',v.started_at,'endedAt',v.ended_at,
            'seconds',v.seconds,'reason',v.reason,'by',w.display_name,'at',v.recorded_at,'zone',c.time_zone)
            ||CASE WHEN v.break_seconds>0 THEN jsonb_build_object('breakSeconds',v.break_seconds) ELSE '{}' END
            ||CASE WHEN v.breaks_back THEN jsonb_build_object('breakBack',true) ELSE '{}' END ORDER BY v.revision)
          FROM platform.time_entry_revisions v
          JOIN platform.staff_accounts w ON (w.tenant_id,w.environment_id,w.principal_id)=(v.tenant_id,v.environment_id,v.actor_principal_id)
          LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
         WHERE (v.tenant_id,v.environment_id,v.entry_id)=(t,e,h.entry_id))) ORDER BY h.started_at,h.entry_id)
    FROM platform.time_entry_heads h
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(h.tenant_id,h.environment_id,h.principal_id)
    WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,record) AND h.company_id IS NOT DISTINCT FROM company
      AND EXISTS (SELECT FROM platform.time_entry_revisions x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(t,e,h.entry_id)
        AND x.cause IN ('correct','add','void'))),'[]'::jsonb)); END $$;
