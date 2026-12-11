-- AI-EMPLOYEE-S1 (design note docs/design-notes/AI-EMPLOYEE.md §2, §5, §14 S1): the AI
-- employee is a principal of its own. It is a row here, never a staff account: it has no
-- passkey handle, invitation or recovery path, so a check that wants a person fails closed
-- on it. Its role is whatever a human owner assigns (any role, up to owner-equivalent).
--
-- Always on (§5.2), enforced in this file:
--   1. tenant and company isolation: forced RLS on every table; an AI write must carry the
--      company its issuance was opened for;
--   2. the AI cannot change its own settings, role or permissions: every decision function
--      refuses an AI caller, and no AI principal may write policy rows or decide an approval;
--   3. every AI write is attributed: AGENT execution principal, the asking person as
--      initiating human and delegator, the issuance as delegation (trust trigger below);
--   4. the off switch: a stopped or retired AI, or an ended issuance, writes nothing (the
--      same trigger, inside the write transaction).
-- Item 5 (writes through the five tools) is the host's (ADR-0009, boundary test).
--
-- Tables carry no grants: the runtime reads and writes only through the definer functions.

CREATE TABLE platform.ai_employee_accounts (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retired')),
  stopped boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, principal_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK (created_by <> principal_id)
);

-- One opening of the AI employee for one person in one company (S1: chat with a live
-- human). It is the delegation of every write made under it; S2's run rows replace it.
CREATE TABLE platform.ai_employee_issuances (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  issuance_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL,
  human_id uuid NOT NULL,
  company_id uuid NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, issuance_id),
  FOREIGN KEY (tenant_id, environment_id, principal_id)
    REFERENCES platform.ai_employee_accounts (tenant_id, environment_id, principal_id),
  CHECK (human_id <> principal_id)
);

-- The owner's decisions about an AI employee, one row each, never changed: its own
-- decision kind (role assignment does not go through the staff-account role flow).
CREATE TABLE platform.ai_employee_decisions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  decision_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL,
  decision_kind text NOT NULL CHECK (decision_kind IN
    ('create', 'assignRole', 'revokeRole', 'stop', 'resume', 'retire', 'settings')),
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms) = 'object'),
  decided_by uuid NOT NULL,
  request_id uuid,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, decision_id),
  FOREIGN KEY (tenant_id, environment_id, principal_id)
    REFERENCES platform.ai_employee_accounts (tenant_id, environment_id, principal_id),
  CHECK (decided_by <> principal_id)
);

-- The confirmation classes of §5.1 and their values. The seeded default is the note's
-- Default column: act within the role without asking, except money-moving, sending
-- outside the company, signing for the business, Customize and permission changes.
CREATE FUNCTION north_star_internal.ai_settings_classes() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT ARRAY['read','reversibleEdit','createUpdate','bulk','deleteRetire','moneyMoving',
    'outwardSend','signForBusiness','customize','permissions']
$$;

CREATE FUNCTION platform.ai_settings_seeded_default() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('schemaVersion', 'northstar.ai-settings/v1', 'confirmation', jsonb_build_object(
    'read', 'run', 'reversibleEdit', 'runWithUndo', 'createUpdate', 'run', 'bulk', 'run',
    'deleteRetire', 'run', 'moneyMoving', 'ask', 'outwardSend', 'ask', 'signForBusiness', 'ask',
    'customize', 'ask', 'permissions', 'ask'))
$$;

