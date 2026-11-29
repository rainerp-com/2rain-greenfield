-- Registry entries name private functions in north_star_internal. Call arguments
-- are bound values; only migrations can install a reader or writer.
CREATE TABLE platform.staff_decision_kinds (
  kind text PRIMARY KEY,
  outcomes text[] NOT NULL CHECK (array_ndims(outcomes) = 1 AND array_lower(outcomes,1) = 1
    AND cardinality(outcomes) > 0 AND array_position(outcomes,NULL) IS NULL),
  company_mode text NOT NULL CHECK (company_mode IN ('none','required','either')),
  max_targets integer CHECK (max_targets BETWEEN 1 AND 32),
  authority_function name NOT NULL DEFAULT 'staff_release_approver_authority',
  label text NOT NULL,
  display_order integer NOT NULL DEFAULT 100,
  terms_reader name NOT NULL,
  consume_function name NOT NULL,
  choices_reader name
);
REVOKE ALL ON platform.staff_decision_kinds FROM PUBLIC,north_star_runtime,north_star_workflow_worker,north_star_identity;
GRANT SELECT (kind,outcomes,label,display_order) ON platform.staff_decision_kinds TO north_star_identity;

-- The target reader may lock and refuse. It returns NULL for a missing or
-- out-of-scope target. The common projection adds each target digest.
CREATE FUNCTION north_star_internal.staff_release_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE item jsonb; BEGIN
  item := north_star_internal.staff_release_terms(t,e,target,kind);
  IF item->>'maker'=p::text OR EXISTS (SELECT FROM jsonb_array_elements(NULLIF(item->'patches','null')) patch
    WHERE patch->>'author'=p::text) THEN RAISE EXCEPTION 'decision requires a separate approver'; END IF;
  RETURN item; END $$;

CREATE FUNCTION north_star_internal.staff_retry_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM 1 FROM platform.workflow_runs WHERE tenant_id=t AND environment_id=e AND run_id=target FOR UPDATE;
  RETURN north_star_internal.staff_retry_terms(t,e,target,company); END $$;

