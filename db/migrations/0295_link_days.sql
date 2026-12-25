-- LINK-DAYS-1: a link that asks a customer to approve or decline may stay open for up to 14 days,
-- when the company's released design says so. Every other customer link keeps 24 hours. No right or
-- grant changes. The life is elapsed hours: '14 days' would be 335 or 337 hours over a clock
-- change, in the time zone of whoever is connected.
ALTER TABLE platform.contact_grants DROP CONSTRAINT contact_grants_check;
ALTER TABLE platform.contact_grants ADD CONSTRAINT contact_grants_check CHECK(expires_at>issued_at
  AND expires_at<=issued_at+interval '336 hours'
  AND (expires_at<=issued_at+interval '24 hours' OR (obligation_id IS NULL AND version_id IS NOT NULL)));

-- Whether a link is one of those that stay open for days.
CREATE FUNCTION platform.contact_grant_of_days(g platform.contact_grants) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.expires_at>g.issued_at+interval '24 hours'
$$;

CREATE FUNCTION platform.contact_grant_answered(g platform.contact_grants) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM platform.contact_decisions d WHERE
    (d.tenant_id,d.environment_id,d.company_id,d.grant_id)=(g.tenant_id,g.environment_id,g.company_id,g.grant_id))
$$;

-- The definition is asked again where the link is written, whatever the caller worked out. Then the
-- newer link overtakes the earlier open ones of the same record and person. contact_staff_terms
-- holds the contact account FOR UPDATE here, as contact_decide does, so an answer is either in
-- before this or refused after it. One that was answered stays, for its receipt.
CREATE FUNCTION platform.contact_grant_days() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE earlier platform.contact_grants; BEGIN
  IF NOT platform.contact_grant_of_days(NEW) THEN RETURN NEW; END IF;
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(NEW.tenant_id,NEW.environment_id,NEW.release_id)->'customerLinks') l
    WHERE l->>'definitionId'=NEW.definition_id AND l->>'entityId'=NEW.entity_id AND l #>> '{purpose,kind}'='decide'
      AND NEW.expires_at<=NEW.issued_at+make_interval(hours=>(l->>'maximumLifetimeHours')::int)) THEN
    RAISE EXCEPTION 'A customer link of this kind lasts at most 24 hours' USING ERRCODE='23514'; END IF;
  FOR earlier IN UPDATE platform.contact_grants g SET revoked_at=NEW.issued_at
    WHERE (g.tenant_id,g.environment_id,g.company_id,g.account_id,g.definition_id,g.entity_id,g.record_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.account_id,NEW.definition_id,NEW.entity_id,NEW.record_id)
      AND g.grant_id<>NEW.grant_id AND g.revoked_at IS NULL AND g.expires_at>NEW.issued_at
      AND NOT platform.contact_grant_answered(g)
    RETURNING g.* LOOP
    PERFORM platform.contact_grant_event(earlier,'revoke',NEW.issuer_id); END LOOP;
  RETURN NEW; END $$;
CREATE TRIGGER contact_grant_days AFTER INSERT ON platform.contact_grants
  FOR EACH ROW EXECUTE FUNCTION platform.contact_grant_days();

-- No passkey prompt for a link of days that is withdrawn, overtaken, answered, past its time or of
-- a release that is gone: the identity service then answers as it answers an invented link. It could
-- not ask itself, since it may not read answers; this gives it no new right. A link of up to 24
-- hours is prompted for and refused afterwards, as before.
CREATE FUNCTION platform.contact_ceremony_of_days() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; BEGIN
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=NEW.grant_id;
  IF platform.contact_grant_of_days(g) AND (g.revoked_at IS NOT NULL
      OR (platform.staff_observed_time()<g.expires_at) IS NOT TRUE OR platform.contact_grant_answered(g)
      OR NOT EXISTS(SELECT FROM platform.active_release_pointers p WHERE
        (p.tenant_id,p.environment_id,p.release_id,p.fence)=(g.tenant_id,g.environment_id,g.release_id,g.fence)))
    THEN RETURN NULL; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER contact_ceremony_of_days BEFORE INSERT ON platform.contact_ceremonies
  FOR EACH ROW WHEN (NEW.grant_id IS NOT NULL AND NEW.purpose='redeem')
  EXECUTE FUNCTION platform.contact_ceremony_of_days();