-- The Recommended preset (the design read's advice): asks for money, outward sends, bulk,
-- delete/retire and permissions as well.
CREATE FUNCTION platform.ai_settings_recommended() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_set(platform.ai_settings_seeded_default(), '{confirmation}',
    platform.ai_settings_seeded_default()->'confirmation' || jsonb_build_object(
      'bulk', 'ask', 'deleteRetire', 'ask'))
$$;

CREATE FUNCTION north_star_internal.ai_settings_valid(s jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_typeof(s) = 'object'
    AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(s) k) = ARRAY['confirmation','schemaVersion']
    AND s->>'schemaVersion' = 'northstar.ai-settings/v1'
    AND jsonb_typeof(s->'confirmation') = 'object'
    AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(s->'confirmation') k)
      = (SELECT array_agg(c ORDER BY c) FROM unnest(north_star_internal.ai_settings_classes()) c)
    AND NOT EXISTS (SELECT FROM jsonb_each(s->'confirmation') v
      WHERE jsonb_typeof(v.value) <> 'string' OR v.value #>> '{}' NOT IN ('ask','run','runWithUndo'))
$$;

-- Versioned settings: a row per AI employee, or the environment default (principal NULL).
CREATE TABLE platform.ai_settings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  settings_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid,
  version bigint NOT NULL CHECK (version > 0),
  settings jsonb NOT NULL CHECK (north_star_internal.ai_settings_valid(settings)),
  set_by uuid NOT NULL,
  set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, settings_id),
  UNIQUE NULLS NOT DISTINCT (tenant_id, environment_id, principal_id, version),
  FOREIGN KEY (tenant_id, environment_id, principal_id)
    REFERENCES platform.ai_employee_accounts (tenant_id, environment_id, principal_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CHECK (set_by IS DISTINCT FROM principal_id)
);

DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['ai_employee_accounts','ai_employee_issuances','ai_employee_decisions','ai_settings'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', tab);
    EXECUTE format('CREATE POLICY scoped_%s ON platform.%I USING (
      tenant_id = nullif(current_setting(''north_star.tenant_id'',true),'''')::uuid AND
      environment_id = nullif(current_setting(''north_star.environment_id'',true),'''')::uuid)', tab, tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC', tab); END LOOP; END $$;

-- Decisions and settings are history: never changed, never deleted.
CREATE FUNCTION north_star_internal.ai_refuse_history_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'ai_employee.historyImmutable'; END $$;
CREATE TRIGGER ai_decisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ai_employee_decisions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_history_change();
CREATE TRIGGER ai_settings_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ai_settings
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_history_change();
CREATE TRIGGER ai_accounts_never_deleted BEFORE DELETE OR TRUNCATE ON platform.ai_employee_accounts
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_history_change();
CREATE TRIGGER ai_issuances_never_deleted BEFORE DELETE OR TRUNCATE ON platform.ai_employee_issuances
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_history_change();

-- An issuance only ever ends; nothing else about it changes.
CREATE FUNCTION north_star_internal.ai_issuance_only_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF (NEW.tenant_id, NEW.environment_id, NEW.issuance_id, NEW.principal_id, NEW.human_id, NEW.company_id, NEW.issued_at)
      IS DISTINCT FROM (OLD.tenant_id, OLD.environment_id, OLD.issuance_id, OLD.principal_id, OLD.human_id, OLD.company_id, OLD.issued_at)
    OR OLD.ended_at IS NOT NULL OR NEW.ended_at IS NULL THEN RAISE EXCEPTION 'ai_employee.historyImmutable'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ai_issuance_only_ends BEFORE UPDATE ON platform.ai_employee_issuances
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_issuance_only_ends();

-- An AI employee is never a person: the two account tables never share a principal.
CREATE FUNCTION platform.is_ai_employee(t uuid, e uuid, p uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p IS NOT NULL AND EXISTS (SELECT FROM platform.ai_employee_accounts a
    WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, p))
$$;
REVOKE ALL ON FUNCTION platform.is_ai_employee(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION north_star_internal.ai_accounts_disjoint() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME = 'staff_accounts' THEN
    IF EXISTS (SELECT FROM platform.ai_employee_accounts a
        WHERE (a.tenant_id, a.environment_id, a.principal_id) = (NEW.tenant_id, NEW.environment_id, NEW.principal_id))
      THEN RAISE EXCEPTION 'ai_employee.notAPerson'; END IF;
  ELSIF EXISTS (SELECT FROM platform.staff_accounts s
      WHERE (s.tenant_id, s.environment_id, s.principal_id) = (NEW.tenant_id, NEW.environment_id, NEW.principal_id))
    OR EXISTS (SELECT FROM platform.workflow_definitions d
      WHERE d.tenant_id = NEW.tenant_id AND d.automation_principal_id = NEW.principal_id)
    THEN RAISE EXCEPTION 'ai_employee.notAPerson'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ai_not_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.ai_employee_accounts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_accounts_disjoint();
CREATE TRIGGER ai_not_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.staff_accounts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_accounts_disjoint();

-- The caller of an owner decision about AI employees: the trusted principal, a person
-- (never an AI employee, never a workflow automation), holding the manage permission in a
-- tenant-wide membership, or the staff owner role.
CREATE FUNCTION north_star_internal.ai_require_owner() RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid; BEGIN
  IF p IS NULL OR platform.is_ai_employee(t, e, p)
    OR EXISTS (SELECT FROM platform.workflow_definitions d WHERE d.tenant_id = t AND d.automation_principal_id = p)
    OR NOT (platform.staff_has_role(t, e, p, 'staff-owner') OR EXISTS (
      SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
      WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, p) AND m.legal_entity_id IS NULL
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
        AND g.permission_id = 'northstar.runtime:permission.ai_employee_manage'
        AND g.resource_id = 'northstar.runtime:gateway.ai-employee'))
  THEN RAISE EXCEPTION 'ai_employee.ownerOnly'; END IF;
  RETURN p; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ai_require_owner() FROM PUBLIC;

CREATE FUNCTION north_star_internal.ai_decide(ai uuid, kind text, terms jsonb, owner uuid) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.ai_employee_decisions (tenant_id, environment_id, principal_id, decision_kind, terms, decided_by, request_id)
  VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), ai, kind, terms, owner,
    nullif(current_setting('north_star.request_id', true), '')::uuid)
$$;
REVOKE ALL ON FUNCTION north_star_internal.ai_decide(uuid,text,jsonb,uuid) FROM PUBLIC;

CREATE FUNCTION platform.ai_employee_create(display_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE owner uuid := north_star_internal.ai_require_owner(); ai uuid := gen_random_uuid(); BEGIN
  INSERT INTO platform.ai_employee_accounts (tenant_id, environment_id, principal_id, display_name, created_by)
  VALUES (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), ai, btrim(display_name), owner);
  PERFORM north_star_internal.ai_decide(ai, 'create', jsonb_build_object('displayName', btrim(display_name)), owner);
  RETURN ai; END $$;

-- Role assignment, its own decision kind: an owner assigns any role (the staff ceiling
-- rule is for people granting people), tenant-wide or in one company.
CREATE FUNCTION platform.ai_employee_assign_role(ai uuid, role_key text, company uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner uuid := north_star_internal.ai_require_owner();
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  role uuid; membership uuid; BEGIN
  PERFORM 1 FROM platform.ai_employee_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, ai)
    AND a.status = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ai_employee.unknown'; END IF;
  SELECT r.role_id INTO role FROM platform.current_policy_roles r
    WHERE (r.tenant_id, r.environment_id, r.role_key) = (t, e, ai_employee_assign_role.role_key) AND r.revoked_at IS NULL;
  IF role IS NULL THEN RAISE EXCEPTION 'ai_employee.unknownRole'; END IF;
  -- One membership row per (principal, role, company) ever: a revoked one is granted again.
  UPDATE platform.current_policy_memberships m SET revoked_at = NULL
    WHERE (m.tenant_id, m.environment_id, m.principal_id, m.role_id) = (t, e, ai, role)
      AND m.legal_entity_id IS NOT DISTINCT FROM company
    RETURNING m.membership_id INTO membership;
  IF membership IS NULL THEN
    membership := gen_random_uuid();
    INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
    VALUES (t, e, membership, ai, role, company); END IF;
  PERFORM north_star_internal.ai_decide(ai, 'assignRole',
    jsonb_build_object('roleKey', role_key, 'companyId', company, 'membershipId', membership), owner);
  RETURN membership; END $$;

CREATE FUNCTION platform.ai_employee_revoke_role(ai uuid, role_key text, company uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner uuid := north_star_internal.ai_require_owner();
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF NOT platform.is_ai_employee(t, e, ai) THEN RAISE EXCEPTION 'ai_employee.unknown'; END IF;
  UPDATE platform.current_policy_memberships m SET revoked_at = clock_timestamp()
    FROM platform.current_policy_roles r
   WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, ai) AND m.revoked_at IS NULL
     AND m.legal_entity_id IS NOT DISTINCT FROM company
     AND (r.tenant_id, r.environment_id, r.role_id, r.role_key) = (t, e, m.role_id, ai_employee_revoke_role.role_key);
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM north_star_internal.ai_decide(ai, 'revokeRole', jsonb_build_object('roleKey', role_key, 'companyId', company), owner);
  RETURN true; END $$;

-- The off switch: stop (or resume, or retire for good). Takes effect at the next write,
-- inside its transaction, whatever process issued it.
CREATE FUNCTION platform.ai_employee_set_state(ai uuid, state text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner uuid := north_star_internal.ai_require_owner();
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF state NOT IN ('stop', 'resume', 'retire') THEN RAISE EXCEPTION 'ai_employee.unknownState'; END IF;
  UPDATE platform.ai_employee_accounts a
     SET stopped = (state <> 'resume'), status = CASE WHEN state = 'retire' THEN 'retired' ELSE a.status END
   WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, ai) AND (a.status = 'active' OR state <> 'resume');
  IF NOT FOUND THEN RAISE EXCEPTION 'ai_employee.unknown'; END IF;
  PERFORM north_star_internal.ai_decide(ai, state, '{}'::jsonb, owner); END $$;

-- Owner-only, AI never: a new version of the settings of one AI employee (or the default).
CREATE FUNCTION platform.ai_settings_set(ai uuid, settings jsonb) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  owner uuid := north_star_internal.ai_require_owner();
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  next_version bigint; BEGIN
  IF ai IS NOT NULL AND NOT platform.is_ai_employee(t, e, ai) THEN RAISE EXCEPTION 'ai_employee.unknown'; END IF;
  IF NOT north_star_internal.ai_settings_valid(settings) THEN RAISE EXCEPTION 'ai_employee.settingsInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.ai-settings:' || t::text || ':' || e::text, 0));
  SELECT coalesce(max(s.version), 0) + 1 INTO next_version FROM platform.ai_settings s
    WHERE (s.tenant_id, s.environment_id) = (t, e) AND s.principal_id IS NOT DISTINCT FROM ai;
  INSERT INTO platform.ai_settings (tenant_id, environment_id, principal_id, version, settings, set_by)
  VALUES (t, e, ai, next_version, settings, owner);
  IF ai IS NOT NULL THEN
    PERFORM north_star_internal.ai_decide(ai, 'settings', jsonb_build_object('version', next_version), owner); END IF;
  RETURN next_version; END $$;

