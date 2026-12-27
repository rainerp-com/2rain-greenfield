-- READ-LINK-90-1: a customer's link may stay READABLE for 1 to 90 days, when the company's released
-- design says so ("readableDays"): a link only to look, and one that asks for a yes or no. The time
-- to ANSWER stays what it was, 14 days at most. No right or grant of a person changes.
-- `expires_at` is the end of reading. The three below are written by the database alone.
ALTER TABLE platform.contact_grants ADD COLUMN readable_days integer CHECK(readable_days BETWEEN 1 AND 90),
  ADD COLUMN answers_until timestamptz, ADD COLUMN overtaken_at timestamptz;
ALTER TABLE platform.contact_grants DROP CONSTRAINT contact_grants_check;
ALTER TABLE platform.contact_grants ADD CONSTRAINT contact_grants_check CHECK(expires_at>issued_at
  AND expires_at<=issued_at+make_interval(hours=>coalesce(readable_days*24,336))
  AND ((expires_at<=issued_at+interval '24 hours' AND readable_days IS NULL) OR (obligation_id IS NULL AND version_id IS NOT NULL)));
ALTER TABLE platform.contact_grants ADD CONSTRAINT contact_grants_answers CHECK(answers_until IS NULL
  OR (readable_days IS NOT NULL AND answers_until<=expires_at AND answers_until<=issued_at+interval '336 hours'));

-- Asked of the released design where the link is written, whatever the caller says. The time to
-- answer ends as long before the end of reading as the design says, so the sender's review, which
-- names both, stays true when it is confirmed some minutes later.
CREATE FUNCTION platform.contact_grant_readable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; BEGIN
  NEW.readable_days:=NULL; NEW.answers_until:=NULL; NEW.overtaken_at:=NULL;
  IF NEW.version_id IS NULL OR NEW.obligation_id IS NOT NULL THEN RETURN NEW; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(NEW.tenant_id,NEW.environment_id,NEW.release_id)->'customerLinks')
    WHERE value->>'definitionId'=NEW.definition_id AND value->>'entityId'=NEW.entity_id
      AND value #>> '{purpose,kind}' IN ('view','decide') AND value ? 'readableDays';
  IF link IS NULL THEN RETURN NEW; END IF;
  NEW.readable_days:=(link->>'readableDays')::int;
  IF link #>> '{purpose,kind}'='decide' THEN
    NEW.answers_until:=NEW.expires_at-make_interval(hours=>NEW.readable_days*24-(link->>'maximumLifetimeHours')::int); END IF;
  RETURN NEW; END $$;
CREATE TRIGGER contact_grant_readable BEFORE INSERT ON platform.contact_grants
  FOR EACH ROW EXECUTE FUNCTION platform.contact_grant_readable();

-- Whether a link still takes an answer at `at`; one that never asked is not asked about.
CREATE FUNCTION platform.contact_grant_answers(g platform.contact_grants,at timestamptz) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.overtaken_at IS NULL AND (g.answers_until IS NULL OR coalesce(at<g.answers_until,false))
$$;

-- A readable link has all that 0295 gives a link of days, also when it is readable for one day.
CREATE OR REPLACE FUNCTION platform.contact_grant_of_days(g platform.contact_grants) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.readable_days IS NOT NULL OR g.expires_at>g.issued_at+interval '24 hours'
$$;