-- A browser's session ends after 24 hours at most, whatever the link. A link of days opens again
-- with the same invitation and the same passkey (contact_redeem asks for both, as always) until it
-- ends or is answered, and opening it ends the page that was open before. Every other link still
-- opens once: the single redemption of 0116 stands for them.
ALTER TABLE platform.contact_sessions ADD COLUMN of_days boolean NOT NULL DEFAULT false;
DROP INDEX platform.contact_single_redemption;
CREATE UNIQUE INDEX contact_single_redemption ON platform.contact_sessions(grant_id) WHERE NOT of_days;
CREATE INDEX contact_sessions_of_days ON platform.contact_sessions(grant_id) WHERE of_days;
CREATE FUNCTION platform.contact_session_of_days() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE g platform.contact_grants; BEGIN
  SELECT * INTO STRICT g FROM platform.contact_grants x WHERE x.grant_id=NEW.grant_id;
  NEW.of_days:=platform.contact_grant_of_days(g);
  IF NOT NEW.of_days THEN RETURN NEW; END IF;
  IF platform.contact_grant_answered(g) THEN RETURN NULL; END IF;
  NEW.expires_at:=least(NEW.expires_at,NEW.authenticated_at+interval '24 hours');
  UPDATE platform.contact_sessions s SET expires_at=greatest(NEW.authenticated_at,s.authenticated_at+interval '1 microsecond')
    WHERE s.grant_id=NEW.grant_id AND s.expires_at>NEW.authenticated_at;
  RETURN NEW; END $$;
CREATE TRIGGER contact_session_of_days BEFORE INSERT ON platform.contact_sessions
  FOR EACH ROW EXECUTE FUNCTION platform.contact_session_of_days();

-- The company's own time zone, as its days are reckoned elsewhere (0073).
CREATE FUNCTION platform.contact_zone(g platform.contact_grants) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT v.time_zone FROM north_star_internal.business_calendar_at(g.tenant_id,g.environment_id,g.company_id,g.issued_at) v),'UTC')
$$;

-- An answer over a link of days needs a passkey of the same day in the company's time zone: an
-- answer has no such limit otherwise, and a page may stay open over night. No proof is stored for
-- an older session, and none is taken; contact_decide then refuses by itself.
CREATE FUNCTION platform.contact_passkey_today(g platform.contact_grants,signed_in timestamptz) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT platform.contact_grant_of_days(g) OR
    (signed_in AT TIME ZONE z)::date=(platform.staff_observed_time() AT TIME ZONE z)::date FROM platform.contact_zone(g) z
$$;
CREATE FUNCTION platform.contact_challenge_of_days() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS(SELECT FROM platform.contact_sessions s JOIN platform.contact_grants g USING(grant_id)
    WHERE s.handle_digest=NEW.handle_digest AND platform.contact_passkey_today(g,s.authenticated_at) IS NOT TRUE)
    THEN RETURN NULL; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER contact_challenge_of_days BEFORE INSERT OR UPDATE ON platform.contact_decision_challenges
  FOR EACH ROW EXECUTE FUNCTION platform.contact_challenge_of_days();

