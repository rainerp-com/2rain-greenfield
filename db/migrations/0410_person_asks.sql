-- ASK-PERSON-1 (docs/execution/packets/ASK-PERSON-1.md): a run asks a person something, waits, and goes on with the answer.
--
-- The question stands where workflows ask: platform.workflow_proposals. A row wants either a yes to an act (0394), or an
-- ANSWER: then it has no act, no workflow run and no yes, one person it is asked of, and what they answered. `asked_by`
-- says who asks; it is an open kind, and one CHECK says for each which columns it has.
--
-- LOCK ORDER, for everybody: the run of the AI, then the question. No role, permission or table grant. Five functions,
-- each for one login that exists; closed in a signed-in store, as 0394.

ALTER TABLE platform.workflow_proposals DROP CONSTRAINT workflow_proposals_pkey;
ALTER TABLE platform.workflow_proposals ADD PRIMARY KEY (tenant_id,environment_id,proposal_id),
  ADD CONSTRAINT workflow_proposals_run_cursor_key UNIQUE (tenant_id,environment_id,run_id,cursor),
  DROP CONSTRAINT workflow_proposals_tenant_id_environment_id_proposal_id_key,
  ALTER COLUMN run_id DROP NOT NULL, ALTER COLUMN cursor DROP NOT NULL, ALTER COLUMN workflow_id DROP NOT NULL,
  ALTER COLUMN act DROP NOT NULL, ALTER COLUMN record_type DROP NOT NULL, ALTER COLUMN record_id DROP NOT NULL,
  ALTER COLUMN fence DROP NOT NULL, ALTER COLUMN plan DROP NOT NULL, ALTER COLUMN plan_digest DROP NOT NULL,
  ADD COLUMN asked_by text NOT NULL DEFAULT 'workflow',
  ADD COLUMN agent_run_id uuid,
  ADD COLUMN asked_of uuid,
  -- The question, the kind of its answer and what may be chosen. Its words are erased with the chat that asked.
  ADD COLUMN ask_body jsonb CHECK (jsonb_typeof(ask_body)='object' AND octet_length(ask_body::text)<=20000),
  -- Until when an answer counts, in milliseconds on the clock of the runs.
  ADD COLUMN until_at bigint,
  ADD COLUMN answer jsonb CHECK (jsonb_typeof(answer)='object' AND octet_length(answer::text)<=20000),
  -- The run has noted the answer, or never will.
  ADD COLUMN heard boolean NOT NULL DEFAULT false,
  ADD FOREIGN KEY (tenant_id,environment_id,agent_run_id) REFERENCES platform.agent_runs (tenant_id,environment_id,run_id),
  DROP CONSTRAINT workflow_proposals_status_check, DROP CONSTRAINT workflow_proposals_reason_check,
  ADD CONSTRAINT workflow_proposals_status_check CHECK (status IN ('open','done','declined','withdrawn','lapsed','answered')),
  ADD CONSTRAINT workflow_proposals_reason_check CHECK (reason IN ('run-ended','run-stopped','run-failed','run-suspended','no-reply','left')),
  -- Every kind names its own: what comes out as unknown would pass a CHECK.
  ADD CONSTRAINT workflow_proposals_asker_check CHECK (CASE asked_by
    WHEN 'workflow' THEN run_id IS NOT NULL AND cursor IS NOT NULL AND workflow_id IS NOT NULL AND act IS NOT NULL
      AND record_type IS NOT NULL AND record_id IS NOT NULL AND plan IS NOT NULL AND plan_digest IS NOT NULL AND fence IS NOT NULL
      AND agent_run_id IS NULL AND asked_of IS NULL AND ask_body IS NULL AND until_at IS NULL AND answer IS NULL
      AND status IS DISTINCT FROM 'answered'
    WHEN 'agent' THEN agent_run_id IS NOT NULL AND asked_of IS NOT NULL AND ask_body IS NOT NULL AND until_at IS NOT NULL
      AND run_id IS NULL AND cursor IS NULL AND workflow_id IS NULL AND act IS NULL AND plan IS NULL AND plan_digest IS NULL
      AND fence IS NULL AND note IS NULL AND made_type IS NULL AND made_id IS NULL AND change_document_id IS NULL
      AND taken_xid IS NULL AND taken_seen IS NULL AND status IN ('open','withdrawn','lapsed','answered')
      -- Only the one who was asked ever answered it.
      AND (status='answered')=(answer IS NOT NULL)
      AND (answer IS NULL OR (answered_at IS NOT NULL AND answered_by IS NOT NULL AND answered_by=asked_of))
    ELSE false END);
