-- FILE-ROOM-1: room for files (docs/execution/packets/FILE-ROOM-1.md).
--
-- 1. file_room: for each tenant and environment how many bytes of files it may keep, and how many it
--    keeps. No login reads or writes it. Without a line, or without a number of its own, a company has
--    100 GiB. `staff file-room` (the installer's login) writes the number and says whose word it was.
-- 2. Two triggers count what comes in, whichever way it comes: each version counts whole, also over bytes
--    that are there already, as the sum did that stood in the functions before.
-- 3. The four functions that held the number 104857600 ask file_room_left. Changed in place, so what
--    another change put into them stays; a text this was not written for stops here, and so does any
--    function that still holds the old number.
-- 4. A file may have 100 MiB, and what waits for its check 400 MiB for each company.
-- 5. file_small_pictures: the small copy of a stored picture that lists show, made at the first look.
--    keep and show ask what opening the file asks (read_document_version).
-- 6. file_piece: a part of the bytes, for work in the background. No login may run it.
-- No role, no permission, no right of a person. The application's login may run three functions more:
-- file_room_told, file_small_picture and file_small_picture_keep.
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

CREATE FUNCTION north_star_internal.file_room_usual() RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT 107374182400 $$;

-- What still goes in; less than nothing when the number was made smaller than what is kept.
CREATE FUNCTION north_star_internal.file_room_left(t uuid, e uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT coalesce(r.most_bytes, north_star_internal.file_room_usual()) - r.kept_bytes
      FROM platform.file_room r WHERE (r.tenant_id, r.environment_id) = (t, e)),
    north_star_internal.file_room_usual())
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

-- How full it is, for who may add files to this type; nothing below four fifths. A company of the tenant
-- learns only what a refusal would tell it too: how much all of them keep together.
CREATE FUNCTION platform.file_room_told(scope text, entity text)
RETURNS TABLE (kept bigint, most bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r.kept_bytes, coalesce(r.most_bytes, north_star_internal.file_room_usual())
    FROM platform.document_identity() i JOIN platform.file_room r USING (tenant_id, environment_id)
   WHERE r.kept_bytes >= coalesce(r.most_bytes, north_star_internal.file_room_usual()) / 5 * 4
     AND platform.document_fields(scope, entity, 'upload') IS NOT NULL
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
    ('platform.contact_upload_stage(uuid,uuid,bytea,uuid,uuid,uuid,text,text,text,bytea)',
$a$  -- The tenant's 40 MB staging pool is shared with staff uploads and document
  -- issue: outside contacts never take its last 20 MB (one largest staff file).$a$,
$b$  -- The tenant's 400 MB staging pool is shared with staff uploads and document
  -- issue: outside contacts never take its last 100 MB (one largest staff file).$b$),
    ('platform.contact_upload_stage(uuid,uuid,bytea,uuid,uuid,uuid,text,text,text,bytea)',
     '>41943040-20971520 THEN', '>419430400-104857600 THEN'),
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
     AND p.prosrc ~ '104857600' AND p.proname <> 'contact_upload_stage';
  IF said IS NOT NULL THEN
    RAISE EXCEPTION 'FILE-ROOM-1: ask north_star_internal.file_room_left instead of the old number in %', said; END IF; END $$;

-- 5. What is made of a file hangs on its bytes: when they go, it goes. Of a picture that cannot be made
-- small it says why, so that it is not tried at every look.
CREATE TABLE platform.file_small_pictures (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  owner_scope text NOT NULL,
  digest text NOT NULL,
  -- How our own maker begins a picture (small-picture-worker.mjs), as in 0411.
  copy bytea CHECK (octet_length(copy) <= 65536
    AND substring(copy FROM 1 FOR 24) = '\xffd8ffe000104a46494600010100000100010000ffdb0084'),
  why text CHECK (why IN ('kind', 'broken', 'large')),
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
    LEFT JOIN platform.file_small_pictures p USING (tenant_id, environment_id, owner_scope, digest)
   WHERE o.mime IN ('image/jpeg', 'image/png')
$$;

CREATE FUNCTION platform.file_small_picture_keep(scope text, entity text, record_key uuid, link uuid, version uuid,
  made bytea, reason text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO platform.file_small_pictures (tenant_id, environment_id, owner_scope, digest, copy, why)
  SELECT o.tenant_id, o.environment_id, o.owner_scope, o.digest, made, reason
    FROM north_star_internal.file_open(scope, entity, record_key, link, version) o
   WHERE o.mime IN ('image/jpeg', 'image/png')
  ON CONFLICT DO NOTHING
$$;

-- 6. `at` counts from 0. Nothing for a file that is not there or a place past its end.
CREATE FUNCTION north_star_internal.file_piece(t uuid, e uuid, scope text, hash text, at integer, size integer)
RETURNS bytea LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT nullif(substring(b.bytes FROM at + 1 FOR size), '\x') FROM platform.document_blobs b
   WHERE (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (t, e, scope, hash) AND at >= 0 AND size > 0
$$;

REVOKE ALL ON FUNCTION north_star_internal.file_room_usual(), north_star_internal.file_room_left(uuid,uuid),
  north_star_internal.file_room_count(), platform.file_room_told(text,text),
  north_star_internal.file_open(text,text,uuid,uuid,uuid),
  platform.file_small_picture(text,text,uuid,uuid,uuid),
  platform.file_small_picture_keep(text,text,uuid,uuid,uuid,bytea,text),
  north_star_internal.file_piece(uuid,uuid,text,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_room_told(text,text), platform.file_small_picture(text,text,uuid,uuid,uuid),
  platform.file_small_picture_keep(text,text,uuid,uuid,uuid,bytea,text) TO north_star_runtime;

-- Two new tables: where a company's programs have their guard on tables, it learns them. (At the join:
-- once that function stands before this file, a plain SELECT of it.)
DO $$ BEGIN IF to_regprocedure('north_star_internal.program_guard_tables()') IS NOT NULL THEN
  PERFORM north_star_internal.program_guard_tables(); END IF; END $$;
