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
-- This one a login cannot change for itself.
ALTER ROLE north_star_visitor SET temp_file_limit = '64MB';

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

-- 3. Where the reader looks. The plan of a live door carries it, worked out once
-- for each release from the worker's note and the storage of that release, so a
-- read never opens a design. A view whose condition is not found in the storage
-- is not in it, and shows nothing.
CREATE FUNCTION north_star_internal.outside_reads(items jsonb, storage jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH kept AS MATERIALIZED (
    SELECT i.key AS item, i.value AS v, x.value AS entity,
        (SELECT jsonb_object_agg(c->>'canonicalFieldId', jsonb_build_object('column', c->>'physicalName', 'kind', c #>> '{fieldContract,fieldKind}'))
          FROM jsonb_array_elements(x.value->'columns') c) AS columns
      FROM jsonb_each(items) i
      JOIN jsonb_array_elements(storage->'entities') x ON x.value->>'entityId' = i.value->>'entityId'
        AND x.value->>'lifecycle' = 'active' AND x.value->>'storageClass' = 'dedicatedTable'
     WHERE i.value->>'kind' = 'view'
  ), placed AS (
    SELECT k.*, k.columns #>> ARRAY[v->>'onlyField', 'column'] AS only_column, coalesce(k.columns #>> ARRAY[v->>'stateField', 'column'],
        (SELECT s->>'physicalName' FROM jsonb_array_elements(k.entity->'derivedStateFields') s WHERE s->>'fieldId' = v->>'stateField')) AS state_column
      FROM kept k)
  SELECT coalesce(jsonb_object_agg(p.item, jsonb_build_object('label', p.v->'label', 'table', p.entity->'physicalTableName',
      'id', p.entity #> '{recordIdentity,column}', 'archived', p.entity #> '{archive,archivedAtColumn}',
      -- Null: a type that all companies of the tenant share.
      'company', p.entity #> '{legalEntity,column}', 'only', p.only_column, 'state', p.state_column,
      'stages', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', s.key, 'of', s.value->'of') ORDER BY s.key), '[]')
        FROM jsonb_each(items) s WHERE s.value->>'above' = p.item AND s.value->>'kind' = 'stage'),
      'fields', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', f.key, 'label', f.value->'label', 'unit', f.value->'unit',
            'unitColumn', CASE WHEN f.value ? 'unitField' THEN coalesce(p.columns #>> ARRAY[f.value->>'unitField', 'column'], '') END,
            'column', p.columns #> ARRAY[f.value->>'fieldId', 'column'], 'kind', p.columns #> ARRAY[f.value->>'fieldId', 'kind'],
            'choices', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', c.key, 'of', c.value->'of', 'label', c.value->'label') ORDER BY c.key), '[]')
              FROM jsonb_each(items) c WHERE c.value->>'above' = f.key AND c.value->>'kind' = 'choice')) ORDER BY (f.value->>'at')::integer, f.key), '[]')
        FROM jsonb_each(items) f WHERE f.value->>'above' = p.item AND f.value->>'kind' = 'field'))), '{}')
    FROM placed p
   WHERE p.v ?| ARRAY['onlyField', 'stateField'] AND (p.v ? 'onlyField') = (p.only_column IS NOT NULL)
     AND (p.v ? 'stateField') = (p.state_column IS NOT NULL)
$$;
ALTER TABLE platform.outside_plans ADD COLUMN reads jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(reads) = 'object');
CREATE FUNCTION north_star_internal.outside_plan_reads() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  NEW.reads := CASE WHEN NEW.shown = '{}' THEN '{}' ELSE coalesce((SELECT north_star_internal.outside_reads(n.note->d.audience,
      platform.document_storage(NEW.tenant_id, NEW.environment_id))
    FROM platform.outside_notes n JOIN platform.outside_doors d USING (tenant_id, environment_id)
    WHERE (n.tenant_id, n.environment_id, n.fence, n.release_id, d.door_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.fence, NEW.release_id, NEW.door_id)), '{}') END;
  RETURN NEW; END $$;
