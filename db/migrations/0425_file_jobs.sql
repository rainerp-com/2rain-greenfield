-- EXCEL-IN-1 (docs/execution/packets/EXCEL-IN-1.md): a file of many rows is a job of the one engine (BULK-1).
--
-- No new table, function, role, permission or grant. Seven functions of 0391 and 0406 are said anew under the same name,
-- with the same arguments and for the same callers. A job whose description has a `file` is one of rows from a file:
--   * while it is put together its rows are written first and checked after, so a row may take what its check found;
--   * its values stay as long as it can be taken back, 90 days at the most, as those of any change;
--   * taking it back archives what it made (nothing stands in `before`) and puts back what it changed, last row first;
--   * the worker goes on with the check too, once all rows are there (`count`);
--   * its records may come in in many transactions, each only for this person's own running job, of its own record type
--     and page, and only rows whose check left its mark (`seen`).

-- As 0406; new: the values of a file job, and its rows while it is put together.
CREATE OR REPLACE FUNCTION north_star_internal.bulk_job_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ DECLARE was jsonb; becomes jsonb; BEGIN
  IF TG_OP='UPDATE' AND TG_LEVEL='ROW' THEN was:=to_jsonb(OLD); becomes:=to_jsonb(NEW);
    IF TG_TABLE_NAME='bulk_jobs' THEN
      IF (OLD.state NOT IN ('stopped','done') AND OLD.emptied_at IS NULL
          AND becomes-ARRAY['state','why','start_key','deed','total','done','skipped','failed','began_at','ended_at']
            =was-ARRAY['state','why','start_key','deed','total','done','skipped','failed','began_at','ended_at']
          AND (OLD.state='shown' OR becomes->'deed' IS NOT DISTINCT FROM was->'deed'))
        -- A job that was stopped still takes in what was already sent.
        OR (OLD.state='stopped' AND OLD.emptied_at IS NULL AND becomes-ARRAY['done','skipped','failed']=was-ARRAY['done','skipped','failed']) THEN
        IF NEW.state='paused' AND OLD.state<>'paused' THEN NEW.keep_until:=clock_timestamp()+interval '90 days'; END IF;
        -- What changed a field can be put back; nothing else can, and an undo is not itself undone.
        IF NEW.ended_at IS NOT NULL THEN NEW.keep_until:=NEW.ended_at+CASE WHEN NEW.undo_of IS NULL AND NEW.done>0 AND (NEW.description->'change'<>'{}' OR NEW.description ? 'file')
          THEN interval '90 days' ELSE interval '1 day' END; END IF;
        RETURN NEW; END IF;
      IF OLD.ended_at IS NOT NULL AND NEW.keep_until<OLD.keep_until AND becomes-'keep_until'=was-'keep_until' THEN RETURN NEW; END IF;
      IF OLD.emptied_at IS NULL AND NEW.emptied_at IS NOT NULL AND OLD.keep_until<=clock_timestamp()
        AND becomes-ARRAY['description','deed','emptied_at']=was-ARRAY['description','deed','emptied_at'] THEN RETURN NEW; END IF;
    ELSE
      -- Nothing of it was shown yet, and nobody said yes: a row of a file becomes what its check finds.
      IF (NEW.tenant_id,NEW.environment_id,NEW.job_id,NEW.ordinal)=(OLD.tenant_id,OLD.environment_id,OLD.job_id,OLD.ordinal) AND EXISTS(SELECT FROM platform.bulk_jobs b
        WHERE (b.tenant_id,b.environment_id,b.job_id,b.state)=(OLD.tenant_id,OLD.environment_id,OLD.job_id,'gathering') AND b.description ? 'file') THEN RETURN NEW; END IF;
      IF OLD.state IN ('open','alone','begun')
        AND becomes-ARRAY['state','why','left_revision','held_until']=was-ARRAY['state','why','left_revision','held_until'] THEN RETURN NEW; END IF;
      IF becomes=was||'{"before":{},"after":{},"label":null,"why":null,"seen":null}' AND EXISTS(SELECT FROM platform.bulk_jobs b
        WHERE (b.tenant_id,b.environment_id,b.job_id)=(OLD.tenant_id,OLD.environment_id,OLD.job_id) AND b.emptied_at IS NOT NULL) THEN RETURN NEW; END IF; END IF; END IF;
  RAISE EXCEPTION 'bulk.kept' USING ERRCODE='55000'; END $$;

