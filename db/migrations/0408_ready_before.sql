-- CLOSE-LIST-1 (docs/execution/packets/CLOSE-LIST-1.md): what a press waited for, kept with the press.
--
-- 1. platform.ready_before_answers: one row for each list a press was asked for and that let it through: empty, or
--    gone past by a person with a reason. Written once, never changed, never deleted: it stays when the list, the
--    check or the whole block is taken off the press.
-- 2. platform.ready_before_keep writes them, in the transaction of the press and beside its invocation. The database
--    looks each up in the release the press ran under: the check is there, going past it is allowed, it was the
--    person's own press on a page and not an automation, and no check of the press is missing.
-- 3. The second wall for the books: a close (a row of the boundary audit, 0152) cannot be committed while a list its
--    press waits for has no answer from this very transaction. A road that forgets to ask closes nothing.
-- 4. platform.ready_before_past reads the reasons of one company, for a list of them. The block that shows it asks
--    the person's right to the records first. How many rows were open is kept and not told: the right to the step is
--    not the right to the list.
-- No role, permission or table grant. Two EXECUTE grants, for the serving login.

CREATE TABLE platform.ready_before_answers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  answer_id uuid NOT NULL DEFAULT gen_random_uuid(),
  invocation_id uuid NOT NULL,
  company_id uuid NOT NULL,
  operation_id text NOT NULL, entity_id text NOT NULL, record_id uuid NOT NULL,
  -- The list by its tab, and what it was called then.
  check_key text NOT NULL, press_label text NOT NULL, check_label text NOT NULL,
  through_day date NOT NULL CHECK (isfinite(through_day)),
  open_rows integer NOT NULL CHECK (open_rows >= 0),
  -- Which rows the person was shown when they went past them.
  seen text CHECK (seen ~ '^[0-9a-f]{64}$'),
  reason text CHECK (char_length(reason) BETWEEN 1 AND 500 AND btrim(reason) <> ''),
  principal_id uuid NOT NULL,
  transaction_id xid8 NOT NULL DEFAULT pg_current_xact_id(),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, answer_id),
  UNIQUE (tenant_id, environment_id, invocation_id, operation_id, record_id, check_key),
  -- Empty, or gone past: open rows, which ones, and why. Nothing between.
  CONSTRAINT ready_before_answers_past CHECK ((open_rows = 0) = (reason IS NULL) AND (reason IS NULL) = (seen IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id, environment_id, invocation_id)
);
CREATE INDEX ready_before_answers_gone_past ON platform.ready_before_answers
  (tenant_id, environment_id, company_id, recorded_at) WHERE reason IS NOT NULL;
CREATE FUNCTION north_star_internal.ready_before_answers_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'readyBefore.kept' USING ERRCODE = '55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ready_before_answers_kept() FROM PUBLIC;
CREATE TRIGGER ready_before_answers_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ready_before_answers
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ready_before_answers_kept();
ALTER TABLE platform.ready_before_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ready_before_answers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.ready_before_answers FROM PUBLIC, north_star_runtime;