CREATE TRIGGER outside_plan_reads BEFORE INSERT OR UPDATE ON platform.outside_plans
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_plan_reads();
CREATE UNIQUE INDEX outside_doors_by_name ON platform.outside_doors (door_id);

-- Of one view, what goes out now: its stages, fields and choices that are in the
-- answer of `outside_out`. Null where the view is not, or none of its stages.
CREATE FUNCTION north_star_internal.outside_place(goes jsonb, reads jsonb, view text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v || jsonb_build_object(
      'stages', (SELECT coalesce(jsonb_agg(s->'of'), '[]') FROM jsonb_array_elements(v->'stages') s WHERE goes ? (s->>'item')),
      'fields', (SELECT coalesce(jsonb_agg(f.value || jsonb_build_object('choices',
            (SELECT coalesce(jsonb_object_agg(c->>'of', c->'label'), '{}') FROM jsonb_array_elements(f.value->'choices') c WHERE goes ? (c->>'item')))
          ORDER BY f.ordinality), '[]')
        FROM jsonb_array_elements(v->'fields') WITH ORDINALITY f WHERE goes ? (f.value->>'item')))
    FROM (SELECT reads->view AS v) one
   WHERE goes ? view AND v IS NOT NULL AND (v->>'state' IS NULL
     OR EXISTS (SELECT FROM jsonb_array_elements(v->'stages') s WHERE goes ? (s->>'item')))
$$;

-- 4. The one statement that reads record tables for people outside, for a page,
-- for one record and for the count an owner sees, by one condition. Its owner
-- reads under its own policy (step 2); tenant, environment and company stand in
-- the condition as well. It cannot write, and nobody is given it.
CREATE FUNCTION north_star_internal.outside_read(t uuid, e uuid, company uuid, place jsonb, after uuid, one uuid, counting boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on SET "TimeZone" = 'UTC' SET "DateStyle" = 'ISO, YMD' AS $$
DECLARE at_most constant integer := 24; found_rows text; fields text; answer jsonb; BEGIN
  -- Never every record there is.
  IF t IS NULL OR e IS NULL OR company IS NULL OR (place->>'only' IS NULL AND place->>'state' IS NULL) THEN RETURN NULL; END IF;
  found_rows := format('FROM north_star_module.%I r WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%I IS NULL', place->>'table', place->>'archived')
    || CASE WHEN place->>'company' IS NULL THEN '' ELSE format(' AND r.%I = $3', place->>'company') END
    || CASE WHEN place->>'only' IS NULL THEN '' ELSE format(' AND r.%I IS TRUE', place->>'only') END
    || CASE WHEN place->>'state' IS NULL THEN '' ELSE format(' AND r.%I = ANY($4)', place->>'state') END;
  IF counting THEN
    EXECUTE 'SELECT to_jsonb(count(*)) ' || found_rows INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages'));
    RETURN answer; END IF;
  -- A choice nobody signed, a kind of field nobody named here and an amount
  -- whose currency the record does not say in plain letters are left out; an
  -- empty field that is known to be empty says so.
  SELECT string_agg(CASE
      WHEN f.value->>'unitColumn' = '' THEN 'NULL::jsonb'
      WHEN f.value->>'unitColumn' IS NOT NULL THEN format('CASE WHEN r.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN r.%3$I::text ~ ''^[A-Z]{3}$''
          THEN %2$L::jsonb || jsonb_build_object(''value'', r.%1$I::text, ''unit'', r.%3$I::text) END', f.value->>'column', said, f.value->>'unitColumn')
      WHEN f.value->>'kind' = 'enumFieldType' THEN format('CASE WHEN r.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %3$L::jsonb ? r.%1$I::text
          THEN %2$L::jsonb || jsonb_build_object(''value'', %3$L::jsonb->r.%1$I::text) END', f.value->>'column', said, f.value->'choices')
      -- A quantity whose unit has no name is no known quantity, and a text that
      -- is nothing but an ID of a record or of a design tells no name.
      WHEN f.value->>'kind' = 'quantityFieldType' AND f.value->>'unit' IS NULL THEN 'NULL::jsonb'
      WHEN f.value->>'kind' = 'textFieldType' THEN format('CASE WHEN r.%1$I IS NULL OR r.%1$I::text !~ %3$L THEN %2$L::jsonb || jsonb_build_object(''value'', r.%1$I::text) END',
        f.value->>'column', said, '^([0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*)$')
      WHEN f.value->>'kind' IN ('booleanFieldType','dateTimeFieldType') THEN format('%2$L::jsonb || jsonb_build_object(''value'', r.%1$I)', f.value->>'column', said)
      WHEN f.value->>'kind' IN ('integerFieldType','exactDecimalFieldType','moneyFieldType','dateFieldType','timeFieldType','quantityFieldType')
        THEN format('%2$L::jsonb || jsonb_build_object(''value'', r.%1$I::text)', f.value->>'column', said)
      ELSE 'NULL::jsonb' END, ', ' ORDER BY f.ordinality)
    INTO fields FROM jsonb_array_elements(place->'fields') WITH ORDINALITY f
      CROSS JOIN LATERAL (SELECT jsonb_strip_nulls(jsonb_build_object('label', f.value->'label', 'unit', f.value->'unit',
        'kind', regexp_replace(f.value->>'kind', 'FieldType$', ''))) AS said) w;
  EXECUTE format('SELECT jsonb_build_object(''records'', coalesce(jsonb_agg(jsonb_build_object(''id'', r.%1$I, ''fields'',
        (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'') FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n)))
        ORDER BY r.%1$I) FILTER (WHERE r.place <= %3$s), ''[]''), ''more'', count(*) > %3$s)
      FROM (SELECT r.*, row_number() OVER (ORDER BY r.%1$I) AS place FROM (SELECT r.* %4$s %5$s ORDER BY r.%1$I LIMIT %3$s + 1) r) r',
      place->>'id', coalesce(fields, 'NULL::jsonb'), at_most, found_rows,
      CASE WHEN after IS NULL THEN '' ELSE format('AND r.%I > $5 ', place->>'id') END
        || CASE WHEN one IS NULL THEN '' ELSE format('AND r.%I = $6', place->>'id') END)
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one;
  RETURN answer; END $$;
