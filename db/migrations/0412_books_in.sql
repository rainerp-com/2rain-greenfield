-- BOOKS-IN-1 (docs/execution/packets/BOOKS-IN-1.md): entries with their lines from a file, posted as they come in.
--
-- One new function that reads, for whoever may post the journal, and two functions of 0411 said anew: one with a
-- condition more, one with an argument more, for the same callers. No table, role, right or login.

-- What stands against posting a journal that is ready, line by line, so that a list of a thousand names its wrong ones
-- by row. The ledger's own Post asks all of it again and is the last word. NULL: no such journal here. It tells of the
-- chart only what the lines name already: whether a code is there, in use, and open to a journal.
CREATE FUNCTION platform.ledger_entry_doubts(released uuid, operation text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b record; books platform.ledger_companies; head record; minor smallint; answer jsonb; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id, ptr.environment_id, ptr.release_id) = (t, e, released))
    OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId' = operation
        AND north_star_internal.ledger_may(company, op->>'permissionId', b.header->>'entityId'))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  EXECUTE format('SELECT to_char(h.%I, ''YYYY-MM-DD'') AS day, h.%I AS currency FROM north_star_module.%I h'
      ' WHERE (h.tenant_id, h.environment_id, h.legal_entity_id, h.%I) = ($1, $2, $3, $4) AND h.%I IS NULL',
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,date}'),
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,currency}'), b.header->>'physicalTableName',
      b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO head USING t, e, company, draft_id;
  IF head.day IS NULL THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = head.currency;
  EXECUTE format('SELECT jsonb_build_object(''count'', count(*), ''debit'', coalesce(sum(l.amount) FILTER (WHERE l.side = $5), 0)::text,'
      ' ''credit'', coalesce(sum(l.amount) FILTER (WHERE l.side = $6), 0)::text,'
      ' ''lines'', coalesce(jsonb_agg(jsonb_build_object(''line'', l.place, ''account'', l.code, ''amount'', l.amount::text, ''doubt'', l.doubt)'
      ' ORDER BY l.place) FILTER (WHERE l.doubt IS NOT NULL), ''[]'')) FROM (SELECT row_number() OVER (ORDER BY x.%1$I) AS place, x.%2$I AS code,'
      ' x.%3$I AS side, x.%4$I AS amount, CASE WHEN a.account_id IS NULL THEN ''unknown'' WHEN NOT a.active THEN ''inactive'''
      ' WHEN r.control_subledger_id IS NOT NULL THEN ''papers'''
      ' WHEN EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) = ($1, $2, $3, a.account_id))'
      ' THEN ''engine'' WHEN x.%4$I <= 0 THEN ''notPositive'' WHEN x.%4$I <> round(x.%4$I, coalesce($7, 0)) THEN ''decimals'' END AS doubt'
      ' FROM north_star_module.%5$I x LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_code) = ($1, $2, $3, x.%2$I)'
      ' LEFT JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id'
      ' WHERE (x.tenant_id, x.environment_id, x.legal_entity_id, x.%6$I) = ($1, $2, $3, $4) AND x.%7$I IS NULL) l',
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,side}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'), b.line->>'physicalTableName',
      b.relation#>>'{relationColumn,physicalName}', b.line#>>'{archive,archivedAtColumn}')
    INTO answer USING t, e, company, draft_id, b.binding#>>'{options,debit}', b.binding#>>'{options,credit}', minor;
  RETURN answer || jsonb_build_object('day', head.day, 'currency', head.currency, 'places', minor,
    'booksStart', to_char(books.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD')); END $$;
REVOKE ALL ON FUNCTION platform.ledger_entry_doubts(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_entry_doubts(uuid,text,uuid,uuid) TO north_star_runtime;

-- As 0411; new: a job whose page has a step says which one ran on each record, and what undoes it. Both are those the
-- job was checked with, and they stand with the import, so it is taken back by them whatever the page says later.
CREATE OR REPLACE FUNCTION platform.record_file_import(import uuid,entity text,company uuid,file text,digest text,records jsonb,page text,step text,undo text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tn uuid:=north_star_internal.trusted_tenant_id(); en uuid:=north_star_internal.trusted_environment_id();
  person uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; kept integer; more integer; j platform.bulk_jobs; BEGIN
  IF jsonb_typeof(records) IS DISTINCT FROM 'array' OR jsonb_array_length(records) NOT BETWEEN 1 AND 1200 THEN
    RAISE EXCEPTION 'import.reviewChanged'; END IF;
  SELECT * INTO j FROM platform.bulk_jobs b WHERE (b.tenant_id,b.environment_id,b.job_id)=(tn,en,import);
  IF j.job_id IS NOT NULL AND (j.owner_principal_id IS DISTINCT FROM person OR j.state<>'running' OR j.undo_of IS NOT NULL
      OR (j.description#>>'{file,step,run}',j.description#>>'{file,step,undo}') IS DISTINCT FROM (step,undo)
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

-- As 0411, with one argument more: a later day that the person names for what could not go back on its own (its month
-- was closed since). It stands in the job, and only then what stayed the first time is tried again.
DROP FUNCTION platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text);
CREATE FUNCTION platform.bulk_job_undo(c uuid,of_job uuid,job uuid,asked text,at_once boolean,unread text,later date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d platform.bulk_jobs:=north_star_internal.bulk_job_of(c,of_job,true); file boolean:=d.description ? 'file'; last integer; BEGIN
  IF later IS NOT NULL AND NOT (file AND (d.description->'file') ? 'step') THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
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
    VALUES(d.tenant_id,d.environment_id,job,c,d.owner_principal_id,
      CASE WHEN later IS NULL THEN d.description ELSE jsonb_set(d.description,'{file,undoDay}',to_jsonb(to_char(later,'YYYY-MM-DD'))) END,asked,at_once,of_job);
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
            AND b.began_at IS NOT NULL AND u.state IN ('done',CASE WHEN later IS NULL THEN 'skipped' END));
  RETURN platform.bulk_job_show(c,job); END $$;
REVOKE ALL ON FUNCTION platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text,date) TO north_star_runtime;
