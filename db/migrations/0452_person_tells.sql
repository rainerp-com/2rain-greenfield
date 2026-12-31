-- AI-SEND-1, slice 1 (docs/execution/packets/AI-SEND-1.md): a message to a colleague, and a limit of the AI with a number.
--
-- A message stands where questions stand: platform.workflow_proposals. It is of a kind of its own, `tells`: from whom
-- (`told_by`), to whom, the words, the record it is about if any, and the chat whose AI wrote it if one did. It waits for no
-- answer but that it was read, holds no chat up and has no end; that chat may be erased or gone, for the message is the
-- receiver's by then. So the chat stands in its body and not in `agent_run_id`, by which a chat keeps and loses its questions.
--
-- No table, login, role, permission or right on a table. One new function, for the login of the pages; closed in a
-- signed-in store, as 0423.

ALTER TABLE platform.workflow_proposals
  -- Who sent a message: always the signed-in person, also where their AI wrote it.
  ADD COLUMN told_by uuid,
  DROP CONSTRAINT workflow_proposals_asker_check,
  -- The one text of all four kinds (0423, 0450 and this): nothing that only another kind has may stand in any of them.
  ADD CONSTRAINT workflow_proposals_asker_check CHECK (CASE asked_by
    WHEN 'workflow' THEN run_id IS NOT NULL AND cursor IS NOT NULL AND workflow_id IS NOT NULL AND act IS NOT NULL
      AND record_type IS NOT NULL AND record_id IS NOT NULL AND plan IS NOT NULL AND plan_digest IS NOT NULL AND fence IS NOT NULL
      AND num_nonnulls(agent_run_id, asked_of, ask_body, until_at, answer, told_by) = 0
      AND num_nonnulls(connection_id, asked_with, ask_key, taken_back_key, app_input, app_says, app_seen, contract_digest) = 0
      AND status IS DISTINCT FROM 'answered' AND (reason IS NULL OR reason LIKE 'run-%')
    WHEN 'agent' THEN agent_run_id IS NOT NULL AND asked_of IS NOT NULL AND ask_body IS NOT NULL AND until_at IS NOT NULL
      AND num_nonnulls(run_id, cursor, workflow_id, act, plan, plan_digest, fence, note, made_type, made_id, change_document_id, taken_xid, taken_seen, told_by) = 0
      AND num_nonnulls(connection_id, asked_with, ask_key, taken_back_key, app_input, app_says, app_seen, contract_digest) = 0
      AND status IN ('open', 'withdrawn', 'lapsed', 'answered') AND (reason IS NULL OR reason LIKE 'run-%' OR reason IN ('no-reply', 'left'))
      -- Only the one who was asked ever answered it.
      AND (status = 'answered') = (answer IS NOT NULL)
      AND (answer IS NULL OR (answered_at IS NOT NULL AND answered_by IS NOT NULL AND answered_by = asked_of))
    WHEN 'app' THEN num_nonnulls(connection_id, asked_with, ask_key, app_input, app_seen, contract_digest, until_at, act, record_type) = 9
      AND num_nonnulls(run_id, cursor, workflow_id, plan, plan_digest, fence, agent_run_id, asked_of, ask_body, answer, told_by) = 0
      AND status IS DISTINCT FROM 'answered'
      AND (record_id IS NULL OR jsonb_array_length(app_seen) > 0)
      AND (reason IS NULL OR reason IN ('app-off', 'key-ended', 'right-lost', 'contract-changed', 'too-old'))
    WHEN 'tells' THEN told_by IS NOT NULL AND asked_of IS NOT NULL AND told_by<>asked_of AND ask_body IS NOT NULL
      AND coalesce(length(ask_body->>'words') BETWEEN 1 AND 4000,false) AND (record_type IS NULL)=(record_id IS NULL) AND heard
      AND num_nonnulls(agent_run_id, until_at, run_id, cursor, workflow_id, act, plan, plan_digest, fence, note, made_type, made_id, change_document_id, taken_xid, taken_seen, reason) = 0
      AND num_nonnulls(connection_id, asked_with, ask_key, taken_back_key, app_input, app_says, app_seen, contract_digest) = 0
      AND status IN ('open','answered')
      -- Read by the one it was sent to, and that is all that can become of it.
      AND (status='answered')=(answer IS NOT NULL) AND (answer IS NULL OR answer='{"how":"read"}')
      AND (answer IS NULL OR (answered_at IS NOT NULL AND answered_by IS NOT NULL AND answered_by=asked_of))
    ELSE false END);

