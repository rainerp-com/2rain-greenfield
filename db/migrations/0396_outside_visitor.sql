-- OUTSIDE-1, the visitor (docs/design-notes/OUTSIDE-1-WINDOW.md, sections 3, 5
-- and 6): a login for people outside the company that may run two functions, and
-- the one reader of records behind them. Nothing here opens anything: the login
-- has no password, no process uses it, and what goes out is still only what
-- `outside_out` (outside_door) says.

-- 1. The login. It is in no group and has no table and no special power. The
-- time limits are manners, for a login can change its own; what holds is the
-- number of connections and the job at the end of this file.
CREATE ROLE north_star_visitor LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 6;
GRANT USAGE ON SCHEMA platform TO north_star_visitor;
ALTER ROLE north_star_visitor SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_visitor SET log_parameter_max_length = 0;
ALTER ROLE north_star_visitor SET log_error_verbosity = 'terse';
ALTER ROLE north_star_visitor SET statement_timeout = '2s';
ALTER ROLE north_star_visitor SET lock_timeout = '1s';
ALTER ROLE north_star_visitor SET idle_in_transaction_session_timeout = '10s';

-- 2. The owner of the reader. It cannot sign in, is in no group, and reads the
-- record tables under a policy of its own: the tenant and the environment the
-- function was given. The storage step makes both for every new record table
-- (module-storage-materializer.ts, ensureOutsideReader); here the tables that
-- stand get them, under the same name. No row is written.
CREATE ROLE north_star_outside_reader NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA north_star_module TO north_star_outside_reader;
DO $$ DECLARE one record; BEGIN
  FOR one IN SELECT c.oid, c.relname FROM pg_class c
      WHERE c.relnamespace = 'north_star_module'::regnamespace AND c.relkind IN ('r','p') AND NOT c.relispartition
        -- The table beside a table of facts holds no record of its own.
        AND NOT EXISTS (SELECT FROM pg_trigger g WHERE g.tgfoid = 'north_star_internal.reserve_inventory_movement_effect()'::regprocedure
          AND position(c.relname IN encode(g.tgargs, 'escape')) > 0)
      ORDER BY c.relname LOOP
    EXECUTE format($p$CREATE POLICY %I ON north_star_module.%I FOR SELECT TO north_star_outside_reader
      USING (tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
        AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid)$p$,
      'nsm_p_' || left(encode(sha256(convert_to(one.relname, 'UTF8') || '\x00'::bytea || 'OUTSIDE_READER_SELECT'::bytea), 'hex'), 32), one.relname);
    EXECUTE format('GRANT SELECT ON north_star_module.%I TO north_star_outside_reader', one.relname); END LOOP; END $$;
