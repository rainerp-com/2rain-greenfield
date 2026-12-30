-- START-1: a workflow that a clock of the company starts, a failed run that goes on, and who looks after a workflow.
--
-- WHEN is a row of the shared schedule store (0143, 0162) of the kind `start.workflow`: a person makes, changes,
-- pauses and ends it by the calls that are there, with no release (ADR-0073, "By the clock"). WHAT may run is a
-- workflow of the live release whose own start says that a clock may. Nothing here opens in a signed-in store.
-- New rights of a login are the two functions at the end; everything else is a trigger, or a function that the
-- same login could call before.

ALTER TABLE platform.workflow_definitions
  ADD COLUMN clock jsonb CHECK (clock IS NULL OR (jsonb_typeof(clock) = 'object'
    AND (NOT clock ? 'each' OR (clock #>> '{each,recordTypeId}' IS NOT NULL AND clock #>> '{each,viewId}' IS NOT NULL
      AND clock #>> '{each,again}' IN ('once','eachTime'))))),
  -- What the check of this version found, for the picture: the places where the program calls out, and the way of each
  -- example. It is shown and decides nothing, so it is no part of what is approved.
  ADD COLUMN drawn jsonb CHECK (drawn IS NULL OR (jsonb_typeof(drawn->'sites') = 'array' AND jsonb_typeof(drawn->'paths') = 'array')),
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
        AND field_id IS NULL AND schedule IS NULL AND condition IS NULL END
    AND (event_type = 'northstar.runtime:event.clock-due') = (clock IS NOT NULL));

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
            ELSE jsonb_build_array(definition.condition) END
    || CASE WHEN definition.clock IS NULL THEN '[]'::jsonb
            ELSE jsonb_build_array(definition.clock) END)::text, 'UTF8')), 'hex')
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
                   ELSE jsonb_build_object('condition', d.condition) END
           || CASE WHEN d.clock IS NULL THEN '{}'::jsonb
                   ELSE jsonb_build_object('clock', d.clock) END)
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

-- A run by the clock names the clock and its day: the occurrence of 0143, which is there once. With `each` it names
-- the record found as well; without it there is none.
ALTER TABLE platform.workflow_instances
  ADD COLUMN schedule_id uuid, ADD COLUMN schedule_day date, ADD COLUMN planned_at timestamptz, ADD COLUMN late boolean, ADD COLUMN once_of text,
  DROP CONSTRAINT workflow_instances_trigger_source,
  ADD CONSTRAINT workflow_instances_trigger_source CHECK (CASE WHEN schedule_id IS NOT NULL THEN
      schedule_day IS NOT NULL AND planned_at IS NOT NULL AND late IS NOT NULL AND outbox_id IS NULL AND event_id IS NULL
      AND receipt_id IS NULL AND creation_occurrence_id IS NULL AND causation_depth = 0
      AND (trigger_record_id IS NULL) = (record_type IS NULL)
    ELSE schedule_day IS NULL AND planned_at IS NULL AND late IS NULL AND once_of IS NULL AND trigger_record_id IS NOT NULL AND (
      (outbox_id IS NOT NULL AND receipt_id = trigger_record_id AND record_type IS NULL
        AND creation_occurrence_id IS NULL AND causation_depth = 0)
      OR (outbox_id IS NULL AND receipt_id IS NULL AND record_type IS NOT NULL
        AND creation_occurrence_id IS NOT NULL)) END),
  DROP CONSTRAINT workflow_instances_event_or_occurrence,
  ADD CONSTRAINT workflow_instances_event_or_occurrence CHECK (
    event_id IS NOT NULL OR creation_occurrence_id IS NOT NULL OR schedule_id IS NOT NULL),
  ADD CONSTRAINT workflow_instances_clock FOREIGN KEY (tenant_id, environment_id, schedule_id, schedule_day)
    REFERENCES platform.schedule_occurrences (tenant_id, environment_id, schedule_id, occurrence_key);
-- Once for a clock, a day and, where it looks for records, a record.
CREATE UNIQUE INDEX workflow_instances_clock_start_key ON platform.workflow_instances
  (tenant_id, environment_id, schedule_id, schedule_day, trigger_record_id) NULLS NOT DISTINCT WHERE schedule_id IS NOT NULL;
-- "Once for a record": for as long as this very trigger stands, whichever clock looks. A record that leaves the view and
-- comes back had its run; one whose start was dropped had none. So it is no key: `workflow_clock_instance` asks it, one at a time.
CREATE INDEX workflow_instances_clock_once_idx ON platform.workflow_instances
  (tenant_id, environment_id, legal_entity_id, workflow_id, once_of, trigger_record_id) WHERE once_of IS NOT NULL;
-- "The last one still runs": those that a clock started, by workflow.
CREATE INDEX workflow_instances_clock_idx ON platform.workflow_instances
  (tenant_id, environment_id, legal_entity_id, workflow_id, planned_at) WHERE schedule_id IS NOT NULL;
-- One clock that has not ended for each company and thing it starts. A press of "Start now" is none.
CREATE UNIQUE INDEX schedules_one_clock ON platform.schedules
  (tenant_id, environment_id, company_id, kind, (payload #>> '{starts,kind}'), (payload #>> '{starts,id}'))
  WHERE kind LIKE 'start.%' AND state <> 'ended' AND NOT payload ? 'press';

-- Whether a person still belongs to a company: an active account with a live role that reaches it (0143 asks the
-- same of whoever is signed in).
CREATE FUNCTION north_star_internal.workflow_person_stands(t uuid, e uuid, person uuid, company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.staff_accounts s
    JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, principal_id)
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, person) AND s.status = 'active'
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company))
$$;

-- Whether a person may set, pause and end the clocks of a workflow: who may stop a run (0394), or whose workflow it is;
-- and they belong to the company. Asked when a clock is set and again at every start.
CREATE FUNCTION north_star_internal.workflow_person_may_stop(t uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT v.eligible FROM platform.release_approver_eligibility_events v
      WHERE v.tenant_id = t AND v.principal_id = person ORDER BY v.policy_version DESC LIMIT 1), false)
    AND NOT north_star_internal.staff_design_review_only(t, person)
$$;

-- The fixed ID of one start: the same however often it is tried, and another for every clock, day and record.
CREATE FUNCTION north_star_internal.workflow_clock_event(clock uuid, day date, record uuid) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (substr(h,1,12) || '8' || substr(h,14,3) || '8' || substr(h,18,15))::uuid
    FROM (SELECT encode(sha256(convert_to('northstar.clock-start/v1:' || clock || ':' || to_char(day,'YYYY-MM-DD') || ':'
      || coalesce(record::text,''),'UTF8')),'hex') AS h) x
$$;

CREATE OR REPLACE FUNCTION platform.workflow_record_trigger_scope(instance uuid)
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
  UNION ALL
  -- By the clock: everything comes from the row of the clock itself, which the instance names by its key.
  SELECT i.legal_entity_id, i.trigger_record_id, i.record_type,
         north_star_internal.workflow_clock_event(i.schedule_id, i.schedule_day, i.trigger_record_id),
         i.trigger_principal_id, run.release_id, run.release_root,
         'clock', NULL::text,
         CASE WHEN NOT north_star_internal.workflow_person_stands(i.tenant_id, i.environment_id, i.trigger_principal_id, i.legal_entity_id)
           THEN 'gone' END, NULL::text, i.schedule_id,
         NULL::text, i.schedule_day::text, i.planned_at, i.late::integer, NULL::bigint
    FROM platform.workflow_instances AS i
    JOIN platform.workflow_runs AS run
      ON (run.tenant_id, run.environment_id, run.instance_id, run.workflow_id) =
         (i.tenant_id, i.environment_id, i.instance_id, i.workflow_id)
    JOIN platform.workflow_definitions AS d
      ON (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) =
         (i.tenant_id, i.environment_id, run.release_id, i.workflow_id)
     AND d.event_type = 'northstar.runtime:event.clock-due'
     AND d.clock #>> '{each,recordTypeId}' IS NOT DISTINCT FROM i.record_type
   WHERE i.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND i.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND i.instance_id = instance AND i.schedule_id IS NOT NULL
$$;

CREATE OR REPLACE FUNCTION north_star_internal.workflow_started_type(i platform.workflow_instances) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN i.schedule_id IS NOT NULL THEN i.record_type ELSE coalesce(i.record_type,'northstar.app:entity.goods_receipt') END
$$;


-- Who looks after a workflow in one company: who is told when a run of it fails, and may let it go on. Nobody named:
-- whoever approved it. One row for each time it was given; the last one counts.
CREATE TABLE platform.workflow_owners (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  workflow_id text NOT NULL CHECK (workflow_id ~ '^[a-z][a-z0-9-]{0,63}$'),
  turn integer NOT NULL CHECK (turn >= 1),
  owner_principal_id uuid NOT NULL, named_by uuid NOT NULL,
  named_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, workflow_id, turn),
  FOREIGN KEY (tenant_id, environment_id, owner_principal_id) REFERENCES platform.staff_accounts
);
ALTER TABLE platform.workflow_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.workflow_owners FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.workflow_owners FROM PUBLIC;
CREATE TRIGGER workflow_owners_append_only BEFORE UPDATE OR DELETE ON platform.workflow_owners
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER workflow_owners_no_truncate BEFORE TRUNCATE ON platform.workflow_owners
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- Whose a workflow is in a company: the person named last while they belong to it, else whoever approved it, while they do.
-- Nobody then: it is everybody's who may stop a run there (`workflow_run_rows`), so that what fails is always told to somebody.
CREATE FUNCTION north_star_internal.workflow_owner_of(t uuid, e uuid, company uuid, workflow text) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT CASE WHEN north_star_internal.workflow_person_stands(t, e, o.owner_principal_id, company) THEN o.owner_principal_id END
      FROM platform.workflow_owners o WHERE (o.tenant_id, o.environment_id, o.company_id, o.workflow_id) = (t, e, company, workflow)
      ORDER BY o.turn DESC LIMIT 1),
    (SELECT w.approver_id FROM platform.active_release_pointers p JOIN platform.workflow_activation_watermarks w
        ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) = (p.tenant_id, p.environment_id, p.pointer_id, p.fence)
      WHERE (p.tenant_id, p.environment_id) = (t, e) AND north_star_internal.workflow_person_stands(t, e, w.approver_id, company)))