-- The guard of 0423 on whom something is put to, and now on who sent it too: never a machine.
DROP TRIGGER standing_never_a_person ON platform.workflow_proposals;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF asked_of,told_by ON platform.workflow_proposals
  FOR EACH ROW WHEN (NEW.asked_of IS NOT NULL OR NEW.told_by IS NOT NULL)
  EXECUTE FUNCTION north_star_internal.standing_never_a_person('asked_of','told_by');

-- One message of the signed-in person into the list of one colleague of the same company, once for each `tell`.
-- `person` NULL writes nothing: with a key it says whether this person's message of that key went, and nothing else;
-- without one, who there is to write to, by name (`who`: a part of a name, or an ID), at most 50, as `agent_run_people`
-- says it to the AI of the same person.
-- `chat`: an AI wrote it. That is no word of the caller: it holds only under the key of a writing step that the worker
-- began in that very chat of theirs, and that has not ended (0421: only the worker writes `stepBegan`).
CREATE FUNCTION platform.person_tell(c uuid,tell uuid,person uuid,said jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); who uuid;
  q platform.workflow_proposals; h platform.agent_runs; step platform.agent_run_events; k text; body jsonb; BEGIN
  IF north_star_internal.person_asks_closed() THEN RETURN '{"stands":"closed"}'; END IF;
  -- Whether a message went is said to whoever sent it, also when they have left since: a step that was begun has to end.
  IF tell IS NOT NULL AND person IS NULL THEN
    IF session_user<>'north_star_runtime' OR coalesce(current_setting('north_star.ai_issuance_id',true),'')<>''
      OR coalesce(current_setting('north_star.standing_authority_id',true),'')<>'' THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
    RETURN jsonb_build_object('stands',CASE WHEN EXISTS (SELECT FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id,x.asked_by,x.told_by,x.company_id)
      =(tn,en,tell,'tells',nullif(current_setting('north_star.principal_id',true),'')::uuid,c)) THEN 'earlier' ELSE 'none' END); END IF;
  -- A person of this company; never an AI, an automation, a robot or somebody for one. The worker gets NULL there.
  who:=north_star_internal.agent_caller(c);
  IF who IS NULL OR (tell IS NULL AND person IS NOT NULL) OR NOT north_star_internal.person_works_in(tn,en,c,who) THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  IF person IS NULL THEN
    RETURN jsonb_build_object('stands','none','people',coalesce((
      SELECT jsonb_agg(jsonb_build_object('personId',f.principal_id,'name',f.display_name) ORDER BY f.display_name,f.principal_id)
      FROM (SELECT s.principal_id,s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id)=(tn,en)
          AND s.principal_id<>who AND (s.principal_id::text=said->>'who' OR strpos(lower(s.display_name),lower(btrim(coalesce(said->>'who',''))))>0)
          AND north_star_internal.person_askable(tn,en,c,s.principal_id)
        ORDER BY s.principal_id::text IS DISTINCT FROM said->>'who',lower(s.display_name)<>lower(btrim(coalesce(said->>'who',''))),
          s.display_name,s.principal_id LIMIT 50) f),'[]')); END IF;
  PERFORM north_star_internal.agent_may_lock();
  SELECT * INTO q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,tell);
  body:=jsonb_build_object('words',btrim(said->>'words',E' \t\r\n'))||CASE WHEN said->>'chat' IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('chat',(said->>'chat')::uuid) END;
  IF q.proposal_id IS NULL THEN
    IF body->>'chat' IS NOT NULL THEN
      h:=north_star_internal.agent_run_of((body->>'chat')::uuid,c,false);
      -- One write at a time, so the newest that began is the one under way; its key is worked out as in `runStepKey`.
      SELECT * INTO step FROM platform.agent_run_events v WHERE (v.tenant_id,v.environment_id,v.run_id,v.kind)=(tn,en,h.run_id,'stepBegan')
        AND v.data->'writes'='true' ORDER BY v.seq DESC LIMIT 1;
      k:=encode(sha256(convert_to(h.run_id::text,'UTF8')||'\x00'::bytea||convert_to(step.data->>'no','UTF8')),'hex');
      IF step.run_id IS NULL OR tell::text IS DISTINCT FROM substr(k,1,8)||'-'||substr(k,9,4)||'-4'||substr(k,14,3)||'-8'||substr(k,18,3)||'-'||substr(k,21,12)
        OR EXISTS (SELECT FROM platform.agent_run_events v WHERE (v.tenant_id,v.environment_id,v.run_id)=(tn,en,h.run_id) AND v.seq>step.seq
          AND v.kind IN ('stepEnded','lookedUp') AND v.data->'no'=step.data->'no')
        THEN RAISE EXCEPTION 'agent.notYours' USING ERRCODE='42501'; END IF; END IF;
    IF person=who OR NOT north_star_internal.person_askable(tn,en,c,person) THEN RETURN '{"stands":"gone"}'; END IF;
    INSERT INTO platform.workflow_proposals (tenant_id,environment_id,proposal_id,company_id,asked_by,told_by,asked_of,record_type,record_id,ask_body,heard)
      VALUES (tn,en,tell,c,'tells',who,person,said->>'recordType',(said->>'recordId')::uuid,body,true) ON CONFLICT DO NOTHING;
    IF FOUND THEN RETURN '{"stands":"now"}'; END IF;
    -- The same form at the same moment.
    SELECT * INTO STRICT q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,tell); END IF;
  IF (q.asked_by,q.told_by,q.company_id,q.asked_of,q.ask_body,q.record_type,q.record_id)
    IS DISTINCT FROM ('tells',who,c,person,body,said->>'recordType',(said->>'recordId')::uuid) THEN RAISE EXCEPTION 'agent.tellOther' USING ERRCODE='23505'; END IF;
  RETURN '{"stands":"earlier"}'; END $$;

