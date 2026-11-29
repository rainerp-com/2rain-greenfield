-- X4-CONDITION-TRIGGERS (ADR-0073 A1 conditionOnRecord). Number provisional:
-- renumbered at merge by scripts/renumber-migrations.mjs.
--
-- A workflow fires when a condition over a record's own stored fields turns
-- from not-true to true in a committed write (design note
-- docs/design-notes/X4-CONDITION-TRIGGERS.md, rulings A1-A8).
--
-- The condition is evaluated only by the READ COMMITTED scoped worker, in
-- TypeScript, on stored rows and SUCCEEDED change documents (A1): a value that
-- rolled back has neither, and nothing is added to a record writer. One
-- platform-owned state row per (company, workflow, record) keeps the cursor
-- (the committed revision and stored operand values last evaluated) apart from
-- the edge revision (A2). The worker replays forward from the cursor over every
-- committed change document up to the stored row (X4C-review principle); every
-- revision or value a document does not explain is a visible gap row that no
-- later poll erases and that never fires (A4). The commit definer below locks the state row, then the record, re-checks
-- the revision AND the stored operand values (A3: a storage backfill fills a
-- column without a revision), and in the same transaction names one occurrence
-- per owed edge with its attribution frozen (A5), writes the gaps and advances
-- the cursor. The occurrence reuses 0070's disposition, start key, trigger
-- scope, approval and Retry: one run per edge.

-- A1: a change document records the transaction that wrote it, so a revision
-- another write of the same transaction superseded is known to have never been
-- observable. Set by the database, never by the writer. Documents written
-- before this migration have none (their finality is unproven).
ALTER TABLE platform.trust_business_change_documents ADD COLUMN writer_xid xid8;
CREATE FUNCTION north_star_internal.trust_change_document_writer_xid() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  NEW.writer_xid := pg_current_xact_id();
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.trust_change_document_writer_xid() FROM PUBLIC;
CREATE TRIGGER trust_change_document_writer_xid BEFORE INSERT ON platform.trust_business_change_documents
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.trust_change_document_writer_xid();

-- A definition names its condition, its re-arm rule and the fields it reads.
-- Earlier members keep their digest and binding bytes (appended only when
-- present, as 0087 did for the schedule).
ALTER TABLE platform.workflow_definitions
  ADD COLUMN condition jsonb CHECK (
    condition IS NULL OR (jsonb_typeof(condition) = 'object'
      AND jsonb_typeof(condition->'condition') = 'object'
      AND condition->>'rearm' IN ('once', 'eachTimeTurnsTrue')
      AND jsonb_typeof(condition->'fieldIds') = 'array'
      AND jsonb_array_length(condition->'fieldIds') BETWEEN 1 AND 32)),
  DROP CONSTRAINT workflow_definitions_record_trigger_shape,
  ADD CONSTRAINT workflow_definitions_record_trigger_shape CHECK (
    CASE event_type
      WHEN 'northstar.runtime:event.record-created'
        THEN record_type IS NOT NULL AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
          AND field_id IS NULL AND schedule IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.record-transitioned'
        THEN record_type IS NOT NULL AND to_state IS NOT NULL AND from_state IS DISTINCT FROM to_state
          AND fact_id IS NULL AND field_id IS NULL AND schedule IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.engine-fact-changed'
        THEN record_type IS NOT NULL AND fact_id IS NOT NULL AND to_state IS NOT NULL
          AND from_state IS DISTINCT FROM to_state AND field_id IS NULL AND schedule IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.field-date-reached'
        THEN record_type IS NOT NULL AND field_id IS NOT NULL AND schedule IS NOT NULL
          AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL AND condition IS NULL
      WHEN 'northstar.runtime:event.record-condition-true'
        THEN record_type IS NOT NULL AND condition IS NOT NULL AND field_id IS NULL AND schedule IS NULL
          AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
      ELSE record_type IS NULL AND to_state IS NULL AND from_state IS NULL AND fact_id IS NULL
        AND field_id IS NULL AND schedule IS NULL AND condition IS NULL END);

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
            ELSE jsonb_build_array(definition.field_id, definition.schedule) END
    || CASE WHEN definition.condition IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(definition.condition) END)::text, 'UTF8')), 'hex')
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
                   ELSE jsonb_build_object('fieldId', d.field_id, 'schedule', d.schedule) END
           || CASE WHEN d.condition IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object('condition', d.condition) END)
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

