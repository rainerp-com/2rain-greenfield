-- DOOR-1, slice 1a (docs/execution/packets/DOOR-1.md): a company's own program reads
-- through a door of its own.
--
--   1. A program is a connection (0150) with a key. The principal of a connection is
--      minted with its row and is never a person, for ever.
--   2. The process on the internet has the login `north_star_door`: two functions, no
--      table. A right key gives a pass, good for one call and 30 seconds.
--   3. The process that answers has the login `north_star_program`. It takes the pass
--      once and shows the handle it was given at the start of every transaction. It is
--      a member of nothing: it holds the rights of section 7, each held to that call.
--   4. A program's row in the trail names itself, its company and its live call.
--
-- Nothing is switched on: no login has a password, no process of ours starts either
-- side, and no page makes a key. Lock order: connection, then its calls.

CREATE ROLE north_star_door LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION
  CONNECTION LIMIT 5;
CREATE ROLE north_star_program LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION
  CONNECTION LIMIT 10;
GRANT USAGE ON SCHEMA platform TO north_star_door, north_star_program;
-- A pass, a handle and what a record holds are parameters, and settings of a login are
-- not inherited: neither writes a parameter into the server's log (as 0213).
ALTER ROLE north_star_door SET log_parameter_max_length = 0;
ALTER ROLE north_star_door SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_program SET log_parameter_max_length = 0;
ALTER ROLE north_star_program SET log_parameter_max_length_on_error = 0;
-- It waits briefly for others, and nobody waits long for it: a change of the design needs
-- each table for itself for a moment. A call has 10 seconds in all.
ALTER ROLE north_star_program SET lock_timeout = '2s';
ALTER ROLE north_star_program SET statement_timeout = '10s';
ALTER ROLE north_star_program SET idle_in_transaction_session_timeout = '15s';
-- Of PostgreSQL's named locks it takes one kind (0409 took them from everybody): the one
-- under which the same key counts once.
GRANT EXECUTE ON FUNCTION pg_advisory_xact_lock(bigint) TO north_star_program;

-- ---------------------------------------------------------------------------
-- 1. The principal of a connection.
-- ---------------------------------------------------------------------------
DROP FUNCTION platform.connection_set_service_principal(uuid, uuid, uuid, bigint);
UPDATE platform.connections SET service_principal = gen_random_uuid();
ALTER TABLE platform.connections ALTER COLUMN service_principal SET DEFAULT gen_random_uuid(),
  ALTER COLUMN service_principal SET NOT NULL,
  ADD CONSTRAINT connections_principal_once UNIQUE (service_principal);
CREATE FUNCTION north_star_internal.connection_principal_fixed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'connection.principalFixed' USING ERRCODE = '42501'; END $$;
CREATE TRIGGER connection_principal_fixed BEFORE UPDATE OF service_principal ON platform.connections
  FOR EACH ROW WHEN (NEW.service_principal IS DISTINCT FROM OLD.service_principal)
  EXECUTE FUNCTION north_star_internal.connection_principal_fixed();