$$;
-- The person has a role that writes changes (0040 asks the same of whoever is signed in), or approves them: they may open
-- a workflow and read what it does.
CREATE FUNCTION north_star_internal.workflow_person_may_open(t uuid, e uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.workflow_person_may_stop(t, person) OR EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
     WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, person) AND m.revoked_at IS NULL AND r.revoked_at IS NULL
       AND g.revoked_at IS NULL AND m.legal_entity_id IS NULL
       AND (g.permission_id, g.resource_id) = ('northstar.runtime:permission.customize_author','northstar.runtime:customization.application'))
$$;
CREATE FUNCTION north_star_internal.workflow_clock_may(t uuid, e uuid, person uuid, company uuid, workflow text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT north_star_internal.is_not_a_person(t, e, person) AND north_star_internal.workflow_person_stands(t, e, person, company)
    AND (north_star_internal.workflow_person_may_stop(t, person)
      OR (north_star_internal.workflow_owner_of(t, e, company, workflow) = person AND north_star_internal.workflow_person_may_open(t, e, person)))
$$;

-- The worker names a clock, a day and a workflow; whose clock it is, when it was due and whether the row really
-- names that workflow and company is read here. Its occurrence has to be under way.
CREATE FUNCTION north_star_internal.workflow_clock_instance() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE o platform.schedule_occurrences; s platform.schedules; said jsonb; BEGIN
  IF (NEW.tenant_id, NEW.environment_id) IS DISTINCT FROM
     (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     OR EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot') THEN
    RAISE EXCEPTION 'schedule.startRefused'; END IF;
  -- The time first and the clock after it. A pause takes them the other way round; where the two meet, PostgreSQL ends one and
  -- that one is tried again.
  SELECT * INTO o FROM platform.schedule_occurrences x WHERE (x.tenant_id, x.environment_id, x.schedule_id, x.occurrence_key)
    = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id, NEW.schedule_day) FOR UPDATE;
  SELECT * INTO s FROM platform.schedules x
    WHERE (x.tenant_id, x.environment_id, x.schedule_id) = (NEW.tenant_id, NEW.environment_id, NEW.schedule_id);
  SELECT v.payload INTO said FROM platform.schedule_revisions v WHERE (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
    = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision);
  IF o.state IS DISTINCT FROM 'claimed' OR s.kind IS DISTINCT FROM 'start.workflow'
     OR said #>> '{starts,kind}' IS DISTINCT FROM 'workflow' OR said #>> '{starts,id}' IS DISTINCT FROM NEW.workflow_id
     OR s.company_id IS DISTINCT FROM NEW.legal_entity_id THEN RAISE EXCEPTION 'schedule.startRefused'; END IF;
  IF NOT north_star_internal.workflow_clock_may(s.tenant_id, s.environment_id, s.owner_principal_id, s.company_id, NEW.workflow_id) THEN
    RAISE EXCEPTION 'schedule.holderGone'; END IF;
  NEW.once_of := (SELECT CASE WHEN d.clock #>> '{each,again}' = 'once' THEN encode(sha256(convert_to(d.clock::text,'UTF8')),'hex') END
    FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
    WHERE (p.tenant_id, p.environment_id, d.workflow_id) = (s.tenant_id, s.environment_id, NEW.workflow_id));
  -- "Once for a record": what has a run, or waits for its turn, had its start. Two that look at once take turns.
  IF NEW.once_of IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('northstar.workflow-clock/v1:' || concat_ws('/', s.tenant_id, s.environment_id, s.company_id, NEW.workflow_id), 0));
    IF EXISTS (SELECT FROM platform.workflow_instances b
        LEFT JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id, workflow_id)
        LEFT JOIN platform.workflow_deferred_starts q USING (tenant_id, environment_id, instance_id, workflow_id)
        WHERE (b.tenant_id, b.environment_id, b.legal_entity_id, b.workflow_id, b.once_of, b.trigger_record_id)
            = (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.workflow_id, NEW.once_of, NEW.trigger_record_id)
          AND (r.run_id IS NOT NULL OR q.disposition IN ('deferred','rate-limit-overflow'))) THEN RETURN NULL; END IF; END IF;
  -- "If the last one still runs: leave it out." What still waits for its turn counts; a run that stands still does not.
  IF said->>'overlap' = 'skip' AND EXISTS (SELECT FROM platform.workflow_instances b
      LEFT JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id, workflow_id)
      LEFT JOIN platform.workflow_deferred_starts q USING (tenant_id, environment_id, instance_id, workflow_id)
      WHERE (b.tenant_id, b.environment_id, b.legal_entity_id, b.workflow_id) = (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.workflow_id)
        AND b.schedule_id IS NOT NULL AND (b.schedule_id, b.schedule_day) <> (NEW.schedule_id, NEW.schedule_day)
        AND (r.status IN ('RUNNABLE','WAITING','CAPACITY_WAIT') OR (r.run_id IS NULL AND q.disposition = 'deferred')))
    THEN RAISE EXCEPTION 'schedule.stillRuns'; END IF;
  NEW.trigger_principal_id := s.owner_principal_id;
  NEW.planned_at := o.due_at;
  NEW.late := o.claimed_at > o.due_at + interval '5 minutes';
  RETURN NEW; END $$;
CREATE TRIGGER workflow_clock_instance BEFORE INSERT ON platform.workflow_instances
  FOR EACH ROW WHEN (NEW.schedule_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.workflow_clock_instance();

-- "If the last one still runs: wait". The start waits its turn where every start does that waits (0067), and is
-- told there. Before the other limits: triggers of one kind run in the order of their names.
CREATE FUNCTION north_star_internal.workflow_clock_turn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i platform.workflow_instances; BEGIN
  SELECT * INTO i FROM platform.workflow_instances x
    WHERE (x.tenant_id, x.environment_id, x.instance_id) = (NEW.tenant_id, NEW.environment_id, NEW.instance_id);
  IF i.schedule_id IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.workflow_limit_key(NEW.tenant_id, NEW.environment_id));
  -- One that waited is asked again whose it is: a person who may have no clock any more starts nothing.
  IF NOT north_star_internal.workflow_clock_may(i.tenant_id, i.environment_id, i.trigger_principal_id, i.legal_entity_id, i.workflow_id) THEN
    UPDATE platform.workflow_deferred_starts q SET disposition = 'dismissed'
      WHERE (q.tenant_id, q.environment_id, q.instance_id) = (i.tenant_id, i.environment_id, i.instance_id) AND q.disposition = 'deferred';
    RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.schedule_occurrences o JOIN platform.schedule_revisions v
      ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision) = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision)
      WHERE (o.tenant_id, o.environment_id, o.schedule_id, o.occurrence_key) = (i.tenant_id, i.environment_id, i.schedule_id, i.schedule_day)
        AND v.payload->>'overlap' = 'wait')
    OR EXISTS (SELECT FROM platform.workflow_runs r
      WHERE (r.tenant_id, r.environment_id, r.instance_id) = (NEW.tenant_id, NEW.environment_id, NEW.instance_id))
    OR NOT EXISTS (SELECT FROM platform.workflow_instances b
      LEFT JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id, workflow_id)
      LEFT JOIN platform.workflow_deferred_starts q USING (tenant_id, environment_id, instance_id, workflow_id)
      WHERE (b.tenant_id, b.environment_id, b.legal_entity_id, b.workflow_id) = (i.tenant_id, i.environment_id, i.legal_entity_id, i.workflow_id)
        AND b.schedule_id IS NOT NULL AND b.planned_at < i.planned_at
        AND (r.status IN ('RUNNABLE','WAITING','CAPACITY_WAIT') OR (r.run_id IS NULL AND q.disposition = 'deferred')))
    THEN RETURN NEW; END IF;
  INSERT INTO platform.workflow_deferred_starts (tenant_id, environment_id, instance_id, workflow_id, pointer_id, fence, disposition, not_before)
    VALUES (NEW.tenant_id, NEW.environment_id, NEW.instance_id, NEW.workflow_id, NEW.pointer_id, NEW.initial_fence, 'deferred',
      clock_timestamp() + interval '15 seconds')
    ON CONFLICT (tenant_id, environment_id, instance_id) DO UPDATE SET not_before = EXCLUDED.not_before
      WHERE platform.workflow_deferred_starts.disposition = 'deferred';
  RETURN NULL; END $$;
CREATE TRIGGER workflow_clock_turn BEFORE INSERT ON platform.workflow_runs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.workflow_clock_turn();

-- By which roles whoever approved the live workflows held their rights on the day they went live, those taken away since with
-- them: what such a role is kept from stays kept from a run by the clock. Only a robot of that release asks it.
CREATE FUNCTION platform.workflow_approved_roles(pointer uuid, at_fence bigint) RETURNS TABLE (role_id uuid, role_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.role_id, r.role_key FROM platform.workflow_activation_watermarks w JOIN platform.current_policy_roles r USING (tenant_id, environment_id)
   WHERE (w.tenant_id, w.environment_id, w.pointer_id, w.fence)
       = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), pointer, at_fence)
     AND r.role_id IN (SELECT (g->>3)::uuid FROM jsonb_array_elements(w.approver_grants) g)
     AND EXISTS (SELECT FROM platform.workflow_definitions d WHERE (d.tenant_id, d.environment_id, d.release_id, d.automation_principal_id)
       = (w.tenant_id, w.environment_id, w.release_id, nullif(current_setting('north_star.principal_id', true), '')::uuid))
$$;

