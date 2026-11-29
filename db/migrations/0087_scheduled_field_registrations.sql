-- X4-DATE-TRIGGERS (ADR-0073 A1 scheduledOnField). Number provisional:
-- renumbered at merge by scripts/renumber-migrations.mjs.
--
-- A workflow fires when a record's date or date-time field, moved by an
-- offset, is reached. Two phases (ADR-0073 A1 "A scheduled trigger has two
-- phases"):
--
-- 1. Registration. One platform-owned row per (tenant, environment, company,
--    workflow, record, field, anchor generation 0): the occurrence key. It is
--    derived by the scoped worker from the STORED value, through the definer
--    page below, so a value arms whoever stored it (form, API, assistant,
--    import, workflow, or a capability executor that writes the row with no
--    change document of its own) and nothing is added to a record writer. A changed value, an archive,
--    a changed offset or a trigger that comes back re-derives it; a skip never
--    consumes the key; once fired it never changes again.
-- 2. Firing. The definer below locks the registration, then the record (the
--    one global order), re-reads the stored value and names one occurrence of
--    kind 'scheduled' in 0070's table, only when the value is unchanged and the
--    record is live. From there the occurrence reuses 0070's disposition, start
--    key, trigger scope, approval worklist and staff Retry unchanged: one
--    occurrence per registration, so exactly one run per record per field.
--
-- Attribution (fix rounds F1/N1, X4-check 2 and fix round 3): the source of
-- a scheduled occurrence is the write that set the stored anchor
-- (`workflow_anchor_write`): the latest SUCCEEDED change document of the
-- record, in its own company (change documents carry no company, so a
-- document is attributed only while no other company stores a record with
-- that id), whose change for the field moved its value (R2: a resave of the
-- same value is no change), provided the value it wrote is the value stored.
-- Unrelated later writes, documented or an engine's, never discard it (R3).
-- Its principal is the trigger principal and its causation bounds loops. Any
-- other anchor (an engine wrote it) still arms: the run is attributed to the
-- workflow's own automation principal, with source 'engine write', no source
-- event and no causation. The firing definer locks the record, then re-reads
-- the anchor's write in its own statement (R4).
--
-- Past dates (fix round 3, R1): a lagging worker never silently skips a
-- reminder. A registration is 'past' ('already-past') only when the write
-- that changed the value is positively identified and committed after the
-- due instant; the activation rule ('pre-activation') is unchanged. Every
-- other registration arms and fires, late if its instant has passed, and a
-- late firing is marked ('started.late' and the like) on the registration.

-- The activation capture time, against which "pre-activation" is judged.
ALTER TABLE platform.workflow_activation_watermarks
  ADD COLUMN captured_at timestamptz NOT NULL DEFAULT clock_timestamp();

-- The anchor write is found by (record type, record, revision).
CREATE INDEX trust_business_change_documents_record_revision_idx
  ON platform.trust_business_change_documents (tenant_id, environment_id, record_type, record_id, revision);

-- A definition names its anchor field and what its instant is derived from.
-- Earlier members keep their digest and binding bytes (appended only when
-- present, as 0077 did for the fact).
ALTER TABLE platform.workflow_definitions
  ADD COLUMN field_id text CHECK (field_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  ADD COLUMN schedule jsonb CHECK (
    schedule IS NULL OR (jsonb_typeof(schedule) = 'object'
      AND jsonb_typeof(schedule->'fieldContract') = 'object' AND jsonb_typeof(schedule->'offset') = 'object')),
  DROP CONSTRAINT workflow_definitions_record_trigger_shape,
  ADD CONSTRAINT workflow_definitions_record_trigger_shape CHECK (
    CASE event_type
      WHEN 'northstar.runtime:event.record-created'
        THEN record_type IS NOT NULL AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
          AND field_id IS NULL AND schedule IS NULL
      WHEN 'northstar.runtime:event.record-transitioned'
        THEN record_type IS NOT NULL AND to_state IS NOT NULL AND from_state IS DISTINCT FROM to_state
          AND fact_id IS NULL AND field_id IS NULL AND schedule IS NULL
      WHEN 'northstar.runtime:event.engine-fact-changed'
        THEN record_type IS NOT NULL AND fact_id IS NOT NULL AND to_state IS NOT NULL
          AND from_state IS DISTINCT FROM to_state AND field_id IS NULL AND schedule IS NULL
      WHEN 'northstar.runtime:event.field-date-reached'
        THEN record_type IS NOT NULL AND field_id IS NOT NULL AND schedule IS NOT NULL
          AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
      ELSE record_type IS NULL AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
        AND field_id IS NULL AND schedule IS NULL END);

CREATE OR REPLACE FUNCTION platform.workflow_definition_digest(definition platform.workflow_definitions)
RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT encode(sha256(convert_to((jsonb_build_array(
    definition.tenant_id, definition.environment_id, definition.release_id, definition.workflow_id,
    definition.event_type, definition.body_digest, definition.executable_digest, definition.sdk_digest,
    definition.engine_build, definition.host_version, definition.sdk_version,
    definition.automation_principal_id, definition.authored_by, definition.grants
  ) || CASE WHEN definition.record_type IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(definition.record_type) END
    || CASE WHEN definition.to_state IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(definition.to_state, definition.from_state) END
    || CASE WHEN definition.fact_id IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(definition.fact_id) END
    || CASE WHEN definition.field_id IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(definition.field_id, definition.schedule) END)::text, 'UTF8')), 'hex')
$$;

CREATE OR REPLACE FUNCTION platform.workflow_bind_release_approval() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$ BEGIN
  SELECT jsonb_object_agg(d.workflow_id, jsonb_build_object(
           'digest', e.binding_digest, 'eventType', d.event_type,
           'unattendedOperations', e.unattended_operations
         ) || CASE WHEN d.record_type IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object('recordType', d.record_type) END
           || CASE WHEN d.to_state IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object('toState', d.to_state)
                        || CASE WHEN d.from_state IS NULL THEN '{}'::jsonb
                                ELSE jsonb_build_object('fromState', d.from_state) END END
           || CASE WHEN d.fact_id IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object('factId', d.fact_id) END
           || CASE WHEN d.field_id IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object('fieldId', d.field_id, 'schedule', d.schedule) END)
    INTO NEW.workflow_definition_bindings
    FROM platform.workflow_verification_evidence AS e
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) =
         (e.tenant_id, e.environment_id, e.verified_release_id, e.workflow_id)
     AND e.binding_digest = platform.workflow_definition_digest(d)
    JOIN platform.tenant_releases AS r
      ON (r.tenant_id, r.environment_id, r.release_id, r.verification_evidence_id, r.content_hash) =
         (e.tenant_id, e.environment_id, e.verified_release_id, e.verification_evidence_id, e.verified_release_root)
   WHERE (e.tenant_id, e.environment_id, e.verification_evidence_id, e.verified_release_id, e.verified_release_root) =
         (NEW.tenant_id, NEW.environment_id, NEW.verification_evidence_id,
           NEW.target_release_id, encode(NEW.target_manifest_root, 'hex'));
  RETURN NEW; END
$$;

CREATE TABLE platform.workflow_date_registrations (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  registration_id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  workflow_id text NOT NULL,
  record_type text NOT NULL CHECK (record_type ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  record_id uuid NOT NULL,
  field_id text NOT NULL CHECK (field_id ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  -- ADR-0073 A1: the stored cycle of a genuinely recurring source; 0 in v1, so
  -- a record fires once per field even if its date is edited after it fired.
  anchor_generation integer NOT NULL DEFAULT 0 CHECK (anchor_generation = 0),
  -- 'invalid' (fix round F2): the stored value has no representable instant
  -- (out of range, a zone the runtime cannot convert, or a row the database
  -- refused); the reason names which. It re-derives when the value moves.
  status text NOT NULL CHECK (status IN ('armed', 'past', 'unarmed', 'invalid', 'closed', 'fired')),
  reason text,
  anchor text,
  archived boolean NOT NULL,
  record_revision bigint NOT NULL,
  schedule_digest text NOT NULL CHECK (schedule_digest ~ '^[0-9a-f]{64}$'),
  anchor_at timestamptz,
  due_at timestamptz,
  time_zone text,
  day_boundary time without time zone,
  calendar_id uuid,
  calendar_version integer,
  tzdb_version text NOT NULL,
  boundary_rule text NOT NULL,
  -- Fix round 3 (R1): when the identified write that changed the anchor
  -- committed (the source document's time); NULL for an engine write, whose
  -- time is never guessed: it arms.
  entered_at timestamptz,
  -- R3: the record revision of the write that set the anchor (the source
  -- document's revision, or the revision an engine write was seen at); it is
  -- kept across unrelated later writes.
  anchor_revision bigint NOT NULL,
  source_change_document_id uuid,
  source text NOT NULL CHECK (source IN ('change document', 'engine write')),
  cause_workflow_id text,
  cause_depth integer,
  release_id uuid NOT NULL,
  fence bigint NOT NULL,
  derived_at timestamptz NOT NULL,
  fired_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, registration_id),
  -- The occurrence key (ADR-0073 A1): no revision, timer, deadline or fence.
  CONSTRAINT workflow_date_registrations_occurrence_key UNIQUE
    (tenant_id, environment_id, company_id, workflow_id, record_id, field_id, anchor_generation),
  CONSTRAINT workflow_date_registrations_scope_key UNIQUE
    (tenant_id, environment_id, registration_id, company_id, record_type, record_id, workflow_id),
  CONSTRAINT workflow_date_registrations_occurrence_target UNIQUE
    (tenant_id, environment_id, registration_id, company_id, record_type, record_id),
  CONSTRAINT workflow_date_registrations_armed CHECK (
    status NOT IN ('armed', 'fired')
    OR (anchor IS NOT NULL AND due_at IS NOT NULL AND NOT archived)),
  CONSTRAINT workflow_date_registrations_source CHECK (
    (source = 'change document') = (source_change_document_id IS NOT NULL)
    AND (source = 'change document') = (entered_at IS NOT NULL)),
  CONSTRAINT workflow_date_registrations_fired CHECK ((status = 'fired') = (fired_at IS NOT NULL)),
  CONSTRAINT workflow_date_registrations_reason CHECK ((status = 'armed') = (reason IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);
CREATE INDEX workflow_date_registrations_due_idx
  ON platform.workflow_date_registrations (tenant_id, environment_id, due_at, registration_id)
  WHERE status = 'armed';

-- A fired registration never changes again, and only a named occurrence fires
-- one: the worker cannot mark a registration fired without the definer below.
CREATE FUNCTION north_star_internal.workflow_date_registration_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'fired' THEN
    RAISE EXCEPTION 'a fired date registration never changes' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.environment_id, NEW.registration_id, NEW.company_id,
       NEW.workflow_id, NEW.record_type, NEW.record_id, NEW.field_id, NEW.anchor_generation) IS DISTINCT FROM
     (OLD.tenant_id, OLD.environment_id, OLD.registration_id, OLD.company_id,
       OLD.workflow_id, OLD.record_type, OLD.record_id, OLD.field_id, OLD.anchor_generation) THEN
    RAISE EXCEPTION 'a date registration keeps its occurrence key' USING ERRCODE = 'P0001'; END IF;
  IF NEW.status = 'fired' AND NOT EXISTS (
    SELECT 1 FROM platform.record_creation_occurrences AS c
     WHERE (c.tenant_id, c.environment_id, c.registration_id) =
           (NEW.tenant_id, NEW.environment_id, NEW.registration_id)) THEN
    RAISE EXCEPTION 'a date registration fires only through its occurrence' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_date_registration_guard() FROM PUBLIC;
CREATE TRIGGER workflow_date_registration_guard BEFORE INSERT OR UPDATE ON platform.workflow_date_registrations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_date_registration_guard();

ALTER TABLE platform.workflow_date_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.workflow_date_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.workflow_date_registrations FROM PUBLIC;
CREATE POLICY workflow_scoped_worker ON platform.workflow_date_registrations TO north_star_workflow_worker
  USING (tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid)
  WITH CHECK (tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid);
GRANT SELECT, INSERT ON platform.workflow_date_registrations TO north_star_workflow_worker;
GRANT UPDATE (
  status, reason, anchor, archived, record_revision, schedule_digest, anchor_at, due_at,
  time_zone, day_boundary, calendar_id, calendar_version, tzdb_version, boundary_rule,
  entered_at, anchor_revision, source_change_document_id, source, cause_workflow_id,
  cause_depth, release_id, fence, derived_at, fired_at
) ON platform.workflow_date_registrations TO north_star_workflow_worker;
CREATE RULE workflow_date_registrations_reject_delete AS ON DELETE TO platform.workflow_date_registrations
  DO INSTEAD INSERT INTO platform.immutable_release_write_guard VALUES ('workflow_date_registrations');

-- A fourth occurrence kind: one scheduled firing of one registration. Writer
-- and fact columns are NULL for it; one occurrence per registration, ever.
ALTER TABLE platform.record_creation_occurrences
  ADD COLUMN registration_id uuid,
  DROP CONSTRAINT record_occurrences_kind_check,
  ADD CONSTRAINT record_occurrences_kind_check CHECK (kind IN ('created', 'transitioned', 'engineFact', 'scheduled')),
  DROP CONSTRAINT record_occurrences_kind_shape,
  ADD CONSTRAINT record_occurrences_kind_shape CHECK (
    CASE kind
      WHEN 'created' THEN from_state IS NULL AND to_state IS NULL
      WHEN 'scheduled' THEN from_state IS NULL AND to_state IS NULL
      ELSE from_state IS NOT NULL AND to_state IS NOT NULL AND from_state <> to_state END),
  DROP CONSTRAINT record_occurrences_source_shape,
  ADD CONSTRAINT record_occurrences_source_shape CHECK (
    CASE kind
      WHEN 'engineFact' THEN writer_xid IS NULL AND request_id IS NULL AND action_id IS NULL
        AND fact_id IS NOT NULL AND subject_id IS NOT NULL AND subject_revision IS NOT NULL
        AND invocation_id IS NOT NULL AND registration_id IS NULL
      WHEN 'scheduled' THEN writer_xid IS NULL AND request_id IS NULL AND action_id IS NULL
        AND fact_id IS NULL AND subject_id IS NULL AND subject_revision IS NULL
        AND invocation_id IS NULL AND registration_id IS NOT NULL
      ELSE writer_xid IS NOT NULL AND request_id IS NOT NULL AND action_id IS NOT NULL
        AND fact_id IS NULL AND subject_id IS NULL AND subject_revision IS NULL
        AND invocation_id IS NULL AND registration_id IS NULL END),
  ADD CONSTRAINT record_occurrences_registration_key UNIQUE (tenant_id, environment_id, registration_id),
  ADD CONSTRAINT record_occurrences_registration FOREIGN KEY
    (tenant_id, environment_id, registration_id, company_id, record_type, record_id)
    REFERENCES platform.workflow_date_registrations
      (tenant_id, environment_id, registration_id, company_id, record_type, record_id);

-- A scheduled instance whose anchor an engine wrote has no source event: it
-- names its occurrence instead (fix round F1). Every other instance keeps one.
ALTER TABLE platform.workflow_instances
  ALTER COLUMN event_id DROP NOT NULL,
  ADD CONSTRAINT workflow_instances_event_or_occurrence CHECK (
    event_id IS NOT NULL OR creation_occurrence_id IS NOT NULL);

-- The field id a change document names a field by (auditFieldId in the
-- generic writer).
CREATE FUNCTION north_star_internal.workflow_audit_field_id(field text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN length(regexp_replace(field, '[^A-Za-z0-9_.-]', '.', 'g')) <= 120
                THEN regexp_replace(field, '[^A-Za-z0-9_.-]', '.', 'g')
              ELSE 'field.' || encode(sha256(convert_to(field, 'UTF8')), 'hex') END
$$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_audit_field_id(text) FROM PUBLIC;

-- Fix round 3 (R3): the value a change document wrote is the stored anchor,
-- compared in the column's own type (so a rounded or differently written
-- instant still matches). A cleared, redacted or unparsable value never does.
-- Fix round 4: a declared (ADR-0087) date-time field records the whole
-- SavedDateTime object as the written value; its 'instant' is compared. An
-- undeclared instant field records a JSON string, compared as written.
CREATE FUNCTION north_star_internal.workflow_wrote_anchor(written jsonb, column_type text, anchor text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN written->>'state' IS DISTINCT FROM 'VALUE' OR written->>'representation' IS DISTINCT FROM 'VALUE'
      OR v.value IS NULL OR anchor IS NULL
      OR column_type NOT IN ('date', 'timestamp(0) with time zone', 'timestamp(3) with time zone')
      OR NOT pg_input_is_valid(anchor, column_type) OR NOT pg_input_is_valid(v.value, column_type)
      THEN false
    WHEN column_type = 'date' THEN v.value::date = anchor::date
    WHEN column_type = 'timestamp(0) with time zone'
      THEN v.value::timestamp(0) with time zone = anchor::timestamptz
    ELSE v.value::timestamp(3) with time zone = anchor::timestamptz END
    FROM (SELECT CASE jsonb_typeof(written->'value')
                   WHEN 'string' THEN written->>'value'
                   WHEN 'object' THEN CASE WHEN jsonb_typeof(written->'value'->'instant') = 'string'
                                           THEN written->'value'->>'instant' END END AS value) AS v
$$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_wrote_anchor(jsonb, text, text) FROM PUBLIC;

-- Fix round 3 (R2, R3): the write that set a record's stored anchor. The
-- latest SUCCEEDED change document of the record (at or below `upto`) whose
-- change for the field moved its value (a resave of the same value is no
-- change), and only when the value it wrote is the value stored: an
-- unrelated later write, documented or an engine's, never discards it, and a
-- later undocumented write that moved the value leaves no anchor write (an
-- engine write). Company attribution is the caller's (N1).
CREATE FUNCTION north_star_internal.workflow_anchor_write(
  t uuid, e uuid, kind text, record text, upto bigint, field text, column_type text, anchor text)
RETURNS TABLE (change_document_id uuid, revision bigint, recorded_at timestamptz, invocation_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT w.change_document_id, w.revision, w.recorded_at, w.invocation_id
    FROM (SELECT c.change_document_id, c.revision, c.recorded_at, c.invocation_id, moved.written
            FROM platform.trust_business_change_documents AS c
            CROSS JOIN LATERAL (
              SELECT change->'newState' AS written
                FROM jsonb_array_elements(c.changes) AS change
               WHERE change->>'fieldId' = north_star_internal.workflow_audit_field_id(field)
                 AND change->'newState' IS DISTINCT FROM change->'oldState'
               LIMIT 1) AS moved
           WHERE (c.tenant_id, c.environment_id, c.record_type, c.record_id) = (t, e, kind, record)
             AND c.invocation_outcome = 'SUCCEEDED' AND c.revision <= upto
           ORDER BY c.revision DESC, c.recorded_at DESC, c.change_document_id
           LIMIT 1) AS w
   WHERE north_star_internal.workflow_wrote_anchor(w.written, column_type, anchor)
$$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_anchor_write(uuid, uuid, text, text, bigint, text, text, text)
  FROM PUBLIC;

-- The active, verified scheduledOnField definition of one workflow, and the
-- stored column its anchor is read from. NULL when the active release does
-- not declare it (removed, never approved, or another member).
CREATE FUNCTION north_star_internal.workflow_date_source(t uuid, e uuid, workflow text)
RETURNS TABLE (release_id uuid, record_type text, field_id text, physical_table text,
  identity_column text, column_type text, anchor_sql text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.workflow_definitions; spec jsonb; column_spec jsonb; BEGIN
  SELECT definition.* INTO d
    FROM platform.active_release_pointers AS p
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence, w.release_id) =
         (p.tenant_id, p.environment_id, p.pointer_id, p.fence, p.release_id)
    JOIN platform.workflow_definitions AS definition
      ON (definition.tenant_id, definition.environment_id, definition.release_id) =
         (p.tenant_id, p.environment_id, p.release_id)
   WHERE (p.tenant_id, p.environment_id) = (t, e) AND definition.workflow_id = workflow
     AND definition.event_type = 'northstar.runtime:event.field-date-reached'
     AND w.verified_approval_binding
     AND w.definition_bindings->workflow->>'digest' = platform.workflow_definition_digest(definition)
     AND w.definition_bindings->workflow->>'fieldId' = definition.field_id
     AND w.definition_bindings->workflow->>'recordType' = definition.record_type;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT value INTO spec
    FROM jsonb_array_elements(north_star_internal.booking_projection(t, e, d.release_id, 'storageTargetPayload')->'entities')
   WHERE value->>'entityId' = d.record_type AND value->>'lifecycle' = 'active' AND value ? 'legalEntity';
  IF spec IS NULL THEN RETURN; END IF;
  SELECT value INTO column_spec FROM jsonb_array_elements(spec->'columns')
   WHERE value->>'canonicalFieldId' = d.field_id;
  IF column_spec IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT d.release_id, d.record_type, d.field_id, spec->>'physicalTableName',
    coalesce(spec->'recordIdentity'->>'column', 'record_id'), column_spec->>'postgresqlType',
    -- X4-check 4: the native value is range-checked before it is formatted
    -- (to_char overflows past year 294276 and drops the era of a BC value).
    -- Outside years 1-9999 the anchor is 'out-of-range:' and an overflow-free
    -- form of the value, so a moved value still re-derives; the row is then
    -- invalid by name, alone.
    CASE WHEN column_spec->>'postgresqlType' = 'date'
           THEN format('CASE WHEN r.%1$I >= DATE ''0001-01-01'' AND r.%1$I < DATE ''10000-01-01''
                             THEN to_char(r.%1$I, ''YYYY-MM-DD'')
                             ELSE ''out-of-range:'' || CASE WHEN isfinite(r.%1$I)
                               THEN (r.%1$I - DATE ''2000-01-01'')::text ELSE r.%1$I::text END END',
                       column_spec->>'physicalName')
         WHEN column_spec->>'postgresqlType' ~ '^timestamp\([03]\) with time zone$'
           THEN format('CASE WHEN r.%1$I >= TIMESTAMPTZ ''0001-01-01 00:00:00+00''
                              AND r.%1$I < TIMESTAMPTZ ''10000-01-01 00:00:00+00''
                             THEN to_char(r.%1$I AT TIME ZONE ''UTC'', ''YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'')
                             ELSE ''out-of-range:'' || extract(epoch FROM r.%1$I)::text END',
                       column_spec->>'physicalName') END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_date_source(uuid, uuid, text) FROM PUBLIC;

-- Phase 1: the records of one active scheduledOnField workflow whose stored
-- value, archive state, anchor write or schedule differs from their
-- registration, or that have none, in record order, bounded. For each: the
-- stored anchor (and whether it is in range), the write that set it
-- (`workflow_anchor_write`, recomputed from the stored row on every page, so
-- nothing about it is guessed from when the page ran), when that write
-- committed, its causing workflow run, whether this is the registration's
-- first derivation under this activation's schedule (the activation rule),
-- and the owning company's business calendar now. Tenant and environment
-- come only from the worker's scope.
CREATE FUNCTION platform.workflow_date_anchor_page(workflow text, schedule_digest text, page_size integer)
RETURNS TABLE (record_id uuid, company_id uuid, anchor text, anchor_in_range boolean, archived boolean,
  record_revision bigint, anchor_revision bigint, entered_at timestamptz, source_change_document_id uuid,
  cause_workflow_id text, cause_depth integer,
  time_zone text, day_boundary time without time zone, calendar_id uuid, calendar_version integer,
  registration_id uuid, backfill boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  source record; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'date registrations need a worker scope'; END IF;
  IF schedule_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'schedule digest is not a sha256'; END IF;
  SELECT * INTO source FROM north_star_internal.workflow_date_source(t, e, workflow);
  IF NOT FOUND OR source.anchor_sql IS NULL THEN RETURN; END IF;
  RETURN QUERY EXECUTE format(
    'SELECT r.%1$I, r.legal_entity_id, a.anchor, a.anchor IS NULL OR a.anchor NOT LIKE ''out-of-range:%%'',
            r.archived_at IS NOT NULL, r.revision, coalesce(w.revision, r.revision), w.recorded_at,
            w.change_document_id, cause.workflow_id, cause.causation_depth,
            cal.time_zone, cal.business_day_boundary, cal.calendar_id, cal.version, g.registration_id,
            g.registration_id IS NULL OR g.schedule_digest <> $6
              OR (g.status = ''closed'' AND g.reason = ''trigger-removed'')
       FROM north_star_module.%2$I AS r
       CROSS JOIN LATERAL (SELECT %3$s AS anchor) AS a
       -- Change documents are attributed to this company only while no other
       -- company stores a record with this id.
       CROSS JOIN LATERAL (SELECT NOT EXISTS (
         SELECT 1 FROM north_star_module.%2$I AS twin
          WHERE (twin.tenant_id, twin.environment_id, twin.%1$I) = (r.tenant_id, r.environment_id, r.%1$I)
            AND twin.legal_entity_id <> r.legal_entity_id) AS own) AS company
       LEFT JOIN platform.workflow_date_registrations AS g
         ON (g.tenant_id, g.environment_id, g.company_id, g.workflow_id, g.record_id, g.field_id, g.anchor_generation) =
            (r.tenant_id, r.environment_id, r.legal_entity_id, $3, r.%1$I, $4, 0)
       LEFT JOIN LATERAL north_star_internal.workflow_anchor_write(
         r.tenant_id, r.environment_id, $5, r.%1$I::text, r.revision, $4, $8, a.anchor) AS w ON company.own
       LEFT JOIN platform.trust_action_invocations AS invocation
         ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id) =
            (r.tenant_id, r.environment_id, w.invocation_id)
       LEFT JOIN platform.workflow_runs AS cause_run
         ON (cause_run.tenant_id, cause_run.environment_id, cause_run.run_id) =
            (invocation.tenant_id, invocation.environment_id, invocation.causation_id)
       LEFT JOIN platform.workflow_instances AS cause
         ON (cause.tenant_id, cause.environment_id, cause.instance_id, cause.workflow_id) =
            (cause_run.tenant_id, cause_run.environment_id, cause_run.instance_id, cause_run.workflow_id)
       LEFT JOIN LATERAL north_star_internal.business_calendar_at(
         r.tenant_id, r.environment_id, r.legal_entity_id, transaction_timestamp()) AS cal ON true
      WHERE r.tenant_id = $1 AND r.environment_id = $2
        AND (g.registration_id IS NULL OR (g.status <> ''fired'' AND (
             g.anchor IS DISTINCT FROM a.anchor
             OR g.source_change_document_id IS DISTINCT FROM w.change_document_id
             OR g.archived <> (r.archived_at IS NOT NULL)
             OR g.schedule_digest <> $6
             OR (g.status = ''closed'' AND g.reason = ''trigger-removed'')
             OR (g.status = ''unarmed'' AND g.reason = ''calendar.undeclared'' AND cal.calendar_id IS NOT NULL)
             OR (g.status = ''invalid''
                 AND (g.calendar_id, g.calendar_version) IS DISTINCT FROM (cal.calendar_id, cal.version)))))
      ORDER BY r.%1$I
      LIMIT least(greatest($7, 1), 256)',
    source.identity_column, source.physical_table, source.anchor_sql)
  USING t, e, workflow, source.field_id, source.record_type, schedule_digest, page_size, source.column_type; END $$;
REVOKE ALL ON FUNCTION platform.workflow_date_anchor_page(text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_date_anchor_page(text, text, integer) TO north_star_workflow_worker;

-- Phase 2: fire one armed registration. Locks the registration (the worker
-- already holds it), then the stored record (registration before record),
-- re-reads the value and names the one occurrence only when the value is
-- unchanged, the record is live in the registration's company, the active
-- release still declares the trigger on that field, and the anchor's write
-- is still the registered one. Fix round 3 (R4): the record row is locked
-- FIRST, and the anchor's write is read under that lock in a separate
-- statement, so its snapshot sees every write committed before the lock was
-- granted (a date cleared and restored while firing waited re-derives
-- first). Returns the occurrence, the attributed write (its domain event)
-- and that write's principal, or, for an engine-written value, no event and
-- the workflow's own automation principal; no row otherwise.
CREATE FUNCTION platform.workflow_date_occurrence(registration uuid)
RETURNS TABLE (occurrence_id uuid, event_id uuid, trigger_principal_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  g platform.workflow_date_registrations; source record; stored_anchor text; stored_archived boolean;
  stored_found boolean; stored_revision bigint; own boolean; anchor_write uuid;
  write_event uuid; write_principal uuid; named uuid; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'date registrations need a worker scope'; END IF;
  SELECT * INTO g FROM platform.workflow_date_registrations AS candidate
   WHERE (candidate.tenant_id, candidate.environment_id, candidate.registration_id) = (t, e, registration)
     AND candidate.status = 'armed'
   FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO source FROM north_star_internal.workflow_date_source(t, e, g.workflow_id);
  IF NOT FOUND OR source.anchor_sql IS NULL OR source.record_type <> g.record_type
     OR source.field_id <> g.field_id THEN RETURN; END IF;
  -- R4 (1/2): lock the stored record and read it.
  EXECUTE format(
    'SELECT %1$s, r.archived_at IS NOT NULL, true, r.revision,
            NOT EXISTS (SELECT 1 FROM north_star_module.%2$I AS twin
                         WHERE (twin.tenant_id, twin.environment_id, twin.%3$I) =
                               (r.tenant_id, r.environment_id, r.%3$I)
                           AND twin.legal_entity_id <> r.legal_entity_id)
       FROM north_star_module.%2$I AS r
      WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.legal_entity_id = $3 AND r.%3$I = $4
      FOR SHARE OF r', source.anchor_sql, source.physical_table, source.identity_column)
    INTO stored_anchor, stored_archived, stored_found, stored_revision, own
    USING t, e, g.company_id, g.record_id;
  IF stored_found IS DISTINCT FROM true OR stored_archived OR stored_anchor IS DISTINCT FROM g.anchor THEN
    RETURN; END IF;
  -- R4 (2/2): under that lock, in its own statement, the anchor's write must
  -- still be the registered one (attributed as the page does).
  SELECT w.change_document_id INTO anchor_write
    FROM north_star_internal.workflow_anchor_write(t, e, g.record_type, g.record_id::text, stored_revision,
           g.field_id, source.column_type, stored_anchor) AS w
   WHERE own;
  IF anchor_write IS DISTINCT FROM g.source_change_document_id THEN RETURN; END IF;
  IF g.source = 'engine write' THEN
    SELECT definition.automation_principal_id INTO write_principal
      FROM platform.workflow_definitions AS definition
     WHERE (definition.tenant_id, definition.environment_id, definition.release_id, definition.workflow_id) =
           (t, e, source.release_id, g.workflow_id);
  ELSE
    SELECT change.domain_event_id, change.execution_principal_id INTO write_event, write_principal
      FROM platform.trust_business_change_documents AS change
      JOIN platform.trust_action_invocations AS invocation
        ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id) =
           (change.tenant_id, change.environment_id, change.invocation_id)
       AND invocation.outcome = 'SUCCEEDED'
     WHERE (change.tenant_id, change.environment_id, change.change_document_id, change.record_type, change.record_id,
            change.revision) =
           (t, e, g.source_change_document_id, g.record_type, g.record_id::text, g.anchor_revision);
    IF write_event IS NULL THEN RETURN; END IF; END IF;
  IF write_principal IS NULL THEN RETURN; END IF;
  INSERT INTO platform.record_creation_occurrences
    (tenant_id, environment_id, kind, record_type, record_id, company_id, registration_id)
  VALUES (t, e, 'scheduled', g.record_type, g.record_id, g.company_id, g.registration_id)
  RETURNING record_creation_occurrences.occurrence_id INTO named;
  RETURN QUERY SELECT named, write_event, write_principal; END $$;
REVOKE ALL ON FUNCTION platform.workflow_date_occurrence(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_date_occurrence(uuid) TO north_star_workflow_worker;

-- The trigger scope loadRun, the approval worklist and staff Retry re-derive
-- through gains the scheduled arm: the fired registration of the instance's
-- own workflow, its occurrence, and the attributed committed write, or, for an
-- engine-written value, no write: the event is then the occurrence itself and
-- the principal the definition's automation principal.
-- The release is the run's own (the write may predate the trigger), checked
-- against a definition of that release on the registration's field.
DROP FUNCTION platform.workflow_record_trigger_scope(uuid);
CREATE FUNCTION platform.workflow_record_trigger_scope(instance uuid)
RETURNS TABLE (
  legal_entity_id uuid, trigger_record_id uuid, record_type text, event_id uuid,
  trigger_principal_id uuid, release_id uuid, release_content_hash text,
  kind text, from_state text, to_state text, fact_id text, subject_id uuid,
  field_id text, anchor text, due_at timestamptz
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT c.company_id, c.record_id, c.record_type, event.domain_event_id,
         change.execution_principal_id, event.release_id, event.release_content_hash,
         c.kind, c.from_state, c.to_state, c.fact_id, c.subject_id,
         NULL::text, NULL::text, NULL::timestamptz
    FROM platform.workflow_instances AS i
    JOIN platform.record_creation_occurrences AS c
      ON (c.tenant_id, c.environment_id, c.occurrence_id, c.record_type, c.record_id, c.company_id) =
         (i.tenant_id, i.environment_id, i.creation_occurrence_id, i.record_type, i.trigger_record_id, i.legal_entity_id)
     AND c.kind <> 'scheduled'
    LEFT JOIN platform.record_creation_batches AS b
      ON (b.tenant_id, b.environment_id, b.writer_xid, b.request_id, b.action_id, b.domain_event_id) =
         (c.tenant_id, c.environment_id, c.writer_xid, c.request_id, c.action_id, i.event_id)
    LEFT JOIN platform.trust_action_invocations AS fact_source
      ON (fact_source.tenant_id, fact_source.environment_id, fact_source.invocation_id, fact_source.domain_event_id) =
         (c.tenant_id, c.environment_id, c.invocation_id, i.event_id)
    JOIN platform.trust_domain_events AS event
      ON (event.tenant_id, event.environment_id, event.domain_event_id, event.outbox_id, event.action_id) =
         (c.tenant_id, c.environment_id, i.event_id,
          COALESCE(b.outbox_id, fact_source.outbox_id), COALESCE(b.action_id, fact_source.action_id))
    JOIN platform.trust_action_invocations AS invocation
      ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id, invocation.action_id) =
         (event.tenant_id, event.environment_id, event.invocation_id, event.action_id)
     AND invocation.outcome = 'SUCCEEDED'
     AND (c.invocation_id IS NULL OR invocation.invocation_id = c.invocation_id)
    JOIN platform.trust_business_change_documents AS change
      ON (change.tenant_id, change.environment_id, change.change_document_id, change.invocation_id,
          change.domain_event_id, change.outbox_id) =
         (event.tenant_id, event.environment_id, event.change_document_id, event.invocation_id,
          event.domain_event_id, event.outbox_id)
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id, d.record_type) =
         (i.tenant_id, i.environment_id, event.release_id, i.workflow_id, c.record_type)
     AND c.kind = CASE d.event_type
                    WHEN 'northstar.runtime:event.record-created' THEN 'created'
                    WHEN 'northstar.runtime:event.record-transitioned' THEN 'transitioned'
                    WHEN 'northstar.runtime:event.engine-fact-changed' THEN 'engineFact' END
     AND c.fact_id IS NOT DISTINCT FROM d.fact_id
     AND c.to_state IS NOT DISTINCT FROM d.to_state
     AND (d.from_state IS NULL OR c.from_state = d.from_state)
   WHERE i.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND i.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND i.instance_id = instance
  UNION ALL
  SELECT c.company_id, c.record_id, c.record_type, COALESCE(event.domain_event_id, c.occurrence_id),
         COALESCE(change.execution_principal_id, d.automation_principal_id), run.release_id, run.release_root,
         c.kind, NULL::text, NULL::text, NULL::text, NULL::uuid,
         g.field_id, g.anchor, g.due_at
    FROM platform.workflow_instances AS i
    JOIN platform.record_creation_occurrences AS c
      ON (c.tenant_id, c.environment_id, c.occurrence_id, c.record_type, c.record_id, c.company_id) =
         (i.tenant_id, i.environment_id, i.creation_occurrence_id, i.record_type, i.trigger_record_id, i.legal_entity_id)
     AND c.kind = 'scheduled'
    JOIN platform.workflow_date_registrations AS g
      ON (g.tenant_id, g.environment_id, g.registration_id, g.company_id, g.record_type, g.record_id, g.workflow_id) =
         (c.tenant_id, c.environment_id, c.registration_id, c.company_id, c.record_type, c.record_id, i.workflow_id)
     AND g.status = 'fired'
    LEFT JOIN platform.trust_business_change_documents AS change
      ON (change.tenant_id, change.environment_id, change.change_document_id, change.domain_event_id,
          change.record_type, change.record_id) =
         (g.tenant_id, g.environment_id, g.source_change_document_id, i.event_id, g.record_type, g.record_id::text)
    LEFT JOIN platform.trust_domain_events AS event
      ON (event.tenant_id, event.environment_id, event.domain_event_id, event.change_document_id,
          event.invocation_id, event.outbox_id) =
         (change.tenant_id, change.environment_id, change.domain_event_id, change.change_document_id,
          change.invocation_id, change.outbox_id)
    LEFT JOIN platform.trust_action_invocations AS invocation
      ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id) =
         (event.tenant_id, event.environment_id, event.invocation_id)
     AND invocation.outcome = 'SUCCEEDED'
    JOIN platform.workflow_runs AS run
      ON (run.tenant_id, run.environment_id, run.instance_id, run.workflow_id) =
         (i.tenant_id, i.environment_id, i.instance_id, i.workflow_id)
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id, d.record_type, d.field_id) =
         (i.tenant_id, i.environment_id, run.release_id, i.workflow_id, c.record_type, g.field_id)
     AND d.event_type = 'northstar.runtime:event.field-date-reached'
   WHERE i.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND i.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND i.instance_id = instance
     -- Either the full committed chain of the attributed write, or an engine
     -- write with no source event at all: never a partial chain.
     AND CASE g.source
           WHEN 'change document' THEN invocation.invocation_id IS NOT NULL
           ELSE g.source_change_document_id IS NULL AND i.event_id IS NULL END
$$;
REVOKE ALL ON FUNCTION platform.workflow_record_trigger_scope(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_record_trigger_scope(uuid) TO north_star_workflow_worker;