-- Where a record stands for the version a link shows, in the design `g.release_id` names: 'waiting'
-- for the answer, 'changed' since the version was made, or NULL when it moved on or was answered.
CREATE FUNCTION platform.contact_version_stands(g platform.contact_grants) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb:=platform.document_app(g.tenant_id,g.environment_id,g.release_id); storage jsonb; target jsonb;
  link jsonb; edge record; state_column text; state text; v platform.document_versions; BEGIN
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks')
    WHERE value->>'definitionId'=g.definition_id AND value #>> '{purpose,kind}'='decide';
  IF link IS NULL OR EXISTS(SELECT FROM platform.contact_decisions x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
    (g.tenant_id,g.environment_id,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id)) THEN RETURN NULL; END IF;
  SELECT * INTO edge FROM platform.contact_decision_edge(app,g.entity_id,link #>> '{purpose,approveOperationId}');
  storage:=platform.document_storage(g.tenant_id,g.environment_id);
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=g.entity_id
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  state_column:=(SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c WHERE c->>'canonicalFieldId'=edge.state_field);
  IF target IS NULL OR state_column IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4 AND %I IS NULL',
    state_column,target->>'physicalTableName',target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}',
    target #>> '{archive,archivedAtColumn}') INTO state USING g.tenant_id,g.environment_id,g.company_id,g.record_id;
  IF state IS DISTINCT FROM edge.from_state THEN RETURN NULL; END IF;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.version_id,x.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest);
  RETURN CASE WHEN v.generated_source->>'revisionId'=link #>> '{purpose,revisionId}'
    AND platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true)
    THEN 'waiting' ELSE 'changed' END; END $$;

