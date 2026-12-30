-- OUTSIDE-1, guests (docs/design-notes/OUTSIDE-1-SITE.md, section 6): what
-- somebody without a sign-in keeps on a company's site, and that it goes. Nothing
-- here opens anything: the login has no password, no process of an installation
-- uses it, and without the installer's words `outsideDoor` and `outsideBasket`
-- (0277) none of its functions keeps or tells a thing.

-- 1. The login: in no group, no table, no special power, as the visitor's
-- (outside_visitor), which stays one that never writes. What holds is the
-- number of connections, the temporary files and the job that ends its sessions.
CREATE ROLE north_star_guest LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION CONNECTION LIMIT 4;
GRANT USAGE ON SCHEMA platform TO north_star_guest;
ALTER ROLE north_star_guest SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_guest SET log_parameter_max_length = 0;
ALTER ROLE north_star_guest SET log_error_verbosity = 'terse';
ALTER ROLE north_star_guest SET statement_timeout = '2s';
ALTER ROLE north_star_guest SET lock_timeout = '1s';
ALTER ROLE north_star_guest SET idle_in_transaction_session_timeout = '10s';
ALTER ROLE north_star_guest SET temp_file_limit = '64MB';
GRANT north_star_guest TO north_star_visitor_sessions WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
-- outside_customer whole, and ends those of guests too.
CREATE OR REPLACE FUNCTION platform.outside_sessions_end() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*) FILTER (WHERE pg_terminate_backend(a.pid))::integer FROM pg_stat_activity a
   WHERE a.usename IN ('north_star_visitor', 'north_star_customer', 'north_star_guest') AND a.backend_type = 'client backend'
     AND (a.backend_start < clock_timestamp() - interval '5 minutes'
       OR a.state LIKE 'idle in transaction%' AND a.state_change < clock_timestamp() - interval '10 seconds'
       OR a.state NOT LIKE 'idle%' AND a.query_start < clock_timestamp() - interval '5 seconds')
$$;

-- 2. A guest: whoever holds a key, of which only the digest stands here. In no
-- list of people, roles or memberships, and no record of the company. Once
-- emptied the row is dates alone.
CREATE TABLE platform.outside_guests (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  guest_id uuid NOT NULL DEFAULT gen_random_uuid(),
  key_digest bytea UNIQUE CHECK (octet_length(key_digest) = 32),
  restore_generation uuid NOT NULL,
  begun_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_visit timestamptz NOT NULL DEFAULT clock_timestamp(),
  emptied_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, guest_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CONSTRAINT outside_guests_emptied CHECK ((key_digest IS NULL) = (emptied_at IS NOT NULL))
);
CREATE INDEX outside_guests_begun ON platform.outside_guests (tenant_id, environment_id, company_id, begun_at);
CREATE INDEX outside_guests_visited ON platform.outside_guests (last_visit);
-- What a guest began: lines, each a record that a view showed and how many. No
-- word of the record and no price: both are read when the basket is.
CREATE TABLE platform.outside_begun (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, guest_id uuid NOT NULL,
  -- [{view, record, many}], in the order in which they were kept.
  lines jsonb NOT NULL CHECK (jsonb_typeof(lines) = 'array' AND jsonb_array_length(lines) <= 50),
  bytes integer NOT NULL GENERATED ALWAYS AS (octet_length(lines::text)) STORED CHECK (bytes <= 65536),
  PRIMARY KEY (tenant_id, environment_id, guest_id),
  FOREIGN KEY (tenant_id, environment_id, guest_id) REFERENCES platform.outside_guests
);
ALTER TABLE platform.outside_guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_guests FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_begun ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_begun FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.outside_guests, platform.outside_begun FROM PUBLIC;

-- How many days after its last use a basket is empty: said here alone, for the
-- questions, the worker, the page and the cookie.
CREATE FUNCTION north_star_internal.outside_guest_days() RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT 30 $$;