ALTER FUNCTION north_star_internal.outside_read(uuid, uuid, uuid, jsonb, uuid, uuid, boolean) OWNER TO north_star_outside_reader;

-- 5. What a visitor may ask. Tenant and company come from the door; what the
-- caller has set on its connection is not looked at, and is there again as it
-- was when the function ends (its own SET). Door, holder and plan are asked, the
-- records are read, and door, holder and plan are asked AGAIN: a door that was
-- closed in between gives nothing. So each statement must see what was committed
-- before it, which only "read committed" does. One answer for a wrong name, a
-- closed door, another company and a record that is not shown: none.
CREATE FUNCTION north_star_internal.outside_window(door uuid, view text, after uuid, one uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; goes jsonb; kept jsonb; place jsonb; answer jsonb; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door AND x.audience = 'everyone';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  goes := north_star_internal.outside_out(d);
  SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  place := north_star_internal.outside_place(goes, kept, 'view ' || view);
  IF place IS NULL THEN RETURN NULL; END IF; BEGIN
    answer := north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place, after, one, false);
  -- The words of an error can hold a value; its number cannot.
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, kept)) THEN RETURN NULL; END IF;
  RETURN answer; END $$;
CREATE FUNCTION platform.outside_records(door uuid, view text, after uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_window(door, view, after, NULL)
$$;
CREATE FUNCTION platform.outside_record(door uuid, view text, record uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT CASE WHEN record IS NOT NULL THEN north_star_internal.outside_window(door, view, NULL, record) #> '{records,0}' END
$$;

-- 6. How many records of each view go out, by the reader's own condition: for
-- the owner to see beside what they sign. It is no part of what is signed. Of a
-- view for customers there is no count until a reader for customers is there.
CREATE FUNCTION north_star_internal.outside_counted(t uuid, e uuid, company uuid, goes jsonb, reads jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$ BEGIN
  PERFORM set_config('north_star.tenant_id', t::text, true), set_config('north_star.environment_id', e::text, true);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('label', p.place->'label', 'records',
      north_star_internal.outside_read(t, e, company, p.place, NULL, NULL, true)) ORDER BY k), '[]')
    FROM jsonb_object_keys(reads) k CROSS JOIN LATERAL (SELECT north_star_internal.outside_place(goes, reads, k) AS place) p
    WHERE p.place IS NOT NULL); END $$;