CREATE INDEX workflow_proposals_asked_idx ON platform.workflow_proposals (tenant_id,environment_id,asked_of,proposed_at)
  WHERE status='open' AND asked_of IS NOT NULL;
CREATE INDEX workflow_proposals_agent_idx ON platform.workflow_proposals (tenant_id,environment_id,agent_run_id)
  WHERE agent_run_id IS NOT NULL;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF asked_of ON platform.workflow_proposals
  FOR EACH ROW WHEN (NEW.asked_of IS NOT NULL) EXECUTE FUNCTION north_star_internal.standing_never_a_person('asked_of');

-- A person who works in this company today: a live role that reaches it, and no account that was closed.
CREATE FUNCTION north_star_internal.person_works_in(t uuid,e uuid,c uuid,p uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.revoked_at IS NULL AND r.revoked_at IS NULL
        AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c))
    AND NOT north_star_internal.is_not_a_person(t,e,p)
    AND NOT EXISTS (SELECT FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id,s.principal_id)=(t,e,p) AND s.status<>'active')
$$;
-- Somebody who can be asked: they work here, and can sign in.
CREATE FUNCTION north_star_internal.person_askable(t uuid,e uuid,c uuid,p uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.person_works_in(t,e,c,p) AND EXISTS (SELECT FROM platform.staff_accounts s
    WHERE (s.tenant_id,s.environment_id,s.principal_id,s.status)=(t,e,p,'active')) $$;
-- What a yes to an answer is bound to: the question and its choices, by when, who asks and who is asked.
CREATE FUNCTION north_star_internal.person_ask_digest(q platform.workflow_proposals) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(q.proposal_id,q.ask_body,q.until_at,q.agent_run_id,q.asked_of)::text,'UTF8')),'hex') $$;
CREATE FUNCTION north_star_internal.person_asks_closed() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$ SELECT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') $$;

-- The people whom a run may ask, by name: who works in its company and has a name here, but its own person. At most 50.
CREATE FUNCTION platform.agent_run_people(run uuid,looked_for text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs; BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  h:=north_star_internal.agent_run_of(run,NULL,false);
  IF h.run_id IS NULL OR north_star_internal.person_asks_closed() THEN RETURN '[]'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('personId',f.principal_id,'name',f.display_name) ORDER BY f.display_name,f.principal_id)
    FROM (SELECT s.principal_id,s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id)=(h.tenant_id,h.environment_id)
        AND s.principal_id<>h.owner_principal_id AND strpos(lower(s.display_name),lower(btrim(looked_for)))>0
        AND north_star_internal.person_askable(h.tenant_id,h.environment_id,h.company_id,s.principal_id)
      ORDER BY lower(s.display_name)<>lower(btrim(looked_for)),s.display_name,s.principal_id LIMIT 50) f),'[]'); END $$;