-- A clock that starts something is set by who may stop a run or whose workflow it is, in a local store, on a workflow of the
-- live release that says that a clock may start it. A routine of the assistant will be one more kind, with its own question here.
CREATE FUNCTION north_star_internal.workflow_clock_set() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     OR NOT north_star_internal.workflow_clock_may(NEW.tenant_id, NEW.environment_id, NEW.owner_principal_id, NEW.company_id, NEW.payload #>> '{starts,id}')
    THEN RAISE EXCEPTION 'schedule.unavailable'; END IF;
  IF NEW.payload #>> '{starts,kind}' IS DISTINCT FROM 'workflow' OR NEW.payload->>'overlap' IS NULL
     OR NEW.payload->>'overlap' NOT IN ('skip','wait','beside') OR NOT EXISTS (
      SELECT FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
       WHERE (p.tenant_id, p.environment_id) = (NEW.tenant_id, NEW.environment_id)
         AND d.workflow_id = NEW.payload #>> '{starts,id}' AND d.clock IS NOT NULL) THEN
    RAISE EXCEPTION 'schedule.startRefused'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER workflow_clock_set BEFORE INSERT OR UPDATE OF revision ON platform.schedules
  FOR EACH ROW WHEN (NEW.kind = 'start.workflow') EXECUTE FUNCTION north_star_internal.workflow_clock_set();

-- As in 0143. And: a clock that starts something and whose person may have none any more stops here, with the reason `holder`,
-- whatever its worker found: the database looks for itself. A time that started nothing says that this is why.
CREATE OR REPLACE FUNCTION platform.schedule_finish(c uuid, id uuid, key date, token uuid, final_state text, result jsonb)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); gone boolean; BEGIN
  IF final_state NOT IN ('done','withheld','failed') OR token IS NULL THEN RAISE EXCEPTION 'schedule.finishInvalid'; END IF;
  gone := EXISTS (SELECT FROM platform.schedules s WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id, s.kind) = (t, e, c, id, 'start.workflow')
    AND NOT north_star_internal.workflow_clock_may(t, e, s.owner_principal_id, c, s.payload #>> '{starts,id}'));
  IF gone AND coalesce(result->>'started', '0') = '0' THEN
    final_state := 'withheld'; result := jsonb_build_object('reason', 'holder'); END IF;
  UPDATE platform.schedule_occurrences o SET state = final_state, outcome = result, finished_at = clock_timestamp(),
      lease_token = NULL, lease_until = NULL
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key) = (t, e, c, id, key)
      AND o.state = 'claimed' AND o.lease_token = token;
  IF NOT FOUND THEN RETURN false; END IF;
  IF gone THEN
    UPDATE platform.schedules s SET state = 'suspended', suspended_reason = 'holder'
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, c, id) AND s.state = 'active'; END IF;
  RETURN true; END $$;