-- The settings in force for one AI employee: its latest version, else the latest default,
-- else the seeded default. The host and SQL read it; the model never sees it.
CREATE FUNCTION platform.ai_settings_effective(ai uuid)
RETURNS TABLE (settings jsonb, version bigint, scope text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.settings, x.version, x.scope FROM (
    SELECT s.settings, s.version, 'employee'::text AS scope, 1 AS rank FROM platform.ai_settings s
     WHERE (s.tenant_id, s.environment_id, s.principal_id) =
       (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), ai)
    UNION ALL
    SELECT s.settings, s.version, 'default', 2 FROM platform.ai_settings s
     WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
       AND s.principal_id IS NULL
    UNION ALL
    SELECT platform.ai_settings_seeded_default(), 0, 'seeded', 3) x
  ORDER BY x.rank, x.version DESC LIMIT 1
$$;

CREATE FUNCTION platform.ai_employees()
RETURNS TABLE (principal_id uuid, display_name text, status text, stopped boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.principal_id, a.display_name, a.status, a.stopped FROM platform.ai_employee_accounts a
   WHERE (a.tenant_id, a.environment_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
   ORDER BY a.display_name, a.principal_id
$$;

-- Issuance: the person asking (a principal that is neither an AI employee nor an
-- automation, with a live membership covering the company) opens the AI employee in one
-- company. A stopped or retired AI employee is never issued.
CREATE FUNCTION platform.ai_employee_issue(ai uuid, company uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  human uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  issued uuid; BEGIN
  IF human IS NULL OR company IS NULL OR platform.is_ai_employee(t, e, human)
    OR EXISTS (SELECT FROM platform.workflow_definitions d WHERE d.tenant_id = t AND d.automation_principal_id = human)
    OR NOT EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r
      USING (tenant_id, environment_id, role_id) WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, human)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company))
    THEN RAISE EXCEPTION 'ai_employee.issuanceRefused'; END IF;
  PERFORM 1 FROM platform.ai_employee_accounts a WHERE (a.tenant_id, a.environment_id, a.principal_id) = (t, e, ai)
    AND a.status = 'active' AND NOT a.stopped FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ai_employee.stopped'; END IF;
  INSERT INTO platform.ai_employee_issuances (tenant_id, environment_id, principal_id, human_id, company_id)
  VALUES (t, e, ai, human, company) RETURNING issuance_id INTO issued;
  RETURN issued; END $$;