-- A2: one row per (company, workflow, record type, record) (F9: a workflow
-- retargeted to another type never inherits a record id's state). `cursor_*` is the committed
-- state last evaluated (revision and the stored operand values, A3);
-- `edge_revision` the newest edge; `next_generation` the next edge's number.
-- Written only by the definers below; the worker reads it.
CREATE TABLE platform.workflow_condition_states (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  state_id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  workflow_id text NOT NULL,
  record_type text NOT NULL CHECK (record_type ~ '^[a-z][a-z0-9_.:-]{0,190}$'),
  record_id uuid NOT NULL,
  -- 'fired': a `once` condition after its generation 0, frozen. 'invalid': the
  -- stored value could not be read as its kind (counted not true); it is
  -- revisited when the record changes. 'closed': the trigger left the release.
  -- `fence` is the activation the cursor was committed under (F10).
  status text NOT NULL CHECK (status IN ('watching', 'fired', 'invalid', 'closed')),
  reason text,
  condition_digest text NOT NULL CHECK (condition_digest ~ '^[0-9a-f]{64}$'),
  cursor_revision bigint NOT NULL CHECK (cursor_revision >= 0),
  cursor_operands jsonb NOT NULL CHECK (jsonb_typeof(cursor_operands) = 'object'),
  cursor_archived boolean NOT NULL,
  cursor_truth boolean, -- NULL when the stored predicate is unknown
  edge_revision bigint,
  next_generation integer NOT NULL DEFAULT 0 CHECK (next_generation >= 0),
  release_id uuid NOT NULL,
  fence bigint NOT NULL,
  evaluated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, state_id),
  CONSTRAINT workflow_condition_states_key UNIQUE
    (tenant_id, environment_id, company_id, workflow_id, record_type, record_id),
  CONSTRAINT workflow_condition_states_occurrence_target UNIQUE
    (tenant_id, environment_id, state_id, company_id, record_type, record_id),
  CONSTRAINT workflow_condition_states_edge CHECK ((next_generation = 0) = (edge_revision IS NULL)),
  CONSTRAINT workflow_condition_states_reason CHECK ((status = 'watching') = (reason IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, release_id)
    REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);

-- A fired state never changes; the key never moves; generations and the
-- cursor only advance; a generation is consumed only by its occurrence.
CREATE FUNCTION north_star_internal.workflow_condition_state_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'fired' THEN
    RAISE EXCEPTION 'a fired condition state never changes' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.tenant_id, NEW.environment_id, NEW.state_id, NEW.company_id, NEW.workflow_id,
       NEW.record_type, NEW.record_id) IS DISTINCT FROM
     (OLD.tenant_id, OLD.environment_id, OLD.state_id, OLD.company_id, OLD.workflow_id,
       OLD.record_type, OLD.record_id) THEN
    RAISE EXCEPTION 'a condition state keeps its key' USING ERRCODE = 'P0001'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.next_generation < OLD.next_generation
       OR NEW.cursor_revision < OLD.cursor_revision) THEN
    RAISE EXCEPTION 'a condition state only advances' USING ERRCODE = 'P0001'; END IF;
  IF NEW.next_generation > 0 AND NOT EXISTS (
    SELECT 1 FROM platform.record_creation_occurrences AS c
     WHERE (c.tenant_id, c.environment_id, c.condition_state_id, c.edge_generation, c.edge_revision) =
           (NEW.tenant_id, NEW.environment_id, NEW.state_id, NEW.next_generation - 1, NEW.edge_revision)) THEN
    RAISE EXCEPTION 'a condition generation is consumed only by its occurrence' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_condition_state_guard() FROM PUBLIC;
CREATE TRIGGER workflow_condition_state_guard BEFORE INSERT OR UPDATE ON platform.workflow_condition_states
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_condition_state_guard();

-- A4/A7/A3: a revision range whose edges no committed document proves. Never
-- updated or deleted: a later poll cannot erase it.
CREATE TABLE platform.workflow_condition_gaps (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  gap_id uuid NOT NULL DEFAULT gen_random_uuid(),
  state_id uuid NOT NULL,
  company_id uuid NOT NULL,
  workflow_id text NOT NULL,
  record_type text NOT NULL,
  record_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('gap.unobservable', 'gap.unrevisioned', 'gap.activation-unproven')),
  from_revision bigint NOT NULL CHECK (from_revision >= 0),
  to_revision bigint NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, gap_id),
  CONSTRAINT workflow_condition_gaps_range CHECK (to_revision >= from_revision),
  CONSTRAINT workflow_condition_gaps_once UNIQUE
    (tenant_id, environment_id, state_id, reason, from_revision, to_revision),
  FOREIGN KEY (tenant_id, environment_id, state_id, company_id, record_type, record_id)
    REFERENCES platform.workflow_condition_states (tenant_id, environment_id, state_id, company_id, record_type, record_id)
);

DO $$
DECLARE
  table_name text;
  scoped text := $scope$
    tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
  $scope$; BEGIN
  FOREACH table_name IN ARRAY ARRAY['workflow_condition_states', 'workflow_condition_gaps'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', table_name);
    EXECUTE format(
      'CREATE POLICY workflow_scoped_worker ON platform.%I FOR SELECT TO north_star_workflow_worker USING (%s)',
      table_name, scoped);
    EXECUTE format('GRANT SELECT ON platform.%I TO north_star_workflow_worker', table_name);
    EXECUTE format(
      'CREATE RULE %I AS ON DELETE TO platform.%I DO INSTEAD INSERT INTO platform.immutable_release_write_guard VALUES (%L)',
      table_name || '_reject_delete', table_name, table_name); END LOOP; END $$;
CREATE RULE workflow_condition_gaps_reject_update AS ON UPDATE TO platform.workflow_condition_gaps
  DO INSTEAD INSERT INTO platform.immutable_release_write_guard VALUES ('workflow_condition_gaps');

-- A fifth occurrence kind: one edge of one condition state. Writer, fact and
-- registration columns are NULL for it; one occurrence per (state, generation).
-- Its attribution (A5) is frozen on it: the company-proven document at the
-- edge revision. An edge is always a documented write (a write no document
-- explains is a gap and never fires), so every condition occurrence has one.
ALTER TABLE platform.record_creation_occurrences
  ADD COLUMN condition_state_id uuid,
  ADD COLUMN edge_generation integer CHECK (edge_generation >= 0),
  ADD COLUMN edge_revision bigint CHECK (edge_revision >= 1),
  ADD COLUMN source_change_document_id uuid,
  DROP CONSTRAINT record_occurrences_kind_check,
  ADD CONSTRAINT record_occurrences_kind_check
    CHECK (kind IN ('created', 'transitioned', 'engineFact', 'scheduled', 'condition')),
  DROP CONSTRAINT record_occurrences_kind_shape,
  ADD CONSTRAINT record_occurrences_kind_shape CHECK (
    CASE kind
      WHEN 'created' THEN from_state IS NULL AND to_state IS NULL
      WHEN 'scheduled' THEN from_state IS NULL AND to_state IS NULL
      WHEN 'condition' THEN from_state IS NULL AND to_state IS NULL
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
      WHEN 'condition' THEN writer_xid IS NULL AND request_id IS NULL AND action_id IS NULL
        AND fact_id IS NULL AND subject_id IS NULL AND subject_revision IS NULL
        AND invocation_id IS NULL AND registration_id IS NULL
      ELSE writer_xid IS NOT NULL AND request_id IS NOT NULL AND action_id IS NOT NULL
        AND fact_id IS NULL AND subject_id IS NULL AND subject_revision IS NULL
        AND invocation_id IS NULL AND registration_id IS NULL END),
  ADD CONSTRAINT record_occurrences_condition_shape CHECK (
    (kind = 'condition') = (condition_state_id IS NOT NULL)
    AND (condition_state_id IS NULL) = (edge_generation IS NULL)
    AND (condition_state_id IS NULL) = (edge_revision IS NULL)
    AND (condition_state_id IS NULL) = (source_change_document_id IS NULL)),
  ADD CONSTRAINT record_occurrences_condition_key UNIQUE (tenant_id, environment_id, condition_state_id, edge_generation),
  ADD CONSTRAINT record_occurrences_condition FOREIGN KEY
    (tenant_id, environment_id, condition_state_id, company_id, record_type, record_id)
    REFERENCES platform.workflow_condition_states
      (tenant_id, environment_id, state_id, company_id, record_type, record_id),
  ADD CONSTRAINT record_occurrences_condition_source FOREIGN KEY
    (tenant_id, environment_id, source_change_document_id)
    REFERENCES platform.trust_business_change_documents (tenant_id, environment_id, change_document_id);

-- A5: a condition occurrence's edge and attribution never change (Retry
-- re-derives the scope from them).
CREATE FUNCTION north_star_internal.workflow_condition_occurrence_frozen() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (NEW.kind, NEW.condition_state_id, NEW.edge_generation, NEW.edge_revision, NEW.source_change_document_id,
      NEW.record_id, NEW.company_id, NEW.record_type) IS DISTINCT FROM
     (OLD.kind, OLD.condition_state_id, OLD.edge_generation, OLD.edge_revision, OLD.source_change_document_id,
      OLD.record_id, OLD.company_id, OLD.record_type) THEN
    RAISE EXCEPTION 'a condition occurrence keeps its edge and attribution' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_condition_occurrence_frozen() FROM PUBLIC;
