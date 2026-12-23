-- SIGNIN-KEY-1 (A0): what the assistant may cost a signed-in company, and which changes it
-- helped to write.
--
-- 1. platform.assistant_spending_limits: the monthly limit, in millionths of a US dollar.
--    EMPTY: this migration, no starter and no release writes it. Without a row nothing is
--    ever sent to the AI provider. Only the installer appends one (`staff assistant-limit`),
--    naming the owner's ruling; the newest row counts, and 0 closes the assistant again.
-- 2. platform.assistant_spending_calls: one row per call to the provider, written BEFORE the
--    call with the most it can cost, and settled once with what it did cost. A row nobody
--    settled (the server stopped, the answer was lost) keeps counting in full.
-- 3. Two functions, the runtime login's only way to either table. Reserving is bound to a
--    live staff session and refuses in SQL, one caller at a time per company, so two calls
--    at once cannot both take the last of a limit. Neither function sets a limit.
-- 4. platform.customization_patches.assistant_helped: true on a change whose form the
--    assistant filled in, written with the row and never changed. It decides nothing; the
--    reviewers' text says it. Null means nobody said so.
--
-- No role, permission or table grant is added. EXECUTE on the two functions goes to
-- north_star_runtime alone.

CREATE TABLE platform.assistant_spending_limits (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  monthly_limit_micros bigint NOT NULL CHECK (monthly_limit_micros >= 0),
  ruling text NOT NULL CHECK (btrim(ruling) <> '' AND length(ruling) <= 500),
  set_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, revision),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);

CREATE TABLE platform.assistant_spending_calls (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  call_id uuid NOT NULL DEFAULT gen_random_uuid(),
  -- The first day of the UTC month the call is counted in, also when it is settled later.
  month date NOT NULL,
  principal_id uuid NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('newRecord', 'chat')),
  model_id text NOT NULL CHECK (btrim(model_id) <> '' AND length(model_id) <= 200),
  reserved_micros bigint NOT NULL CHECK (reserved_micros > 0),
  settled_micros bigint CHECK (settled_micros >= 0),
  started_at timestamptz NOT NULL,
  settled_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, call_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK ((settled_micros IS NULL) = (settled_at IS NULL))
);
CREATE INDEX assistant_spending_calls_month_idx ON platform.assistant_spending_calls
  (tenant_id, environment_id, month) INCLUDE (reserved_micros, settled_micros);

ALTER TABLE platform.assistant_spending_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.assistant_spending_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.assistant_spending_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.assistant_spending_calls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.assistant_spending_limits, platform.assistant_spending_calls FROM PUBLIC;

-- A limit is appended, never edited; a call is settled once and never removed.
CREATE FUNCTION north_star_internal.assistant_spending_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND TG_TABLE_NAME = 'assistant_spending_calls' THEN
    IF OLD.settled_at IS NULL AND NEW.settled_at IS NOT NULL
      AND (NEW.tenant_id, NEW.environment_id, NEW.call_id, NEW.month, NEW.principal_id, NEW.purpose, NEW.model_id, NEW.reserved_micros, NEW.started_at)
        = (OLD.tenant_id, OLD.environment_id, OLD.call_id, OLD.month, OLD.principal_id, OLD.purpose, OLD.model_id, OLD.reserved_micros, OLD.started_at)
      THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'assistant.spendingKept'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.assistant_spending_kept() FROM PUBLIC;
CREATE TRIGGER assistant_spending_limits_kept BEFORE UPDATE OR DELETE ON platform.assistant_spending_limits
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.assistant_spending_kept();
CREATE TRIGGER assistant_spending_limits_no_truncate BEFORE TRUNCATE ON platform.assistant_spending_limits
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.assistant_spending_kept();
CREATE TRIGGER assistant_spending_calls_kept BEFORE UPDATE OR DELETE ON platform.assistant_spending_calls
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.assistant_spending_kept();
CREATE TRIGGER assistant_spending_calls_no_truncate BEFORE TRUNCATE ON platform.assistant_spending_calls
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.assistant_spending_kept();

-- Count one call before it is made. `outcome`: 'reserved' (call_id names the row), 'noLimit'
-- or 'limitReached' (no row, so no call).
CREATE FUNCTION platform.assistant_spending_reserve(t uuid, e uuid, handle bytea, asked_for text, model text, most bigint)
RETURNS TABLE (outcome text, call_id uuid, limit_micros bigint, used_micros bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor uuid; allowed bigint; used bigint; made uuid; counted date; BEGIN
  -- The sum below must see every row committed before this caller got the lock.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'assistant.spendingIsolation'; END IF;
  actor := platform.staff_session_principal(t, e, handle, false, false);
  IF actor IS NULL OR t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id', true), '')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id', true), '')::uuid
    THEN RAISE EXCEPTION 'assistant.sessionRequired'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.assistant-spending:' || t::text || ':' || e::text, 0));
  SELECT l.monthly_limit_micros INTO allowed FROM platform.assistant_spending_limits l
    WHERE (l.tenant_id, l.environment_id) = (t, e) ORDER BY l.revision DESC LIMIT 1;
  IF allowed IS NULL OR allowed = 0 THEN RETURN QUERY SELECT 'noLimit'::text, NULL::uuid, NULL::bigint, NULL::bigint; RETURN; END IF;
  counted := date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC')::date;
  SELECT coalesce(sum(coalesce(c.settled_micros, c.reserved_micros)), 0)::bigint INTO used FROM platform.assistant_spending_calls c
    WHERE (c.tenant_id, c.environment_id, c.month) = (t, e, counted);
  IF most IS NULL OR most <= 0 OR used + most > allowed THEN
    RETURN QUERY SELECT 'limitReached'::text, NULL::uuid, allowed, used; RETURN; END IF;
  INSERT INTO platform.assistant_spending_calls (tenant_id, environment_id, month, principal_id, purpose, model_id, reserved_micros, started_at)
    VALUES (t, e, counted, actor, asked_for, model, most, clock_timestamp()) RETURNING assistant_spending_calls.call_id INTO made;
  RETURN QUERY SELECT 'reserved'::text, made, allowed, used + most; END $$;
REVOKE ALL ON FUNCTION platform.assistant_spending_reserve(uuid, uuid, bytea, text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.assistant_spending_reserve(uuid, uuid, bytea, text, text, bigint) TO north_star_runtime;

-- What the call did cost, once. The person may have signed out while the provider answered,
-- so this asks for the company's scope and the call, not for a live session.
CREATE FUNCTION platform.assistant_spending_settle(t uuid, e uuid, settled uuid, cost bigint)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id', true), '')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id', true), '')::uuid OR cost IS NULL OR cost < 0
    THEN RAISE EXCEPTION 'assistant.settlementRefused'; END IF;
  UPDATE platform.assistant_spending_calls c SET settled_micros = cost, settled_at = clock_timestamp()
    WHERE (c.tenant_id, c.environment_id, c.call_id) = (t, e, settled) AND c.settled_at IS NULL;
  RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION platform.assistant_spending_settle(uuid, uuid, uuid, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.assistant_spending_settle(uuid, uuid, uuid, bigint) TO north_star_runtime;

ALTER TABLE platform.customization_patches
  ADD COLUMN assistant_helped boolean CHECK (assistant_helped);
COMMENT ON COLUMN platform.customization_patches.assistant_helped IS
  'SIGNIN-KEY-1: the assistant filled in the form this change was saved from. It decides nothing.';