CREATE FUNCTION platform.ai_employee_end_issuance(issuance uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE platform.ai_employee_issuances i SET ended_at = clock_timestamp()
   WHERE (i.tenant_id, i.environment_id, i.issuance_id) =
     (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), issuance)
     AND i.ended_at IS NULL
     AND nullif(current_setting('north_star.principal_id', true), '')::uuid IN (i.human_id, i.principal_id)
$$;

-- Whether the trusted principal (an AI employee) may act now under this issuance: the
-- policy gateway asks it on every decision, in the decision's own transaction.
CREATE FUNCTION platform.ai_employee_may_act(issuance uuid, human uuid, company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.ai_employee_issuances i JOIN platform.ai_employee_accounts a
      USING (tenant_id, environment_id, principal_id)
    WHERE (i.tenant_id, i.environment_id, i.issuance_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), issuance)
      AND i.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
      AND (i.human_id, i.company_id) = (human, company)
      AND i.ended_at IS NULL AND a.status = 'active' AND NOT a.stopped)
$$;

-- The asking person's live grants of one permission, read for the AI employee acting under
-- their issuance (the runtime sees only its own principal's memberships). The policy
-- gateway intersects these with the AI employee's own.
CREATE FUNCTION platform.ai_employee_person_grants(issuance uuid, permission text, resource text)
RETURNS TABLE (grant_role_id uuid, role_key text, legal_entity_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT g.role_id, r.role_key, m.legal_entity_id
    FROM platform.ai_employee_issuances i
    JOIN platform.current_policy_memberships m
      ON (m.tenant_id, m.environment_id, m.principal_id) = (i.tenant_id, i.environment_id, i.human_id) AND m.revoked_at IS NULL
    JOIN platform.current_policy_roles r
      ON (r.tenant_id, r.environment_id, r.role_id) = (m.tenant_id, m.environment_id, m.role_id) AND r.revoked_at IS NULL
    JOIN platform.current_policy_permission_grants g
      ON (g.tenant_id, g.environment_id, g.role_id) = (r.tenant_id, r.environment_id, r.role_id) AND g.revoked_at IS NULL
     AND (g.permission_id, g.resource_id) = (permission, resource)
   WHERE (i.tenant_id, i.environment_id, i.issuance_id) =
       (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), issuance)
     AND i.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
$$;

DO $$ DECLARE fn text; BEGIN
  FOREACH fn IN ARRAY ARRAY['ai_employee_create(text)','ai_employee_assign_role(uuid,text,uuid)',
    'ai_employee_revoke_role(uuid,text,uuid)','ai_employee_set_state(uuid,text)','ai_settings_set(uuid,jsonb)',
    'ai_settings_effective(uuid)','ai_employees()','ai_employee_issue(uuid,uuid)','ai_employee_end_issuance(uuid)',
    'ai_employee_may_act(uuid,uuid,uuid)','ai_employee_person_grants(uuid,text,text)',
    'ai_settings_seeded_default()','ai_settings_recommended()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION platform.%s FROM PUBLIC', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION platform.%s TO north_star_runtime', fn); END LOOP; END $$;

-- An AI employee is never recorded as a person: not as a non-AGENT executor, and never as
-- the initiating or approving human or the delegator, whatever kind of principal the row
-- names (an AGENT row of another agent included).
CREATE FUNCTION north_star_internal.ai_named_as_person(t uuid, e uuid, kind text, executor uuid,
  initiating uuid, approving uuid, delegator uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (kind <> 'AGENT' AND platform.is_ai_employee(t, e, executor))
    OR platform.is_ai_employee(t, e, initiating)
    OR platform.is_ai_employee(t, e, approving)
    OR platform.is_ai_employee(t, e, delegator)
$$;
REVOKE ALL ON FUNCTION north_star_internal.ai_named_as_person(uuid,uuid,text,uuid,uuid,uuid,uuid) FROM PUBLIC;

-- Attribution and the off switch at the write. A trust row naming an AGENT must be an AI
-- employee of this scope, delegated by the issuance's person (initiating human; the
-- approving human, when there is one, is that person), in the issuance's company when the
-- write names one (policy_inputs.legalEntityId is a VALUE; a write with no company input,
-- such as booking evidence, is company-bound by the host gateway only). A SUCCEEDED row
-- (an accepted write) also needs the AI active, not stopped, and the issuance open. The
-- account and issuance rows are read FOR SHARE, so a stop or an end waits for a write
-- already past this check and a write after a committed stop sees it: the off switch
-- refuses the write in its own transaction.
CREATE FUNCTION north_star_internal.ai_attribution_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.ai_employee_accounts; i platform.ai_employee_issuances; written text; BEGIN
  IF north_star_internal.ai_named_as_person(NEW.tenant_id, NEW.environment_id, NEW.execution_principal_kind,
      NEW.execution_principal_id, NEW.initiating_human_id, NEW.approving_human_id, NEW.delegating_principal_id)
    THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
  IF NEW.execution_principal_kind <> 'AGENT' THEN RETURN NEW; END IF;
  SELECT * INTO a FROM platform.ai_employee_accounts x
   WHERE (x.tenant_id, x.environment_id, x.principal_id) = (NEW.tenant_id, NEW.environment_id, NEW.execution_principal_id)
   FOR SHARE;
  -- An AGENT that is not an AI employee keeps the trust substrate's own rules. An AI
  -- employee's write always names it (RLS binds the execution principal to the trusted one).
  IF a.principal_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO i FROM platform.ai_employee_issuances x
   WHERE (x.tenant_id, x.environment_id, x.issuance_id, x.principal_id) =
     (NEW.tenant_id, NEW.environment_id, NEW.delegation_id, NEW.execution_principal_id)
   FOR SHARE;
  written := CASE WHEN NEW.policy_inputs #>> '{legalEntityId,representation}' = 'VALUE'
    THEN NEW.policy_inputs #>> '{legalEntityId,value}' END;
  IF i.issuance_id IS NULL
    OR NEW.delegating_principal_kind IS DISTINCT FROM 'HUMAN' OR NEW.delegating_principal_id IS DISTINCT FROM i.human_id
    OR NEW.initiating_human_id IS DISTINCT FROM i.human_id
    OR (NEW.approving_human_id IS NOT NULL AND NEW.approving_human_id <> i.human_id)
    OR (written IS NOT NULL AND written IS DISTINCT FROM i.company_id::text)
    THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
  IF NEW.outcome = 'SUCCEEDED' AND (a.status <> 'active' OR a.stopped OR i.ended_at IS NOT NULL)
    THEN RAISE EXCEPTION 'ai_employee.stopped'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ai_attribution_guard() FROM PUBLIC;
CREATE TRIGGER ai_attribution_guard BEFORE INSERT ON platform.trust_action_invocations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_attribution_guard();

-- The business change document carries its own principal columns: an AI employee is never
-- recorded there as a person either (its invocation row, which it must reference, carries
-- the full attribution and off-switch check above).
CREATE FUNCTION north_star_internal.ai_change_document_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF north_star_internal.ai_named_as_person(NEW.tenant_id, NEW.environment_id, NEW.execution_principal_kind,
      NEW.execution_principal_id, NEW.initiating_human_id, NEW.approving_human_id, NEW.delegating_principal_id)
    THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ai_change_document_guard() FROM PUBLIC;
CREATE TRIGGER ai_change_document_guard BEFORE INSERT ON platform.trust_business_change_documents
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_change_document_guard();

-- Kind-keyed bars (§2, A 6): an AI employee never writes policy (roles, grants or
-- memberships, its own or anyone's) and never decides an approval. Its role changes only
-- through the owner's decision functions above, which refuse an AI caller.
CREATE FUNCTION north_star_internal.ai_refuse_policy_write() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.is_ai_employee(north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id', true), '')::uuid)
    THEN RAISE EXCEPTION 'ai_employee.ownPolicy'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ai_refuse_policy_write() FROM PUBLIC;
CREATE TRIGGER ai_refuse_policy_write AFTER INSERT OR UPDATE OR DELETE ON platform.current_policy_memberships
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_policy_write();
CREATE TRIGGER ai_refuse_policy_write AFTER INSERT OR UPDATE OR DELETE ON platform.current_policy_roles
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_policy_write();
CREATE TRIGGER ai_refuse_policy_write AFTER INSERT OR UPDATE OR DELETE ON platform.current_policy_permission_grants
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ai_refuse_policy_write();

CREATE FUNCTION north_star_internal.ai_refuse_ai_decider() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.decided_by)
    THEN RAISE EXCEPTION 'ai_employee.notADecider'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ai_refuse_ai_decider() FROM PUBLIC;
CREATE TRIGGER ai_refuse_ai_decider BEFORE INSERT OR UPDATE OF decided_by ON platform.record_move_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_refuse_ai_decider();
CREATE TRIGGER ai_refuse_ai_decider BEFORE INSERT OR UPDATE OF decided_by ON platform.workflow_pending_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_refuse_ai_decider();
CREATE TRIGGER ai_refuse_ai_decider BEFORE INSERT OR UPDATE OF decided_by ON platform.workflow_retry_decisions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_refuse_ai_decider();

-- The requester of record for anything an AI employee submits is the person of the
-- issuance it acts under (the host names it in north_star.ai_issuance_id), never the AI:
-- the decider <> requester bar (0119) then holds, so a person cannot approve their own
-- request by having the AI submit it. No open issuance of a live AI: refused.
CREATE FUNCTION north_star_internal.ai_requester_is_the_person() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE person uuid; BEGIN
  IF NOT platform.is_ai_employee(NEW.tenant_id, NEW.environment_id, NEW.requested_by) THEN RETURN NEW; END IF;
  SELECT i.human_id INTO person FROM platform.ai_employee_issuances i
    JOIN platform.ai_employee_accounts a USING (tenant_id, environment_id, principal_id)
   WHERE (i.tenant_id, i.environment_id, i.principal_id) = (NEW.tenant_id, NEW.environment_id, NEW.requested_by)
     AND i.issuance_id = nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid
     AND i.ended_at IS NULL AND a.status = 'active' AND NOT a.stopped
   FOR SHARE;
  IF person IS NULL THEN RAISE EXCEPTION 'ai_employee.attribution'; END IF;
  NEW.requested_by := person;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ai_requester_is_the_person() FROM PUBLIC;
CREATE TRIGGER ai_requester_is_the_person BEFORE INSERT OR UPDATE OF requested_by ON platform.record_move_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ai_requester_is_the_person();

-- Staff decision authority (0055): an AI employee never holds it, whatever eligibility
-- event or membership names it (the same bar as for workflow automations).
CREATE OR REPLACE FUNCTION north_star_internal.staff_require_decision_authority(t uuid,e uuid,p uuid,company uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('northstar.release-approval-authority:'||t::text,0));
  PERFORM 1 FROM platform.current_policy_epochs WHERE tenant_id=t AND environment_id=e FOR SHARE;
  IF NOT EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles role
      USING(tenant_id,environment_id,role_id) WHERE m.tenant_id=t AND m.environment_id=e AND m.principal_id=p
      AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company))
    OR (SELECT eligible FROM platform.release_approver_eligibility_events WHERE tenant_id=t AND principal_id=p
        ORDER BY policy_version DESC LIMIT 1) IS DISTINCT FROM true
    OR EXISTS (SELECT FROM platform.workflow_definitions WHERE tenant_id=t AND automation_principal_id=p)
    OR platform.is_ai_employee(t,e,p)
    THEN RAISE EXCEPTION 'decision authority refused'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_require_decision_authority(uuid,uuid,uuid,uuid) FROM PUBLIC;
