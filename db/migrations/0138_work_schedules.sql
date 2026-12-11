-- SHIFTS slice 1: work schedules on a worker-like record type built in
-- Customize (`schedule.work/v1`). Design: docs/design-notes/SHIFTS.md §4.2,
-- §5 M1 and §6, with the design read's A9 (merged windows, valid exclusion,
-- ended rows kept), A10 (one schedule per worker tenant-wide, anonymous
-- refusal) and A11 (definer reads authorized, bare intervals otherwise).
-- Server time and server identity only. One SQL writer; schedules,
-- exceptions and receipts are append-only; the heads row is the only row a
-- command changes, under one lock per worker.

-- One row per worker, created on first write. The writer locks it before it
-- reads or writes that worker's schedules, so one worker is serialized.
CREATE TABLE platform.work_schedule_workers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  worker_entity_id text NOT NULL, worker_record_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,worker_entity_id,worker_record_id)
);

-- Append-only. Every set or end of a schedule is a revision; the pattern's
-- choices are frozen into it (door 4).
CREATE TABLE platform.work_schedule_revisions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  schedule_id uuid NOT NULL, revision integer NOT NULL CHECK (revision >= 1),
  block_id text NOT NULL,
  worker_entity_id text NOT NULL, worker_record_id uuid NOT NULL,
  -- The calendar company: the worker record's company, or NULL for a shared worker.
  company_id uuid,
  effective_from date NOT NULL, effective_to date,
  pattern_id text NOT NULL, pattern_revision text NOT NULL, pattern jsonb NOT NULL,
  cycle_start date NOT NULL,
  state text NOT NULL CHECK (state IN ('active','ended','withdrawn')),
  actor_principal_id uuid NOT NULL, recorded_at timestamptz NOT NULL, reason text,
  release_id uuid NOT NULL, request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,schedule_id,revision),
  -- Active: open, or ending the day before the worker's next schedule starts
  -- (derived by Set). Ended: End gave it a last day. Withdrawn: End before it
  -- started; its range is empty, so it leaves the exclusion and has no shifts.
  CONSTRAINT work_schedule_revisions_last_day CHECK (CASE state WHEN 'withdrawn' THEN effective_to IS NOT NULL AND effective_to = effective_from
    WHEN 'ended' THEN effective_to IS NOT NULL AND effective_to > effective_from
    ELSE effective_to IS NULL OR effective_to > effective_from END),
  CHECK (jsonb_typeof(pattern) = 'object'),
  CHECK (date_trunc('second',recorded_at) = recorded_at),
  FOREIGN KEY (tenant_id,environment_id,worker_entity_id,worker_record_id)
    REFERENCES platform.work_schedule_workers,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);

-- The latest revision of each schedule. One pattern per worker per date,
-- ever (A9): each key column with its own `=`, and no state predicate, so an
-- ended schedule keeps its dates and stays in the exclusion. A withdrawn one
-- (ended before it started) has an empty range, which overlaps nothing. No
-- company in the key: one schedule per worker tenant-wide (A10, door D4).
CREATE TABLE platform.work_schedule_heads (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  schedule_id uuid NOT NULL, revision integer NOT NULL,
  block_id text NOT NULL,
  worker_entity_id text NOT NULL, worker_record_id uuid NOT NULL,
  company_id uuid,
  effective_from date NOT NULL, effective_to date,
  pattern_id text NOT NULL, pattern jsonb NOT NULL, cycle_start date NOT NULL,
  state text NOT NULL CHECK (state IN ('active','ended','withdrawn')),
  PRIMARY KEY (tenant_id,environment_id,schedule_id),
  CONSTRAINT work_schedule_heads_last_day CHECK (CASE state WHEN 'withdrawn' THEN effective_to IS NOT NULL AND effective_to = effective_from
    WHEN 'ended' THEN effective_to IS NOT NULL AND effective_to > effective_from
    ELSE effective_to IS NULL OR effective_to > effective_from END),
  FOREIGN KEY (tenant_id,environment_id,schedule_id,revision)
    REFERENCES platform.work_schedule_revisions,
  CONSTRAINT work_schedule_one_per_date EXCLUDE USING gist (
    tenant_id WITH =, environment_id WITH =, worker_entity_id WITH =, worker_record_id WITH =,
    daterange(effective_from,effective_to,'[)') WITH &&)
);

-- Append-only. A shift change on one civil date (the day the shift starts),
-- and its voiding: a `void` row names the change it voids.
CREATE TABLE platform.work_schedule_exceptions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  exception_id uuid NOT NULL,
  block_id text NOT NULL,
  worker_entity_id text NOT NULL, worker_record_id uuid NOT NULL,
  company_id uuid,
  civil_date date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('extra','off','replace','void')),
  start_wall time, end_wall time,
  unpaid_break_minutes integer NOT NULL DEFAULT 0 CHECK (unpaid_break_minutes BETWEEN 0 AND 120),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 200),
  voids uuid,
  actor_principal_id uuid NOT NULL, recorded_at timestamptz NOT NULL,
  release_id uuid NOT NULL, request_key uuid NOT NULL, invocation_id uuid NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,exception_id),
  CHECK ((kind IN ('extra','replace')) = (start_wall IS NOT NULL AND end_wall IS NOT NULL)),
  CHECK (kind IN ('extra','replace') OR (start_wall IS NULL AND end_wall IS NULL)),
  CHECK ((kind = 'void') = (voids IS NOT NULL)),
  CHECK (date_trunc('second',recorded_at) = recorded_at),
  FOREIGN KEY (tenant_id,environment_id,worker_entity_id,worker_record_id)
    REFERENCES platform.work_schedule_workers,
  FOREIGN KEY (tenant_id,environment_id,voids) REFERENCES platform.work_schedule_exceptions,
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX work_schedule_exceptions_day ON platform.work_schedule_exceptions
  (tenant_id,environment_id,worker_entity_id,worker_record_id,civil_date);
CREATE UNIQUE INDEX work_schedule_exceptions_one_void ON platform.work_schedule_exceptions
  (tenant_id,environment_id,voids) WHERE voids IS NOT NULL;

