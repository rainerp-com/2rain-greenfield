-- Scanning and serving are separate logins. Only the scanner may attest original
-- bytes. Job ownership includes the actor even when a target is tenant-shared.
CREATE TABLE platform.record_import_jobs (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, principal_id uuid NOT NULL,
  job_id uuid NOT NULL, artifact_id uuid NOT NULL, declaration_id text NOT NULL, shared boolean NOT NULL,
  artifact_sha256 text NOT NULL, uploaded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  release_id uuid NOT NULL, release_root text NOT NULL, activation_fence bigint NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0), first_row integer NOT NULL DEFAULT 1 CHECK(first_row>0),
  record_ids uuid[] NOT NULL CHECK(cardinality(record_ids) BETWEEN 1 AND 200),
  mapping jsonb, latest_attempt uuid,
  PRIMARY KEY(tenant_id,environment_id,job_id),
  UNIQUE(tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256),
  FOREIGN KEY(tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id)
);
CREATE TABLE platform.record_import_artifacts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, principal_id uuid NOT NULL,
  artifact_id uuid NOT NULL, artifact_sha256 text NOT NULL, original_bytes bytea NOT NULL,
  scanner_policy text NOT NULL CHECK (length(scanner_policy)>0),
  PRIMARY KEY (tenant_id,environment_id,company_id,principal_id,artifact_id),
  CHECK (octet_length(original_bytes) BETWEEN 1 AND 1048576 AND artifact_sha256=encode(sha256(original_bytes),'hex')),
  FOREIGN KEY(tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256)
    REFERENCES platform.record_import_jobs(tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256)
);
CREATE INDEX record_import_upload_rate ON platform.record_import_jobs(tenant_id,environment_id,company_id,principal_id,uploaded_at);
CREATE FUNCTION platform.limit_record_import_upload() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'import.reservationIsolation' USING ERRCODE='25000'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.principal_id)::text,0));
  IF (SELECT count(*) FROM platform.record_import_jobs j WHERE
      (j.tenant_id,j.environment_id,j.company_id,j.principal_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.principal_id)
      AND j.uploaded_at>=date_trunc('minute',NEW.uploaded_at) AND j.uploaded_at<date_trunc('minute',NEW.uploaded_at)+interval '1 minute')>=10 THEN RAISE EXCEPTION 'import.rateLimited'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION platform.limit_record_import_upload() FROM PUBLIC;
CREATE TRIGGER limit_record_import_upload BEFORE INSERT ON platform.record_import_jobs
  FOR EACH ROW EXECUTE FUNCTION platform.limit_record_import_upload();
CREATE TABLE platform.record_import_attempts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, principal_id uuid NOT NULL,
  job_id uuid NOT NULL, attempt_id uuid NOT NULL, revision integer NOT NULL, mode text NOT NULL CHECK(mode IN ('rehearsal','commit')),
  started_at timestamptz NOT NULL DEFAULT statement_timestamp(), mapping jsonb NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('running','rateLimited','reviewed','refused','incomplete','committed')),
  findings jsonb, review_terms jsonb,
  PRIMARY KEY(tenant_id,environment_id,attempt_id),
  FOREIGN KEY(tenant_id,environment_id,job_id) REFERENCES platform.record_import_jobs
);
CREATE INDEX record_import_attempt_rate ON platform.record_import_attempts(tenant_id,environment_id,principal_id,started_at);
-- One immutable decision per job. The second key is independent of actor,
-- revision and allocated row IDs, so re-upload cannot manufacture new effects.
CREATE TABLE platform.record_import_receipts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, principal_id uuid NOT NULL,
  job_id uuid NOT NULL, receipt_id uuid NOT NULL, attempt_id uuid NOT NULL, declaration_id text NOT NULL, shared boolean NOT NULL,
  mode text NOT NULL CHECK(mode='create'), artifact_sha256 text NOT NULL, mapping_hash text NOT NULL,
  first_row integer NOT NULL, last_row integer NOT NULL, terms jsonb NOT NULL, row_links jsonb NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,job_id),
  UNIQUE(tenant_id,environment_id,receipt_id),
  FOREIGN KEY(tenant_id,environment_id,job_id) REFERENCES platform.record_import_jobs,
  FOREIGN KEY(tenant_id,environment_id,attempt_id) REFERENCES platform.record_import_attempts
);
CREATE UNIQUE INDEX record_import_company_source ON platform.record_import_receipts
  (tenant_id,environment_id,company_id,declaration_id,mode,artifact_sha256,mapping_hash,first_row,last_row) WHERE NOT shared;