-- As 0406; new: how many rows are there and how many wait for their check, while it is put together.
CREATE OR REPLACE FUNCTION north_star_internal.bulk_job_said(j platform.bulk_jobs) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('jobId',j.job_id,'companyId',j.company_id,'description',j.description,'contract',j.contract,'together',j.together,
    'undoOf',j.undo_of,'restOf',j.rest_of,'startKey',j.start_key,'emptied',j.emptied_at IS NOT NULL,'deed',j.deed,
    -- Records whose turn never came, or that were refused, and that no other job has taken up.
    'rest',CASE WHEN j.state='stopped' AND j.emptied_at IS NULL AND NOT EXISTS(SELECT FROM platform.bulk_jobs b
      WHERE (b.tenant_id,b.environment_id,b.rest_of)=(j.tenant_id,j.environment_id,j.job_id) AND b.began_at IS NOT NULL) THEN j.total-j.done-j.skipped ELSE 0 END,
    'state',j.state,'why',j.why,'total',j.total,'done',j.done,'skipped',j.skipped,'failed',j.failed,
    'gathered',CASE WHEN j.state='gathering' THEN (SELECT jsonb_build_object('rows',count(*),'waiting',count(*) FILTER (WHERE r.state='alone'))
      FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,j.job_id)) END,
    'madeAt',j.made_at,'beganAt',j.began_at,'endedAt',j.ended_at) $$;

-- As 0406; new: a row of a file waits for its check as `alone`, and is written again with what the check found.
CREATE OR REPLACE FUNCTION platform.bulk_job_gather(c uuid,job uuid,first integer,records jsonb) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,true); n integer; BEGIN
  IF j.state<>'gathering' OR EXISTS(SELECT FROM jsonb_array_elements(records) r WHERE r->>'state' NOT IN ('open','skipped') AND NOT (r->>'state'='alone' AND j.description ? 'file'))
    THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  INSERT INTO platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal,wave,record_id,revision,label,before,after,seen,state,why)
    SELECT j.tenant_id,j.environment_id,job,first+o::integer-1,(r->>'wave')::integer,(r->>'id')::uuid,(r->>'revision')::bigint,r->>'label',r->'before',r->'after',r->>'seen',r->>'state',r->>'why'
      FROM jsonb_array_elements(records) WITH ORDINALITY x(r,o)
      -- Only a row of a file is written twice (`bulk_job_kept` refuses every other).
      ON CONFLICT (tenant_id,environment_id,job_id,ordinal) DO UPDATE SET wave=excluded.wave,record_id=excluded.record_id,revision=excluded.revision,label=excluded.label,
        before=excluded.before,after=excluded.after,seen=excluded.seen,state=excluded.state,why=excluded.why;
  GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $$;

-- As 0406; new: of a file, what was made has nothing in `before` and is archived; the last row goes first.
CREATE OR REPLACE FUNCTION platform.bulk_job_undo(c uuid,of_job uuid,job uuid,asked text,at_once boolean,unread text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d platform.bulk_jobs:=north_star_internal.bulk_job_of(c,of_job,true); file boolean:=d.description ? 'file'; last integer; BEGIN
  IF d.state NOT IN ('done','stopped') THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
  -- Nothing of it may still be under way: a piece holds its records until its transaction ends, and one by itself was
  -- written down as sent. It does not wait for them: they need the job's row, which is held here.
  IF d.emptied_at IS NOT NULL THEN RAISE EXCEPTION 'bulk.gone' USING ERRCODE='55000'; END IF;
  IF EXISTS(SELECT FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'begun'))
    THEN RAISE EXCEPTION 'bulk.ending' USING ERRCODE='55000'; END IF;
  <<still_held>> BEGIN PERFORM FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(d.tenant_id,d.environment_id,of_job)
      AND r.state IN ('open','alone') ORDER BY r.ordinal FOR UPDATE NOWAIT;
    EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'bulk.ending' USING ERRCODE='55000'; END still_held;
  INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together,undo_of)
    VALUES(d.tenant_id,d.environment_id,job,c,d.owner_principal_id,d.description,asked,at_once,of_job);
  SELECT max(r.ordinal) INTO last FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(d.tenant_id,d.environment_id,of_job);
  INSERT INTO platform.bulk_job_records(tenant_id,environment_id,job_id,ordinal,wave,record_id,revision,label,before,after,state,why)
    SELECT d.tenant_id,d.environment_id,job,CASE WHEN file THEN last+1-r.ordinal ELSE r.ordinal END,CASE WHEN NOT at_once THEN d.total+1-r.wave END,r.record_id,coalesce(r.left_revision,r.revision),r.label,
        CASE WHEN NOT x.known THEN '{}' WHEN file THEN r.after-ARRAY['w','c'] ELSE r.after END,CASE WHEN x.known THEN r.before ELSE '{}' END,
        CASE WHEN x.known THEN 'open' ELSE 'skipped' END,CASE WHEN NOT x.known THEN unread END
      FROM platform.bulk_job_records r CROSS JOIN LATERAL (SELECT r.left_revision IS NOT NULL AND r.after<>'{}'
        AND (file OR NOT EXISTS(SELECT FROM jsonb_object_keys(r.after) k WHERE NOT r.before ? k)) AS known) x
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'done')
        AND NOT EXISTS(SELECT FROM platform.bulk_jobs b JOIN platform.bulk_job_records u USING (tenant_id,environment_id,job_id)
          WHERE (b.tenant_id,b.environment_id,b.undo_of,u.record_id)=(d.tenant_id,d.environment_id,of_job,r.record_id)
            AND b.began_at IS NOT NULL AND u.state IN ('done','skipped'));
  RETURN platform.bulk_job_show(c,job); END $$;

