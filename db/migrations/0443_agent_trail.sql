-- BOOKS-PROOF-1 (docs/execution/packets/BOOKS-PROOF-1.md): the proof of what the assistant read and did.
--
-- 1. platform.agent_trail, one row for each answer that read something and for each act: who it was for, in which
--    company and chat, on which record, by which step, and under what (a person's yes, or alone). An act names the
--    answer whose reads it rests on, and how many of them there were by then.
--    platform.agent_trail_contents: what was looked up and the values as they were given, and an act's old and new
--    values. Apart, so that they can be emptied while the row stays.
--    platform.agent_trail_ties: which change of the books of record an act became.
-- 2. The proof is written down first. When the receipt of the act is written, a guard ties it to the proof its
--    transaction names, so the act and its proof are there together or not at all. The guard looks at acts of the
--    assistant only; one that names no proof gets a row that says so, and never passes without a word.
-- 3. Nothing here is changed or deleted, by nobody; contents can be emptied, once: when a person erases the words of
--    a chat, those of its answers that no act rests on.
-- No role, permission or table grant. Three functions may be called, all three by the pages' login alone.

CREATE TABLE platform.agent_trail (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, proof_id uuid NOT NULL,
  -- Empty only in a row that the guard made itself.
  company_id uuid, principal_id uuid NOT NULL,
  -- The kept chat it was said in, where there is one.
  run_id uuid,
  kind text NOT NULL CHECK (kind IN ('answer','act')),
  reads_of uuid, reads_through integer CHECK (reads_through>=1),
  operation_id text, record_type_id text, record_id uuid,
  -- One deed over many records: they stand in the list of the job.
  many boolean NOT NULL DEFAULT false,
  under jsonb NOT NULL CHECK (jsonb_typeof(under)='object' AND octet_length(under::text)<=100000),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,proof_id),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  FOREIGN KEY (tenant_id,environment_id,reads_of) REFERENCES platform.agent_trail(tenant_id,environment_id,proof_id),
  CHECK ((kind='act')=(operation_id IS NOT NULL)),
  CHECK (kind='act' OR (company_id IS NOT NULL AND reads_of IS NULL AND record_id IS NULL)),
  CHECK ((reads_of IS NULL)=(reads_through IS NULL))
);
CREATE INDEX agent_trail_of_company ON platform.agent_trail(tenant_id,environment_id,company_id,recorded_at DESC);
CREATE INDEX agent_trail_of_run ON platform.agent_trail(tenant_id,environment_id,run_id) WHERE run_id IS NOT NULL;
CREATE INDEX agent_trail_rests_on ON platform.agent_trail(tenant_id,environment_id,reads_of) WHERE reads_of IS NOT NULL;

CREATE TABLE platform.agent_trail_contents (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, proof_id uuid NOT NULL,
  part integer NOT NULL CHECK (part>=1),
  body jsonb CHECK (octet_length(body::text)<=1000000), erased_at timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,proof_id,part),
  CHECK ((body IS NULL)=(erased_at IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id,proof_id) REFERENCES platform.agent_trail(tenant_id,environment_id,proof_id)
);

CREATE TABLE platform.agent_trail_ties (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, proof_id uuid NOT NULL,
  change_document_id uuid NOT NULL,
  action_id text NOT NULL, record_id uuid, revision bigint,
  tied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,proof_id,change_document_id),
  FOREIGN KEY (tenant_id,environment_id,proof_id) REFERENCES platform.agent_trail(tenant_id,environment_id,proof_id)
);
CREATE INDEX agent_trail_ties_record ON platform.agent_trail_ties(tenant_id,environment_id,record_id);