-- Runtime: an owner who holds what the pages rest on. While they are open, what
-- goes out now (`open`); before that, what would go out by a yes to this design.
CREATE FUNCTION platform.outside_door_counts(c uuid, for_audience text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); d platform.outside_doors; n platform.outside_notes; items jsonb; goes jsonb; BEGIN
  IF for_audience IS DISTINCT FROM 'everyone' OR NOT north_star_internal.standing_is_owner(t, e, p) OR NOT north_star_internal.schedule_member(c)
    OR NOT north_star_internal.outside_word(t, e) THEN RETURN NULL; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience, x.state) = (t, e, c, for_audience, 'live');
  goes := north_star_internal.outside_out(d);
  IF goes IS NOT NULL THEN
    d.holder_principal_id := p;
    RETURN CASE WHEN north_star_internal.outside_holder_lapse(d) IS NULL THEN jsonb_build_object('open', true, 'views',
      north_star_internal.outside_counted(t, e, c, goes, (SELECT x.reads FROM platform.outside_plans x
        WHERE (x.tenant_id, x.environment_id, x.door_id) = (t, e, d.door_id)))) END; END IF;
  SELECT x.* INTO n FROM platform.outside_notes x JOIN platform.active_release_pointers a USING (tenant_id, environment_id, release_id, fence)
    WHERE (x.tenant_id, x.environment_id) = (t, e);
  SELECT jsonb_object_agg(s.item, n.note->for_audience->s.item) INTO items FROM north_star_internal.outside_sorted(
      n.note->for_audience, n.note->'costs', n.note->for_audience, '{}', platform.document_storage(t, e)) s WHERE s.why IS NULL;
  IF items IS NULL THEN RETURN NULL; END IF;
  d.tenant_id := t; d.environment_id := e; d.company_id := c; d.holder_principal_id := p; d.needs := north_star_internal.outside_needs(items);
  RETURN CASE WHEN north_star_internal.outside_holder_lapse(d) IS NULL THEN jsonb_build_object('open', false, 'views',
    north_star_internal.outside_counted(t, e, c, items, north_star_internal.outside_reads(items, platform.document_storage(t, e)))) END; END $$;
-- Identity: the same beside the terms of one door that waits for its yes, for
-- the person whose door it is: found by their session, as for the terms.
CREATE FUNCTION platform.outside_door_counted(t uuid, e uuid, identity_key bytea, company uuid, door uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.staff_sessions := north_star_internal.staff_decision_session(t, e, identity_key); d platform.outside_doors; BEGIN
  SELECT x.* INTO d FROM platform.outside_doors x JOIN platform.active_release_pointers a USING (tenant_id, environment_id, release_id, fence)
    WHERE (x.tenant_id, x.environment_id, x.door_id, x.state, x.audience) = (t, e, door, 'prepared', 'everyone')
      AND (x.company_id, x.holder_principal_id) = (company, s.principal_id)
      AND (t, e) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  IF d.door_id IS NULL OR NOT north_star_internal.outside_word(t, e) OR north_star_internal.outside_holder_lapse(d) IS NOT NULL THEN RETURN NULL; END IF;
  RETURN north_star_internal.outside_counted(t, e, d.company_id, d.signed,
    north_star_internal.outside_reads(d.signed, platform.document_storage(t, e))); END $$;

-- 7. Ends sessions of the visitor's login that stand open too long. The function
-- has an owner that may do that to this one login and to no other, and cannot
-- sign in; the login that cleans up for the staff worker may only run it.
CREATE ROLE north_star_visitor_sessions NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT north_star_visitor TO north_star_visitor_sessions WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
CREATE FUNCTION platform.outside_sessions_end() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) FILTER (WHERE pg_terminate_backend(a.pid))::integer FROM pg_stat_activity a
   WHERE a.usename = 'north_star_visitor' AND a.backend_type = 'client backend'
     AND (a.backend_start < clock_timestamp() - interval '5 minutes'
       OR a.state LIKE 'idle in transaction%' AND a.state_change < clock_timestamp() - interval '10 seconds'
       OR a.state NOT LIKE 'idle%' AND a.query_start < clock_timestamp() - interval '5 seconds')