-- As in 0276. And whoever's clock started a run started it: their own yes to it is a yes to their own entry.
CREATE OR REPLACE FUNCTION north_star_internal.staff_workflow_starters(t uuid,e uuid,run uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE entry(run_id,depth) AS (
    SELECT run,0
    UNION
    SELECT x.run_id,entry.depth+1 FROM entry
      JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(t,e,entry.run_id)
      JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
      JOIN platform.semantic_operation_receipts made ON (made.tenant_id,made.environment_id,made.domain_event_id)=(t,e,i.event_id)
      JOIN platform.workflow_effect_outbox x ON (x.tenant_id,x.environment_id,x.idempotency_key)=(t,e,made.idempotency_key)
     WHERE entry.depth<8
  )
  SELECT DISTINCT person.id FROM entry
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(t,e,entry.run_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.domain_event_id)=(t,e,i.event_id)
    CROSS JOIN LATERAL unnest(ARRAY[c.execution_principal_id,c.initiating_human_id,c.delegating_principal_id]) person(id)
   WHERE person.id IS NOT NULL
  UNION
  SELECT i.trigger_principal_id FROM entry
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(t,e,entry.run_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
   WHERE i.schedule_id IS NOT NULL
$$;

-- What a workflow asks a yes for, and what a person lets go on after a new version, as in 0070. And a run by the clock may ask and
-- go on as well: its company is the run's own, which the database set when the clock came due.
CREATE OR REPLACE FUNCTION platform.workflow_approval_worklist(requested_run uuid DEFAULT NULL)
RETURNS TABLE (run_id uuid, cursor integer, fence bigint, plan bytea, plan_digest text, company_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  -- Resolve each pending approval's trigger company once, over the pending set
  -- only, before the catalog and permission joins multiply the rows.
  WITH source_scope AS MATERIALIZED (
    SELECT a.run_id, a.cursor, source.company
      FROM platform.workflow_pending_approvals AS a
      JOIN platform.workflow_runs AS r USING (tenant_id, environment_id, run_id)
      JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
      JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
      JOIN LATERAL (
      SELECT event.payload #>> '{legalEntityId,value}' AS company
        FROM platform.trust_domain_events AS event
        JOIN platform.trust_outbox AS source
          ON (source.tenant_id, source.environment_id, source.outbox_id, source.domain_event_id) =
             (event.tenant_id, event.environment_id, event.outbox_id, event.domain_event_id)
         AND (source.invocation_id, source.change_document_id, source.action_id) =
             (event.invocation_id, event.change_document_id, event.action_id)
         AND (source.release_id, source.release_content_hash, source.event_type, source.event_schema_version) =
             (event.release_id, event.release_content_hash, event.event_type, event.event_schema_version)
        JOIN platform.trust_action_invocations AS invocation
          ON (invocation.tenant_id, invocation.environment_id, invocation.invocation_id, invocation.action_id) =
             (event.tenant_id, event.environment_id, event.invocation_id, event.action_id)
         AND (invocation.release_id, invocation.release_content_hash) = (event.release_id, event.release_content_hash)
         AND invocation.outcome = 'SUCCEEDED'
         AND invocation.policy_inputs #>> '{legalEntityId,representation}' = 'VALUE'
         AND invocation.policy_inputs #>> '{legalEntityId,value}' = event.payload #>> '{legalEntityId,value}'
        JOIN platform.trust_business_change_documents AS change
          ON (change.tenant_id, change.environment_id, change.change_document_id) =
             (event.tenant_id, event.environment_id, event.change_document_id)
         AND (change.invocation_id, change.outbox_id, change.domain_event_id) =
             (event.invocation_id, event.outbox_id, event.domain_event_id)
         AND (change.release_id, change.release_content_hash, change.action_id) =
             (event.release_id, event.release_content_hash, event.action_id)
       WHERE i.creation_occurrence_id IS NULL AND i.schedule_id IS NULL
         AND (event.tenant_id, event.environment_id, event.domain_event_id, event.outbox_id) =
             (r.tenant_id, r.environment_id, i.event_id, i.outbox_id)
         AND (event.release_id, event.release_content_hash) = (r.release_id, r.release_root)
         AND event.event_type = d.event_type
         AND event.payload #>> '{legalEntityId,representation}' = 'VALUE'
      UNION ALL
      SELECT created.legal_entity_id::text
        FROM platform.workflow_record_trigger_scope(
          CASE WHEN i.creation_occurrence_id IS NOT NULL THEN i.instance_id END) AS created
       WHERE i.creation_occurrence_id IS NOT NULL
         AND (created.release_id, created.release_content_hash, created.record_type) =
             (r.release_id, r.release_root, d.record_type)
      UNION ALL
      SELECT i.legal_entity_id::text WHERE i.schedule_id IS NOT NULL
      ) AS source ON true
     WHERE a.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
       AND a.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
       AND (requested_run IS NULL OR a.run_id = requested_run)
       AND a.status = 'PENDING'
       -- A staff-retried wait keeps its old-fence PENDING row; only the run's
       -- current fence is listable, so each (run, cursor) resolves once.
       AND a.fence = r.execution_fence
  )
  SELECT a.run_id, a.cursor, a.fence, a.plan, a.plan_digest, target_scope.company_id
    FROM platform.workflow_pending_approvals AS a
    JOIN platform.workflow_runs AS r USING (tenant_id, environment_id, run_id)
    JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
    JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
    JOIN platform.active_release_pointers AS p
      ON (p.tenant_id, p.environment_id, p.pointer_id, p.fence, p.release_id) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.execution_fence, r.release_id)
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence, w.release_id, w.release_root) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.execution_fence, r.release_id, r.release_root)
    JOIN platform.workflow_activation_watermarks AS initial
      ON (initial.tenant_id, initial.environment_id, initial.pointer_id, initial.fence, initial.release_id, initial.release_root) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.initial_fence, r.release_id, r.release_root)
    JOIN platform.workflow_journal AS j
      ON (j.tenant_id, j.environment_id, j.run_id, j.cursor) =
         (a.tenant_id, a.environment_id, a.run_id, a.cursor)
    JOIN source_scope
      ON (source_scope.run_id, source_scope.cursor) = (a.run_id, a.cursor)
    JOIN platform.tenant_releases AS release
      ON (release.tenant_id, release.environment_id, release.release_id, release.content_hash) =
         (r.tenant_id, r.environment_id, r.release_id, r.release_root)
    JOIN platform.app_package_revisions AS revision
      ON (revision.tenant_id, revision.revision_id) = (release.tenant_id, release.app_package_revision_id)
    JOIN platform.tenant_release_projection_links AS projection
      ON (projection.tenant_id, projection.environment_id, projection.release_id) =
         (r.tenant_id, r.environment_id, r.release_id)
     AND projection.projection_family_id = 'northstar.compiler:projection-family.operation-catalog'
    JOIN platform.tenant_release_chunk_links AS chunk
      ON (chunk.tenant_id, chunk.environment_id, chunk.release_id, chunk.projection_instance_id) =
         (projection.tenant_id, projection.environment_id, projection.release_id, projection.projection_instance_id)
    JOIN platform.release_artifact_blobs AS catalog
      ON catalog.content_hash = chunk.chunk_hash AND catalog.artifact_kind = 'projectionChunk'
    JOIN platform.tenant_release_projection_links AS storage_projection
      ON (storage_projection.tenant_id, storage_projection.environment_id, storage_projection.release_id) =
         (r.tenant_id, r.environment_id, r.release_id)
     AND storage_projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'
    JOIN platform.tenant_release_chunk_links AS storage_chunk
      ON (storage_chunk.tenant_id, storage_chunk.environment_id, storage_chunk.release_id, storage_chunk.projection_instance_id) =
         (storage_projection.tenant_id, storage_projection.environment_id, storage_projection.release_id, storage_projection.projection_instance_id)
    JOIN platform.release_artifact_blobs AS storage
      ON storage.content_hash = storage_chunk.chunk_hash AND storage.artifact_kind = 'projectionChunk'
    CROSS JOIN LATERAL (SELECT
      nullif(current_setting('north_star.principal_id', true), '')::uuid AS principal,
      convert_from(j.canonical_bytes, 'UTF8')::jsonb AS request,
      source_scope.company AS company
    ) AS binding
    -- Each catalog is parsed once per approval: the operation is matched
    -- first, and the target and permission are matched through it. OFFSET 0
    -- keeps each lookup from being flattened and reordered ahead of the
    -- operation, which re-parsed the operation catalog for every
    -- (permission, entity) pair.
    CROSS JOIN LATERAL (
      SELECT candidate.value
        FROM jsonb_array_elements(convert_from(catalog.canonical_bytes, 'UTF8')::jsonb->'operations') AS candidate(value)
       WHERE candidate.value->>'lifecycle' = 'active'
         AND candidate.value->>'tier' = 'o0'
         AND candidate.value->>'operationId' = binding.request->>'operationId'
      OFFSET 0
    ) AS operation
    CROSS JOIN LATERAL (
      SELECT candidate.value
        FROM jsonb_array_elements(convert_from(storage.canonical_bytes, 'UTF8')::jsonb->'entities') AS candidate(value)
       WHERE candidate.value->>'entityId' = operation.value #>> '{effect,entity,targetId}'
      OFFSET 0
    ) AS target
    CROSS JOIN LATERAL platform.workflow_approval_target_scope(
      a.tenant_id, a.environment_id, target.value, operation.value #>> '{effect,kind}', binding.request->'input'
    ) AS target_scope
    CROSS JOIN LATERAL (
      SELECT candidate.value
        FROM jsonb_array_elements(convert_from(revision.desired_state, 'UTF8')::jsonb->'permissions') AS candidate(value)
       WHERE candidate.value->>'permissionId' = operation.value->>'permissionId'
         AND candidate.value->>'lifecycle' = 'active'
      OFFSET 0
    ) AS permission
   WHERE a.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND a.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND (requested_run IS NULL OR a.run_id = requested_run)
     AND a.status = 'PENDING' AND r.status = 'WAITING' AND a.fence = r.execution_fence
     AND binding.principal IS NOT NULL
     -- Whose clock it is entered it: their own yes would be no second person's.
     AND (i.schedule_id IS NULL OR i.trigger_principal_id <> binding.principal)
     AND NOT EXISTS (
       SELECT 1 FROM platform.workflow_definitions AS automation
        WHERE automation.tenant_id = a.tenant_id AND automation.automation_principal_id = binding.principal
     )
     AND COALESCE((
       SELECT eligible FROM platform.release_approver_eligibility_events AS eligibility
        WHERE eligibility.tenant_id = a.tenant_id AND eligibility.principal_id = binding.principal
        ORDER BY eligibility.policy_version DESC LIMIT 1
     ), false)
     AND w.verified_approval_binding AND initial.verified_approval_binding
     AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
     AND initial.definition_bindings->d.workflow_id->>'digest' = w.definition_bindings->d.workflow_id->>'digest'
     AND j.kind = 'REQUEST' AND binding.request->>'kind' = 'requestApproval'
     AND jsonb_typeof(binding.request->'input') = 'object'
     AND binding.company IS NOT NULL
     AND (NOT (binding.request->'input' ? 'legalEntityId')
       OR binding.request #>> '{input,legalEntityId}' = binding.company)
     AND convert_from(a.plan, 'UTF8')::jsonb = jsonb_build_object(
       'companyId', binding.company, 'cursor', a.cursor, 'fence', a.fence::text,
       'pointerId', r.pointer_id, 'releaseId', r.release_id, 'releaseRoot', r.release_root,
       'request', binding.request, 'runId', r.run_id
     )
     AND d.grants->'operations' ? (binding.request->>'operationId')
     AND permission.value->>'permissionId' = operation.value->>'permissionId'
     AND permission.value->>'lifecycle' = 'active'
     AND EXISTS (
       SELECT 1 FROM platform.current_policy_memberships AS membership
       JOIN platform.current_policy_roles AS role USING (tenant_id, environment_id, role_id)
       JOIN platform.current_policy_permission_grants AS grant_row USING (tenant_id, environment_id, role_id)
        WHERE (membership.tenant_id, membership.environment_id, membership.principal_id) =
              (a.tenant_id, a.environment_id, binding.principal)
          AND membership.revoked_at IS NULL AND role.revoked_at IS NULL AND grant_row.revoked_at IS NULL
          AND grant_row.permission_id = 'northstar.runtime:permission.semantic-operation-boundary'
          AND grant_row.resource_id = 'northstar.runtime:gateway.semantic-operation'
     )
     AND EXISTS (
       SELECT 1 FROM platform.current_policy_memberships AS membership
       JOIN platform.current_policy_roles AS role USING (tenant_id, environment_id, role_id)
       JOIN platform.current_policy_permission_grants AS grant_row USING (tenant_id, environment_id, role_id)
        WHERE (membership.tenant_id, membership.environment_id, membership.principal_id) =
              (a.tenant_id, a.environment_id, binding.principal)
          AND membership.revoked_at IS NULL AND role.revoked_at IS NULL AND grant_row.revoked_at IS NULL
          AND (membership.legal_entity_id IS NULL OR membership.legal_entity_id = target_scope.company_id)
          AND grant_row.permission_id = operation.value->>'permissionId'
          AND grant_row.resource_id = permission.value #>> '{resource,targetId}'
          AND NOT COALESCE(operation.value->'excludedRoleKeys' ? role.role_key, false)
     )
   ORDER BY r.created_at, a.run_id, a.cursor
   LIMIT 100
$$;
CREATE OR REPLACE FUNCTION north_star_internal.staff_retry_terms(t uuid,e uuid,target uuid,company uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('run',r.run_id,'instance',i.instance_id,'occurrence',i.event_id,'workflow',r.workflow_id,
    'release',r.release_id,'root',r.release_root,'pointer',p.pointer_id,'originalFence',r.initial_fence::text,
    'previousFence',r.execution_fence::text,'fence',p.fence::text,'company',i.legal_entity_id,
    'body',d.body_digest,'executable',d.executable_digest,'sdk',d.sdk_digest,'sdkVersion',d.sdk_version,'host',d.host_version,'engine',d.engine_build,
    'definition',platform.workflow_definition_digest(d),'journal',(
      SELECT coalesce(jsonb_agg(jsonb_build_array(j.cursor,j.kind,j.journal_id,encode(sha256(j.canonical_bytes),'hex'))
        ORDER BY j.cursor,j.kind,j.journal_id),'[]'::jsonb) FROM platform.workflow_journal j
      WHERE (j.tenant_id,j.environment_id,j.run_id)=(r.tenant_id,r.environment_id,r.run_id)))
  FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
  JOIN platform.workflow_definitions d USING (tenant_id,environment_id,workflow_id,release_id)
  JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,pointer_id)
  JOIN platform.workflow_activation_watermarks w USING (tenant_id,environment_id,release_id,pointer_id,release_root)
  JOIN platform.workflow_activation_watermarks old ON (old.tenant_id,old.environment_id,old.pointer_id,old.fence,old.release_id,old.release_root)
    =(r.tenant_id,r.environment_id,r.pointer_id,r.initial_fence,r.release_id,r.release_root)
  JOIN LATERAL (
    SELECT event.payload #>> '{legalEntityId,value}' AS source_company
      FROM platform.trust_domain_events event
      JOIN platform.trust_action_invocations invocation ON (invocation.tenant_id,invocation.environment_id,invocation.invocation_id,invocation.action_id,
        invocation.release_id,invocation.release_content_hash)=(event.tenant_id,event.environment_id,event.invocation_id,event.action_id,r.release_id,r.release_root)
        AND invocation.outcome='SUCCEEDED'
     WHERE i.creation_occurrence_id IS NULL AND i.schedule_id IS NULL
       AND (event.tenant_id,event.environment_id,event.domain_event_id,event.outbox_id,
        event.release_id,event.release_content_hash,event.event_type)=(r.tenant_id,r.environment_id,i.event_id,i.outbox_id,r.release_id,r.release_root,d.event_type)
       AND invocation.policy_inputs #>> '{legalEntityId,representation}'='VALUE'
       AND invocation.policy_inputs #>> '{legalEntityId,value}'=event.payload #>> '{legalEntityId,value}'
    UNION ALL
    SELECT created.legal_entity_id::text FROM platform.workflow_record_trigger_scope(
      CASE WHEN i.creation_occurrence_id IS NOT NULL THEN i.instance_id END) created
     WHERE i.creation_occurrence_id IS NOT NULL
       AND (created.release_id,created.release_content_hash,created.record_type)=(r.release_id,r.release_root,d.record_type)
    UNION ALL
    SELECT i.legal_entity_id::text WHERE i.schedule_id IS NOT NULL
  ) source_scope ON true
  WHERE r.tenant_id=t AND r.environment_id=e AND r.run_id=target AND i.legal_entity_id=company
    AND source_scope.source_company=company::text
    AND r.status='SUSPENDED' AND r.reason='stale-release-pin' AND p.fence>r.execution_fence
    AND w.fence=p.fence AND old.verified_approval_binding AND w.verified_approval_binding
    AND w.definition_bindings->r.workflow_id->>'digest'=platform.workflow_definition_digest(d)
    AND old.definition_bindings->r.workflow_id=w.definition_bindings->r.workflow_id
$$;

-- As in 0162. Several hosts share the store, each with the kinds it can run: one that says which (its own setting, for
-- one transaction) is given no other, so it never ends a run that another host has to make. One that is still busy with
-- companies says which, in the same way, and is given another company's. And a clock that starts something says whose it is.
CREATE OR REPLACE FUNCTION platform.schedule_claim_due(row_limit integer, requested_at timestamptz)
RETURNS TABLE (company_id uuid, schedule_id uuid, kind text, revision integer, recurrence jsonb, payload jsonb,
  occurrence_key date, due_at timestamptz, lease_token uuid, attempts integer, retries integer, advance boolean,
  decided_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  now_ timestamptz := least(coalesce(requested_at, clock_timestamp()), clock_timestamp());
  kinds_here text[] := string_to_array(nullif(current_setting('north_star.schedule_kinds', true), ''), ',');
  busy uuid[] := coalesce(string_to_array(nullif(current_setting('north_star.schedule_busy', true), ''), ',')::uuid[], '{}');
  decided timestamptz; token uuid; taken integer := 0; r record; BEGIN
  IF t IS NULL OR e IS NULL OR row_limit IS NULL OR row_limit < 1 OR row_limit > 100 THEN
    RAISE EXCEPTION 'schedule.claimInvalid'; END IF;
  FOR r IN SELECT o.company_id, o.schedule_id, o.occurrence_key, o.due_at, o.attempts, o.retries, o.schedule_revision,
        s.owner_principal_id, s.kind, s.due_floor, s.state AS schedule_state, s.owner_ended, o.stop_on_expiry, v.recurrence, v.payload
      FROM platform.schedule_occurrences o
      JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      JOIN platform.schedule_revisions v ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
        = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision)
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.state = 'claimed' AND o.lease_until <= greatest(s.due_floor, now_)
        AND (kinds_here IS NULL OR s.kind = ANY(kinds_here)) AND s.company_id <> ALL(busy)
      ORDER BY o.lease_until, o.schedule_id LIMIT row_limit FOR UPDATE OF o, s SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    IF r.stop_on_expiry IS NOT NULL OR r.owner_ended OR r.schedule_state IN ('paused','suspended') THEN
      UPDATE platform.schedule_occurrences o SET state = 'skipped',
        skip_reason = coalesce(r.stop_on_expiry, r.schedule_state), lease_token = NULL,
        lease_until = NULL, finished_at = decided, outcome = jsonb_build_object('reason', 'schedule.notActive')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
          = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
      CONTINUE; END IF;
    IF r.attempts >= 3 THEN
      UPDATE platform.schedule_occurrences o SET state = 'failed', lease_token = NULL, lease_until = NULL,
        finished_at = decided, outcome = jsonb_build_object('reason', 'attempts.exhausted')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
          = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
      CONTINUE; END IF;
    token := gen_random_uuid();
    UPDATE platform.schedule_occurrences o SET lease_token = token, lease_until = decided + interval '5 minutes',
      attempts = o.attempts + 1, claimed_at = decided
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
        = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
    taken := taken + 1;
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.kind; revision := r.schedule_revision;
    recurrence := r.recurrence; payload := r.payload || CASE WHEN r.kind LIKE 'start.%' THEN jsonb_build_object('owner', r.owner_principal_id) ELSE '{}' END; occurrence_key := r.occurrence_key; due_at := r.due_at;
    lease_token := token; attempts := r.attempts + 1; retries := r.retries; advance := false; decided_at := decided;
    RETURN NEXT; END LOOP;
  IF taken >= row_limit THEN RETURN; END IF;
  FOR r IN SELECT o.company_id, o.schedule_id, o.occurrence_key, o.due_at, o.retries, o.schedule_revision,
        s.owner_principal_id, s.kind, s.due_floor, s.stale_after, s.owner_ended, s.state AS schedule_state, v.recurrence, v.payload
      FROM platform.schedule_occurrences o
      JOIN platform.schedules s USING (tenant_id, environment_id, company_id, schedule_id)
      JOIN platform.schedule_revisions v ON (v.tenant_id, v.environment_id, v.schedule_id, v.revision)
        = (o.tenant_id, o.environment_id, o.schedule_id, o.schedule_revision)
      WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.state = 'due' AND o.due_at <= greatest(s.due_floor, now_)
        AND (kinds_here IS NULL OR s.kind = ANY(kinds_here)) AND s.company_id <> ALL(busy)
        AND NOT EXISTS (SELECT FROM platform.schedule_occurrences p
          WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (t, e, o.schedule_id)
            AND (p.state = 'claimed' OR (p.state = 'due' AND p.occurrence_key < o.occurrence_key)))
      ORDER BY o.due_at, o.schedule_id LIMIT row_limit - taken FOR UPDATE OF o, s SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    IF r.owner_ended OR r.schedule_state IN ('paused','suspended')
       OR (r.stale_after IS NOT NULL AND decided > r.due_at + r.stale_after) THEN
      UPDATE platform.schedule_occurrences o SET state = 'skipped', finished_at = decided,
        skip_reason = CASE WHEN r.owner_ended OR r.schedule_state IN ('paused','suspended')
          THEN r.schedule_state ELSE 'stale' END,
        outcome = jsonb_build_object('reason', 'schedule.notRun')
        WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
          = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
      CONTINUE; END IF;
    token := gen_random_uuid();
    UPDATE platform.schedule_occurrences o SET state = 'claimed', lease_token = token,
      lease_until = decided + interval '5 minutes', attempts = o.attempts + 1, claimed_at = decided
      WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id, o.occurrence_key)
        = (t, e, r.company_id, r.schedule_id, r.occurrence_key);
    taken := taken + 1;
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.kind; revision := r.schedule_revision;
    recurrence := r.recurrence; payload := r.payload || CASE WHEN r.kind LIKE 'start.%' THEN jsonb_build_object('owner', r.owner_principal_id) ELSE '{}' END; occurrence_key := r.occurrence_key; due_at := r.due_at;
    lease_token := token; attempts := 1; retries := r.retries; advance := false; decided_at := decided;
    RETURN NEXT; END LOOP;
  IF taken >= row_limit THEN RETURN; END IF;
  FOR r IN SELECT s.company_id, s.schedule_id, s.owner_principal_id, s.kind, s.revision, s.recurrence, s.payload, s.next_key, s.next_due_at,
        s.due_floor
      FROM platform.schedules s
      WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.state = 'active'
        AND (kinds_here IS NULL OR s.kind = ANY(kinds_here)) AND s.company_id <> ALL(busy)
        AND s.next_due_at <= greatest(s.due_floor, now_) AND s.next_due_at > s.armed_at
        AND NOT EXISTS (SELECT FROM platform.schedule_occurrences p
          WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (t, e, s.schedule_id) AND p.state IN ('claimed','due'))
      ORDER BY s.next_due_at, s.schedule_id LIMIT row_limit - taken FOR UPDATE SKIP LOCKED LOOP
    decided := greatest(r.due_floor, now_);
    UPDATE platform.schedules s SET due_floor = decided
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.schedule_id) = (t, e, r.company_id, r.schedule_id);
    token := gen_random_uuid();
    INSERT INTO platform.schedule_occurrences AS o (tenant_id, environment_id, company_id, schedule_id, occurrence_key,
      due_at, schedule_revision, state, lease_token, lease_until, attempts, claimed_at)
    VALUES (t, e, r.company_id, r.schedule_id, r.next_key, r.next_due_at, r.revision, 'claimed', token,
      decided + interval '5 minutes', 1, decided)
    ON CONFLICT ON CONSTRAINT schedule_occurrences_once DO NOTHING;
    IF NOT FOUND THEN token := NULL; END IF;
    company_id := r.company_id; schedule_id := r.schedule_id; kind := r.kind; revision := r.revision;
    recurrence := r.recurrence; payload := r.payload || CASE WHEN r.kind LIKE 'start.%' THEN jsonb_build_object('owner', r.owner_principal_id) ELSE '{}' END; occurrence_key := r.next_key; due_at := r.next_due_at;
    lease_token := token; attempts := CASE WHEN token IS NULL THEN 0 ELSE 1 END; retries := 0; advance := true;
    decided_at := decided;
    RETURN NEXT; END LOOP; END $$;

