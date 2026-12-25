-- TASKS-SURVIVE-2 (slice S2a, design TASKS-SURVIVE-DESIGN-1 with its review's
-- amended rulings). A confirmation page's grant may be a row instead of a
-- process-held HMAC, so a page issued by one server is confirmed on another
-- or after a restart. The page holds `g2.<token>`; the row is keyed by
-- sha256(token) and binds the same claims the HMAC did, plus the staff
-- session digest (when the request had one) and a 60-minute expiry read from
-- the database clock.
--
-- Authority (ruling 1): only north_star_approval_issuer may issue a row, the
-- login that already attests money, stock and booking approvals. The runtime
-- login may only read a row by presenting the token with every binding;
-- nothing else. No role has a table privilege; no function lists rows or
-- returns reviewed_input except to that token holder (ruling 9). The runtime
-- login can set north_star.principal_id itself, so no RLS policy is relied on.
-- Single use is unchanged (ruling 3): single_use_id is the old grantId, fed
-- to the existing attest functions, which this migration does not touch.
-- Erase (ruling 10): a row is deleted at expires_at + 24 hours by the sweep,
-- consumed or not. WAL archives, base backups and replicas keep a deleted
-- row's reviewed input until their own retention ends.

CREATE TABLE platform.confirmation_grants (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, principal_id uuid NOT NULL,
  session_digest bytea CHECK (session_digest IS NULL OR octet_length(session_digest) BETWEEN 16 AND 64),
  release_id uuid NOT NULL, release_content_hash text NOT NULL, fence bigint NOT NULL,
  operation_id text NOT NULL, target_record_id text NOT NULL, expected_revision bigint,
  input_digest text NOT NULL, reviewed_input jsonb, single_use_id uuid,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  -- Backstop only: the issue function refuses an oversized input first with
  -- a fixed message, so this CHECK never prints the row (ruling 11).
  CHECK (reviewed_input IS NULL OR octet_length(reviewed_input::text) <= 65536),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE INDEX confirmation_grants_expiry ON platform.confirmation_grants (expires_at);
CREATE INDEX confirmation_grants_person ON platform.confirmation_grants (tenant_id, environment_id, principal_id);
ALTER TABLE platform.confirmation_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.confirmation_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.confirmation_grants FROM PUBLIC, north_star_runtime, north_star_approval_issuer;

-- Issue: the approval issuer only. A staff request names its session digest;
-- the row is written only while that session is live for that person. At
-- most 500 live rows per person; size enforced here with a fixed message.
CREATE FUNCTION platform.confirmation_grant_issue(digest bytea, t uuid, e uuid, p uuid, session bytea,
  r uuid, content_hash text, f bigint, op text, target text, revision bigint, input_digest text,
  reviewed jsonb, single_use uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE expiry timestamptz := clock_timestamp() + interval '60 minutes'; BEGIN
  IF digest IS NULL OR octet_length(digest) <> 32 OR t IS NULL OR e IS NULL OR p IS NULL OR r IS NULL
    OR f IS NULL OR op IS NULL OR target IS NULL OR input_digest IS NULL OR content_hash IS NULL THEN
    RAISE EXCEPTION 'confirmation.grantInvalid'; END IF;
  IF reviewed IS NOT NULL AND (jsonb_typeof(reviewed) <> 'object' OR octet_length(reviewed::text) > 65536) THEN
    RAISE EXCEPTION 'confirmation.grantTooLarge'; END IF;
  IF session IS NOT NULL AND platform.staff_session_principal(t, e, session, false, false) IS DISTINCT FROM p THEN
    RAISE EXCEPTION 'confirmation.sessionExpired'; END IF;
  IF (SELECT count(*) FROM platform.confirmation_grants g WHERE g.tenant_id = t AND g.environment_id = e
      AND g.principal_id = p AND g.expires_at > clock_timestamp()) >= 500 THEN
    RAISE EXCEPTION 'confirmation.grantCapReached'; END IF;
  INSERT INTO platform.confirmation_grants (token_digest, tenant_id, environment_id, principal_id, session_digest,
    release_id, release_content_hash, fence, operation_id, target_record_id, expected_revision, input_digest,
    reviewed_input, single_use_id, expires_at)
  VALUES (digest, t, e, p, session, r, content_hash, f, op, target, revision, input_digest, reviewed, single_use, expiry);
  RETURN expiry; END $$;
REVOKE ALL ON FUNCTION platform.confirmation_grant_issue(bytea,uuid,uuid,uuid,bytea,uuid,text,bigint,text,text,bigint,text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.confirmation_grant_issue(bytea,uuid,uuid,uuid,bytea,uuid,text,bigint,text,text,bigint,text,jsonb,uuid) TO north_star_approval_issuer;

-- Read: the runtime login, by token digest plus tenant, environment, person
-- and session. An expired, foreign, signed-out or unknown token returns no
-- row; the caller cannot tell which. The release, operation, record,
-- revision and input are compared by the caller against the request.
CREATE FUNCTION platform.confirmation_grant_read(digest bytea, t uuid, e uuid, p uuid, session bytea)
RETURNS TABLE (release_id uuid, release_content_hash text, fence bigint, operation_id text,
  target_record_id text, expected_revision bigint, input_digest text, reviewed_input jsonb, single_use_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF session IS NOT NULL AND platform.staff_session_principal(t, e, session, false, false) IS DISTINCT FROM p THEN
    RETURN; END IF;
  RETURN QUERY SELECT g.release_id, g.release_content_hash, g.fence, g.operation_id, g.target_record_id,
      g.expected_revision, g.input_digest, g.reviewed_input, g.single_use_id
    FROM platform.confirmation_grants g
    WHERE g.token_digest = digest AND g.tenant_id = t AND g.environment_id = e AND g.principal_id = p
      AND g.session_digest IS NOT DISTINCT FROM session AND g.expires_at > clock_timestamp(); END $$;
REVOKE ALL ON FUNCTION platform.confirmation_grant_read(bytea,uuid,uuid,uuid,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.confirmation_grant_read(bytea,uuid,uuid,uuid,bytea) TO north_star_runtime;

-- Sweep (ruling 15): the workflow worker only; bounded batch, SKIP LOCKED,
-- returns a count and never a value.
CREATE FUNCTION platform.confirmation_grant_sweep(batch integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE removed integer; BEGIN
  IF batch IS NULL OR batch < 1 OR batch > 10000 THEN RAISE EXCEPTION 'confirmation.sweepBatch'; END IF;
  WITH doomed AS (
    SELECT token_digest FROM platform.confirmation_grants
      WHERE expires_at + interval '24 hours' < clock_timestamp()
      ORDER BY expires_at LIMIT batch FOR UPDATE SKIP LOCKED)
  DELETE FROM platform.confirmation_grants g USING doomed WHERE g.token_digest = doomed.token_digest;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed; END $$;
REVOKE ALL ON FUNCTION platform.confirmation_grant_sweep(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.confirmation_grant_sweep(integer) TO north_star_workflow_worker;

-- Ruling 11: the reviewed input travels as a bound parameter of these two
-- logins' statements; keep parameter values out of the server log. The Task
-- journal (0214) relies on the same two runtime lines for typed values.
ALTER ROLE north_star_runtime SET log_parameter_max_length = 0;
ALTER ROLE north_star_runtime SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_approval_issuer SET log_parameter_max_length = 0;
ALTER ROLE north_star_approval_issuer SET log_parameter_max_length_on_error = 0;