CREATE FUNCTION north_star_internal.agent_trail_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_OP='UPDATE' AND TG_LEVEL='ROW' AND TG_TABLE_NAME='agent_trail_contents' THEN
    IF OLD.body IS NOT NULL AND NEW.body IS NULL
      AND to_jsonb(NEW)-ARRAY['body','erased_at']=to_jsonb(OLD)-ARRAY['body','erased_at'] THEN RETURN NEW; END IF; END IF;
  RAISE EXCEPTION 'agent.proofKept' USING ERRCODE='55000'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_trail_kept() FROM PUBLIC;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['agent_trail','agent_trail_contents','agent_trail_ties'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_workflow_worker',one);
    EXECUTE format('CREATE TRIGGER trail_kept BEFORE UPDATE ON platform.%I
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.agent_trail_kept()',one);
    EXECUTE format('CREATE TRIGGER trail_stays BEFORE DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.agent_trail_kept()',one); END LOOP; END $$;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.agent_trail
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- The guard on the receipts that every step leaves. A step may leave several, and a deed over many records one for
-- each: all of them belong to the one proof their transaction names, and of many records the first ones
-- are enough (a few, where they run side by side).
CREATE FUNCTION north_star_internal.agent_trail_tie() RETURNS trigger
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
REVOKE ALL ON FUNCTION north_star_internal.agent_trail_tie() FROM PUBLIC;
CREATE TRIGGER agent_trail_tie AFTER INSERT ON platform.semantic_operation_receipts
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.agent_trail_tie();

-- When the words of a chat are erased, what its answers read goes too, unless an act rests on it.
CREATE FUNCTION north_star_internal.agent_trail_emptied() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  UPDATE platform.agent_trail_contents x SET body=NULL,erased_at=clock_timestamp()
    FROM platform.agent_trail t, (SELECT DISTINCT g.tenant_id,g.environment_id,g.run_id FROM gone g WHERE g.body IS NULL) g
    WHERE (t.tenant_id,t.environment_id,t.run_id)=(g.tenant_id,g.environment_id,g.run_id) AND t.kind='answer'
      AND (x.tenant_id,x.environment_id,x.proof_id)=(t.tenant_id,t.environment_id,t.proof_id) AND x.body IS NOT NULL
      AND NOT EXISTS(SELECT FROM platform.agent_trail a JOIN platform.agent_trail_ties y USING (tenant_id,environment_id,proof_id)
        WHERE (a.tenant_id,a.environment_id,a.reads_of)=(t.tenant_id,t.environment_id,t.proof_id));
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_trail_emptied() FROM PUBLIC;
CREATE TRIGGER agent_trail_emptied AFTER UPDATE ON platform.agent_run_contents REFERENCING NEW TABLE AS gone
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.agent_trail_emptied();

-- Whoever is signed in and works in this company today; the assistant acts as that person. Else refused.
CREATE FUNCTION north_star_internal.agent_trail_person(c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid; BEGIN
  IF session_user='north_star_runtime' AND coalesce(current_setting('north_star.standing_authority_id',true),'')='' THEN
    who:=CASE WHEN coalesce(current_setting('north_star.ai_issuance_id',true),'')=''
      THEN north_star_internal.stock_part_person(c)
      -- An AI employee is no person; it has a place in this company, by the authority it was issued.
      ELSE (SELECT m.principal_id FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
            nullif(current_setting('north_star.principal_id',true),'')::uuid)
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c) LIMIT 1) END; END IF;
  IF who IS NULL OR c IS NULL THEN RAISE EXCEPTION 'agent.unavailable' USING ERRCODE='42501'; END IF;
  RETURN who; END $$;
REVOKE ALL ON FUNCTION north_star_internal.agent_trail_person(uuid) FROM PUBLIC;

-- Writes a proof down: the row, if it is not there yet, and one more part of its contents. It answers with the
-- number of that part. The same act written down twice is one row: `once` says that a part is there already.
CREATE FUNCTION platform.agent_trail_write(c uuid,proof uuid,head jsonb,content jsonb,once boolean) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  who uuid:=north_star_internal.agent_trail_person(c); t platform.agent_trail; rests uuid:=(head->>'readsOf')::uuid; n integer; BEGIN
  IF rests IS NOT NULL AND NOT EXISTS(SELECT FROM platform.agent_trail a WHERE (a.tenant_id,a.environment_id,a.proof_id,a.principal_id,a.company_id)
      =(tn,en,rests,who,c) AND a.kind='answer') THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
  -- A chat is named only by its own person.
  IF head->>'runId' IS NOT NULL AND NOT EXISTS(SELECT FROM platform.agent_runs r WHERE (r.tenant_id,r.environment_id,r.run_id,r.owner_principal_id,r.company_id)
      =(tn,en,(head->>'runId')::uuid,who,c)) THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
  INSERT INTO platform.agent_trail(tenant_id,environment_id,proof_id,company_id,principal_id,run_id,kind,reads_of,reads_through,
      operation_id,record_type_id,record_id,many,under)
    VALUES (tn,en,proof,c,who,(head->>'runId')::uuid,head->>'kind',rests,(head->>'readsThrough')::integer,head->>'operationId',
      head->>'recordTypeId',(head->>'recordId')::uuid,coalesce((head->>'many')::boolean,false),coalesce(head->'under','{}'))
    ON CONFLICT DO NOTHING;
  SELECT * INTO t FROM platform.agent_trail a WHERE (a.tenant_id,a.environment_id,a.proof_id)=(tn,en,proof) FOR NO KEY UPDATE;
  IF (t.principal_id,t.company_id,t.kind) IS DISTINCT FROM (who,c,head->>'kind') OR t.operation_id IS DISTINCT FROM head->>'operationId'
    THEN RAISE EXCEPTION 'agent.invalid' USING ERRCODE='22023'; END IF;
  SELECT coalesce(max(x.part),0) INTO n FROM platform.agent_trail_contents x WHERE (x.tenant_id,x.environment_id,x.proof_id)=(tn,en,proof);
  IF content IS NULL OR (once AND n>0) THEN RETURN n; END IF;
  INSERT INTO platform.agent_trail_contents(tenant_id,environment_id,proof_id,part,body) VALUES (tn,en,proof,n+1,content);
  RETURN n+1; END $$;

-- What a person may see today: their own answers, and each act on a record of these types that they may read in this
-- company. The types come from whoever asked their rights; here the right to each is asked again. An act whose
-- transaction never ended is no act: it has no tie and no row here. Where `proofs` names some, those alone are looked
-- up by their IDs, however old and however many are newer, under the same rights.
CREATE FUNCTION platform.agent_trail_rows(c uuid,released uuid,types text[],since timestamptz,record uuid,proofs uuid[],most integer) RETURNS jsonb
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
          ELSE y.proof_id IS NOT NULL AND (t.record_type_id=ANY(open) OR t.company_id IS NULL) END
      ORDER BY 2 DESC,1 LIMIT least(greatest(most,1),5000)) one),'[]'); END $$;