-- As in 0162: one's own. And who may set the clocks of a workflow may pause or end anybody's. A clock belongs to who set it
-- last: setting one ends the one before it and begins a new one.
CREATE FUNCTION north_star_internal.workflow_clock_held(c uuid, id uuid) RETURNS platform.schedules
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules; BEGIN
  SELECT * INTO s FROM platform.schedules x WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id, x.kind)
    = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), c, id, 'start.workflow') FOR UPDATE;
  IF FOUND AND north_star_internal.workflow_clock_may(s.tenant_id, s.environment_id, north_star_internal.address_principal(), c, s.payload #>> '{starts,id}')
    THEN RETURN s; END IF;
  RETURN north_star_internal.schedule_own(c, id); END $$;
CREATE OR REPLACE FUNCTION platform.schedule_pause(c uuid, id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.workflow_clock_held(c, id); BEGIN
  IF s.state <> 'active' THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
  UPDATE platform.schedules x SET state = 'paused'
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (s.tenant_id, s.environment_id, c, id);
  -- Its current holder may still finish, but this lease must never be reclaimed.
  UPDATE platform.schedule_occurrences o SET stop_on_expiry = 'paused'
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (s.tenant_id, s.environment_id, c, id)
      AND o.state = 'claimed';
  UPDATE platform.schedule_occurrences o SET state = 'skipped', skip_reason = 'paused', finished_at = clock_timestamp(),
      outcome = jsonb_build_object('reason', 'schedule.paused')
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (s.tenant_id, s.environment_id, c, id)
      AND o.state = 'due';
  INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id, action, previous_state,
    actor_principal_id) VALUES (s.tenant_id, s.environment_id, c, id, 'pause', s.state,
    north_star_internal.address_principal()); END $$;
CREATE OR REPLACE FUNCTION platform.schedule_end(c uuid, id uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.schedules := north_star_internal.workflow_clock_held(c, id); BEGIN
  IF s.owner_ended THEN RAISE EXCEPTION 'schedule.notActive'; END IF;
  UPDATE platform.schedules x SET state = 'ended', owner_ended = true, suspended_reason = NULL, next_key = NULL, next_due_at = NULL
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.schedule_id) = (s.tenant_id, s.environment_id, c, id);
  UPDATE platform.schedule_occurrences o SET state = 'skipped', skip_reason = 'ended', finished_at = clock_timestamp(),
      outcome = jsonb_build_object('reason', 'schedule.ended')
    WHERE (o.tenant_id, o.environment_id, o.company_id, o.schedule_id) = (s.tenant_id, s.environment_id, c, id)
      AND o.state = 'due';
  INSERT INTO platform.schedule_actions (tenant_id, environment_id, company_id, schedule_id, action, previous_state,
    actor_principal_id) VALUES (s.tenant_id, s.environment_id, c, id, 'end', s.state,
    north_star_internal.address_principal()); END $$;

-- As in 0276. And for a run by the clock its person is asked again, under a lock on their account: the policy epoch, which
-- the writer holds already, moves with roles and rights and not with an account.
CREATE OR REPLACE FUNCTION platform.workflow_lock_runnable_effect(
  requested_run uuid, requested_pointer uuid, requested_release uuid,
  requested_fence bigint, requested_effect uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE clock_of platform.workflow_instances; BEGIN
  -- By the clock: the person's account, so that whoever closes it comes before this write or after it. It is never waited
  -- for: whoever ends an account holds it and then asks the policy epoch, which this write holds. One order everywhere:
  -- pointer, policy epoch, account (never waited for), run. Busy: this step is tried again in a later pass.
  SELECT i.* INTO clock_of FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
   WHERE (r.tenant_id, r.environment_id, r.run_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), requested_run)
     AND i.schedule_id IS NOT NULL;
  IF FOUND THEN
    PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id)
      = (clock_of.tenant_id, clock_of.environment_id, clock_of.trigger_principal_id) FOR SHARE SKIP LOCKED;
    IF NOT FOUND AND EXISTS (SELECT FROM platform.staff_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id)
      = (clock_of.tenant_id, clock_of.environment_id, clock_of.trigger_principal_id)) THEN
      RAISE EXCEPTION 'the account of the clock''s person is being changed' USING ERRCODE='PZ003'; END IF;
    IF NOT north_star_internal.workflow_person_stands(clock_of.tenant_id, clock_of.environment_id, clock_of.trigger_principal_id, clock_of.legal_entity_id)
      THEN -- Gone since the question was put: the next pass sees it and says so.
        RAISE EXCEPTION 'the clock''s person is no part of the company' USING ERRCODE='PZ003'; END IF; END IF;
  PERFORM 1
    FROM platform.workflow_runs AS r
    JOIN platform.workflow_effect_outbox AS e USING (tenant_id, environment_id, run_id)
    JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.initial_fence)
    JOIN platform.workflow_activation_watermarks AS active
      ON (active.tenant_id, active.environment_id, active.pointer_id, active.fence, active.release_id, active.release_root) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.execution_fence, r.release_id, r.release_root)
   WHERE r.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND r.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND d.automation_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND r.run_id = requested_run AND r.pointer_id = requested_pointer AND r.release_id = requested_release
     AND r.execution_fence = requested_fence AND r.status = 'RUNNABLE'
     AND (r.execution_fence = r.initial_fence OR EXISTS (
       SELECT 1 FROM platform.workflow_retry_decisions AS retry
        WHERE (retry.tenant_id, retry.environment_id, retry.run_id, retry.fence) =
              (r.tenant_id, r.environment_id, r.run_id, r.execution_fence)
     ))
     AND e.idempotency_key = requested_effect
     AND w.verified_approval_binding AND active.verified_approval_binding
     AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
     AND active.definition_bindings->d.workflow_id->>'digest' = w.definition_bindings->d.workflow_id->>'digest'
   FOR UPDATE OF r;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    AND NOT north_star_internal.staff_workflow_step_stands(nullif(current_setting('north_star.tenant_id',true),'')::uuid,
      nullif(current_setting('north_star.environment_id',true),'')::uuid,requested_run,requested_release,requested_fence,requested_effect)
    THEN RAISE EXCEPTION 'workflow approval no longer stands' USING ERRCODE='PZ002'; END IF;
  RETURN true; END
