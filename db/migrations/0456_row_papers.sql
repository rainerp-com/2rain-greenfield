-- YEAR-SLIPS-1: a paper for each row of a report (docs/execution/packets/YEAR-SLIPS-1.md).
--
-- 1. platform.report_paper_sets, one row for each press that made something: which report, which days and answers
--    (`series`), everything the figures and the printed words rest on (`rests`, and its lists in `lists`), what the
--    report counted, how the papers look, what got no paper and what it all came to. platform.report_papers, one row for
--    each paper of it: its record, version, the one it takes the place of, its figures and every printed word. A record
--    that was as before gets no new paper. Nothing is ever changed or deleted.
-- 2. report_papers_make keeps a set whole or not at all. It asks, inside: the release and the state of rights are those
--    the program asked under, and both are held; the person may see and add files in that company, reads the company, and
--    holds the read right of every list all of it rests on; the running design has that report with that layout; nobody
--    made a set since the person looked. The papers that stand and what got none are added up again and must be the
--    total of the report. The very same set asked for twice is given back.
-- 3. report_papers_list is the reading half of the source "Papers made by reports": the rights its sets rest on, for the
--    program to ask the rest of; the rows of the sets that passed; and what a look goes on from. report_papers_read
--    gives the words of the papers asked for. Both ask the same as today, with the right to open files, and tell
--    nothing when the release or the state of rights is another one than the program asked under.
-- 4. north_star_internal.staff_member_closed_part: the last text (`files_made`), and that layout, with the figures of a row and the
--    fields of the company it may print, stays closed in the real sign-in until its own review; and so does a report
--    that makes papers by it.
-- No role, permission or table grant. Three EXECUTE grants for the serving login; the reading half also for the role
-- lists are read under.

CREATE TABLE platform.report_paper_sets (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, set_id uuid NOT NULL,
  report_id text NOT NULL,
  -- The days and the answers a set is of, as canonical text: the same again is the next set of one series.
  series text NOT NULL CHECK (length(series) BETWEEN 2 AND 2000),
  set_no integer NOT NULL CHECK (set_no>0), predecessor uuid,
  record_type text NOT NULL,
  -- Everything it was made from (`EngineRests`), asked again of whoever is told of it, and the lists of it.
  rests jsonb NOT NULL, lists text[] NOT NULL CHECK (cardinality(lists)>0),
  -- What the report counted, without names; the look of its papers; the days, names of figures, sums and counts.
  counts jsonb NOT NULL, look jsonb NOT NULL, facts jsonb NOT NULL,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  release_id uuid NOT NULL, made_by uuid NOT NULL, made_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,set_id),
  UNIQUE (tenant_id,environment_id,company_id,report_id,series,set_no),
  UNIQUE (tenant_id,environment_id,predecessor),
  FOREIGN KEY (tenant_id,environment_id,predecessor) REFERENCES platform.report_paper_sets(tenant_id,environment_id,set_id),
  FOREIGN KEY (tenant_id,environment_id,release_id) REFERENCES platform.tenant_releases(tenant_id,environment_id,release_id),
  CHECK ((predecessor IS NULL)=(set_no=1))
);
CREATE INDEX report_paper_sets_made ON platform.report_paper_sets(tenant_id,environment_id,company_id,made_at DESC);
CREATE TABLE platform.report_papers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, paper_id uuid NOT NULL,
  set_id uuid NOT NULL, report_id text NOT NULL, series text NOT NULL,
  record_type text NOT NULL, record_id uuid NOT NULL, title text NOT NULL,
  version integer NOT NULL CHECK (version>0), predecessor uuid,
  -- Nothing is reported of the record any more: this version says so.
  gone boolean NOT NULL,
  -- [{"f":which figure,"per":currency or unit,"v":exact amount}]
  figures jsonb NOT NULL CHECK (jsonb_typeof(figures)='array' AND (NOT gone OR figures='[]'::jsonb)),
  figures_digest text NOT NULL CHECK (figures_digest ~ '^[0-9a-f]{64}$'),
  words_digest text NOT NULL CHECK (words_digest ~ '^[0-9a-f]{64}$'),
  -- Every printed word, as it was.
  content jsonb NOT NULL CHECK (jsonb_typeof(content)='array'),
  -- How much of one file it takes when it is printed, in thousandths: those of a file come to no more than 1000.
  share integer NOT NULL CHECK (share BETWEEN 1 AND 1000),
  PRIMARY KEY (tenant_id,environment_id,paper_id),
  UNIQUE (tenant_id,environment_id,company_id,report_id,series,record_type,record_id,version),
  UNIQUE (tenant_id,environment_id,predecessor),
  FOREIGN KEY (tenant_id,environment_id,set_id) REFERENCES platform.report_paper_sets(tenant_id,environment_id,set_id),
  FOREIGN KEY (tenant_id,environment_id,predecessor) REFERENCES platform.report_papers(tenant_id,environment_id,paper_id),
  CHECK ((predecessor IS NULL)=(version=1)), CHECK (NOT gone OR version>1)
);
CREATE INDEX report_papers_of_set ON platform.report_papers(tenant_id,environment_id,set_id);
CREATE INDEX report_papers_of_record ON platform.report_papers(tenant_id,environment_id,company_id,record_type,record_id);
CREATE TRIGGER report_paper_sets_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.report_paper_sets
  FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();
