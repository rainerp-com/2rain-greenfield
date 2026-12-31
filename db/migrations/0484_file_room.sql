-- FILE-ROOM-1: room for files (docs/execution/packets/FILE-ROOM-1.md).
--
-- 1. file_room: for each tenant and environment how many bytes of files it may keep, and how many it
--    keeps. No login reads or writes it. `staff file-room` (the installer's login) writes the numbers and
--    says whose word they are. file_room_server holds one line more: how much all companies of this server
--    may keep together, so that none of them fills the disk for the others. While that is not said, a
--    company without a number of its own has 2 GiB; once it is, 100 GiB.
-- 2. Two triggers count what comes in, whichever way it comes: each version counts whole, also over bytes
--    that are there already, as the sum did that stood in the functions before.
-- 3. The four functions that held the number 104857600 ask file_room_left. Changed in place, so what
--    another change put into them stays; a text this was not written for stops here, and so does any
--    function that still holds the old number.
-- 4. A file may have 100 MiB, and what waits for its check 400 MiB for each company.
-- 5. A file the check refused gives its bytes back at once, and its line stays to say so.
-- 6. file_small_pictures: the small copy of a stored picture that lists show, made at the first look.
--    keep and show ask what opening the file asks (read_document_version).
-- 7. file_piece: a part of the bytes, for work in the background. No login may run it.
-- 8. files_more_open: 1's larger rooms and 4 wait for the installer's word `moreFiles` behind a real sign-in; until
--    then a trigger on both tables holds what they took before, whichever way a file comes.
-- No role, no permission, no right of a person. The application's login may run four functions more:
-- document_more_files_open, file_room_told, file_small_picture and file_small_picture_keep.
CREATE TABLE platform.file_room (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  most_bytes bigint CHECK (most_bytes BETWEEN 1 AND 1125899906842624),
  most_by text CHECK (char_length(most_by) BETWEEN 1 AND 500),
  most_since timestamptz,
  kept_bytes bigint NOT NULL DEFAULT 0 CHECK (kept_bytes >= 0),
  PRIMARY KEY (tenant_id, environment_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CONSTRAINT file_room_whose_word CHECK (num_nulls(most_bytes, most_by, most_since) IN (0, 3))
);
ALTER TABLE platform.file_room ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.file_room FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.file_room FROM PUBLIC;

INSERT INTO platform.file_room (tenant_id, environment_id, kept_bytes)
SELECT tenant_id, environment_id, sum(byte_length) FROM (
  SELECT tenant_id, environment_id, b.byte_length FROM platform.document_versions v
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
  UNION ALL
  SELECT tenant_id, environment_id, byte_length FROM platform.document_blobs WHERE unversioned_reserve) kept
GROUP BY tenant_id, environment_id;

CREATE TABLE north_star_internal.file_room_server (
  one boolean PRIMARY KEY DEFAULT true CHECK (one),
  most_bytes bigint NOT NULL CHECK (most_bytes BETWEEN 1 AND 1125899906842624),
  most_by text NOT NULL CHECK (char_length(most_by) BETWEEN 1 AND 500),
  most_since timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE north_star_internal.file_room_server ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_internal.file_room_server FORCE ROW LEVEL SECURITY;
REVOKE ALL ON north_star_internal.file_room_server FROM PUBLIC;

-- Whether more kinds of files than PDF, JPEG and PNG, files over 20 MiB and more than 100 MiB for a company are open
-- (BATCH-303). Behind a real sign-in they wait for the installer's word `moreFiles` (0277); without one, as in the demo,
-- there is nobody to wait for.
CREATE FUNCTION north_star_internal.files_more_open(t uuid, e uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM platform.staff_relying_parties p WHERE (p.tenant_id, p.environment_id) = (t, e))
    OR 'moreFiles' = ANY(north_star_internal.staff_open_change_kinds(t, e))
$$;
CREATE FUNCTION platform.document_more_files_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.files_more_open(i.tenant_id, i.environment_id) FROM platform.document_identity() i
$$;
-- The wall behind every way in: what the two tables took before this migration, while it is closed.
CREATE FUNCTION north_star_internal.files_more_wait() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT north_star_internal.files_more_open(NEW.tenant_id, NEW.environment_id) THEN
    RAISE EXCEPTION 'A file here is a PDF, a JPEG or a PNG of at most 20 MB. Whoever runs this system can open more.'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER document_blobs_more_wait BEFORE INSERT ON platform.document_blobs
  FOR EACH ROW WHEN (octet_length(NEW.bytes) > 20971520 OR NEW.content_type NOT IN ('application/pdf', 'image/jpeg', 'image/png'))
  EXECUTE FUNCTION north_star_internal.files_more_wait();
CREATE TRIGGER document_upload_staging_more_wait BEFORE INSERT ON platform.document_upload_staging
  FOR EACH ROW WHEN (octet_length(NEW.bytes) > 20971520 OR NEW.content_type NOT IN ('application/pdf', 'image/jpeg', 'image/png'))
  EXECUTE FUNCTION north_star_internal.files_more_wait();
-- What a place for files says that it takes, for people with a link.
CREATE FUNCTION north_star_internal.files_taken_kinds(t uuid, e uuid, kinds jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN north_star_internal.files_more_open(t, e) THEN kinds ELSE coalesce((SELECT jsonb_agg(k ORDER BY n)
    FROM jsonb_array_elements_text(kinds) WITH ORDINALITY x(k, n) WHERE k IN ('application/pdf', 'image/jpeg', 'image/png')), '[]') END
$$;

-- What a company may keep that nobody gave a number of its own: while `moreFiles` is closed the 100 MiB of before.
CREATE FUNCTION north_star_internal.file_room_usual(t uuid, e uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN NOT north_star_internal.files_more_open(t, e) THEN 104857600
    WHEN EXISTS (SELECT FROM north_star_internal.file_room_server) THEN 107374182400 ELSE 2147483648 END
$$;

-- What a company may keep and keeps, and the same of the whole server where its number is said.
CREATE FUNCTION north_star_internal.file_rooms(t uuid, e uuid) RETURNS TABLE (most bigint, kept bigint)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(r.most_bytes, north_star_internal.file_room_usual(t, e)), coalesce(r.kept_bytes, 0)
    FROM (SELECT) alone LEFT JOIN platform.file_room r ON (r.tenant_id, r.environment_id) = (t, e)
  UNION ALL
  SELECT s.most_bytes, (SELECT coalesce(sum(r.kept_bytes), 0)::bigint FROM platform.file_room r)
    FROM north_star_internal.file_room_server s
$$;

-- What still goes in; less than nothing when a number was made smaller than what is kept.
CREATE FUNCTION north_star_internal.file_room_left(t uuid, e uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT min(most - kept) FROM north_star_internal.file_rooms(t, e)
$$;

CREATE FUNCTION north_star_internal.file_room_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  INSERT INTO platform.file_room AS r (tenant_id, environment_id, kept_bytes)
  SELECT b.tenant_id, b.environment_id, b.byte_length FROM platform.document_blobs b
   WHERE (b.tenant_id, b.environment_id, b.owner_scope, b.digest)
     = (NEW.tenant_id, NEW.environment_id, NEW.owner_scope, NEW.digest)
  ON CONFLICT (tenant_id, environment_id) DO UPDATE SET kept_bytes = r.kept_bytes + excluded.kept_bytes;
  RETURN NULL; END $$;
CREATE TRIGGER document_versions_counted AFTER INSERT ON platform.document_versions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.file_room_count();
-- Bytes put there without a version (0048) keep their charge.
CREATE TRIGGER document_blobs_counted AFTER INSERT ON platform.document_blobs
  FOR EACH ROW WHEN (NEW.unversioned_reserve) EXECUTE FUNCTION north_star_internal.file_room_count();

-- When the bytes of a file go, by emptying them or with their row, what was made of them goes and the
-- count falls. The row, its versions and their digest may stay (ADR-0078), so ON DELETE CASCADE alone is
-- not enough. Whoever keeps something else made of a file puts a trigger with the same WHEN beside this
-- one. Nothing takes bytes away today; this stands ready for who does.
CREATE FUNCTION north_star_internal.file_bytes_gone() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.file_small_pictures p SET copy = NULL, why = 'gone' WHERE (p.tenant_id, p.environment_id, p.owner_scope, p.digest)
    = (OLD.tenant_id, OLD.environment_id, OLD.owner_scope, OLD.digest);
  UPDATE platform.file_room r SET kept_bytes = greatest(0, r.kept_bytes - OLD.byte_length
      * ((SELECT count(*) FROM platform.document_versions v WHERE (v.tenant_id, v.environment_id, v.owner_scope, v.digest)
          = (OLD.tenant_id, OLD.environment_id, OLD.owner_scope, OLD.digest)) + OLD.unversioned_reserve::integer))
    WHERE (r.tenant_id, r.environment_id) = (OLD.tenant_id, OLD.environment_id);
  RETURN NULL; END $$;
CREATE TRIGGER document_blobs_emptied AFTER UPDATE OF bytes ON platform.document_blobs
  FOR EACH ROW WHEN (OLD.bytes IS NOT NULL AND NEW.bytes IS NULL) EXECUTE FUNCTION north_star_internal.file_bytes_gone();
CREATE TRIGGER document_blobs_deleted AFTER DELETE ON platform.document_blobs
  FOR EACH ROW WHEN (OLD.bytes IS NOT NULL) EXECUTE FUNCTION north_star_internal.file_bytes_gone();

-- How full it is in percent, of the company or of the server, whichever is fuller; for who may add files to
-- this type, and nothing below four fifths. Never how many bytes: those are of others too.
CREATE FUNCTION platform.file_room_told(scope text, entity text)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT max(floor(r.kept * 100.0 / r.most))::integer
    FROM platform.document_identity() i CROSS JOIN LATERAL north_star_internal.file_rooms(i.tenant_id, i.environment_id) r
   WHERE r.kept * 5.0 >= r.most * 4.0 AND platform.document_fields(scope, entity, 'upload') IS NOT NULL
$$;

-- 4. Sizes and kinds. The bytes are stored as they come: what arrives is packed already, and a part of
-- them can be read without the rest.
ALTER TABLE platform.document_blobs ALTER COLUMN bytes SET STORAGE EXTERNAL;
ALTER TABLE platform.document_upload_staging ALTER COLUMN bytes SET STORAGE EXTERNAL;
DO $$ DECLARE one record; BEGIN
  FOR one IN SELECT c.conrelid::regclass AS place, c.conname AS name, pg_get_constraintdef(c.oid) AS said
      FROM pg_constraint c WHERE c.contype = 'c'
       AND c.conrelid IN ('platform.document_blobs'::regclass, 'platform.document_upload_staging'::regclass)
       AND (pg_get_constraintdef(c.oid) LIKE '%20971520%' OR pg_get_constraintdef(c.oid) LIKE '%application/pdf%') LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', one.place, one.name);
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', one.place, one.name,
      replace(replace(one.said, '20971520', '104857600'), '''image/png''::text',
        '''image/png''::text, ''text/plain''::text, ''text/csv''::text, '
        '''application/vnd.openxmlformats-officedocument.wordprocessingml.document''::text, '
        '''application/vnd.openxmlformats-officedocument.spreadsheetml.sheet''::text')); END LOOP; END $$;

DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
    ('platform.document_publish_stage(platform.document_upload_staging,text,text,uuid,bigint,bigint,bigint,bigint,integer,text)',
$a$  IF (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id) = (i.tenant_id,i.environment_id))
    + (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id) = (i.tenant_id,i.environment_id) AND b.unversioned_reserve)
    + s.byte_length > 104857600 THEN
    RAISE EXCEPTION 'The stored file quota is full.'$a$,
$b$  IF s.byte_length > north_star_internal.file_room_left(i.tenant_id,i.environment_id) THEN
    RAISE EXCEPTION 'The room for files is full. Whoever runs this system can give your business more.'$b$),
    ('platform.contact_upload_status(uuid,uuid,bytea,uuid,uuid)',
     $a$d->'contentTypes',(d->>'maxBytes')::integer$a$,
     $b$north_star_internal.files_taken_kinds(t,e,d->'contentTypes'),
      CASE WHEN north_star_internal.files_more_open(t,e) THEN (d->>'maxBytes')::integer ELSE least((d->>'maxBytes')::integer, 20971520) END$b$),
    ('platform.contact_upload_publish(uuid,uuid,bytea,uuid,uuid,uuid,text)',
$a$  IF (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
      JOIN platform.document_blobs b USING(tenant_id,environment_id,owner_scope,digest) WHERE (v.tenant_id,v.environment_id)=(t,e))
    +(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.unversioned_reserve)
    +s.byte_length>104857600 THEN RETURN NULL; END IF;$a$,
$b$  IF s.byte_length>north_star_internal.file_room_left(t,e) THEN RETURN NULL; END IF;$b$),
    ('north_star_internal.time_picture_possible(uuid,uuid,platform.time_entry_heads,text)',
$a$least(104857600-(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
        JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest) WHERE (v.tenant_id,v.environment_id)=(t,e))
      -(SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id)=(t,e) AND b.unversioned_reserve),
    41943040-($a$,
$b$least(north_star_internal.file_room_left(t,e),
    419430400-($b$),
    -- OUTSIDE-1-A6: files that a button takes along come in as those put there by hand.
    ('platform.carry_record_files(uuid,jsonb,uuid)',
$a$  IF taken > 0 AND (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_versions v
      JOIN platform.document_blobs b USING (tenant_id,environment_id,owner_scope,digest)
      WHERE (v.tenant_id,v.environment_id) = (i.tenant_id,i.environment_id))
    + (SELECT coalesce(sum(b.byte_length),0) FROM platform.document_blobs b
      WHERE (b.tenant_id,b.environment_id) = (i.tenant_id,i.environment_id) AND b.unversioned_reserve)
    + taken > 104857600 THEN$a$,
$b$  IF taken > 0 AND taken > north_star_internal.file_room_left(i.tenant_id,i.environment_id) THEN$b$),
    ('platform.contact_upload_stage(uuid,uuid,bytea,uuid,uuid,uuid,text,text,text,bytea)',
$a$  -- The tenant's 40 MB staging pool is shared with staff uploads and document
  -- issue: outside contacts never take its last 20 MB (one largest staff file).
  IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x WHERE (x.tenant_id,x.environment_id)=(t,e))
    +octet_length(payload)>41943040-20971520 THEN RETURN; END IF;$a$,
$b$  -- Outside contacts have 120 MiB of their own for what waits: a waiting file of
  -- staff never stops them, and they leave staff at least 280 of its 400.
  IF (SELECT coalesce(sum(x.byte_length),0) FROM platform.document_upload_staging x
      WHERE (x.tenant_id,x.environment_id)=(t,e) AND x.retired_at IS NULL AND EXISTS (SELECT FROM platform.contact_upload_stages y
        WHERE (y.tenant_id,y.environment_id,y.upload_id)=(x.tenant_id,x.environment_id,x.upload_id)))
    +octet_length(payload)>125829120 THEN RETURN; END IF;$b$),
    ('platform.record_document_scan(uuid,uuid,uuid,uuid,text,text,boolean)',
     'SET scan_clean = clean, scan_digest = hash, scan_policy = policy',
$b$SET scan_clean = clean, scan_digest = hash, scan_policy = policy,
      bytes = CASE WHEN clean THEN s.bytes END, retired_at = CASE WHEN clean THEN s.retired_at ELSE clock_timestamp() END$b$),
    -- A refused file is still told as refused, though its bytes are gone.
    ('platform.apply_form_documents(text,uuid,text,jsonb,jsonb,uuid,text)',
     'IF s.retired_at IS NOT NULL OR s.expires_at <= clock_timestamp()',
     'IF s.retired_at IS NOT NULL AND s.scan_clean IS DISTINCT FROM false OR s.expires_at <= clock_timestamp()'),
    ('platform.stage_document_upload(text,text,uuid,uuid,text,text,text,text,bytea,jsonb,text)',
$a$  tenant_cap CONSTANT bigint := 41943040;    -- 40 MiB: every stage of every kind
  shared_cap CONSTANT bigint := 20971520;    -- 20 MiB: every kind, checked for form stages only
  form_pool CONSTANT bigint := 12582912;     -- 12 MiB: form stages of the whole business
  uploader_cap CONSTANT bigint := 10485760;  -- 10 MiB: one person's form stages
  form_file_max CONSTANT bigint := 10485760; BEGIN -- 10 MiB: one file on an unsaved form$a$,
$b$  tenant_cap CONSTANT bigint := 419430400;   -- 400 MiB: every stage of every kind
  shared_cap CONSTANT bigint := 314572800;   -- 300 MiB: every kind, checked for form stages only
  form_pool CONSTANT bigint := 125829120;    -- 120 MiB: form stages of the whole business
  uploader_cap CONSTANT bigint := 41943040;  -- 40 MiB: one person's form stages
  form_file_max CONSTANT bigint := 20971520; BEGIN -- 20 MiB: one file on an unsaved form$b$)
  ) changed(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(one.routine::regprocedure);
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'FILE-ROOM-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP;
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO said FROM pg_catalog.pg_proc p
   WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
     AND p.prosrc ~ '104857600' AND p.proname <> 'file_room_usual';
  IF said IS NOT NULL THEN
    RAISE EXCEPTION 'FILE-ROOM-1: ask north_star_internal.file_room_left instead of the old number in %', said; END IF; END $$;

-- 6. What is made of a file hangs on its bytes: when they go, it goes. Of a picture that cannot be made
-- small it says why, so that it is not tried at every look. 'gone': the file's bytes went, and its copy with
-- them; were the same bytes added again, a copy is made again.
CREATE TABLE platform.file_small_pictures (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  owner_scope text NOT NULL,
  digest text NOT NULL,
  -- How our own maker begins a picture (small-picture-worker.mjs), as in 0411.
  copy bytea CHECK (octet_length(copy) <= 65536
    AND substring(copy FROM 1 FOR 24) = '\xffd8ffe000104a46494600010100000100010000ffdb0084'),
  why text CHECK (why IN ('kind', 'broken', 'large', 'gone')),
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, owner_scope, digest),
  FOREIGN KEY (tenant_id, environment_id, owner_scope, digest)
    REFERENCES platform.document_blobs (tenant_id, environment_id, owner_scope, digest) ON DELETE CASCADE,
  CONSTRAINT file_small_pictures_made CHECK ((copy IS NULL) = (why IS NOT NULL))
);
ALTER TABLE platform.file_small_pictures ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.file_small_pictures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.file_small_pictures FROM PUBLIC;

-- The key of the bytes behind a file on a record, if this person may open it now, by the function that opens it.
CREATE FUNCTION north_star_internal.file_open(scope text, entity text, record_key uuid, link uuid, version uuid)
RETURNS TABLE (tenant_id uuid, environment_id uuid, owner_scope text, digest text, mime text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v.tenant_id, v.environment_id, v.owner_scope, v.digest, o.metadata->>'contentType'
    FROM platform.document_identity() i JOIN platform.document_versions v USING (tenant_id, environment_id)
    CROSS JOIN LATERAL platform.read_document_version(scope, entity, record_key, link, version) o
   WHERE (v.owner_scope, v.entity_id, v.record_id, v.link_id, v.version_id) = (scope, entity, record_key, link, version)
$$;

-- No row: not a picture this person may open. A row with neither: none is made yet.
CREATE FUNCTION platform.file_small_picture(scope text, entity text, record_key uuid, link uuid, version uuid)
RETURNS TABLE (copy bytea, why text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.copy, p.why FROM north_star_internal.file_open(scope, entity, record_key, link, version) o
    LEFT JOIN platform.file_small_pictures p ON (p.tenant_id, p.environment_id, p.owner_scope, p.digest)
      = (o.tenant_id, o.environment_id, o.owner_scope, o.digest) AND p.why IS DISTINCT FROM 'gone'
   WHERE o.mime IN ('image/jpeg', 'image/png')
$$;

-- Only while the bytes are there, their row held: a copy never comes after its file went.
CREATE FUNCTION platform.file_small_picture_keep(scope text, entity text, record_key uuid, link uuid, version uuid,
  made bytea, reason text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.file_small_pictures AS kept (tenant_id, environment_id, owner_scope, digest, copy, why)
  SELECT o.tenant_id, o.environment_id, o.owner_scope, o.digest, made, reason
    FROM north_star_internal.file_open(scope, entity, record_key, link, version) o
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
   WHERE o.mime IN ('image/jpeg', 'image/png') AND b.bytes IS NOT NULL
     FOR SHARE OF b
  ON CONFLICT (tenant_id, environment_id, owner_scope, digest) DO UPDATE
    SET copy = excluded.copy, why = excluded.why, made_at = excluded.made_at WHERE kept.why = 'gone'
$$;

-- 7. `at` counts from 0. Nothing for a file that is not there or a place past its end.
CREATE FUNCTION north_star_internal.file_piece(t uuid, e uuid, scope text, hash text, at integer, size integer)
RETURNS bytea LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(substring(b.bytes FROM at + 1 FOR size), '\x') FROM platform.document_blobs b
   WHERE (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (t, e, scope, hash) AND at >= 0 AND size > 0
$$;

REVOKE ALL ON FUNCTION north_star_internal.file_room_usual(uuid,uuid), north_star_internal.file_rooms(uuid,uuid),
  north_star_internal.file_bytes_gone(), north_star_internal.file_room_left(uuid,uuid),
  north_star_internal.files_more_open(uuid,uuid), platform.document_more_files_open(), north_star_internal.files_more_wait(),
  north_star_internal.files_taken_kinds(uuid,uuid,jsonb),
  north_star_internal.file_room_count(), platform.file_room_told(text,text),
  north_star_internal.file_open(text,text,uuid,uuid,uuid),
  platform.file_small_picture(text,text,uuid,uuid,uuid),
  platform.file_small_picture_keep(text,text,uuid,uuid,uuid,bytea,text),
  north_star_internal.file_piece(uuid,uuid,text,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.document_more_files_open(), platform.file_room_told(text,text), platform.file_small_picture(text,text,uuid,uuid,uuid),
  platform.file_small_picture_keep(text,text,uuid,uuid,uuid,bytea,text) TO north_star_runtime;

-- Two new tables, and those of 0479: the guard of a company's programs learns them.
SELECT north_star_internal.program_guard_tables();
