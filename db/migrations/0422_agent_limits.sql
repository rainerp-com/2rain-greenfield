-- AI-BASE-1 (docs/execution/packets/AI-BASE-1.md): the limits that a company sets on its AI.
--
-- The AI begins with every right that the person it works for has, and nothing here takes one away: the table begins
-- empty. A row is a limit that an owner added, in one company: for these kinds of deed and record types the AI asks
-- first, or never does it. A limit can only take away. It is lifted, never removed or changed, so it can be seen
-- later who set what, and when.
-- No role, permission or table grant. Four functions may be called: the list by the pages' login
-- (north_star_runtime) and the worker's (north_star_workflow_worker); "may I change them", add and lift by the pages'
-- login alone, and only for a person who is an owner of the business: never for an AI, an automation, a robot or the
-- worker.

CREATE TABLE platform.agent_limits (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, limit_id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  -- NULL is every one, also those that come later.
  kinds text[] CHECK (cardinality(kinds) BETWEEN 1 AND 50 AND array_position(kinds,NULL) IS NULL),
  record_type_ids text[] CHECK (cardinality(record_type_ids) BETWEEN 1 AND 1000 AND array_position(record_type_ids,NULL) IS NULL),
  how text NOT NULL CHECK (how IN ('ask','never')),
  -- Only while no person is in the talk.
  only_alone boolean NOT NULL,
  -- Only above this, in the smallest unit of the currency.
  above_currency text CHECK (above_currency ~ '^[A-Z]{3}$'), above_amount numeric(30,0) CHECK (above_amount>=0),
  -- Of one record type: only these steps of it, and the amount of it that the limit goes by. NULL is every step, and
  -- the amount that a step names itself.
  step_ids text[] CHECK (cardinality(step_ids) BETWEEN 1 AND 1000 AND array_position(step_ids,NULL) IS NULL),
  goes_by text CHECK (length(goes_by) BETWEEN 1 AND 300),
  -- Every step that the type had when the limit was set. One that is not here came later, and the limit is about it too.
  -- NULL beside steps: not known, so any other step may be such a one, and the AI asks first.
  step_ids_then text[] CHECK (cardinality(step_ids_then) BETWEEN 1 AND 1000 AND array_position(step_ids_then,NULL) IS NULL),
  added_by uuid NOT NULL, added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lifted_by uuid, lifted_at timestamptz,
  PRIMARY KEY (tenant_id,environment_id,limit_id),
  CHECK ((above_currency IS NULL)=(above_amount IS NULL)),
  CHECK ((step_ids IS NULL AND goes_by IS NULL) OR coalesce(cardinality(record_type_ids),0)=1),
  CHECK (goes_by IS NULL OR above_amount IS NOT NULL),
  CHECK (coalesce(step_ids<@step_ids_then,step_ids_then IS NULL)),
  CHECK ((lifted_by IS NULL)=(lifted_at IS NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX agent_limits_of_company ON platform.agent_limits(tenant_id,environment_id,company_id) WHERE lifted_at IS NULL;
ALTER TABLE platform.agent_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.agent_limits FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.agent_limits FROM PUBLIC,north_star_runtime,north_star_workflow_worker;

CREATE FUNCTION north_star_internal.agent_limit_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' AND TG_LEVEL='ROW' THEN
    IF OLD.lifted_at IS NULL AND NEW.lifted_at IS NOT NULL
      AND to_jsonb(NEW)-ARRAY['lifted_by','lifted_at']=to_jsonb(OLD)-ARRAY['lifted_by','lifted_at'] THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'agent.kept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_limit_kept() FROM PUBLIC;
CREATE TRIGGER limit_kept BEFORE UPDATE ON platform.agent_limits FOR EACH ROW EXECUTE FUNCTION north_star_internal.agent_limit_kept();
CREATE TRIGGER limit_stays BEFORE DELETE OR TRUNCATE ON platform.agent_limits
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.agent_limit_kept();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF added_by,lifted_by ON platform.agent_limits
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('added_by','lifted_by');

-- THE one place that says who may set limits: a person of this company (agent_caller refuses an AI, an automation, a
-- robot and whoever acts on a person's behalf) who is an owner of the business. The worker's login gets no answer.
CREATE FUNCTION north_star_internal.agent_limit_owner(c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'agent.limitsByOwner' USING ERRCODE='42501'; END IF;
  -- It raises for everybody else; here that has a name of its own.
  <<owner_asked>> BEGIN PERFORM north_star_internal.ai_require_owner();
    EXCEPTION WHEN raise_exception THEN RAISE EXCEPTION 'agent.limitsByOwner' USING ERRCODE='42501'; END owner_asked;
  RETURN who; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_limit_owner(uuid) FROM PUBLIC;

-- What holds now. Everybody in the company may see it: the AI of each of them is held to it.
CREATE FUNCTION platform.agent_limits_of(c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.agent_caller(c);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('limitId',l.limit_id,'kinds',l.kinds,'recordTypeIds',l.record_type_ids,'how',l.how,
      'onlyAlone',l.only_alone,'currency',l.above_currency,'amount',l.above_amount::text,
      'steps',l.step_ids,'goesBy',l.goes_by,'stepsThen',l.step_ids_then) ORDER BY l.added_at,l.limit_id),'[]') FROM platform.agent_limits l
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND l.lifted_at IS NULL); END $$;

-- Whether the caller is one who may add and lift: a page offers its buttons by this. The two below ask it again.
CREATE FUNCTION platform.agent_limits_mine(c uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.agent_limit_owner(c); RETURN true;
  EXCEPTION WHEN insufficient_privilege THEN RETURN false; END $$;

-- `which` is the key of the form: the same form sent twice adds one limit.
CREATE FUNCTION platform.agent_limit_add(c uuid,which uuid,for_kinds text[],for_types text[],do_what text,alone boolean,currency text,amount numeric,
  for_steps text[],by_amount text,steps_then text[]) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_limit_owner(c); BEGIN
  INSERT INTO platform.agent_limits(tenant_id,environment_id,company_id,limit_id,kinds,record_type_ids,how,only_alone,above_currency,above_amount,step_ids,goes_by,step_ids_then,added_by)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,which,for_kinds,for_types,do_what,alone,currency,amount,for_steps,by_amount,steps_then,who)
    ON CONFLICT (tenant_id,environment_id,limit_id) DO NOTHING;
  IF NOT EXISTS(SELECT FROM platform.agent_limits l WHERE (l.tenant_id,l.environment_id,l.company_id,l.limit_id,l.added_by)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,which,who)
    AND (l.kinds,l.record_type_ids,l.how,l.only_alone,l.above_currency,l.above_amount,l.step_ids,l.goes_by,l.step_ids_then)
      IS NOT DISTINCT FROM (for_kinds,for_types,do_what,alone,currency,amount,for_steps,by_amount,steps_then))
    THEN RAISE EXCEPTION 'agent.limitOther' USING ERRCODE='23505'; END IF;
  RETURN which; END $$;

-- False: it is not there, or somebody lifted it before.
CREATE FUNCTION platform.agent_limit_lift(c uuid,which uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_limit_owner(c); BEGIN
  UPDATE platform.agent_limits l SET lifted_by=who,lifted_at=clock_timestamp()
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.limit_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,which)
      AND l.lifted_at IS NULL;
  RETURN FOUND; END $$;

REVOKE ALL ON FUNCTION platform.agent_limits_of(uuid),platform.agent_limits_mine(uuid),
  platform.agent_limit_add(uuid,uuid,text[],text[],text,boolean,text,numeric,text[],text,text[]),platform.agent_limit_lift(uuid,uuid) FROM PUBLIC;
-- Both: read.
GRANT EXECUTE ON FUNCTION platform.agent_limits_of(uuid) TO north_star_runtime,north_star_workflow_worker;
-- The person alone.
GRANT EXECUTE ON FUNCTION platform.agent_limits_mine(uuid),platform.agent_limit_add(uuid,uuid,text[],text[],text,boolean,text,numeric,text[],text,text[]),
  platform.agent_limit_lift(uuid,uuid) TO north_star_runtime;