CREATE TRIGGER report_papers_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.report_papers
  FOR EACH STATEMENT EXECUTE FUNCTION platform.reject_document_mutation();
ALTER TABLE platform.report_paper_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.report_paper_sets FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.report_papers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.report_papers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.report_paper_sets,platform.report_papers FROM PUBLIC,north_star_runtime;

-- Whether the asking person may make (`adding`) or be told of papers in this company at all, before any list.
CREATE FUNCTION north_star_internal.report_papers_may(co uuid,adding boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT co IS NOT NULL
    AND platform.document_boundary_granted('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query')
    AND platform.document_granted(co::text,'northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')
    AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
    AND platform.document_granted(co::text,'northstar.documents:permission.'||CASE WHEN adding THEN 'upload' ELSE 'download' END,
      'northstar.documents:resource.attachments')
$$;
-- The lists of the running design whose read right the asking person holds in this company. One the design has no more
-- is held by nobody.
CREATE FUNCTION north_star_internal.report_papers_lists(co uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH app AS MATERIALIZED (SELECT platform.document_app(i.tenant_id,i.environment_id) AS def FROM platform.document_identity() i),
  granted AS MATERIALIZED (SELECT DISTINCT g.permission_id,g.resource_id,m.legal_entity_id IS NULL OR m.legal_entity_id=co AS here
    FROM platform.document_identity() i JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,principal_id)
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL)
  SELECT coalesce(array_agg(q->>'queryId'),'{}') FROM app, jsonb_array_elements(app.def->'queries') q
    WHERE q->>'lifecycle'='active' AND EXISTS (SELECT FROM jsonb_array_elements(app.def->'permissions') p JOIN granted g
        ON (g.permission_id,g.resource_id)=(p->>'permissionId',p #>> '{resource,targetId}')
      WHERE p->>'permissionId'=q #>> '{permission,targetId}' AND p->>'lifecycle'='active' AND (g.here OR NOT q ? 'legalEntityScope'))
$$;
REVOKE ALL ON FUNCTION north_star_internal.report_papers_may(uuid,boolean),north_star_internal.report_papers_lists(uuid) FROM PUBLIC;

-- Whether the release and the state of rights are still those the program asked under.
CREATE FUNCTION north_star_internal.report_papers_same(released uuid,expected_fence bigint,epoch text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.document_identity() i JOIN platform.active_release_pointers p USING (tenant_id,environment_id)
      WHERE (p.release_id,p.fence)=(released,expected_fence))
    AND epoch=coalesce((SELECT e.policy_version::text FROM platform.document_identity() i
      JOIN platform.current_policy_epochs e USING (tenant_id,environment_id)),'0')
$$;
REVOKE ALL ON FUNCTION north_star_internal.report_papers_same(uuid,bigint,text) FROM PUBLIC;

-- Keeps one set. `made`: report, series, layout, layoutRevision, recordType, seen (the last set the person saw, or null),
-- rests, lists, counts, look, facts, digest, total and apart ([{f,per,v}]: the report's own total, and what got no paper),
-- papers ([{id,type,record,title,gone,figures,figuresDigest,wordsDigest,content,share,version,predecessor}]).
CREATE FUNCTION platform.report_papers_make(company uuid,released uuid,expected_fence bigint,epoch text,made jsonb)
RETURNS TABLE(id uuid,again boolean) LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; asked text[]; last platform.report_paper_sets; made_id uuid:=gen_random_uuid(); wrong boolean; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  -- What was made meanwhile is seen only by a write that reads each time anew.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'rowPapers.isolation'; END IF;
  IF i.principal_id IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE
      (p.tenant_id,p.environment_id,p.release_id,p.fence)=(i.tenant_id,i.environment_id,released,expected_fence) FOR SHARE)
    OR platform.lock_current_policy_epoch(i.tenant_id,i.environment_id) IS DISTINCT FROM epoch THEN
    RAISE EXCEPTION 'rowPapers.rightsMoved'; END IF;
  SELECT array_agg(value) INTO asked FROM jsonb_array_elements_text(made->'lists');
  IF asked IS NULL OR NOT north_star_internal.report_papers_may(company,true)
    OR NOT asked <@ north_star_internal.report_papers_lists(company) THEN RAISE EXCEPTION 'rowPapers.notAllowed'; END IF;
  -- The running design has this report, and it makes papers of this type by this layout; the list the report stands
  -- beside is among those asked for, whatever the program says it rests on.
  IF NOT EXISTS (SELECT FROM platform.document_app(i.tenant_id,i.environment_id) app,
      jsonb_array_elements(app->'surfaces') s, jsonb_array_elements(app->'documentTemplatePointers') t,
      jsonb_array_elements(app->'documentTemplateRevisions') r
    WHERE s #>> '{report,reportId}'=made->>'report' AND s->>'lifecycle'='active'
      AND s #>> '{report,body,source,queryId}'=ANY(asked) AND s #>> '{report,body,engine,papers,layout}'=made->>'layout' AND t->>'templateId'=made->>'layout'
      AND t->>'activeRevisionId'=made->>'layoutRevision' AND r->>'revisionId'=t->>'activeRevisionId'
      AND r->>'documentKind'='reportRow' AND r->>'entityId'=made->>'recordType') THEN
    RAISE EXCEPTION 'rowPapers.rightsMoved'; END IF;
  -- One at a time for a report and its days.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('|','report_papers',i.tenant_id,i.environment_id,company,made->>'report',made->>'series'),0));
  SELECT * INTO last FROM platform.report_paper_sets x WHERE (x.tenant_id,x.environment_id,x.company_id,x.report_id,x.series)=
    (i.tenant_id,i.environment_id,company,made->>'report',made->>'series') ORDER BY x.set_no DESC LIMIT 1;
  -- The same press again, whose answer was lost on the way.
  IF last.digest=made->>'digest' AND last.predecessor IS NOT DISTINCT FROM (made->>'seen')::uuid THEN
    RETURN QUERY SELECT last.set_id,true; RETURN; END IF;
  IF last.set_id IS DISTINCT FROM (made->>'seen')::uuid THEN RAISE EXCEPTION 'rowPapers.madeMeanwhile'; END IF;
  INSERT INTO platform.report_paper_sets(tenant_id,environment_id,company_id,set_id,report_id,series,set_no,predecessor,record_type,
      rests,lists,counts,look,facts,digest,release_id,made_by)
    VALUES(i.tenant_id,i.environment_id,company,made_id,made->>'report',made->>'series',coalesce(last.set_no,0)+1,last.set_id,made->>'recordType',
      made->'rests',asked,made->'counts',made->'look',made->'facts',made->>'digest',released,i.principal_id);
  -- Each goes on from the newest version of its record, and from no other.
  SELECT EXISTS (SELECT FROM jsonb_to_recordset(made->'papers') n(type text,record uuid,version integer,predecessor uuid,gone boolean)
    LEFT JOIN LATERAL (SELECT p.version,p.paper_id FROM platform.report_papers p WHERE
      (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series,p.record_type,p.record_id)=
      (i.tenant_id,i.environment_id,company,made->>'report',made->>'series',n.type,n.record)
      ORDER BY p.version DESC LIMIT 1) old ON true
    WHERE n.version IS DISTINCT FROM coalesce(old.version,0)+1 OR n.predecessor IS DISTINCT FROM old.paper_id
      -- One of another type than the layout's only says that nothing is reported any more.
      OR (NOT n.gone AND n.type IS DISTINCT FROM made->>'recordType')) INTO wrong;
  IF wrong THEN RAISE EXCEPTION 'rowPapers.madeMeanwhile'; END IF;
  INSERT INTO platform.report_papers(tenant_id,environment_id,company_id,paper_id,set_id,report_id,series,record_type,record_id,title,version,
      predecessor,gone,figures,figures_digest,words_digest,content,share)
    SELECT i.tenant_id,i.environment_id,company,n.id,made_id,made->>'report',made->>'series',n.type,n.record,n.title,n.version,
      n.predecessor,n.gone,n.figures,n."figuresDigest",n."wordsDigest",n.content,n.share
    FROM jsonb_to_recordset(made->'papers') n(id uuid,type text,record uuid,title text,version integer,predecessor uuid,gone boolean,
      figures jsonb,"figuresDigest" text,"wordsDigest" text,content jsonb,share integer);
  -- The papers that stand, and what got none, are the total of the report: each figure, each currency.
  SELECT EXISTS (SELECT FROM (
    SELECT (x->>'f')::integer AS f,x->>'per' AS per,(x->>'v')::numeric AS v FROM (
        SELECT DISTINCT ON (p.record_type,p.record_id) p.figures FROM platform.report_papers p WHERE
          (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series)=(i.tenant_id,i.environment_id,company,made->>'report',made->>'series')
        ORDER BY p.record_type,p.record_id,p.version DESC) standing, jsonb_array_elements(standing.figures) x
    UNION ALL SELECT (x->>'f')::integer,x->>'per',(x->>'v')::numeric FROM jsonb_array_elements(made->'apart') x
    UNION ALL SELECT (x->>'f')::integer,x->>'per',-(x->>'v')::numeric FROM jsonb_array_elements(made->'total') x) every
    GROUP BY f,per HAVING sum(v)<>0) INTO wrong;
  IF wrong THEN RAISE EXCEPTION 'rowPapers.sum'; END IF;
  RETURN QUERY SELECT made_id,false;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'rowPapers.madeMeanwhile'; END $$;

-- Whether a set is the last of its series or still holds the newest paper of a record: a look compares with those.
CREATE FUNCTION north_star_internal.report_papers_stand(s platform.report_paper_sets) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM platform.report_paper_sets n WHERE (n.tenant_id,n.environment_id,n.predecessor)=(s.tenant_id,s.environment_id,s.set_id))
    OR EXISTS (SELECT FROM platform.report_papers p WHERE (p.tenant_id,p.environment_id,p.set_id)=(s.tenant_id,s.environment_id,s.set_id)
      AND NOT EXISTS (SELECT FROM platform.report_papers n WHERE (n.tenant_id,n.environment_id,n.predecessor)=(p.tenant_id,p.environment_id,p.paper_id)))