-- 0116's page of one link, with what a link that asks for an answer says beside it: until when it
-- is open, that the version was changed (never what, or the new amount), and that today's passkey
-- is owed. Told only over a live session of this very link. The other links' pages are as before.
CREATE OR REPLACE FUNCTION platform.contact_task(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid) RETURNS TABLE(task jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; stands text; zone text; beside jsonb; BEGIN
  SELECT * INTO s FROM platform.contact_sessions WHERE (tenant_id,environment_id,handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  IF EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') l
    WHERE l->>'definitionId'=g.definition_id AND l #>> '{purpose,kind}'='decide') THEN
    stands:=platform.contact_version_stands(g);
    zone:=platform.contact_zone(g);
    beside:=jsonb_strip_nulls(jsonb_build_object('asks',CASE WHEN stands='changed' THEN 'changed'
        WHEN stands='waiting' AND NOT platform.contact_passkey_today(g,s.authenticated_at) THEN 'passkey' END,
      'until',CASE WHEN platform.contact_grant_of_days(g)
        THEN to_char(g.expires_at AT TIME ZONE zone,'FMDay, FMMonth FMDD, YYYY, HH24:MI')||' ('||zone||')' END)); END IF;
  RETURN QUERY SELECT value||CASE WHEN beside IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('link',beside) END FROM platform.tenant_release_projection_links p
    JOIN platform.tenant_release_chunk_links c USING(tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk',
    jsonb_array_elements((convert_from(b.canonical_bytes,'UTF8')::jsonb)->'contactTasks') value
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(g.tenant_id,g.environment_id,g.release_id)
      AND p.projection_family_id='northstar.compiler:projection-family.documents' AND value->>'definitionId'=g.definition_id; END $$;

-- Every change that goes live ends every open customer link (a link belongs to one release). How
-- many, and how many of them are links of days, for whoever approves the change; links that ask
-- for a signature are counted by 0138. Only two numbers, of the caller's own tenant and
-- environment. NULL when the time cannot be told, so nobody reads "none" by mistake.
CREATE FUNCTION platform.open_customer_link_count() RETURNS TABLE(links integer,of_days integer)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN clock.at IS NOT NULL THEN count(g.*)::integer END,
    CASE WHEN clock.at IS NOT NULL THEN (count(g.*) FILTER (WHERE platform.contact_grant_of_days(g)))::integer END
    FROM (SELECT platform.staff_observed_time() AS at) clock CROSS JOIN platform.document_identity() i
    LEFT JOIN (platform.contact_grants g
        JOIN platform.active_release_pointers p USING(tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms r USING(tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING(tenant_id,environment_id,company_id,account_id,generation))
      ON (g.tenant_id,g.environment_id)=(i.tenant_id,i.environment_id) AND g.obligation_id IS NULL AND g.revoked_at IS NULL
        AND g.expires_at>clock.at AND NOT platform.contact_grant_answered(g)
    GROUP BY clock.at
$$;

CREATE INDEX contact_grants_recent ON platform.contact_grants(tenant_id,environment_id,company_id,entity_id,issued_at);
-- The links of days a newer release ended while the record still waits for its answer, for a person
-- who may send that link on that record (contact_command_authority, 0116). `version` is what can be
-- sent again as it is; NULL when the record has changed and a new document is owed first.
CREATE FUNCTION platform.contact_links_ended(co uuid,entity text)
RETURNS TABLE(record_id uuid,record_label text,recipient text,definition_id text,label text,version_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE i record; p platform.active_release_pointers; g platform.contact_grants; a platform.contact_accounts; link jsonb;
  stands text; observed timestamptz:=platform.staff_observed_time(); BEGIN
  SELECT * INTO i FROM platform.document_identity();
  SELECT * INTO p FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(i.tenant_id,i.environment_id);
  FOR g IN SELECT DISTINCT ON (x.record_id,x.definition_id) x.* FROM platform.contact_grants x
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.entity_id)=(i.tenant_id,i.environment_id,co,entity)
      AND x.issued_at>observed-interval '336 hours' -- an older one has ended, and every newer one is here
    ORDER BY x.record_id,x.definition_id,x.issued_at DESC,x.grant_id LOOP
    CONTINUE WHEN g.revoked_at IS NOT NULL OR (g.expires_at>observed) IS NOT TRUE OR NOT platform.contact_grant_of_days(g)
      OR (g.release_id,g.fence)=(p.release_id,p.fence) OR platform.contact_grant_answered(g)
      OR NOT coalesce((SELECT can_issue FROM platform.contact_command_authority(co,entity,g.record_id)),false);
    SELECT value INTO link FROM jsonb_array_elements(platform.document_app(g.tenant_id,g.environment_id,p.release_id)->'customerLinks')
      WHERE value->>'definitionId'=g.definition_id AND value->>'entityId'=entity;
    CONTINUE WHEN link IS NULL;
    g.release_id:=p.release_id;
    stands:=platform.contact_version_stands(g);
    CONTINUE WHEN stands IS NULL;
    SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
      (g.tenant_id,g.environment_id,g.company_id,g.account_id);
    record_id:=g.record_id; definition_id:=g.definition_id; label:=link->>'label';
    record_label:=coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,entity,g.record_id,p.release_id),g.record_id::text);
    recipient:=coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,co,a.contact_type,a.contact_id,p.release_id),a.contact_id::text);
    version_id:=CASE stands WHEN 'waiting' THEN g.version_id END;
    RETURN NEXT; END LOOP; END $$;

REVOKE ALL ON FUNCTION platform.contact_grant_of_days(platform.contact_grants),platform.contact_grant_answered(platform.contact_grants),
  platform.contact_grant_days(),platform.contact_ceremony_of_days(),platform.contact_session_of_days(),
  platform.contact_challenge_of_days(),platform.contact_zone(platform.contact_grants),
  platform.contact_passkey_today(platform.contact_grants,timestamptz),platform.contact_version_stands(platform.contact_grants),
  platform.open_customer_link_count(),platform.contact_links_ended(uuid,text) FROM PUBLIC;
-- Two reads for service logins that already serve these pages. No right of a person changes.
GRANT EXECUTE ON FUNCTION platform.open_customer_link_count() TO north_star_runtime,north_star_identity;
GRANT EXECUTE ON FUNCTION platform.contact_links_ended(uuid,text) TO north_star_runtime;

-- 0294's body with one clause more: a link that stays open for days waits for its own review in the
-- real sign-in, and no name opens it (onNoForm holds the same). CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