-- The receipt keeps a digest of the input.
CREATE TABLE platform.work_schedule_receipts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, request_key uuid NOT NULL,
  actor_id uuid NOT NULL, operation_id text NOT NULL, input_digest text NOT NULL, release_id uuid NOT NULL,
  receipt_id uuid NOT NULL, result jsonb NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,request_key),
  UNIQUE (tenant_id,environment_id,receipt_id),
  FOREIGN KEY (tenant_id,environment_id,receipt_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE platform.work_schedule_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_workers FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_heads FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_exceptions FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.work_schedule_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_work_schedule_workers ON platform.work_schedule_workers USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_work_schedule_revisions ON platform.work_schedule_revisions USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_work_schedule_heads ON platform.work_schedule_heads USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_work_schedule_exceptions ON platform.work_schedule_exceptions USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
CREATE POLICY scoped_work_schedule_receipts ON platform.work_schedule_receipts USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No grants at all: only the definer functions below touch the tables.
REVOKE ALL ON platform.work_schedule_workers, platform.work_schedule_revisions, platform.work_schedule_heads,
  platform.work_schedule_exceptions, platform.work_schedule_receipts FROM PUBLIC;

-- Revisions, exceptions and receipts are never rewritten or removed; heads
-- and worker rows are never removed (no hard delete of business data).
CREATE FUNCTION north_star_internal.schedule_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'schedule.historyImmutable'; END $$;
CREATE TRIGGER work_schedule_revisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.work_schedule_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_immutable();
CREATE TRIGGER work_schedule_exceptions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.work_schedule_exceptions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_immutable();
CREATE TRIGGER work_schedule_receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.work_schedule_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_immutable();
CREATE TRIGGER work_schedule_heads_kept BEFORE DELETE OR TRUNCATE ON platform.work_schedule_heads
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_immutable();
CREATE TRIGGER work_schedule_workers_kept BEFORE DELETE OR TRUNCATE ON platform.work_schedule_workers
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_immutable();

-- The production time source is private. Tests replace it only in their isolated database.
CREATE FUNCTION north_star_internal.schedule_now() RETURNS timestamptz
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ SELECT clock_timestamp() $$;

-- The calendar zone of a company on one civil day (the time clock's and work
-- log's calendar rows; a NULL company is the tenant default).
CREATE FUNCTION north_star_internal.schedule_zone(t uuid,e uuid,company uuid,d date) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT time_zone FROM north_star_internal.business_calendar_at(t,e,company,(d + time '12:00') AT TIME ZONE 'UTC') $$;

-- Door 2: a local wall time on a civil day as an instant. A time that exists
-- once is that instant; an ambiguous one (fall back) takes the earlier
-- instant; one inside a gap (spring forward) is the first instant after the
-- gap. Lengths always come from the two instants (C10).
CREATE FUNCTION north_star_internal.schedule_instant(d date,w time,zone text) RETURNS timestamptz
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE wall timestamp := d + w; before interval; after interval; a timestamptz; b timestamptz;
  lo timestamptz; hi timestamptz; mid timestamptz; step integer; BEGIN
  before := ((wall - interval '1 day') AT TIME ZONE zone) AT TIME ZONE zone - ((wall - interval '1 day') AT TIME ZONE zone) AT TIME ZONE 'UTC';
  after := ((wall + interval '1 day') AT TIME ZONE zone) AT TIME ZONE zone - ((wall + interval '1 day') AT TIME ZONE zone) AT TIME ZONE 'UTC';
  a := (wall - before) AT TIME ZONE 'UTC';
  b := (wall - after) AT TIME ZONE 'UTC';
  IF a AT TIME ZONE zone = wall AND b AT TIME ZONE zone = wall THEN RETURN least(a,b); END IF;
  IF a AT TIME ZONE zone = wall THEN RETURN a; END IF;
  IF b AT TIME ZONE zone = wall THEN RETURN b; END IF;
  -- In a gap: the first instant whose wall time is at or after the asked one.
  lo := least(a,b); hi := greatest(a,b);
  FOR step IN 1..24 LOOP
    mid := lo + (hi - lo) / 2;
    IF mid AT TIME ZONE zone >= wall THEN hi := mid; ELSE lo := mid; END IF; END LOOP;
  RETURN date_trunc('minute',hi + interval '30 seconds'); END $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_instant(date,time,text) FROM PUBLIC;

-- Every shift of one worker whose civil date is in [from_date,to_date), after
-- the day's live shift changes: a live `off` or `replace` removes the pattern
-- shifts of that day; `replace` and `extra` add their hours. Not merged: one
-- row per shift, labelled, for the Shifts list. `schedule_merged` merges.
CREATE FUNCTION north_star_internal.schedule_shifts(
  t uuid,e uuid,entity text,record uuid,from_date date,to_date date
) RETURNS TABLE (civil_date date,start_at timestamptz,end_at timestamptz,label text,source text,unpaid integer,zone text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH days AS (
    SELECT d::date AS d FROM generate_series(from_date,to_date - 1,interval '1 day') d
  ), live AS (
    SELECT x.* FROM platform.work_schedule_exceptions x
     WHERE (x.tenant_id,x.environment_id,x.worker_entity_id,x.worker_record_id)=(t,e,entity,record)
       AND x.kind <> 'void' AND x.civil_date >= from_date AND x.civil_date < to_date
       AND NOT EXISTS (SELECT FROM platform.work_schedule_exceptions v
         WHERE (v.tenant_id,v.environment_id,v.voids)=(t,e,x.exception_id))
  ), planned AS (
    SELECT days.d, h.company_id, s.value AS shift FROM days
      JOIN platform.work_schedule_heads h
        ON (h.tenant_id,h.environment_id,h.worker_entity_id,h.worker_record_id)=(t,e,entity,record)
       AND daterange(h.effective_from,h.effective_to,'[)') @> days.d
      CROSS JOIN LATERAL jsonb_array_elements(h.pattern->'shifts') s
     WHERE (s.value->>'day')::integer = (((days.d - h.cycle_start) % (h.pattern->>'cycleDays')::integer)
         + (h.pattern->>'cycleDays')::integer) % (h.pattern->>'cycleDays')::integer + 1
       AND NOT EXISTS (SELECT FROM live WHERE live.civil_date = days.d AND live.kind IN ('off','replace'))
  ), company AS (
    SELECT coalesce((SELECT h.company_id FROM platform.work_schedule_heads h
      WHERE (h.tenant_id,h.environment_id,h.worker_entity_id,h.worker_record_id)=(t,e,entity,record) LIMIT 1),
      (SELECT x.company_id FROM live x LIMIT 1)) AS id
  ), raw AS (
    SELECT p.d, (p.shift->>'start')::time AS sw, (p.shift->>'end')::time AS ew, p.shift->>'label' AS label,
      'pattern'::text AS source, (p.shift->>'unpaidBreakMinutes')::integer AS unpaid FROM planned p
    UNION ALL
    SELECT x.civil_date, x.start_wall, x.end_wall, NULL, x.kind, x.unpaid_break_minutes FROM live x
     WHERE x.kind IN ('extra','replace')
  )
  SELECT raw.d,
    north_star_internal.schedule_instant(raw.d,raw.sw,z.zone),
    north_star_internal.schedule_instant(CASE WHEN raw.ew <= raw.sw THEN raw.d + 1 ELSE raw.d END,raw.ew,z.zone),
    raw.label, raw.source, raw.unpaid, z.zone
  FROM raw CROSS JOIN company
  CROSS JOIN LATERAL (SELECT north_star_internal.schedule_zone(t,e,company.id,raw.d) AS zone) z
  WHERE z.zone IS NOT NULL $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_shifts(uuid,uuid,text,uuid,date,date) FROM PUBLIC;

-- A9: the on-shift intervals of one worker, merged so that no instant counts
-- twice: a night that runs into the next schedule's first shift, an extra over
-- a pattern shift, two changes on one day (control C18). Every merged interval
-- that overlaps the window's instants is kept, including a night dated the
-- day before the window that runs into it, touching another shift or not.
-- Not clipped: an interval keeps its true start and end, so a night that
-- starts before the window or ends after it is returned whole.
CREATE FUNCTION north_star_internal.schedule_merged(
  t uuid,e uuid,entity text,record uuid,from_date date,to_date date
) RETURNS TABLE (start_at timestamptz,end_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH s AS (
    -- The day before the window too, so a night that runs into it is merged.
    SELECT x.civil_date, x.start_at, x.end_at, x.zone FROM north_star_internal.schedule_shifts(t,e,entity,record,from_date - 1,to_date) x
  ), marked AS (
    SELECT s.*, CASE WHEN s.start_at <= max(s.end_at) OVER (ORDER BY s.start_at, s.end_at
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) THEN 0 ELSE 1 END AS fresh FROM s
  ), grouped AS (
    SELECT m.*, sum(m.fresh) OVER (ORDER BY m.start_at, m.end_at ROWS UNBOUNDED PRECEDING) AS island FROM marked m
  )
  SELECT min(g.start_at), max(g.end_at) FROM grouped g GROUP BY g.island
  HAVING bool_or(g.civil_date >= from_date
    OR g.end_at > north_star_internal.schedule_instant(from_date,time '00:00',g.zone))
  ORDER BY 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_merged(uuid,uuid,text,uuid,date,date) FROM PUBLIC;

-- One field of a change document: ABSENT before when `old` is NULL.
CREATE FUNCTION north_star_internal.schedule_change(field text,old jsonb,new jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('fieldId','northstar.schedule:field.'||field,
    'oldState',CASE WHEN old IS NULL THEN jsonb_build_object('state','ABSENT')
      ELSE jsonb_build_object('state','VALUE','representation','VALUE','value',old) END,
    'classification','INTERNAL','newState',jsonb_build_object('state','VALUE','representation','VALUE','value',new)) $$;

-- The four trust rows and the receipt, read back after the inserts
-- (worklog_evidence's shape). The change document names what changed: a
-- schedule (its revision and state, before and after) or a worker's shift
-- changes (the change added, or the changes a Remove voided).
CREATE FUNCTION north_star_internal.schedule_evidence(
  t uuid,e uuid,r uuid,actor jsonb,action text,key uuid,input_digest text,receipt uuid,
  record_type text,subject uuid,rev integer,changes jsonb,at_time timestamptz,event_payload jsonb,result jsonb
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
     'northstar.policy-decision-evidence/v1','ALLOW',actor->>'policyVersion','northstar.schedule/v1','{}','{}',change_id,event_id,outbox_id,at_time);
  INSERT INTO platform.trust_business_change_documents
    (tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,correlation_id,
     release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
     subject_principal_kind,subject_principal_id,initiating_human_id,approving_human_id,delegation_id,delegating_principal_kind,
     delegating_principal_id,delegated_to_principal_kind,delegated_to_principal_id,domain_event_id,outbox_id,recorded_at)
    SELECT t,e,change_id,'northstar.business-change-document/v1',receipt,i.request_id,action,key,r,release_hash,
     'northstar.schedule:entity.'||record_type,subject,rev,changes,
     i.execution_principal_kind,i.execution_principal_id,i.subject_principal_kind,
     i.subject_principal_id,i.initiating_human_id,i.approving_human_id,i.delegation_id,i.delegating_principal_kind,
     i.delegating_principal_id,i.delegated_to_principal_kind,i.delegated_to_principal_id,i.domain_event_id,i.outbox_id,at_time
      FROM platform.trust_action_invocations i WHERE i.tenant_id=t AND i.environment_id=e AND i.invocation_id=receipt;
  INSERT INTO platform.trust_domain_events
    (tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES (t,e,event_id,'northstar.trust-domain-event/v1',receipt,change_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'schedule.changed','schedule.changed/v1',classified,outbox_id,at_time);
  INSERT INTO platform.trust_outbox
    (tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
     action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES (t,e,outbox_id,'northstar.trust-outbox/v1',receipt,change_id,event_id,(actor->>'requestId')::uuid,
     action,key,r,release_hash,'schedule.changed','schedule.changed/v1','schedule/command/'||key,at_time);
  receipt_result := result || jsonb_build_object('invocationId',receipt,'changeDocumentId',change_id,'domainEventId',event_id,'outboxId',outbox_id);
  INSERT INTO platform.work_schedule_receipts VALUES (t,e,key,principal,action,input_digest,r,receipt,receipt_result);
  INSERT INTO platform.semantic_operation_receipts
    (tenant_id,environment_id,principal_id,release_id,release_content_hash,action_id,idempotency_key,input_digest,mutation_result,
     invocation_id,correlation_id,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES (t,e,principal,r,release_hash,action,key,input_digest,receipt_result,
      receipt,key,change_id,event_id,outbox_id,at_time);
  IF NOT EXISTS (
    SELECT FROM platform.work_schedule_receipts b
    JOIN platform.trust_action_invocations i ON (i.tenant_id,i.environment_id,i.invocation_id)=(b.tenant_id,b.environment_id,b.receipt_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.invocation_id,c.change_document_id)=(t,e,receipt,i.change_document_id)
    JOIN platform.trust_domain_events v ON (v.tenant_id,v.environment_id,v.invocation_id,v.change_document_id,v.domain_event_id)=(t,e,receipt,c.change_document_id,i.domain_event_id)
    JOIN platform.trust_outbox o ON (o.tenant_id,o.environment_id,o.invocation_id,o.change_document_id,o.domain_event_id,o.outbox_id)=(t,e,receipt,c.change_document_id,v.domain_event_id,i.outbox_id)
    JOIN platform.semantic_operation_receipts sr ON (sr.tenant_id,sr.environment_id,sr.invocation_id,sr.change_document_id,sr.domain_event_id,sr.outbox_id)=(t,e,receipt,c.change_document_id,v.domain_event_id,o.outbox_id)
    WHERE (b.tenant_id,b.environment_id,b.request_key,b.actor_id,b.result)=(t,e,key,principal,receipt_result)
      AND v.payload=classified AND sr.mutation_result=receipt_result
  ) THEN RAISE EXCEPTION 'schedule.evidenceMismatch'; END IF;
  RETURN receipt_result; END $$;

-- A civil date written YYYY-MM-DD, or NULL when absent or blank.
CREATE FUNCTION north_star_internal.schedule_date(v jsonb) RETURNS date
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE written text; d date; BEGIN
  IF v IS NULL OR jsonb_typeof(v) = 'null' OR btrim(v #>> '{}') = '' THEN RETURN NULL; END IF;
  written := btrim(v #>> '{}');
  IF jsonb_typeof(v) <> 'string' OR written !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'schedule.dateInvalid'; END IF;
  d := to_date(written,'YYYY-MM-DD');
  -- 2027-02-30 is not a date (to_date would carry it into March).
  IF to_char(d,'YYYY-MM-DD') <> written THEN RAISE EXCEPTION 'schedule.dateInvalid'; END IF;
  RETURN d;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'schedule.dateInvalid'; END $$;

-- A wall time written HH:MM, or NULL when absent or blank.
CREATE FUNCTION north_star_internal.schedule_wall(v jsonb) RETURNS time
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF v IS NULL OR jsonb_typeof(v) = 'null' OR btrim(v #>> '{}') = '' THEN RETURN NULL; END IF;
  IF jsonb_typeof(v) <> 'string' OR btrim(v #>> '{}') !~ '^([01]\d|2[0-3]):[0-5]\d$' THEN RAISE EXCEPTION 'schedule.timeInvalid'; END IF;
  RETURN (btrim(v #>> '{}'))::time; END $$;

-- Ruling 6b: the first other non-archived worker record naming `person` (any
-- type with Shifts, any company of the tenant) that has a schedule over
-- [from_day,to_day), with the dates both overlap on; NULL when none. Shared by
-- Set and by the record-write guard below.
CREATE FUNCTION north_star_internal.schedule_person_other(
  t uuid,e uuid,r uuid,entity text,record uuid,person uuid,target text,from_day date,to_day date
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  storage jsonb := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  b jsonb; other_spec jsonb; other_rel jsonb; found jsonb; BEGIN
  FOR b IN SELECT DISTINCT value->'workSchedule' FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'lifecycle'='active' AND value->'workSchedule'->>'bindingVersion'='schedule.work/v1'
        AND value->'workSchedule'->>'operation'='setSchedule' LOOP
    SELECT value INTO other_spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=b->>'entityId' AND value->>'lifecycle'='active';
    SELECT value INTO other_rel FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId'=b->>'workerRelationId' AND value->>'sourceEntityId'=b->>'entityId'
        AND value->>'targetEntityId'=target;
    CONTINUE WHEN other_spec IS NULL OR other_rel IS NULL OR other_spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$'
      OR other_rel->'relationColumn'->>'physicalName' !~ '^[a-z_][a-z0-9_]{0,62}$';
    EXECUTE format('SELECT jsonb_build_object(''otherEntityId'',$4::text,''otherRecordId'',m.record_id,''otherCompanyId'',%s,
          ''overlapFrom'',greatest(h.effective_from,$5::date),
          ''overlapTo'',CASE WHEN h.effective_to IS NULL THEN $6::date WHEN $6::date IS NULL THEN h.effective_to ELSE least(h.effective_to,$6::date) END)
        FROM north_star_module.%I m JOIN platform.work_schedule_heads h
          ON (h.tenant_id,h.environment_id,h.worker_entity_id,h.worker_record_id)=(m.tenant_id,m.environment_id,$4::text,m.record_id)
        WHERE m.tenant_id=$1::uuid AND m.environment_id=$2::uuid AND m.%I=$3::uuid AND m.archived_at IS NULL
          AND NOT ($4::text=$7::text AND m.record_id=$8::uuid)
          AND daterange(h.effective_from,h.effective_to,''[)'') && daterange($5::date,$6::date,''[)'')
        ORDER BY h.effective_from, m.record_id LIMIT 1',
      CASE WHEN other_spec ? 'legalEntity' THEN 'm.legal_entity_id' ELSE 'NULL::uuid' END,
      other_spec->>'physicalTableName',other_rel->'relationColumn'->>'physicalName')
      INTO found USING t,e,person,b->>'entityId',from_day,to_day,entity,record;
    IF found IS NOT NULL THEN RETURN found; END IF; END LOOP;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_person_other(uuid,uuid,uuid,text,uuid,uuid,text,date,date) FROM PUBLIC;

-- Ruling 6b on the worker record's own write (restore, create, or any write
-- that names a Person link): the record's schedules may not overlap another
-- schedule of the person it names. Called from the record write's
-- transaction, as `require_record_archivable` is. The record row and the
-- person are locked first (the person lock is Set's), so a Set on another
-- record of the person and this write serialize: whichever commits second
-- sees the first. Returns NULL, or the refusal's detail (the overlapping
-- dates; the person's name only when the actor may read the person record).
-- `candidate` carries the relations the write names (a Person link being
-- changed or filled); a link the write does not name keeps its stored value.
-- Schedules are keyed by record id without a company, and a company-owned
-- type stores one row per company and id: a create (`creating`) of an id
-- already stored, or any write on an id stored twice, is refused
-- (`schedule.recordIdShared`), so one schedule never answers for two rows.
CREATE FUNCTION north_star_internal.require_schedule_person_free(r uuid,entity text,record uuid,candidate jsonb DEFAULT '{}'::jsonb,creating boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  b jsonb; storage jsonb; spec jsonb; rel jsonb; target jsonb; person uuid; person_name text; name_column text;
  person_company uuid; person_rows bigint; stored record; stored_rows integer := 0; h record; other jsonb; BEGIN
  -- A type without Shifts is not looked at (checked before anything else).
  SELECT DISTINCT value->'workSchedule' INTO b FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'lifecycle'='active' AND value->'workSchedule'->>'bindingVersion'='schedule.work/v1'
      AND value->'workSchedule'->>'operation'='setSchedule' AND value->'workSchedule'->>'entityId'=entity LIMIT 1;
  IF b IS NULL THEN RETURN NULL; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'schedule.requiresReadCommitted'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity AND value->>'lifecycle'='active';
  SELECT value INTO rel FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'relationId'=b->>'workerRelationId' AND value->>'sourceEntityId'=entity;
  IF spec IS NULL OR rel IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$'
    OR rel->'relationColumn'->>'physicalName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RETURN NULL; END IF;
  -- Every stored row with this id first (the writer holds its own already),
  -- then the person. Counted, never one picked silently. Two creates of one
  -- id in two companies serialize on the id: the second counts the first.
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-record:'||t::text||e::text||entity||':'||record::text,0));
  FOR stored IN EXECUTE format('SELECT %I AS person FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
      rel->'relationColumn'->>'physicalName',spec->>'physicalTableName') USING t,e,record LOOP
    stored_rows := stored_rows + 1; person := stored.person; END LOOP;
  IF stored_rows > (CASE WHEN creating THEN 0 ELSE 1 END) THEN
    RETURN jsonb_build_object('refused','schedule.recordIdShared'); END IF;
  IF candidate ? (b->>'workerRelationId') THEN person := nullif(candidate->>(b->>'workerRelationId'),'')::uuid; END IF;
  IF person IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('schedule-person:'||t::text||e::text||person::text,0));
  FOR h IN SELECT effective_from,effective_to FROM platform.work_schedule_heads
      WHERE (tenant_id,environment_id,worker_entity_id,worker_record_id)=(t,e,entity,record) AND state <> 'withdrawn'
      ORDER BY effective_from LOOP
    other := north_star_internal.schedule_person_other(t,e,r,entity,record,person,rel->>'targetEntityId',h.effective_from,h.effective_to);
    IF other IS NOT NULL THEN
      -- The person's name, from the first text field the target record has
      -- called a name, only when the actor holds a read of the person record
      -- (an active plain get query's permission) in that record's company.
      SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=rel->>'targetEntityId';
      SELECT c->>'physicalName' INTO name_column FROM jsonb_array_elements(coalesce(target->'columns','[]')) c
        WHERE c->>'canonicalFieldId' ~ '_name$' AND c->>'physicalName' ~ '^[a-z_][a-z0-9_]{0,62}$' LIMIT 1;
      IF name_column IS NOT NULL AND target->>'physicalTableName' ~ '^[a-z_][a-z0-9_]{0,62}$' THEN
        EXECUTE format('SELECT (array_agg(%I::text))[1],(array_agg(%s))[1],count(*) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
          name_column,CASE WHEN target ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END,target->>'physicalTableName')
          INTO person_name,person_company,person_rows USING t,e,person;
        IF person_rows IS DISTINCT FROM 1 OR principal IS NULL OR NOT EXISTS (
            SELECT FROM jsonb_array_elements(coalesce(north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries','[]')) q
             WHERE q.value->>'lifecycle'='active' AND q.value->>'queryType'='get' AND NOT (q.value ? 'readModel')
               AND q.value->>'sourceEntityId'=rel->>'targetEntityId'
               AND north_star_internal.time_holds(t,e,principal,person_company,q.value->>'permissionId',rel->>'targetEntityId'))
          THEN person_name := NULL; END IF; END IF;
      RETURN other || jsonb_build_object('personId',person,'personName',person_name); END IF; END LOOP;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.require_schedule_person_free(uuid,text,uuid,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.require_schedule_person_free(uuid,text,uuid,jsonb,boolean) TO north_star_module_runtime;

-- THE writer. Order follows worklog_apply / time_apply / booking_apply:
-- principal and request, humanOnly, the release pointer at the fence, the
-- operation and its binding from the pinned catalog, the closed input, the
-- request-key lock, the record row (company read from it), the policy epoch
-- and the manage and record-read permissions IN SQL in the worker's company
-- (tenant-wide for a shared worker, A10), then the receipt lookup, then the
-- worker's lock, then the command.
CREATE FUNCTION north_star_internal.schedule_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; command text; storage jsonb; spec jsonb; allowed text[]; pat jsonb;
  record_key uuid; company uuid; archived timestamptz; present boolean;
  prior platform.work_schedule_receipts; digest text; at_now timestamptz; head platform.work_schedule_heads;
  from_day date; to_day date; cycle date; last_day date; on_day date; today date; kind text; sw time; ew time; unpaid integer; why text;
  schedule uuid; rev integer; voided jsonb; subject uuid; result jsonb; payload jsonb; changes jsonb; record_type text;
  rel jsonb; person uuid; other_detail jsonb;
  refusal_detail jsonb := '{}'::jsonb; receipt uuid := gen_random_uuid(); BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'schedule.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END IF; BEGIN
    -- Only a person sets schedules; never an automation.
    IF actor->'executionPrincipal'->>'kind' IS DISTINCT FROM 'HUMAN' THEN RAISE EXCEPTION 'schedule.humanOnly'; END IF;
    PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'schedule.staleRelease'; END IF;
    SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'operationId'=action AND value->>'lifecycle'='active'
        AND value->'effect'->'capability'->>'targetId'='northstar.schedule:capability.work'
        AND value->'workSchedule'->>'bindingVersion'='schedule.work/v1';
    IF op IS NULL OR op->>'confirmation' IS DISTINCT FROM 'none' THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END IF;
    binding := op->'workSchedule'; command := binding->>'operation';
    IF command IS NULL OR command NOT IN ('setSchedule','endSchedule','addException','voidException')
      THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END IF;
    -- The closed input: no instant, actor or company is ever client input.
    allowed := CASE command WHEN 'setSchedule' THEN ARRAY['recordId','patternId','effectiveFrom','cycleStart']
      WHEN 'endSchedule' THEN ARRAY['recordId','lastDay']
      WHEN 'addException' THEN ARRAY['recordId','civilDate','kind','start','end','unpaidBreakMinutes','reason']
      ELSE ARRAY['recordId','civilDate','reason'] END;
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
      OR jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string'
      OR EXISTS (SELECT FROM jsonb_each(input) f WHERE jsonb_typeof(f.value) NOT IN ('string','null','number'))
      THEN RAISE EXCEPTION 'schedule.inputRefused'; END IF;
    record_key := (input->>'recordId')::uuid;
    digest := encode(sha256(convert_to(input::text,'UTF8')),'hex');
    -- A double tap serializes on the key first, then replays the receipt.
    PERFORM pg_advisory_xact_lock(hashtextextended('schedule:'||t::text||e::text||key::text,0));
    -- The company is the worker record's own, read under lock; a shared type has none.
    storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
    IF spec IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END IF;
    -- The worker link (the person the record names), read with the row.
    SELECT value INTO rel FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId'=binding->>'workerRelationId' AND value->>'sourceEntityId'=binding->>'entityId';
    IF rel IS NULL OR rel->'relationColumn'->>'physicalName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END IF;
    -- STRICT: a record id stored in two companies (the primary key allows it)
    -- raises too_many_rows, which ends as endpointUnavailable below; no row
    -- is ever picked silently.
    EXECUTE format('SELECT %s,archived_at,%I,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
      CASE WHEN spec ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END,rel->'relationColumn'->>'physicalName',spec->>'physicalTableName')
      INTO STRICT company,archived,person,present USING t,e,record_key;
    IF present IS DISTINCT FROM true THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END IF;
    -- The policy epoch, then manage and the record's read permission in the
    -- worker's company; a shared worker needs them tenant-wide (A10).
    IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
      THEN RAISE EXCEPTION 'schedule.stalePolicy'; END IF;
    IF NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId')
      THEN RAISE EXCEPTION 'schedule.notPermitted'; END IF;
    SELECT * INTO prior FROM platform.work_schedule_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
    IF FOUND THEN
      IF (prior.actor_id,prior.operation_id,prior.input_digest,prior.release_id) IS DISTINCT FROM (principal,action,digest,r)
        THEN RAISE EXCEPTION 'schedule.requestKeyConflict'; END IF;
      RETURN prior.result; END IF;
    IF archived IS NOT NULL THEN RAISE EXCEPTION 'schedule.recordArchived'; END IF;
    -- One lock per worker, across every company (C9's race).
    INSERT INTO platform.work_schedule_workers VALUES (t,e,binding->>'entityId',record_key) ON CONFLICT DO NOTHING;
    PERFORM 1 FROM platform.work_schedule_workers
      WHERE (tenant_id,environment_id,worker_entity_id,worker_record_id)=(t,e,binding->>'entityId',record_key) FOR UPDATE;
    at_now := date_trunc('second',north_star_internal.schedule_now());
    IF command = 'setSchedule' THEN
      IF jsonb_typeof(input->'patternId') IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'schedule.inputRefused'; END IF;
      SELECT value INTO pat FROM jsonb_array_elements(coalesce(storage->'shiftPatterns','[]')) WHERE value->>'patternId'=input->>'patternId';
      IF pat IS NULL THEN RAISE EXCEPTION 'schedule.inputRefused'; END IF;
      IF (pat->>'retired')::boolean THEN RAISE EXCEPTION 'schedule.patternRetired'; END IF;
      from_day := north_star_internal.schedule_date(input->'effectiveFrom');
      IF from_day IS NULL THEN RAISE EXCEPTION 'schedule.dateRequired'; END IF;
      cycle := north_star_internal.schedule_date(input->'cycleStart');
      -- A cycle of whole weeks (7, 14, 21 ... days) puts day 1 on a Monday:
      -- by default the Monday on or before the start, and a stated cycle start
      -- must be a Monday. Any other length starts its day 1 on the start.
      IF (pat->>'cycleDays')::integer % 7 = 0 THEN
        IF cycle IS NULL THEN cycle := from_day - (extract(isodow FROM from_day)::integer - 1); END IF;
        IF extract(isodow FROM cycle) <> 1 THEN RAISE EXCEPTION 'schedule.cycleStartInvalid'; END IF;
      ELSE cycle := coalesce(cycle,from_day); END IF;
      IF north_star_internal.schedule_zone(t,e,company,from_day) IS NULL THEN RAISE EXCEPTION 'schedule.calendarMissing'; END IF;
      -- Ruling 6a: the end is never client input. A schedule set before the
      -- worker's next later schedule stops the day before that one starts.
      SELECT min(h.effective_from) INTO to_day FROM platform.work_schedule_heads h
        WHERE (h.tenant_id,h.environment_id,h.worker_entity_id,h.worker_record_id)=(t,e,binding->>'entityId',record_key)
          AND h.state <> 'withdrawn' AND h.effective_from > from_day;
      -- Ruling 6b: one schedule per person. When the record names a person,
      -- no other worker record naming that person (any type with Shifts, any
      -- company of the tenant) may have a schedule over these dates. One lock
      -- per person serializes two records of the same person.
      IF person IS NOT NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('schedule-person:'||t::text||e::text||person::text,0));
        other_detail := north_star_internal.schedule_person_other(t,e,r,binding->>'entityId',record_key,person,rel->>'targetEntityId',from_day,to_day);
        IF other_detail IS NOT NULL THEN
          refusal_detail := other_detail - 'overlapFrom' - 'overlapTo';
          RAISE EXCEPTION 'schedule.personHasSchedule'; END IF; END IF;
      schedule := gen_random_uuid(); rev := 1; subject := schedule; record_type := 'schedule';
      INSERT INTO platform.work_schedule_revisions VALUES (t,e,schedule,1,binding->>'blockId',binding->>'entityId',record_key,company,
        from_day,to_day,pat->>'patternId',pat->>'revision',
        jsonb_build_object('label',pat->'label','cycleDays',pat->'cycleDays','shifts',pat->'shifts'),cycle,'active',
        principal,at_now,NULL,r,key,receipt); BEGIN
        INSERT INTO platform.work_schedule_heads VALUES (t,e,schedule,1,binding->>'blockId',binding->>'entityId',record_key,company,
          from_day,to_day,pat->>'patternId',jsonb_build_object('label',pat->'label','cycleDays',pat->'cycleDays','shifts',pat->'shifts'),cycle,'active');
      EXCEPTION WHEN exclusion_violation THEN RAISE EXCEPTION 'schedule.overlapsExisting'; END;
      changes := jsonb_build_array(north_star_internal.schedule_change('revision',NULL,to_jsonb(1)),
        north_star_internal.schedule_change('state',NULL,to_jsonb('active'::text)));
      result := jsonb_build_object('scheduleId',schedule,'revision',1,'patternLabel',pat->>'label',
        'effectiveFrom',from_day,'effectiveTo',to_day,'cycleStart',cycle);
    ELSIF command = 'endSchedule' THEN
      last_day := north_star_internal.schedule_date(input->'lastDay');
      IF last_day IS NULL THEN RAISE EXCEPTION 'schedule.dateRequired'; END IF;
      -- The schedule on that day; else the next one that has not started.
      SELECT * INTO head FROM platform.work_schedule_heads
        WHERE (tenant_id,environment_id,worker_entity_id,worker_record_id)=(t,e,binding->>'entityId',record_key)
          AND daterange(effective_from,effective_to,'[)') @> last_day FOR UPDATE;
      IF NOT FOUND THEN
        SELECT * INTO head FROM platform.work_schedule_heads
          WHERE (tenant_id,environment_id,worker_entity_id,worker_record_id)=(t,e,binding->>'entityId',record_key)
            AND state <> 'withdrawn' AND effective_from > last_day
          ORDER BY effective_from LIMIT 1 FOR UPDATE; END IF;
      IF head.schedule_id IS NULL THEN RAISE EXCEPTION 'schedule.noSchedule'; END IF;
      today := (at_now AT TIME ZONE coalesce(north_star_internal.schedule_zone(t,e,head.company_id,(at_now AT TIME ZONE 'UTC')::date),'UTC'))::date;
      rev := head.revision + 1; subject := head.schedule_id; record_type := 'schedule';
      IF head.effective_from > today AND last_day < head.effective_from THEN
        -- Ruling 6(b): a schedule that has not started yet, and whose last day
        -- falls before its start, is withdrawn: its range becomes empty, so it
        -- leaves the exclusion; history is kept. A last day on or after the
        -- start ends it normally (a not-started schedule may end ahead).
        to_day := head.effective_from; kind := 'withdrawn';
      ELSE
        IF head.effective_from > last_day THEN RAISE EXCEPTION 'schedule.noSchedule'; END IF;
        IF head.effective_to IS NOT NULL AND last_day + 1 >= head.effective_to THEN RAISE EXCEPTION 'schedule.alreadyEnded'; END IF;
        to_day := last_day + 1; kind := 'ended'; END IF;
      INSERT INTO platform.work_schedule_revisions
        SELECT t,e,v.schedule_id,rev,v.block_id,v.worker_entity_id,v.worker_record_id,v.company_id,v.effective_from,to_day,
          v.pattern_id,v.pattern_revision,v.pattern,v.cycle_start,kind,principal,at_now,NULL,r,key,receipt
        FROM platform.work_schedule_revisions v WHERE (v.tenant_id,v.environment_id,v.schedule_id,v.revision)=(t,e,head.schedule_id,head.revision);
      UPDATE platform.work_schedule_heads SET revision=rev,effective_to=to_day,state=kind
        WHERE (tenant_id,environment_id,schedule_id)=(t,e,head.schedule_id);
      changes := jsonb_build_array(north_star_internal.schedule_change('revision',to_jsonb(head.revision),to_jsonb(rev)),
        north_star_internal.schedule_change('state',to_jsonb(head.state),to_jsonb(kind)),
        north_star_internal.schedule_change('effectiveTo',coalesce(to_jsonb(head.effective_to),'null'::jsonb),to_jsonb(to_day)));
      result := jsonb_build_object('scheduleId',head.schedule_id,'revision',rev,'effectiveFrom',head.effective_from,
        'effectiveTo',to_day,'lastDay',CASE WHEN kind = 'ended' THEN last_day END,'state',kind);
    ELSE
      on_day := north_star_internal.schedule_date(input->'civilDate');
      IF on_day IS NULL THEN RAISE EXCEPTION 'schedule.dateRequired'; END IF;
      why := btrim(coalesce(input->>'reason',''));
      IF why = '' THEN RAISE EXCEPTION 'schedule.reasonRequired'; END IF;
      IF char_length(why) > 200 OR why ~ '[\x01-\x1f\x7f\u0080-\u009f؜‎‏‪-‮⁦-⁩]'
        THEN RAISE EXCEPTION 'schedule.inputRefused'; END IF;
      IF north_star_internal.schedule_zone(t,e,company,on_day) IS NULL THEN RAISE EXCEPTION 'schedule.calendarMissing'; END IF;
      IF command = 'addException' THEN
        kind := input->>'kind';
        IF kind IS NULL OR kind NOT IN ('extra','off','replace') THEN RAISE EXCEPTION 'schedule.inputRefused'; END IF;
        sw := north_star_internal.schedule_wall(input->'start'); ew := north_star_internal.schedule_wall(input->'end');
        IF kind = 'off' THEN
          IF sw IS NOT NULL OR ew IS NOT NULL THEN RAISE EXCEPTION 'schedule.offHasNoTimes'; END IF;
          unpaid := 0;
        ELSE
          IF sw IS NULL OR ew IS NULL THEN RAISE EXCEPTION 'schedule.timesRequired'; END IF;
          IF input->'unpaidBreakMinutes' IS NULL OR jsonb_typeof(input->'unpaidBreakMinutes') = 'null'
            OR btrim(input->>'unpaidBreakMinutes') = '' THEN unpaid := 0;
          ELSIF btrim(input->>'unpaidBreakMinutes') ~ '^\d{1,3}$' THEN unpaid := btrim(input->>'unpaidBreakMinutes')::integer;
          ELSE RAISE EXCEPTION 'schedule.breakInvalid'; END IF;
          IF unpaid > 120 OR (CASE WHEN ew > sw THEN ew - sw ELSE ew - sw + interval '24 hours' END) < interval '15 minutes'
            OR make_interval(mins => unpaid) >= (CASE WHEN ew > sw THEN ew - sw ELSE ew - sw + interval '24 hours' END)
            THEN RAISE EXCEPTION 'schedule.breakInvalid'; END IF; END IF;
        subject := gen_random_uuid(); rev := 1; record_type := 'shiftChange';
        changes := jsonb_build_array(north_star_internal.schedule_change('kind',NULL,to_jsonb(kind)),
          north_star_internal.schedule_change('civilDate',NULL,to_jsonb(on_day)));
        INSERT INTO platform.work_schedule_exceptions VALUES (t,e,subject,binding->>'blockId',binding->>'entityId',record_key,company,
          on_day,kind,sw,ew,unpaid,why,NULL,principal,at_now,r,key,receipt);
        result := jsonb_build_object('exceptionId',subject,'civilDate',on_day,'kind',kind,
          'start',to_char(sw,'HH24:MI'),'end',to_char(ew,'HH24:MI'),'unpaidBreakMinutes',unpaid);
      ELSE
        -- Remove: every live change of that day is voided by its own row. The
        -- evidence names each change voided (its id), on the worker's record.
        WITH voiding AS (
          INSERT INTO platform.work_schedule_exceptions
            SELECT t,e,gen_random_uuid(),x.block_id,x.worker_entity_id,x.worker_record_id,x.company_id,x.civil_date,'void',NULL,NULL,0,
              why,x.exception_id,principal,at_now,r,key,receipt
            FROM platform.work_schedule_exceptions x
            WHERE (x.tenant_id,x.environment_id,x.worker_entity_id,x.worker_record_id,x.civil_date)=(t,e,binding->>'entityId',record_key,on_day)
              AND x.kind <> 'void'
              AND NOT EXISTS (SELECT FROM platform.work_schedule_exceptions v WHERE (v.tenant_id,v.environment_id,v.voids)=(t,e,x.exception_id))
            RETURNING voids)
        SELECT jsonb_agg(to_jsonb(voids::text) ORDER BY voids) INTO voided FROM voiding;
        IF voided IS NULL THEN RAISE EXCEPTION 'schedule.noChangeThatDay'; END IF;
        subject := record_key; rev := 1; record_type := 'shiftChanges';
        changes := jsonb_build_array(north_star_internal.schedule_change('voided',NULL,voided));
        result := jsonb_build_object('civilDate',on_day,'voided',jsonb_array_length(voided),'voidedChangeIds',voided); END IF; END IF;
    payload := jsonb_build_object('operation',command,'recordId',record_key,'subjectId',subject,'revision',rev)
      || CASE WHEN command = 'voidException' THEN jsonb_build_object('voidedChangeIds',voided) ELSE '{}'::jsonb END;
    RETURN north_star_internal.schedule_evidence(t,e,r,actor,action,key,digest,receipt,record_type,subject,rev,changes,at_now,payload,
      result || jsonb_build_object('operation',command,'recordId',record_key));
  EXCEPTION
    WHEN raise_exception THEN IF SQLERRM LIKE 'schedule.%' THEN
      IF SQLERRM IN ('schedule.evidenceMismatch','schedule.historyImmutable') THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM) || refusal_detail; END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation THEN RAISE EXCEPTION 'schedule.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_apply(uuid,bigint,text,uuid,jsonb,jsonb) FROM PUBLIC;

-- The record-page Task path: the gateway has already checked the operation's
-- permission; the writer checks it again in SQL.
CREATE FUNCTION platform.schedule_apply(r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT north_star_internal.schedule_apply(r,expected_fence,action,key,input,actor) $$;
REVOKE ALL ON FUNCTION platform.schedule_apply(uuid,bigint,text,uuid,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_apply(uuid,bigint,text,uuid,jsonb,jsonb) TO north_star_runtime;

-- One worker's schedules, changes and the shifts of `days` civil days from
-- `from_date`, as the Shifts list and My shifts show them.
CREATE FUNCTION north_star_internal.schedule_view(t uuid,e uuid,entity text,record uuid,from_date date,days integer) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'schedules',coalesce((SELECT jsonb_agg(jsonb_build_object('scheduleId',h.schedule_id,'revision',h.revision,
        'patternLabel',h.pattern->>'label','effectiveFrom',h.effective_from,'effectiveTo',h.effective_to,
        'cycleStart',h.cycle_start,'state',h.state) ORDER BY h.effective_from DESC, h.state = 'withdrawn', h.schedule_id)
      FROM platform.work_schedule_heads h
      WHERE (h.tenant_id,h.environment_id,h.worker_entity_id,h.worker_record_id)=(t,e,entity,record)),'[]'::jsonb),
    'changes',coalesce((SELECT jsonb_agg(jsonb_build_object('exceptionId',x.exception_id,'civilDate',x.civil_date,'kind',x.kind,
        'start',to_char(x.start_wall,'HH24:MI'),'end',to_char(x.end_wall,'HH24:MI'),
        'unpaidBreakMinutes',x.unpaid_break_minutes,'reason',x.reason) ORDER BY x.civil_date, x.recorded_at)
      FROM platform.work_schedule_exceptions x
      WHERE (x.tenant_id,x.environment_id,x.worker_entity_id,x.worker_record_id)=(t,e,entity,record)
        AND x.kind <> 'void' AND x.civil_date >= from_date - 31
        AND NOT EXISTS (SELECT FROM platform.work_schedule_exceptions v WHERE (v.tenant_id,v.environment_id,v.voids)=(t,e,x.exception_id))),'[]'::jsonb),
    'shifts',coalesce((SELECT jsonb_agg(jsonb_build_object('civilDate',s.civil_date,'startAt',s.start_at,'endAt',s.end_at,
        'text',to_char(s.start_at AT TIME ZONE s.zone,'Dy FMDD Mon HH24:MI')||'–'||to_char(s.end_at AT TIME ZONE s.zone,'HH24:MI'),
        'label',s.label,'source',s.source,'unpaidBreakMinutes',s.unpaid) ORDER BY s.start_at)
      FROM north_star_internal.schedule_shifts(t,e,entity,record,from_date,from_date + days) s),'[]'::jsonb)) $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_view(uuid,uuid,text,uuid,date,integer) FROM PUBLIC;

-- The schedule block of a record type in the pinned release, or NULL.
CREATE FUNCTION north_star_internal.schedule_binding(t uuid,e uuid,r uuid,entity text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT value->'workSchedule' FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
   WHERE value->>'lifecycle'='active' AND value->'workSchedule'->>'bindingVersion'='schedule.work/v1'
     AND value->'workSchedule'->>'entityId'=entity AND value->'workSchedule'->>'operation'='setSchedule' LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.schedule_binding(uuid,uuid,uuid,text) FROM PUBLIC;

-- The Shifts list of one record (A11): tenant and environment from the
-- trusted settings; the permission must be the block's own Shifts read
-- permission, held in the record's company (tenant-wide for a shared worker).
-- Today and the next 13 days, in the worker's calendar zone.
CREATE FUNCTION platform.schedule_for_record(r uuid,permission text,entity text,record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; b jsonb; spec jsonb;
  company uuid; present boolean; zone text; today date; n bigint; BEGIN
  b := north_star_internal.schedule_binding(t,e,r,entity);
  IF p IS NULL OR b IS NULL OR b->>'shiftsReadPermission' IS DISTINCT FROM permission THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
  SELECT value INTO spec FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'entities')
    WHERE value->>'entityId'=entity AND value->>'lifecycle'='active';
  IF spec IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
  -- Exactly one row with this id: an id stored in two companies is refused.
  EXECUTE format('SELECT (array_agg(%s))[1],count(*)=1,count(*) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
    CASE WHEN spec ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END,spec->>'physicalTableName')
    INTO company,present,n USING t,e,record;
  IF n <> 1 THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
  IF present IS DISTINCT FROM true OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity)
    OR NOT north_star_internal.time_holds(t,e,p,company,b->>'recordReadPermission',entity)
    THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
  zone := north_star_internal.schedule_zone(t,e,company,(north_star_internal.schedule_now() AT TIME ZONE 'UTC')::date);
  today := (north_star_internal.schedule_now() AT TIME ZONE coalesce(zone,'UTC'))::date;
  RETURN north_star_internal.schedule_view(t,e,entity,record,today,14) || jsonb_build_object('today',today); END $$;
REVOKE ALL ON FUNCTION platform.schedule_for_record(uuid,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_for_record(uuid,text,text,uuid) TO north_star_runtime;

-- My shifts: the signed-in person's own shifts, through every record of a
-- type with Shifts whose worker link names the worker the sign-in is linked
-- to. No permission beyond being that person; nothing about anyone else.
-- The link is resolved without a lock (staff_linked_record_read), so the
-- read runs inside a READ ONLY snapshot.
CREATE FUNCTION platform.schedule_my_shifts(r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; me record; storage jsonb; b jsonb;
  spec jsonb; rel jsonb; rec record; zone text; today date; out jsonb := '[]'::jsonb; BEGIN
  IF p IS NULL THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
  SELECT l.entity_id,l.record_id INTO me FROM north_star_internal.staff_linked_record_read() l;
  IF me.record_id IS NULL THEN RETURN jsonb_build_object('linked',false,'people','[]'::jsonb); END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  FOR b IN SELECT DISTINCT value->'workSchedule' FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
      WHERE value->>'lifecycle'='active' AND value->'workSchedule'->>'bindingVersion'='schedule.work/v1'
        AND value->'workSchedule'->>'operation'='setSchedule' LOOP
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=b->>'entityId' AND value->>'lifecycle'='active';
    SELECT value INTO rel FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId'=b->>'workerRelationId' AND value->>'sourceEntityId'=b->>'entityId' AND value->>'targetEntityId'=me.entity_id;
    CONTINUE WHEN spec IS NULL OR rel IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$'
      OR rel->'relationColumn'->>'physicalName' !~ '^[a-z_][a-z0-9_]{0,62}$';
    -- A record whose id is stored in more than one company is left out: its
    -- schedules cannot be told apart from the other row's.
    FOR rec IN EXECUTE format('SELECT m.record_id,%s AS company FROM north_star_module.%I m WHERE m.tenant_id=$1 AND m.environment_id=$2 AND m.%I=$3 AND m.archived_at IS NULL
          AND (SELECT count(*) FROM north_star_module.%I o WHERE o.tenant_id=$1 AND o.environment_id=$2 AND o.record_id=m.record_id)=1 ORDER BY m.record_id',
        CASE WHEN spec ? 'legalEntity' THEN 'm.legal_entity_id' ELSE 'NULL::uuid' END,spec->>'physicalTableName',rel->'relationColumn'->>'physicalName',spec->>'physicalTableName')
      USING t,e,me.record_id LOOP
      zone := north_star_internal.schedule_zone(t,e,rec.company,(north_star_internal.schedule_now() AT TIME ZONE 'UTC')::date);
      today := (north_star_internal.schedule_now() AT TIME ZONE coalesce(zone,'UTC'))::date;
      out := out || jsonb_build_array(north_star_internal.schedule_view(t,e,b->>'entityId',rec.record_id,today,14)
        || jsonb_build_object('entityId',b->>'entityId','recordId',rec.record_id,'sectionLabel',b->>'sectionLabel','today',today)); END LOOP; END LOOP;
  RETURN jsonb_build_object('linked',true,'people',out); END $$;
REVOKE ALL ON FUNCTION platform.schedule_my_shifts(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_my_shifts(uuid) TO north_star_runtime;

-- The on-shift windows of up to 20 workers over up to 31 civil days, merged
-- (A9). For slice 2's desk shading and Hold warnings. A11: tenant and
-- environment from the trusted settings; a caller who holds both the block's
-- Shifts read permission and the record's read permission in the worker
-- record's own company (read from its row, as schedule_for_record) gets each
-- shift's label; any other caller of the tenant gets bare intervals, never a
-- label, a reason or a pattern. A date that is not finite, or a worker key
-- that is not an entity id and a record uuid, is refused (readRefused).
CREATE FUNCTION platform.schedule_windows(r uuid,workers jsonb,from_date date,days integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; w jsonb; b jsonb; spec jsonb;
  storage jsonb; company uuid; present boolean; n bigint; record uuid; reader boolean; out jsonb := '[]'::jsonb; BEGIN
  IF p IS NULL OR jsonb_typeof(workers) IS DISTINCT FROM 'array' OR jsonb_array_length(workers) > 20
    OR days IS NULL OR days NOT BETWEEN 1 AND 31 OR from_date IS NULL OR NOT isfinite(from_date)
    OR from_date NOT BETWEEN date '1900-01-01' AND date '9999-11-30'
    OR EXISTS (SELECT FROM jsonb_array_elements(workers) k WHERE jsonb_typeof(k.value) IS DISTINCT FROM 'object'
      OR jsonb_typeof(k.value->'entityId') IS DISTINCT FROM 'string' OR jsonb_typeof(k.value->'recordId') IS DISTINCT FROM 'string'
      OR k.value->>'recordId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  FOR w IN SELECT value FROM jsonb_array_elements(workers) LOOP
    b := north_star_internal.schedule_binding(t,e,r,w->>'entityId');
    IF b IS NULL THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
    record := (w->>'recordId')::uuid;
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=w->>'entityId' AND value->>'lifecycle'='active';
    IF spec IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
    company := NULL; present := NULL;
    -- An id stored in two companies is refused, never answered from one row.
    EXECUTE format('SELECT (array_agg(%s))[1],count(*)=1,count(*) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      CASE WHEN spec ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END,spec->>'physicalTableName')
      INTO company,present,n USING t,e,record;
    IF n > 1 THEN RAISE EXCEPTION 'schedule.readRefused'; END IF;
    reader := present IS NOT DISTINCT FROM true
      AND north_star_internal.time_holds(t,e,p,company,b->>'shiftsReadPermission',w->>'entityId')
      AND north_star_internal.time_holds(t,e,p,company,b->>'recordReadPermission',w->>'entityId');
    out := out || jsonb_build_array(jsonb_build_object('entityId',w->>'entityId','recordId',record,
      'intervals',coalesce((SELECT jsonb_agg(jsonb_build_object('startAt',m.start_at,'endAt',m.end_at) ORDER BY m.start_at)
        FROM north_star_internal.schedule_merged(t,e,w->>'entityId',record,from_date,from_date + days) m),'[]'::jsonb),
      'shifts',CASE WHEN reader THEN coalesce((SELECT jsonb_agg(jsonb_build_object('startAt',s.start_at,'endAt',s.end_at,'label',s.label) ORDER BY s.start_at)
        FROM north_star_internal.schedule_shifts(t,e,w->>'entityId',record,from_date,from_date + days) s),'[]'::jsonb) ELSE NULL END)); END LOOP;
  RETURN out; END $$;
REVOKE ALL ON FUNCTION platform.schedule_windows(uuid,jsonb,date,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.schedule_windows(uuid,jsonb,date,integer) TO north_star_runtime;
