-- BOOKS-START-1, slice 3 (docs/execution/packets/BOOKS-START-1.md): a step of a ready-made set may be done with a list that a
-- person gives, by the one job engine of 0424. Its job is begun under the key of the step, so that key tells whether it is done,
-- as the receipt of an act does. Said anew: one inside function, and ledger_set_books_start, which now asks one question that the way back of
-- a set asks too; changed by two phrases: opening_bills_read, further down. New for a login: platform.ledger_start_rests, which
-- reads. No table, right, role or login.

-- Whether a step with a list is done. Brought in: its job is over and brought something in, or all of it was there. Taken back: nothing that it
-- brought in is left, by whichever door it went; rows that are acts on the company (accounts) may stay where they are used, once
-- the job that takes them back is over. The company is that of the run.
CREATE FUNCTION north_star_internal.ready_set_list_done(run uuid,step jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH own AS (SELECT b.* FROM platform.bulk_jobs b JOIN platform.ready_set_runs r USING (tenant_id,environment_id,company_id)
      WHERE (b.tenant_id,b.environment_id,r.run_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),run)
        AND b.start_key IN ((step->>'request')::uuid,(step#>>'{undoes,request}')::uuid)
        AND b.owner_principal_id IN (SELECT v.principal_id FROM platform.ready_set_versions v
          WHERE (v.tenant_id,v.environment_id,v.run_id)=(b.tenant_id,b.environment_id,run) AND v.state IN ('agreed','back')))
  SELECT CASE WHEN step ? 'undoes' THEN
      EXISTS (SELECT FROM own b WHERE b.start_key=(step->>'request')::uuid AND b.undo_of IS NOT NULL AND b.state IN ('stopped','done')
        AND (step#>>'{list,act}'='true' OR b.done=b.total))
      OR EXISTS (SELECT FROM own b WHERE b.start_key=(step#>>'{undoes,request}')::uuid AND b.undo_of IS NULL AND b.emptied_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.bulk_job_records x WHERE (x.tenant_id,x.environment_id,x.job_id,x.state)=(b.tenant_id,b.environment_id,b.job_id,'done')
          AND NOT EXISTS (SELECT FROM platform.bulk_jobs u JOIN platform.bulk_job_records y USING (tenant_id,environment_id,job_id)
            WHERE (u.tenant_id,u.environment_id,u.undo_of,y.record_id,y.state)=(b.tenant_id,b.environment_id,b.job_id,x.record_id,'done'))))
    ELSE EXISTS (SELECT FROM own b WHERE b.start_key=(step->>'request')::uuid AND b.undo_of IS NULL AND b.state IN ('stopped','done')
      AND (b.done>0 OR b.skipped=b.total)) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_list_done(uuid,jsonb) FROM PUBLIC;

-- Whether a step of a plan did its act: the receipt under its key, or, for a step with a list, the job begun under its key;
-- left by somebody who gave a yes in this very run.
CREATE OR REPLACE FUNCTION north_star_internal.ready_set_step_done(run uuid,step jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT step ? 'request' AND CASE WHEN step ? 'list' THEN north_star_internal.ready_set_list_done(run,step)
    ELSE EXISTS (SELECT FROM platform.semantic_operation_receipts r
    WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND r.idempotency_key=(step->>'request')::uuid AND r.action_id=step->>'operation'
      AND r.principal_id IN (SELECT v.principal_id FROM platform.ready_set_versions v
        WHERE (v.tenant_id,v.environment_id,v.run_id)=(r.tenant_id,r.environment_id,run) AND v.state IN ('agreed','back'))) END
$$;

-- A set opens the pages of old papers before the company has books. `opening_bills_read` (0309, 0453) asked the business day of
-- such a company too once PostgreSQL kept one plan for it, from about its sixth call in a session, and failed. It is asked only
-- where there are books, and that phrase changes no answer for a company with books. The second phrase does: for such a company
-- the answer now also holds `home`, the currency its books are kept in. A set refuses papers in another one before its yes,
-- because it could not say exactly what they come to.
-- Behind a real sign-in that waits for the owner's yes, which the installer writes down as `openPapersHome` (0277): until then
-- it is not told, only that it is not (`homeShut`), and a set takes no old papers. Without one, as in the demo, nobody waits.
DO $$ DECLARE said text; one text[]; BEGIN
  said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
    WHERE p.pronamespace = 'platform'::regnamespace AND p.proname = 'opening_bills_read'));
  FOREACH one SLICE 1 IN ARRAY ARRAY[
      ['north_star_internal.ledger_business_day(c,clock_timestamp())',
       'CASE WHEN books.company_id IS NOT NULL THEN north_star_internal.ledger_business_day(c,clock_timestamp()) END'],
      ['jsonb_build_object(''start'',books.books_start,', '(CASE WHEN books.home_currency IS NULL THEN ''{}'' WHEN NOT EXISTS (SELECT FROM platform.staff_relying_parties p WHERE (p.tenant_id,p.environment_id)=(t,e))
          OR ''openPapersHome''=ANY(north_star_internal.staff_open_change_kinds(t,e)) THEN jsonb_build_object(''home'',books.home_currency)
        ELSE ''{"homeShut":true}''::jsonb END)||jsonb_build_object(''start'',books.books_start,']] LOOP
    IF length(said) - length(replace(said, one[1], '')) IS DISTINCT FROM length(one[1]) THEN
      RAISE EXCEPTION 'BOOKS-START-1: opening_bills_read is not the text this change was written for'; END IF;
    said := replace(said, one[1], one[2]); END LOOP;
  EXECUTE said; END $$;

-- What holds the first day of the books where it is: the name of the refusal, or NULL. One text for the act that moves it and
-- for whoever asks beforehand, so that they cannot part. `moves`: to another day than it has; `off`: to none. `going`: records
-- whose openings go back before it; nothing of them counts. Nothing may stand but openings and their exact opposites, with
-- every day at nothing for each account and currency, and no paper that was carried in.
CREATE FUNCTION north_star_internal.ledger_start_held(company uuid,moves boolean,off boolean,going uuid[]) RETURNS text
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF EXISTS (SELECT FROM platform.ledger_entries x LEFT JOIN platform.ledger_entries o
        ON (o.tenant_id,o.environment_id,o.entry_id)=(x.tenant_id,x.environment_id,x.reverses_entry_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company) AND coalesce(o.entry_kind,x.entry_kind)<>'opening')
    OR EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
        LEFT JOIN platform.ledger_entries o ON (o.tenant_id,o.environment_id,o.entry_id)=(x.tenant_id,x.environment_id,x.reverses_entry_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND NOT coalesce(coalesce(o.record_id,x.record_id)=ANY(going),false)
      GROUP BY x.accounting_date,l.account_id,l.currency_code
      HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0)
    OR EXISTS (SELECT FROM platform.open_item_carry_ins i
      WHERE (i.tenant_id,i.environment_id,i.company_id)=(t,e,company) AND i.released_at IS NULL AND i.record_id<>ALL(going))
    THEN RETURN 'ledger.booksStartLocked'; END IF;
  IF moves THEN
    IF EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company) AND c.closed_through IS NOT NULL)
      OR EXISTS (SELECT FROM platform.bank_reconciliations b
        WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.state<>'discarded') THEN RETURN 'ledger.booksStartUsed'; END IF;
    IF EXISTS (SELECT FROM platform.stock_accounting_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company))
      AND (off OR EXISTS (SELECT FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company))) THEN RETURN 'ledger.booksStartStock'; END IF; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_start_held(uuid,boolean,boolean,uuid[]) FROM PUBLIC;

-- The text of 0454; its own conditions stand in the function above.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_set_books_start(company uuid, day date) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  books platform.ledger_companies; held text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO books FROM platform.ledger_companies WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  held := north_star_internal.ledger_start_held(company, books.books_start IS NOT NULL AND day IS DISTINCT FROM books.books_start, day IS NULL, '{}');
  IF held IS NOT NULL THEN RAISE EXCEPTION '%', held; END IF;
  UPDATE platform.ledger_companies SET books_start = day
    WHERE (tenant_id, environment_id, company_id) = (t, e, company); END $$;

-- What the lists of the sets of a company brought in, by run: each job that was begun under the key of a step with a list,
-- whose it is, and each record that it made. Also of what went back since. `record_id` is NULL for a job that made none.
CREATE FUNCTION north_star_internal.ready_set_brought(company uuid) RETURNS TABLE(run_id uuid,owner_principal_id uuid,record_id uuid)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT k.run_id,b.owner_principal_id,x.record_id
    FROM (SELECT DISTINCT r.tenant_id,r.environment_id,r.run_id,(s.one->>'request')::uuid AS request
        FROM platform.ready_set_runs r JOIN platform.ready_set_versions v USING (tenant_id,environment_id,run_id)
          CROSS JOIN LATERAL jsonb_array_elements(v.plan) s(one)
        WHERE (r.tenant_id,r.environment_id,r.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)
          AND v.state='agreed' AND s.one ? 'list') k
      JOIN platform.bulk_jobs b ON (b.tenant_id,b.environment_id,b.start_key,b.company_id)=(k.tenant_id,k.environment_id,k.request,company) AND b.undo_of IS NULL
      LEFT JOIN platform.bulk_job_records x ON (x.tenant_id,x.environment_id,x.job_id,x.state)=(b.tenant_id,b.environment_id,b.job_id,'done')
$$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_brought(uuid) FROM PUBLIC;

-- What would keep in the books what goes back in one yes: why, and the entries that hold it, with number and day only.
-- `run` empty: the first day of the books goes too, and whatever holds that day counts, but for the openings of `going`. That
-- is asked by who may set up the books. A run of a set: the day stays, because that run did not set it, and only what the
-- company booked itself counts: no opening, whoever brought it in, and no entry that a list of this run brought in, nor its
-- opposite, also once it went back; of another run only what did not go back. That is also asked by who brought a list of that
-- run in, who may have no right to set up the books: they are told why, and the entries only if they may read the journal. It
-- changes nothing.
CREATE FUNCTION platform.ledger_start_rests(company uuid,going uuid[],run uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); why text; may boolean; answer jsonb; BEGIN
  may:=coalesce(north_star_internal.ledger_may(company,'northstar.ledger:permission.books_configure','northstar.ledger:capability.books'),false);
  IF NOT may AND NOT EXISTS (SELECT FROM north_star_internal.ready_set_brought(company) b
      WHERE (b.run_id,b.owner_principal_id)=(run,nullif(current_setting('north_star.principal_id',true),'')::uuid)) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company)
      AND c.books_start IS NOT NULL) THEN RETURN NULL; END IF;
  IF run IS NULL THEN
    why:=north_star_internal.ledger_start_held(company,true,true,coalesce(going,'{}'));
    IF why IS NULL THEN RETURN NULL; END IF; END IF;
  WITH every AS (SELECT x.entry_id,x.entry_number,x.accounting_date,coalesce(o.entry_kind,x.entry_kind) AS kind,coalesce(o.record_id,x.record_id) AS of,
          o.entry_id IS NOT NULL OR x.entry_id IN (SELECT z.reverses_entry_id FROM platform.ledger_entries z
            WHERE (z.tenant_id,z.environment_id,z.company_id)=(t,e,company) AND z.reverses_entry_id IS NOT NULL) AS turned
        FROM platform.ledger_entries x LEFT JOIN platform.ledger_entries o ON (o.tenant_id,o.environment_id,o.entry_id)=(x.tenant_id,x.environment_id,x.reverses_entry_id)
        WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,company)),
      stands AS (SELECT DISTINCT y.of FROM every y JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.entry_id)=(t,e,y.entry_id)
        WHERE run IS NULL AND y.kind='opening' AND NOT coalesce(y.of=ANY(going),false) GROUP BY y.of,l.account_id,l.currency_code
        HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0),
      -- A paper that was carried in by a list is booked as an opening; whatever else is booked on it is the company's own.
      brought AS (SELECT b.record_id,bool_or(b.run_id=run) AS mine FROM north_star_internal.ready_set_brought(company) b
        WHERE run IS NOT NULL AND b.record_id IS NOT NULL AND NOT EXISTS (SELECT FROM every y WHERE y.kind='opening' AND y.of=b.record_id) GROUP BY 1),
      own AS (SELECT y.* FROM every y LEFT JOIN brought b ON b.record_id=y.of
        WHERE (y.kind<>'opening' AND (b.record_id IS NULL OR NOT (b.mine OR y.turned))) OR EXISTS (SELECT FROM stands s WHERE s.of IS NOT DISTINCT FROM y.of))
    SELECT jsonb_build_object('why',coalesce(why,'ledger.ownEntry'),'count',(SELECT count(*) FROM own),'entries',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'number',f.entry_number,'day',to_char(f.accounting_date,'YYYY-MM-DD')) ORDER BY f.entry_number),'[]')
      FROM (SELECT * FROM own ORDER BY entry_number LIMIT 3) f)) INTO answer;
  IF why IS NULL AND (answer->>'count')::bigint=0 THEN RETURN NULL; END IF;
  IF NOT (may OR coalesce(north_star_internal.ledger_may(company,'northstar.ledger:permission.journal_read','northstar.ledger:capability.journal'),false)) THEN
    RETURN answer||'{"count":0,"entries":[]}'; END IF;
  RETURN answer; END $$;