-- Puts a question in one person's list, in the transaction in which the run began to wait for it. The wait is one for a
-- person, never one for a yes. `asked` false: `gone`, they cannot be asked here now; `many`, 100 questions of assistants
-- of this company wait for them already.
CREATE FUNCTION platform.agent_run_ask(run uuid,ask uuid,person uuid,body jsonb,until_ms bigint) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs; many integer; oldest timestamptz; BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  h:=north_star_internal.agent_run_of(run,NULL,true);
  IF h.run_id IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  IF jsonb_typeof(body) IS DISTINCT FROM 'object' OR until_ms IS NULL OR h.status<>'open'
    OR NOT EXISTS (SELECT FROM platform.agent_run_events v WHERE (v.tenant_id,v.environment_id,v.run_id,v.kind)=(h.tenant_id,h.environment_id,run,'waits')
      AND v.data->>'waitId'=ask::text AND v.data#>>'{for,kind}'='person' AND v.data#>>'{for,taskId}'=ask::text AND v.data->'until'=to_jsonb(until_ms))
    THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
  IF north_star_internal.person_asks_closed() OR person=h.owner_principal_id
    OR NOT north_star_internal.person_askable(h.tenant_id,h.environment_id,h.company_id,person) THEN RETURN '{"asked":false,"why":"gone"}'; END IF;
  -- Two runs that ask the same person at once count each other.
  PERFORM pg_advisory_xact_lock(hashtextextended('person_asks:'||h.tenant_id||':'||h.environment_id||':'||person,0));
  SELECT count(*),min(q.proposed_at) INTO many,oldest FROM platform.workflow_proposals q
    WHERE (q.tenant_id,q.environment_id,q.company_id,q.asked_of,q.status,q.asked_by)=(h.tenant_id,h.environment_id,h.company_id,person,'open','agent');
  IF many<100 THEN
    INSERT INTO platform.workflow_proposals (tenant_id,environment_id,proposal_id,company_id,asked_by,agent_run_id,asked_of,until_at,ask_body)
      VALUES (h.tenant_id,h.environment_id,ask,h.company_id,'agent',run,person,until_ms,body); END IF;
  RETURN jsonb_build_object('asked',many<100,'why','many','open',many,'oldestDays',floor(extract(epoch FROM clock_timestamp()-oldest)/86400)::integer); END $$;

-- What a run has to note of its questions: what was answered, and whom it asked that is not here any more. A run whose own
-- person is not here any more asks nothing: its questions are taken back.
CREATE FUNCTION platform.agent_run_asks(run uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h platform.agent_runs; BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  h:=north_star_internal.agent_run_of(run,NULL,true);
  IF h.run_id IS NULL THEN RETURN '[]'; END IF;
  IF NOT north_star_internal.person_works_in(h.tenant_id,h.environment_id,h.company_id,h.owner_principal_id) THEN
    UPDATE platform.workflow_proposals q SET status='withdrawn',heard=true
      WHERE (q.tenant_id,q.environment_id,q.agent_run_id,q.status)=(h.tenant_id,h.environment_id,h.run_id,'open'); END IF;
  RETURN coalesce((SELECT jsonb_agg(CASE q.status WHEN 'answered' THEN jsonb_build_object('askId',q.proposal_id,'answer',q.answer,
        'at',floor(extract(epoch FROM q.answered_at)*1000)::bigint) ELSE jsonb_build_object('askId',q.proposal_id) END ORDER BY q.answered_at,q.proposal_id)
    FROM platform.workflow_proposals q WHERE (q.tenant_id,q.environment_id,q.agent_run_id)=(h.tenant_id,h.environment_id,h.run_id) AND NOT q.heard
      AND (q.status='answered' OR (q.status='open' AND q.until_at>north_star_internal.agent_clock()
        AND NOT north_star_internal.person_askable(q.tenant_id,q.environment_id,q.company_id,q.asked_of)))),'[]'); END $$;

-- The run notes an answer that stands in the list, once and with the moment it was given; or that whom it asked is not
-- here any more. Never a yes: it is taken as an answer only, and only for a wait for a person.
CREATE FUNCTION north_star_internal.agent_ask_heard(run uuid,said jsonb) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE q platform.workflow_proposals; BEGIN
  IF said->>'answer' IS DISTINCT FROM 'answered' OR said->>'plan' IS NOT NULL THEN RETURN false; END IF;
  SELECT * INTO q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id,x.agent_run_id)
    =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),(said->>'waitId')::uuid,run) FOR UPDATE;
  IF q.proposal_id IS NULL OR q.heard OR NOT EXISTS (SELECT FROM platform.agent_run_events v WHERE (v.tenant_id,v.environment_id,v.run_id,v.kind)
      =(q.tenant_id,q.environment_id,run,'waits') AND v.data->>'waitId'=said->>'waitId' AND v.data#>>'{for,kind}'='person') THEN RETURN false; END IF;
  IF q.status='answered' AND floor(extract(epoch FROM q.answered_at)*1000)::bigint=(said->>'givenAt')::bigint THEN
    UPDATE platform.workflow_proposals x SET heard=true WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(q.tenant_id,q.environment_id,q.proposal_id);
    RETURN true; END IF;
  IF q.status='open' AND said->>'givenAt' IS NULL AND NOT north_star_internal.person_askable(q.tenant_id,q.environment_id,q.company_id,q.asked_of) THEN
    UPDATE platform.workflow_proposals x SET heard=true,status='lapsed',reason='left'
      WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(q.tenant_id,q.environment_id,q.proposal_id);
    RETURN true; END IF;
  RETURN false; END $$;

-- What is asked of the signed-in person in the companies where they work today: what is open, or one that is named.
CREATE FUNCTION platform.person_asks(c uuid,only_ask uuid) RETURNS TABLE (ask_id uuid,company_id uuid,body jsonb,digest text,status text,
  asked_at timestamptz,until_at timestamptz,by_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT q.proposal_id,q.company_id,q.ask_body,north_star_internal.person_ask_digest(q),
      CASE WHEN q.status='open' AND q.until_at<=north_star_internal.agent_clock() THEN 'lapsed' ELSE q.status END,
      q.proposed_at,to_timestamp(q.until_at/1000.0),
      (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id,s.principal_id)
        =(r.tenant_id,r.environment_id,r.owner_principal_id))
    FROM platform.workflow_proposals q JOIN platform.agent_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(q.tenant_id,q.environment_id,q.agent_run_id)
   WHERE (q.tenant_id,q.environment_id,q.asked_of)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
       nullif(current_setting('north_star.principal_id',true),'')::uuid)
     AND session_user='north_star_runtime' AND coalesce(current_setting('north_star.ai_issuance_id',true),'')=''
     AND coalesce(current_setting('north_star.standing_authority_id',true),'')='' AND NOT north_star_internal.person_asks_closed()
     AND north_star_internal.person_askable(q.tenant_id,q.environment_id,q.company_id,q.asked_of)
     AND (c IS NULL OR q.company_id=c)
     AND CASE WHEN only_ask IS NULL THEN q.status='open' AND q.until_at>north_star_internal.agent_clock() ELSE q.proposal_id=only_ask END
   ORDER BY q.proposed_at,q.proposal_id LIMIT 501