-- 3. Which views people may keep records of stands in the plan of a door, after
-- outside_plan_seeks by its name. No yes covers it: it shows nothing more.
CREATE FUNCTION north_star_internal.outside_plan_takes() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.reads = '{}' THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(v.key, v.value || CASE WHEN n.note->d.audience->v.key->'basket' = 'true' THEN '{"basket":true}'::jsonb ELSE '{}' END), '{}') INTO NEW.reads
    FROM jsonb_each(NEW.reads) v, platform.outside_notes n JOIN platform.outside_doors d USING (tenant_id, environment_id)
   WHERE (n.tenant_id, n.environment_id, n.fence, n.release_id, d.door_id) = (NEW.tenant_id, NEW.environment_id, NEW.fence, NEW.release_id, NEW.door_id);
  RETURN NEW; END $$;
CREATE TRIGGER outside_plan_takes BEFORE INSERT OR UPDATE ON platform.outside_plans
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_plan_takes();
-- outside_site whole, and says that of baskets too.
CREATE OR REPLACE FUNCTION north_star_internal.outside_decision_words(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid)
RETURNS jsonb LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT terms || jsonb_build_object('whatTheYesDoesNotCover', replace(replace(terms->>'whatTheYesDoesNotCover', 'the order of parts,', 'the order of parts, the look,'),
      'narrow or search them,', 'narrow or search them, whether people may keep them in a basket,'))
    FROM north_star_internal.outside_decision_terms(t, e, p, company, kind, answer, target) terms
$$;