-- What is put to the signed-in person in the companies where they work today, questions and messages: what is open, or one
-- that is named. Too many of one kind leave out none of the other. A message says who sent it and whether their AI wrote
-- it, and not in which chat.
CREATE OR REPLACE FUNCTION platform.person_asks(c uuid,only_ask uuid) RETURNS TABLE (ask_id uuid,company_id uuid,body jsonb,digest text,status text,
  asked_at timestamptz,until_at timestamptz,by_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.proposal_id,f.company_id,f.body,f.digest,f.status,f.proposed_at,f.until_at,f.by_name FROM (
    SELECT q.proposal_id,q.company_id,q.proposed_at,
      CASE q.asked_by WHEN 'tells' THEN jsonb_build_object('kind','read','question',q.ask_body->>'words','byAi',q.ask_body->>'chat' IS NOT NULL,
        'recordType',q.record_type,'recordId',q.record_id) ELSE q.ask_body END AS body,
      north_star_internal.person_ask_digest(q) AS digest,
      CASE WHEN q.status='open' AND q.until_at<=north_star_internal.agent_clock() THEN 'lapsed' ELSE q.status END AS status,
      to_timestamp(q.until_at/1000.0) AS until_at,
      (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.environment_id,s.principal_id)
        =(q.tenant_id,q.environment_id,coalesce(q.told_by,r.owner_principal_id))) AS by_name,
      row_number() OVER (PARTITION BY q.asked_by ORDER BY q.proposed_at,q.proposal_id) AS nth
    FROM platform.workflow_proposals q LEFT JOIN platform.agent_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(q.tenant_id,q.environment_id,q.agent_run_id)
   WHERE (q.tenant_id,q.environment_id,q.asked_of)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
       nullif(current_setting('north_star.principal_id',true),'')::uuid)
     AND q.asked_by IN ('agent','tells')
     AND session_user='north_star_runtime' AND coalesce(current_setting('north_star.ai_issuance_id',true),'')=''
     AND coalesce(current_setting('north_star.standing_authority_id',true),'')='' AND NOT north_star_internal.person_asks_closed()
     AND north_star_internal.person_askable(q.tenant_id,q.environment_id,q.company_id,q.asked_of)
     AND (c IS NULL OR q.company_id=c)
     AND CASE WHEN only_ask IS NULL THEN q.status='open' AND (q.until_at IS NULL OR q.until_at>north_star_internal.agent_clock()) ELSE q.proposal_id=only_ask END) f
   WHERE f.nth<=501 ORDER BY f.proposed_at,f.proposal_id