$$;

-- The answer, by the person asked and nobody else. It says how the question stands: 'answered' by this very press is 'now'.
CREATE FUNCTION platform.person_ask_answer(ask uuid,digest text,said jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); who uuid;
  q platform.workflow_proposals; r platform.agent_runs; BEGIN
  IF north_star_internal.person_asks_closed() THEN RETURN 'closed'; END IF;
  PERFORM north_star_internal.agent_may_lock();
  -- The run first. What is asked, of whom and where never changes, so it may be read before.
  SELECT * INTO q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id,x.asked_by)=(tn,en,ask,'agent');
  IF q.proposal_id IS NULL THEN RETURN 'refused'; END IF;
  who:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  IF session_user<>'north_star_runtime' OR coalesce(current_setting('north_star.ai_issuance_id',true),'')<>''
    OR coalesce(current_setting('north_star.standing_authority_id',true),'')<>'' OR who IS DISTINCT FROM q.asked_of THEN RETURN 'refused'; END IF;
  SELECT * INTO STRICT r FROM platform.agent_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(tn,en,q.agent_run_id) FOR UPDATE;
  SELECT * INTO STRICT q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,ask) FOR UPDATE;
  -- Asked when the run is held, so a right that went away meanwhile is gone.
  IF NOT north_star_internal.person_askable(tn,en,q.company_id,who) THEN RETURN 'refused'; END IF;
  IF q.status<>'open' THEN RETURN q.status; END IF;
  IF r.status NOT IN ('open','paused') THEN RETURN 'withdrawn'; END IF;
  IF q.until_at<=north_star_internal.agent_clock() THEN RETURN 'lapsed'; END IF;
  IF north_star_internal.person_ask_digest(q) IS DISTINCT FROM digest OR jsonb_typeof(said) IS DISTINCT FROM 'object' THEN RETURN 'changed'; END IF;
  UPDATE platform.workflow_proposals x SET status='answered',answer=said,answered_by=who,answered_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,ask);
  -- A worker looks at it now; `agent_run_wakes` works out when.
  UPDATE platform.agent_runs x SET next_at=x.next_at WHERE (x.tenant_id,x.environment_id,x.run_id)=(tn,en,r.run_id);
  RETURN 'now'; END $$;