$$;

-- As in 0067, but for a start of a clock that waits its turn: the time has come and is recorded, so it is carried over to the
-- version that is live now, if a clock may start that and it looks for the same type. Else it is dropped, and told as such.
CREATE OR REPLACE FUNCTION north_star_internal.workflow_discard_starts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.workflow_deferred_starts q SET fence = NEW.fence
    FROM platform.workflow_instances i, platform.workflow_definitions d
   WHERE (q.tenant_id, q.environment_id, q.pointer_id) = (NEW.tenant_id, NEW.environment_id, NEW.pointer_id)
     AND q.fence < NEW.fence AND q.disposition IN ('deferred','rate-limit-overflow')
     AND (i.tenant_id, i.environment_id, i.instance_id) = (q.tenant_id, q.environment_id, q.instance_id) AND i.schedule_id IS NOT NULL
     AND (d.tenant_id, d.environment_id, d.release_id, d.workflow_id) = (NEW.tenant_id, NEW.environment_id, NEW.release_id, q.workflow_id)
     AND d.clock IS NOT NULL AND d.clock #>> '{each,recordTypeId}' IS NOT DISTINCT FROM i.record_type;
  UPDATE platform.workflow_deferred_starts SET disposition='activation-discarded',discarded_at_fence=NEW.fence
  WHERE (tenant_id,environment_id,pointer_id)=(NEW.tenant_id,NEW.environment_id,NEW.pointer_id)
    AND fence < NEW.fence AND disposition IN ('deferred','rate-limit-overflow');
  RETURN NEW; END $$;

CREATE FUNCTION north_star_internal.workflow_person_name(t uuid, e uuid, person uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.display_name FROM platform.staff_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, person)
$$;
-- Whose one run is: whose clock started it, while they belong to the company, and whose workflow it is. Both of them.
CREATE FUNCTION north_star_internal.workflow_run_owners(i platform.workflow_instances) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT array_remove(ARRAY[CASE WHEN i.schedule_id IS NOT NULL
      AND north_star_internal.workflow_person_stands(i.tenant_id, i.environment_id, i.trigger_principal_id, i.legal_entity_id) THEN i.trigger_principal_id END,
    nullif(north_star_internal.workflow_owner_of(i.tenant_id, i.environment_id, i.legal_entity_id, i.workflow_id),
      CASE WHEN i.schedule_id IS NOT NULL THEN i.trigger_principal_id END)], NULL)
$$;

-- A run that has failed, and is told to whose it is: every stop but the ones that a new version or a person made.
CREATE FUNCTION north_star_internal.workflow_has_failed(status text, reason text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT status = 'QUARANTINED' OR (status = 'SUSPENDED' AND reason <> 'stale-release-pin')
$$;
CREATE INDEX workflow_runs_failed_idx ON platform.workflow_runs (tenant_id, environment_id, created_at)
  WHERE status = 'QUARANTINED' OR (status = 'SUSPENDED' AND reason <> 'stale-release-pin');
-- A failed run that may go on from the step that failed: something refused it, or it kept failing. Not where the
-- program itself is wrong, for that would end the same way; `run-ends.ts` holds the same list, for the words.
CREATE FUNCTION north_star_internal.workflow_may_go_on(status text, reason text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT status IN ('QUARANTINED','SUSPENDED') AND (reason ~ '^[A-Z][A-Z0-9_]{2,99}$'
    OR reason IN ('kept-failing','clock-person-no-right','host-watchdog-expired','current-policy-refused','company-query-gave-no-rows','approval-no-longer-stands'))
$$;

-- Whose rights a run by the clock has is the person it began with, for good. While they are no part of the company it cannot go
-- on, whoever presses: it can be put away, and somebody else sets the clock.
CREATE FUNCTION north_star_internal.workflow_begun_for_gone(i platform.workflow_instances) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT i.schedule_id IS NOT NULL
    AND NOT north_star_internal.workflow_person_stands(i.tenant_id, i.environment_id, i.trigger_principal_id, i.legal_entity_id)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.workflow_run_proposals() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.status IN ('COMPLETED','CANCELLED','QUARANTINED','SUSPENDED') THEN
    UPDATE platform.workflow_proposals p SET status='lapsed', reason=CASE NEW.status WHEN 'COMPLETED' THEN 'run-ended'
        WHEN 'CANCELLED' THEN 'run-stopped' WHEN 'QUARANTINED' THEN 'run-failed' ELSE 'run-suspended' END
      WHERE (p.tenant_id,p.environment_id,p.run_id)=(NEW.tenant_id,NEW.environment_id,NEW.run_id)
        AND (p.status='open' OR (p.status='lapsed' AND p.reason='run-suspended' AND NEW.status<>'SUSPENDED'));
  ELSIF OLD.status IN ('SUSPENDED','QUARANTINED') THEN
    UPDATE platform.workflow_proposals p SET status='open', reason=NULL, fence=NEW.execution_fence
      WHERE (p.tenant_id,p.environment_id,p.run_id)=(NEW.tenant_id,NEW.environment_id,NEW.run_id)
        AND p.status='lapsed' AND p.reason IN ('run-suspended','run-failed'); END IF;
  RETURN NULL; END $$;

-- As in 0394, for a run that a changed release suspended. And a failed one, while the release it is pinned to is live at
-- the same fence: the same journal and keys, so what it did is replayed and a step under way is found by its receipt.
-- Who may: who may stop a run, or whose run it is.
CREATE OR REPLACE FUNCTION platform.workflow_try_again(run uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  old_fence bigint; new_fence bigint; entries integer; r platform.workflow_runs; i platform.workflow_instances; BEGIN
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN false; END IF;
  SELECT x.* INTO r FROM platform.workflow_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,run);
  SELECT x.* INTO i FROM platform.workflow_instances x WHERE (x.tenant_id,x.environment_id,x.instance_id)=(t,e,r.instance_id);
  IF north_star_internal.workflow_begun_for_gone(i) THEN RETURN false; END IF;
  IF north_star_internal.workflow_may_go_on(r.status,r.reason) THEN
    IF person IS NULL OR north_star_internal.is_not_a_person(t,e,person) THEN RETURN false; END IF;
    PERFORM 1 FROM platform.release_activation_authority_epochs x WHERE x.tenant_id=t FOR SHARE;
    PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
    PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
    SELECT x.* INTO r FROM platform.workflow_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,run) FOR UPDATE;
    IF NOT north_star_internal.workflow_may_go_on(r.status,r.reason) OR NOT north_star_internal.workflow_run_stands(r)
       OR NOT (platform.workflow_may_stop() OR person = ANY(north_star_internal.workflow_run_owners(i))) THEN RETURN false; END IF;
    INSERT INTO platform.workflow_journal (tenant_id,environment_id,run_id,cursor,kind,canonical_bytes) VALUES (t,e,run,0,'CONTROL',
      convert_to(format('{"fence":"%s","operator":"%s","reason":"goes-on"}',r.execution_fence,person),'UTF8'));
    UPDATE platform.workflow_runs x SET status='RUNNABLE', reason=NULL WHERE (x.tenant_id,x.environment_id,x.run_id)=(t,e,run);
    RETURN true; END IF;
  SELECT x.execution_fence INTO old_fence FROM platform.workflow_runs x
    WHERE (x.tenant_id,x.environment_id,x.run_id,x.status)=(t,e,run,'SUSPENDED');
  SELECT p.fence INTO new_fence FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  IF old_fence IS NULL OR new_fence IS NULL THEN RETURN false; END IF;
  SELECT count(*)::int INTO entries FROM platform.workflow_journal j
    WHERE (j.tenant_id,j.environment_id,j.run_id)=(t,e,run) AND j.kind IN ('REQUEST','RESULT');
  RETURN platform.workflow_apply_remedy(run,old_fence,new_fence,'retry',entries); END $$;

-- As in 0394. And a failed run can be put away: it is told no longer, and what it did stays.
CREATE OR REPLACE FUNCTION platform.workflow_stop_run(run uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  person uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; at_fence bigint; failed boolean; BEGIN
  IF person IS NULL OR north_star_internal.is_not_a_person(t,e,person)
     OR EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN false; END IF;
  PERFORM 1 FROM platform.release_activation_authority_epochs x WHERE x.tenant_id=t FOR SHARE;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  -- Whether it has failed is read under its lock: one that went on in between is a running one.
  SELECT r.execution_fence,coalesce(north_star_internal.workflow_has_failed(r.status,r.reason),false) INTO at_fence,failed FROM platform.workflow_runs r
    WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,run) AND r.status IN ('RUNNABLE','WAITING','CAPACITY_WAIT','SUSPENDED','QUARANTINED') FOR UPDATE;
  -- Whoever approves designs alone neither retries nor cancels a run (0192), and so stops none. Whose failed run it is may
  -- put that away.
  IF NOT FOUND OR NOT (north_star_internal.workflow_person_may_stop(t,person) OR (failed AND EXISTS (
      SELECT FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
       WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,run) AND person=ANY(north_star_internal.workflow_run_owners(i))))) THEN RETURN false; END IF;
  UPDATE platform.workflow_runs r SET status='CANCELLED', reason=CASE WHEN failed THEN 'put-away' ELSE 'stopped-by-person' END WHERE (r.tenant_id,r.environment_id,r.run_id)=(t,e,run);
  INSERT INTO platform.workflow_journal (tenant_id,environment_id,run_id,cursor,kind,canonical_bytes) VALUES (t,e,run,0,'CONTROL',
    convert_to(format('{"fence":"%s","operator":"%s","reason":"stopped-by-person"}',at_fence,person),'UTF8'));
  RETURN true; END $$;