$$;

-- The answer, by the person asked and nobody else; of a message only that it was read. It says how it stands: 'answered' by
-- this very press is 'now'.
CREATE OR REPLACE FUNCTION platform.person_ask_answer(ask uuid,digest text,said jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id(); who uuid;
  q platform.workflow_proposals; r platform.agent_runs; BEGIN
  IF north_star_internal.person_asks_closed() THEN RETURN 'closed'; END IF;
  PERFORM north_star_internal.agent_may_lock();
  -- The run first, where there is one. What is asked, of whom and where never changes, so it may be read before.
  SELECT * INTO q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,ask) AND x.asked_by IN ('agent','tells');
  IF q.proposal_id IS NULL THEN RETURN 'refused'; END IF;
  who:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  IF session_user<>'north_star_runtime' OR coalesce(current_setting('north_star.ai_issuance_id',true),'')<>''
    OR coalesce(current_setting('north_star.standing_authority_id',true),'')<>'' OR who IS DISTINCT FROM q.asked_of THEN RETURN 'refused'; END IF;
  IF q.asked_by='agent' THEN
    SELECT * INTO STRICT r FROM platform.agent_runs x WHERE (x.tenant_id,x.environment_id,x.run_id)=(tn,en,q.agent_run_id) FOR UPDATE; END IF;
  SELECT * INTO STRICT q FROM platform.workflow_proposals x WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,ask) FOR UPDATE;
  -- Asked when it is held, so a right that went away meanwhile is gone.
  IF NOT north_star_internal.person_askable(tn,en,q.company_id,who) THEN RETURN 'refused'; END IF;
  IF q.status<>'open' THEN RETURN q.status; END IF;
  IF q.asked_by='agent' THEN
    IF r.status NOT IN ('open','paused') THEN RETURN 'withdrawn'; END IF;
    IF q.until_at<=north_star_internal.agent_clock() THEN RETURN 'lapsed'; END IF; END IF;
  IF north_star_internal.person_ask_digest(q) IS DISTINCT FROM digest OR jsonb_typeof(said) IS DISTINCT FROM 'object'
    OR (q.asked_by='tells') IS DISTINCT FROM (said='{"how":"read"}') THEN RETURN 'changed'; END IF;
  UPDATE platform.workflow_proposals x SET status='answered',answer=said,answered_by=who,answered_at=clock_timestamp()
    WHERE (x.tenant_id,x.environment_id,x.proposal_id)=(tn,en,ask);
  IF q.asked_by='agent' THEN
    -- A worker looks at it now; `agent_run_wakes` works out when.
    UPDATE platform.agent_runs x SET next_at=x.next_at WHERE (x.tenant_id,x.environment_id,x.run_id)=(tn,en,r.run_id); END IF;
  RETURN 'now'; END $$;

-- A limit may say "more than so many", in place of an amount: records, or people who are told or asked something.
ALTER TABLE platform.agent_limits ADD COLUMN above_many integer CHECK (above_many>=1),
  ADD CONSTRAINT agent_limits_one_measure CHECK (above_many IS NULL OR above_amount IS NULL);

CREATE OR REPLACE FUNCTION platform.agent_limits_of(c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.agent_caller(c);
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('limitId',l.limit_id,'kinds',l.kinds,'recordTypeIds',l.record_type_ids,'how',l.how,
      'onlyAlone',l.only_alone,'currency',l.above_currency,'amount',l.above_amount::text,'many',l.above_many,
      'steps',l.step_ids,'goesBy',l.goes_by,'stepsThen',l.step_ids_then) ORDER BY l.added_at,l.limit_id),'[]') FROM platform.agent_limits l
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND l.lifted_at IS NULL); END $$;