$$;
ALTER FUNCTION platform.outside_sessions_end() OWNER TO north_star_visitor_sessions;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND p.proname LIKE 'outside\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.outside_records(uuid, text, uuid), platform.outside_record(uuid, text, uuid) TO north_star_visitor;
GRANT EXECUTE ON FUNCTION platform.outside_door_counts(uuid, text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.outside_door_counted(uuid, uuid, bytea, uuid, uuid) TO north_star_identity;
GRANT EXECUTE ON FUNCTION platform.outside_sessions_end() TO north_star_workflow_worker;

-- 8. Each login may run only what it needs, PostgreSQL's advisory lock functions
-- too: taken from everybody, and given one by one to the logins and to the owner
-- of our functions that use them. The staff application takes them as either of
-- its two roles, and the two projection writers through the second. The list is compared in test/postgres/lock-rights.txt.
DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'pg_catalog'::regnamespace AND p.proname LIKE '%advisory%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO CURRENT_USER', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION pg_advisory_xact_lock(bigint), pg_advisory_xact_lock(integer, integer), pg_advisory_xact_lock_shared(bigint),
  pg_try_advisory_xact_lock(bigint), pg_try_advisory_xact_lock(integer, integer), pg_try_advisory_xact_lock_shared(bigint)
  TO north_star_runtime, north_star_module_runtime;
-- It drafts a change under a lock that outlives one transaction.
GRANT EXECUTE ON FUNCTION pg_advisory_lock(bigint), pg_advisory_unlock(bigint) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION pg_advisory_lock(integer, integer), pg_advisory_unlock(integer, integer), pg_advisory_xact_lock(bigint),
  pg_try_advisory_xact_lock(bigint) TO north_star_module_materializer;
-- The worker's verifier records an approval and switches a release.
GRANT EXECUTE ON FUNCTION pg_advisory_xact_lock_shared(bigint), pg_try_advisory_xact_lock_shared(bigint) TO north_star_activation_verifier;
GRANT EXECUTE ON FUNCTION pg_advisory_xact_lock(bigint) TO north_star_identity;
GRANT EXECUTE ON FUNCTION pg_try_advisory_xact_lock(bigint) TO north_star_workflow_worker;

-- 9. Temporary tables, and every function of PostgreSQL that makes or changes a
-- large object: nobody has them because everybody has. No login of the program
-- uses one. The two functions that make a temporary table (0063, 0066) run with
-- the installer's rights. The right to temporary tables stands on the database
-- and is no part of what a backup of one database holds, so the runner of the
-- migrations asks for it again each time (migrations.ts).
CREATE FUNCTION north_star_internal.database_rights() RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
      WHERE d.datname = current_database() AND a.grantee = 0 AND a.privilege_type = 'TEMPORARY') THEN
    EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
    EXECUTE format('GRANT TEMPORARY ON DATABASE %I TO CURRENT_USER', current_database()); END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.database_rights() FROM PUBLIC;
SELECT north_star_internal.database_rights();
DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'pg_catalog'::regnamespace
      AND p.proname IN ('lo_creat', 'lo_create', 'lo_from_bytea', 'lo_import', 'lo_put', 'lowrite', 'lo_truncate', 'lo_truncate64', 'lo_unlink') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %1$s FROM PUBLIC; GRANT EXECUTE ON FUNCTION %1$s TO CURRENT_USER', fn); END LOOP; END $$;