CREATE TRIGGER workflow_condition_occurrence_frozen BEFORE UPDATE ON platform.record_creation_occurrences
  FOR EACH ROW WHEN (OLD.kind = 'condition' OR NEW.kind = 'condition')
  EXECUTE FUNCTION north_star_internal.workflow_condition_occurrence_frozen();

-- F6: an edge owed to a record that is archived when it is committed starts
-- nothing; it is a visible skip (the live-record check before a run starts).
ALTER TABLE platform.workflow_record_start_skips
  DROP CONSTRAINT workflow_record_start_skips_reason_check,
  ADD CONSTRAINT workflow_record_start_skips_reason_check
    CHECK (reason IN ('self-caused', 'depth-exceeded', 'record-archived'));

-- The active, verified conditionOnRecord definition of one workflow and the
-- stored columns its operands are read from (only the active release's
-- storage target, quoted %I). `operands_sql` renders each operand as JSON
-- text (a boolean as a JSON boolean), range-checking a date before formatting
-- it (X4-check 4). NULL when the active release does not declare it, or a
-- field has no readable column.
-- F10/A7: `anchor_fence` and `anchor_at` name the first activation of the
-- unbroken run of activations, ending at the active one, that each declared
-- this identical trigger (record type and condition). A cursor committed
-- before it belongs to an earlier lifetime of the trigger and is never reused:
-- a crossing while the trigger was gone never fires later.
CREATE FUNCTION north_star_internal.workflow_condition_source(t uuid, e uuid, workflow text)
RETURNS TABLE (release_id uuid, record_type text, physical_table text, identity_column text,
  operands_sql text, field_ids text[], automation_principal_id uuid, condition_digest text, rearm text,
  operand_types jsonb, anchor_fence bigint, anchor_at timestamptz)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.workflow_definitions; spec jsonb; column_spec jsonb; field text;
  pairs text[] := ARRAY[]::text[]; ids text[] := ARRAY[]::text[]; rendered text;
  types jsonb := '{}'::jsonb; pointer uuid; first_fence bigint; first_at timestamptz; earlier record; BEGIN
  SELECT definition.* INTO d
    FROM platform.active_release_pointers AS p
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence, w.release_id) =
         (p.tenant_id, p.environment_id, p.pointer_id, p.fence, p.release_id)
    JOIN platform.workflow_definitions AS definition
      ON (definition.tenant_id, definition.environment_id, definition.release_id) =
         (p.tenant_id, p.environment_id, p.release_id)
   WHERE (p.tenant_id, p.environment_id) = (t, e) AND definition.workflow_id = workflow
     AND definition.event_type = 'northstar.runtime:event.record-condition-true'
     AND w.verified_approval_binding
     AND w.definition_bindings->workflow->>'digest' = platform.workflow_definition_digest(definition)
     AND w.definition_bindings->workflow->>'recordType' = definition.record_type
     AND w.definition_bindings->workflow->'condition' = definition.condition;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT p.pointer_id, p.fence, w.captured_at INTO pointer, first_fence, first_at
    FROM platform.active_release_pointers AS p
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) = (p.tenant_id, p.environment_id, p.pointer_id, p.fence)
   WHERE (p.tenant_id, p.environment_id) = (t, e);
  FOR earlier IN
    SELECT w.fence, w.captured_at,
           coalesce(w.verified_approval_binding
             AND w.definition_bindings->workflow->>'eventType' = d.event_type
             AND w.definition_bindings->workflow->>'recordType' = d.record_type
             AND w.definition_bindings->workflow->'condition' = d.condition, false) AS declares
      FROM platform.workflow_activation_watermarks AS w
     WHERE (w.tenant_id, w.environment_id, w.pointer_id) = (t, e, pointer) AND w.fence < first_fence
     ORDER BY w.fence DESC LOOP
    EXIT WHEN earlier.fence <> first_fence - 1 OR NOT earlier.declares;
    first_fence := earlier.fence; first_at := earlier.captured_at; END LOOP;
  SELECT value INTO spec
    FROM jsonb_array_elements(north_star_internal.booking_projection(t, e, d.release_id, 'storageTargetPayload')->'entities')
   WHERE value->>'entityId' = d.record_type AND value->>'lifecycle' = 'active' AND value ? 'legalEntity';
  IF spec IS NULL THEN RETURN; END IF;
  FOR field IN SELECT jsonb_array_elements_text(d.condition->'fieldIds') LOOP
    column_spec := NULL;
    SELECT value INTO column_spec FROM jsonb_array_elements(spec->'columns')
     WHERE value->>'canonicalFieldId' = field;
    IF column_spec IS NULL THEN RETURN; END IF;
    rendered := CASE
      WHEN column_spec->>'postgresqlType' = 'boolean'
        THEN format('to_jsonb(r.%I)', column_spec->>'physicalName')
      WHEN column_spec->>'postgresqlType' = 'date'
        THEN format('to_jsonb(CASE WHEN r.%1$I >= DATE ''0001-01-01'' AND r.%1$I < DATE ''10000-01-01''
                                   THEN to_char(r.%1$I, ''YYYY-MM-DD'')
                                   ELSE ''out-of-range:'' || CASE WHEN isfinite(r.%1$I)
                                     THEN (r.%1$I - DATE ''2000-01-01'')::text ELSE r.%1$I::text END END)',
                    column_spec->>'physicalName')
      WHEN column_spec->>'postgresqlType' ~ '^(numeric|numeric\([0-9]{1,2},[0-9]{1,2}\)|text|varchar\([0-9]{1,6}\))$'
        THEN format('to_jsonb(r.%I::text)', column_spec->>'physicalName') END;
    IF rendered IS NULL THEN RETURN; END IF;
    pairs := pairs || format('%L, %s', field, rendered);
    ids := ids || field;
    types := types || jsonb_build_object(field, column_spec->>'postgresqlType'); END LOOP;
  RETURN QUERY SELECT d.release_id, d.record_type, spec->>'physicalTableName',
    coalesce(spec->'recordIdentity'->>'column', 'record_id'),
    'jsonb_build_object(' || array_to_string(pairs, ', ') || ')', ids, d.automation_principal_id,
    encode(sha256(convert_to(jsonb_build_array(d.record_type, d.condition)::text, 'UTF8')), 'hex'),
    d.condition->>'rearm', types, first_fence, first_at; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_condition_source(uuid, uuid, text) FROM PUBLIC;