-- Connections are never deleted (0150), so this stays true after one has ended.
CREATE FUNCTION platform.is_program(t uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NOT NULL AND EXISTS (SELECT FROM platform.connections c
    WHERE (c.tenant_id, c.service_principal) = (t, p))
$$;
-- The person of a transaction is a setting, and the process that answers programs could
-- be made to set anybody. So on its login nobody is a person in their own name. Asked
-- about somebody else (0276, 0306), it answers as ever.
CREATE OR REPLACE FUNCTION north_star_internal.is_not_a_person(t uuid, e uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NULL
    OR (session_user = 'north_star_program' AND p = nullif(current_setting('north_star.principal_id', true), '')::uuid)
    OR platform.is_ai_employee(t, e, p) OR platform.is_standing_robot(t, p) OR platform.is_program(t, p)
    OR EXISTS (SELECT FROM platform.workflow_definitions w WHERE w.tenant_id = t AND w.automation_principal_id = p)
$$;

-- 0245's guard on every column that names a person. A program is refused in all of
-- them but one: it may hold a role, and the next trigger says where.
CREATE OR REPLACE FUNCTION north_star_internal.standing_never_a_person() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE written jsonb := to_jsonb(NEW); named text; BEGIN
  FOREACH named IN ARRAY TG_ARGV LOOP
    IF platform.is_standing_robot(NEW.tenant_id, (written->>named)::uuid) THEN
      RAISE EXCEPTION 'standing.notAPerson'; END IF;
    IF TG_TABLE_NAME <> 'current_policy_memberships' AND platform.is_program(NEW.tenant_id, (written->>named)::uuid) THEN
      RAISE EXCEPTION 'program.notAPerson'; END IF; END LOOP;
  RETURN NEW; END $$;

-- A membership without a company holds in all of them, and a question that names no
-- company is answered by such a one alone. A program's always names its own company.
CREATE FUNCTION north_star_internal.program_stands_in_its_company() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.is_program(NEW.tenant_id, NEW.principal_id) AND NOT EXISTS (SELECT FROM platform.connections c
      WHERE (c.tenant_id, c.environment_id, c.service_principal, c.company_id)
        = (NEW.tenant_id, NEW.environment_id, NEW.principal_id, NEW.legal_entity_id))
    THEN RAISE EXCEPTION 'program.otherCompany' USING ERRCODE = '42501'; END IF;
  -- A role for an app goes to no person. A role of the company that is not for an app gives
  -- an app nothing: a go-live that takes the mark off a role ends it for the app there.
  IF NEW.revoked_at IS NULL THEN
    IF platform.is_program(NEW.tenant_id, NEW.principal_id) THEN
      IF EXISTS (SELECT FROM platform.current_policy_roles r WHERE (r.tenant_id, r.environment_id, r.role_id) = (NEW.tenant_id, NEW.environment_id, NEW.role_id)
          AND r.staff_role_version) AND NOT north_star_internal.program_role(NEW.tenant_id, NEW.environment_id, NEW.role_id) THEN RETURN NULL; END IF;
    ELSIF north_star_internal.program_role(NEW.tenant_id, NEW.environment_id, NEW.role_id) THEN
      RAISE EXCEPTION 'program.roleForApps' USING ERRCODE = '42501'; END IF; END IF;
  RETURN NEW; END $$;
CREATE FUNCTION north_star_internal.program_role(t uuid, e uuid, role uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_permission_grants g WHERE (g.tenant_id, g.environment_id, g.role_id, g.permission_id)
    = (t, e, role, 'northstar.programs:permission.app_role') AND g.revoked_at IS NULL)
$$;
CREATE TRIGGER program_stands_in_its_company BEFORE INSERT OR UPDATE ON platform.current_policy_memberships
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.program_stands_in_its_company();

-- DOOR-2: what the running release says an app may do alone (`app-alone.ts`): one line
-- beside an act, written by the compiler. No line: a person is asked.
CREATE FUNCTION north_star_internal.program_alone(t uuid, e uuid, release uuid) RETURNS TABLE (act text, act_right text, alone jsonb)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT o->>'operationId', o->>'permissionId', o->'alone'
    FROM jsonb_array_elements(north_star_internal.workflow_release_projection(t, e, release, 'operation-catalog')->'operations') o WHERE o ? 'alone'
$$;
-- A role for an app names acts as any role does. It brings the right to one only where the
-- company lets it act alone and the release says that this act is harmless; for every other
-- it keeps the mark "may ask" (staff_choice_grants), and the gateway refuses the act itself.
CREATE FUNCTION north_star_internal.program_role_selection(t uuid, e uuid, release uuid, definition jsonb, role jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN NOT coalesce(role->'choices' ? 'app', false) THEN role->'applicationPermissions' ELSE (
    SELECT coalesce(jsonb_agg(chosen ORDER BY n), '[]') FROM jsonb_array_elements_text(role->'applicationPermissions') WITH ORDINALITY x(chosen, n)
     WHERE EXISTS (SELECT FROM jsonb_array_elements(definition->'permissions') p WHERE p->>'permissionId' = chosen AND p->>'action' = 'read')
        OR (role->'choices' ? 'appAlone' AND EXISTS (SELECT FROM north_star_internal.program_alone(t, e, release) a WHERE a.act_right = chosen
          -- And it reads all that the platform reads to work the values out (`readsForAct`).
          AND NOT EXISTS (SELECT FROM jsonb_array_elements(a.alone->'reads') x WHERE NOT role->'applicationPermissions' ? (replace(x->>'entityId', ':entity.', ':permission.') || '_read')
            OR ((x->>'shared')::boolean AND NOT role->'choices' ? 'appShared'))))) END
$$;

-- Who asked only "is it an AI employee" took everybody else for a person. These are a
-- person's to do, so they ask the one question. The rest, each with its reason, is
-- listed in test/postgres/program-door.test.ts.
-- Each is taken as it stands and one question in it is exchanged; one that is not found
-- stops the installation.
DO $$ DECLARE x record; BEGIN
  FOR x IN SELECT p.oid, v.named, v.original, v.replacement FROM (VALUES
    ('north_star_internal', 'staff_require_decision_authority', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'ai_require_owner', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('platform', 'ai_employee_issue', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('platform', 'open_item_receipt_cost', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('platform', 'ledger_apply_stock_setup', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('platform', 'ledger_stock_setup_read', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'staff_reviewer_authority', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'staff_reviewer_target', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'staff_holds_customize_author', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'staff_approver_choices', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'staff_sole_owner', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'role_press_held', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    ('north_star_internal', 'stock_cost_owner', 'platform.is_ai_employee(', 'north_star_internal.is_not_a_person('),
    -- A price is a person's to enter (0291), and nobody but a person writes rights. An AI
    -- employee, and work of ours that names nobody, stay as they were in both.
    ('platform', 'billing_publish', 'platform.is_standing_robot(t, actor)',
      '(platform.is_standing_robot(t, actor) OR platform.is_program(t, actor))'),
    ('north_star_internal', 'ai_refuse_policy_write', 'THEN RAISE EXCEPTION ''ai_employee.ownPolicy''; END IF;',
      'THEN RAISE EXCEPTION ''ai_employee.ownPolicy''; END IF;
  IF platform.is_program(north_star_internal.trusted_tenant_id(), nullif(current_setting(''north_star.principal_id'', true), '''')::uuid)
    THEN RAISE EXCEPTION ''program.needsAPerson'' USING ERRCODE = ''42501''; END IF;'),
    -- One ruling for a connection of any kind: only the owner makes one, says the yes that
    -- turns it on, and turns it on again. Whoever manages connections may still turn one
    -- off, not end it: that harms nobody, and the owner may be asleep.
    ('platform', 'connection_add', 'north_star_internal.connection_guard(scope_company,''manage'')', 'north_star_internal.connection_owner(scope_company)'),
    ('platform', 'connection_set_status', 'PERFORM north_star_internal.connection_guard(scope_company,''manage'');',
      'PERFORM north_star_internal.connection_may_turn(scope_company, next_status);'),
    -- A role for an app (1c): two more ticks, with the yes of its own for staff. The
    -- twin of the grants is `roleChoiceGrants` (role-choices.ts).
    ('north_star_internal', 'staff_choice_grants', '    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.',
      '    -- DOOR-1: the mark of a role for an app, and one for each read type that no company owns.
    UNION SELECT ''northstar.programs:permission.app_role'',''northstar.programs:scope.app_role'' FROM ticks WHERE t ? ''app''
    UNION SELECT ''northstar.programs:permission.shared_read_''||split_part(read.id,'':entity.'',2),read.id FROM read CROSS JOIN ticks WHERE t ? ''appShared''
      AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->''queries'',''[]'')) q WHERE q #>> ''{sourceEntity,targetId}''=read.id
        AND q->>''lifecycle'' IS DISTINCT FROM ''retired'' AND NOT q ? ''legalEntityScope''
        AND role->''applicationPermissions'' ? (q #>> ''{permission,targetId}''))
    -- DOOR-2: and one for each act it names: it may ask a person for it.
    UNION SELECT ''northstar.programs:permission.ask_''||split_part(p->>''permissionId'','':permission.'',2),p #>> ''{resource,targetId}''
      FROM jsonb_array_elements(coalesce(definition->''permissions'',''[]'')) p CROSS JOIN ticks WHERE t ? ''app'' AND p->>''lifecycle'' IS DISTINCT FROM ''retired''
        AND p->>''action''<>''read'' AND role->''applicationPermissions'' ? (p->>''permissionId'')
    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.'),
    -- LOOK-ONLY-1 (0457): the boxes for people who look at the books, or close a month, bring an app nothing.
    ('north_star_internal', 'staff_choice_grants', 'WHERE t ? ''readBank''', 'WHERE t ? ''readBank'' AND NOT t ? ''app'''),
    ('north_star_internal', 'staff_choice_grants', 'WHERE t ? ''seeCompany''', 'WHERE t ? ''seeCompany'' AND NOT t ? ''app'''),
    ('north_star_internal', 'staff_choice_grants', 'WHERE t ? ''closeMonth''', 'WHERE t ? ''closeMonth'' AND NOT t ? ''app'''),
    ('north_star_internal', 'staff_role_catalog', 'role.value->''applicationPermissions'', role.value->''manageStaff''',
      'north_star_internal.program_role_selection(t,e,app.release_id,app.definition,role.value), role.value->''manageStaff'''),
    ('north_star_internal', 'staff_part_waits', '      -- ROLE-SEND-1: and so does sending them, also where papers are open.',
      '      (''roleForApps'',jsonb_path_exists(change,''$.role.choices[*] ? (@ == "app" || @ == "appAlone" || @ == "appShared")'')),
      -- ROLE-SEND-1: and so does sending them, also where papers are open.'),
    -- Who gives a person a role is not offered the roles for apps.
    ('platform', 'staff_company_role_choices', 'north_star_internal.staff_role_catalog(t,e) role ORDER BY role.label',
      'north_star_internal.staff_role_catalog(t,e) role
    WHERE NOT role.grants @> ''[["northstar.programs:permission.app_role"]]'' ORDER BY role.label'),
    -- Two checks of scope that name the logins they hold to their own scope.
    ('north_star_internal', 'inventory_business_period', '''north_star_runtime'',', '''north_star_runtime'', ''north_star_program'','),
    ('north_star_internal', 'advance_semantic_aggregate_generation', '''north_star_runtime'',', '''north_star_runtime'', ''north_star_program'',')
  ) AS v(place, named, original, replacement)
    LEFT JOIN pg_catalog.pg_proc p ON p.pronamespace = v.place::regnamespace AND p.proname = v.named AND strpos(p.prosrc, v.original) > 0 LOOP
    IF x.oid IS NULL THEN RAISE EXCEPTION 'program door: % no longer asks what is exchanged here', x.named; END IF;
    EXECUTE replace(pg_catalog.pg_get_functiondef(x.oid), x.original, x.replacement); END LOOP; END $$;

-- ---------------------------------------------------------------------------
-- 2. Keys, calls and refusals. No login holds a right on these tables.
-- ---------------------------------------------------------------------------
CREATE TABLE platform.connection_keys (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  key_id uuid NOT NULL DEFAULT gen_random_uuid(),
  -- SHA-256 of 256 random bits that are shown once and kept nowhere.
  key_hash bytea NOT NULL UNIQUE CHECK (octet_length(key_hash) = 32),
  made_by uuid NOT NULL, made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz, ended_by uuid,
  last_used_at timestamptz,
  PRIMARY KEY (connection_id, key_id),
  CONSTRAINT connection_key_end_alled CHECK ((ends_at IS NULL) = (ended_by IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
-- One call: the pass the door was given, then the handle of the process that took it.
-- Counted by for a minute; then its row serves a later call of the company, so nothing
-- is deleted and nothing piles up. What a program did stands in the trail.
CREATE TABLE platform.connection_calls (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  call_id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY, key_id uuid NOT NULL,
  pass_hash bytea NOT NULL UNIQUE CHECK (octet_length(pass_hash) = 32),
  request_hash bytea NOT NULL CHECK (octet_length(request_hash) = 32),
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(), take_by timestamptz NOT NULL,
  taken_at timestamptz, handle_hash bytea UNIQUE CHECK (octet_length(handle_hash) = 32), deadline timestamptz,
  closed_at timestamptz,
  -- The transaction in which this call asks a person for something, or takes it back.
  asks_xid xid8,
  CONSTRAINT connection_calls_taken CHECK (num_nonnulls(taken_at, handle_hash, deadline) IN (0, 3)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections,
  FOREIGN KEY (connection_id, key_id) REFERENCES platform.connection_keys
);
CREATE INDEX connection_calls_recent ON platform.connection_calls (tenant_id, environment_id, company_id, opened_at);
-- What was refused, counted: one row for each connection, reason and hour.
CREATE TABLE platform.connection_refusals (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  hour timestamptz NOT NULL,
  code text NOT NULL CHECK (code IN ('wrongKey', 'off', 'tooMany', 'tooManyToday', 'tooManyAsks', 'tooLarge', 'origin', 'malformed', 'notAllowed', 'failed')),
  refused bigint NOT NULL DEFAULT 1 CHECK (refused > 0),
  last_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The ID of the list that was asked for last. Only a call with a right key names one.
  last_asked text CHECK (last_asked ~ '^[a-z0-9.:_-]{1,200}$'),
  PRIMARY KEY (connection_id, hour, code),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
-- What a company calls an app, who made it and where what it reads goes, in the words of
-- the owner who connected it. The connection itself knows none of the three.
CREATE TABLE platform.connection_programs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 80 AND name !~ '[[:cntrl:]]'),
  made_by text NOT NULL CHECK (made_by = btrim(made_by) AND char_length(made_by) BETWEEN 1 AND 120 AND made_by !~ '[[:cntrl:]]'),
  data_goes text NOT NULL CHECK (data_goes = btrim(data_goes) AND char_length(data_goes) BETWEEN 1 AND 200 AND data_goes !~ '[[:cntrl:]]'),
  PRIMARY KEY (tenant_id, environment_id, company_id, connection_id), UNIQUE (connection_id),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
-- What an app may read: each choice of the owner, and which yes signed it. A right counts
-- only where the LAST signed row names it, whatever role the app holds by then. A choice
-- without a proof waits for the passkey and gives nothing.
CREATE TABLE platform.connection_program_rights (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  choice_id uuid NOT NULL DEFAULT gen_random_uuid(),
  role_version uuid NOT NULL, role_key text NOT NULL, label text NOT NULL,
  -- Pairs of a permission and what it is on, as the role had them.
  grants jsonb NOT NULL CHECK (jsonb_typeof(grants) = 'array'),
  -- What the yes says of the fields, at the moment it is given: `told` (any other field
  -- waits for the next yes, also a new one), of these `named` those of a confidential class,
  -- `hidden` those the company hides from this role, `shown` prices it shows it all the same;
  -- `does` what it writes alone: an act and one of its fields or links, for each.
  fields jsonb NOT NULL CHECK (fields ?& ARRAY['told', 'named', 'hidden', 'shown', 'does']),
  -- How many changes a day it may make by itself. None: no limit, and the yes says so.
  a_day integer CHECK (a_day > 0),
  chosen_by uuid NOT NULL, chosen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  proof_id uuid REFERENCES platform.staff_decision_receipts(proof_id), signed_at timestamptz,
  PRIMARY KEY (connection_id, choice_id),
  CHECK ((proof_id IS NULL) = (signed_at IS NULL)),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
CREATE UNIQUE INDEX connection_program_rights_open ON platform.connection_program_rights (connection_id) WHERE proof_id IS NULL;
CREATE INDEX connection_program_rights_signed ON platform.connection_program_rights (connection_id, signed_at DESC) WHERE proof_id IS NOT NULL;
DO $$ DECLARE tab regclass; BEGIN
  FOREACH tab IN ARRAY ARRAY['platform.connection_keys', 'platform.connection_calls', 'platform.connection_refusals', 'platform.connection_programs', 'platform.connection_program_rights']::regclass[] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC, north_star_runtime, north_star_door, north_star_program', tab); END LOOP; END $$;
CREATE TRIGGER no_delete BEFORE DELETE OR TRUNCATE ON platform.connection_keys
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();

CREATE FUNCTION north_star_internal.connection_refused(c platform.connections, why text, asked text) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  INSERT INTO platform.connection_refusals AS r (tenant_id, environment_id, company_id, connection_id, hour, code, last_asked)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, date_trunc('hour', clock_timestamp()), why, asked)
    ON CONFLICT (connection_id, hour, code) DO UPDATE SET refused = r.refused + 1, last_at = clock_timestamp(),
      last_asked = coalesce(excluded.last_asked, r.last_asked); END $$;

-- A key that counts now, of a connection that is on.
CREATE FUNCTION north_star_internal.connection_key_live(connection uuid, key uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.connection_keys k JOIN platform.connections c USING (connection_id)
    WHERE (k.connection_id, k.key_id) = (connection, key) AND c.status = 'active'
      AND (k.ends_at IS NULL OR k.ends_at > clock_timestamp()))
$$;

-- The owner makes and ends a key. The seat is asked, and that it is a person: on the
-- login that answers programs nobody is (is_not_a_person above).
CREATE FUNCTION north_star_internal.connection_owner(c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_principal(); BEGIN
  IF p IS NULL OR NOT north_star_internal.schedule_member(c)
    OR NOT north_star_internal.standing_is_owner(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), p)
    THEN RAISE EXCEPTION 'connection.ownerOnly' USING ERRCODE = '42501'; END IF;
  RETURN p; END $$;
-- A kind of connection whose sealed keys another login opens (a mailbox) is no program.
-- The list of such kinds comes with the packet that has the first (MAIL-1); it is asked
-- by its name, so that this holds whichever of the two is installed first.
CREATE FUNCTION north_star_internal.connection_kind_of_another_login(connector text) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE taken boolean := false; BEGIN
  IF to_regprocedure('north_star_internal.connection_key_logins()') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS (SELECT FROM north_star_internal.connection_key_logins() k WHERE k.connector_id = $1)' INTO taken USING connector; END IF;
  RETURN taken; END $$;
-- A new key ends the old one: now, or at a time the owner sets, so that a program can be
-- changed over without standing still. Never more than two keys count.
CREATE FUNCTION platform.connection_key_put(scope_company uuid, scope_connection uuid, hash bytea, old_until timestamptz DEFAULT NULL,
  new_key uuid DEFAULT gen_random_uuid()) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_owner(scope_company); c platform.connections; made uuid; now_over uuid[]; BEGIN
  c := north_star_internal.connection_row(scope_company, scope_connection, false);
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE = '55000'; END IF;
  -- Nor is one that takes payments of customers (0465), of whatever kind it is.
  IF north_star_internal.connection_kind_of_another_login(c.connector_id) OR c.takes_payments_in IS NOT NULL THEN
    RAISE EXCEPTION 'connection.noProgram' USING ERRCODE = '42501'; END IF;
  -- The same press again: the key is there, and nobody is told it twice.
  IF EXISTS (SELECT FROM platform.connection_keys k WHERE (k.connection_id, k.key_id) = (c.connection_id, new_key)) THEN RETURN NULL; END IF;
  IF old_until > clock_timestamp() + interval '7 days' THEN RAISE EXCEPTION 'connection.changeOver' USING ERRCODE = '22023'; END IF;
  WITH ended AS (UPDATE platform.connection_keys k SET ended_by = p,
      ends_at = CASE WHEN k.ends_at IS NULL THEN greatest(old_until, clock_timestamp()) ELSE clock_timestamp() END
    WHERE k.connection_id = c.connection_id AND (k.ends_at IS NULL OR k.ends_at > clock_timestamp()) RETURNING k.key_id, k.ends_at)
    SELECT array_agg(x.key_id) INTO now_over FROM ended x WHERE x.ends_at <= clock_timestamp();
  INSERT INTO platform.connection_keys (tenant_id, environment_id, company_id, connection_id, key_id, key_hash, made_by)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, new_key, hash, p) RETURNING key_id INTO made;
  -- What was asked with a key that counts no more from this moment is not asked any more.
  PERFORM north_star_internal.program_asks_off(c.connection_id, now_over);
  RETURN made; END $$;
-- A write of the app that is under way holds its connection, and an end waits for it: for
-- two seconds. An answering part that is taken over could hold it for ever; the keys end
-- all the same, and with them all that it may read.
CREATE FUNCTION north_star_internal.connection_row_soon(scope_company uuid, scope_connection uuid) RETURNS platform.connections
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; before text := current_setting('lock_timeout'); BEGIN
  <<wait>> BEGIN
    PERFORM set_config('lock_timeout', '2s', true);
    c := north_star_internal.connection_row(scope_company, scope_connection, false);
  EXCEPTION WHEN lock_not_available THEN
    SELECT * INTO c FROM platform.connections k WHERE (k.tenant_id, k.environment_id, k.company_id, k.connection_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), scope_company, scope_connection);
    IF NOT FOUND THEN RAISE EXCEPTION 'connection.notFound' USING ERRCODE = '42704'; END IF; END;
  PERFORM set_config('lock_timeout', before, true);
  RETURN c; END $$;
CREATE FUNCTION platform.connection_key_end(scope_company uuid, scope_connection uuid, ended uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_owner(scope_company); c platform.connections; BEGIN
  c := north_star_internal.connection_row_soon(scope_company, scope_connection);
  UPDATE platform.connection_keys k SET ends_at = clock_timestamp(), ended_by = p
    WHERE (k.connection_id, k.key_id) = (c.connection_id, ended) AND (k.ends_at IS NULL OR k.ends_at > clock_timestamp());
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM north_star_internal.program_asks_off(c.connection_id, ARRAY[ended]);
  RETURN true; END $$;
-- Every key of it, also one that was to end later.
CREATE FUNCTION platform.connection_key_end_all(scope_company uuid, scope_connection uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_owner(scope_company); c platform.connections; ended integer; BEGIN
  c := north_star_internal.connection_row_soon(scope_company, scope_connection);
  UPDATE platform.connection_keys k SET ends_at = clock_timestamp(), ended_by = p
    WHERE k.connection_id = c.connection_id AND (k.ends_at IS NULL OR k.ends_at > clock_timestamp());
  GET DIAGNOSTICS ended = ROW_COUNT;
  PERFORM north_star_internal.program_asks_off(c.connection_id, NULL);
  RETURN ended; END $$;
-- The owner writes down an app. It reads nothing and has no key: the yes with the passkey,
-- the key and what it may read come one by one. The ID is the form's, so a second press
-- makes no second one.
CREATE FUNCTION platform.program_app_put(scope_company uuid, new_connection uuid, app_name text, app_made_by text, app_data_goes text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_owner(scope_company); t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  -- As the yes itself (0150): in a store claimed for the demo, until the owner of 2rain opens it.
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'demo') THEN RAISE EXCEPTION 'connection.notOpen' USING ERRCODE = '42501'; END IF;
  IF NOT north_star_internal.connection_company_live(scope_company) THEN RAISE EXCEPTION 'connection.companyUnknown' USING ERRCODE = '42704'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('north_star.connection_programs:' || t || ':' || e || ':' || scope_company, 0));
  IF EXISTS (SELECT FROM platform.connection_programs x WHERE (x.tenant_id, x.environment_id, x.company_id, x.connection_id) = (t, e, scope_company, new_connection)) THEN
    RETURN false; END IF;
  IF EXISTS (SELECT FROM platform.connection_programs x JOIN platform.connections c USING (connection_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id, lower(x.name)) = (t, e, scope_company, lower(app_name)) AND c.status <> 'revoked') THEN
    RAISE EXCEPTION 'connection.nameTaken' USING ERRCODE = '23505'; END IF;
  IF (SELECT count(*) FROM platform.connection_programs x JOIN platform.connections c USING (connection_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, scope_company) AND c.status <> 'revoked') >= 20 THEN
    RAISE EXCEPTION 'connection.tooManyApps' USING ERRCODE = '23514'; END IF;
  INSERT INTO platform.connections (tenant_id, environment_id, company_id, connection_id, connector_id, contract_version, created_by)
    VALUES (t, e, scope_company, new_connection, 'company-program', 1, p);
  INSERT INTO platform.connections_history (tenant_id, environment_id, company_id, connection_id, revision, status, principal_id)
    VALUES (t, e, scope_company, new_connection, 1, 'draft', p);
  INSERT INTO platform.connection_programs VALUES (t, e, scope_company, new_connection, app_name, app_made_by, app_data_goes);
  RETURN true; END $$;
-- The rights that the owner's last yes names for the app with this account: pairs.
CREATE FUNCTION north_star_internal.program_signed(t uuid, principal uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN coalesce((SELECT y.grants FROM platform.connections c JOIN platform.connection_program_rights y USING (connection_id)
    WHERE (c.tenant_id, c.service_principal) = (t, principal) AND y.proof_id IS NOT NULL ORDER BY y.signed_at DESC, y.choice_id LIMIT 1), '[]'); END $$;
-- What a role lets an app read, by the names the company gave the types.
CREATE FUNCTION north_star_internal.program_reads_told(t uuid, e uuid, pairs jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(string_agg(DISTINCT coalesce(n.label, pair->>1) || CASE WHEN pairs @> jsonb_build_array(jsonb_build_array(
      'northstar.programs:permission.shared_read_' || split_part(pair->>1, ':entity.', 2), pair->>1)) THEN ' (of all your companies)' ELSE '' END, ', '), 'Nothing.')
    FROM jsonb_array_elements(pairs) pair
    LEFT JOIN LATERAL (SELECT d->>'label' AS label FROM platform.active_release_pointers a, LATERAL jsonb_array_elements(platform.document_app(t, e, a.release_id)->'entities') d
       WHERE (a.tenant_id, a.environment_id) = (t, e) AND d->>'entityId' = pair->>1 LIMIT 1) n ON true
   WHERE pair->>0 = replace(pair->>1, ':entity.', ':permission.') || '_read'
$$;
-- The fields of what it reads, in the design as it runs now: which are of a confidential
-- class, which the company hides from this role.
CREATE FUNCTION north_star_internal.program_fields(t uuid, e uuid, key text, pairs jsonb) RETURNS TABLE (field text, label text, read_right text, confidential boolean, hidden boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH design AS (SELECT platform.document_app(t, e, a.release_id) AS d FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id) = (t, e)),
    hidden AS (SELECT DISTINCT h FROM design, LATERAL jsonb_array_elements(coalesce(d->'roleReads', '[]')) r, LATERAL jsonb_array_elements_text(coalesce(r->'hiddenFieldIds', '[]')) h
      WHERE r->>'roleKey' = key)
  SELECT f->>'fieldId', f->>'label', one.read_right, f->>'classification' IN ('confidential', 'restricted'), f->>'fieldId' IN (SELECT h FROM hidden)
    FROM design, LATERAL jsonb_array_elements(d->'fields') f, LATERAL (SELECT replace(f #>> '{entity,targetId}', ':entity.', ':permission.') || '_read' AS read_right) one
   WHERE f->>'lifecycle' IS DISTINCT FROM 'retired' AND pairs @> jsonb_build_array(jsonb_build_array(one.read_right, f #>> '{entity,targetId}'))
$$;
-- What these rights let an app write without asking, in the release as it runs now.
CREATE FUNCTION north_star_internal.program_does(t uuid, e uuid, pairs jsonb) RETURNS TABLE (act text, act_right text, part text, sets_off jsonb, first_stage boolean, only_own boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.act, a.act_right, part, coalesce(a.alone->'setsOff', '[]'), a.alone ? 'while' OR a.alone ? 'parents', a.alone ? 'onlyOwn'
    FROM platform.active_release_pointers p CROSS JOIN LATERAL north_star_internal.program_alone(t, e, p.release_id) a
    CROSS JOIN LATERAL jsonb_array_elements_text((a.alone->'fields') || (a.alone->'links')) part
   WHERE (p.tenant_id, p.environment_id) = (t, e) AND EXISTS (SELECT FROM jsonb_array_elements(pairs) g WHERE g->>0 = a.act_right)
$$;
-- In the words of the company: what an app does alone, or what it asks a person for. Only
-- acts with their fields that are among `parts` (the `does` of a yes): what the design would
-- let it do is not what somebody signed.
CREATE FUNCTION north_star_internal.program_acts_told(t uuid, e uuid, pairs jsonb, by_itself boolean, parts jsonb) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH design AS (SELECT platform.document_app(t, e, a.release_id) AS d FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id) = (t, e)),
    words AS (SELECT x->>'permissionId' AS id, x->>'label' AS label FROM design, LATERAL jsonb_array_elements(d->'permissions') x
      UNION ALL SELECT x->>'fieldId', x->>'label' FROM design, LATERAL jsonb_array_elements(d->'fields') x),
    does AS (SELECT * FROM north_star_internal.program_does(t, e, pairs) d WHERE parts ? (d.act || ' ' || d.part))
  SELECT CASE WHEN by_itself THEN (SELECT string_agg(one.told, '; ' ORDER BY one.told) FROM (
        SELECT coalesce(max(w.label), does.act_right) || ' (' || string_agg(DISTINCT coalesce(f.label, replace(split_part(does.part, '.', 3), '_', ' ')), ', ') || ')'
            || CASE WHEN bool_or(does.first_stage) THEN ', in the first stage only' ELSE '' END
            || CASE WHEN bool_or(does.only_own) THEN ', under a record that it made itself and that nobody changed' ELSE '' END
            || CASE WHEN max(does.sets_off::text) <> '[]' THEN ', which starts: ' || (SELECT string_agg(s, ', ') FROM jsonb_array_elements_text(max(does.sets_off::text)::jsonb) s) ELSE '' END AS told
          FROM does LEFT JOIN words w ON w.id = does.act_right LEFT JOIN words f ON f.id = does.part GROUP BY does.act, does.act_right) one)
    ELSE (SELECT string_agg(DISTINCT coalesce(w.label, g->>0), ', ') FROM jsonb_array_elements(pairs) g
        LEFT JOIN words w ON split_part(w.id, ':permission.', 2) = split_part(g->>0, ':permission.ask_', 2)
       WHERE g->>0 LIKE 'northstar.programs:permission.ask\_%' AND NOT EXISTS (SELECT FROM does WHERE does.act_right = w.id)) END
$$;
CREATE FUNCTION north_star_internal.program_a_day_told(most integer) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce('At most ' || most || ' a day', 'No limit: as many a day as it likes')
$$;
CREATE FUNCTION north_star_internal.program_fields_now(t uuid, e uuid, key text, pairs jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('told', coalesce(jsonb_agg(f.field ORDER BY f.field) FILTER (WHERE NOT f.hidden), '[]'),
      'named', coalesce(jsonb_agg(f.field ORDER BY f.field) FILTER (WHERE f.confidential AND NOT f.hidden), '[]'),
      'hidden', coalesce(jsonb_agg(f.field ORDER BY f.field) FILTER (WHERE f.hidden), '[]'),
      'does', (SELECT coalesce(jsonb_agg(d.act || ' ' || d.part ORDER BY d.act, d.part), '[]') FROM north_star_internal.program_does(t, e, pairs) d),
      'shown', (SELECT coalesce(jsonb_agg(DISTINCT p ORDER BY p), '[]') FROM platform.active_release_pointers a, LATERAL jsonb_array_elements(coalesce(platform.document_app(t, e, a.release_id)->'roleReads', '[]')) r,
        LATERAL jsonb_array_elements(coalesce(r->'shownFieldIds', '[]')) p WHERE (a.tenant_id, a.environment_id) = (t, e) AND r->>'roleKey' = key))
    FROM north_star_internal.program_fields(t, e, key, pairs) f
$$;
-- A yes and a go-live come one after the other: whichever is second sees the first.
CREATE FUNCTION north_star_internal.program_design_held(t uuid, e uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM 1 FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id) = (t, e) FOR SHARE; END $$;
-- What was signed last for an app, whole.
CREATE FUNCTION north_star_internal.program_last_yes(connection uuid) RETURNS platform.connection_program_rights
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT y FROM platform.connection_program_rights y WHERE y.connection_id = connection AND y.proof_id IS NOT NULL ORDER BY y.signed_at DESC, y.choice_id LIMIT 1
$$;
-- A go-live keeps in the yes only what its design has and shows the role, and what an app
-- may write alone in it. Whatever is back again waits for the next yes.
CREATE FUNCTION north_star_internal.program_fields_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.connection_program_rights q SET fields = q.fields || jsonb_build_object(
      'told', (SELECT coalesce(jsonb_agg(f ORDER BY f), '[]') FROM jsonb_array_elements_text(q.fields->'told') f WHERE one.told ? f),
      'hidden', (SELECT coalesce(jsonb_agg(DISTINCT f ORDER BY f), '[]') FROM jsonb_array_elements_text(q.fields->'hidden' || one.hidden) f),
      'does', (SELECT coalesce(jsonb_agg(d ORDER BY d), '[]') FROM jsonb_array_elements_text(q.fields->'does') d WHERE one.does ? d))
    FROM (SELECT y.choice_id, y.connection_id, f->'hidden' AS hidden, f->'told' AS told, f->'does' AS does
        FROM platform.connection_programs x JOIN platform.connections c USING (connection_id) CROSS JOIN LATERAL north_star_internal.program_last_yes(x.connection_id) y
          CROSS JOIN LATERAL north_star_internal.program_fields_now(NEW.tenant_id, NEW.environment_id, y.role_key, y.grants) f
       WHERE (x.tenant_id, x.environment_id) = (NEW.tenant_id, NEW.environment_id) AND c.status <> 'revoked' AND y.choice_id IS NOT NULL) one
   WHERE (q.connection_id, q.choice_id) = (one.connection_id, one.choice_id)
     AND (NOT q.fields->'hidden' @> one.hidden OR NOT one.told @> (q.fields->'told') OR NOT one.does @> (q.fields->'does'));
  RETURN NULL; END $$;
CREATE TRIGGER program_fields_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.program_fields_kept();
-- The app holds this role from now on, and no other of the company's.
CREATE FUNCTION north_star_internal.program_hold(proof platform.staff_decision_proofs, c platform.connections, y platform.connection_program_rights) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  proof.target_ids := ARRAY[c.service_principal, y.role_version]; proof.outcome := 'grant'; proof.company_id := c.company_id;
  PERFORM north_star_internal.staff_consume_membership(proof, jsonb_build_object('targets', jsonb_build_array(jsonb_build_object('staff', c.service_principal),
    jsonb_build_object('roleVersion', y.role_version, 'roleKey', y.role_key, 'permissions', y.grants)))); END $$;
-- The owner chooses a role for an app. It gives nothing until the passkey, but where it is
-- no more than what was signed: that holds at once, on the yes that is there. Whoever names
-- no number gets the one the page starts with; no limit is said as NULL.
CREATE FUNCTION platform.program_app_role_put(scope_company uuid, scope_connection uuid, chosen uuid, most_a_day integer DEFAULT 1000) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE p uuid := north_star_internal.connection_owner(scope_company); c platform.connections; role record; last platform.connection_program_rights;
  y platform.connection_program_rights; proof platform.staff_decision_proofs; BEGIN
  c := north_star_internal.connection_row(scope_company, scope_connection, false);
  IF c.status = 'revoked' THEN RAISE EXCEPTION 'connection.notActive' USING ERRCODE = '55000'; END IF;
  PERFORM north_star_internal.program_design_held(c.tenant_id, c.environment_id);
  SELECT * INTO role FROM north_star_internal.staff_role_catalog(c.tenant_id, c.environment_id) r WHERE r.version = chosen;
  IF role.version IS NULL OR NOT role.grants @> '[["northstar.programs:permission.app_role"]]' THEN
    RAISE EXCEPTION 'connection.roleNotForApps' USING ERRCODE = '42704'; END IF;
  last := north_star_internal.program_last_yes(c.connection_id);
  -- A choice that nobody signed is written over, as another one: a page that showed it signs nothing.
  INSERT INTO platform.connection_program_rights (tenant_id, environment_id, company_id, connection_id, role_version, role_key, label, grants, fields, a_day, chosen_by)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, role.version, role.role_key, role.label, role.grants,
        north_star_internal.program_fields_now(c.tenant_id, c.environment_id, role.role_key, role.grants), most_a_day, p)
    ON CONFLICT (connection_id) WHERE proof_id IS NULL DO UPDATE SET choice_id = excluded.choice_id, role_version = excluded.role_version, role_key = excluded.role_key, label = excluded.label,
      grants = excluded.grants, fields = excluded.fields, a_day = excluded.a_day, chosen_by = excluded.chosen_by, chosen_at = excluded.chosen_at RETURNING * INTO y;
  IF c.status = 'draft' OR last.choice_id IS NULL OR NOT last.grants @> y.grants OR NOT last.fields->'told' @> (y.fields->'told') OR NOT last.fields->'named' @> (y.fields->'named')
     OR NOT y.fields->'hidden' @> (last.fields->'hidden') OR NOT last.fields->'shown' @> (y.fields->'shown')
     OR NOT last.fields->'does' @> (y.fields->'does') OR (last.a_day IS NOT NULL AND (y.a_day IS NULL OR y.a_day > last.a_day)) THEN
    RETURN 'needsPasskey'; END IF;
  UPDATE platform.connection_program_rights x SET proof_id = last.proof_id, signed_at = clock_timestamp() WHERE (x.connection_id, x.choice_id) = (y.connection_id, y.choice_id);
  SELECT * INTO STRICT proof FROM platform.staff_decision_proofs x WHERE x.proof_id = last.proof_id;
  PERFORM north_star_internal.program_hold(proof, c, y);
  RETURN 'holds'; END $$;
-- The page of the yes, and what the yes does. For an app the decision is there twice: to
-- connect it, and each time it is to read more. It names the rights, and only those count.
ALTER FUNCTION north_star_internal.connection_staff_terms(uuid, uuid, uuid, uuid, text, text, uuid) RENAME TO connection_staff_terms_any;
ALTER FUNCTION north_star_internal.connection_consume(platform.staff_decision_proofs, jsonb) RENAME TO connection_consume_any;
ALTER FUNCTION north_star_internal.connection_choices(uuid, uuid) RENAME TO connection_choices_any;
CREATE FUNCTION north_star_internal.connection_choices(t uuid, e uuid) RETURNS TABLE (id uuid, company uuid, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.connection_choices_any(t, e)
  UNION SELECT c.connection_id, c.company_id, y.chosen_at FROM platform.connections c JOIN platform.connection_program_rights y USING (connection_id)
   WHERE (c.tenant_id, c.environment_id) = (t, e) AND c.status IN ('active', 'paused') AND y.proof_id IS NULL
$$;
CREATE FUNCTION north_star_internal.connection_staff_terms(t uuid, e uuid, p uuid, c uuid, kind text, answer text, target uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE facts jsonb := north_star_internal.connection_staff_terms_any(t, e, p, c, kind, answer, target); x platform.connection_programs; k platform.connections;
  y platform.connection_program_rights; before platform.connection_program_rights; now_fields jsonb; BEGIN
  SELECT * INTO x FROM platform.connection_programs q WHERE (q.tenant_id, q.environment_id, q.company_id, q.connection_id) = (t, e, c, target);
  IF x.connection_id IS NULL THEN RETURN facts; END IF;
  SELECT * INTO k FROM platform.connections q WHERE q.connection_id = target FOR UPDATE;
  SELECT * INTO y FROM platform.connection_program_rights q WHERE q.connection_id = target AND q.proof_id IS NULL FOR UPDATE;
  -- A role that is no longer there as it was chosen has to be chosen again.
  IF y.choice_id IS NOT NULL AND NOT EXISTS (SELECT FROM north_star_internal.staff_role_catalog(t, e) r WHERE r.version = y.role_version) THEN RETURN NULL; END IF;
  IF facts IS NULL THEN
    IF y.choice_id IS NULL OR k.status NOT IN ('active', 'paused') OR NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'demo') THEN RETURN NULL; END IF;
    facts := jsonb_build_object('connection', target, 'revision', k.revision, 'mode', 'demo', 'label', 'Let the app ' || x.name || CASE WHEN jsonb_array_length(y.fields->'does') > 0 THEN ' read and do what is named here' ELSE ' read what is named here' END);
  ELSE facts := (facts - 'connector' - 'contractVersion' - 'account') || jsonb_build_object('label', 'Connect the app ' || x.name); END IF;
  before := north_star_internal.program_last_yes(target);
  -- As they are at this moment, not when the role was chosen: a design may have gone live between.
  IF y.choice_id IS NOT NULL THEN now_fields := north_star_internal.program_fields_now(t, e, y.role_key, y.grants); END IF;
  RETURN facts || jsonb_strip_nulls(jsonb_build_object('app', x.name, 'madeBy', x.made_by, 'dataGoesTo', x.data_goes, 'role', y.label, 'choice', y.choice_id,
    'itMayRead', CASE WHEN y.choice_id IS NULL THEN 'Nothing. Lists that you choose for it later need a yes of their own.' ELSE north_star_internal.program_reads_told(t, e, y.grants) END,
    'itDoesAlone', CASE WHEN y.choice_id IS NOT NULL THEN north_star_internal.program_acts_told(t, e, y.grants, true, now_fields->'does') END,
    -- An act or a field that no yes named, also one that was lost and is back.
    'newItDoesAlone', CASE WHEN y.choice_id IS NOT NULL AND before.choice_id IS NOT NULL THEN north_star_internal.program_acts_told(t, e, y.grants, true,
      (SELECT coalesce(jsonb_agg(d), '[]') FROM jsonb_array_elements_text(now_fields->'does') d WHERE NOT before.fields->'does' ? d)) END,
    'itAsksAPersonFor', CASE WHEN y.choice_id IS NOT NULL THEN north_star_internal.program_acts_told(t, e, y.grants, false, now_fields->'does') END,
    'changesADay', CASE WHEN jsonb_array_length(now_fields->'does') > 0 THEN north_star_internal.program_a_day_told(y.a_day) END,
    'untilNowADay', CASE WHEN jsonb_array_length(before.fields->'does') > 0 THEN north_star_internal.program_a_day_told(before.a_day) END,
    'untilNowItDid', CASE WHEN before.choice_id IS NOT NULL THEN north_star_internal.program_acts_told(t, e, before.grants, true, before.fields->'does') END,
    'untilNowItReads', CASE WHEN before.choice_id IS NOT NULL THEN north_star_internal.program_reads_told(t, e, before.grants) END,
    'itReadsNoMore', (SELECT CASE WHEN count(*) > 0 THEN north_star_internal.program_reads_told(t, e, jsonb_agg(gone)) END
      FROM jsonb_array_elements(before.grants) gone WHERE y.choice_id IS NOT NULL AND NOT y.grants @> jsonb_build_array(gone) AND gone->>0 LIKE '%\_read'),
    -- Of the lists it reads already.
    'newFieldsWithIt', (SELECT string_agg(f.label, ', ' ORDER BY f.label) FROM north_star_internal.program_fields(t, e, y.role_key, y.grants) f
      WHERE now_fields->'told' ? f.field AND NOT before.fields->'told' ? f.field AND before.grants::text LIKE '%"' || f.read_right || '"%'),
    'confidentialFieldsWithIt', (SELECT string_agg(f.label, ', ' ORDER BY f.label) FROM north_star_internal.program_fields(t, e, y.role_key, y.grants) f WHERE f.confidential AND NOT f.hidden),
    'remember', 'Whoever has its key reads all of this, and does what stands under “it does alone”, until you end the key. Of a type that all your companies share it reads every field, also those you added, as they are today. '
      || 'A field that comes later, or that is hidden from it today, waits for a new yes. '
      || 'What it writes in a draft can decide who has to approve it later, where a field of the draft decides that. '
      || 'What it read leaves no trace: you see when its key was last used and which calls were refused. 2rain does not look after this app.'))
    || CASE WHEN y.choice_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('digestOfRights', encode(sha256(convert_to(jsonb_build_array(y.grants, now_fields, y.a_day)::text, 'UTF8')), 'hex')) END; END $$;
CREATE FUNCTION north_star_internal.connection_consume(proof platform.staff_decision_proofs, facts jsonb) RETURNS text
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE k platform.connections; y platform.connection_program_rights; did text := 'complete'; BEGIN
  SELECT * INTO k FROM platform.connections q WHERE (q.tenant_id, q.environment_id, q.company_id, q.connection_id)
    = (proof.tenant_id, proof.environment_id, proof.company_id, proof.target_ids[1]) FOR UPDATE;
  IF k.status = 'draft' OR k.connection_id IS NULL OR NOT EXISTS (SELECT FROM platform.connection_programs q WHERE q.connection_id = k.connection_id) THEN
    did := north_star_internal.connection_consume_any(proof, facts); END IF;
  PERFORM north_star_internal.program_design_held(proof.tenant_id, proof.environment_id);
  UPDATE platform.connection_program_rights q SET proof_id = proof.proof_id, signed_at = clock_timestamp(),
      fields = north_star_internal.program_fields_now(q.tenant_id, q.environment_id, q.role_key, q.grants)
    WHERE q.connection_id = k.connection_id AND q.proof_id IS NULL RETURNING * INTO y;
  -- Kept is what the page said, to the field.
  IF y.choice_id IS NOT NULL AND facts #>> '{targets,0,digestOfRights}' IS DISTINCT FROM encode(sha256(convert_to(jsonb_build_array(y.grants, y.fields, y.a_day)::text, 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'connection.changed' USING ERRCODE = '40001'; END IF;
  IF y.choice_id IS NOT NULL THEN PERFORM north_star_internal.program_hold(proof, k, y); END IF;
  RETURN did; END $$;
-- The two lists. Who may see them is asked here, for the rows and for the acts alike:
-- the owner, and of the apps also whoever may turn one off.
CREATE FUNCTION north_star_internal.program_app_rights(company uuid) RETURNS TABLE (owner boolean, manages boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  <<seat>> BEGIN PERFORM north_star_internal.connection_owner(company); owner := true;
    EXCEPTION WHEN insufficient_privilege THEN owner := false; END;
  <<manager>> BEGIN PERFORM north_star_internal.connection_guard(company, 'manage'); manages := true;
    EXCEPTION WHEN insufficient_privilege THEN manages := false; END;
  RETURN NEXT; END $$;
CREATE FUNCTION north_star_internal.connection_may_turn(company uuid, next_status text) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE may record; BEGIN
  SELECT * INTO may FROM north_star_internal.program_app_rights(company);
  IF may.owner OR (may.manages AND next_status = 'paused') THEN
    -- It waits for a write that is under way, and not for ever.
    PERFORM set_config('lock_timeout', '5s', true); RETURN; END IF;
  IF may.manages THEN RAISE EXCEPTION 'connection.ownerOnly' USING ERRCODE = '42501'; END IF;
  RAISE EXCEPTION 'connection.denied' USING ERRCODE = '42501'; END $$;
-- The yes with the passkey, for a connection of any kind: the owner, whose seat is of
-- the whole customer, for a company that is named.
-- It is what 0433 asked of a connection that brings rows, so there is one guard for all.
CREATE OR REPLACE FUNCTION north_star_internal.connection_staff_authority(t uuid, e uuid, p uuid, c uuid, kind text, answer text, ids uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c IS NOT NULL AND coalesce(north_star_internal.standing_is_owner(t, e, p), false)
$$;
DROP FUNCTION north_star_internal.connection_staff_authority_general(uuid, uuid, uuid, uuid, text, text, uuid[]);
-- The roles for apps that the running design has, for the owner who chooses one.
CREATE FUNCTION north_star_internal.program_app_roles(company uuid) RETURNS TABLE (version uuid, label text, reads text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.version, r.label, north_star_internal.program_reads_told(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), r.grants)
    FROM north_star_internal.program_app_rights(company) may
    CROSS JOIN LATERAL north_star_internal.staff_role_catalog(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id()) r
   WHERE may.owner AND r.grants @> '[["northstar.programs:permission.app_role"]]' ORDER BY r.label
$$;
-- What the page for a programmer is made of: per app what is signed and held, and the
-- design as it runs. For the owner alone.
CREATE FUNCTION north_star_internal.program_kit_apps(company uuid)
RETURNS TABLE (connection_id uuid, name text, role_key text, pairs jsonb, fields jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.connection_id, x.name, y.role_key, (SELECT coalesce(jsonb_agg(DISTINCT pair), '[]') FROM platform.current_policy_memberships m
        JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id), LATERAL (SELECT jsonb_build_array(g.permission_id, g.resource_id) AS pair) one
       WHERE (m.tenant_id, m.environment_id, m.principal_id) = (c.tenant_id, c.environment_id, c.service_principal) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
         AND y.grants @> jsonb_build_array(pair)), y.fields
    FROM north_star_internal.program_app_rights(company) may
    JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
    JOIN platform.connection_programs x USING (connection_id)
    CROSS JOIN LATERAL north_star_internal.program_last_yes(c.connection_id) y
   WHERE may.owner AND y.choice_id IS NOT NULL AND c.status IN ('active', 'paused')
$$;
CREATE FUNCTION north_star_internal.program_kit_design(company uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT platform.document_app(a.tenant_id, a.environment_id, a.release_id)
    FROM north_star_internal.program_app_rights(company) may JOIN platform.active_release_pointers a
      ON (a.tenant_id, a.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
   WHERE may.owner
$$;
CREATE FUNCTION north_star_internal.program_apps_read(company uuid)
RETURNS TABLE (connection_id uuid, revision bigint, name text, made_by text, data_goes text, stands text, since timestamptz,
  key_made_at timestamptz, key_used_at timestamptz, old_key_ends_at timestamptz, reads text, does text, asks text, waits text, a_day integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.connection_id, c.revision, x.name, x.made_by, x.data_goes,
      CASE c.status WHEN 'draft' THEN 'needsPasskey' WHEN 'paused' THEN 'off' WHEN 'revoked' THEN 'ended'
        ELSE CASE WHEN k.made_at IS NULL THEN 'needsKey' ELSE 'on' END END,
      (SELECT max(h.recorded_at) FROM platform.connections_history h WHERE h.connection_id = c.connection_id),
      k.made_at, u.used_at, o.ends_at,
      -- What counts: signed, and held by the role it has by now.
      north_star_internal.program_reads_told(c.tenant_id, c.environment_id, now_it.pairs), north_star_internal.program_acts_told(c.tenant_id, c.environment_id, now_it.pairs, true, now_it.does),
      north_star_internal.program_acts_told(c.tenant_id, c.environment_id, now_it.pairs, false, now_it.does),
      (SELECT 'The owner’s passkey, for ' || y.label FROM platform.connection_program_rights y
        WHERE y.connection_id = c.connection_id AND y.proof_id IS NULL),
      (north_star_internal.program_last_yes(c.connection_id)).a_day
    FROM north_star_internal.program_app_rights(company) may
    JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company)
    JOIN platform.connection_programs x USING (connection_id)
    CROSS JOIN LATERAL (SELECT coalesce(jsonb_agg(jsonb_build_array(g.permission_id, g.resource_id)), '[]') AS pairs,
           coalesce((north_star_internal.program_last_yes(c.connection_id)).fields->'does', '[]') AS does
         FROM platform.current_policy_memberships m JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = (c.tenant_id, c.environment_id, c.service_principal) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND north_star_internal.program_signed(c.tenant_id, c.service_principal) @> jsonb_build_array(jsonb_build_array(g.permission_id, g.resource_id))) now_it
    LEFT JOIN LATERAL (SELECT y.made_at FROM platform.connection_keys y WHERE y.connection_id = c.connection_id AND y.ends_at IS NULL) k ON true
    LEFT JOIN LATERAL (SELECT max(y.last_used_at) AS used_at FROM platform.connection_keys y WHERE y.connection_id = c.connection_id) u ON true
    LEFT JOIN LATERAL (SELECT max(y.ends_at) AS ends_at FROM platform.connection_keys y WHERE y.connection_id = c.connection_id AND y.ends_at > clock_timestamp()) o ON true
   WHERE may.owner OR may.manages
$$;
-- Whether this very press made its key: asked by the page when it is sent twice.
CREATE FUNCTION north_star_internal.program_key_made(company uuid, connection uuid, key uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT may.owner AND EXISTS (SELECT FROM platform.connection_keys k WHERE (k.tenant_id, k.environment_id, k.company_id, k.connection_id, k.key_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, connection, key))
    FROM north_star_internal.program_app_rights(company) may
$$;
CREATE FUNCTION north_star_internal.program_refusals_read(company uuid)
RETURNS TABLE (row_id text, name text, hour timestamptz, code text, refused bigint, last_at timestamptz, last_asked text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.connection_id || ' ' || to_char(r.hour AT TIME ZONE 'UTC', 'YYYYMMDDHH24') || ' ' || r.code, coalesce(x.name, 'Another connection'),
      r.hour, r.code, r.refused, r.last_at, r.last_asked
    FROM north_star_internal.program_app_rights(company) may
    JOIN platform.connection_refusals r ON (r.tenant_id, r.environment_id, r.company_id)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND r.hour > clock_timestamp() - interval '90 days'
    LEFT JOIN platform.connection_programs x USING (connection_id)
   WHERE may.owner
$$;
CREATE FUNCTION platform.connection_calls_list(scope_company uuid)
RETURNS TABLE (connection_id uuid, hour timestamptz, code text, refused bigint, last_at timestamptz, last_asked text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.connection_owner(scope_company);
  RETURN QUERY SELECT r.connection_id, r.hour, r.code, r.refused, r.last_at, r.last_asked FROM platform.connection_refusals r
    WHERE (r.tenant_id, r.environment_id, r.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), scope_company) AND r.hour > clock_timestamp() - interval '90 days'
    ORDER BY r.hour DESC, r.connection_id, r.code LIMIT 500; END $$;

-- ---------------------------------------------------------------------------
-- 3. The door.
-- ---------------------------------------------------------------------------
-- An address that is not there, a wrong key and one switched off answer alike. A wrong
-- key is counted for the owner and never against the program's own limit, or whoever
-- knows the address could lock it out.
CREATE FUNCTION platform.connection_call_open(address uuid, hash bytea, request bytea)
RETURNS TABLE (outcome text, pass text, wait_seconds integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; k platform.connection_keys; made text; oldest timestamptz; BEGIN
  IF session_user <> 'north_star_door' OR hash IS NULL OR request IS NULL THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM platform.connections x WHERE x.connection_id = address;
  IF NOT FOUND THEN RETURN QUERY SELECT 'refused'::text, NULL::text, NULL::integer; RETURN; END IF;
  SELECT * INTO k FROM platform.connection_keys x WHERE (x.connection_id, x.key_hash) = (c.connection_id, hash)
    AND (x.ends_at IS NULL OR x.ends_at > clock_timestamp());
  IF k.key_id IS NULL OR c.status <> 'active' THEN
    PERFORM north_star_internal.connection_refused(c, CASE WHEN k.key_id IS NULL THEN 'wrongKey' ELSE 'off' END, NULL);
    RETURN QUERY SELECT 'refused'::text, NULL::text, NULL::integer; RETURN; END IF;
  -- One after another for each company, so that two calls at once are both counted.
  PERFORM pg_advisory_xact_lock(hashtextextended('north_star.connection_calls:' || c.tenant_id || ':' || c.environment_id || ':' || c.company_id, 0));
  -- A call may run for 60 seconds after it waited 30 for its taker, so what runs is
  -- looked for further back than what counts for the minute.
  SELECT CASE
      WHEN count(*) FILTER (WHERE y.recent AND y.own) >= 120 THEN min(y.opened_at) FILTER (WHERE y.recent AND y.own)
      WHEN count(*) FILTER (WHERE y.recent) >= 600 THEN min(y.opened_at) FILTER (WHERE y.recent)
      WHEN count(*) FILTER (WHERE y.own AND y.running) >= 2 OR count(*) FILTER (WHERE y.running) >= 3
        THEN clock_timestamp() - interval '59 seconds' END INTO oldest
    FROM (SELECT x.opened_at, x.connection_id = c.connection_id AS own, x.opened_at > clock_timestamp() - interval '1 minute' AS recent,
          x.closed_at IS NULL AND coalesce(x.deadline, x.take_by) > clock_timestamp() AS running
        FROM platform.connection_calls x
       WHERE (x.tenant_id, x.environment_id, x.company_id) = (c.tenant_id, c.environment_id, c.company_id)
         AND x.opened_at > clock_timestamp() - interval '2 minutes') y;
  IF oldest IS NOT NULL THEN
    PERFORM north_star_internal.connection_refused(c, 'tooMany', NULL);
    RETURN QUERY SELECT 'tooMany'::text, NULL::text,
      greatest(1, ceil(extract(epoch FROM oldest + interval '1 minute' - clock_timestamp())))::integer; RETURN; END IF;
  made := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  UPDATE platform.connection_calls x SET connection_id = c.connection_id, call_id = gen_random_uuid(), key_id = k.key_id,
      pass_hash = sha256(convert_to(made, 'UTF8')), request_hash = request, opened_at = clock_timestamp(),
      take_by = clock_timestamp() + interval '30 seconds', taken_at = NULL, handle_hash = NULL, deadline = NULL, closed_at = NULL, asks_xid = NULL
    WHERE x.call_id = (SELECT y.call_id FROM platform.connection_calls y
      WHERE (y.tenant_id, y.environment_id, y.company_id) = (c.tenant_id, c.environment_id, c.company_id)
        AND y.opened_at < clock_timestamp() - interval '1 minute' AND coalesce(y.deadline, y.take_by) < clock_timestamp()
      ORDER BY y.opened_at LIMIT 1 FOR UPDATE SKIP LOCKED);
  IF NOT FOUND THEN
    INSERT INTO platform.connection_calls (tenant_id, environment_id, company_id, connection_id, key_id, pass_hash, request_hash, take_by)
      VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, k.key_id, sha256(convert_to(made, 'UTF8')), request,
        clock_timestamp() + interval '30 seconds'); END IF;
  UPDATE platform.connection_keys x SET last_used_at = clock_timestamp() WHERE (x.connection_id, x.key_id) = (k.connection_id, k.key_id)
    AND (x.last_used_at IS NULL OR x.last_used_at < clock_timestamp() - interval '1 minute');
  RETURN QUERY SELECT 'open'::text, made, NULL::integer; END $$;

-- What the door refuses before it asks: counted for an address that exists. It answers
-- nothing, so it tells nobody whether one does.
CREATE FUNCTION platform.connection_call_refused(address uuid, why text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; BEGIN
  IF session_user <> 'north_star_door' OR why IS NULL OR why NOT IN ('tooMany', 'tooLarge', 'origin', 'malformed') THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM platform.connections x WHERE x.connection_id = address;
  IF FOUND THEN PERFORM north_star_internal.connection_refused(c, why, NULL); END IF; END $$;

-- ---------------------------------------------------------------------------
-- 4. The process that answers.
-- ---------------------------------------------------------------------------
-- Once, for exactly this request, and in a transaction of its own: whatever is rolled
-- back later, the pass stays used. The handle is given to nobody else, ever.
CREATE FUNCTION platform.connection_pass_take(pass text, request bytea)
RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid, connection_id uuid, principal_id uuid, handle text, milliseconds integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.connection_calls; made text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); BEGIN
  IF session_user <> 'north_star_program' THEN RAISE EXCEPTION 'connection.denied' USING ERRCODE = '42501'; END IF;
  UPDATE platform.connection_calls y SET taken_at = clock_timestamp(), handle_hash = sha256(convert_to(made, 'UTF8')),
      deadline = clock_timestamp() + interval '60 seconds'
    WHERE y.pass_hash = sha256(convert_to(pass, 'UTF8')) AND y.request_hash = request
      AND y.taken_at IS NULL AND y.closed_at IS NULL AND y.take_by > clock_timestamp()
    RETURNING * INTO x;
  IF x.call_id IS NULL OR NOT north_star_internal.connection_key_live(x.connection_id, x.key_id) THEN RETURN; END IF;
  RETURN QUERY SELECT c.tenant_id, c.environment_id, c.company_id, c.connection_id, c.service_principal, made, 60000
    FROM platform.connections c WHERE c.connection_id = x.connection_id; END $$;

-- The connection whose call this handle is, now, or nothing. A write holds it, so that
-- switching off and a write happen one after the other.
CREATE FUNCTION north_star_internal.program_call(t uuid, e uuid, shown text, request text, hold boolean) RETURNS platform.connections
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.connection_calls; c platform.connections; BEGIN
  IF session_user <> 'north_star_program' OR shown IS NULL OR request !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO x FROM platform.connection_calls y WHERE y.handle_hash = sha256(convert_to(shown, 'UTF8'))
    AND (y.tenant_id, y.environment_id, y.request_hash) = (t, e, decode(request, 'hex'));
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF hold THEN PERFORM 1 FROM platform.connections y WHERE y.connection_id = x.connection_id FOR SHARE; END IF;
  IF x.closed_at IS NOT NULL OR x.deadline <= clock_timestamp()
    OR NOT north_star_internal.connection_key_live(x.connection_id, x.key_id) THEN RETURN NULL; END IF;
  SELECT * INTO c FROM platform.connections y WHERE y.connection_id = x.connection_id;
  RETURN c; END $$;
CREATE FUNCTION platform.connection_call_principal(t uuid, e uuid, shown text, request text, hold boolean) RETURNS uuid
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT (north_star_internal.program_call(t, e, shown, request, hold)).service_principal
$$;
CREATE FUNCTION platform.connection_call_close(shown text, why text, asked text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE x platform.connection_calls; c platform.connections; BEGIN
  IF session_user <> 'north_star_program' OR (why IS NOT NULL AND why NOT IN ('malformed', 'notAllowed', 'tooManyToday', 'tooManyAsks', 'failed', 'off')) THEN
    RAISE EXCEPTION 'connection.denied' USING ERRCODE = '42501'; END IF;
  UPDATE platform.connection_calls y SET closed_at = clock_timestamp()
    WHERE y.handle_hash = sha256(convert_to(shown, 'UTF8')) AND y.closed_at IS NULL RETURNING * INTO x;
  IF x.call_id IS NULL THEN RETURN false; END IF;
  IF why IS NOT NULL THEN
    SELECT * INTO c FROM platform.connections y WHERE y.connection_id = x.connection_id;
    PERFORM north_star_internal.connection_refused(c, why, asked); END IF;
  RETURN true; END $$;

-- ---------------------------------------------------------------------------
-- 5. The trail, keyed on who (as 0245). The card settlement's SERVICE rows (0117) are
-- somebody else's and pass. The principal of a connection that never had a key writes
-- as its importer (0150, channel IMPORT) as before.
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.program_row_allowed(t uuid, e uuid, executor uuid, kind text, others uuid[], via text)
RETURNS platform.connections LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE own platform.connections; calling platform.connections; BEGIN
  IF EXISTS (SELECT FROM platform.connections c WHERE c.tenant_id = t AND c.service_principal = ANY (others)) THEN
    RAISE EXCEPTION 'program.attribution' USING ERRCODE = '42501'; END IF;
  SELECT * INTO own FROM platform.connections c WHERE (c.tenant_id, c.environment_id, c.service_principal) = (t, e, executor);
  IF own.connection_id IS NULL THEN
    -- Whatever the process that answers programs is made to do, it writes as nobody else.
    IF session_user = 'north_star_program' OR platform.is_program(t, executor) THEN
      RAISE EXCEPTION 'program.attribution' USING ERRCODE = '42501'; END IF;
    RETURN NULL; END IF;
  IF kind <> 'SERVICE' OR num_nonnulls(VARIADIC others) > 0 THEN
    RAISE EXCEPTION 'program.attribution' USING ERRCODE = '42501'; END IF;
  IF via = 'IMPORT' AND session_user <> 'north_star_program'
    AND NOT EXISTS (SELECT FROM platform.connection_keys k WHERE k.connection_id = own.connection_id) THEN RETURN own; END IF;
  calling := north_star_internal.program_call(t, e, nullif(current_setting('north_star.program_call', true), ''),
    nullif(current_setting('north_star.program_request', true), ''), true);
  IF via IS DISTINCT FROM 'API' OR calling.connection_id IS DISTINCT FROM own.connection_id THEN
    RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  RETURN own; END $$;
-- How many each app did on each day of its company: for the most it may do in one, and to
-- see a day that is far above its ordinary one.
CREATE TABLE platform.connection_act_days (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  day date NOT NULL, done integer NOT NULL DEFAULT 1 CHECK (done > 0),
  PRIMARY KEY (connection_id, day),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
ALTER TABLE platform.connection_act_days ENABLE ROW LEVEL SECURITY; ALTER TABLE platform.connection_act_days FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.connection_act_days FROM PUBLIC, north_star_runtime, north_star_door, north_star_program;
-- The day it is in this company now.
CREATE FUNCTION north_star_internal.program_day(c platform.connections) RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (clock_timestamp() AT TIME ZONE coalesce((SELECT v.time_zone FROM north_star_internal.business_calendar_at(c.tenant_id, c.environment_id, c.company_id, now()) v), 'UTC'))::date
$$;
-- One act of an app: opened, written and closed in one transaction, or undone. The row
-- stays as what the app did.
CREATE TABLE platform.connection_acts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, connection_id uuid NOT NULL,
  act_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One act for a call: the hash of its handle, since the row of a call serves a later one.
  call_hash bytea NOT NULL UNIQUE,
  operation text NOT NULL, record_type text NOT NULL, record_id uuid, makes boolean NOT NULL,
  -- The app's own key, as a digest of connection, act and key.
  act_key uuid NOT NULL,
  -- What the release and the last yes let it write, while it is open; and the record
  -- before and after, until its history is written.
  line jsonb, before jsonb, after jsonb,
  release_id uuid NOT NULL, writer_xid xid8 NOT NULL DEFAULT pg_current_xact_id(),
  stands text NOT NULL DEFAULT 'open' CHECK (stands IN ('open', 'written', 'done')),
  invocation_id uuid, opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((stands = 'done') = (invocation_id IS NOT NULL)), CHECK (stands = 'open' OR record_id IS NOT NULL),
  FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections
);
CREATE INDEX connection_acts_of ON platform.connection_acts (connection_id, opened_at DESC);
CREATE INDEX connection_acts_newest ON platform.connection_acts (tenant_id, environment_id, company_id, opened_at DESC, act_id) WHERE stands = 'done';
CREATE INDEX connection_acts_made ON platform.connection_acts (record_id) WHERE makes;
-- Every page of a record of its types asks for an act by its line in the trail.
CREATE INDEX connection_acts_told ON platform.connection_acts (invocation_id) WHERE invocation_id IS NOT NULL;
CREATE INDEX connection_acts_open ON platform.connection_acts (writer_xid) WHERE stands <> 'done';
ALTER TABLE platform.connection_acts ENABLE ROW LEVEL SECURITY; ALTER TABLE platform.connection_acts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.connection_acts FROM PUBLIC, north_star_runtime, north_star_door, north_star_program;
-- The act that this very transaction opened and did not close yet.
CREATE FUNCTION north_star_internal.program_act_now() RETURNS platform.connection_acts
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT a FROM platform.connection_acts a WHERE a.writer_xid = pg_current_xact_id_if_assigned() AND a.stands <> 'done' LIMIT 1
$$;
CREATE FUNCTION north_star_internal.program_attribution_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE own platform.connections; written text; act platform.connection_acts; BEGIN
  own := north_star_internal.program_row_allowed(NEW.tenant_id, NEW.environment_id, NEW.execution_principal_id,
    NEW.execution_principal_kind, ARRAY[NEW.subject_principal_id, NEW.initiating_human_id, NEW.approving_human_id,
      NEW.delegating_principal_id, NEW.delegated_to_principal_id], NEW.channel);
  IF own.connection_id IS NULL OR NEW.channel = 'IMPORT' THEN RETURN NEW; END IF;
  written := CASE WHEN NEW.policy_inputs #>> '{legalEntityId,representation}' = 'VALUE'
    THEN NEW.policy_inputs #>> '{legalEntityId,value}' END;
  IF written IS DISTINCT FROM own.company_id::text AND written IS NOT NULL THEN
    RAISE EXCEPTION 'program.otherCompany' USING ERRCODE = '42501'; END IF;
  -- That something was done is said once, and only of the act that wrote just now (section
  -- 8), which knows its company itself.
  IF NEW.outcome = 'SUCCEEDED' THEN
    act := north_star_internal.program_act_now();
    IF act.act_id IS NULL OR act.stands <> 'written' OR act.line ? 'trail' OR NEW.action_id IS DISTINCT FROM act.operation THEN
      RAISE EXCEPTION 'program.falseHistory' USING ERRCODE = '42501'; END IF;
    UPDATE platform.connection_acts x SET line = x.line || jsonb_build_object('trail', NEW.invocation_id) WHERE x.act_id = act.act_id; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER program_attribution_guard BEFORE INSERT ON platform.trust_action_invocations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.program_attribution_guard();
CREATE FUNCTION north_star_internal.program_change_attribution_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.program_row_allowed(NEW.tenant_id, NEW.environment_id, NEW.execution_principal_id,
    NEW.execution_principal_kind, ARRAY[NEW.subject_principal_id, NEW.initiating_human_id, NEW.approving_human_id,
      NEW.delegating_principal_id, NEW.delegated_to_principal_id],
    (SELECT i.channel FROM platform.trust_action_invocations i WHERE (i.tenant_id, i.environment_id, i.invocation_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.invocation_id)));
  RETURN NEW; END $$;
CREATE TRIGGER program_change_attribution_guard BEFORE INSERT ON platform.trust_business_change_documents
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.program_change_attribution_guard();

-- Beside that row the answering login writes nothing of the platform's: no posting, no
-- yes, no approval, no right, no setting, in nobody's name. Section 7 gives it no function
-- that writes any; this is the second net, for the day somebody makes it a member of the
-- pages' login again: some two hundred functions there write as the person a setting names,
-- so it is refused at the tables, where the rights of a function do not help. Every table
-- refuses it but these three.
-- A migration that makes a table calls this at its end (program-door.test.ts says so).
CREATE FUNCTION north_star_internal.program_never_writes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  -- DOOR-2: the history of an act that is open, which the functions of section 8 write, and
  -- what the platform notes beside it.
  IF TG_OP = 'INSERT' AND TG_RELID = ANY (ARRAY['platform.trust_business_change_documents', 'platform.trust_domain_events', 'platform.trust_outbox', 'platform.semantic_operation_receipts',
      'platform.workflow_event_sources', 'platform.record_creation_batches', 'platform.record_creation_occurrences']::regclass[]) AND (north_star_internal.program_act_now()).act_id IS NOT NULL THEN
    RETURN NULL; END IF;
  -- And a question to a person, which the functions of section 9 write.
  IF TG_OP IN ('INSERT', 'UPDATE') AND TG_RELID = 'platform.workflow_proposals'::regclass AND EXISTS (SELECT FROM platform.connection_calls c
      WHERE c.handle_hash = sha256(convert_to(current_setting('north_star.program_call', true), 'UTF8')) AND c.asks_xid = pg_current_xact_id_if_assigned()) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'program.needsAPerson' USING ERRCODE = '42501'; END $$;
CREATE FUNCTION north_star_internal.program_guard_tables() RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE tab regclass; guarded integer := 0; BEGIN
  FOR tab IN SELECT c.oid FROM pg_catalog.pg_class c
      WHERE c.relnamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace) AND c.relkind IN ('r', 'p')
        AND c.oid <> ALL (ARRAY['platform.trust_action_invocations', 'platform.connection_calls', 'platform.connection_refusals', 'platform.connection_acts', 'platform.connection_act_days']::regclass[])
        AND NOT EXISTS (SELECT FROM pg_catalog.pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'program_never_writes')
      ORDER BY c.oid::regclass::text LOOP
    EXECUTE format('CREATE TRIGGER program_never_writes BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %s
      FOR EACH STATEMENT WHEN (session_user = ''north_star_program'') EXECUTE FUNCTION north_star_internal.program_never_writes()', tab);
    guarded := guarded + 1; END LOOP;
  RETURN guarded; END $$;
SELECT north_star_internal.program_guard_tables();

-- ---------------------------------------------------------------------------
-- 6. Who may run what.
-- ---------------------------------------------------------------------------
DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND (p.proname LIKE 'program\_%' OR p.proname IN ('is_program', 'connection_principal_fixed', 'connection_refused', 'connection_key_live', 'connection_kind_of_another_login',
        'connection_staff_terms', 'connection_consume', 'connection_choices', 'connection_may_turn', 'connection_owner', 'connection_row_soon', 'connection_key_put', 'connection_key_end', 'connection_key_end_all', 'connection_calls_list', 'connection_call_open', 'connection_call_refused',
        'connection_pass_take', 'connection_call_principal', 'connection_call_close')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.connection_call_open(uuid, bytea, bytea), platform.connection_call_refused(uuid, text) TO north_star_door;
GRANT EXECUTE ON FUNCTION platform.connection_pass_take(text, bytea), platform.connection_call_principal(uuid, uuid, text, text, boolean),
  platform.connection_call_close(text, text, text) TO north_star_program;
GRANT EXECUTE ON FUNCTION platform.connection_key_put(uuid, uuid, bytea, timestamptz, uuid), platform.connection_key_end(uuid, uuid, uuid),
  platform.connection_key_end_all(uuid, uuid), platform.program_app_put(uuid, uuid, text, text, text), platform.program_app_role_put(uuid, uuid, uuid, integer), platform.connection_calls_list(uuid) TO north_star_runtime;
-- The lists are read by the reading half of the same process, as every list is.
GRANT EXECUTE ON FUNCTION north_star_internal.program_app_rights(uuid), north_star_internal.program_app_roles(uuid), north_star_internal.program_kit_apps(uuid), north_star_internal.program_kit_design(uuid), north_star_internal.program_apps_read(uuid),
  north_star_internal.program_key_made(uuid, uuid, uuid), north_star_internal.program_refusals_read(uuid) TO north_star_module_runtime;

-- ---------------------------------------------------------------------------
-- 7. What the answering login may read: rights of its own, held to its live call.
-- ---------------------------------------------------------------------------
-- It is a member of nothing. The company of the call is asked once for each table in a
-- statement (an uncorrelated subquery) and comes from the row the door wrote: what a
-- transaction sets only has to agree with it, or there is no call and no row.
-- plpgsql, whose plans are kept: in sql each question would be planned again.
CREATE FUNCTION north_star_internal.program_scope()
RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid, principal_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER ROWS 1 SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; BEGIN
  c := north_star_internal.program_call(nullif(current_setting('north_star.tenant_id', true), '')::uuid,
    nullif(current_setting('north_star.environment_id', true), '')::uuid,
    nullif(current_setting('north_star.program_call', true), ''),
    nullif(current_setting('north_star.program_request', true), ''), false);
  IF c.connection_id IS NOT NULL THEN
    RETURN QUERY SELECT c.tenant_id, c.environment_id, c.company_id, c.service_principal; END IF; END $$;
-- The same for the app of the live call: the rights as the answering login may see them,
-- so that what decides in the program and what the tables show are one.
CREATE FUNCTION north_star_internal.program_signed_now() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN (SELECT north_star_internal.program_signed(s.tenant_id, s.principal_id) FROM north_star_internal.program_scope() s); END $$;
-- And what it says of the fields.
CREATE FUNCTION platform.program_fields_signed() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RETURN (SELECT (north_star_internal.program_last_yes(c.connection_id)).fields FROM north_star_internal.program_scope() s
    JOIN platform.connections c ON (c.tenant_id, c.service_principal) = (s.tenant_id, s.principal_id)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.program_scope(), north_star_internal.program_signed_now(), platform.program_fields_signed() FROM PUBLIC;
GRANT USAGE ON SCHEMA north_star_internal, north_star_module TO north_star_program;
GRANT EXECUTE ON FUNCTION north_star_internal.program_scope(), north_star_internal.program_signed_now(), platform.program_fields_signed(), platform.read_tenant_release_artifacts(uuid),
  platform.trust_json_contains_exposed_classified_value(jsonb) TO north_star_program;
-- The one reader with rights of its own that this login may run believes a setting.
DO $$ DECLARE body text := pg_catalog.pg_get_functiondef('platform.read_tenant_release_artifacts(uuid)'::regprocedure); BEGIN
  IF body !~ '\n   ORDER BY blob\.content_hash\n' THEN RAISE EXCEPTION 'program door: read_tenant_release_artifacts no longer asks what is exchanged here'; END IF;
  EXECUTE replace(body, E'\n   ORDER BY blob.content_hash\n', E'\n   WHERE session_user <> ''north_star_program'' OR EXISTS (SELECT FROM north_star_internal.program_scope())\n   ORDER BY blob.content_hash\n'); END $$;
DO $$ DECLARE tab text; BEGIN
  -- Its own rights, and which release its customer runs. Nobody else's right is shown.
  FOREACH tab IN ARRAY ARRAY['active_release_pointers', 'current_policy_epochs', 'customization_patches',
      'fresh_tenant_install_evidence', 'fresh_tenant_intermediate_release_admissions', 'release_activation_swap_receipts',
      'release_activation_verification_receipts', 'tenant_release_admissions', 'tenant_release_chunk_links',
      'tenant_release_projection_links', 'tenant_releases'] LOOP
    EXECUTE format('CREATE POLICY program_reads ON platform.%I FOR SELECT TO north_star_program USING
      ((tenant_id, environment_id) = (SELECT s.tenant_id, s.environment_id FROM north_star_internal.program_scope() s))', tab);
    EXECUTE format('GRANT SELECT ON platform.%I TO north_star_program', tab); END LOOP; END $$;
CREATE POLICY program_reads ON platform.app_package_revisions FOR SELECT TO north_star_program
  USING (tenant_id = (SELECT s.tenant_id FROM north_star_internal.program_scope() s));
CREATE POLICY program_reads ON platform.current_policy_memberships FOR SELECT TO north_star_program
  USING ((tenant_id, environment_id, principal_id) = (SELECT s.tenant_id, s.environment_id, s.principal_id FROM north_star_internal.program_scope() s));
CREATE POLICY program_reads ON platform.current_policy_roles FOR SELECT TO north_star_program USING (EXISTS (
  SELECT FROM platform.current_policy_memberships m WHERE (m.tenant_id, m.environment_id, m.role_id)
    = (current_policy_roles.tenant_id, current_policy_roles.environment_id, current_policy_roles.role_id) AND m.revoked_at IS NULL));
CREATE POLICY program_reads ON platform.current_policy_permission_grants FOR SELECT TO north_star_program USING (EXISTS (
  SELECT FROM platform.current_policy_memberships m WHERE (m.tenant_id, m.environment_id, m.role_id)
    = (current_policy_permission_grants.tenant_id, current_policy_permission_grants.environment_id, current_policy_permission_grants.role_id)
    AND m.revoked_at IS NULL)
  -- What the last yes does not name is not there, whatever the role says by now.
  AND (SELECT north_star_internal.program_signed_now()) @> jsonb_build_array(jsonb_build_array(permission_id, resource_id)));
CREATE POLICY program_reads ON platform.trust_action_invocations FOR SELECT TO north_star_program
  USING ((tenant_id, environment_id, execution_principal_id) = (SELECT s.tenant_id, s.environment_id, s.principal_id FROM north_star_internal.program_scope() s));
CREATE POLICY program_writes ON platform.trust_action_invocations FOR INSERT TO north_star_program
  WITH CHECK ((tenant_id, environment_id, execution_principal_id) = (SELECT s.tenant_id, s.environment_id, s.principal_id FROM north_star_internal.program_scope() s));
GRANT SELECT ON platform.app_package_revisions, platform.current_policy_memberships, platform.current_policy_roles,
  platform.current_policy_permission_grants TO north_star_program;
GRANT SELECT, INSERT ON platform.trust_action_invocations TO north_star_program;

-- The records. The rule of a table asks for the tick of its type as well: what the owner
-- gave this program, so that nothing else is there to be read. A type that all companies
-- share wants its own mark beside the read, in one role, as current-policy.ts has it.
CREATE FUNCTION north_star_internal.program_type(record_type text, of_all_companies boolean)
RETURNS TABLE (tenant_id uuid, environment_id uuid, company_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER ROWS 1 SET search_path = pg_catalog, pg_temp AS $$
DECLARE s record; told jsonb; BEGIN
  SELECT * INTO s FROM north_star_internal.program_scope();
  told := north_star_internal.program_signed(s.tenant_id, s.principal_id);
  IF EXISTS (SELECT FROM platform.current_policy_memberships m
       JOIN platform.current_policy_roles r ON (r.tenant_id, r.environment_id, r.role_id) = (m.tenant_id, m.environment_id, m.role_id)
       JOIN platform.current_policy_permission_grants g ON (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id, m.legal_entity_id) = (s.tenant_id, s.environment_id, s.principal_id, s.company_id)
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
        AND (g.permission_id, g.resource_id) = (replace(record_type, ':entity.', ':permission.') || '_read', record_type)
        AND told @> jsonb_build_array(jsonb_build_array(g.permission_id, g.resource_id))
        AND (NOT of_all_companies OR told @> jsonb_build_array(jsonb_build_array('northstar.programs:permission.shared_read_' || split_part(record_type, ':entity.', 2), record_type)))
        AND (NOT of_all_companies OR EXISTS (SELECT FROM platform.current_policy_permission_grants k
          WHERE (k.tenant_id, k.environment_id, k.role_id, k.permission_id, k.resource_id)
            = (m.tenant_id, m.environment_id, m.role_id, 'northstar.programs:permission.shared_read_' || split_part(record_type, ':entity.', 2), record_type) AND k.revoked_at IS NULL)))
  THEN RETURN QUERY SELECT s.tenant_id, s.environment_id, s.company_id; END IF; END $$;
-- One writer of the rule, for the builder of the tables and for the tables that stand.
-- `company` is the column that says whose record it is; none, and all companies share it.
-- Of the list of companies a program sees its own, whatever it was given.
CREATE FUNCTION north_star_internal.program_reads_table(tab regclass, record_type text, company name, is_company boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_policy p WHERE p.polrelid = tab AND p.polname = 'program_reads') THEN
    EXECUTE format('CREATE POLICY program_reads ON %s FOR SELECT TO north_star_program USING (%s = (SELECT %s FROM north_star_internal.%s s))', tab,
      CASE WHEN company IS NULL THEN '(tenant_id, environment_id)' ELSE format('(tenant_id, environment_id, %I)', company) END,
      CASE WHEN company IS NULL THEN 's.tenant_id, s.environment_id' ELSE 's.tenant_id, s.environment_id, s.company_id' END,
      CASE WHEN is_company THEN 'program_scope()' ELSE format('program_type(%L, %L)', record_type, company IS NULL) END); END IF;
  EXECUTE format('GRANT SELECT ON %s TO north_star_program', tab); END $$;
-- Tables that were made before this migration: every design a customer has, live, past or
-- refused, says of which type a table is. The locks of closed periods are nothing a
-- program reads.
CREATE FUNCTION north_star_internal.program_reads_tables() RETURNS integer
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE x record; made integer := 0; BEGIN
  FOR x IN SELECT DISTINCT ON (e->>'physicalTableName') to_regclass(format('north_star_module.%I', e->>'physicalTableName')) AS tab, e->>'entityId' AS type,
        CASE WHEN jsonb_typeof(e->'legalEntityMaster') = 'object' THEN e #>> '{recordIdentity,column}' ELSE e #>> '{legalEntity,column}' END AS company,
        coalesce(jsonb_typeof(e->'legalEntityMaster') = 'object', false) AS is_company
      FROM platform.release_artifact_blobs blob, LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') e
     WHERE blob.artifact_kind = 'projectionChunk' AND blob.content_hash IN (SELECT chunk.chunk_hash FROM platform.tenant_release_chunk_links chunk
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id, projection_instance_id)
        WHERE projection.projection_family_id = 'northstar.compiler:projection-family.storage-target')
       AND to_regclass(format('north_star_module.%I', e->>'physicalTableName')) IS NOT NULL AND coalesce(jsonb_typeof(e->'periodLock') <> 'object', true)
     ORDER BY e->>'physicalTableName' LOOP
    PERFORM north_star_internal.program_reads_table(x.tab, x.type, x.company, x.is_company);
    made := made + 1; END LOOP;
  FOR x IN SELECT p.oid::regprocedure AS fn FROM pg_catalog.pg_proc p WHERE p.pronamespace = 'north_star_module'::regnamespace
      AND p.proname IN ('nsm_unicode_case_fold_v1', 'nsm_search_key_v1') LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO north_star_program', x.fn); END LOOP;
  RETURN made; END $$;
REVOKE ALL ON FUNCTION north_star_internal.program_type(text, boolean), north_star_internal.program_reads_table(regclass, text, name, boolean),
  north_star_internal.program_reads_tables() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.program_type(text, boolean) TO north_star_program;
GRANT EXECUTE ON FUNCTION north_star_internal.program_reads_table(regclass, text, name, boolean) TO north_star_module_materializer;
-- ---------------------------------------------------------------------------
-- 8. An act that an app does alone (DOOR-2). The answering login has no right to write a
-- record or its history. The gateway works out and checks the values, as for a person;
-- these three ask everything again and write, in one transaction: one act, one record.
-- ---------------------------------------------------------------------------
-- What the stored release says of a type: its table and columns.
CREATE FUNCTION north_star_internal.program_act_target(a platform.connection_acts) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT e || jsonb_build_object('links', (SELECT coalesce(jsonb_object_agg(r #>> '{relationColumn,physicalName}', r), '{}') FROM jsonb_array_elements(p->'relations') r
        WHERE r->>'sourceEntityId' = a.record_type AND r #>> '{relationColumn,origin}' IS DISTINCT FROM 'field'),
      'above', (SELECT coalesce(jsonb_object_agg(x->>'entityId', x), '{}') FROM jsonb_array_elements(p->'entities') x
        WHERE x->>'entityId' IN (SELECT r->>'targetEntityId' FROM jsonb_array_elements(p->'relations') r WHERE r->>'sourceEntityId' = a.record_type)),
      -- The tables of lines, by the type they stand under.
      'lines', (SELECT coalesce(jsonb_object_agg(l.above, l.below), '{}') FROM (SELECT r->>'targetEntityId' AS above, jsonb_agg(jsonb_build_object('table', x->>'physicalTableName',
            'type', x->>'entityId', 'id', x #>> '{recordIdentity,column}', 'link', r #>> '{relationColumn,physicalName}')) AS below
          FROM jsonb_array_elements(p->'relations') r JOIN jsonb_array_elements(p->'entities') x ON x->>'entityId' = r->>'sourceEntityId' WHERE r->>'ownership' = 'parentScopedChild' GROUP BY 1) l))
    FROM north_star_internal.workflow_release_projection(a.tenant_id, a.environment_id, a.release_id, 'storage-target') p, LATERAL jsonb_array_elements(p->'entities') e
   WHERE e->>'entityId' = a.record_type AND e->>'storageClass' = 'dedicatedTable'
$$;
CREATE FUNCTION north_star_internal.program_act_principal(a platform.connection_acts) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.service_principal FROM platform.connections c WHERE c.connection_id = a.connection_id
$$;
-- The name of a field in a change document (`auditFieldId`).
CREATE FUNCTION north_star_internal.program_act_field(id text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN length(id) <= 120 THEN regexp_replace(id, '[^A-Za-z0-9_.-]', '.', 'g') ELSE 'field.' || encode(sha256(convert_to(id, 'UTF8')), 'hex') END
$$;
-- How an act stands for an app: `does` with its line, `asks`, or nothing at all. Harmless by
-- the design, signed, held by the role it has by now, and all read that it works with.
CREATE FUNCTION north_star_internal.program_act_line(c platform.connections, release uuid, operation text) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE o jsonb; y platform.connection_program_rights := north_star_internal.program_last_yes(c.connection_id); held text[]; parts jsonb; BEGIN
  SELECT x INTO o FROM jsonb_array_elements(north_star_internal.workflow_release_projection(c.tenant_id, c.environment_id, release, 'operation-catalog')->'operations') x
    WHERE x->>'operationId' = operation AND x->>'lifecycle' = 'active';
  SELECT array_agg(g.permission_id) INTO held FROM platform.current_policy_memberships m JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
    JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
    WHERE (m.tenant_id, m.environment_id, m.principal_id, m.legal_entity_id) = (c.tenant_id, c.environment_id, c.service_principal, c.company_id)
      AND m.revoked_at IS NULL AND g.revoked_at IS NULL AND r.revoked_at IS NULL AND EXISTS (SELECT FROM jsonb_array_elements(y.grants) s WHERE s->>0 = g.permission_id);
  IF o IS NULL OR held IS NULL THEN RETURN NULL; END IF;
  IF o ? 'alone' AND o->>'permissionId' = ANY (held) AND NOT EXISTS (SELECT FROM jsonb_array_elements(o #> '{alone,reads}') x
      WHERE NOT EXISTS (SELECT FROM north_star_internal.program_type(x->>'entityId', (x->>'shared')::boolean))) THEN
    SELECT coalesce(jsonb_agg(p), '[]') INTO parts FROM jsonb_array_elements_text((o #> '{alone,fields}') || (o #> '{alone,links}')) p WHERE y.fields->'does' ? (operation || ' ' || p)
      -- Nor one that the company hides from its role.
      AND NOT y.fields->'hidden' ? p;
    RETURN o->'alone' || jsonb_build_object('stand', 'does', 'may', parts); END IF;
  RETURN CASE WHEN o->>'permissionId' = ANY (held) OR 'northstar.programs:permission.ask_' || split_part(o->>'permissionId', ':permission.', 2) = ANY (held) THEN '{"stand": "asks"}'::jsonb END; END $$;
CREATE FUNCTION platform.program_act_stand(operation text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.program_act_line(c, p.release_id, operation) FROM north_star_internal.program_scope() s JOIN platform.connections c
      ON (c.tenant_id, c.environment_id, c.company_id, c.service_principal) = (s.tenant_id, s.environment_id, s.company_id, s.principal_id)
    JOIN platform.active_release_pointers p ON (p.tenant_id, p.environment_id) = (s.tenant_id, s.environment_id)
$$;
-- Opens an act of the app that is calling. It takes the place of the fence that every write
-- holds (0111): false, and nothing opened, where the design moved meanwhile.
CREATE FUNCTION platform.program_act_open(operation text, act_key uuid, pointer uuid, release uuid, at_fence bigint) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; own jsonb; today integer; BEGIN
  c := north_star_internal.program_call(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
    nullif(current_setting('north_star.program_call', true), ''), nullif(current_setting('north_star.program_request', true), ''), true);
  IF c.connection_id IS NULL THEN RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  PERFORM 1 FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.pointer_id, p.release_id, p.fence)
    = (c.tenant_id, c.environment_id, pointer, release, at_fence) FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  own := north_star_internal.program_act_line(c, release, operation);
  IF own->>'stand' IS DISTINCT FROM 'does' THEN RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF;
  -- Counted under the lock of the day's row, so two at once never pass the number together;
  -- an act that is undone is not counted.
  INSERT INTO platform.connection_act_days AS d (tenant_id, environment_id, company_id, connection_id, day) VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, north_star_internal.program_day(c))
    ON CONFLICT (connection_id, day) DO UPDATE SET done = d.done + 1 RETURNING d.done INTO today;
  IF today > (north_star_internal.program_last_yes(c.connection_id)).a_day THEN RAISE EXCEPTION 'program.tooManyToday' USING ERRCODE = '54000'; END IF;
  INSERT INTO platform.connection_acts AS x (tenant_id, environment_id, company_id, connection_id, call_hash, operation, record_type, makes, act_key, line, release_id)
    VALUES (c.tenant_id, c.environment_id, c.company_id, c.connection_id, sha256(convert_to(current_setting('north_star.program_call'), 'UTF8')), operation, own->>'entityId', (own->>'makes')::boolean, act_key, own, release);
  RETURN true; END $$;
-- The next number of a series of ours (`nextNumberNow`), for the act that is open: over
-- every record there, also those that an app does not see. Nobody says another one.
CREATE FUNCTION platform.program_act_number(field text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.connection_acts := north_star_internal.program_act_now(); target jsonb; n jsonb; col text; written text; stage text; found numeric; before numeric; said text; BEGIN
  IF a.act_id IS NULL OR a.stands <> 'open' OR session_user <> 'north_star_program' OR NOT coalesce(a.line->'numbers' ? field, false) THEN
    RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  SELECT x INTO STRICT n FROM jsonb_array_elements(north_star_internal.workflow_release_projection(a.tenant_id, a.environment_id, a.release_id, 'operation-catalog')->'operations') o,
    LATERAL jsonb_array_elements(o #> '{inputContract,assignedFields}') x WHERE o->>'operationId' = a.operation AND x->>'fieldId' = field;
  target := north_star_internal.program_act_target(a);
  SELECT x->>'physicalName' INTO STRICT col FROM jsonb_array_elements(target->'columns') x WHERE x->>'canonicalFieldId' = field;
  -- The lock of the series, as every writer takes it (`lockSeries`).
  PERFORM pg_advisory_xact_lock(hashtextextended(a.tenant_id || ':' || a.environment_id || ':' || (n->>'sequenceId'), 0));
  -- As somebody may have typed it: in either case, with white space around it.
  written := '^[[:space:]\u00a0\u2007\u202f\u200b\ufeff]*' || replace(replace(n->>'prefix', 'S', '[Ss\u017f]'), 'K', '[Kk\u212a]') || '-([0-9]+)[[:space:]\u00a0\u2007\u202f\u200b\ufeff]*$';
  EXECUTE format('SELECT max((regexp_match(r.%1$I, $1, ''i''))[1]::numeric) FROM north_star_module.%2$I r WHERE (r.tenant_id, r.environment_id) = ($2, $3) AND ($4 IS NULL OR r.%3$I = $4)',
      col, target->>'physicalTableName', target #>> '{legalEntity,column}') INTO found
    USING written, a.tenant_id, a.environment_id, CASE WHEN n->>'scope' = 'legalEntity' THEN a.company_id END;
  -- And what an action wrote over with other letters, which no record shows any more.
  SELECT x->>'canonicalFieldId' INTO stage FROM jsonb_array_elements(target->'columns') x WHERE x->>'canonicalFieldId' LIKE '%:derived\_state\_field.%' LIMIT 1;
  IF n ? 'scope' AND stage IS NOT NULL THEN
    EXECUTE format('SELECT max((regexp_match(v.said, $1, ''i''))[1]::numeric) FROM north_star_module.%2$I r
        JOIN platform.trust_business_change_documents d ON (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (r.tenant_id, r.environment_id, $5, r.%4$I::text) AND d.invocation_outcome = ''SUCCEEDED''
        CROSS JOIN LATERAL jsonb_array_elements(d.changes) c CROSS JOIN LATERAL (VALUES (c #>> ''{oldState,value}''), (c #>> ''{newState,value}'')) v(said)
       WHERE (r.tenant_id, r.environment_id) = ($2, $3) AND ($4 IS NULL OR r.%3$I = $4) AND r.%1$I ~ ''^[A-Z][A-Z0-9]*-[0-9]+$'' AND NOT starts_with(r.%1$I, $6)
         AND c->>''fieldId'' = $7 AND EXISTS (SELECT FROM jsonb_array_elements(d.changes) m WHERE m->>''fieldId'' = $8)', col, target->>'physicalTableName',
        target #>> '{legalEntity,column}', target #>> '{recordIdentity,column}') INTO before
      USING written, a.tenant_id, a.environment_id, CASE WHEN n->>'scope' = 'legalEntity' THEN a.company_id END, a.record_type, (n->>'prefix') || '-', north_star_internal.program_act_field(field), north_star_internal.program_act_field(stage); END IF;
  said := greatest(found + 1, before + 1, (n->>'start')::numeric)::text;
  UPDATE platform.connection_acts x SET line = jsonb_set(x.line, '{given}', coalesce(x.line->'given', '{}') || jsonb_build_object(field,
    (n->>'prefix') || '-' || lpad(said, greatest(length(said), (n->>'minimumDigits')::integer), '0'))) WHERE x.act_id = a.act_id;
  RETURN said; END $$;
-- Whether anybody but this app wrote a line of a record.
CREATE FUNCTION north_star_internal.program_act_lines_theirs(target jsonb, t uuid, e uuid, above text, record uuid, own uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE asks text; theirs boolean; BEGIN
  FOR asks IN SELECT format('SELECT EXISTS (SELECT FROM north_star_module.%I r JOIN platform.trust_business_change_documents d ON (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (r.tenant_id, r.environment_id, %L, r.%I::text)
        WHERE (r.tenant_id, r.environment_id, r.%I) = ($1, $2, $3) AND d.execution_principal_id <> $4)', x->>'table', x->>'type', x->>'id', x->>'link') FROM jsonb_array_elements(target #> ARRAY['lines', above]) x LOOP
    EXECUTE asks INTO theirs USING t, e, record, own;
    IF theirs THEN RETURN true; END IF; END LOOP;
  RETURN false; END $$;
-- Writes the one record: a new one, or this one at the revision that the app read. It takes
-- the fields by their IDs, never a table, a column or a company. False:
-- it is not there, or somebody was faster.
CREATE FUNCTION platform.program_act_write(record uuid, expected bigint, given jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.connection_acts := north_star_internal.program_act_now(); target jsonb; tab text; co text; k text; v text; col jsonb; id text; names text[] := '{}'; takes text[] := '{}';
  wrote jsonb := '{}'; one jsonb; up jsonb; link jsonb; stands_in text; makes boolean; BEGIN
  IF a.act_id IS NULL OR a.stands <> 'open' OR session_user <> 'north_star_program' THEN RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  makes := (a.line->>'makes')::boolean; target := north_star_internal.program_act_target(a);
  tab := format('north_star_module.%I', target->>'physicalTableName'); co := target #>> '{legalEntity,column}';
  IF makes IS DISTINCT FROM (expected IS NULL) OR co IS NULL THEN RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE = '42501'; END IF;
  FOR id, v IN SELECT * FROM jsonb_each_text(given) LOOP
    SELECT x INTO col FROM jsonb_array_elements(target->'columns') x WHERE x->>'canonicalFieldId' = id;
    k := coalesce(col->>'physicalName', (SELECT x.key FROM jsonb_each(target->'links') x WHERE x.value->>'relationId' = id));
    -- Only what the yes and the design name; and in a new record what the platform fills.
    IF k IS NULL OR (a.line->'may' ? id OR (makes AND (a.line->'fills' ? id OR a.line->'given'->>id = v
        OR (id = a.line #>> '{while,stateFieldId}' AND v = a.line #>> '{while,stateId}')))) IS NOT TRUE THEN RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE = '42501', DETAIL = id; END IF;
    names := names || quote_ident(k); takes := takes || format('($1->>%L)::%s', id, coalesce(col->>'postgresqlType', 'uuid')); wrote := wrote || jsonb_build_object(k, id); END LOOP;
  IF makes THEN
    IF EXISTS (SELECT FROM jsonb_array_elements_text(a.line->'numbers') n WHERE NOT coalesce(a.line->'given' ? n, false)) THEN
      RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE = '42501'; END IF;
    EXECUTE format('INSERT INTO %s (tenant_id, environment_id, %I, %I%s) SELECT $2, $3, $4, $5%s', tab, target #>> '{recordIdentity,column}', co,
        (SELECT string_agg(', ' || n, '' ORDER BY o) FROM unnest(names) WITH ORDINALITY x(n, o)), (SELECT string_agg(', ' || n, '' ORDER BY o) FROM unnest(takes) WITH ORDINALITY x(n, o)))
      USING given, a.tenant_id, a.environment_id, record, a.company_id;
  ELSE
    EXECUTE format('SELECT to_jsonb(r) FROM %s r WHERE (r.tenant_id, r.environment_id, r.%I, r.%I) = ($1, $2, $3, $4) AND r.%I IS NULL FOR NO KEY UPDATE', tab,
        target #>> '{recordIdentity,column}', co, target #>> '{archive,archivedAtColumn}') INTO one USING a.tenant_id, a.environment_id, record, a.company_id;
    IF one IS NULL OR (one->>(target #>> '{optimisticRevision,column}'))::bigint <> expected THEN RETURN false; END IF;
    IF cardinality(names) = 0 THEN RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE = '42501'; END IF;
    EXECUTE format('UPDATE %s r SET %s, %I = r.%I + 1 WHERE (r.tenant_id, r.environment_id, r.%I, r.%I) = ($2, $3, $4, $5)', tab,
        (SELECT string_agg(n || ' = ' || t, ', ') FROM unnest(names, takes) x(n, t)), target #>> '{optimisticRevision,column}', target #>> '{optimisticRevision,column}',
        target #>> '{recordIdentity,column}', co) USING given, a.tenant_id, a.environment_id, record, a.company_id; END IF;
  EXECUTE format('SELECT to_jsonb(r) FROM %s r WHERE (r.tenant_id, r.environment_id, r.%I) = ($1, $2, $3)', tab, target #>> '{recordIdentity,column}') INTO up USING a.tenant_id, a.environment_id, record;
  -- In its first stage, before and after, and so is the record above it, which is held.
  IF a.line ? 'while' THEN
    k := (SELECT x->>'physicalName' FROM jsonb_array_elements(target->'columns') x WHERE x->>'canonicalFieldId' = a.line #>> '{while,stateFieldId}');
    k := coalesce(k, (SELECT x->>'physicalName' FROM jsonb_array_elements(target->'derivedStateFields') x WHERE x->>'fieldId' = a.line #>> '{while,stateFieldId}'));
    IF k IS NULL OR up->>k IS DISTINCT FROM a.line #>> '{while,stateId}' OR (NOT makes AND one->>k IS DISTINCT FROM a.line #>> '{while,stateId}') THEN
      RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF; END IF;
  FOR link IN SELECT * FROM jsonb_array_elements(coalesce(a.line->'parents', '[]')) LOOP
    SELECT x.key, x.value INTO k, col FROM jsonb_each(target->'links') x WHERE x.value->>'relationId' = link->>'relationId';
    col := target #> ARRAY['above', col->>'targetEntityId'];
    v := (SELECT x->>'physicalName' FROM jsonb_array_elements(col->'columns') x WHERE x->>'canonicalFieldId' = link->>'stateFieldId');
    v := coalesce(v, (SELECT x->>'physicalName' FROM jsonb_array_elements(col->'derivedStateFields') x WHERE x->>'fieldId' = link->>'stateFieldId'));
    IF col IS NULL OR v IS NULL THEN RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF;
    EXECUTE format('SELECT r.%I::text FROM north_star_module.%I r WHERE (r.tenant_id, r.environment_id, r.%I, r.%I) = ($1, $2, $3, $4) FOR SHARE', v, col->>'physicalTableName',
        col #>> '{legalEntity,column}', col #>> '{recordIdentity,column}') INTO stands_in USING a.tenant_id, a.environment_id, a.company_id, (up->>k)::uuid;
    IF stands_in IS DISTINCT FROM link->>'stateId' THEN RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF;
    -- A new line only under a record that this app made, and that nobody else changed since,
    -- nor a line of it. Whoever changes one now waits for the lock of this record.
    IF a.line ? 'onlyOwn' THEN
      IF NOT EXISTS (SELECT FROM platform.connection_acts x WHERE x.connection_id = a.connection_id AND x.makes AND x.stands = 'done' AND (x.record_type, x.record_id) = (col->>'entityId', (up->>k)::uuid))
        OR EXISTS (SELECT FROM platform.trust_business_change_documents d WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (a.tenant_id, a.environment_id, col->>'entityId', up->>k)
          AND d.execution_principal_id <> north_star_internal.program_act_principal(a)) THEN RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF;
      IF north_star_internal.program_act_lines_theirs(target, a.tenant_id, a.environment_id, col->>'entityId', (up->>k)::uuid, north_star_internal.program_act_principal(a)) THEN
        RAISE EXCEPTION 'program.asks' USING ERRCODE = '42501'; END IF; END IF; END LOOP;
  -- A record that was joined with another one is not named any more.
  IF EXISTS (SELECT FROM platform.trust_business_change_documents d WHERE d.tenant_id = a.tenant_id AND d.environment_id = a.environment_id AND d.changes @> '[{"fieldId":"mergedInto"}]'
      AND d.record_id IN (SELECT x.value FROM jsonb_each_text(given) x)) THEN RAISE EXCEPTION 'program.namesAJoinedRecord' USING ERRCODE = '23514'; END IF;
  IF makes THEN PERFORM set_config('north_star.creation_action', a.operation, true); PERFORM north_star_internal.record_creations(target->>'physicalTableName', target #>> '{recordIdentity,column}', a.record_type, a.company_id, ARRAY[record]); END IF;
  UPDATE platform.connection_acts x SET stands = 'written', record_id = record, before = one, after = up, line = x.line || jsonb_build_object('wrote', wrote) WHERE x.act_id = a.act_id;
  RETURN true; END $$;
-- Writes the history of the act and ends it. What the gateway says was changed is compared
-- with the record itself: every value, and that none is left out.
CREATE FUNCTION platform.program_act_close(history jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.connection_acts := north_star_internal.program_act_now(); i platform.trust_action_invocations; target jsonb; x record; said jsonb; same boolean; BEGIN
  IF a.act_id IS NULL OR a.stands <> 'written' OR session_user <> 'north_star_program' THEN RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  SELECT * INTO i FROM platform.trust_action_invocations t WHERE (t.tenant_id, t.environment_id, t.invocation_id) = (a.tenant_id, a.environment_id, (history->>'invocationId')::uuid);
  IF i.outcome IS DISTINCT FROM 'SUCCEEDED' OR i.action_id IS DISTINCT FROM a.operation OR i.release_id IS DISTINCT FROM a.release_id
    OR i.execution_principal_id IS DISTINCT FROM north_star_internal.program_act_principal(a)
    OR a.line->>'trail' IS DISTINCT FROM history->>'invocationId' OR (history->>'recordId')::uuid IS DISTINCT FROM a.record_id OR (history->>'key')::uuid IS DISTINCT FROM a.act_key THEN RAISE EXCEPTION 'program.falseHistory' USING ERRCODE = '42501'; END IF;
  target := north_star_internal.program_act_target(a);
  -- Each line once, and of a field that the record has: no other fact is told of it.
  IF EXISTS (SELECT FROM jsonb_array_elements(history->'changes') c GROUP BY c->>'fieldId' HAVING count(*) > 1) OR EXISTS (SELECT FROM jsonb_array_elements(history->'changes') c
      WHERE NOT (a.before IS NULL AND (c->>'fieldId', c #>> '{newState,value}') IN (('recordLifecycle', 'created'), ('legalEntityId', a.company_id::text)))
        AND c->>'fieldId' NOT IN (SELECT north_star_internal.program_act_field(f->>'canonicalFieldId') FROM jsonb_array_elements(target->'columns') f
          UNION ALL SELECT north_star_internal.program_act_field(l.value->>'relationId') FROM jsonb_each(target->'links') l))
    -- A new record had nothing before.
    OR (a.before IS NULL AND EXISTS (SELECT FROM jsonb_array_elements(history->'changes') c WHERE c->'oldState' IS DISTINCT FROM '{"state": "ABSENT"}')) THEN RAISE EXCEPTION 'program.falseHistory' USING ERRCODE = '42501'; END IF;
  FOR x IN SELECT c->>'physicalName' AS col, north_star_internal.program_act_field(c->>'canonicalFieldId') AS id, c->>'postgresqlType' AS kind FROM jsonb_array_elements(target->'columns') c
      UNION ALL SELECT l.key, north_star_internal.program_act_field(l.value->>'relationId'), 'uuid' FROM jsonb_each(target->'links') l LOOP
    SELECT c INTO said FROM jsonb_array_elements(history->'changes') c WHERE c->>'fieldId' = x.id;
    -- What a new record has by itself (its first stage) is nobody's change.
    IF said IS NULL THEN same := CASE WHEN a.before IS NULL THEN NOT a.line->'wrote' ? x.col ELSE a.after->x.col IS NOT DISTINCT FROM a.before->x.col END;
    ELSE EXECUTE format('SELECT ($1::text)::%1$s IS NOT DISTINCT FROM ($2::text)::%1$s AND ($3 OR ($4::text)::%1$s IS NOT DISTINCT FROM ($5::text)::%1$s)', x.kind) INTO same
      USING said #>> '{newState,value}', a.after->>x.col, a.before IS NULL, said #>> '{oldState,value}', a.before->>x.col; END IF;
    IF NOT coalesce(same, false) THEN RAISE EXCEPTION 'program.falseHistory' USING ERRCODE = '42501', DETAIL = x.id; END IF; END LOOP;
  INSERT INTO platform.trust_business_change_documents (tenant_id, environment_id, change_document_id, document_version, invocation_id, invocation_outcome, request_id, action_id, correlation_id, release_id,
      release_content_hash, record_type, record_id, revision, changes, execution_principal_kind, execution_principal_id, domain_event_id, outbox_id, recorded_at)
    VALUES (a.tenant_id, a.environment_id, i.change_document_id, history->>'documentVersion', i.invocation_id, 'SUCCEEDED', i.request_id, a.operation, i.correlation_id, a.release_id,
      i.release_content_hash, a.record_type, a.record_id::text, (a.after->>(target #>> '{optimisticRevision,column}'))::bigint, history->'changes', i.execution_principal_kind, i.execution_principal_id,
      i.domain_event_id, i.outbox_id, clock_timestamp());
  -- The event is the one that the catalogue gives this act: workflows start by it.
  INSERT INTO platform.trust_domain_events (tenant_id, environment_id, domain_event_id, domain_event_version, invocation_id, invocation_outcome, change_document_id, request_id, action_id, correlation_id,
      release_id, release_content_hash, event_type, event_schema_version, payload, outbox_id, occurred_at)
    VALUES (a.tenant_id, a.environment_id, i.domain_event_id, history->>'eventVersion', i.invocation_id, 'SUCCEEDED', i.change_document_id, i.request_id, a.operation, i.correlation_id,
      a.release_id, i.release_content_hash, replace(a.operation, ':operation.', ':event.'), history->>'eventSchema',
      jsonb_build_object('operationId', jsonb_build_object('classification', 'INTERNAL', 'representation', 'VALUE', 'value', a.operation),
        'requestKind', jsonb_build_object('classification', 'INTERNAL', 'representation', 'VALUE', 'value', 'generic-o0')), i.outbox_id, clock_timestamp());
  INSERT INTO platform.trust_outbox (tenant_id, environment_id, outbox_id, outbox_version, invocation_id, invocation_outcome, change_document_id, domain_event_id, request_id, action_id, correlation_id,
      release_id, release_content_hash, event_type, event_schema_version, deduplication_key, recorded_at)
    VALUES (a.tenant_id, a.environment_id, i.outbox_id, history->>'outboxVersion', i.invocation_id, 'SUCCEEDED', i.change_document_id, i.domain_event_id, i.request_id, a.operation, i.correlation_id,
      a.release_id, i.release_content_hash, replace(a.operation, ':operation.', ':event.'), history->>'eventSchema', a.connection_id || ':' || a.act_id, clock_timestamp());
  INSERT INTO platform.semantic_operation_receipts (tenant_id, environment_id, principal_id, release_id, release_content_hash, action_id, idempotency_key, input_digest, mutation_result, invocation_id,
      correlation_id, change_document_id, domain_event_id, outbox_id, recorded_at)
    VALUES (a.tenant_id, a.environment_id, i.execution_principal_id, a.release_id, i.release_content_hash, a.operation, a.act_key, history->>'inputDigest', history->'result', i.invocation_id,
      i.correlation_id, i.change_document_id, i.domain_event_id, i.outbox_id, i.recorded_at);
  UPDATE platform.connection_acts z SET stands = 'done', invocation_id = i.invocation_id, line = NULL, before = NULL, after = NULL WHERE z.act_id = a.act_id;
  -- What the pages ask before a commit with nobody there (0255): its trail row says SUCCEEDED.
  PERFORM set_config('north_star.standing_recorded', 'yes', true); END $$;
-- An act that is not whole at the commit, or whose app was turned off or lost its key
-- meanwhile, leaves nothing.
CREATE FUNCTION north_star_internal.program_act_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.connection_acts a JOIN platform.connection_calls c ON c.handle_hash = a.call_hash WHERE a.act_id = NEW.act_id AND a.stands = 'done'
      AND c.closed_at IS NULL AND north_star_internal.connection_key_live(c.connection_id, c.key_id)) THEN RAISE EXCEPTION 'program.actNotWhole' USING ERRCODE = '42501'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER program_act_whole AFTER INSERT ON platform.connection_acts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.program_act_whole();
-- Which day a moment is in the company of the act, for the price of that day.
CREATE FUNCTION platform.program_act_days(company uuid, entered timestamptz, offsets integer[]) RETURNS TABLE (day_offset integer, day date, starts_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.* FROM north_star_internal.program_act_now() a CROSS JOIN LATERAL north_star_internal.module_civil_days(a.company_id, entered, offsets) d WHERE a.company_id = company
$$;
-- The first answer to a key of this app, and of no other.
CREATE FUNCTION platform.program_act_answer(act text, act_key uuid) RETURNS TABLE (principal_id uuid, input_digest text, mutation_result jsonb, invocation_id uuid, correlation_id uuid,
  change_document_id uuid, domain_event_id uuid, outbox_id uuid, recorded_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.principal_id, r.input_digest, r.mutation_result, r.invocation_id, r.correlation_id, r.change_document_id, r.domain_event_id, r.outbox_id, r.recorded_at
    FROM north_star_internal.program_scope() s JOIN platform.semantic_operation_receipts r ON (r.tenant_id, r.environment_id, r.principal_id) = (s.tenant_id, s.environment_id, s.principal_id)
   WHERE (r.action_id, r.idempotency_key) = (act, act_key)
$$;
-- Apps that do far more today than on their ordinary day (the middle one of the days on which
-- they did something, of four weeks): more than five times as many, and more than 50.
CREATE FUNCTION north_star_internal.program_unusual_read(company uuid) RETURNS TABLE (connection_id uuid, revision bigint, name text, today integer, ordinary integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT c.connection_id, c.revision, x.name, d.done, coalesce(o.ordinary, 0)
    FROM north_star_internal.program_app_rights(company) may
    JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND c.status = 'active'
    JOIN platform.connection_programs x USING (connection_id)
    JOIN platform.connection_act_days d ON d.connection_id = c.connection_id AND d.day = north_star_internal.program_day(c)
    CROSS JOIN LATERAL (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY y.done) AS ordinary FROM platform.connection_act_days y
        WHERE y.connection_id = c.connection_id AND y.day < d.day AND y.day >= d.day - 28) o
   WHERE (may.owner OR may.manages) AND d.done > greatest(50, 5 * coalesce(o.ordinary, 0))
$$;
-- What each app did, for the owner: the act, its record and what was changed,
-- also after the app ended. The newest first and no more than `most`, since a moment that
-- is at most 90 days back: cut here, before a history is read.
CREATE FUNCTION north_star_internal.program_did_read(company uuid, only_these uuid[], since timestamptz, most integer) RETURNS TABLE (act_id uuid, connection_id uuid, name text, done_at timestamptz, operation text, makes boolean,
  record_type text, record_id text, revision bigint, changes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.act_id, a.connection_id, x.name, a.opened_at, a.operation, a.makes, a.record_type, a.record_id::text, d.revision, d.changes
    FROM north_star_internal.program_app_rights(company) may
    CROSS JOIN LATERAL (SELECT * FROM platform.connection_acts y
        WHERE (y.tenant_id, y.environment_id, y.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company) AND y.stands = 'done'
          AND (only_these IS NULL OR y.act_id = ANY (only_these)) AND y.opened_at >= greatest(since, clock_timestamp() - interval '90 days')
        ORDER BY y.opened_at DESC, y.act_id LIMIT most) a
    JOIN platform.connection_programs x USING (connection_id)
    JOIN platform.trust_business_change_documents d ON (d.tenant_id, d.environment_id, d.invocation_id) = (a.tenant_id, a.environment_id, a.invocation_id)
   WHERE may.owner ORDER BY a.opened_at DESC, a.act_id
$$;
-- The word on a record that no person looked at since an app wrote it: who made it, or
-- changed it last. Nothing once somebody else changed it or moved it on. Whoever adds a line
-- to it did not check it, so the word stays; but it is not the app's alone any more
-- (`untouched`), and Undo leaves it.
CREATE FUNCTION north_star_internal.program_unchecked(entity text, record uuid) RETURNS TABLE (name text, made boolean, untouched boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); last platform.connection_acts; own uuid; BEGIN
  SELECT a.* INTO last FROM (SELECT d.invocation_id FROM platform.trust_business_change_documents d WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, entity, record::text)
      ORDER BY d.revision DESC, d.recorded_at DESC LIMIT 1) newest JOIN platform.connection_acts a ON (a.tenant_id, a.environment_id, a.invocation_id) = (t, e, newest.invocation_id);
  IF NOT FOUND THEN RETURN; END IF;
  own := north_star_internal.program_act_principal(last);
  -- Its lines, by the design that runs now.
  SELECT p.release_id INTO last.release_id FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
  RETURN QUERY SELECT x.name, last.makes OR (EXISTS (SELECT FROM platform.connection_acts f WHERE f.connection_id = last.connection_id AND f.makes AND f.record_id = record AND f.stands = 'done')
      AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents d WHERE (d.tenant_id, d.environment_id, d.record_type, d.record_id) = (t, e, entity, record::text) AND d.execution_principal_id <> own)),
      NOT north_star_internal.program_act_lines_theirs(north_star_internal.program_act_target(last), t, e, entity, record, own)
    FROM platform.connection_programs x WHERE x.connection_id = last.connection_id; END $$;
DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace) AND p.proname ~ '^program_(act|day$|did|unusual|unchecked)' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.program_act_open(text, uuid, uuid, uuid, bigint), platform.program_act_write(uuid, bigint, jsonb), platform.program_act_close(jsonb),
  platform.program_act_number(text), platform.program_act_stand(text), platform.program_act_answer(text, uuid),
  platform.program_act_days(uuid, timestamptz, integer[]) TO north_star_program;
-- Whose customer the call is, as its own transaction says: the reads of the writer ask it.
GRANT EXECUTE ON FUNCTION north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id() TO north_star_program;
GRANT EXECUTE ON FUNCTION north_star_internal.program_unusual_read(uuid), north_star_internal.program_did_read(uuid, uuid[], timestamptz, integer), north_star_internal.program_unchecked(text, uuid) TO north_star_module_runtime;

-- ---------------------------------------------------------------------------
-- 9. What an app asks a person for (DOOR-2). It stands where workflows ask, in
-- platform.workflow_proposals. The app hands in the act and the values it would like; the
-- review is worked out by the pages when a person opens it, and the yes is that person's own
-- press, by their own right. Lock order: release, epoch, connection, question.
-- ---------------------------------------------------------------------------
-- `asked_by` is an open kind (0423): this is the third, and the one CHECK says for each
-- which columns it has. What of the older two it says is as 0423 has it.
ALTER TABLE platform.workflow_proposals
  ADD COLUMN connection_id uuid,
  -- With which of the keys of the app it was put in.
  ADD COLUMN asked_with uuid,
  -- The app's own key for it, and for taking it back, as digests.
  ADD COLUMN ask_key uuid, ADD COLUMN taken_back_key uuid,
  -- The values and links it would like, as it sent them; its own words, which nothing goes by.
  ADD COLUMN app_input jsonb CHECK (jsonb_typeof(app_input) = 'object' AND octet_length(app_input::text) <= 262144),
  ADD COLUMN app_says text CHECK (length(app_says) BETWEEN 1 AND 300),
  -- The records it named, each at the revision it read.
  ADD COLUMN app_seen jsonb CHECK (jsonb_typeof(app_seen) = 'array'),
  ADD COLUMN contract_digest text CHECK (contract_digest ~ '^[0-9a-f]{64}$'),
  ADD FOREIGN KEY (tenant_id, environment_id, company_id, connection_id) REFERENCES platform.connections,
  ADD FOREIGN KEY (connection_id, asked_with) REFERENCES platform.connection_keys (connection_id, key_id),
  DROP CONSTRAINT workflow_proposals_reason_check, DROP CONSTRAINT workflow_proposals_asker_check,
  ADD CONSTRAINT workflow_proposals_reason_check CHECK (reason IN ('run-ended', 'run-stopped', 'run-failed', 'run-suspended', 'no-reply', 'left',
    'app-off', 'key-ended', 'right-lost', 'contract-changed', 'too-old')),
  -- What comes out as unknown would pass a CHECK, so every kind names its own.
  ADD CONSTRAINT workflow_proposals_asker_check CHECK (CASE asked_by
    WHEN 'workflow' THEN run_id IS NOT NULL AND cursor IS NOT NULL AND workflow_id IS NOT NULL AND act IS NOT NULL
      AND record_type IS NOT NULL AND record_id IS NOT NULL AND plan IS NOT NULL AND plan_digest IS NOT NULL AND fence IS NOT NULL
      AND num_nonnulls(agent_run_id, asked_of, ask_body, until_at, answer) = 0
      AND num_nonnulls(connection_id, asked_with, ask_key, taken_back_key, app_input, app_says, app_seen, contract_digest) = 0
      AND status IS DISTINCT FROM 'answered' AND (reason IS NULL OR reason LIKE 'run-%')
    WHEN 'agent' THEN agent_run_id IS NOT NULL AND asked_of IS NOT NULL AND ask_body IS NOT NULL AND until_at IS NOT NULL
      AND num_nonnulls(run_id, cursor, workflow_id, act, plan, plan_digest, fence, note, made_type, made_id, change_document_id, taken_xid, taken_seen) = 0
      AND num_nonnulls(connection_id, asked_with, ask_key, taken_back_key, app_input, app_says, app_seen, contract_digest) = 0
      AND status IN ('open', 'withdrawn', 'lapsed', 'answered') AND (reason IS NULL OR reason LIKE 'run-%' OR reason IN ('no-reply', 'left'))
      -- Only the one who was asked ever answered it.
      AND (status = 'answered') = (answer IS NOT NULL)
      AND (answer IS NULL OR (answered_at IS NOT NULL AND answered_by IS NOT NULL AND answered_by = asked_of))
    WHEN 'app' THEN num_nonnulls(connection_id, asked_with, ask_key, app_input, app_seen, contract_digest, until_at, act, record_type) = 9
      AND num_nonnulls(run_id, cursor, workflow_id, plan, plan_digest, fence, agent_run_id, asked_of, ask_body, answer) = 0
      AND status IS DISTINCT FROM 'answered'
      AND (record_id IS NULL OR jsonb_array_length(app_seen) > 0)
      AND (reason IS NULL OR reason IN ('app-off', 'key-ended', 'right-lost', 'contract-changed', 'too-old'))
    ELSE false END);
CREATE UNIQUE INDEX workflow_proposals_ask_key ON platform.workflow_proposals (connection_id, ask_key) WHERE connection_id IS NOT NULL;
CREATE UNIQUE INDEX workflow_proposals_taken_back_key ON platform.workflow_proposals (connection_id, taken_back_key) WHERE taken_back_key IS NOT NULL;
CREATE INDEX workflow_proposals_app_idx ON platform.workflow_proposals (connection_id, proposed_at DESC) WHERE connection_id IS NOT NULL;

-- What an act is, without its words: an ask for one that became another lapses.
CREATE FUNCTION north_star_internal.program_ask_contract(o jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to((o - 'label' - 'alone')::text, 'UTF8')), 'hex') $$;
-- What a yes is given to: all that was asked, by whom and until when.
CREATE FUNCTION north_star_internal.program_ask_digest(q platform.workflow_proposals) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(q.proposal_id, q.connection_id, q.company_id, q.act, q.record_type, q.record_id, q.app_input, q.app_seen, q.app_says, q.contract_digest, q.until_at)::text, 'UTF8')), 'hex') $$;
-- The open asks of an app or a company, each with why it cannot be answered any more, or
-- null: the app is off, it is not given the act any more, the act became another, or it is
-- too old. The design is read once for all of them.
CREATE FUNCTION north_star_internal.program_asks_stand(t uuid, e uuid, company uuid, connection uuid, only_ask uuid) RETURNS TABLE (ask uuid, why text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH asks AS MATERIALIZED (SELECT q.* FROM platform.workflow_proposals q WHERE (q.tenant_id, q.environment_id, q.status, q.asked_by) = (t, e, 'open', 'app')
        AND (company IS NULL OR q.company_id = company) AND (connection IS NULL OR q.connection_id = connection) AND (only_ask IS NULL OR q.proposal_id = only_ask)),
    acts AS MATERIALIZED (SELECT o->>'operationId' AS act, o->>'permissionId' AS act_right, north_star_internal.program_ask_contract(o) AS contract
        FROM platform.active_release_pointers p, LATERAL jsonb_array_elements(north_star_internal.workflow_release_projection(t, e, p.release_id, 'operation-catalog')->'operations') o
       WHERE (p.tenant_id, p.environment_id) = (t, e) AND o->>'lifecycle' = 'active' AND EXISTS (SELECT FROM asks) AND o->>'operationId' IN (SELECT asks.act FROM asks)),
    held AS MATERIALIZED (SELECT a.connection_id, a.act FROM (SELECT DISTINCT asks.connection_id, asks.company_id, asks.act FROM asks) a JOIN acts USING (act) JOIN platform.connections c USING (connection_id)
       WHERE EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id) JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
           WHERE (m.tenant_id, m.environment_id, m.principal_id, m.legal_entity_id) = (t, e, c.service_principal, a.company_id) AND m.revoked_at IS NULL AND g.revoked_at IS NULL AND r.revoked_at IS NULL
             AND g.permission_id IN (acts.act_right, 'northstar.programs:permission.ask_' || split_part(acts.act_right, ':permission.', 2))
             AND EXISTS (SELECT FROM jsonb_array_elements((north_star_internal.program_last_yes(c.connection_id)).grants) s WHERE s->>0 = g.permission_id)))
  SELECT asks.proposal_id, CASE
      WHEN NOT EXISTS (SELECT FROM platform.connection_keys k WHERE k.connection_id = asks.connection_id AND north_star_internal.connection_key_live(k.connection_id, k.key_id)) THEN 'app-off'
      WHEN asks.until_at <= floor(extract(epoch FROM clock_timestamp()) * 1000) THEN 'too-old'
      WHEN acts.contract IS DISTINCT FROM asks.contract_digest THEN 'contract-changed'
      WHEN held.act IS NULL THEN 'right-lost' END
    FROM asks LEFT JOIN acts USING (act) LEFT JOIN held USING (connection_id, act)
$$;
-- An app that is turned off, ended or has no key left asks nothing any more, also not when it
-- is on again. Nor does a key that the owner ended at once (`now_over`): whoever held it may
-- have been somebody else. One that runs out on the day of a planned change leaves its asks.
CREATE FUNCTION north_star_internal.program_asks_off(connection uuid, now_over uuid[]) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  WITH off AS (SELECT NOT EXISTS (SELECT FROM platform.connection_keys k WHERE k.connection_id = connection AND north_star_internal.connection_key_live(k.connection_id, k.key_id)) AS all_of_it)
  UPDATE platform.workflow_proposals q SET status = 'lapsed', reason = CASE WHEN off.all_of_it THEN 'app-off' ELSE 'key-ended' END FROM off
   WHERE q.connection_id = connection AND q.status = 'open' AND (off.all_of_it OR q.asked_with = ANY (now_over)) $$;
CREATE FUNCTION north_star_internal.program_asks_over() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.program_asks_off(NEW.connection_id, NULL);
  RETURN NULL; END $$;
CREATE TRIGGER program_asks_over AFTER UPDATE OF status ON platform.connections FOR EACH ROW WHEN (NEW.status <> 'active') EXECUTE FUNCTION north_star_internal.program_asks_over();

-- The connection of the call, held, for one question or one taking back: a call does one.
CREATE FUNCTION north_star_internal.program_asking() RETURNS platform.connections
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections; BEGIN
  c := north_star_internal.program_call(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
    nullif(current_setting('north_star.program_call', true), ''), nullif(current_setting('north_star.program_request', true), ''), true);
  IF c.connection_id IS NULL THEN RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  UPDATE platform.connection_calls x SET asks_xid = pg_current_xact_id() WHERE x.handle_hash = sha256(convert_to(current_setting('north_star.program_call'), 'UTF8')) AND x.asks_xid IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'program.notCalling' USING ERRCODE = '42501'; END IF;
  RETURN c; END $$;
-- The fields of a design that hold the ID of another record, and of which type, from where
-- the design says so: whatever shows or asks a field with a `reference`, a form's
-- `references`, and the storage plan of what stock is kept by. `fieldsNamingRecords` reads the same.
CREATE FUNCTION north_star_internal.program_named_fields(t uuid, e uuid, release uuid) RETURNS TABLE (field text, type text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH drawn AS MATERIALIZED (SELECT north_star_internal.workflow_release_projection(t, e, release, 'surface-manifest') AS p),
    said AS (SELECT coalesce(x->'field', x->'fieldId') AS f, coalesce(x #> '{reference,queryId}', x #> '{reference,query}') AS q
          FROM drawn, jsonb_path_query(p, 'strict $.** ? (@.type() == "object" && exists (@.reference ? (@.type() == "object")))') x
        UNION SELECT r->'field', r->'query' FROM drawn, jsonb_path_query(p, 'strict $.** ? (@.type() == "object" && exists (@.references ? (@.type() == "array")))') x, jsonb_array_elements(x->'references') r)
  SELECT DISTINCT coalesce(said.f->>'targetId', said.f #>> '{}'), l->>'sourceEntityId' FROM said
      JOIN jsonb_array_elements(north_star_internal.workflow_release_projection(t, e, release, 'query-catalog')->'queries') l ON l->>'queryId' = coalesce(said.q->>'targetId', said.q #>> '{}')
     WHERE coalesce(said.f->>'targetId', said.f #>> '{}') LIKE '%:field.%'
    UNION SELECT split_part(r->>'relationId', '#', 1), r->>'targetEntityId'
      FROM jsonb_array_elements(north_star_internal.workflow_release_projection(t, e, release, 'storage-target')->'relations') r WHERE r #>> '{relationColumn,origin}' = 'field'
$$;
-- Puts a question of the app that is calling in the one list. It says how that went: `asked`
-- with its ID and how it stands (also when the same was sent before), or why not. Which type,
-- which company and which contract is looked up here, never taken from the caller; the
-- records it names must be there, of lists that this app may read.
CREATE FUNCTION platform.program_ask_open(operation text, key uuid, record uuid, expected bigint, given jsonb, linked jsonb, says text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections := north_star_internal.program_asking(); live uuid; o jsonb; target jsonb; one record; there record; q platform.workflow_proposals; type text;
  wanted jsonb := jsonb_build_object('values', given, 'links', linked); seen jsonb := '[]'; BEGIN
  SELECT p.release_id INTO live FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (c.tenant_id, c.environment_id) FOR SHARE;
  -- Whether it may, before anything of a record or a key.
  IF north_star_internal.program_act_line(c, live, operation) IS NULL THEN RETURN '{"how": "notHere"}'; END IF;
  -- One app after another in a company, so that two at once are both counted.
  PERFORM pg_advisory_xact_lock(hashtextextended('north_star.program_asks:' || c.tenant_id || ':' || c.environment_id || ':' || c.company_id, 0));
  SELECT * INTO q FROM platform.workflow_proposals x WHERE (x.connection_id, x.ask_key) = (c.connection_id, key);
  IF FOUND THEN
    IF (q.act, q.app_input) IS DISTINCT FROM (operation, wanted) OR q.record_id IS DISTINCT FROM record OR q.app_says IS DISTINCT FROM says
      OR (record IS NOT NULL AND q.app_seen #>> '{0,revision}' IS DISTINCT FROM expected::text) THEN RETURN '{"how": "sameKey"}'; END IF;
    RETURN jsonb_build_object('how', 'asked', 'ask', q.proposal_id, 'stands', CASE WHEN q.status = 'open' AND EXISTS (SELECT FROM north_star_internal.program_asks_stand(c.tenant_id, c.environment_id, NULL, c.connection_id, q.proposal_id) s WHERE s.why IS NOT NULL) THEN 'lapsed' ELSE q.status END); END IF;
  SELECT x INTO STRICT o FROM jsonb_array_elements(north_star_internal.workflow_release_projection(c.tenant_id, c.environment_id, live, 'operation-catalog')->'operations') x WHERE x->>'operationId' = operation;
  target := north_star_internal.workflow_release_projection(c.tenant_id, c.environment_id, live, 'storage-target');
  type := coalesce(o #>> '{effect,entity,targetId}', (SELECT x->>'sourceEntityId' FROM jsonb_array_elements(north_star_internal.workflow_release_projection(c.tenant_id, c.environment_id, live, 'query-catalog')->'queries') x WHERE x->>'queryId' = o->>'readBackQueryId'));
  IF type IS NULL OR (record IS NULL) IS DISTINCT FROM (expected IS NULL) OR (record IS NULL) IS DISTINCT FROM (o #>> '{effect,kind}' = 'createRecordEffect') THEN RETURN '{"how": "malformed"}'; END IF;
  FOR one IN SELECT type AS of_type, record::text AS id, expected AS read_at, 0 AS at WHERE record IS NOT NULL
      UNION ALL SELECT (SELECT r->>'targetEntityId' FROM jsonb_array_elements(target->'relations') r WHERE r->>'relationId' = l.key AND r->>'sourceEntityId' = type), l.value, NULL, 1 FROM jsonb_each_text(linked) l
      -- The same of a field that holds the ID of a record.
      UNION ALL SELECT n.type, g.value, NULL, 2 FROM jsonb_each_text(given) g JOIN north_star_internal.program_named_fields(c.tenant_id, c.environment_id, live) n ON n.field = g.key WHERE g.value <> '' ORDER BY 4 LOOP
    IF one.id !~* '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$' THEN RETURN '{"how": "notHere"}'; END IF;
    SELECT e AS design, NOT e ? 'legalEntity' AND jsonb_typeof(e->'legalEntityMaster') IS DISTINCT FROM 'object' AS shared INTO there FROM jsonb_array_elements(target->'entities') e WHERE e->>'entityId' = one.of_type;
    IF NOT FOUND OR NOT EXISTS (SELECT FROM north_star_internal.program_type(one.of_type, there.shared)) THEN RETURN '{"how": "notHere"}'; END IF;
    SELECT n.*, there.shared INTO there FROM north_star_internal.workflow_record_now(c.tenant_id, c.environment_id, live, one.of_type, one.id::uuid) n;
    IF NOT FOUND OR there.archived OR (there.company IS DISTINCT FROM c.company_id AND NOT there.shared) THEN RETURN '{"how": "notHere"}'; END IF;
    IF there.revision IS DISTINCT FROM coalesce(one.read_at, there.revision) THEN RETURN '{"how": "changed"}'; END IF;
    IF NOT seen @> jsonb_build_array(jsonb_build_object('recordTypeId', one.of_type, 'recordId', one.id)) THEN
      seen := seen || jsonb_build_array(jsonb_build_object('recordTypeId', one.of_type, 'recordId', one.id, 'revision', there.revision)); END IF; END LOOP;
  -- Of a list that all companies share: somebody whose role is for all of them.
  IF NOT north_star_internal.workflow_somebody_may(c.tenant_id, c.environment_id, o->>'permissionId', CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(target->'entities') e WHERE e->>'entityId' = type AND NOT e ? 'legalEntity')
      THEN '00000000-0000-0000-0000-000000000000' ELSE c.company_id END) THEN RETURN '{"how": "nobodyMay"}'; END IF;
  IF (SELECT count(*) FILTER (WHERE x.connection_id = c.connection_id AND x.status = 'open') >= 100 OR count(*) FILTER (WHERE x.status = 'open') >= 200
        OR count(*) FILTER (WHERE x.connection_id = c.connection_id AND x.proposed_at > clock_timestamp() - interval '24 hours') >= 100
      FROM platform.workflow_proposals x WHERE (x.tenant_id, x.environment_id, x.company_id, x.asked_by) = (c.tenant_id, c.environment_id, c.company_id, 'app')
        AND CASE WHEN x.status = 'open' THEN x.until_at > floor(extract(epoch FROM clock_timestamp()) * 1000) ELSE x.proposed_at > clock_timestamp() - interval '24 hours' END) THEN RETURN '{"how": "tooManyAsks"}'; END IF;
  INSERT INTO platform.workflow_proposals (tenant_id, environment_id, proposal_id, company_id, asked_by, connection_id, asked_with, act, record_type, record_id, ask_key, app_input, app_says, app_seen, contract_digest, until_at)
    VALUES (c.tenant_id, c.environment_id, gen_random_uuid(), c.company_id, 'app', c.connection_id,
      (SELECT x.key_id FROM platform.connection_calls x WHERE x.handle_hash = sha256(convert_to(current_setting('north_star.program_call'), 'UTF8'))), operation, type, record, key, wanted, says, seen, north_star_internal.program_ask_contract(o),
      floor(extract(epoch FROM clock_timestamp() + interval '30 days') * 1000)) RETURNING * INTO q;
  RETURN jsonb_build_object('how', 'asked', 'ask', q.proposal_id, 'stands', 'open'); END $$;
-- How its own questions stand, the newest first. Not who answered, nor why not.
CREATE FUNCTION platform.program_asks(only_ask uuid) RETURNS TABLE (ask uuid, act text, stands text, record uuid, asked_at timestamptz, until_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT q.proposal_id, q.act, CASE WHEN now.why IS NOT NULL THEN 'lapsed' ELSE q.status END, CASE WHEN q.status = 'done' AND q.made_type = q.record_type THEN q.made_id END, q.proposed_at, to_timestamp(q.until_at / 1000.0)
    FROM north_star_internal.program_scope() s JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.company_id, c.service_principal) = (s.tenant_id, s.environment_id, s.company_id, s.principal_id)
    JOIN platform.workflow_proposals q ON q.connection_id = c.connection_id
    LEFT JOIN north_star_internal.program_asks_stand(s.tenant_id, s.environment_id, NULL, c.connection_id, only_ask) now ON now.ask = q.proposal_id
   WHERE only_ask IS NULL OR q.proposal_id = only_ask ORDER BY q.proposed_at DESC, q.proposal_id LIMIT 200
$$;
-- Takes one back: how it stands afterwards, or null where this app never asked it.
CREATE FUNCTION platform.program_ask_withdraw(ask uuid, key uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE c platform.connections := north_star_internal.program_asking(); q platform.workflow_proposals; BEGIN
  SELECT * INTO q FROM platform.workflow_proposals x WHERE (x.connection_id, x.proposal_id) = (c.connection_id, ask) FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF EXISTS (SELECT FROM platform.workflow_proposals x WHERE (x.connection_id, x.taken_back_key) = (c.connection_id, key) AND x.proposal_id <> ask) THEN RETURN 'sameKey'; END IF;
  IF q.status <> 'open' THEN RETURN q.status; END IF;
  UPDATE platform.workflow_proposals x SET status = 'withdrawn', taken_back_key = key WHERE (x.tenant_id, x.environment_id, x.proposal_id) = (q.tenant_id, q.environment_id, q.proposal_id);
  RETURN 'withdrawn'; END $$;

-- The same for the pages. Who may do the act and read the record is asked by the
-- application, as for a workflow: closed in a signed-in store.
CREATE FUNCTION platform.program_ask_rows(only_ask uuid, only_company uuid, only_record uuid, most integer)
RETURNS TABLE (proposal_id uuid, company_id uuid, act text, record_type text, record_id uuid, app_input jsonb, app_says text, app_seen jsonb, digest text, status text, proposed_at timestamptz,
  answered_by uuid, made_type text, made_id uuid, seen_now jsonb, release_id uuid, app text, made_by text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT q.proposal_id, q.company_id, q.act, q.record_type, q.record_id, q.app_input, q.app_says, q.app_seen, north_star_internal.program_ask_digest(q), CASE WHEN now.why IS NOT NULL THEN 'lapsed' ELSE q.status END, q.proposed_at,
      q.answered_by, q.made_type, q.made_id, CASE WHEN only_ask IS NOT NULL THEN north_star_internal.workflow_seen_now(q.tenant_id, q.environment_id, p.release_id, q.app_seen) END, p.release_id, x.name, x.made_by
    FROM platform.active_release_pointers p JOIN platform.workflow_proposals q ON (q.tenant_id, q.environment_id) = (p.tenant_id, p.environment_id) AND q.asked_by = 'app'
    JOIN platform.connection_programs x ON x.connection_id = q.connection_id
    LEFT JOIN north_star_internal.program_asks_stand(p.tenant_id, p.environment_id, only_company, NULL, only_ask) now ON now.ask = q.proposal_id
   WHERE (p.tenant_id, p.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND NOT north_star_internal.is_not_a_person(p.tenant_id, p.environment_id, nullif(current_setting('north_star.principal_id', true), '')::uuid)
     AND NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode = 'pilot')
     AND CASE WHEN only_ask IS NOT NULL THEN q.proposal_id = only_ask ELSE q.status = 'open' AND now.why IS NULL END
     AND (only_company IS NULL OR q.company_id = only_company) AND (only_record IS NULL OR q.record_id = only_record)
   ORDER BY q.proposed_at, q.proposal_id LIMIT least(most, 501)
$$;
-- Which app asked for a change that a person said yes to, or made it by itself, for the history of the record:
-- read beside documents that this reader was given already.
CREATE FUNCTION platform.program_asked_for(documents uuid[]) RETURNS TABLE (document_id uuid, app text, alone boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT q.change_document_id, x.name, false FROM platform.workflow_proposals q JOIN platform.connection_programs x USING (connection_id)
   WHERE (q.tenant_id, q.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id()) AND q.change_document_id = ANY (documents)
  UNION ALL SELECT d.change_document_id, x.name, true FROM platform.trust_business_change_documents d JOIN platform.connections c ON (c.tenant_id, c.environment_id, c.service_principal) = (d.tenant_id, d.environment_id, d.execution_principal_id)
    JOIN platform.connection_programs x USING (connection_id)
   WHERE (d.tenant_id, d.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id()) AND d.change_document_id = ANY (documents)
$$;
CREATE INDEX workflow_proposals_app_done ON platform.workflow_proposals (change_document_id) WHERE connection_id IS NOT NULL AND change_document_id IS NOT NULL;
-- A person begins to answer an app: by hand, on the pages, never an assistant or a scheduled
-- run, however much it may do. The release and the epoch are held by `workflow_answerable`.
CREATE FUNCTION north_star_internal.program_ask_answerable(asked platform.workflow_proposals, digest text) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE q platform.workflow_proposals; BEGIN
  IF session_user <> 'north_star_runtime' OR coalesce(current_setting('north_star.ai_issuance_id', true), '') <> '' OR coalesce(current_setting('north_star.standing_authority_id', true), '') <> '' THEN RETURN 'refused'; END IF;
  PERFORM 1 FROM platform.connections c WHERE c.connection_id = asked.connection_id FOR SHARE;
  SELECT * INTO STRICT q FROM platform.workflow_proposals x WHERE (x.tenant_id, x.environment_id, x.proposal_id) = (asked.tenant_id, asked.environment_id, asked.proposal_id) FOR UPDATE;
  IF q.status <> 'open' THEN RETURN q.status; END IF;
  IF EXISTS (SELECT FROM north_star_internal.program_asks_stand(q.tenant_id, q.environment_id, NULL, NULL, q.proposal_id) s WHERE s.why IS NOT NULL) THEN RETURN 'lapsed'; END IF;
  IF north_star_internal.program_ask_digest(q) IS DISTINCT FROM digest OR q.taken_xid = pg_current_xact_id() THEN RETURN 'changed'; END IF;
  RETURN 'taken'; END $$;
-- The functions of 0394 and 0401 learn that somebody else may ask, each at one place of its text
-- (0423 taught the rest: they give and count what a workflow asks).
DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ('north_star_internal.workflow_answerable(uuid,text)', E'  SELECT x.* INTO r FROM platform.workflow_runs x',
      E'  SELECT x.* INTO p FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id,x.asked_by)=(t,e,proposal,''app'');\n  IF FOUND THEN RETURN north_star_internal.program_ask_answerable(p,digest); END IF;\n  SELECT x.* INTO r FROM platform.workflow_runs x'),
    ('platform.workflow_take_proposal(uuid,text)', 'SELECT convert_from(p.plan,''UTF8'')::jsonb INTO plan',
      'SELECT CASE p.asked_by WHEN ''app'' THEN jsonb_build_object(''seen'',p.app_seen,''release'',(SELECT a.release_id FROM platform.active_release_pointers a WHERE (a.tenant_id,a.environment_id)=(t,e))) ELSE convert_from(p.plan,''UTF8'')::jsonb END INTO plan'),
    -- An ask that is over says nothing of who uses a record that all companies share.
    ('north_star_internal.shared_of_one_company(text,uuid,uuid)', 'platform.workflow_proposals w WHERE (w.tenant_id,w.environment_id,w.record_id)=(t,e,record)',
      'platform.workflow_proposals w WHERE (w.tenant_id,w.environment_id,w.record_id)=(t,e,record) AND (w.asked_by=''workflow'' OR (w.status=''open'' AND w.until_at>floor(extract(epoch FROM clock_timestamp())*1000)))'),
    ('platform.workflow_unanswerable(uuid)', 'WHERE (p.tenant_id,p.environment_id,p.status,p.act,p.company_id)=', 'WHERE p.asked_by=''workflow'' AND (p.tenant_id,p.environment_id,p.status,p.act,p.company_id)=')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN RAISE EXCEPTION 'program door: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;
DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace) AND p.proname ~ '^program_(ask|named_fields)' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.program_ask_open(text, uuid, uuid, bigint, jsonb, jsonb, text), platform.program_asks(uuid), platform.program_ask_withdraw(uuid, uuid) TO north_star_program;
GRANT EXECUTE ON FUNCTION platform.program_ask_rows(uuid, uuid, uuid, integer) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.program_asked_for(uuid[]) TO north_star_runtime, north_star_module_runtime;

SELECT north_star_internal.program_reads_tables();