-- 0295's check at the writing of a link. The newer link overtakes the earlier open ones of the same
-- record and person: the same paper sent again ends the earlier link, as before; another paper ends
-- only the answer of a readable one, which then says that a newer one was sent.
CREATE OR REPLACE FUNCTION platform.contact_grant_days() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE earlier platform.contact_grants; BEGIN
  IF NOT platform.contact_grant_of_days(NEW) THEN RETURN NEW; END IF;
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(NEW.tenant_id,NEW.environment_id,NEW.release_id)->'customerLinks') l
    WHERE l->>'definitionId'=NEW.definition_id AND l->>'entityId'=NEW.entity_id AND CASE WHEN NEW.readable_days IS NULL
        THEN l #>> '{purpose,kind}'='decide' AND NEW.expires_at<=NEW.issued_at+make_interval(hours=>(l->>'maximumLifetimeHours')::int)
        ELSE NEW.expires_at<=NEW.issued_at+make_interval(hours=>(l->>'readableDays')::int*24) END) THEN
    RAISE EXCEPTION 'A customer link of this kind lasts at most 24 hours' USING ERRCODE='23514'; END IF;
  FOR earlier IN UPDATE platform.contact_grants g SET
      revoked_at=CASE WHEN g.readable_days IS NULL OR g.version_id=NEW.version_id THEN NEW.issued_at END,
      overtaken_at=CASE WHEN g.readable_days IS NULL OR g.version_id=NEW.version_id THEN g.overtaken_at ELSE NEW.issued_at END
    WHERE (g.tenant_id,g.environment_id,g.company_id,g.account_id,g.definition_id,g.entity_id,g.record_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.account_id,NEW.definition_id,NEW.entity_id,NEW.record_id)
      AND g.grant_id<>NEW.grant_id AND g.revoked_at IS NULL AND g.expires_at>NEW.issued_at
      AND (g.overtaken_at IS NULL OR g.version_id=NEW.version_id)
      AND NOT platform.contact_grant_answered(g)
    RETURNING g.* LOOP
    IF earlier.revoked_at IS NOT NULL THEN PERFORM platform.contact_grant_event(earlier,'revoke',NEW.issuer_id); END IF; END LOOP;
  RETURN NEW; END $$;

-- 0295's prompt and session, but an answered link that is still readable opens again.
CREATE OR REPLACE FUNCTION platform.contact_ceremony_of_days() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; BEGIN
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=NEW.grant_id;
  IF platform.contact_grant_of_days(g) AND (g.revoked_at IS NOT NULL
      OR (platform.staff_observed_time()<g.expires_at) IS NOT TRUE OR (g.readable_days IS NULL AND platform.contact_grant_answered(g))
      OR NOT EXISTS(SELECT FROM platform.active_release_pointers p WHERE
        (p.tenant_id,p.environment_id,p.release_id,p.fence)=(g.tenant_id,g.environment_id,g.release_id,g.fence)))
    THEN RETURN NULL; END IF;
  RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION platform.contact_session_of_days() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; BEGIN
  SELECT * INTO STRICT g FROM platform.contact_grants x WHERE x.grant_id=NEW.grant_id;
  NEW.of_days:=platform.contact_grant_of_days(g);
  IF NOT NEW.of_days THEN RETURN NEW; END IF;
  IF g.readable_days IS NULL AND platform.contact_grant_answered(g) THEN RETURN NULL; END IF;
  NEW.expires_at:=least(NEW.expires_at,NEW.authenticated_at+interval '24 hours');
  UPDATE platform.contact_sessions s SET expires_at=greatest(NEW.authenticated_at,s.authenticated_at+interval '1 microsecond')
    WHERE s.grant_id=NEW.grant_id AND s.expires_at>NEW.authenticated_at;
  RETURN NEW; END $$;

-- 0295's proof of an answer: none is stored and none is used up once the time to answer is over or a
-- newer paper was sent. contact_decide uses it up under its locks, so it then refuses by itself.
CREATE OR REPLACE FUNCTION platform.contact_challenge_of_days() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS(SELECT FROM platform.contact_sessions s JOIN platform.contact_grants g USING(grant_id)
    WHERE s.handle_digest=NEW.handle_digest AND (platform.contact_passkey_today(g,s.authenticated_at) IS NOT TRUE
      OR NOT platform.contact_grant_answers(g,platform.staff_observed_time())))
    THEN RETURN NULL; END IF;
  RETURN NEW; END $$;