REVOKE ALL ON FUNCTION platform.ledger_start_rests(uuid,uuid[],uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_start_rests(uuid,uuid[],uuid) TO north_star_runtime;

-- No new yes, to go on or to take back, and no putting away, while a list of the yes before it is still coming in or going back: the new one would
-- cover a second job, or the run would be over, and nothing would know the first any more. It is asked under the lock of the set, which the press that
-- begins such a job holds as well.
CREATE FUNCTION north_star_internal.ready_set_list_waits() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.ready_set_versions v CROSS JOIN LATERAL jsonb_array_elements(v.plan) s(one)
      JOIN platform.bulk_jobs b ON (b.tenant_id,b.environment_id,b.start_key)=(v.tenant_id,v.environment_id,(s.one->>'request')::uuid)
      WHERE (v.tenant_id,v.environment_id,v.run_id,v.revision)=(NEW.tenant_id,NEW.environment_id,NEW.run_id,NEW.revision-1)
        AND s.one ? 'list' AND b.state IN ('running','paused')) THEN RAISE EXCEPTION 'readySet.listUnderWay'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ready_set_list_waits() FROM PUBLIC;
CREATE TRIGGER list_waits BEFORE INSERT ON platform.ready_set_versions FOR EACH ROW WHEN (NEW.state IN ('agreed','back','away'))
  EXECUTE FUNCTION north_star_internal.ready_set_list_waits();