-- A capacity-deferred condition instance outlives the lock taken by
-- workflow_condition_commit. The capacity trigger (workflow_limit_start)
-- runs first: only an admitted retry reaches this trigger as 'started'.
ALTER TABLE platform.workflow_deferred_starts
  DROP CONSTRAINT workflow_deferred_starts_disposition_check,
  ADD CONSTRAINT workflow_deferred_starts_disposition_check CHECK (disposition IN
    ('deferred', 'rate-limit-overflow', 'started', 'dismissed', 'activation-discarded', 'record-archived'));

CREATE FUNCTION north_star_internal.workflow_recheck_condition_start() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE occurrence platform.record_creation_occurrences; source record; live boolean; BEGIN
  SELECT c.* INTO occurrence
    FROM platform.workflow_deferred_starts AS q
    JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
    JOIN platform.record_creation_occurrences AS c
      ON (c.tenant_id, c.environment_id, c.occurrence_id, c.company_id, c.record_type, c.record_id) =
         (i.tenant_id, i.environment_id, i.creation_occurrence_id, i.legal_entity_id, i.record_type, i.trigger_record_id)
   WHERE (q.tenant_id, q.environment_id, q.instance_id, q.workflow_id, q.pointer_id, q.fence) =
         (NEW.tenant_id, NEW.environment_id, NEW.instance_id, NEW.workflow_id, NEW.pointer_id, NEW.initial_fence)
     AND q.disposition = 'started' AND c.kind = 'condition'
     AND NOT EXISTS (SELECT FROM platform.workflow_runs AS r
                      WHERE (r.tenant_id, r.environment_id, r.instance_id) =
                            (q.tenant_id, q.environment_id, q.instance_id));
  IF NOT FOUND THEN RETURN NEW; END IF;
  SELECT * INTO STRICT source FROM north_star_internal.workflow_condition_source(
    NEW.tenant_id, NEW.environment_id, NEW.workflow_id)
    WHERE record_type = occurrence.record_type AND release_id = NEW.release_id;
  EXECUTE format(
    'SELECT r.archived_at IS NULL FROM north_star_module.%I AS r
      WHERE (r.tenant_id, r.environment_id, r.legal_entity_id, r.%I) = ($1, $2, $3, $4)
      FOR SHARE OF r', source.physical_table, source.identity_column)
    INTO STRICT live USING NEW.tenant_id, NEW.environment_id, occurrence.company_id, occurrence.record_id;
  IF live THEN RETURN NEW; END IF;
  INSERT INTO platform.workflow_record_start_skips (tenant_id, environment_id, occurrence_id, workflow_id, reason)
    VALUES (NEW.tenant_id, NEW.environment_id, occurrence.occurrence_id, NEW.workflow_id, 'record-archived');
  UPDATE platform.workflow_deferred_starts SET disposition = 'record-archived'
    WHERE (tenant_id, environment_id, instance_id) = (NEW.tenant_id, NEW.environment_id, NEW.instance_id);
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.workflow_recheck_condition_start() FROM PUBLIC;
CREATE TRIGGER workflow_recheck_condition_start BEFORE INSERT ON platform.workflow_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_recheck_condition_start();

-- The records of one active condition workflow whose revision, stored
-- operands or archive state differ from their state's cursor, or that have
-- none, or whose state needs a baseline (a new condition digest, a closed
-- state, or a cursor from before the trigger's unbroken activation run, F10),
-- in record order, bounded. The state is found by company, workflow, record
-- type AND record (F9). `anchor_at` is where a baseline is anchored (A7).
-- Tenant and environment come only from the worker's scope.
CREATE FUNCTION platform.workflow_condition_page(workflow text, page_size integer)
RETURNS TABLE (record_id uuid, company_id uuid, record_revision bigint, archived boolean, operands jsonb,
  state_id uuid, status text, cursor_revision bigint, cursor_operands jsonb, cursor_archived boolean,
  next_generation integer, state_digest text, condition_digest text, rearm text, baseline boolean,
  anchor_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  source record; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'condition states need a worker scope'; END IF;
  SELECT * INTO source FROM north_star_internal.workflow_condition_source(t, e, workflow);
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY EXECUTE format(
    'SELECT r.%1$I, r.legal_entity_id, r.revision, r.archived_at IS NOT NULL, o.operands,
            s.state_id, s.status, s.cursor_revision, s.cursor_operands, s.cursor_archived, s.next_generation,
            s.condition_digest, $4, $5,
            s.state_id IS NULL OR s.condition_digest <> $4 OR s.status = ''closed'' OR s.fence < $8,
            $9
       FROM north_star_module.%2$I AS r
       CROSS JOIN LATERAL (SELECT %3$s AS operands) AS o
       LEFT JOIN platform.workflow_condition_states AS s
         ON (s.tenant_id, s.environment_id, s.company_id, s.workflow_id, s.record_type, s.record_id) =
            (r.tenant_id, r.environment_id, r.legal_entity_id, $3, $7, r.%1$I)
      WHERE r.tenant_id = $1 AND r.environment_id = $2
        AND (s.state_id IS NULL OR (s.status <> ''fired'' AND (
             s.condition_digest <> $4 OR s.status = ''closed'' OR s.fence < $8
             OR s.cursor_revision <> r.revision
             OR s.cursor_operands IS DISTINCT FROM o.operands
             OR s.cursor_archived <> (r.archived_at IS NOT NULL))))
      ORDER BY r.%1$I
      LIMIT least(greatest($6, 1), 256)',
    source.identity_column, source.physical_table, source.operands_sql)
  USING t, e, workflow, source.condition_digest, source.rearm, page_size, source.record_type,
    source.anchor_fence, source.anchor_at; END $$;
REVOKE ALL ON FUNCTION platform.workflow_condition_page(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_condition_page(text, integer) TO north_star_workflow_worker;

-- The SUCCEEDED change documents of one record of a condition workflow's type,
-- only while no other company stores that record id (N1), with only the
-- operand fields' changes (keyed by canonical field id), the archive flips
-- (keyed '#archived', F6) and whether it created the record. Ascending from
-- after the keyset (`after_revision`, `after_document`; no document: every
-- revision after `after_revision`) up to `upto`, 512 a page: the worker reads
-- every page (F5), so no document is ever cut off.
CREATE FUNCTION platform.workflow_condition_documents(
  workflow text, record uuid, company uuid, after_revision bigint, after_document uuid, upto bigint)
RETURNS TABLE (revision bigint, change_document_id uuid, recorded_at timestamptz, writer_xid text,
  creation boolean, changes jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  source record; own boolean; audit jsonb; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'condition states need a worker scope'; END IF;
  SELECT * INTO source FROM north_star_internal.workflow_condition_source(t, e, workflow);
  IF NOT FOUND THEN RETURN; END IF;
  EXECUTE format(
    'SELECT EXISTS (SELECT 1 FROM north_star_module.%1$I AS r
                     WHERE (r.tenant_id, r.environment_id, r.legal_entity_id, r.%2$I) = ($1, $2, $3, $4))
        AND NOT EXISTS (SELECT 1 FROM north_star_module.%1$I AS twin
                         WHERE (twin.tenant_id, twin.environment_id, twin.%2$I) = ($1, $2, $4)
                           AND twin.legal_entity_id <> $3)',
    source.physical_table, source.identity_column)
    INTO own USING t, e, company, record;
  IF NOT own THEN RETURN; END IF;
  SELECT jsonb_object_agg(north_star_internal.workflow_audit_field_id(id), id)
           || jsonb_build_object('archiveStatus', '#archived') INTO audit
    FROM unnest(source.field_ids) AS id;
  RETURN QUERY
    SELECT c.revision, c.change_document_id, c.recorded_at, c.writer_xid::text,
           EXISTS (SELECT 1 FROM jsonb_array_elements(c.changes) AS change
                    WHERE change->>'fieldId' = 'recordLifecycle' AND change->'oldState'->>'state' = 'ABSENT'),
           coalesce((SELECT jsonb_object_agg(audit->>(change->>'fieldId'),
                              jsonb_build_object('old', change->'oldState', 'new', change->'newState'))
                       FROM jsonb_array_elements(c.changes) AS change
                      WHERE audit ? (change->>'fieldId')), '{}'::jsonb)
      FROM platform.trust_business_change_documents AS c
     WHERE (c.tenant_id, c.environment_id, c.record_type, c.record_id) = (t, e, source.record_type, record::text)
       AND c.invocation_outcome = 'SUCCEEDED' AND c.revision <= upto
       AND CASE WHEN after_document IS NULL THEN c.revision > after_revision
                ELSE (c.revision, c.change_document_id) > (after_revision, after_document) END
     ORDER BY c.revision, c.change_document_id
     LIMIT 512; END $$;
REVOKE ALL ON FUNCTION platform.workflow_condition_documents(text, uuid, uuid, bigint, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_condition_documents(text, uuid, uuid, bigint, uuid, bigint)
  TO north_star_workflow_worker;

-- A2/A3/A5: commit one record's replay. Locks the state row (it must still be
-- at the cursor the worker replayed from, under the same unbroken activation
-- run, F10), then the stored record FOR SHARE in its company (the one global
-- order: state before record); proceeds only when the record is still at the
-- evaluated revision with the evaluated operand values and archive state (the
-- pinned condition re-checked through its operands: same values, same truth).
-- Then, under that lock and BEFORE any write, each owed edge's attribution is
-- read: the one SUCCEEDED document at the edge revision, the very document the
-- replay proved the edge with, selected in the same statement that proves no
-- other company stores this record id (F7), into typed variables (F8). An
-- edge it cannot attribute declines the whole commit, so a decline never
-- leaves a partial write. Then the occurrences, the cursor and the gaps are
-- written. Returns {committed:false} when anything moved (the next poll
-- replays from the unchanged cursor), else the named occurrences.
CREATE FUNCTION platform.workflow_condition_commit(
  workflow text, record uuid, company uuid, prior jsonb, observed jsonb, outcome jsonb)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  source record; s platform.workflow_condition_states; pointer record;
  stored_revision bigint; stored_archived boolean; stored_operands jsonb; found_row boolean;
  start_generation integer; previous_revision bigint; edge jsonb; gap jsonb; generation integer;
  edge_at bigint; named uuid; state uuid; attributed jsonb := '[]'::jsonb; item jsonb;
  doc_count bigint; doc_id uuid; doc_event uuid; doc_principal uuid; cause_workflow text; cause_depth integer;
  occurrences jsonb := '[]'::jsonb; owed integer; last_edge bigint; new_status text; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'condition states need a worker scope'; END IF;
  SELECT * INTO source FROM north_star_internal.workflow_condition_source(t, e, workflow);
  IF NOT FOUND OR source.condition_digest IS DISTINCT FROM observed->>'conditionDigest' THEN
    RETURN jsonb_build_object('committed', false, 'why', 'definition'); END IF;
  SELECT p.pointer_id, p.fence, p.release_id INTO pointer
    FROM platform.active_release_pointers AS p WHERE (p.tenant_id, p.environment_id) = (t, e);
  -- (1/4) the state row, at the cursor the replay started from (F9: by type).
  SELECT * INTO s FROM platform.workflow_condition_states AS c
   WHERE (c.tenant_id, c.environment_id, c.company_id, c.workflow_id, c.record_type, c.record_id) =
         (t, e, company, workflow, source.record_type, record)
   FOR UPDATE;
  IF FOUND THEN
    IF prior IS NULL OR s.status = 'fired'
       OR (s.state_id, s.cursor_revision, s.cursor_operands, s.next_generation, s.condition_digest, s.status)
          IS DISTINCT FROM ((prior->>'stateId')::uuid, (prior->>'cursorRevision')::bigint, prior->'cursorOperands',
                            (prior->>'nextGeneration')::integer, prior->>'conditionDigest', prior->>'status')
       -- F10: a cursor from before the trigger's unbroken activation run is
       -- only ever replaced by a baseline.
       OR (NOT (observed->>'baseline')::boolean AND s.fence < source.anchor_fence) THEN
      RETURN jsonb_build_object('committed', false, 'why', 'cursor'); END IF;
  ELSIF prior IS NOT NULL THEN
    RETURN jsonb_build_object('committed', false, 'why', 'cursor'); END IF;
  -- (2/4) the record, locked, at the evaluated revision and operand values.
  EXECUTE format(
    'SELECT true, r.revision, r.archived_at IS NOT NULL, %1$s
       FROM north_star_module.%2$I AS r
      WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.legal_entity_id = $3 AND r.%3$I = $4
      FOR SHARE OF r', source.operands_sql, source.physical_table, source.identity_column)
    INTO found_row, stored_revision, stored_archived, stored_operands
    USING t, e, company, record;
  IF found_row IS DISTINCT FROM true
     OR stored_revision IS DISTINCT FROM (observed->>'revision')::bigint
     OR stored_operands IS DISTINCT FROM observed->'operands'
     OR stored_archived IS DISTINCT FROM (observed->>'archived')::boolean THEN
    RETURN jsonb_build_object('committed', false, 'why', 'record'); END IF;
  -- (3/4) The owed edges: consecutive generations, ascending revisions inside
  -- the replayed span, at most generation 0 for `once`; each one's
  -- attribution read under the lock, before any write.
  start_generation := coalesce(s.next_generation, 0);
  previous_revision := CASE WHEN s.state_id IS NULL OR (observed->>'baseline')::boolean THEN 0
                            ELSE s.cursor_revision END;
  generation := start_generation;
  FOR edge IN SELECT value FROM jsonb_array_elements(coalesce(outcome->'edges', '[]'::jsonb)) LOOP
    edge_at := (edge->>'revision')::bigint;
    IF (edge->>'generation')::integer IS DISTINCT FROM generation OR edge_at <= previous_revision
       OR edge_at > stored_revision OR (source.rearm = 'once' AND generation > 0) THEN
      RAISE EXCEPTION 'condition edges out of order' USING ERRCODE = 'P0001'; END IF;
    doc_count := NULL; doc_id := NULL; doc_event := NULL; doc_principal := NULL;
    cause_workflow := NULL; cause_depth := NULL;
    EXECUTE format(
      'SELECT count(*) OVER (), c.change_document_id, c.domain_event_id, c.execution_principal_id,
              cause.workflow_id, cause.causation_depth
         FROM platform.trust_business_change_documents AS c
         JOIN platform.trust_action_invocations AS invocation
           ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id) =
              (c.tenant_id, c.environment_id, c.invocation_id)
          AND invocation.outcome = ''SUCCEEDED''
         LEFT JOIN platform.workflow_runs AS cause_run
           ON (cause_run.tenant_id, cause_run.environment_id, cause_run.run_id) =
              (invocation.tenant_id, invocation.environment_id, invocation.causation_id)
         LEFT JOIN platform.workflow_instances AS cause
           ON (cause.tenant_id, cause.environment_id, cause.instance_id, cause.workflow_id) =
              (cause_run.tenant_id, cause_run.environment_id, cause_run.instance_id, cause_run.workflow_id)
        WHERE (c.tenant_id, c.environment_id, c.record_type, c.record_id, c.revision) = ($1, $2, $5, $4::text, $6)
          AND $6 BETWEEN 1 AND $7 AND c.invocation_outcome = ''SUCCEEDED''
          AND NOT EXISTS (SELECT 1 FROM north_star_module.%1$I AS twin
                           WHERE (twin.tenant_id, twin.environment_id, twin.%2$I) = ($1, $2, $4)
                             AND twin.legal_entity_id <> $3)
        LIMIT 1', source.physical_table, source.identity_column)
      INTO doc_count, doc_id, doc_event, doc_principal, cause_workflow, cause_depth
      USING t, e, company, record, source.record_type, edge_at, stored_revision;
    IF doc_count IS DISTINCT FROM 1 OR doc_id IS DISTINCT FROM (edge->>'changeDocumentId')::uuid THEN
      RETURN jsonb_build_object('committed', false, 'why', 'attribution'); END IF;
    attributed := attributed || jsonb_build_array(jsonb_build_object(
      'generation', generation, 'revision', edge_at, 'documentId', doc_id, 'eventId', doc_event,
      'principalId', doc_principal, 'causeWorkflowId', cause_workflow, 'causeDepth', cause_depth));
    previous_revision := edge_at; generation := generation + 1; last_edge := edge_at; END LOOP;
  owed := generation;
  -- (4/4) the writes.
  new_status := CASE WHEN source.rearm = 'once' AND owed > 0 THEN 'fired'
                 WHEN outcome->>'status' = 'invalid' THEN 'invalid' ELSE 'watching' END;
  IF s.state_id IS NULL THEN
    INSERT INTO platform.workflow_condition_states AS c (
        tenant_id, environment_id, company_id, workflow_id, record_type, record_id, status, reason,
        condition_digest, cursor_revision, cursor_operands, cursor_archived, cursor_truth, edge_revision,
        next_generation, release_id, fence, evaluated_at)
      VALUES (t, e, company, workflow, source.record_type, record, 'watching', NULL,
        source.condition_digest, stored_revision, stored_operands, stored_archived,
        (outcome->>'truth')::boolean, NULL, 0, source.release_id, pointer.fence, clock_timestamp())
      RETURNING c.state_id INTO state;
  ELSE state := s.state_id; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(attributed) LOOP
    INSERT INTO platform.record_creation_occurrences
      (tenant_id, environment_id, kind, record_type, record_id, company_id,
       condition_state_id, edge_generation, edge_revision, source_change_document_id)
    VALUES (t, e, 'condition', source.record_type, record, company, state, (item->>'generation')::integer,
            (item->>'revision')::bigint, (item->>'documentId')::uuid)
    RETURNING occurrence_id INTO named;
    occurrences := occurrences || jsonb_build_array(
      jsonb_build_object('occurrenceId', named) || (item - 'documentId')); END LOOP;
  UPDATE platform.workflow_condition_states AS c
     SET status = new_status, reason = CASE WHEN new_status = 'watching' THEN NULL
                                             WHEN new_status = 'fired' THEN 'generation-0'
                                         ELSE coalesce(outcome->>'reason', 'condition.value-refused') END,
         condition_digest = source.condition_digest, cursor_revision = stored_revision,
         cursor_operands = stored_operands, cursor_archived = stored_archived,
         cursor_truth = (outcome->>'truth')::boolean,
         edge_revision = coalesce(last_edge, c.edge_revision), next_generation = owed,
         release_id = source.release_id, fence = pointer.fence, evaluated_at = clock_timestamp()
   WHERE (c.tenant_id, c.environment_id, c.state_id) = (t, e, state);
  FOR gap IN SELECT value FROM jsonb_array_elements(coalesce(outcome->'gaps', '[]'::jsonb)) LOOP
    IF (gap->>'toRevision')::bigint > stored_revision THEN
      RAISE EXCEPTION 'condition gap past the stored revision' USING ERRCODE = 'P0001'; END IF;
    -- The gaps table carries an UPDATE rule, so no ON CONFLICT: a gap
    -- already recorded is skipped (the unique key backs it).
    INSERT INTO platform.workflow_condition_gaps
      (tenant_id, environment_id, state_id, company_id, workflow_id, record_type, record_id, reason,
       from_revision, to_revision)
    SELECT t, e, state, company, workflow, source.record_type, record, gap->>'reason',
           (gap->>'fromRevision')::bigint, (gap->>'toRevision')::bigint
     WHERE NOT EXISTS (
       SELECT 1 FROM platform.workflow_condition_gaps AS known
        WHERE (known.tenant_id, known.environment_id, known.state_id, known.reason, known.from_revision,
               known.to_revision) =
              (t, e, state, gap->>'reason', (gap->>'fromRevision')::bigint, (gap->>'toRevision')::bigint)); END LOOP;
  RETURN jsonb_build_object('committed', true, 'stateId', state, 'occurrences', occurrences); END $$;
REVOKE ALL ON FUNCTION platform.workflow_condition_commit(text, uuid, uuid, jsonb, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_condition_commit(text, uuid, uuid, jsonb, jsonb, jsonb)
  TO north_star_workflow_worker;

-- States of a trigger (workflow and condition digest) the active release no
-- longer declares close; a trigger that comes back is baselined again (A7).
CREATE FUNCTION platform.workflow_condition_close(active text[])
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  closed integer; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'condition states need a worker scope'; END IF;
  UPDATE platform.workflow_condition_states AS c
     SET status = 'closed', reason = 'trigger-removed', evaluated_at = clock_timestamp()
   WHERE (c.tenant_id, c.environment_id) = (t, e) AND c.status IN ('watching', 'invalid')
     AND NOT ((c.workflow_id || ' ' || c.condition_digest) = ANY(coalesce(active, ARRAY[]::text[])));
  GET DIAGNOSTICS closed = ROW_COUNT;
  RETURN closed; END $$;
REVOKE ALL ON FUNCTION platform.workflow_condition_close(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_condition_close(text[]) TO north_star_workflow_worker;

-- Each active condition definition the worker evaluates: its digest (what
-- `close` compares) and each operand's stored column type (its runtime kind).
CREATE FUNCTION platform.workflow_condition_definitions()
RETURNS TABLE (workflow_id text, condition_digest text, operand_types jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  w text; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'condition states need a worker scope'; END IF;
  FOR w IN SELECT d.workflow_id FROM platform.active_release_pointers AS p
             JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id)
            WHERE (p.tenant_id, p.environment_id) = (t, e)
              AND d.event_type = 'northstar.runtime:event.record-condition-true'
            ORDER BY d.workflow_id LOOP
    RETURN QUERY SELECT w, s.condition_digest, s.operand_types
      FROM north_star_internal.workflow_condition_source(t, e, w) AS s; END LOOP; END $$;
REVOKE ALL ON FUNCTION platform.workflow_condition_definitions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_condition_definitions() TO north_star_workflow_worker;

-- The trigger scope loadRun, the approval worklist and staff Retry re-derive
-- through gains the condition arm: the occurrence's own state (same workflow,
-- company and record) and the attribution frozen on the occurrence (A5): the
-- committed write's event and principal (every condition edge has one).
DROP FUNCTION platform.workflow_record_trigger_scope(uuid);
CREATE FUNCTION platform.workflow_record_trigger_scope(instance uuid)
RETURNS TABLE (
  legal_entity_id uuid, trigger_record_id uuid, record_type text, event_id uuid,
  trigger_principal_id uuid, release_id uuid, release_content_hash text,
  kind text, from_state text, to_state text, fact_id text, subject_id uuid,
  field_id text, anchor text, due_at timestamptz, edge_generation integer, edge_revision bigint
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT c.company_id, c.record_id, c.record_type, event.domain_event_id,
         change.execution_principal_id, event.release_id, event.release_content_hash,
         c.kind, c.from_state, c.to_state, c.fact_id, c.subject_id,
         NULL::text, NULL::text, NULL::timestamptz, NULL::integer, NULL::bigint
    FROM platform.workflow_instances AS i
    JOIN platform.record_creation_occurrences AS c
      ON (c.tenant_id, c.environment_id, c.occurrence_id, c.record_type, c.record_id, c.company_id) =
         (i.tenant_id, i.environment_id, i.creation_occurrence_id, i.record_type, i.trigger_record_id, i.legal_entity_id)
     AND c.kind NOT IN ('scheduled', 'condition')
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
         g.field_id, g.anchor, g.due_at, NULL::integer, NULL::bigint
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
     AND CASE g.source
           WHEN 'change document' THEN invocation.invocation_id IS NOT NULL
           ELSE g.source_change_document_id IS NULL AND i.event_id IS NULL END
  UNION ALL
  SELECT c.company_id, c.record_id, c.record_type, event.domain_event_id,
         change.execution_principal_id, run.release_id, run.release_root,
         c.kind, NULL::text, NULL::text, NULL::text, NULL::uuid,
         NULL::text, NULL::text, NULL::timestamptz, c.edge_generation, c.edge_revision
    FROM platform.workflow_instances AS i
    JOIN platform.record_creation_occurrences AS c
      ON (c.tenant_id, c.environment_id, c.occurrence_id, c.record_type, c.record_id, c.company_id) =
         (i.tenant_id, i.environment_id, i.creation_occurrence_id, i.record_type, i.trigger_record_id, i.legal_entity_id)
     AND c.kind = 'condition'
    JOIN platform.workflow_condition_states AS s
      ON (s.tenant_id, s.environment_id, s.state_id, s.company_id, s.record_type, s.record_id, s.workflow_id) =
         (c.tenant_id, c.environment_id, c.condition_state_id, c.company_id, c.record_type, c.record_id, i.workflow_id)
    -- The full committed chain of the frozen write (every condition edge is
    -- a documented write): never a partial chain.
    JOIN platform.trust_business_change_documents AS change
      ON (change.tenant_id, change.environment_id, change.change_document_id, change.domain_event_id,
          change.record_type, change.record_id, change.revision) =
         (c.tenant_id, c.environment_id, c.source_change_document_id, i.event_id, c.record_type, c.record_id::text,
          c.edge_revision)
    JOIN platform.trust_domain_events AS event
      ON (event.tenant_id, event.environment_id, event.domain_event_id, event.change_document_id,
          event.invocation_id, event.outbox_id) =
         (change.tenant_id, change.environment_id, change.domain_event_id, change.change_document_id,
          change.invocation_id, change.outbox_id)
    JOIN platform.trust_action_invocations AS invocation
      ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id) =
         (event.tenant_id, event.environment_id, event.invocation_id)
     AND invocation.outcome = 'SUCCEEDED'
    JOIN platform.workflow_runs AS run
      ON (run.tenant_id, run.environment_id, run.instance_id, run.workflow_id) =
         (i.tenant_id, i.environment_id, i.instance_id, i.workflow_id)
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id, d.record_type) =
         (i.tenant_id, i.environment_id, run.release_id, i.workflow_id, c.record_type)
     AND d.event_type = 'northstar.runtime:event.record-condition-true'
   WHERE i.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND i.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND i.instance_id = instance
$$;
REVOKE ALL ON FUNCTION platform.workflow_record_trigger_scope(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_record_trigger_scope(uuid) TO north_star_workflow_worker;
