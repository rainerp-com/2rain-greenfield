-- BOOKS-IN-1 (docs/execution/packets/BOOKS-IN-1.md): entries with their lines from a file, posted as they come in.
--
-- One new function that reads, for whoever may post the journal, and five functions of 0424 and 0425 said anew: one with
-- a condition more, one with an argument more, three for the one new column, for the same callers. No table, role, right
-- or login.

-- What stands against posting a journal that is ready, line by line, so that a list of a thousand names its wrong ones
-- by row. The ledger's own Post asks all of it again and is the last word. NULL: no such journal here. It tells of the
-- chart only what the lines name already: whether a code is there, in use, and open to a journal.
CREATE FUNCTION platform.ledger_entry_doubts(released uuid, operation text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b record; books platform.ledger_companies; head record; minor smallint; answer jsonb; one record; BEGIN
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
  -- A line on the account of a sales tax, or one that names a tax: the ledger's own question, asked of each by itself.
  FOR one IN EXECUTE format('SELECT * FROM (SELECT row_number() OVER (ORDER BY x.%1$I) AS place, x.%2$I AS code, x.%3$I::text AS amount,'
      ' a.account_id, jsonb_build_object(''account'', x.%2$I%4$s) AS line'
      ' FROM north_star_module.%5$I x LEFT JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_code) = ($1, $2, $3, x.%2$I)'
      ' WHERE (x.tenant_id, x.environment_id, x.legal_entity_id, x.%6$I) = ($1, $2, $3, $4) AND x.%7$I IS NULL) l'
      ' WHERE l.account_id IS NOT NULL AND ($5 OR EXISTS (SELECT FROM north_star_internal.ledger_account_taxes($3, l.account_id))) ORDER BY l.place',
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'),
      CASE WHEN b.binding ? 'handTax' THEN format(', ''taxName'', x.%I, ''taxUse'', x.%I',
        north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,taxFieldId}'),
        north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,useFieldId}')) ELSE '' END, b.line->>'physicalTableName',
      b.relation#>>'{relationColumn,physicalName}', b.line#>>'{archive,archivedAtColumn}')
    USING t, e, company, draft_id, b.binding ? 'handTax' LOOP
    <<of_tax>> BEGIN PERFORM north_star_internal.ledger_hand_tax(company, one.account_id, b.binding->'handTax', one.line);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM !~ '^ledger\.handTax[A-Za-z]+: ' THEN RAISE; END IF;
      IF NOT EXISTS (SELECT FROM jsonb_array_elements(answer->'lines') l WHERE (l->>'line')::bigint = one.place) THEN
        answer := jsonb_set(answer, '{lines}', (answer->'lines') || jsonb_build_object('line', one.place, 'account', one.code,
          'amount', one.amount, 'doubt', substring(SQLERRM FROM '^ledger\.([A-Za-z]+): '))); END IF; END of_tax; END LOOP;
  RETURN answer || jsonb_build_object('day', head.day, 'currency', head.currency, 'places', minor,
    'booksStart', to_char(books.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD')); END $$;
REVOKE ALL ON FUNCTION platform.ledger_entry_doubts(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_entry_doubts(uuid,text,uuid,uuid) TO north_star_runtime;

-- As 0425; new: a job whose page has a step says which one ran on each record, and what undoes it. Both are those the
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

-- Why a record stayed when its import was taken back, where that is a reason the program goes by: `closed`, the month of
-- its own day was closed since. It is a mark of its own; `why` holds words for a person, and nothing reads them again.
ALTER TABLE platform.bulk_job_records ADD COLUMN stays text CHECK (stays='closed'),
  ADD CONSTRAINT bulk_job_records_stays_of_one_that_stayed CHECK (stays IS NULL OR state IN ('skipped','failed'));

-- As 0425; new: that mark is set together with what became of the record.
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
        AND becomes-ARRAY['state','why','stays','left_revision','held_until']=was-ARRAY['state','why','stays','left_revision','held_until'] THEN RETURN NEW; END IF;
      IF becomes=was||'{"before":{},"after":{},"label":null,"why":null,"seen":null}' AND EXISTS(SELECT FROM platform.bulk_jobs b
        WHERE (b.tenant_id,b.environment_id,b.job_id)=(OLD.tenant_id,OLD.environment_id,OLD.job_id) AND b.emptied_at IS NOT NULL) THEN RETURN NEW; END IF; END IF; END IF;
  RAISE EXCEPTION 'bulk.kept' USING ERRCODE='55000'; END $$;

-- As 0424; new: `marks` may say `stays`.
CREATE OR REPLACE FUNCTION platform.bulk_job_mark(c uuid,job uuid,marks jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs; n record; BEGIN
  PERFORM north_star_internal.bulk_job_of(c,job,false);
  WITH m AS (SELECT (x->>'ordinal')::integer AS ordinal,x->>'state' AS state,x->>'why' AS why,x->>'stays' AS stays,(x->>'revision')::bigint AS revision FROM jsonb_array_elements(marks) x),
    y AS (UPDATE platform.bulk_job_records r SET state=m.state,why=left(m.why,2000),stays=CASE WHEN m.state IN ('skipped','failed') THEN m.stays END,left_revision=CASE WHEN m.state='done' THEN m.revision END,held_until=NULL FROM m
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.ordinal)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),job,m.ordinal)
        AND r.state IN ('open','alone','begun') AND m.state IN ('open','alone','done','skipped','failed') RETURNING r.state)
    SELECT (count(*) FILTER (WHERE y.state='done'))::integer AS done,(count(*) FILTER (WHERE y.state='skipped'))::integer AS skipped,
      (count(*) FILTER (WHERE y.state='failed'))::integer AS failed INTO n FROM y;
  -- The row of the job last and only for a moment: pieces that run beside each other wait for each other here alone.
  j:=north_star_internal.bulk_job_of(c,job,true);
  IF n.done+n.skipped+n.failed=0 THEN RETURN north_star_internal.bulk_job_said(j); END IF;
  UPDATE platform.bulk_jobs b SET done=b.done+n.done,skipped=b.skipped+n.skipped,failed=b.failed+n.failed,
      state=CASE WHEN b.state IN ('running','paused') AND b.done+n.done+b.skipped+n.skipped+b.failed+n.failed=b.total THEN 'done' ELSE b.state END,
      why=CASE WHEN b.state IN ('running','paused') AND b.done+n.done+b.skipped+n.skipped+b.failed+n.failed=b.total THEN NULL ELSE b.why END,
      ended_at=CASE WHEN b.state IN ('running','paused') AND b.done+n.done+b.skipped+n.skipped+b.failed+n.failed=b.total THEN clock_timestamp() ELSE b.ended_at END
    WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,job) RETURNING b.* INTO j;
  -- All of another job is back as it was: its values are of no more use.
  IF j.state='done' AND j.undo_of IS NOT NULL THEN
    UPDATE platform.bulk_jobs b SET keep_until=j.ended_at+interval '1 day'
      WHERE (b.tenant_id,b.environment_id,b.job_id)=(j.tenant_id,j.environment_id,j.undo_of) AND b.emptied_at IS NULL AND b.keep_until>j.ended_at+interval '1 day'
        AND NOT EXISTS(SELECT FROM platform.bulk_job_records r WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(b.tenant_id,b.environment_id,b.job_id,'done')
          AND NOT EXISTS(SELECT FROM platform.bulk_jobs x JOIN platform.bulk_job_records u USING (tenant_id,environment_id,job_id)
            WHERE (x.tenant_id,x.environment_id,x.undo_of,u.record_id,u.state)=(b.tenant_id,b.environment_id,b.job_id,r.record_id,'done'))); END IF;
  RETURN north_star_internal.bulk_job_said(j); END $$;

-- As 0424; new: it tells `stays`.
CREATE OR REPLACE FUNCTION platform.bulk_job_rows(c uuid,job uuid,states text[],after_ordinal integer,most integer) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE j platform.bulk_jobs:=north_star_internal.bulk_job_of(c,job,false); BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('ordinal',x.ordinal,'recordId',x.record_id,'label',x.label,'before',x.before,'after',x.after,
      'state',x.state,'why',x.why,'stays',x.stays,'underWay',coalesce(x.held_until>clock_timestamp(),false)) ORDER BY x.ordinal),'[]') FROM (SELECT r.* FROM platform.bulk_job_records r
    WHERE (r.tenant_id,r.environment_id,r.job_id)=(j.tenant_id,j.environment_id,job) AND r.state=ANY(states) AND r.ordinal>after_ordinal
      ORDER BY r.ordinal LIMIT least(most,1000)) x); END $$;