-- An answer that the run has not noted keeps it due, and an open question at least once a day, whatever a worker that did not know of it writes meanwhile.
CREATE FUNCTION north_star_internal.agent_run_wakes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NEW.status IN ('open','paused','stopping') AND EXISTS (SELECT FROM platform.workflow_proposals q
      WHERE (q.tenant_id,q.environment_id,q.agent_run_id,q.status)=(NEW.tenant_id,NEW.environment_id,NEW.run_id,'answered') AND NOT q.heard) THEN
    NEW.next_at:=least(NEW.next_at,north_star_internal.agent_clock());
  -- Once a day somebody looks whether everybody is still here.
  ELSIF NEW.status IN ('open','paused') AND EXISTS (SELECT FROM platform.workflow_proposals q
      WHERE (q.tenant_id,q.environment_id,q.agent_run_id,q.status)=(NEW.tenant_id,NEW.environment_id,NEW.run_id,'open')) THEN
    NEW.next_at:=least(NEW.next_at,north_star_internal.agent_clock()+86400000); END IF;
  RETURN NEW; END $$;
CREATE TRIGGER run_wakes BEFORE UPDATE OF next_at ON platform.agent_runs FOR EACH ROW EXECUTE FUNCTION north_star_internal.agent_run_wakes();

-- However a wait ends without an answer, its question ends with it, in the same transaction.
CREATE FUNCTION north_star_internal.agent_ask_over() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NEW.kind='ended' THEN
    UPDATE platform.workflow_proposals q SET status=CASE q.status WHEN 'open' THEN 'lapsed' ELSE q.status END,heard=true,
        reason=CASE WHEN q.status<>'open' THEN q.reason WHEN NEW.data->>'end'='stopped' THEN 'run-stopped' WHEN NEW.data->>'end'='failed' THEN 'run-failed' ELSE 'run-ended' END
      WHERE (q.tenant_id,q.environment_id,q.agent_run_id)=(NEW.tenant_id,NEW.environment_id,NEW.run_id) AND NOT q.heard;
    RETURN NULL; END IF;
  -- It was answered in time: that is noted, never that nobody replied.
  IF EXISTS (SELECT FROM platform.workflow_proposals q WHERE (q.tenant_id,q.environment_id,q.agent_run_id,q.proposal_id::text,q.status)
      =(NEW.tenant_id,NEW.environment_id,NEW.run_id,NEW.data->>'waitId','answered')) THEN RAISE EXCEPTION 'agent.sequence' USING ERRCODE='40001'; END IF;
  UPDATE platform.workflow_proposals q SET heard=true,status=CASE NEW.kind WHEN 'timeUp' THEN 'lapsed' ELSE 'withdrawn' END,
      reason=CASE NEW.kind WHEN 'timeUp' THEN 'no-reply' END
    WHERE (q.tenant_id,q.environment_id,q.agent_run_id,q.proposal_id::text,q.status)=(NEW.tenant_id,NEW.environment_id,NEW.run_id,NEW.data->>'waitId','open');
  RETURN NULL; END $$;