-- A consumer applies the database effect, returning any remaining work the
-- verifier must perform in this transaction. A SQL-only writer returns 'complete'.
-- Consumers and downstream writers must bind the effect to proof.outcome.
-- Opposite outcomes can have identical targetDigest values.
CREATE FUNCTION north_star_internal.staff_consume_release(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF proof.outcome IS DISTINCT FROM 'approve' THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  RETURN 'record-release-approvals'; END $$;

CREATE FUNCTION north_star_internal.staff_consume_retry(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE target jsonb; journal_count integer; BEGIN
  IF proof.outcome IS DISTINCT FROM 'retry' THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  PERFORM set_config('north_star.principal_id',proof.principal_id::text,true);
  FOR target IN SELECT value FROM jsonb_array_elements(facts->'targets') LOOP
    SELECT count(*)::integer INTO journal_count FROM jsonb_array_elements(target->'journal') AS entry(value)
      WHERE entry.value->>1 IN ('REQUEST','RESULT');
    IF NOT platform.workflow_apply_remedy((target->>'run')::uuid,(target->>'previousFence')::bigint,
      (target->>'fence')::bigint,'retry',journal_count) THEN RAISE EXCEPTION 'reviewed workflow Retry is unavailable'; END IF; END LOOP;
  RETURN 'verify-retry-runtime'; END $$;

CREATE FUNCTION north_star_internal.staff_release_choices(t uuid,e uuid)
RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.preparation_id,NULL::uuid,p.created_at FROM platform.release_activation_preparations p
    JOIN platform.active_release_pointers a ON a.tenant_id=t AND a.environment_id=e
    WHERE p.tenant_id=t AND p.environment_id=e AND p.expected_fence=a.fence AND p.reviewed_diff IS NOT NULL
    ORDER BY p.created_at DESC,p.preparation_id LIMIT 64
$$;

CREATE FUNCTION north_star_internal.staff_retry_choices(t uuid,e uuid)
RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.run_id,i.legal_entity_id,r.created_at FROM platform.workflow_runs r JOIN platform.workflow_instances i
    USING(tenant_id,environment_id,instance_id,workflow_id) WHERE r.tenant_id=t AND r.environment_id=e AND r.status='SUSPENDED'
    ORDER BY r.created_at DESC,r.run_id LIMIT 64
$$;

REVOKE ALL ON FUNCTION north_star_internal.staff_release_target(uuid,uuid,uuid,uuid,text,text,uuid),
  north_star_internal.staff_retry_target(uuid,uuid,uuid,uuid,text,text,uuid),
  north_star_internal.staff_consume_release(platform.staff_decision_proofs,jsonb),
  north_star_internal.staff_consume_retry(platform.staff_decision_proofs,jsonb),
  north_star_internal.staff_release_choices(uuid,uuid),north_star_internal.staff_retry_choices(uuid,uuid) FROM PUBLIC;

INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,label,display_order,terms_reader,consume_function,choices_reader) VALUES
  ('release','{approve}','none','Approve release',1,'staff_release_target','staff_consume_release','staff_release_choices'),
  ('customize','{approve}','none','Approve customization',2,'staff_release_target','staff_consume_release','staff_release_choices'),
  ('retry','{retry}','required','Retry suspended workflow',3,'staff_retry_target','staff_consume_retry','staff_retry_choices');

-- A legacy caller can omit the outcome only for a single-outcome kind.
CREATE FUNCTION north_star_internal.staff_decision_registration(requested text,answer text,company uuid,target_count integer)
RETURNS platform.staff_decision_kinds LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration platform.staff_decision_kinds; BEGIN
  SELECT * INTO registration FROM platform.staff_decision_kinds k WHERE k.kind=requested FOR SHARE;
  IF NOT FOUND OR (registration.company_mode='required' AND company IS NULL)
    OR (registration.company_mode='none' AND company IS NOT NULL)
    OR target_count > registration.max_targets
    OR (answer IS NULL AND cardinality(registration.outcomes) <> 1)
    OR (answer IS NOT NULL AND NOT (answer=ANY(registration.outcomes)))
    THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  RETURN registration; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_decision_registration(text,text,uuid,integer) FROM PUBLIC;

-- Authority predicates check live permission for these targets, including on
-- replay after the decision is complete. Only true authorizes the operation.
CREATE FUNCTION north_star_internal.staff_release_approver_authority(t uuid,e uuid,p uuid,company uuid,kind text,answer text,ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.staff_require_decision_authority(t,e,p,company);
  RETURN true; END $$;

CREATE FUNCTION north_star_internal.staff_check_kind_authority(registration platform.staff_decision_kinds,t uuid,e uuid,p uuid,company uuid,answer text,ids uuid[])
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE allowed boolean; BEGIN
  EXECUTE format('SELECT north_star_internal.%I($1,$2,$3,$4,$5,$6,$7)',registration.authority_function)
    INTO allowed USING t,e,p,company,registration.kind,answer,ids;
  IF allowed IS DISTINCT FROM true THEN RAISE EXCEPTION 'decision authority refused'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_release_approver_authority(uuid,uuid,uuid,uuid,text,text,uuid[]),
  north_star_internal.staff_check_kind_authority(platform.staff_decision_kinds,uuid,uuid,uuid,uuid,text,uuid[]) FROM PUBLIC;

ALTER TABLE platform.staff_decision_proofs
  DROP CONSTRAINT staff_decision_proofs_decision_kind_check,
  DROP CONSTRAINT staff_decision_proofs_outcome_check,
  DROP CONSTRAINT staff_decision_proofs_check1,
  DROP CONSTRAINT staff_decision_proofs_check2,
  ADD FOREIGN KEY (decision_kind) REFERENCES platform.staff_decision_kinds(kind);

CREATE FUNCTION north_star_internal.staff_check_proof_registration() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM north_star_internal.staff_decision_registration(NEW.decision_kind,NEW.outcome,NEW.company_id,cardinality(NEW.target_ids));
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_check_proof_registration() FROM PUBLIC;
CREATE TRIGGER staff_check_proof_registration BEFORE INSERT ON platform.staff_decision_proofs
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_check_proof_registration();

CREATE FUNCTION north_star_internal.staff_decision_terms(t uuid,e uuid,p uuid,company uuid,kind text,ids uuid[],answer text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE registration platform.staff_decision_kinds; target uuid; item jsonb; items jsonb := '[]'; BEGIN
  IF t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    OR ids IS NULL OR cardinality(ids) NOT BETWEEN 1 AND 32 OR cardinality(ids)<>(SELECT count(DISTINCT id) FROM unnest(ids) id)
    THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  registration := north_star_internal.staff_decision_registration(kind,answer,company,cardinality(ids));
  answer := coalesce(answer,registration.outcomes[1]);
  PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,p,company,answer,ids);
  PERFORM 1 FROM platform.active_release_pointers WHERE tenant_id=t AND environment_id=e FOR SHARE;
  FOREACH target IN ARRAY ids LOOP
    EXECUTE format('SELECT north_star_internal.%I($1,$2,$3,$4,$5,$6,$7)',registration.terms_reader)
      INTO item USING t,e,p,company,kind,answer,target;
    IF item IS NULL THEN RAISE EXCEPTION 'decision target unavailable'; END IF;
    item := item || jsonb_build_object('targetDigest',encode(sha256(convert_to(
      jsonb_build_array(1,t,e,company,kind,target,item)::text,'UTF8')),'hex'));
    items := items || jsonb_build_array(item); END LOOP;
  RETURN jsonb_build_object('version',1,'tenant',t,'environment',e,'company',company,'principal',p,'kind',kind,
    'outcome',answer,'targets',items); END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_decision_terms(uuid,uuid,uuid,uuid,text,uuid[],text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.staff_decision_terms(t uuid,e uuid,p uuid,company uuid,kind text,ids uuid[])
RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.staff_decision_terms(t,e,p,company,kind,ids,NULL)
$$;

CREATE FUNCTION platform.staff_review_decision(t uuid,e uuid,identity_key bytea,company uuid,kind text,ids uuid[],answer text)
RETURNS TABLE (terms jsonb,digest text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  terms := north_star_internal.staff_decision_terms(t,e,s.principal_id,company,kind,ids,answer);
  digest := encode(sha256(convert_to(terms::text,'UTF8')),'hex');
  RETURN NEXT; END $$;
REVOKE ALL ON FUNCTION platform.staff_review_decision(uuid,uuid,bytea,uuid,text,uuid[],text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_review_decision(uuid,uuid,bytea,uuid,text,uuid[],text) TO north_star_identity;

CREATE FUNCTION platform.staff_issue_decision(t uuid,e uuid,identity_key bytea,actor uuid,company uuid,kind text,ids uuid[],reviewed text,ceremony_deadline timestamptz,answer text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.staff_sessions; facts jsonb; binding bytea; observed timestamptz; issued uuid; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  IF s.principal_id IS DISTINCT FROM actor THEN RAISE EXCEPTION 'decision actor changed'; END IF;
  facts := north_star_internal.staff_decision_terms(t,e,actor,company,kind,ids,answer);
  binding := sha256(convert_to(facts::text,'UTF8'));
  IF encode(binding,'hex') IS DISTINCT FROM reviewed THEN RAISE EXCEPTION 'reviewed decision changed'; END IF;
  observed := platform.staff_observed_time();
  IF ceremony_deadline IS NULL OR observed IS NULL OR observed>=ceremony_deadline THEN RAISE EXCEPTION 'decision ceremony expired'; END IF;
  INSERT INTO platform.staff_decision_proofs(tenant_id,environment_id,company_id,principal_id,family_id,session_generation,
    decision_kind,outcome,target_ids,terms,decision_digest,method,assurance,authenticated_at,expires_at)
    VALUES(t,e,company,actor,s.family_id,sha256(identity_key),kind,facts->>'outcome',ids,facts,binding,s.method,s.assurance,
      observed,least(observed+interval '5 minutes',ceremony_deadline,s.absolute_deadline)) RETURNING proof_id INTO issued;
  RETURN issued; END $$;
REVOKE ALL ON FUNCTION platform.staff_issue_decision(uuid,uuid,bytea,uuid,uuid,text,uuid[],text,timestamptz,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_issue_decision(uuid,uuid,bytea,uuid,uuid,text,uuid[],text,timestamptz,text) TO north_star_identity;

CREATE OR REPLACE FUNCTION platform.staff_issue_decision(t uuid,e uuid,identity_key bytea,actor uuid,company uuid,kind text,ids uuid[],reviewed text,ceremony_deadline timestamptz)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.staff_issue_decision(t,e,identity_key,actor,company,kind,ids,reviewed,ceremony_deadline,NULL)
$$;

CREATE FUNCTION platform.staff_apply_decision(t uuid,e uuid,company uuid,kind text,evidence uuid,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE proof platform.staff_decision_proofs; s platform.staff_sessions; identity_key bytea; facts jsonb; observed timestamptz; registration platform.staff_decision_kinds; verifier_action text; receipt jsonb; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'staff decision consumption requires READ COMMITTED'; END IF;
  SELECT * INTO STRICT proof FROM platform.staff_decision_proofs WHERE proof_id=evidence;
  IF (proof.tenant_id,proof.environment_id,proof.company_id) IS DISTINCT FROM (t,e,company)
    OR t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    THEN RAISE EXCEPTION 'decision proof scope changed'; END IF;
  registration := north_star_internal.staff_decision_registration(proof.decision_kind,proof.outcome,company,cardinality(proof.target_ids));
  IF registration.kind IS DISTINCT FROM kind THEN RAISE EXCEPTION 'decision proof scope changed'; END IF;
  SELECT identity_digest INTO identity_key FROM platform.staff_sessions WHERE family_id=proof.family_id;
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  IF s.principal_id IS DISTINCT FROM proof.principal_id OR sha256(s.identity_digest) IS DISTINCT FROM proof.session_generation
    THEN RAISE EXCEPTION 'decision session changed'; END IF;
  -- The session row lock serializes consumers and revocation. A committed
  -- decision can return its receipt after the target ceases to be pending.
  SELECT jsonb_build_object('receipt',jsonb_build_object(
    'reference',d.proof_id,'request',d.request_id,'decidedAt',d.decided_at,'attempts',coalesce((
      SELECT jsonb_agg(a.activation_attempt_id ORDER BY array_position(proof.target_ids,a.preparation_id))
      FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.staff_proof_id)=(t,e,evidence)
    ),'[]'::jsonb))) INTO receipt
  FROM platform.staff_decision_receipts d
  WHERE (d.tenant_id,d.environment_id,d.proof_id)=(t,e,evidence) AND d.xmin<>pg_current_xact_id()::xid;
  IF FOUND THEN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,proof.principal_id,company,proof.outcome,proof.target_ids);
    RETURN receipt; END IF;
  observed := platform.staff_observed_time();
  IF observed IS NULL OR observed<proof.authenticated_at OR observed>=proof.expires_at THEN RAISE EXCEPTION 'decision proof expired'; END IF;
  -- Claim the proof before reading its pending target. Every subsequent refusal rolls this row back.
  INSERT INTO platform.staff_decision_receipts VALUES(t,e,evidence,request,observed);
  facts := north_star_internal.staff_decision_terms(t,e,proof.principal_id,proof.company_id,proof.decision_kind,proof.target_ids,proof.outcome);
  IF sha256(convert_to(facts::text,'UTF8')) IS DISTINCT FROM proof.decision_digest THEN RAISE EXCEPTION 'reviewed decision changed'; END IF;
  EXECUTE format('SELECT north_star_internal.%I($1,$2)',registration.consume_function)
    INTO verifier_action USING proof,facts;
  RETURN facts || jsonb_build_object('verifierAction',verifier_action); END $$;
REVOKE ALL ON FUNCTION platform.staff_apply_decision(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.staff_apply_decision(uuid,uuid,uuid,text,uuid,uuid) TO north_star_activation_verifier;

-- Keep the original verifier SQL contract, including the committed receipt shape.
CREATE OR REPLACE FUNCTION platform.staff_consume_decision(t uuid,e uuid,company uuid,kind text,evidence uuid,request uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT platform.staff_apply_decision(t,e,company,kind,evidence,request) - 'verifierAction'
$$;

-- The identity-origin receipt uses the same proof-bound authority as verifier replay.
CREATE OR REPLACE FUNCTION platform.staff_read_decision_receipt(t uuid,e uuid,identity_key bytea,evidence uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; p platform.staff_decision_proofs; d platform.staff_decision_receipts; registration platform.staff_decision_kinds; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  SELECT * INTO STRICT p FROM platform.staff_decision_proofs WHERE proof_id=evidence AND
    (tenant_id,environment_id,principal_id)=(t,e,s.principal_id);
  registration := north_star_internal.staff_decision_registration(p.decision_kind,p.outcome,p.company_id,cardinality(p.target_ids));
  PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,s.principal_id,p.company_id,p.outcome,p.target_ids);
  SELECT * INTO d FROM platform.staff_decision_receipts WHERE proof_id=evidence;
  RETURN jsonb_build_object('decision',p.decision_kind,'reference',p.proof_id,'company',p.company_id,'method',p.method,'assurance',p.assurance,
    'authenticatedAt',p.authenticated_at,'decidedAt',d.decided_at,'expired',coalesce(platform.staff_observed_time()>=p.expires_at,true),'request',d.request_id,'attempts',coalesce((
      SELECT jsonb_agg(a.activation_attempt_id ORDER BY array_position(p.target_ids,a.preparation_id))
        FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.staff_proof_id)=(t,e,evidence)),'[]'::jsonb)); END $$;

-- Optional worklist enumeration, bounded per kind before the global 64-row limit.
CREATE FUNCTION north_star_internal.staff_decision_candidates(t uuid,e uuid)
RETURNS TABLE (kind text,id uuid,company uuid,created_at timestamptz,answer text)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE k platform.staff_decision_kinds; BEGIN
  FOR k IN SELECT * FROM platform.staff_decision_kinds WHERE choices_reader IS NOT NULL LOOP
    RETURN QUERY EXECUTE format('SELECT $3,c.id,c.company,c.created_at,$4 FROM north_star_internal.%I($1,$2) c
      ORDER BY c.created_at DESC,c.id LIMIT 64',k.choices_reader) USING t,e,k.kind,k.outcomes[1]; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_decision_candidates(uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION platform.staff_review_choices(t uuid,e uuid,identity_key bytea)
RETURNS TABLE (kind text,target uuid,company uuid,label text) LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; choice record; facts jsonb; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  FOR choice IN
    SELECT c.* FROM north_star_internal.staff_decision_candidates(t,e) c ORDER BY c.created_at DESC,c.id,c.kind LIMIT 64
  LOOP BEGIN
    facts := north_star_internal.staff_decision_terms(t,e,s.principal_id,choice.company,choice.kind,ARRAY[choice.id],choice.answer);
    kind := choice.kind; target := choice.id; company := choice.company;
    label := left(coalesce(facts #>> '{targets,0,label}',facts #>> '{targets,0,diff}',facts #>> '{targets,0,workflow}'),160);
    RETURN NEXT;
  EXCEPTION WHEN raise_exception THEN NULL; END; END LOOP; END $$;