-- As in 0394, with what a run by the clock was for, whose the run is, and whether it may go on; and, where
-- only the failed ones are asked for, narrowed to them, and to whose they are (`workflow_run_owners`), before the most are taken. The same login asks it.
DROP FUNCTION platform.workflow_run_rows(uuid,uuid,uuid,integer);
CREATE FUNCTION platform.workflow_run_rows(only_company uuid, only_record uuid, only_run uuid, most integer, only_failed boolean)
RETURNS TABLE (run_id uuid, release_id uuid, workflow_id text, company_id uuid, status text, reason text, began_at timestamptz,
  record_type text, record_id uuid, waits_until timestamptz, waits_day date, steps jsonb,
  clock_id uuid, planned_at timestamptz, late boolean, mine boolean, owner_name text, may_go_on boolean, gone boolean, gone_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.run_id,r.release_id,r.workflow_id,i.legal_entity_id,r.status,r.reason,r.created_at,north_star_internal.workflow_started_type(i),i.trigger_record_id,w.due_at,w.due_day,
      (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('cursor',q.cursor,'at',q.recorded_at,'kind',call.body->>'kind',
          'id',coalesce(call.body->>'id',call.body->>'act',call.body->>'operationId'),
          'says',coalesce(call.body->>'says',call.body->>'summary'),'milliseconds',call.body->'milliseconds',
          'ticket',call.body->'ticket','branches',call.body->'branches','finished',a.cursor IS NOT NULL,
          'twin',CASE WHEN call.body->>'kind'='propose' AND convert_from(a.canonical_bytes,'UTF8')::jsonb<>to_jsonb(q.cursor)
            THEN convert_from(a.canonical_bytes,'UTF8')::jsonb END,
          'met',CASE WHEN call.body->>'kind'='waitFor' THEN convert_from(a.canonical_bytes,'UTF8')::jsonb->'branch' END,
          'proposal',p.proposal_id,'about',CASE WHEN p.proposal_id IS NOT NULL THEN jsonb_build_object('recordTypeId',p.record_type,'recordId',p.record_id) END,
          'answer',coalesce(p.status,asked.stands),'why',p.reason,'by',coalesce(p.answered_by,asked.decided_by),
          'byName',(SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id,s.principal_id)
            =(q.tenant_id,q.environment_id,coalesce(p.answered_by,asked.decided_by))),'answeredAt',coalesce(p.answered_at,asked.decided_at),'note',p.note,
          'made',CASE WHEN p.made_id IS NOT NULL THEN jsonb_build_object('recordTypeId',p.made_type,'recordId',p.made_id) END))
          -- Whole, its empty values too: the application asks who may see each field it names, and hands none of it on.
          ||jsonb_build_object('input',call.body->'input') ORDER BY q.cursor),'[]'::jsonb)
        FROM platform.workflow_journal q CROSS JOIN LATERAL (SELECT convert_from(q.canonical_bytes,'UTF8')::jsonb AS body) call
        LEFT JOIN platform.workflow_journal a ON (a.tenant_id,a.environment_id,a.run_id,a.cursor,a.kind)
          =(q.tenant_id,q.environment_id,q.run_id,q.cursor,'RESULT')
        LEFT JOIN platform.workflow_proposals p ON (p.tenant_id,p.environment_id,p.run_id,p.cursor)=(q.tenant_id,q.environment_id,q.run_id,q.cursor)
        LEFT JOIN LATERAL (SELECT CASE x.status WHEN 'APPROVED' THEN 'agreed' WHEN 'DECLINED' THEN 'declined' WHEN 'PENDING' THEN 'open'
              ELSE 'lapsed' END AS stands,x.decided_by,x.decided_at FROM platform.workflow_pending_approvals x
            WHERE (x.tenant_id,x.environment_id,x.run_id,x.cursor)=(q.tenant_id,q.environment_id,q.run_id,q.cursor)
            ORDER BY x.fence DESC LIMIT 1) asked ON true
       WHERE (q.tenant_id,q.environment_id,q.run_id,q.kind)=(r.tenant_id,r.environment_id,r.run_id,'REQUEST'))
      ,i.schedule_id,i.planned_at,i.late,CASE WHEN own.ids='{}' THEN platform.workflow_may_stop() AND north_star_internal.schedule_member(i.legal_entity_id) ELSE me.person=ANY(own.ids) END,
      (SELECT string_agg(s.display_name,' and ' ORDER BY array_position(own.ids,s.principal_id)) FROM platform.staff_accounts s
        WHERE (s.tenant_id,s.environment_id)=(r.tenant_id,r.environment_id) AND s.principal_id=ANY(own.ids)),
      north_star_internal.workflow_may_go_on(r.status,r.reason) AND north_star_internal.workflow_run_stands(r) AND NOT away.gone,
      away.gone, CASE WHEN away.gone THEN north_star_internal.workflow_person_name(r.tenant_id,r.environment_id,i.trigger_principal_id) END
    -- Which runs, by index: those a record started or that ask something about it, else all.
    FROM (SELECT x.run_id FROM platform.workflow_runs x
           WHERE only_record IS NULL AND (NOT only_failed OR north_star_internal.workflow_has_failed(x.status,x.reason)) AND (x.tenant_id,x.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
             AND (only_run IS NULL OR x.run_id=only_run)
          UNION SELECT x.run_id FROM platform.workflow_instances s JOIN platform.workflow_runs x USING (tenant_id,environment_id,instance_id)
           WHERE only_record IS NOT NULL AND (s.tenant_id,s.environment_id,s.trigger_record_id)
             =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),only_record)
          UNION SELECT p.run_id FROM platform.workflow_proposals p
           WHERE only_record IS NOT NULL AND (p.tenant_id,p.environment_id,p.record_id)
             =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),only_record)) picked
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),picked.run_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    LEFT JOIN LATERAL (SELECT x.due_at,x.due_day FROM platform.workflow_waits x WHERE (x.tenant_id,x.environment_id,x.run_id)
      =(r.tenant_id,r.environment_id,r.run_id) AND NOT x.ended ORDER BY x.cursor DESC LIMIT 1) w ON r.status IN ('WAITING','SUSPENDED')
    -- Once for each run that was picked, and never for each pair of two: so both hang on the run, and are not taken apart.
    CROSS JOIN LATERAL (SELECT CASE WHEN r.run_id IS NOT NULL THEN north_star_internal.workflow_run_owners(i) END AS ids OFFSET 0) own
    CROSS JOIN (SELECT nullif(current_setting('north_star.principal_id',true),'')::uuid AS person) me
    CROSS JOIN LATERAL (SELECT r.run_id IS NOT NULL AND north_star_internal.workflow_begun_for_gone(i) AS gone OFFSET 0) away
   WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
     AND NOT north_star_internal.is_not_a_person(r.tenant_id,r.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
     -- As for the proposals: who may read the record is asked by the application alone.
     AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
     AND (only_company IS NULL OR i.legal_entity_id=only_company) AND (only_run IS NULL OR r.run_id=only_run)
     AND (NOT only_failed OR platform.workflow_may_stop() OR me.person=ANY(own.ids))
   ORDER BY r.created_at DESC,r.run_id LIMIT least(most,501)
$$;
REVOKE ALL ON FUNCTION platform.workflow_run_rows(uuid,uuid,uuid,integer,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_run_rows(uuid,uuid,uuid,integer,boolean) TO north_star_runtime;

-- Whether a workflow asks a yes for something that nobody in the company could give but this very person, whose clock it would
-- be: of what it asks for, as it was found when it was checked. An act that only the program works out is not known here.
CREATE FUNCTION north_star_internal.workflow_only_they_answer(t uuid, e uuid, release uuid, drawn jsonb, company uuid, person uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT DISTINCT s->>'target' AS act FROM jsonb_array_elements(drawn->'sites') s
      WHERE s->>'method'='requestApproval' AND s->>'target' IS NOT NULL) asked
    WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.workflow_release_projection(t,e,release,'operation-catalog')->'operations') o
        JOIN platform.current_policy_permission_grants g ON g.permission_id=o->>'permissionId'
        JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
       WHERE o->>'operationId'=asked.act AND (g.tenant_id,g.environment_id)=(t,e) AND g.revoked_at IS NULL AND r.revoked_at IS NULL
         AND m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company) AND m.principal_id<>person
         AND NOT coalesce(o->'excludedRoleKeys' ? r.role_key,false) AND NOT north_star_internal.is_not_a_person(t,e,m.principal_id)
         AND north_star_internal.workflow_person_stands(t,e,m.principal_id,company)
         AND (SELECT x.eligible FROM platform.release_approver_eligibility_events x WHERE (x.tenant_id,x.principal_id)=(t,m.principal_id)
           ORDER BY x.policy_version DESC LIMIT 1)))