-- What one press of a release waits for: {operationId, entityId, label, checks}; null where it waits for nothing.
CREATE FUNCTION north_star_internal.ready_before_of(released uuid, operation text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT press FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.surface-manifest')->'readyBefore', '[]')) press
  WHERE press->>'operationId' = operation
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_before_of(uuid, text) FROM PUBLIC;

CREATE FUNCTION platform.ready_before_keep(invocation uuid, answers jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  pressed platform.trust_action_invocations; answer jsonb; press jsonb; found_check jsonb; writer xid; BEGIN
  SELECT * INTO pressed FROM platform.trust_action_invocations i
    WHERE (i.tenant_id, i.environment_id, i.invocation_id, i.outcome) = (t, e, invocation, 'SUCCEEDED')
      AND i.execution_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid;
  IF NOT FOUND OR jsonb_typeof(answers) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'readyBefore.noPress'; END IF;
  -- Written by this very transaction, a part of it included: whoever sees a row that no finished transaction wrote is
  -- in the one that did.
  SELECT i.xmin INTO STRICT writer FROM platform.trust_action_invocations i
    WHERE (i.tenant_id, i.environment_id, i.invocation_id) = (t, e, invocation);
  IF pg_xact_status(((pg_current_xact_id()::text::numeric - mod(pg_current_xact_id()::text::numeric, 4294967296)
      + writer::text::numeric)::text)::xid8) IS DISTINCT FROM 'in progress' THEN RAISE EXCEPTION 'readyBefore.noPress'; END IF;
  FOR answer IN SELECT value FROM jsonb_array_elements(answers) LOOP
    press := north_star_internal.ready_before_of(pressed.release_id, answer->>'operation');
    SELECT value INTO found_check FROM jsonb_array_elements(press->'checks') WHERE value->>'key' = answer->>'key';
    IF found_check IS NULL THEN RAISE EXCEPTION 'readyBefore.noSuchCheck'; END IF;
    -- Going past is a person's own press on a page, and only where the company allows it for this check.
    IF answer->>'reason' IS NOT NULL AND ((found_check->'mayPass') IS DISTINCT FROM 'true'::jsonb
        OR pressed.action_id NOT IN (answer->>'operation', coalesce(press->>'capabilityId', ''))
        OR pressed.channel <> 'UI' OR pressed.execution_principal_kind <> 'HUMAN') THEN
      RAISE EXCEPTION 'readyBefore.notPassable'; END IF;
    INSERT INTO platform.ready_before_answers (tenant_id, environment_id, invocation_id, company_id, operation_id,
        entity_id, record_id, check_key, press_label, check_label, through_day, open_rows, seen, reason, principal_id)
      VALUES (t, e, invocation, (answer->>'company')::uuid, answer->>'operation', press->>'entityId',
        (answer->>'record')::uuid, answer->>'key', press->>'label', found_check->>'label', (answer->>'day')::date,
        (answer->>'open')::integer, answer->>'seen', btrim(answer->>'reason'), pressed.execution_principal_id); END LOOP;
  IF EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ready_before_of(pressed.release_id, pressed.action_id)->'checks') c
      WHERE NOT EXISTS (SELECT FROM platform.ready_before_answers a
        WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.check_key) =
              (t, e, invocation, pressed.action_id, c->>'key'))) THEN RAISE EXCEPTION 'readyBefore.unasked'; END IF; END $$;

-- Which press moves which boundary of the boundary audit (0152). A row of a boundary nobody has named here is
-- refused, so whoever closes something new says here what asks before it.
CREATE TABLE platform.ready_before_boundaries (
  owner_engine text NOT NULL, boundary text NOT NULL, capability_id text NOT NULL,
  PRIMARY KEY (owner_engine, boundary)
);
REVOKE ALL ON platform.ready_before_boundaries FROM PUBLIC, north_star_runtime;
INSERT INTO platform.ready_before_boundaries VALUES
  ('northstar.ledger', 'closedThrough', 'northstar.ledger:capability.ledger_books_close');

-- The books cannot be closed by a press whose lists nobody asked, whatever road it came by.
CREATE FUNCTION north_star_internal.ready_before_close() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.ready_before_boundaries b
      WHERE (b.owner_engine, b.boundary) = (NEW.owner_engine, NEW.boundary)) THEN
    RAISE EXCEPTION 'readyBefore.boundaryUnnamed'; END IF;
  IF EXISTS (SELECT FROM platform.trust_action_invocations i
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ready_before_of(i.release_id, i.action_id)->'checks') c
      WHERE (i.tenant_id, i.environment_id, i.invocation_id) = (NEW.tenant_id, NEW.environment_id, NEW.invocation_id)
        AND NOT EXISTS (SELECT FROM platform.ready_before_answers a
          WHERE (a.tenant_id, a.environment_id, a.invocation_id, a.operation_id, a.check_key, a.company_id, a.transaction_id) =
                (i.tenant_id, i.environment_id, i.invocation_id, i.action_id, c->>'key', NEW.scope_id, NEW.transaction_id)
            AND a.through_day = NEW.new_through)) THEN
    RAISE EXCEPTION 'readyBefore.unasked'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ready_before_close() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER boundary_lock_events_ready AFTER INSERT ON platform.boundary_lock_events
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.action = 'close')
  EXECUTE FUNCTION north_star_internal.ready_before_close();

CREATE FUNCTION platform.ready_before_past(company uuid, types text[]) RETURNS TABLE (row_id text, went_at timestamptz,
  who text, press text, entity text, record uuid, waited_for text, through_day date, reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.answer_id::text, a.recorded_at, coalesce(s.display_name, 'Somebody who has left'), a.press_label, a.entity_id,
    a.record_id, a.check_label, a.through_day, a.reason
  FROM platform.ready_before_answers a
  LEFT JOIN platform.staff_accounts s USING (tenant_id, environment_id, principal_id)
  WHERE (a.tenant_id, a.environment_id, a.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
    AND a.reason IS NOT NULL AND a.entity_id = ANY (types)
$$;

REVOKE ALL ON FUNCTION platform.ready_before_keep(uuid, jsonb), platform.ready_before_past(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ready_before_keep(uuid, jsonb), platform.ready_before_past(uuid, text[]) TO north_star_runtime;