CREATE UNIQUE INDEX record_import_shared_source ON platform.record_import_receipts
  (tenant_id,environment_id,declaration_id,mode,artifact_sha256,mapping_hash,first_row,last_row) WHERE shared;
CREATE FUNCTION platform.record_import_in_scope(t uuid,e uuid,c uuid,p uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT (t,e,p,c)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
    nullif(current_setting('north_star.principal_id',true),'')::uuid,nullif(current_setting('north_star.import_company',true),'')::uuid)
    AND platform.document_granted(c::text,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')
$$;
REVOKE ALL ON FUNCTION platform.record_import_in_scope(uuid,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_import_in_scope(uuid,uuid,uuid,uuid) TO north_star_runtime;
DO $scope$ DECLARE tbl regclass; BEGIN
  FOREACH tbl IN ARRAY ARRAY['platform.record_import_artifacts'::regclass,'platform.record_import_jobs'::regclass,
    'platform.record_import_attempts'::regclass,'platform.record_import_receipts'::regclass] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('REVOKE ALL ON %s FROM PUBLIC,north_star_runtime',tbl);
    EXECUTE format('CREATE POLICY record_import_scope ON %s TO north_star_runtime USING (platform.record_import_in_scope(tenant_id,environment_id,company_id,principal_id))',tbl); END LOOP; END $scope$;
CREATE FUNCTION platform.store_scanned_record_import(t uuid,e uuid,c uuid,p uuid,artifact uuid,digest text,bytes bytea,policy text)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.record_import_artifacts VALUES(t,e,c,p,artifact,digest,bytes,policy)
$$;
REVOKE ALL ON FUNCTION platform.store_scanned_record_import(uuid,uuid,uuid,uuid,uuid,text,bytea,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.store_scanned_record_import(uuid,uuid,uuid,uuid,uuid,text,bytea,text) TO north_star_document_scanner;
GRANT SELECT(tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256,original_bytes)
  ON platform.record_import_artifacts TO north_star_runtime;
GRANT SELECT(tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256,job_id,declaration_id,
  release_id,release_root,activation_fence,revision,first_row,record_ids,mapping,latest_attempt)
  ON platform.record_import_jobs TO north_star_runtime;
GRANT SELECT(tenant_id,environment_id,attempt_id,outcome,mode,findings,review_terms),
  UPDATE(outcome,findings,review_terms) ON platform.record_import_attempts TO north_star_runtime;
GRANT SELECT(tenant_id,environment_id,job_id,receipt_id,row_links,terms)
  ON platform.record_import_receipts TO north_star_runtime;

-- The runtime cannot insert jobs directly. The active released Task supplies
-- ownership, and a live readable company is required even for a shared target.
CREATE FUNCTION platform.reserve_record_import(company uuid,job uuid,artifact uuid,digest text,declaration text,
  released uuid,root text,expected_fence bigint,records uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; ownership text; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF platform.record_import_in_scope(i.tenant_id,i.environment_id,company,i.principal_id) IS NOT TRUE
    OR NOT platform.document_granted(company::text,replace(declaration,':surface.',':permission.import_'),declaration)
    THEN RAISE EXCEPTION 'import.notFound'; END IF;
  PERFORM FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING(tenant_id,environment_id,release_id)
    WHERE (p.tenant_id,p.environment_id,p.release_id,r.content_hash,p.fence)=(i.tenant_id,i.environment_id,released,root,expected_fence)
    FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'import.reviewChanged'; END IF;
  IF NOT north_star_internal.tax_company_live(company,true) THEN RAISE EXCEPTION 'import.notFound'; END IF;
  SELECT s #>> '{recordImport,ownership}' INTO ownership FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.surface-manifest')->'surfaces') s
    WHERE s->>'surfaceId'=declaration AND s->>'archetype'='task' AND s->>'lifecycle'='active';
  IF ownership IS NULL OR ownership NOT IN ('entityOwned','tenantShared') THEN RAISE EXCEPTION 'import.notFound'; END IF;
  INSERT INTO platform.record_import_jobs(tenant_id,environment_id,company_id,principal_id,job_id,artifact_id,artifact_sha256,
    declaration_id,shared,release_id,release_root,activation_fence,record_ids)
    VALUES(i.tenant_id,i.environment_id,company,i.principal_id,job,artifact,digest,
      declaration,ownership='tenantShared',released,root,expected_fence,records);
END $$;
REVOKE ALL ON FUNCTION platform.reserve_record_import(uuid,uuid,uuid,text,text,uuid,text,bigint,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.reserve_record_import(uuid,uuid,uuid,text,text,uuid,text,bigint,uuid[]) TO north_star_runtime;

-- Reserve the actor's budget across jobs and companies. Use a UTC civil minute
-- bucket so workers agree; concurrent requests serialize before the count.
CREATE FUNCTION platform.claim_record_import_attempt(job uuid,expected_revision integer,attempt uuid,execution_mode text,choices jsonb)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.record_import_jobs; next_revision integer; state text:='running'; BEGIN
  SELECT * INTO j FROM platform.record_import_jobs WHERE job_id=job
    AND platform.record_import_in_scope(tenant_id,environment_id,company_id,principal_id) FOR UPDATE;
  IF NOT FOUND THEN RETURN 'import.notFound'; END IF;
  IF j.revision<>expected_revision OR EXISTS(SELECT FROM platform.record_import_receipts r WHERE
     (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,j.job_id)) THEN RETURN 'import.reviewChanged'; END IF;
  next_revision:=j.revision;
  IF execution_mode='rehearsal' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(j.tenant_id,j.environment_id,j.principal_id)::text,0));
    IF (SELECT count(*) FROM platform.record_import_attempts a WHERE
        (a.tenant_id,a.environment_id,a.principal_id)=(j.tenant_id,j.environment_id,j.principal_id)
        AND a.mode='rehearsal' AND a.started_at>=date_trunc('minute',statement_timestamp())
        AND a.outcome<>'rateLimited')>=10 THEN state:='rateLimited'; END IF;
    IF j.mapping IS NOT NULL AND choices IS DISTINCT FROM j.mapping THEN next_revision:=next_revision+1; END IF;
  ELSIF execution_mode<>'commit' OR choices IS DISTINCT FROM j.mapping OR NOT EXISTS(
      SELECT FROM platform.record_import_decisions d JOIN platform.record_import_attempts a USING(tenant_id,environment_id,job_id,attempt_id)
      WHERE (d.tenant_id,d.environment_id,d.company_id,d.principal_id,d.job_id,d.attempt_id,d.decision_id)=
            (j.tenant_id,j.environment_id,j.company_id,j.principal_id,job,j.latest_attempt,attempt)
        AND a.revision=j.revision AND a.mode='rehearsal' AND a.outcome='reviewed' AND a.review_terms=d.terms)
    THEN RETURN 'import.reviewChanged'; END IF;
  INSERT INTO platform.record_import_attempts(tenant_id,environment_id,company_id,principal_id,job_id,attempt_id,revision,mode,mapping,outcome)
    VALUES(j.tenant_id,j.environment_id,j.company_id,j.principal_id,job,attempt,next_revision,execution_mode,choices,state);
  IF state='rateLimited' THEN RETURN 'import.rateLimited'; END IF;
  UPDATE platform.record_import_jobs SET latest_attempt=attempt,mapping=choices,revision=next_revision
    WHERE (tenant_id,environment_id,job_id)=(j.tenant_id,j.environment_id,job);
  RETURN state; END $$;
REVOKE ALL ON FUNCTION platform.claim_record_import_attempt(uuid,integer,uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.claim_record_import_attempt(uuid,integer,uuid,text,jsonb) TO north_star_runtime;
-- The owner locks the job through this function. The serving login cannot
-- rewrite its scanned source, release pin, revision, company or record ids.
CREATE FUNCTION platform.lock_record_import_job(job uuid,attempt uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM FROM platform.record_import_jobs j WHERE j.job_id=job AND (attempt IS NULL OR j.latest_attempt=attempt)
    AND platform.record_import_in_scope(j.tenant_id,j.environment_id,j.company_id,j.principal_id) FOR UPDATE;
  RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION platform.lock_record_import_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.lock_record_import_job(uuid,uuid) TO north_star_runtime;
-- Record a terminal failure under the identity that claimed the attempt.
-- A subsequent policy epoch controls reading the findings. It cannot erase
-- the evidence. Serialize with a possibly successful writer before closing it.
CREATE FUNCTION platform.fail_record_import(company uuid,job uuid,attempt uuid,state text,details jsonb)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF state NOT IN ('refused','incomplete') OR jsonb_typeof(details) IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'import.jobRefused'; END IF;
  PERFORM FROM platform.record_import_jobs j WHERE (j.tenant_id,j.environment_id,j.company_id,j.principal_id,j.job_id)=
    (i.tenant_id,i.environment_id,company,i.principal_id,job) FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE platform.record_import_attempts a SET outcome=state,findings=details,review_terms=NULL
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.principal_id,a.job_id,a.attempt_id)=
      (i.tenant_id,i.environment_id,company,i.principal_id,job,attempt) AND a.outcome='running';
  RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION platform.fail_record_import(uuid,uuid,uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.fail_record_import(uuid,uuid,uuid,text,jsonb) TO north_star_runtime;
-- Only the approval issuer can bind a person's decision to the completed
-- rehearsal. The job host cannot insert a decision via its serving login.
CREATE TABLE platform.record_import_decisions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, principal_id uuid NOT NULL,
  job_id uuid NOT NULL, attempt_id uuid NOT NULL, decision_id uuid NOT NULL, terms jsonb NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(tenant_id,environment_id,decision_id),
  FOREIGN KEY(tenant_id,environment_id,attempt_id) REFERENCES platform.record_import_attempts
);
ALTER TABLE platform.record_import_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_import_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_import_decisions FROM PUBLIC,north_star_runtime;
CREATE FUNCTION platform.attest_record_import_review(t uuid,e uuid,c uuid,p uuid,job uuid,attempt uuid,decision uuid,review jsonb)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  INSERT INTO platform.record_import_decisions(tenant_id,environment_id,company_id,principal_id,job_id,attempt_id,decision_id,terms)
    SELECT t,e,c,p,job,attempt,decision,review FROM platform.record_import_jobs j
    JOIN platform.record_import_attempts a ON (a.tenant_id,a.environment_id,a.job_id)=(j.tenant_id,j.environment_id,j.job_id)
    WHERE (j.tenant_id,j.environment_id,j.company_id,j.principal_id,j.job_id,j.latest_attempt)=(t,e,c,p,job,attempt)
      AND a.attempt_id=attempt AND a.revision=j.revision AND a.mode='rehearsal' AND a.outcome='reviewed' AND a.review_terms=review;
  RETURN FOUND; END $$;
REVOKE ALL ON FUNCTION platform.attest_record_import_review(uuid,uuid,uuid,uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.attest_record_import_review(uuid,uuid,uuid,uuid,uuid,uuid,uuid,jsonb) TO north_star_approval_issuer;

CREATE FUNCTION platform.finish_record_import(job uuid,attempt uuid,decision uuid,review jsonb,links jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.record_import_jobs; d platform.record_import_decisions; digest text; receipt uuid:=gen_random_uuid(); earlier uuid; BEGIN
  SELECT * INTO j FROM platform.record_import_jobs x WHERE x.job_id=job AND x.latest_attempt=attempt
    AND platform.record_import_in_scope(x.tenant_id,x.environment_id,x.company_id,x.principal_id) FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS(SELECT FROM platform.record_writer_attempts m WHERE m.transaction_id=pg_current_xact_id()
    AND (m.attempt_id,m.mode,m.tenant_id,m.environment_id,m.principal_id)=(attempt,'commit',j.tenant_id,j.environment_id,j.principal_id))
    THEN RAISE EXCEPTION 'import.reviewChanged'; END IF;
  SELECT * INTO d FROM platform.record_import_decisions WHERE (tenant_id,environment_id,company_id,principal_id,job_id,decision_id) =
    (j.tenant_id,j.environment_id,j.company_id,j.principal_id,job,decision) AND terms=review;
  SELECT artifact_sha256 INTO digest FROM platform.record_import_artifacts f
    WHERE (f.tenant_id,f.environment_id,f.company_id,f.principal_id,f.artifact_id,f.artifact_sha256)=
          (j.tenant_id,j.environment_id,j.company_id,j.principal_id,j.artifact_id,j.artifact_sha256);
  IF NOT FOUND THEN RAISE EXCEPTION 'import.reviewChanged'; END IF;
  IF decision IS DISTINCT FROM attempt OR d.decision_id IS NULL OR (review->>'jobId', (review->>'revision')::int,review->>'artifactSha256',(review->>'rowCount')::int)
      IS DISTINCT FROM (job::text,j.revision,digest,cardinality(j.record_ids))
      OR jsonb_typeof(links) IS DISTINCT FROM 'array' OR jsonb_array_length(links)<>cardinality(j.record_ids)
      OR EXISTS(SELECT FROM jsonb_array_elements(links) WITH ORDINALITY l(link,n) WHERE
        ((link->>'row')::int,(link->>'recordId')::uuid) IS DISTINCT FROM (j.first_row+n-1,j.record_ids[n::integer]) OR NOT EXISTS(
        SELECT FROM platform.semantic_operation_receipts s JOIN platform.trust_action_invocations i USING(tenant_id,environment_id,invocation_id)
        WHERE (s.tenant_id,s.environment_id,s.release_id,s.principal_id,s.idempotency_key,s.invocation_id)=
          (j.tenant_id,j.environment_id,j.release_id,j.principal_id,(link->>'requestKey')::uuid,(link->>'invocationId')::uuid) AND i.channel='IMPORT'))
      THEN RAISE EXCEPTION 'import.reviewChanged'; END IF;
  INSERT INTO platform.record_import_receipts(tenant_id,environment_id,company_id,principal_id,job_id,receipt_id,attempt_id,declaration_id,shared,mode,
    artifact_sha256,mapping_hash,first_row,last_row,terms,row_links)
    VALUES(j.tenant_id,j.environment_id,j.company_id,j.principal_id,job,receipt,attempt,j.declaration_id,j.shared,'create',
      digest,review->>'mappingHash',j.first_row,j.first_row+cardinality(j.record_ids)-1,review,links) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    SELECT r.receipt_id INTO earlier FROM platform.record_import_receipts r WHERE
      r.shared=j.shared AND (j.shared OR r.company_id=j.company_id) AND
      (r.tenant_id,r.environment_id,r.declaration_id,r.mode,r.artifact_sha256,r.mapping_hash,r.first_row,r.last_row)=
      (j.tenant_id,j.environment_id,j.declaration_id,'create',digest,review->>'mappingHash',j.first_row,j.first_row+cardinality(j.record_ids)-1);
    IF earlier IS NOT NULL THEN RAISE EXCEPTION 'import.alreadyCommitted' USING DETAIL=earlier::text; END IF;
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  UPDATE platform.record_import_attempts SET outcome='committed' WHERE
    (tenant_id,environment_id,attempt_id)=(j.tenant_id,j.environment_id,attempt);
  RETURN receipt; END $$;
REVOKE ALL ON FUNCTION platform.finish_record_import(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.finish_record_import(uuid,uuid,uuid,jsonb,jsonb) TO north_star_runtime;