$$;
REVOKE ALL ON FUNCTION north_star_internal.report_papers_stand(platform.report_paper_sets) FROM PUBLIC;

-- The reading half. `asks.what`:
--   rights    the different rights the sets rest on, with the sets of each (`said`); of one series (`report`, `series`), of
--             the papers named (`papers`), or of the whole company. No name, count or figure of a paper.
--   standing  what a look goes on from (`report`, `series`): the last set, and the newest paper of each record by its digests.
--   rows      one row for each figure of the papers of the sets named (`sets`), and one for a paper that says nothing is
--             reported; since a day (`since`, by the company's `zone` and `boundary`), or of one record (`records`).
-- Of a set whose lists the person may not all read nothing is told.
CREATE FUNCTION north_star_internal.report_papers_list(company uuid,released uuid,expected_fence bigint,epoch text,asks jsonb)
RETURNS TABLE(said jsonb,row_id text,paper_id uuid,of_record text,title text,report text,first_day date,last_day date,within integer,
  version integer,newest boolean,figure text,money numeric,currency text,quantity numeric,unit text,made_at timestamptz,made_by text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; held text[]; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF i.principal_id IS NULL OR NOT north_star_internal.report_papers_same(released,expected_fence,epoch) THEN RAISE EXCEPTION 'rowPapers.rightsMoved'; END IF;
  IF NOT north_star_internal.report_papers_may(company,asks ? 'adding') THEN RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.report_paper_sets s WHERE (s.tenant_id,s.environment_id,s.company_id)=(i.tenant_id,i.environment_id,company)) THEN RETURN; END IF;
  held := north_star_internal.report_papers_lists(company);
  IF asks->>'what'='rights' THEN
    RETURN QUERY SELECT jsonb_build_object('report',s.report_id,'rests',s.rests,'may',s.lists <@ held,
        'sets',CASE WHEN s.lists <@ held THEN jsonb_agg(s.set_id ORDER BY s.set_id) ELSE '[]' END),
      NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text,NULL::date,NULL::date,NULL::integer,NULL::integer,NULL::boolean,NULL::text,
      NULL::numeric,NULL::text,NULL::numeric,NULL::text,NULL::timestamptz,NULL::text
    FROM platform.report_paper_sets s WHERE (s.tenant_id,s.environment_id,s.company_id)=(i.tenant_id,i.environment_id,company)
      AND (NOT asks ? 'series' OR ((s.report_id,s.series)=(asks->>'report',asks->>'series') AND north_star_internal.report_papers_stand(s)))
      AND (NOT asks ? 'papers' OR s.set_id IN (SELECT p.set_id FROM platform.report_papers p WHERE (p.tenant_id,p.environment_id,p.company_id)=
        (i.tenant_id,i.environment_id,company) AND p.paper_id IN (SELECT value::uuid FROM jsonb_array_elements_text(asks->'papers'))))
    GROUP BY s.report_id,s.rests,s.lists;
  ELSIF asks->>'what'='standing' THEN
    RETURN QUERY SELECT jsonb_build_object('set',(SELECT jsonb_build_object('id',s.set_id,'before',s.predecessor,'digest',s.digest,'counts',s.counts,'facts',s.facts,
          'made',s.made_at) FROM platform.report_paper_sets s
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.report_id,s.series)=(i.tenant_id,i.environment_id,company,asks->>'report',asks->>'series')
          ORDER BY s.set_no DESC LIMIT 1),
        'papers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',n.paper_id,'type',n.record_type,'record',n.record_id,'title',n.title,'version',n.version,
          'gone',n.gone,'figures',n.figures_digest,'words',n.words_digest,'share',n.share) ORDER BY n.record_type,n.record_id)
          FROM (SELECT DISTINCT ON (p.record_type,p.record_id) p.* FROM platform.report_papers p
            WHERE (p.tenant_id,p.environment_id,p.company_id,p.report_id,p.series)=(i.tenant_id,i.environment_id,company,asks->>'report',asks->>'series')
            ORDER BY p.record_type,p.record_id,p.version DESC) n),'[]'::jsonb)),
      NULL::text,NULL::uuid,NULL::text,NULL::text,NULL::text,NULL::date,NULL::date,NULL::integer,NULL::integer,NULL::boolean,NULL::text,
      NULL::numeric,NULL::text,NULL::numeric,NULL::text,NULL::timestamptz,NULL::text
    WHERE NOT EXISTS (SELECT FROM platform.report_paper_sets s WHERE (s.tenant_id,s.environment_id,s.company_id,s.report_id,s.series)=
      (i.tenant_id,i.environment_id,company,asks->>'report',asks->>'series') AND NOT s.lists <@ held AND north_star_internal.report_papers_stand(s));
  ELSIF asks->>'what'='rows' THEN
    RETURN QUERY WITH sets AS MATERIALIZED (SELECT s.*,(SELECT a.display_name::text FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=
          (s.tenant_id,s.environment_id,s.made_by) AND EXISTS (SELECT FROM platform.current_policy_memberships m WHERE (m.tenant_id,m.environment_id,m.principal_id)=
          (s.tenant_id,s.environment_id,s.made_by) AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company))) AS maker
        FROM platform.report_paper_sets s WHERE (s.tenant_id,s.environment_id,s.company_id)=(i.tenant_id,i.environment_id,company) AND s.lists <@ held
          AND s.set_id IN (SELECT value::uuid FROM jsonb_array_elements_text(asks->'sets'))
          AND (NOT asks ? 'since' OR ((s.made_at AT TIME ZONE (asks->>'zone'))-((asks->>'boundary')::time-time '00:00'))::date>=(asks->>'since')::date)),
      wanted AS MATERIALIZED (SELECT split_part(value,' ',1) AS type,split_part(value,' ',2)::uuid AS record FROM jsonb_array_elements_text(coalesce(asks->'records','[]')))
      SELECT NULL::jsonb,p.paper_id::text||' '||coalesce(x.place,0)::text,p.paper_id,p.record_type||' '||p.record_id::text,p.title,s.facts->>'report',
        (s.facts->>'from')::date,(s.facts->>'through')::date,(s.facts->>'days')::integer,p.version,after.paper_id IS NULL,
        CASE WHEN p.gone THEN 'Nothing is reported any more' ELSE f->>'label' END,
        CASE WHEN f->>'kind'='money' THEN (x.one->>'v')::numeric END,CASE WHEN f->>'kind'='money' THEN x.one->>'per' END,
        CASE WHEN f->>'kind'<>'money' THEN (x.one->>'v')::numeric END,
        CASE WHEN f->>'kind'<>'money' THEN coalesce(s.facts #>> ARRAY['units',x.one->>'per'],x.one->>'per') END,s.made_at,s.maker
      FROM sets s JOIN platform.report_papers p ON (p.tenant_id,p.environment_id,p.set_id)=(s.tenant_id,s.environment_id,s.set_id)
        LEFT JOIN platform.report_papers after ON (after.tenant_id,after.environment_id,after.predecessor)=(p.tenant_id,p.environment_id,p.paper_id)
        LEFT JOIN LATERAL jsonb_array_elements(p.figures) WITH ORDINALITY x(one,place) ON true
        LEFT JOIN LATERAL (SELECT s.facts->'figures'->((x.one->>'f')::integer) AS f) named ON true
      WHERE NOT asks ? 'records' OR (p.record_type,p.record_id) IN (SELECT w.type,w.record FROM wanted w); END IF; END $$;

-- What stands on these papers, each once, in the order they are asked for; when one of them may not be opened, none is told.
CREATE FUNCTION platform.report_papers_read(company uuid,released uuid,expected_fence bigint,epoch text,ids uuid[])
RETURNS TABLE(paper_id uuid,title text,version integer,made_at timestamptz,before_version integer,before_made_at timestamptz,content jsonb,look jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; held text[]; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF i.principal_id IS NULL OR NOT north_star_internal.report_papers_same(released,expected_fence,epoch) THEN RAISE EXCEPTION 'rowPapers.rightsMoved'; END IF;
  IF NOT north_star_internal.report_papers_may(company,false) THEN RETURN; END IF;
  held := north_star_internal.report_papers_lists(company);
  IF EXISTS (SELECT FROM unnest(ids) one(id) WHERE NOT EXISTS (SELECT FROM platform.report_papers p JOIN platform.report_paper_sets s
      USING (tenant_id,environment_id,company_id,set_id) WHERE (p.tenant_id,p.environment_id,p.company_id,p.paper_id)=(i.tenant_id,i.environment_id,company,one.id)
        AND s.lists <@ held)) THEN RETURN; END IF;
  RETURN QUERY SELECT p.paper_id,p.title,p.version,s.made_at,b.version,bs.made_at,p.content,s.look
    FROM (SELECT one.id,min(one.place) AS place FROM unnest(ids) WITH ORDINALITY one(id,place) GROUP BY one.id) a
      JOIN platform.report_papers p ON (p.tenant_id,p.environment_id,p.company_id,p.paper_id)=(i.tenant_id,i.environment_id,company,a.id)
      JOIN platform.report_paper_sets s ON (s.tenant_id,s.environment_id,s.set_id)=(p.tenant_id,p.environment_id,p.set_id)
      LEFT JOIN platform.report_papers b ON (b.tenant_id,b.environment_id,b.paper_id)=(p.tenant_id,p.environment_id,p.predecessor)
      LEFT JOIN platform.report_paper_sets bs ON (bs.tenant_id,bs.environment_id,bs.set_id)=(b.tenant_id,b.environment_id,b.set_id)
    ORDER BY a.place; END $$;
REVOKE ALL ON FUNCTION platform.report_papers_make(uuid,uuid,bigint,text,jsonb),north_star_internal.report_papers_list(uuid,uuid,bigint,text,jsonb),
  platform.report_papers_read(uuid,uuid,bigint,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.report_papers_make(uuid,uuid,bigint,text,jsonb),north_star_internal.report_papers_list(uuid,uuid,bigint,text,jsonb),
  platform.report_papers_read(uuid,uuid,bigint,text,uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.report_papers_list(uuid,uuid,bigint,text,jsonb) TO north_star_module_runtime;

CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      -- BANK-RULES-1: a rule that goes with nobody asked.
      ('declareRowRule','$.**.alone'),
      -- BANK-MATCH-1: what is booked with nobody asked.
      ('declareMatching','$.**.byItself'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      -- BUTTON-ACTS-1: a button that starts an engine's action.
      ('addPopupActionRevision','$.**.kind ? (@ == "engineAction")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      -- TOGETHER-1: a customer of each line, one draft for each.
      ('declareDocumentGeneration','$.**.eachCustomer'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- OUTSIDE-1-A5: several lists of lines, chosen lines, copied choices and addresses.
      ('declareDocumentGeneration','$.**.moreLines'),
      ('declareDocumentGeneration','$.**.only'),
      ('declareDocumentGeneration','$.**.answers'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "answers")'),
      ('declareDocumentGeneration','$.**.addresses'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      -- LINES-MOVE-1: lines with their hours and held stock on another record.
      ('declareDocumentGeneration','$.**.kind ? (@ == "moveLines")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
      ('addRatePlanVersion','$.**.orWith'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- GOING-OUT-1: what goes out only when it is paid, and who lets it go; and after its booked end.
      ('guardMove','$.**.kind ? (@ == "billsPaid")'),
      ('addBookingSlotTasks','$.**.late'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- BILL-FIRST-1: the same one is never dealt with twice.
      ('guardMove','$.**.kind ? (@ == "noOther")'),
      -- PAY-FILE-1: who changed a field and when; files in a layout, each record in one alone; words.
      ('guardMove','$.**.kind ? (@ == "unchangedFor")'),
      ('saveListView','$.**.fileLayout'),
      ('saveListView','$.**.fileOnce'),
      ('addDocumentTemplateRevision','$.**.words'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      -- SCAN-1: the code of the record on a paper, and labels.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "code")'),
      ('addDocumentTemplateRevision','$.**.documentKind ? (@ == "label")'),
      -- YEAR-SLIPS-1: a layout for the rows of a report, its figures and fields of the company.
      ('addDocumentTemplateRevision','$.**.documentKind ? (@ == "reportRow")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "row")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "company")'),
      ('declareRecordCodes','$.**.camera'),
      -- and a button that a scan starts.
      ('addPopupActionRevision','$.**.scan'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      -- REPORT-OPENS-1: grouped by the record a paper was raised from.
      ('addReportRevision','$.**.raised'),
      ('addReportRevision','$.**.booked'),
      ('addMeasureRevision','$.**.raised'),
      ('addMeasureRevision','$.**.booked'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
      ('addDerivedValue','$.**.savedRecords'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above'),
      -- BILL-FIRST-1: a step that posts a record which is there; a day copied into a new one.
      ('addLinkedStep','$.**.posts'),
      ('addLinkedStep','$.**.kind ? (@ == "field")'),
      -- RENT-STOPS-1: that it was collected, both moments put right, and a record that follows the stop.
      ('addBookingSlotTasks','$.**.moments'),
      ('declareFollower','$.**.stopOf'),
      -- FACTS-OF-DATES-1: months, weeks and days between two dates; a condition on a link.
      ('addDerivedValue','$.**.kind ? (@ == "booking")'),
      ('addDerivedValue','$.**.kind ? (@ == "calendarCount")'),
      ('addValidation','$.**.whenThen'),
      -- FORMULAS-1: a formula that works with texts, days and yes or no, and a rule with a formula.
      ('addDerivedValue','$.**.kind ? (@ == "call")'),
      ('addDerivedValue','$.**.kind ? (@ == "choose")'),
      ('addDerivedValue','$.**.kind ? (@ == "test")'),
      ('addDerivedValue','$.**.kind ? (@ == "textLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "dateLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "yesNoLiteral")'),
      ('addDerivedValue','$.**.kind ? (@ == "not")'),
      ('addDerivedValue','$.**.kind ? (@ == "yes")'),
      ('addDerivedValue','$.**.as'),
      ('addDerivedValue','$.**.gives'),
      ('addDerivedValue','$.**.emptyIs'),
      ('addDerivedValue','$.**.rounding ? (@ == "awayFromZero")'),
      ('addDerivedValue','$.**.rounding ? (@ == "towardZero")'),
      ('addValidation','$.**.expression'),
      ('guardMove','$.**.kind ? (@ == "whenThen")'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "condition")'),
      -- LINES-FOLLOW-1: held and taken stock that follows a changed line; an item chosen later.
      ('extendLifecycle','$.**.linesFollow'),
      ('extendLifecycle','$.**.itemLater'),
      -- STAGE-BILLS-1: an agreed total, what waits, a difference and a deposit that follows.
      ('declareDocumentGeneration','$.**.kind ? (@ == "rules")'),
      -- SMART-LIST-1: a view that compares days, numbers and amounts, a list of its own over an
      -- engine's rows, a changed or taken off view, what is added up, and what a change takes over.
      ('saveListView','$.**.conditions'),
      ('saveListView','$.**.listLabel'),
      ('saveListView','$.**.view'),
      ('saveListView','$.**.off'),
      ('saveListView','$.**.totals'),
      ('saveListView','$.**.written'),
      ('arrangeLayout','$.**.written'),
      -- BOOKS-REPORT-1: a report on what an engine lists.
      ('addReportRevision','$.**.sourceId'),
      -- YEAR-SLIPS-1: and one that makes a paper for each of its rows.
      ('addReportRevision','$.**.papers'),
      -- EXPLAIN-1: what changed between its two columns, line by line.
      ('addReportRevision','$.**.explain'),
      -- TICK-ACT-1: a button over the ticked rows of a list.
      ('addPopupActionRevision','$.**.kind ? (@ == "tickedRows")'),
      -- RECORD-PARTS-1: what an engine knows of a record, placed on its page.
      ('addLayoutRevision','$.**.kind ? (@ == "arrangeParts")'),
      ('addLayoutRevision','$.**.kind ? (@ == "placePart")'),
      ('addLayoutRevision','$.**.kind ? (@ == "removePart")'),
      -- IMPORT-BOOKS-1: an import whose rows run a step.
      ('declareFileImport','$.**.step'),
      ('declareBudget','$.**.step'),
      ('declareOpenItemCarryIn','$.**.step'),
      -- BILL-FIRST-1: how many days back stock may be dated.
      ('declareFarDates','$.**.of ? (@ == "stockBack")'),
      -- BANK-MATCH-1: an action that waits until the bank shows the money of its record.
      ('guardMove','$.**.kind ? (@ == "bankMatched")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- And inside a set, which asks this one and not the list above: the last text (`files_made`) with the same parts.
-- `onNoForm` in staff-review-kinds.ts holds the same.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      -- BILL-CONTROL-1: by its own name, also where approval by amount is open.
      ('approvalLines',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").lines')),
      -- APPROVAL-STEPS-1: by its own name, also where the older forms are open.
      ('approvalSteps',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").inOrder')),
      -- BILL-CONTROL-1: money paid to a supplier before the bill, or paid back.
      ('supplierMoney',jsonb_path_exists(change,'$.**.supplierMoney')),
      -- BILL-FIRST-1: a supplier's bill compared with its arrival, without an order.
      ('billArrivalAlone',jsonb_path_exists(change,'$.**.arrivalAccountRelationId')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person')),
      -- ROLE-SHARED-1: each of the two waits for a yes of its own beside it.
      ('rolePartiesAdd',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "addParties")')),
      ('roleMonthPrepare',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "prepareMonth")')),
      -- ROLE-SEND-1: and so does sending them, also where papers are open.
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")')),
      -- LOT-TRACE-1: who may hold stock, and who may let it go.
      ('stockHold',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "holdStock")')),
      ('stockRelease',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "releaseStock")'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack" || @.kind == "condition"
        || @.kind == "moveLines" || @.kind == "rules")')
    -- OUTSIDE-1-A5: nor several lists of lines, chosen lines, copied choices and addresses, nor a tax code.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.moreLines) || exists(@.only) || exists(@.answers) || @.kind == "answers"
        || exists(@.addresses) || exists(@.eachCustomer) || exists(@.taxCode))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    -- OUTSIDE-1-A5: older parts of the same kind of line, closed alone and until now open inside a set. No
    -- ready form writes one of them.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**.late')
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.taxCode')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**
      ? (exists(@.retireCustomerLinks) || exists(@.via) || @.kind == "linkedTable" || @.kind == "worked"
        || @.kind == "code" || @.documentKind == "label")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRecordType").**.pricedLines')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").**.beforeApproval')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "requireApproval").**
      ? (exists(@.argumentFields) || exists(@.changes) || exists(@.whileIn))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.orWith')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BILL-ACCOUNT-1: nor lines that say which account they go to.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").lineAccounts')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- BANK-MATCH-1: nor what is booked with nobody asked, or waits until the bank showed its money.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareMatching").**.byItself')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "bankMatched")')
    -- PAY-FILE-1: nor an amount in words, who changed a field, or a file in a layout or kept.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**.words')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "unchangedFor")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "saveListView").** ? (exists(@.fileLayout) || exists(@.fileOnce))')
    -- YEAR-SLIPS-1: nor a layout for the rows of a report, with their figures or fields of the company.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addDocumentTemplateRevision").**
      ? (@.documentKind == "reportRow" || @.kind == "row" || @.kind == "company")')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;