-- The paper stands on its own bytes: for a readable link that is already SENT the rows of the
-- record's own lines are not looked up again, so one that was removed since does not close it.
-- Everything else is asked as before: the design, the header record, every query and field with its
-- right to be shown. Sending a paper, signing it and answering it still ask for every line.
CREATE FUNCTION platform.contact_frozen_source(g platform.contact_grants,source jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN g.grant_id IS NULL OR g.readable_days IS NULL THEN source ELSE jsonb_set(source,'{queries}',
    (SELECT jsonb_agg(CASE WHEN q->>'parentRelationId' IS NOT NULL AND NOT q ? 'path' THEN jsonb_set(q,'{rows}','[]') ELSE q END ORDER BY n)
      FROM jsonb_array_elements(source->'queries') WITH ORDINALITY x(q,n))) END
$$;
-- 0349's check of what a customer's link shows, with that paper.
CREATE OR REPLACE FUNCTION platform.contact_version_allowed(g platform.contact_grants,link jsonb) RETURNS boolean
LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.document_versions v WHERE
    (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
    AND (v.scan_policy_version<>'northstar.document-scanner.local-demo/v1' OR
      NOT EXISTS(SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot'))
    AND v.generated_source IS NOT NULL AND v.generated_source->>'templateId'=link #>> '{purpose,templateId}'
    -- A paper with parts left out is for use inside the company.
    AND NOT v.generated_source ? 'leftOut'
    AND v.generated_source->>'revisionId'=link #>> '{purpose,revisionId}'
    -- Made for the one this record named before: his figures, and his name.
    AND NOT platform.contact_paper_ended(v)
    AND link #> '{purpose,includeCompanyName}'='true'::jsonb
    AND platform.document_fields(g.company_id::text,g.entity_id,'download',g.release_id) IS NOT NULL
    AND platform.document_generated_allowed(platform.contact_frozen_source(g,v.generated_source),v.release_id,g.company_id::text,g.entity_id,g.record_id,false)
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') || coalesce(v.generated_source->'linkedNames','[]')) q,
      jsonb_array_elements(q->'fields') f WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? (f->>'fieldId')))
    AND NOT EXISTS(SELECT FROM jsonb_array_elements((v.generated_source->'queries') ||
      coalesce(v.generated_source->'linkedNames','[]') || jsonb_build_array(v.generated_source->'companyBrandSource')) q,jsonb_array_elements(q->'fields') f
      WHERE NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(f->>'fieldId'),f->>'fieldId'))
    -- A figure the record works out is disclosed as a printed field is.
    AND NOT EXISTS(SELECT FROM jsonb_array_elements_text(coalesce(v.generated_source #> '{queries,0,worked}','[]')) figure
      WHERE NOT ((link #> '{purpose,disclosedFieldIds}') ? figure)
        OR NOT platform.document_granted(g.company_id::text,platform.customer_disclose_permission(figure),figure)))
$$;

CREATE FUNCTION platform.contact_moment(at timestamptz,zone text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT to_char(at AT TIME ZONE zone,'FMDay, FMMonth FMDD, YYYY, HH24:MI')||' ('||zone||')'
$$;
CREATE FUNCTION platform.contact_day(at timestamptz,zone text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT to_char(at AT TIME ZONE zone,'FMDay, FMMonth FMDD, YYYY')
$$;
-- The day a later paper of the same template was sent to the same person about the same record, by
-- whichever link; one that was withdrawn is not named.
CREATE FUNCTION platform.contact_newer_sent(g platform.contact_grants) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT max(n.issued_at) FROM platform.contact_grants n
    JOIN platform.document_versions newer ON (newer.tenant_id,newer.environment_id,newer.version_id)=(n.tenant_id,n.environment_id,n.version_id)
    JOIN platform.document_versions shown ON (shown.tenant_id,shown.environment_id,shown.version_id)=(g.tenant_id,g.environment_id,g.version_id)
    WHERE (n.tenant_id,n.environment_id,n.company_id,n.account_id,n.entity_id,n.record_id)=
      (g.tenant_id,g.environment_id,g.company_id,g.account_id,g.entity_id,g.record_id)
      AND n.issued_at>g.issued_at AND n.revoked_at IS NULL AND newer.created_at>shown.created_at
      AND newer.generated_source->>'templateId'=shown.generated_source->>'templateId'
$$;

-- 0295's page of one link. For a readable one the first that fits is said: this person's own answer
-- (also through another link to the same paper), that somebody else answered, that a newer one was
-- sent, that the time to answer is over. For these the record of today is not looked at. `open` says
-- that both answers may be offered now.
CREATE OR REPLACE FUNCTION platform.contact_task(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid) RETURNS TABLE(task jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; decides boolean; stands text; zone text;
  beside jsonb; given platform.contact_decisions; asks text; BEGIN
  SELECT * INTO s FROM platform.contact_sessions WHERE (tenant_id,environment_id,handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  decides:=EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') l
    WHERE l->>'definitionId'=g.definition_id AND l #>> '{purpose,kind}'='decide');
  IF decides OR g.readable_days IS NOT NULL THEN
    zone:=platform.contact_zone(g);
    IF decides AND g.readable_days IS NOT NULL THEN
      SELECT * INTO given FROM platform.contact_decisions d WHERE
        (d.tenant_id,d.environment_id,d.company_id,d.definition_id,d.entity_id,d.record_id,d.version_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id); END IF;
    IF NOT decides OR given.account_id=g.account_id THEN asks:=NULL;
    ELSIF given.decision_id IS NOT NULL THEN asks:='elsewhere';
    ELSIF g.overtaken_at IS NOT NULL THEN asks:='overtaken';
    ELSIF NOT platform.contact_grant_answers(g,observed) THEN asks:='past';
    ELSE
      stands:=platform.contact_version_stands(g);
      asks:=CASE WHEN stands='changed' THEN 'changed'
        WHEN stands='waiting' AND NOT platform.contact_passkey_today(g,s.authenticated_at) THEN 'passkey' END; END IF;
    beside:=jsonb_strip_nulls(jsonb_build_object('asks',asks,'open',CASE WHEN stands='waiting' AND asks IS NULL THEN true END,
      'until',CASE WHEN platform.contact_grant_of_days(g) THEN platform.contact_moment(g.expires_at,zone) END));
    IF g.readable_days IS NOT NULL THEN
      beside:=beside||jsonb_strip_nulls(jsonb_build_object('sent',platform.contact_day(g.issued_at,zone),
        'answerUntil',platform.contact_moment(g.answers_until,zone),
        'newer',platform.contact_day(platform.contact_newer_sent(g),zone)));
      IF given.account_id=g.account_id THEN
        beside:=beside||jsonb_build_object('outcome',given.outcome,'answered',platform.contact_day(given.decided_at,zone)); END IF; END IF; END IF;
  RETURN QUERY SELECT value||CASE WHEN beside IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('link',beside) END FROM platform.tenant_release_projection_links p
    JOIN platform.tenant_release_chunk_links c USING(tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk',
    jsonb_array_elements((convert_from(b.canonical_bytes,'UTF8')::jsonb)->'contactTasks') value
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(g.tenant_id,g.environment_id,g.release_id)
      AND p.projection_family_id='northstar.compiler:projection-family.documents' AND value->>'definitionId'=g.definition_id; END $$;

-- 0127's opening of an answer: true only when both proofs were really stored.
CREATE OR REPLACE FUNCTION platform.contact_decision_open(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  approve_proof bytea,decline_proof bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; stored integer; BEGIN
  IF approve_proof IS NULL OR decline_proof IS NULL OR approve_proof=decline_proof THEN RETURN false; END IF;
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN false; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at
    OR NOT EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') l
      WHERE l->>'definitionId'=g.definition_id AND l #>> '{purpose,kind}'='decide')
    OR EXISTS(SELECT FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
      (t,e,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id)) THEN RETURN false; END IF;
  INSERT INTO platform.contact_decision_challenges(tenant_id,environment_id,company_id,proof_digest,handle_digest,grant_id,
    version_id,digest,answer,issued_at,expires_at)
    SELECT t,e,g.company_id,p.proof,handle,g.grant_id,g.version_id,g.digest,p.answer,observed,least(s.expires_at,observed+interval '15 minutes')
      FROM (VALUES (approve_proof,'approve'),(decline_proof,'decline')) p(proof,answer);
  GET DIAGNOSTICS stored=ROW_COUNT;
  RETURN stored=2; END $$;

-- 0295's count: a readable link that was answered ends too. `of_days` are those the list below names.
CREATE OR REPLACE FUNCTION platform.open_customer_link_count() RETURNS TABLE(links integer,of_days integer)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN clock.at IS NOT NULL THEN count(g.*)::integer END,
    CASE WHEN clock.at IS NOT NULL THEN (count(g.*) FILTER (WHERE platform.contact_grant_of_days(g)
      AND NOT platform.contact_grant_answered(g) AND g.overtaken_at IS NULL))::integer END
    FROM (SELECT platform.staff_observed_time() AS at) clock CROSS JOIN platform.document_identity() i
    LEFT JOIN (platform.contact_grants g
        JOIN platform.active_release_pointers p USING(tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation))
      ON (g.tenant_id,g.environment_id)=(i.tenant_id,i.environment_id) AND g.obligation_id IS NULL AND g.revoked_at IS NULL
        AND g.expires_at>clock.at AND (g.readable_days IS NOT NULL OR NOT platform.contact_grant_answered(g))
    GROUP BY clock.at
$$;

CREATE INDEX contact_grants_of_record ON platform.contact_grants(tenant_id,environment_id,company_id,record_id,definition_id,issued_at);
-- The links of days a newer release ended, still within their days and not answered: the newest of
-- each record and kind of link. Reads only the links, so it takes no lock.
CREATE FUNCTION platform.contact_grants_ended(co uuid,entity text,at timestamptz) RETURNS SETOF platform.contact_grants
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.* FROM platform.document_identity() i
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    JOIN platform.contact_grants g USING(tenant_id,environment_id)
    WHERE (g.company_id,g.entity_id)=(co,entity) AND g.issued_at>at-interval '2160 hours' AND g.expires_at>at
      AND g.revoked_at IS NULL AND (g.release_id,g.fence) IS DISTINCT FROM (p.release_id,p.fence)
      AND platform.contact_grant_of_days(g) AND NOT platform.contact_grant_answered(g)
      AND NOT EXISTS(SELECT FROM platform.contact_grants n WHERE (n.tenant_id,n.environment_id,n.company_id,n.record_id,n.definition_id,n.entity_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.record_id,g.definition_id,g.entity_id) AND (n.issued_at,n.grant_id)>(g.issued_at,g.grant_id))
$$;
-- How many, for the list of these records; asked at every opening of it, so it judges no record.
CREATE FUNCTION platform.contact_links_ended_count(co uuid,entity text) RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT count(*)::integer FROM platform.contact_grants_ended(co,entity,clock_timestamp())
    WHERE platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
$$;

-- 0295's list on its own page, fifty links at a time, the newest first, after the link `after`. A row
-- without a record has been settled since and only moves the page on. A link only to look at is never
-- judged by where its record stands. `lapsed` is the day its time to answer was over, `again` the day
-- a new link would take an answer until.
DROP FUNCTION platform.contact_links_ended(uuid,text);
CREATE FUNCTION platform.contact_links_ended(co uuid,entity text,after uuid)
RETURNS TABLE(grant_id uuid,record_id uuid,record_label text,recipient text,definition_id text,label text,version_id uuid,lapsed text,again text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p platform.active_release_pointers; g platform.contact_grants; a platform.contact_accounts; link jsonb; zone text;
  stands text; observed timestamptz:=platform.staff_observed_time(); BEGIN
  SELECT x.* INTO p FROM platform.document_identity() i JOIN platform.active_release_pointers x USING(tenant_id,environment_id);
  FOR g IN SELECT x.* FROM platform.contact_grants_ended(co,entity,observed) x
    WHERE (after IS NULL OR (x.issued_at,x.grant_id)<(SELECT y.issued_at,y.grant_id FROM platform.contact_grants y
      WHERE (y.tenant_id,y.environment_id,y.company_id,y.entity_id,y.grant_id)=(p.tenant_id,p.environment_id,co,entity,after)))
      AND coalesce((SELECT can_issue FROM platform.contact_command_authority(co,entity,x.record_id)),false)
    ORDER BY x.issued_at DESC,x.grant_id DESC LIMIT 50 LOOP
    grant_id:=g.grant_id; record_id:=NULL; record_label:=NULL; recipient:=NULL; definition_id:=NULL; label:=NULL; version_id:=NULL; lapsed:=NULL; again:=NULL;
    stands:=NULL;
    SELECT value INTO link FROM jsonb_array_elements(platform.document_app(g.tenant_id,g.environment_id,p.release_id)->'customerLinks')
      WHERE value->>'definitionId'=g.definition_id AND value->>'entityId'=entity;
    IF link IS NOT NULL THEN
      zone:=platform.contact_zone(g);
      IF link #>> '{purpose,kind}'='decide' AND NOT platform.contact_grant_answers(g,observed) THEN
        lapsed:=platform.contact_day(g.answers_until,zone);
        again:=platform.contact_day(observed+make_interval(hours=>(link->>'maximumLifetimeHours')::int),zone); END IF;
      g.release_id:=p.release_id;
      stands:=CASE WHEN link #>> '{purpose,kind}'='decide' THEN platform.contact_version_stands(g) ELSE 'waiting' END;
      -- Sent again, a paper needs every line it shows: asked as contact_staff_terms asks it.
      g.grant_id:=NULL;
      IF stands='waiting' AND platform.contact_version_allowed(g,link) IS NOT TRUE THEN stands:='changed'; END IF; END IF;
    IF stands IS NOT NULL THEN
      SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.account_id);
      record_id:=g.record_id; definition_id:=g.definition_id; label:=link->>'label';
      record_label:=coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,entity,g.record_id,p.release_id),g.record_id::text);
      recipient:=coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text);
      version_id:=CASE stands WHEN 'waiting' THEN g.version_id END;
    ELSE lapsed:=NULL; again:=NULL; END IF;
    RETURN NEXT; END LOOP; END $$;

-- 0128's open invitations of one record, for whoever may withdraw them. A readable one says the day
-- it was sent and whether it can still be answered; overtaken, answered and lapsed ones stand here.
DROP FUNCTION platform.contact_outstanding_grants(uuid,text,uuid,text);
CREATE FUNCTION platform.contact_outstanding_grants(co uuid,entity text,record_key uuid,definition text)
RETURNS TABLE(id uuid,recipient text,publication text,version uuid,standing text)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.grant_id,coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text),
    CASE WHEN g.version_id IS NULL THEN 'File request'
      WHEN platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,false)
      THEN v.file_name ELSE g.version_id::text END,g.version_id,
    CASE WHEN g.readable_days IS NOT NULL THEN 'sent on '||platform.contact_day(g.issued_at,platform.contact_zone(g))||
      CASE WHEN g.answers_until IS NOT NULL AND platform.contact_grant_answers(g,platform.staff_observed_time()) AND NOT platform.contact_grant_answered(g)
        THEN ', can be answered until '||platform.contact_moment(g.answers_until,platform.contact_zone(g)) ELSE ', only to read' END||
      ', can be read until '||platform.contact_moment(g.expires_at,platform.contact_zone(g)) END FROM platform.document_identity() i
    JOIN platform.active_release_pointers p USING(tenant_id,environment_id)
    JOIN platform.contact_grants g USING(tenant_id,environment_id,release_id,fence)
    JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
    JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation)
    LEFT JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.owner_scope,v.version_id)=(g.tenant_id,g.environment_id,co::text,g.version_id)
    WHERE (g.company_id,g.entity_id,g.record_id,g.definition_id)=(co,entity,record_key,definition)
      AND (g.version_id IS NULL OR v.version_id IS NOT NULL)
      AND g.revoked_at IS NULL AND g.expires_at>platform.staff_observed_time()
      AND (SELECT can_issue FROM platform.contact_command_authority(co,entity,record_key))
    ORDER BY g.issued_at,g.grant_id
$$;

-- 0130's terms of one link, with how long it can be read (`hours`) and, where that is longer than the
-- time to answer, that time too; and which earlier papers stay readable, for the sender to read.
CREATE OR REPLACE FUNCTION platform.contact_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,
  record_key uuid,version_key uuid,action text,prior uuid,epoch uuid,request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; binding record; a platform.contact_accounts; g platform.contact_grants; previous platform.contact_grants; replay platform.contact_grants;
  observed timestamptz; caption_release uuid; publication platform.document_versions; request jsonb; earlier jsonb; BEGIN
  observed:=platform.staff_observed_time();
  SELECT s.principal_id INTO actor FROM platform.staff_sessions s JOIN platform.staff_accounts acc
    USING(tenant_id,environment_id,principal_id) WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,staff)
    AND acc.status='active' AND s.revoked_at IS NULL AND observed>=s.last_activity
    AND observed<least(s.absolute_deadline,s.last_activity+interval '30 minutes')
    AND (acc.decisions_after IS NULL OR observed>=acc.decisions_after) FOR SHARE OF s,acc;
  IF actor IS NULL OR NOT EXISTS(SELECT FROM platform.contact_realms r
    WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE) THEN RETURN NULL; END IF;
  IF action NOT IN ('enroll-start','recover','issue','reissue','revoke') THEN RETURN NULL; END IF;
  -- A sign invitation is issued only by Request signature, which points the obligation.
  IF action='issue' AND EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e)->'customerLinks') l
    WHERE l->>'definitionId'=definition AND l #>> '{purpose,kind}'='sign') THEN RETURN NULL; END IF;
  -- A confirmed issue uses its review ID as the immutable grant ID.
  PERFORM pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  SELECT * INTO replay FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF FOUND AND (action NOT IN ('issue','reissue') OR
    (replay.tenant_id,replay.environment_id,replay.company_id,replay.issuer_id,replay.record_id,replay.definition_id,
     replay.version_id,replay.predecessor,replay.restore_generation) IS DISTINCT FROM
    (t,e,co,actor,record_key,definition,version_key,prior,epoch)) THEN RETURN NULL; END IF;
  IF prior IS NOT NULL THEN
    SELECT * INTO previous FROM platform.contact_grants x WHERE (x.tenant_id,x.environment_id,x.company_id,x.grant_id,
      x.record_id,x.definition_id)=(t,e,co,prior,record_key,definition);
    IF NOT FOUND OR action NOT IN ('revoke','reissue') THEN RETURN NULL; END IF;
    IF action='reissue' THEN
      PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,previous.issuer_id) FOR SHARE; END IF;
    SELECT * INTO STRICT a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
      (t,e,co,previous.account_id) FOR UPDATE;
    SELECT * INTO previous FROM platform.contact_grants WHERE grant_id=prior FOR NO KEY UPDATE;
    IF previous.revoked_at IS NOT NULL AND replay.grant_id IS NULL THEN RETURN NULL; END IF;
    IF action='reissue' AND replay.grant_id IS NULL AND NOT platform.signature_reissue_allowed(prior,version_key) THEN RETURN NULL; END IF;
    IF action='revoke' THEN
      PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
        set_config('north_star.principal_id',actor::text,true);
      SELECT release_id INTO caption_release FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
      PERFORM FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
      IF NOT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
        OR platform.document_fields(co::text,previous.entity_id,'view') IS NULL
        OR platform.document_record_revision(t,e,platform.document_storage(t,e),previous.entity_id,co::text,record_key,NULL,NULL,true) IS NULL
        THEN RETURN NULL; END IF;
      IF previous.version_id IS NOT NULL THEN
        SELECT * INTO STRICT publication FROM platform.document_versions v WHERE
          (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
          (t,e,co::text,previous.entity_id,record_key,previous.version_id); END IF;
      RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'entity',previous.entity_id,'definition',definition,
        'record',record_key,'recordLabel',platform.contact_record_caption(t,e,co,previous.entity_id,record_key,caption_release),
        'recipient',a.contact_id,'recipientLabel',platform.contact_record_caption(t,e,co,a.contact_type,a.contact_id,caption_release),
        'account',a.account_id,'version',previous.version_id,'file',
        CASE WHEN previous.version_id IS NULL THEN NULL
          WHEN platform.document_generated_allowed(publication.generated_source,publication.release_id,co::text,previous.entity_id,record_key,false)
          THEN publication.file_name ELSE previous.version_id::text END,'predecessor',prior,'restore',epoch,
        'expires',extract(epoch FROM previous.expires_at)); END IF;
  ELSIF action IN ('revoke','reissue') THEN RETURN NULL; END IF;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,co,definition,record_key,actor);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.contact_accounts x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.contact_type,x.contact_id)=(t,e,co,binding.contact_type,binding.contact_id) FOR UPDATE;
  IF action='enroll-start' AND a.account_id IS NOT NULL OR action<>'enroll-start' AND a.account_id IS NULL THEN RETURN NULL; END IF;
  IF action IN ('enroll-start','recover') AND NOT platform.document_granted(co::text,
    'northstar.contacts:permission.enroll','northstar.contacts:resource.links') THEN RETURN NULL; END IF;
  IF action IN ('issue','reissue') THEN
    IF NOT EXISTS(SELECT FROM platform.contact_credentials k WHERE k.restore_generation=epoch AND (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)=
      (t,e,co,a.account_id,a.generation)) THEN RETURN NULL; END IF;
    IF replay.grant_id IS NOT NULL THEN
      IF (platform.contact_live_grant(request_key,epoch,a.account_id)).grant_id IS NULL THEN RETURN NULL; END IF;
    ELSIF action='reissue' AND (platform.contact_live_grant(prior,epoch,a.account_id)).grant_id IS NULL THEN RETURN NULL; END IF;
    -- Checking the original issuer may have installed its authority in the transaction.
    PERFORM set_config('north_star.principal_id',actor::text,true);
    g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
    g.release_id:=binding.release_id;
    IF binding.link #>> '{purpose,kind}'='submitFiles' THEN
      IF version_key IS NOT NULL OR NOT platform.contact_upload_allowed(g,binding.link) THEN RETURN NULL; END IF;
      request:=binding.link #> '{purpose,categoryIds}';
    ELSE
      SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
        (t,e,co::text,binding.entity,record_key,version_key);
      IF NOT FOUND THEN RETURN NULL; END IF;
      g.version_id:=version_key; g.digest:=publication.digest;
      IF NOT platform.contact_version_allowed(g,binding.link) THEN RETURN NULL; END IF;
      -- Other papers of this record that the same person can still read once this one is sent.
      SELECT jsonb_agg(jsonb_build_object('sent',platform.contact_day(x.issued_at,platform.contact_zone(x)),
        'until',platform.contact_day(x.expires_at,platform.contact_zone(x))) ORDER BY x.issued_at,x.grant_id) INTO earlier FROM platform.contact_grants x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id,x.entity_id,x.record_id)=(t,e,co,a.account_id,binding.entity,record_key)
          AND x.readable_days IS NOT NULL AND x.version_id<>version_key AND x.grant_id<>request_key AND x.grant_id IS DISTINCT FROM prior
          AND x.revoked_at IS NULL AND x.expires_at>observed AND (x.release_id,x.fence)=(binding.release_id,binding.fence); END IF; END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,
    'recipient',binding.contact_id,'recipientLabel',platform.contact_record_caption(t,e,co,binding.contact_type,binding.contact_id,binding.release_id),
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,'generation',a.generation,'label',binding.link->>'label',
    'definition',definition,'entity',binding.entity,'record',record_key,'version',publication.version_id,'file',publication.file_name,
    'digest',publication.digest,'release',binding.release_id,'fence',binding.fence,'predecessor',prior,
    'hours',coalesce((binding.link->>'readableDays')::integer*24,(binding.link->>'maximumLifetimeHours')::integer),'restore',epoch)
    || CASE WHEN binding.link ? 'readableDays' AND binding.link #>> '{purpose,kind}'='decide'
      THEN jsonb_build_object('answerHours',(binding.link->>'maximumLifetimeHours')::integer) ELSE '{}'::jsonb END
    || CASE WHEN earlier IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('earlier',earlier) END
    || CASE WHEN request IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('request',request) END; END $$;

REVOKE ALL ON FUNCTION platform.contact_grant_readable(),platform.contact_grant_answers(platform.contact_grants,timestamptz),
  platform.contact_frozen_source(platform.contact_grants,jsonb),platform.contact_moment(timestamptz,text),
  platform.contact_day(timestamptz,text),platform.contact_newer_sent(platform.contact_grants),
  platform.contact_grants_ended(uuid,text,timestamptz),platform.contact_links_ended_count(uuid,text),
  platform.contact_links_ended(uuid,text,uuid),platform.contact_outstanding_grants(uuid,text,uuid,text) FROM PUBLIC;
-- Three reads for the service login that had them in their earlier shape. No right of a person changes.
GRANT EXECUTE ON FUNCTION platform.contact_links_ended_count(uuid,text),platform.contact_links_ended(uuid,text,uuid),
  platform.contact_outstanding_grants(uuid,text,uuid,text) TO north_star_runtime;

-- 0352's body, and a link that stays readable for days waits in the real sign-in too (onNoForm holds
-- the same). No name opens it. CREATE OR REPLACE keeps the grants.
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
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person'))) part(name,stands)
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
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;