$$;
-- What there is to look after in one company: every workflow of the live release, whose it is, its clock if it has one, and
-- what became of the last time, a press of "Start now" with it; and how many of its runs by the clock wait for somebody's yes, and
-- whether nobody but the person who asks could give one. All of it to who may stop a run, with
-- the names of whom they may give a workflow to; else what is theirs.
CREATE FUNCTION platform.workflow_standing(company uuid)
RETURNS TABLE (workflow_id text, by_clock boolean, each_type text, owner_id uuid, owner_name text, clock_id uuid, clock_owner uuid,
  clock_owner_name text, state text, suspended_reason text, recurrence jsonb, overlap text, leaves_out boolean, next_due_at timestamptz,
  last_day date, last_due_at timestamptz, last_state text, last_reason text, last_late boolean, started integer, waiting integer, dropped integer, asking integer,
  only_they boolean, may_set boolean, may_own jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH me AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e,
      nullif(current_setting('north_star.principal_id',true),'')::uuid AS person)
  , live AS (SELECT d.workflow_id, d.clock IS NOT NULL AS by_clock, d.clock #>> '{each,recordTypeId}' AS each_type, d.release_id, d.drawn
      FROM me JOIN platform.active_release_pointers p ON (p.tenant_id,p.environment_id)=(me.t,me.e)
      JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id))
  , found AS (SELECT coalesce(l.workflow_id, s.payload #>> '{starts,id}') AS workflow_id, coalesce(l.by_clock,false) AS by_clock, l.each_type, l.release_id, l.drawn, s.*
      FROM live l FULL JOIN (SELECT x.* FROM platform.schedules x, me WHERE (x.tenant_id,x.environment_id,x.company_id)=(me.t,me.e,company)
        AND x.kind='start.workflow' AND x.state<>'ended' AND NOT x.payload ? 'press') s ON l.workflow_id = s.payload #>> '{starts,id}')
  , people AS (SELECT CASE WHEN north_star_internal.workflow_person_may_stop(me.t,me.person) THEN (
      SELECT jsonb_agg(jsonb_build_object('id',a.principal_id,'name',a.display_name) ORDER BY a.display_name,a.principal_id)
        FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(me.t,me.e) AND a.status='active'
         AND north_star_internal.workflow_person_stands(me.t,me.e,a.principal_id,company)
         AND north_star_internal.workflow_person_may_open(me.t,me.e,a.principal_id)) END AS named FROM me)
  SELECT f.workflow_id, f.by_clock, f.each_type, own.id, own.name, f.schedule_id, f.owner_principal_id, north_star_internal.workflow_person_name(me.t,me.e,f.owner_principal_id),
      f.state, f.suspended_reason, f.recurrence, f.payload->>'overlap', f.stale_after IS NOT NULL, f.next_due_at,
      o.occurrence_key, o.due_at, o.state, coalesce(o.skip_reason, o.outcome->>'reason'), o.claimed_at > o.due_at + interval '5 minutes',
      coalesce(n.started,0)::integer, coalesce(n.waiting,0)::integer, coalesce(n.dropped,0)::integer, (SELECT count(*)::integer FROM platform.workflow_instances i
        JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
       WHERE (i.tenant_id,i.environment_id,i.legal_entity_id,i.workflow_id,r.status)=(me.t,me.e,company,f.workflow_id,'WAITING') AND i.schedule_id IS NOT NULL
         AND EXISTS (SELECT FROM platform.workflow_pending_approvals a WHERE (a.tenant_id,a.environment_id,a.run_id,a.fence,a.status)
           =(r.tenant_id,r.environment_id,r.run_id,r.execution_fence,'PENDING'))),
      f.by_clock AND f.drawn IS NOT NULL AND north_star_internal.workflow_only_they_answer(me.t,me.e,f.release_id,f.drawn,company,me.person), may.set, people.named
    FROM me CROSS JOIN people CROSS JOIN found f
    CROSS JOIN LATERAL (SELECT w.id, north_star_internal.workflow_person_name(me.t,me.e,w.id) AS name
      FROM (SELECT north_star_internal.workflow_owner_of(me.t,me.e,company,f.workflow_id) AS id) w) own
    CROSS JOIN LATERAL (SELECT north_star_internal.workflow_clock_may(me.t,me.e,me.person,company,f.workflow_id) AS set) may
    LEFT JOIN LATERAL (SELECT x.* FROM platform.schedules c JOIN platform.schedule_occurrences x USING (tenant_id,environment_id,company_id,schedule_id)
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.kind)=(me.t,me.e,company,'start.workflow') AND c.payload #>> '{starts,id}'=f.workflow_id
      ORDER BY x.due_at DESC, x.schedule_id LIMIT 1) o ON true
    LEFT JOIN LATERAL (SELECT count(r.run_id) AS started, count(*) FILTER (WHERE r.run_id IS NULL AND q.disposition='deferred') AS waiting,
        count(*) FILTER (WHERE r.run_id IS NULL AND q.disposition IS DISTINCT FROM 'deferred') AS dropped
      FROM platform.workflow_instances i LEFT JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id,workflow_id)
      LEFT JOIN platform.workflow_deferred_starts q USING (tenant_id,environment_id,instance_id,workflow_id)
      WHERE (i.tenant_id,i.environment_id,i.schedule_id,i.schedule_day)=(me.t,me.e,o.schedule_id,o.occurrence_key)) n ON true
   WHERE north_star_internal.schedule_member(company) AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
     AND (north_star_internal.workflow_person_may_stop(me.t,me.person) OR me.person IN (own.id, f.owner_principal_id))
   ORDER BY f.workflow_id, f.created_at, f.schedule_id
$$;

-- Give a workflow to somebody of the company. False: this person may not, the workflow is not live, or they are no part of
-- the company or may not open a workflow.
CREATE FUNCTION platform.workflow_own(company uuid, workflow text, person uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT platform.workflow_may_stop() OR NOT north_star_internal.schedule_member(company)
     OR NOT north_star_internal.workflow_person_stands(t,e,person,company) OR north_star_internal.is_not_a_person(t,e,person)
     OR NOT north_star_internal.workflow_person_may_open(t,e,person)
     OR NOT EXISTS (SELECT FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id,environment_id,release_id)
        WHERE (p.tenant_id,p.environment_id,d.workflow_id)=(t,e,workflow)) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.workflow-owner/v1:' || t || '/' || e || '/' || company || '/' || workflow,0));
  INSERT INTO platform.workflow_owners (tenant_id,environment_id,company_id,workflow_id,turn,owner_principal_id,named_by)
    SELECT t,e,company,workflow,coalesce(max(o.turn),0)+1,person,nullif(current_setting('north_star.principal_id',true),'')::uuid
      FROM platform.workflow_owners o WHERE (o.tenant_id,o.environment_id,o.company_id,o.workflow_id)=(t,e,company,workflow);
  RETURN true; END $$;

REVOKE ALL ON FUNCTION north_star_internal.workflow_clock_event(uuid,date,uuid),north_star_internal.workflow_person_stands(uuid,uuid,uuid,uuid),
  north_star_internal.workflow_person_may_stop(uuid,uuid),north_star_internal.workflow_person_may_open(uuid,uuid,uuid),
  north_star_internal.workflow_clock_may(uuid,uuid,uuid,uuid,text),north_star_internal.workflow_person_name(uuid,uuid,uuid),
  north_star_internal.workflow_clock_instance(),north_star_internal.workflow_clock_turn(),north_star_internal.workflow_clock_set(),
  north_star_internal.workflow_clock_held(uuid,uuid),north_star_internal.workflow_only_they_answer(uuid,uuid,uuid,jsonb,uuid,uuid),
  north_star_internal.workflow_owner_of(uuid,uuid,uuid,text),north_star_internal.workflow_run_owners(platform.workflow_instances),
  north_star_internal.workflow_begun_for_gone(platform.workflow_instances),north_star_internal.workflow_may_go_on(text,text),north_star_internal.workflow_has_failed(text,text),platform.workflow_standing(uuid),platform.workflow_own(uuid,text,uuid),
  platform.workflow_approved_roles(uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.workflow_standing(uuid),platform.workflow_own(uuid,text,uuid),platform.workflow_approved_roles(uuid,bigint) TO north_star_runtime;