-- One answer more, so the function of 0422 goes and this one stands in its place.
DROP FUNCTION platform.agent_limit_add(uuid,uuid,text[],text[],text,boolean,text,numeric,text[],text,text[]);
CREATE FUNCTION platform.agent_limit_add(c uuid,which uuid,for_kinds text[],for_types text[],do_what text,alone boolean,currency text,amount numeric,
  for_steps text[],by_amount text,steps_then text[],many integer) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_limit_owner(c); BEGIN
  INSERT INTO platform.agent_limits(tenant_id,environment_id,company_id,limit_id,kinds,record_type_ids,how,only_alone,above_currency,above_amount,above_many,step_ids,goes_by,step_ids_then,added_by)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,which,for_kinds,for_types,do_what,alone,currency,amount,many,for_steps,by_amount,steps_then,who)
    ON CONFLICT (tenant_id,environment_id,limit_id) DO NOTHING;
  IF NOT EXISTS(SELECT FROM platform.agent_limits l WHERE (l.tenant_id,l.environment_id,l.company_id,l.limit_id,l.added_by)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,which,who)
    AND (l.kinds,l.record_type_ids,l.how,l.only_alone,l.above_currency,l.above_amount,l.above_many,l.step_ids,l.goes_by,l.step_ids_then)
      IS NOT DISTINCT FROM (for_kinds,for_types,do_what,alone,currency,amount,many,for_steps,by_amount,steps_then))
    THEN RAISE EXCEPTION 'agent.limitOther' USING ERRCODE='23505'; END IF;
  RETURN which; END $$;