-- As 0406; new: a file that is being checked, or was checked and waits for the yes, for a day.
CREATE OR REPLACE FUNCTION platform.bulk_jobs_mine(c uuid,most integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_caller(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(north_star_internal.bulk_job_said(x)#-'{description,recordIds}' ORDER BY coalesce(x.began_at,x.made_at) DESC,x.job_id),'[]') FROM (
    SELECT b.* FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.owner_principal_id,b.company_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),who,c)
      AND (b.began_at IS NOT NULL OR (b.description ? 'file' AND b.emptied_at IS NULL AND b.made_at>clock_timestamp()-interval '1 day')) AND (b.ended_at IS NULL OR b.ended_at>clock_timestamp()-interval '1 day')
      ORDER BY coalesce(b.began_at,b.made_at) DESC,b.job_id LIMIT least(most,100)) x); END $$;

-- As 0406; new: a file whose rows are all there and still being checked.
CREATE OR REPLACE FUNCTION platform.bulk_jobs_due() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); old uuid; BEGIN
  IF session_user<>'north_star_workflow_worker' THEN RAISE EXCEPTION 'bulk.unavailable' USING ERRCODE='42501'; END IF;
  UPDATE platform.bulk_jobs b SET state='paused',why='left' WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.job_id IN
    (SELECT x.job_id FROM platform.bulk_jobs x WHERE (x.tenant_id,x.environment_id,x.state)=(t,e,'running') AND north_star_internal.bulk_job_left(x)
      FOR UPDATE SKIP LOCKED);
  UPDATE platform.bulk_jobs b SET state='stopped',why='waited',ended_at=clock_timestamp() WHERE (b.tenant_id,b.environment_id,b.job_id)=(t,e,
    (SELECT x.job_id FROM platform.bulk_jobs x WHERE (x.tenant_id,x.environment_id,x.state)=(t,e,'paused') AND x.emptied_at IS NULL
      AND x.keep_until<=clock_timestamp() ORDER BY x.keep_until LIMIT 1 FOR UPDATE SKIP LOCKED));
  SELECT b.job_id INTO old FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.emptied_at IS NULL
    AND b.state NOT IN ('running','paused') AND b.keep_until<=clock_timestamp() ORDER BY b.keep_until LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF old IS NOT NULL THEN
    UPDATE platform.bulk_jobs b SET emptied_at=clock_timestamp(),description=jsonb_build_object('operationId',b.description->'operationId','queryId',b.description->'queryId',
        'list','{}'::jsonb,'change','{}'::jsonb),deed=b.deed||'{"amount":null}' WHERE (b.tenant_id,b.environment_id,b.job_id)=(t,e,old);
    UPDATE platform.bulk_job_records r SET before='{}',after='{}',label=NULL,why=NULL,seen=NULL WHERE (r.tenant_id,r.environment_id,r.job_id)=(t,e,old); END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('jobId',x.job_id,'companyId',x.company_id,'ownerId',x.owner_principal_id) ORDER BY x.began_at,x.job_id),'[]')
    FROM (SELECT b.* FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND (b.state='running' OR (b.state='gathering' AND b.emptied_at IS NULL
      AND (b.description->'file') ? 'count' AND b.made_at>clock_timestamp()-interval '1 day'
      AND (b.description#>>'{file,count}')::integer=(SELECT count(*) FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id)=(t,e,b.job_id))))
    ORDER BY b.began_at NULLS LAST,b.job_id LIMIT 100) x); END $$;

-- As 0391; new: a running file job brings its records in with as many transactions as it has pieces.
CREATE OR REPLACE FUNCTION platform.record_file_import(import uuid,entity text,company uuid,file text,digest text,records jsonb,page text,step text,undo text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  person uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; kept integer; more integer; j platform.bulk_jobs; BEGIN
  IF jsonb_typeof(records) IS DISTINCT FROM 'array' OR jsonb_array_length(records) NOT BETWEEN 1 AND 1200 THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  SELECT * INTO j FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.job_id)=(tn,en,import);
  IF j.job_id IS NOT NULL AND (j.owner_principal_id IS DISTINCT FROM person OR j.state<>'running' OR j.undo_of IS NOT NULL OR step IS NOT NULL
      OR (company IS NOT NULL AND j.company_id<>company)
      OR (j.description#>>'{file,entityId}',j.description#>>'{file,page}',j.description#>>'{file,name}',j.description#>>'{file,sha256}')
        IS DISTINCT FROM (entity,page,file,digest)
      -- Each record of the type is a row that was checked and waits for its turn; what is made beside one names its row.
      OR EXISTS (SELECT FROM jsonb_to_recordset(records) x(e text,r uuid,n integer) WHERE NOT EXISTS (
        SELECT FROM jsonb_to_recordset(records) m(e text,r uuid,n integer) JOIN platform.bulk_job_records w ON (w.tenant_id,w.environment_id,w.job_id,w.record_id)=(tn,en,import,m.r)
          WHERE m.e=entity AND w.state IN ('open','alone','begun') AND w.seen IS NOT NULL
            AND CASE WHEN x.e=entity THEN x.r=m.r ELSE x.n=m.n OR w.after->'rows' @> jsonb_build_array(jsonb_build_object('n',x.n)) END))) THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  INSERT INTO platform.file_imports(tenant_id,environment_id,import_id,entity_id,company_id,principal_id,file_name,file_sha256,page_id,step_id,undo_id)
    VALUES(tn,en,import,entity,company,person,file,digest,page,step,undo) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS kept=ROW_COUNT;
  -- Only an import whose rows are each a transaction of their own, or a job (just asked), goes on, and only as itself.
  IF kept=0 AND ((step IS NULL AND j.job_id IS NULL) OR NOT EXISTS (SELECT FROM platform.file_imports f WHERE (f.tenant_id,f.environment_id,f.import_id)=(tn,en,import)
      AND (f.entity_id,f.company_id,f.principal_id,f.file_name,f.file_sha256,f.page_id,f.step_id,f.undo_id)
        IS NOT DISTINCT FROM (entity,company,person,file,digest,page,step,undo))) THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  INSERT INTO platform.file_import_records(tenant_id,environment_id,import_id,entity_id,record_id,file_row,change_document_id)
    SELECT tn,en,import,x.e,x.r,x.n,p.id FROM jsonb_to_recordset(records) x(e text,r uuid,n integer,w jsonb)
      CROSS JOIN LATERAL (SELECT north_star_internal.file_import_press(x.e,x.r,'IMPORT') AS id) p WHERE x.w IS NULL AND p.id IS NOT NULL;
  GET DIAGNOSTICS kept=ROW_COUNT;
  INSERT INTO platform.file_import_changes(tenant_id,environment_id,import_id,entity_id,record_id,file_row,change_document_id,before_values)
    SELECT tn,en,import,x.e,x.r,x.n,p.id,x.w FROM jsonb_to_recordset(records) x(e text,r uuid,n integer,w jsonb)
      CROSS JOIN LATERAL (SELECT north_star_internal.file_import_press(x.e,x.r,'IMPORT') AS id) p WHERE x.w IS NOT NULL AND p.id IS NOT NULL;
  GET DIAGNOSTICS more=ROW_COUNT;
  IF kept+more<>jsonb_array_length(records) THEN RAISE EXCEPTION 'import.reviewChanged'; END IF; END $$;