-- What stands in some of those rows. Which values of it are told, the caller judges for whoever looks, one by one.
CREATE FUNCTION platform.agent_trail_contents_of(c uuid,proofs uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  who uuid:=north_star_internal.agent_trail_person(c); BEGIN
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('proofId',x.proof_id,'part',x.part,'body',x.body,'erased',x.erased_at IS NOT NULL,
      'at',to_char(x.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) ORDER BY x.proof_id,x.part)
    FROM platform.agent_trail_contents x JOIN platform.agent_trail t USING (tenant_id,environment_id,proof_id)
      WHERE (x.tenant_id,x.environment_id,t.company_id)=(tn,en,c) AND x.proof_id=ANY(proofs)
        -- An answer of somebody else only where an act that was done rests on it, and as far as it does.
        AND (t.principal_id=who OR t.kind='act' OR x.part<=(SELECT max(a.reads_through) FROM platform.agent_trail a
          JOIN platform.agent_trail_ties y USING (tenant_id,environment_id,proof_id)
          WHERE (a.tenant_id,a.environment_id,a.reads_of)=(tn,en,t.proof_id)))),'[]'); END $$;
REVOKE ALL ON FUNCTION platform.agent_trail_write(uuid,uuid,jsonb,jsonb,boolean),
  platform.agent_trail_rows(uuid,uuid,text[],timestamptz,uuid,uuid[],integer),platform.agent_trail_contents_of(uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.agent_trail_write(uuid,uuid,jsonb,jsonb,boolean),
  platform.agent_trail_rows(uuid,uuid,text[],timestamptz,uuid,uuid[],integer),platform.agent_trail_contents_of(uuid,uuid[]) TO north_star_runtime;

-- DOOR-1 (0441): a company's own app never writes in these tables either.
SELECT north_star_internal.program_guard_tables();