-- The function of 0441 as it stands there, but for one thing: an act of the AI that is about no record, as a message may be,
-- is there too, for the person it was done for and nobody else.
CREATE OR REPLACE FUNCTION platform.agent_trail_rows(c uuid,released uuid,types text[],since timestamptz,record uuid,proofs uuid[],most integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  who uuid:=north_star_internal.agent_trail_person(c); catalog jsonb; open text[]; BEGIN
  catalog:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog');
  SELECT coalesce(array_agg(r.type_id),'{}') INTO open FROM (
    SELECT q->>'sourceEntityId' AS type_id FROM jsonb_array_elements(catalog->'queries') q
      WHERE q->>'queryType'='get' AND q->>'tier'='q0' AND q->>'lifecycle'='active' AND NOT (q ? 'readModel') AND q->>'sourceEntityId'=ANY(types)
      GROUP BY 1 HAVING bool_and(north_star_internal.ledger_may(c,q->>'permissionId',q->>'sourceEntityId'))) r;
  RETURN coalesce((SELECT jsonb_agg(one.row ORDER BY one.at DESC,one.proof_id) FROM (
    SELECT t.proof_id,coalesce(y.tied_at,t.recorded_at) AS at,jsonb_build_object('proofId',t.proof_id,'kind',t.kind,'mine',t.principal_id=who,'principalId',t.principal_id,
      'runId',CASE WHEN t.principal_id=who THEN t.run_id END,'readsOf',t.reads_of,'readsThrough',t.reads_through,'operationId',t.operation_id,
      'recordTypeId',t.record_type_id,'recordId',coalesce(t.record_id,y.record_id),'revision',y.revision,'many',t.many,'under',t.under,
      'at',to_char(coalesce(y.tied_at,t.recorded_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'name',(SELECT p.display_name FROM platform.staff_accounts p WHERE (p.tenant_id,p.environment_id,p.principal_id)=(tn,en,t.principal_id)),
      'reads',(SELECT count(*) FROM platform.agent_trail_contents x WHERE (x.tenant_id,x.environment_id)=(tn,en)
        AND x.proof_id=CASE t.kind WHEN 'answer' THEN t.proof_id ELSE t.reads_of END AND (t.kind='answer' OR x.part<=t.reads_through))) AS row
    FROM platform.agent_trail t LEFT JOIN LATERAL (SELECT x.* FROM platform.agent_trail_ties x
        WHERE (x.tenant_id,x.environment_id,x.proof_id)=(t.tenant_id,t.environment_id,t.proof_id)
        ORDER BY (x.action_id=t.operation_id) DESC,x.tied_at LIMIT 1) y ON true
      WHERE (t.tenant_id,t.environment_id)=(tn,en) AND t.recorded_at>=since
        -- One that the guard made knows no company and no type: the caller opens its record as whoever looks, or drops it.
        AND (t.company_id=c OR (t.company_id IS NULL AND t.record_id IS NOT NULL))
        AND (record IS NULL OR record IN (t.record_id,y.record_id))
        AND (proofs IS NULL OR t.proof_id=ANY(proofs))
        AND CASE t.kind WHEN 'answer' THEN t.principal_id=who AND record IS NULL
          ELSE y.proof_id IS NOT NULL AND (t.record_type_id=ANY(open) OR t.company_id IS NULL
            -- About no record: no right to a type says who may know of it, so only whoever it was done for.
            OR (t.record_type_id IS NULL AND t.principal_id=who)) END
      ORDER BY 2 DESC,1 LIMIT least(greatest(most,1),5000)) one),'[]'); END $$;

REVOKE ALL ON FUNCTION platform.person_tell(uuid,uuid,uuid,jsonb),
  platform.agent_limit_add(uuid,uuid,text[],text[],text,boolean,text,numeric,text[],text,text[],integer) FROM PUBLIC;
-- The signed-in person alone, never the worker.
GRANT EXECUTE ON FUNCTION platform.person_tell(uuid,uuid,uuid,jsonb),
  platform.agent_limit_add(uuid,uuid,text[],text[],text,boolean,text,numeric,text[],text,text[],integer) TO north_star_runtime;

-- The guard of the proof as 0441 has it, and one line wider: a file is brought in and taken back as a file is, also by
-- the assistant. A person's own press names no proof and is not touched.
CREATE OR REPLACE FUNCTION north_star_internal.agent_trail_tie() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE named text:=nullif(current_setting('north_star.agent_proof',true),''); p platform.agent_trail; did text; BEGIN
  SELECT i.channel INTO did FROM platform.trust_action_invocations i
    WHERE (i.tenant_id,i.environment_id,i.invocation_id)=(NEW.tenant_id,NEW.environment_id,NEW.invocation_id);
  -- A file is brought in and taken back as a file is, also by the assistant: then its transaction names the proof.
  IF did IS DISTINCT FROM 'AGENT' AND (named IS NULL OR coalesce(did,'') NOT IN ('IMPORT','UI')) THEN RETURN NULL; END IF;
  IF named IS NOT NULL THEN
    SELECT * INTO p FROM platform.agent_trail t WHERE (t.tenant_id,t.environment_id,t.proof_id)=(NEW.tenant_id,NEW.environment_id,named::uuid);
    -- A proof that is not there, or is somebody else's, is a fault: the act is not done.
    IF p.proof_id IS NULL OR p.kind<>'act' OR p.principal_id<>NEW.principal_id THEN
      RAISE EXCEPTION 'agent.noProof' USING ERRCODE='55000'; END IF;
    IF p.many AND EXISTS(SELECT FROM platform.agent_trail_ties x WHERE (x.tenant_id,x.environment_id,x.proof_id)=(p.tenant_id,p.environment_id,p.proof_id))
      THEN RETURN NULL; END IF;
  ELSE
    INSERT INTO platform.agent_trail(tenant_id,environment_id,proof_id,principal_id,kind,operation_id,record_id,under)
      VALUES (NEW.tenant_id,NEW.environment_id,gen_random_uuid(),NEW.principal_id,'act',NEW.action_id,
        nullif(NEW.mutation_result->>'recordId','')::uuid,'{"how":"notWritten"}') RETURNING * INTO p; END IF;
  INSERT INTO platform.agent_trail_ties(tenant_id,environment_id,proof_id,change_document_id,action_id,record_id,revision)
    VALUES (NEW.tenant_id,NEW.environment_id,p.proof_id,NEW.change_document_id,NEW.action_id,
      nullif(NEW.mutation_result->>'recordId','')::uuid,nullif(NEW.mutation_result->>'revision','')::bigint) ON CONFLICT DO NOTHING;
  RETURN NULL; END $$;

-- CARD-1 (0440) and BANK-RULES-1 (0439): who says whose card an account is, and who looked at what a rule did, is a person.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id,back_principal_id ON platform.bank_account_holders
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id','back_principal_id');
DROP TRIGGER standing_never_a_person ON platform.row_rule_looks;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.row_rule_looks
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- DOOR-1 (0450): a company's own app writes in no table that came since either.
SELECT north_star_internal.program_guard_tables();