-- As 0425, with one argument more: a later day that the person names for what could not go back on its own, because the
-- month of that day was closed since. The day stands in the job, and `late` on each record that goes back on it: only one
-- that stayed for that reason the last time it was tried. All others are tried on their own day, also those whose turn
-- never came. What stayed for a reason that may be over by now (a right, another version of the application, something
-- that rested on it) is tried again too, where a step was run on each record.
DROP FUNCTION platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text);
CREATE FUNCTION platform.bulk_job_undo(c uuid,of_job uuid,job uuid,asked text,at_once boolean,unread text,later date DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE d platform.bulk_jobs:=north_star_internal.bulk_job_of(c,of_job,true); file boolean:=d.description ? 'file'; last integer;
  stepped boolean:=coalesce((d.description->'file') ? 'step',false); BEGIN
  IF later IS NOT NULL AND NOT stepped THEN RAISE EXCEPTION 'bulk.state' USING ERRCODE='55000'; END IF;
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
        CASE WHEN NOT x.known THEN '{}' WHEN file THEN (r.after-ARRAY['w','c'])||CASE WHEN later IS NOT NULL AND tried.stays='closed' THEN '{"late":true}'::jsonb ELSE '{}' END
          ELSE r.after END,CASE WHEN x.known THEN r.before ELSE '{}' END,
        CASE WHEN x.known THEN 'open' ELSE 'skipped' END,CASE WHEN NOT x.known THEN unread END
      FROM platform.bulk_job_records r CROSS JOIN LATERAL (SELECT r.left_revision IS NOT NULL AND r.after<>'{}'
        AND (file OR NOT EXISTS(SELECT FROM jsonb_object_keys(r.after) k WHERE NOT r.before ? k)) AS known) x
      -- What became of it the last time that taking back got to it.
      LEFT JOIN LATERAL (SELECT u.stays FROM platform.bulk_jobs b JOIN platform.bulk_job_records u USING (tenant_id,environment_id,job_id)
        WHERE stepped AND (b.tenant_id,b.environment_id,b.undo_of,u.record_id)=(d.tenant_id,d.environment_id,of_job,r.record_id)
          AND b.began_at IS NOT NULL AND u.state IN ('skipped','failed') ORDER BY b.began_at DESC LIMIT 1) tried ON true
      WHERE (r.tenant_id,r.environment_id,r.job_id,r.state)=(d.tenant_id,d.environment_id,of_job,'done')
        AND NOT EXISTS(SELECT FROM platform.bulk_jobs b JOIN platform.bulk_job_records u USING (tenant_id,environment_id,job_id)
          WHERE (b.tenant_id,b.environment_id,b.undo_of,u.record_id)=(d.tenant_id,d.environment_id,of_job,r.record_id)
            AND b.began_at IS NOT NULL AND u.state IN ('done',CASE WHEN NOT stepped THEN 'skipped' END));
  RETURN platform.bulk_job_show(c,job); END $$;
REVOKE ALL ON FUNCTION platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.bulk_job_undo(uuid,uuid,uuid,text,boolean,text,date) TO north_star_runtime;