-- Of one view, what goes out now, where people may keep its records: null where
-- the view is not shown, where the company does not offer it, and without the
-- installer's own word for baskets.
CREATE FUNCTION north_star_internal.outside_basket_place(d platform.outside_doors, goes jsonb, reads jsonb, view text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN reads #> ARRAY['view ' || view, 'basket'] = 'true'
      AND coalesce('outsideBasket' = ANY(north_star_internal.staff_open_change_kinds(d.tenant_id, d.environment_id)), false)
    THEN north_star_internal.outside_place(goes, reads, 'view ' || view) END
$$;
-- The site as `outside_site_now` tells it, and of which views people may keep
-- records there; nothing is added where there is none.
CREATE FUNCTION north_star_internal.outside_site_told(host text, restore_number uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE site jsonb := north_star_internal.outside_site_now($1, $2); d platform.outside_doors; reads jsonb; goes jsonb; views jsonb; BEGIN
  IF site->>'state' IS DISTINCT FROM 'open' THEN RETURN site; END IF;
  SELECT * INTO d FROM north_star_internal.outside_door_at($1);
  SELECT x.reads INTO reads FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  IF NOT EXISTS (SELECT FROM jsonb_each(reads) v WHERE v.value ? 'basket') THEN RETURN site; END IF;
  goes := north_star_internal.outside_out(d);
  SELECT jsonb_agg(v.name ORDER BY v.name) INTO views FROM (SELECT substr(k, length('view ') + 1) AS name FROM jsonb_object_keys(reads) k) v
    WHERE north_star_internal.outside_basket_place(d, goes, reads, v.name) IS NOT NULL;
  RETURN site || CASE WHEN views IS NULL THEN '{}' ELSE jsonb_build_object('baskets', views) END; END $$;
CREATE OR REPLACE FUNCTION platform.outside_site(host text, restore_number uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_site_told(host, restore_number)
$$;

-- 4. What a guest may ask. Each function is given the host and the key, and
-- finds company and guest itself; none is told a tenant, a company or a guest,
-- and none gives out the number of one. `outside_guest_of`: whose key this is at
-- this host now, held until the commit, so that no second press and no worker
-- comes between: null for a key of another company, of a time before a backup
-- was put back, and for one that was not used for so many days, whether or not
-- the worker has come by since.
CREATE FUNCTION north_star_internal.outside_guest_of(host text, restore_number uuid, key bytea) RETURNS platform.outside_guests
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE g platform.outside_guests; BEGIN
  SELECT o.* INTO g FROM platform.outside_guests o JOIN platform.outside_sites s USING (tenant_id, environment_id, company_id)
    WHERE s.host = $1 AND o.key_digest = sha256($3) AND o.restore_generation = $2
      AND EXISTS (SELECT FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id, r.restore_generation) = (o.tenant_id, o.environment_id, $2))
      AND o.last_visit > clock_timestamp() - make_interval(days => north_star_internal.outside_guest_days())
    FOR UPDATE OF o;
  RETURN g; END $$;
-- Whether this record is shown now by a view whose records may be kept: asked of
-- the one reader, as a page asks it.
CREATE FUNCTION north_star_internal.outside_keepable(host text, view text, record uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; place jsonb; BEGIN
  SELECT * INTO d FROM north_star_internal.outside_door_at($1);
  place := north_star_internal.outside_basket_place(d, north_star_internal.outside_out(d), (SELECT x.reads FROM platform.outside_plans x
    WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id)), $2);
  IF place IS NULL OR $3 IS NULL THEN RETURN false; END IF;
  RETURN jsonb_array_length(north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place, NULL, $3, false)->'records') = 1;
-- The words of an error can hold a value; its number cannot.
EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END $$;

-- The first thing kept makes the guest, both in one commit or neither. `none`
-- and `shortly`: the site is not open, as outside_site says it; `gone`: that
-- record cannot be kept; `many`: this company had its 2,000 new guests of a day. The row of the site is held, so two count in turn.
CREATE FUNCTION platform.guest_begin(host text, restore_number uuid, key bytea, view text, record uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE s platform.outside_sites; made uuid; state text := coalesce(north_star_internal.outside_site_now($1, $2)->>'state', 'none'); BEGIN
  IF state <> 'open' THEN RETURN state; END IF;
  IF octet_length(key) IS DISTINCT FROM 32 THEN RETURN 'gone'; END IF;
  IF NOT north_star_internal.outside_keepable($1, $4, $5) THEN RETURN 'gone'; END IF;
  SELECT * INTO s FROM platform.outside_sites o WHERE o.host = $1 FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM platform.outside_guests g WHERE (g.tenant_id, g.environment_id, g.company_id) = (s.tenant_id, s.environment_id, s.company_id)
      AND g.begun_at > clock_timestamp() - interval '1 day') >= 2000 THEN RETURN 'many'; END IF;
  INSERT INTO platform.outside_guests (tenant_id, environment_id, company_id, key_digest, restore_generation)
    VALUES (s.tenant_id, s.environment_id, s.company_id, sha256(key), $2) RETURNING guest_id INTO made;
  INSERT INTO platform.outside_begun (tenant_id, environment_id, guest_id, lines)
    VALUES (s.tenant_id, s.environment_id, made, jsonb_build_array(jsonb_build_object('view', $4, 'record', $5, 'many', 1)));
  RETURN 'kept'; END $$;
-- One line. Without a number it is kept if it is not there yet; with one it is
-- so many of what is there; with none (0) it is taken out, also when it is not
-- shown any more. So the same press twice does what it did once. `nobody`: the
-- key is of no guest; `full`: fifty lines are there.
CREATE FUNCTION platform.guest_keep(host text, restore_number uuid, key bytea, view text, record uuid, many integer DEFAULT NULL) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE g platform.outside_guests; kept jsonb; n integer; state text := coalesce(north_star_internal.outside_site_now($1, $2)->>'state', 'none'); BEGIN
  IF state <> 'open' THEN RETURN state; END IF;
  g := north_star_internal.outside_guest_of($1, $2, $3);
  IF g.guest_id IS NULL THEN RETURN 'nobody'; END IF;
  SELECT b.lines INTO kept FROM platform.outside_begun b WHERE (b.tenant_id, b.environment_id, b.guest_id) = (g.tenant_id, g.environment_id, g.guest_id);
  SELECT l.ordinality - 1 INTO n FROM jsonb_array_elements(kept) WITH ORDINALITY l WHERE (l.value->>'view', l.value->>'record') = ($4, $5::text);
  IF many = 0 THEN kept := CASE WHEN n IS NULL THEN kept ELSE kept - n END;
  ELSIF many IS NOT NULL THEN
    IF n IS NULL OR many NOT BETWEEN 1 AND 999 THEN RETURN 'gone'; END IF;
    kept := jsonb_set(kept, ARRAY[n::text, 'many'], to_jsonb(many));
  ELSIF n IS NULL THEN
    IF NOT north_star_internal.outside_keepable($1, $4, $5) THEN RETURN 'gone'; END IF;
    IF jsonb_array_length(kept) >= 50 THEN RETURN 'full'; END IF;
    kept := kept || jsonb_build_array(jsonb_build_object('view', $4, 'record', $5, 'many', 1)); END IF;
  UPDATE platform.outside_begun b SET lines = kept WHERE (b.tenant_id, b.environment_id, b.guest_id) = (g.tenant_id, g.environment_id, g.guest_id);
  UPDATE platform.outside_guests o SET last_visit = clock_timestamp() WHERE (o.tenant_id, o.environment_id, o.guest_id) = (g.tenant_id, g.environment_id, g.guest_id);
  RETURN 'kept'; END $$;
-- The basket: the site, and each line with what is shown of its record now, by
-- the one reader; a line whose record or view is not shown any more says only
-- that it is there. Door and plan are asked again at the end, as
-- `outside_window` does. `guest`: the key is of a guest; `again`: it was one
-- before a backup was put back.
CREATE FUNCTION platform.guest_kept(host text, restore_number uuid, key bytea) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE site jsonb := north_star_internal.outside_site_told($1, $2); g platform.outside_guests; d platform.outside_doors; goes jsonb; plan jsonb;
  one record; place jsonb; shown jsonb; told jsonb := '[]'; BEGIN
  IF site->>'state' IS DISTINCT FROM 'open' THEN RETURN site; END IF;
  IF key IS NOT NULL THEN g := north_star_internal.outside_guest_of($1, $2, $3); END IF;
  IF g.guest_id IS NULL THEN
    RETURN site || jsonb_build_object('guest', false, 'days', north_star_internal.outside_guest_days(), 'lines', told, 'again', EXISTS (SELECT FROM platform.outside_guests o
      JOIN platform.outside_sites s USING (tenant_id, environment_id, company_id) WHERE s.host = $1 AND o.key_digest = sha256($3) AND o.restore_generation <> $2)); END IF;
  UPDATE platform.outside_guests o SET last_visit = clock_timestamp() WHERE (o.tenant_id, o.environment_id, o.guest_id) = (g.tenant_id, g.environment_id, g.guest_id)
    AND o.last_visit < clock_timestamp() - interval '1 hour';
  SELECT * INTO d FROM north_star_internal.outside_door_at($1);
  goes := north_star_internal.outside_out(d);
  SELECT x.reads INTO plan FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id); BEGIN
    FOR one IN SELECT l.value->>'view' AS view, (l.value->>'record')::uuid AS id, l.value AS line FROM platform.outside_begun b, jsonb_array_elements(b.lines) WITH ORDINALITY l
        WHERE (b.tenant_id, b.environment_id, b.guest_id) = (g.tenant_id, g.environment_id, g.guest_id) ORDER BY l.ordinality LOOP
      place := north_star_internal.outside_basket_place(d, goes, plan, one.view);
      shown := CASE WHEN place IS NOT NULL THEN north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place, NULL, one.id, false) #> '{records,0,fields}' END;
      told := told || jsonb_build_array(one.line || CASE WHEN shown IS NULL THEN '{}'
        ELSE jsonb_build_object('fields', shown, 'alone', coalesce(jsonb_typeof(place->'lines') = 'object', false)) END); END LOOP;
  -- The words of an error can hold a value; its number cannot.
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors o WHERE o.door_id = d.door_id;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, plan)) THEN
    RETURN jsonb_build_object('language', site->'language', 'state', CASE WHEN coalesce(north_star_internal.outside_dark(d), 'checking') = 'checking' THEN 'shortly' ELSE 'none' END); END IF;
  RETURN site || jsonb_build_object('guest', true, 'days', north_star_internal.outside_guest_days(), 'lines', told, 'again', false); END $$;