CREATE TRIGGER ask_over AFTER INSERT ON platform.agent_run_events FOR EACH ROW WHEN (NEW.kind IN ('timeUp','waitDropped','ended'))
  EXECUTE FUNCTION north_star_internal.agent_ask_over();

-- Bodies changed, each at one place of its text. The definition stays that of the migration that wrote it.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      -- An answer to such a question: the worker notes the one that stands in the list. The run's own person never gives it.
      ('agent_run_append',$a$        WHEN person THEN k IN ('said',$a$,
        $b$        WHEN k='answered' AND EXISTS (SELECT FROM platform.workflow_proposals q WHERE (q.tenant_id,q.environment_id,q.agent_run_id,q.proposal_id::text)
            =(tn,en,run,one#>>'{data,waitId}')) THEN NOT person
          AND north_star_internal.agent_ask_heard(run,one->'data')
        WHEN person THEN k IN ('said',$b$),
      ('agent_run_erase',$a$  GET DIAGNOSTICS erased=ROW_COUNT;$a$,
        $b$  GET DIAGNOSTICS erased=ROW_COUNT;
  UPDATE platform.workflow_proposals q SET ask_body='{}',answer=CASE WHEN q.answer IS NOT NULL THEN '{}'::jsonb END
    FROM platform.agent_runs r WHERE (r.tenant_id,r.environment_id)=(h.tenant_id,h.environment_id) AND (r.run_id=h.run_id OR r.lead_run_id=h.run_id)
      AND (q.tenant_id,q.environment_id,q.agent_run_id)=(r.tenant_id,r.environment_id,r.run_id);$b$),
      ('workflow_proposal_rows',$a$     AND CASE WHEN only_proposal IS NOT NULL THEN p.proposal_id=only_proposal$a$,
        $b$     AND p.asked_by='workflow'
     AND CASE WHEN only_proposal IS NOT NULL THEN p.proposal_id=only_proposal$b$),
      ('workflow_unanswerable',$a$WHERE (p.tenant_id,p.environment_id,p.status)=(t,e,'open')$a$,
        $b$WHERE (p.tenant_id,p.environment_id,p.status,p.asked_by)=(t,e,'open','workflow')$b$)) AS x(routine,was,becomes) LOOP
    said:=pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace='platform'::regnamespace AND p.proname=one.routine));
    IF length(said)-length(replace(said,one.was,'')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'ASK-PERSON-1: % is not the text this change was written for',one.routine; END IF;
    EXECUTE replace(said,one.was,one.becomes); END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.person_works_in(uuid,uuid,uuid,uuid),north_star_internal.person_asks_closed(),
  north_star_internal.person_askable(uuid,uuid,uuid,uuid),
  north_star_internal.person_ask_digest(platform.workflow_proposals),north_star_internal.agent_ask_heard(uuid,jsonb),north_star_internal.agent_run_wakes(),north_star_internal.agent_ask_over(),
  platform.agent_run_people(uuid,text),platform.agent_run_ask(uuid,uuid,uuid,jsonb,bigint),platform.agent_run_asks(uuid),
  platform.person_asks(uuid,uuid),platform.person_ask_answer(uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.agent_run_people(uuid,text),platform.agent_run_ask(uuid,uuid,uuid,jsonb,bigint),
  platform.agent_run_asks(uuid) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION platform.person_asks(uuid,uuid),platform.person_ask_answer(uuid,text,jsonb) TO north_star_runtime;
