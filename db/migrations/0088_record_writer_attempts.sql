-- The marker belongs to the outer PostgreSQL transaction, before any row
-- savepoint. Only the serving login may start an attempt. Callers cannot
-- read, remove, or replace its marker. Committed markers identify the attempt
-- that spent a batch grant. A rehearsal marker can never survive COMMIT.
CREATE TABLE platform.record_writer_attempts (
  transaction_id xid8 PRIMARY KEY DEFAULT pg_current_xact_id(),
  attempt_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('rehearsal', 'commit')),
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  principal_id uuid NOT NULL
);
ALTER TABLE platform.record_writer_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_writer_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_writer_attempts FROM PUBLIC, north_star_runtime, north_star_approval_issuer;

CREATE FUNCTION platform.begin_record_writer_attempt(attempt uuid, execution_mode text)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.record_writer_attempts (attempt_id, mode, tenant_id, environment_id, principal_id)
  VALUES (attempt, execution_mode, north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(), nullif(current_setting('north_star.principal_id', true), '')::uuid)
$$;
REVOKE ALL ON FUNCTION platform.begin_record_writer_attempt(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.begin_record_writer_attempt(uuid,text) TO north_star_runtime;

CREATE FUNCTION north_star_internal.refuse_rehearsal_commit()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'import.rehearsalCannotCommit';
END $$;
REVOKE ALL ON FUNCTION north_star_internal.refuse_rehearsal_commit() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER record_writer_rehearsal_fence
  AFTER INSERT ON platform.record_writer_attempts DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.mode = 'rehearsal') EXECUTE FUNCTION north_star_internal.refuse_rehearsal_commit();

-- A real consume updates the protected grant before the operation can finish.
-- Guard that transition on every owner, including both booking consumers.
-- Existing attesters issue only ordinary commit grants. An attempt-bound
-- grant has to find its exact mode, attempt, tenant, environment and principal.
CREATE FUNCTION north_star_internal.require_grant_attempt()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE marker platform.record_writer_attempts;
BEGIN
  SELECT * INTO marker FROM platform.record_writer_attempts WHERE transaction_id = pg_current_xact_id();
  IF OLD.attempt_bound <> FOUND OR
     (FOUND AND (OLD.grant_mode, OLD.attempt_id, OLD.tenant_id, OLD.environment_id, OLD.principal_id)
                IS DISTINCT FROM (marker.mode, marker.attempt_id, marker.tenant_id, marker.environment_id, marker.principal_id)) THEN
    RAISE EXCEPTION 'import.grantAttemptMismatch';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION north_star_internal.require_grant_attempt() FROM PUBLIC;

ALTER TABLE platform.booking_approval_grants
  ADD COLUMN grant_mode text NOT NULL DEFAULT 'commit' CHECK (grant_mode IN ('rehearsal','commit')),
  ADD COLUMN attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN attempt_bound boolean NOT NULL DEFAULT false,
  ADD CHECK (attempt_bound OR grant_mode = 'commit');
CREATE TRIGGER booking_consume_attempt BEFORE UPDATE OF consumed ON platform.booking_approval_grants
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.require_grant_attempt();

CREATE FUNCTION platform.attest_booking_approval(grant_key uuid, t uuid, e uuid, principal uuid,
    human uuid, released uuid, fence bigint, operation text, request_key uuid, input jsonb, channel text,
    execution_mode text, attempt uuid)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.booking_approval_grants
    (grant_id, tenant_id, environment_id, principal_id, human_id, release_id, fence, operation_id, request_key, input, channel,
     grant_mode, attempt_id, attempt_bound)
  VALUES (grant_key, t, e, principal, human, released, fence, operation, request_key, input, channel,
          execution_mode, attempt, true)
  ON CONFLICT (grant_id) DO NOTHING
$$;
REVOKE ALL ON FUNCTION platform.attest_booking_approval(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.attest_booking_approval(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid) TO north_star_approval_issuer;

ALTER TABLE platform.ledger_approval_grants
  ADD COLUMN grant_mode text NOT NULL DEFAULT 'commit' CHECK (grant_mode IN ('rehearsal','commit')),
  ADD COLUMN attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN attempt_bound boolean NOT NULL DEFAULT false,
  ADD CHECK (attempt_bound OR grant_mode = 'commit');
CREATE TRIGGER ledger_consume_attempt BEFORE UPDATE OF consumed_at ON platform.ledger_approval_grants
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.require_grant_attempt();

CREATE FUNCTION platform.ledger_attest_approval(grant_key uuid, capability text, t uuid, e uuid, principal uuid,
    human uuid, released uuid, fence bigint, operation text, request_key uuid, input jsonb, channel text,
    execution_mode text, attempt uuid)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.ledger_approval_grants
    (grant_id, capability_id, tenant_id, environment_id, principal_id, human_id, release_id, fence, operation_id, request_key, input, channel,
     grant_mode, attempt_id, attempt_bound)
  VALUES (grant_key, capability, t, e, principal, human, released, fence, operation, request_key, input, channel,
          execution_mode, attempt, true)
  ON CONFLICT (grant_id) DO NOTHING
$$;
REVOKE ALL ON FUNCTION platform.ledger_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid) TO north_star_approval_issuer;

ALTER TABLE platform.open_item_approval_grants
  ADD COLUMN grant_mode text NOT NULL DEFAULT 'commit' CHECK (grant_mode IN ('rehearsal','commit')),
  ADD COLUMN attempt_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN attempt_bound boolean NOT NULL DEFAULT false,
  ADD CHECK (attempt_bound OR grant_mode = 'commit');
CREATE TRIGGER open_item_consume_attempt BEFORE UPDATE OF consumed_at ON platform.open_item_approval_grants
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.require_grant_attempt();

CREATE FUNCTION platform.open_item_attest_approval(grant_key uuid, capability text, t uuid, e uuid, principal uuid,
    human uuid, released uuid, fence bigint, operation text, request_key uuid, input jsonb, channel text,
    execution_mode text, attempt uuid)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.open_item_approval_grants
    (grant_id, capability_id, tenant_id, environment_id, principal_id, human_id, release_id, fence, operation_id, request_key, input, channel,
     grant_mode, attempt_id, attempt_bound)
  VALUES (grant_key, capability, t, e, principal, human, released, fence, operation, request_key, input, channel,
          execution_mode, attempt, true)
  ON CONFLICT (grant_id) DO NOTHING
$$;
REVOKE ALL ON FUNCTION platform.open_item_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid) TO north_star_approval_issuer;