-- "Empty and forget me": whatever the site or the words say now, for this has to
-- work also when it is closed. It says nothing of whether there was a guest.
CREATE FUNCTION platform.guest_empty(host text, key bytea) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE g platform.outside_guests; BEGIN
  SELECT o.* INTO g FROM platform.outside_guests o JOIN platform.outside_sites s USING (tenant_id, environment_id, company_id)
    WHERE s.host = $1 AND o.key_digest = sha256($2) FOR UPDATE OF o;
  DELETE FROM platform.outside_begun b WHERE (b.tenant_id, b.environment_id, b.guest_id) = (g.tenant_id, g.environment_id, g.guest_id);
  UPDATE platform.outside_guests o SET key_digest = NULL, emptied_at = clock_timestamp()
    WHERE (o.tenant_id, o.environment_id, o.guest_id) = (g.tenant_id, g.environment_id, g.guest_id); END $$;

-- 5. Worker: empties what was not used for so many days, what is from before a
-- backup was put back, and, where a company's baskets take more than 256 MB, the
-- oldest first; and takes the bare rows away after 90 days. At most so many of
-- each at a time; one that somebody uses in this moment is left for the next.
CREATE FUNCTION platform.outside_guests_empty(at_most integer, most_bytes bigint DEFAULT 268435456) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE due uuid[]; gone integer; BEGIN
  SELECT coalesce(array_agg(x.guest_id), '{}') INTO due FROM (SELECT o.guest_id FROM platform.outside_guests o
    WHERE o.key_digest IS NOT NULL AND (o.last_visit <= clock_timestamp() - make_interval(days => north_star_internal.outside_guest_days())
      OR NOT EXISTS (SELECT FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id, r.restore_generation) = (o.tenant_id, o.environment_id, o.restore_generation))
      OR o.guest_id IN (SELECT f.guest_id FROM (SELECT g.guest_id, sum(b.bytes) OVER (PARTITION BY g.tenant_id, g.environment_id, g.company_id
            ORDER BY g.last_visit DESC, g.guest_id) AS held FROM platform.outside_guests g JOIN platform.outside_begun b USING (tenant_id, environment_id, guest_id)) f
          WHERE f.held > $2))
    ORDER BY o.last_visit LIMIT $1 FOR UPDATE SKIP LOCKED) x;
  DELETE FROM platform.outside_begun b WHERE b.guest_id = ANY(due);
  UPDATE platform.outside_guests o SET key_digest = NULL, emptied_at = clock_timestamp() WHERE o.guest_id = ANY(due);
  DELETE FROM platform.outside_guests o WHERE (o.tenant_id, o.environment_id, o.guest_id) IN (SELECT g.tenant_id, g.environment_id, g.guest_id
    FROM platform.outside_guests g WHERE g.key_digest IS NULL AND g.last_visit <= clock_timestamp() - interval '90 days' LIMIT $1 FOR UPDATE SKIP LOCKED);
  GET DIAGNOSTICS gone = ROW_COUNT;
  RETURN cardinality(due) + gone; END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
        AND p.proname IN ('outside_guest_days','outside_plan_takes','outside_basket_place','outside_site_told','outside_guest_of','outside_keepable')
      OR p.pronamespace = 'platform'::regnamespace AND p.proname IN ('guest_begin','guest_keep','guest_kept','guest_empty','outside_guests_empty') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.guest_begin(text, uuid, bytea, text, uuid), platform.guest_keep(text, uuid, bytea, text, uuid, integer),
  platform.guest_kept(text, uuid, bytea), platform.guest_empty(text, bytea) TO north_star_guest;
GRANT EXECUTE ON FUNCTION platform.outside_guests_empty(integer, bigint) TO north_star_workflow_worker;
