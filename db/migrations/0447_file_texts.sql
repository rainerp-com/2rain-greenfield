-- FILE-SEARCH-1: the words of the files people add to records, so that a search finds them.
--
-- WHAT IS GENERAL. A file on a record is a file on a record: no type, trade or kind of paper
-- stands here. What can be read out of a file (page, sheet, line, words) is the reader's.
--
-- WHOSE. The words hang on the bytes they were read from, in the same company, and go with
-- them, whether the row of the bytes is deleted or only the bytes are taken out of it. No login reads or writes these tables. A person asks one function,
-- which tells of a file only what the list of that record's files would, to who may also open
-- it. Papers made here from records are left out: they may show figures that somebody who
-- opens the record may not see, and what is on them stands in the records.
--
-- WHEN. After the file is saved, by a login of its own that can do nothing but take the next
-- file, read its bytes and hand in its words. Saving a file writes one small row more.
CREATE ROLE north_star_file_reader LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
-- What it hands in are the words of people's files: none of it goes into the server's log.
ALTER ROLE north_star_file_reader SET log_error_verbosity = 'terse';
ALTER ROLE north_star_file_reader SET log_parameter_max_length_on_error = 0;
ALTER ROLE north_star_file_reader SET log_parameter_max_length = 0;
GRANT USAGE ON SCHEMA platform TO north_star_file_reader;

-- One row for each stored content that somebody added: waiting, or what came of reading it.
CREATE TABLE platform.file_text_reads (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, owner_scope text NOT NULL, digest text NOT NULL,
  -- The reader that read it last; 0: none yet. A better one reads it again.
  reader integer NOT NULL DEFAULT 0 CHECK (reader >= 0),
  queued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  tries integer NOT NULL DEFAULT 0, ticket uuid, taken_until timestamptz,
  read_at timestamptz,
  -- Why it has no words: 'failed' is a reader that died of it three times.
  why text CHECK (why IN ('unknown','encrypted','tooLarge','damaged','failed')),
  -- Pages that show something and gave no words (a scan), and what else is not among the words.
  unseen_pages integer[] NOT NULL DEFAULT '{}', hidden boolean NOT NULL DEFAULT false, cut boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, environment_id, owner_scope, digest),
  FOREIGN KEY (tenant_id, environment_id, owner_scope, digest) REFERENCES platform.document_blobs ON DELETE CASCADE,
  CHECK ((ticket IS NULL) = (taken_until IS NULL))
);
CREATE INDEX file_text_reads_next ON platform.file_text_reads (reader, queued_at);
CREATE UNIQUE INDEX file_text_reads_ticket ON platform.file_text_reads (ticket) WHERE ticket IS NOT NULL;

CREATE TABLE platform.file_texts (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, owner_scope text NOT NULL, digest text NOT NULL,
  piece integer NOT NULL CHECK (piece > 0),
  page integer, sheet text, heading text, line integer,
  sure boolean NOT NULL,
  said text NOT NULL,
  -- Each word and code as the search compares them (file-text-find.ts).
  words tsvector NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, owner_scope, digest, piece),
  FOREIGN KEY (tenant_id, environment_id, owner_scope, digest) REFERENCES platform.file_text_reads ON DELETE CASCADE
);
CREATE INDEX file_texts_words ON platform.file_texts USING gin (words);
-- From the bytes to the records they are on.
CREATE INDEX document_versions_content ON platform.document_versions (tenant_id, environment_id, owner_scope, digest);

DO $walls$ DECLARE name text; BEGIN
  FOREACH name IN ARRAY ARRAY['file_text_reads','file_texts'] LOOP
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC, north_star_runtime', name);
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY', name); END LOOP; END $walls$;

CREATE FUNCTION north_star_internal.file_text_wanted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  INSERT INTO platform.file_text_reads (tenant_id, environment_id, owner_scope, digest)
    VALUES (NEW.tenant_id, NEW.environment_id, NEW.owner_scope, NEW.digest) ON CONFLICT DO NOTHING;
  RETURN NULL; END $$;
CREATE TRIGGER document_versions_text_wanted AFTER INSERT ON platform.document_versions
  FOR EACH ROW WHEN (NEW.generated_source IS NULL) EXECUTE FUNCTION north_star_internal.file_text_wanted();
-- Erasing keeps the row of a file and takes out its bytes (ADR-0078): the words go at that moment.
CREATE FUNCTION north_star_internal.file_text_goes() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  DELETE FROM platform.file_text_reads x WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (OLD.tenant_id, OLD.environment_id, OLD.owner_scope, OLD.digest);
  RETURN NULL; END $$;
CREATE TRIGGER document_blobs_text_goes AFTER UPDATE OF bytes ON platform.document_blobs
  FOR EACH ROW WHEN (NEW.bytes IS DISTINCT FROM OLD.bytes) EXECUTE FUNCTION north_star_internal.file_text_goes();
-- The files that are here already.
INSERT INTO platform.file_text_reads (tenant_id, environment_id, owner_scope, digest, queued_at)
  SELECT tenant_id, environment_id, owner_scope, digest, max(created_at) FROM platform.document_versions
   WHERE generated_source IS NULL GROUP BY 1, 2, 3, 4;

-- ---------------------------------------------------------------------------
-- For the reader alone
-- ---------------------------------------------------------------------------
CREATE FUNCTION north_star_internal.file_reader_only() RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF session_user <> 'north_star_file_reader' THEN
    RAISE EXCEPTION 'Only the reader of files does this.' USING ERRCODE = '42501'; END IF; END $$;

-- The next file, for ten minutes. A reader that dies leaves it to the next one, three times.
CREATE FUNCTION platform.file_text_take(this_reader integer)
RETURNS TABLE (ticket uuid, content_type text, byte_length integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.file_text_reads; BEGIN
  PERFORM north_star_internal.file_reader_only();
  LOOP
    SELECT * INTO r FROM platform.file_text_reads x
     WHERE x.reader < this_reader AND (x.taken_until IS NULL OR x.taken_until < clock_timestamp())
     ORDER BY x.reader, x.queued_at LIMIT 1 FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    IF r.tries < 3 THEN EXIT; END IF;
    UPDATE platform.file_text_reads x SET reader = this_reader, tries = 0, ticket = NULL, taken_until = NULL,
        read_at = clock_timestamp(), why = 'failed'
      WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest); END LOOP;
  RETURN QUERY UPDATE platform.file_text_reads x
      SET tries = x.tries + 1, ticket = gen_random_uuid(), taken_until = clock_timestamp() + interval '10 minutes'
    FROM platform.document_blobs b
    WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest)
      AND (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (x.tenant_id, x.environment_id, x.owner_scope, x.digest)
    RETURNING x.ticket, b.content_type, b.byte_length; END $$;

-- Four MiB of that file from there on.
CREATE FUNCTION platform.file_text_bytes(of_ticket uuid, from_byte integer) RETURNS bytea
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.file_reader_only();
  RETURN (SELECT substring(b.bytes FROM from_byte + 1 FOR 4194304)
    FROM platform.file_text_reads x JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
    WHERE x.ticket = of_ticket AND x.taken_until > clock_timestamp()); END $$;

-- Its words, all at once, in the place of what an older reader found. False: the time was over.
CREATE FUNCTION platform.file_text_keep(of_ticket uuid, this_reader integer, answer jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r platform.file_text_reads; BEGIN
  PERFORM north_star_internal.file_reader_only();
  SELECT * INTO r FROM platform.file_text_reads x
    WHERE x.ticket = of_ticket AND x.taken_until > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM platform.file_texts x WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest);
  INSERT INTO platform.file_texts
    SELECT r.tenant_id, r.environment_id, r.owner_scope, r.digest, one.at::integer,
        (p->>'page')::integer, p->>'sheet', p->>'heading', (p->>'line')::integer, (p->>'sure')::boolean, p->>'said',
        array_to_tsvector(ARRAY(SELECT DISTINCT w FROM jsonb_array_elements_text(p->'words') w WHERE w <> ''))
      FROM jsonb_array_elements(coalesce(answer->'pieces', '[]')) WITH ORDINALITY one(p, at);
  UPDATE platform.file_text_reads x SET reader = this_reader, tries = 0, ticket = NULL, taken_until = NULL,
      read_at = clock_timestamp(), why = answer->>'why',
      unseen_pages = ARRAY(SELECT n::integer FROM jsonb_array_elements_text(coalesce(answer->'unseenPages', '[]')) n),
      hidden = coalesce((answer->>'hidden')::boolean, false), cut = coalesce((answer->>'cut')::boolean, false)
    WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.digest) = (r.tenant_id, r.environment_id, r.owner_scope, r.digest);
  RETURN true; END $$;

-- Not the file's doing: it goes to the end of the line, and the try is not counted.
CREATE FUNCTION platform.file_text_back(of_ticket uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.file_reader_only();
  UPDATE platform.file_text_reads x SET tries = greatest(x.tries - 1, 0), queued_at = clock_timestamp(),
      ticket = gen_random_uuid(), taken_until = clock_timestamp() + interval '1 minute'
    WHERE x.ticket = of_ticket; END $$;

-- ---------------------------------------------------------------------------
-- For a person who searches
-- ---------------------------------------------------------------------------
-- What `somebody` may see of the files of a type, if they may also open them; else NULL. It is
-- `document_fields` (0060, 0124) asked as that person: to open takes the right to see as well.
-- The setting is the function's own, so it ends with it.
CREATE FUNCTION north_star_internal.file_text_fields(scope text, entity text, somebody uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET north_star.principal_id = '' AS $$ BEGIN
  PERFORM set_config('north_star.principal_id', somebody::text, true);
  RETURN platform.document_fields(scope, entity, 'download'); END $$;

-- Whether `somebody` may open files at all, on any record of this company or shared: it is asked
-- before the words, so that who may not learns nothing from the time an answer takes.
CREATE FUNCTION north_star_internal.file_text_opens(company uuid, somebody uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET north_star.principal_id = '' AS $$ BEGIN
  PERFORM set_config('north_star.principal_id', somebody::text, true);
  RETURN EXISTS (SELECT FROM unnest(ARRAY[company::text, 'shared']) scope
    WHERE platform.document_granted(scope, 'northstar.documents:permission.view', 'northstar.documents:resource.attachments')
      AND platform.document_granted(scope, 'northstar.documents:permission.download', 'northstar.documents:resource.attachments')); END $$;

-- The files whose words hold `phrase` as one, or all of `every` (one that ends in '*' may go on),
-- each with its best piece. Of a record of these types in this company or shared, and only what
-- `list_document_versions` would name to this person now and what they may open: the same
-- questions by the same functions (0060, 0370). An AI employee is told what both it and the person
-- it acts for may open (0156). Whether they may see the record itself the list of its type
-- answers afterwards. At most `most` files, the newest first. The rights are asked last, once for
-- each type that has such a file: each asking reads the whole design.
CREATE FUNCTION platform.file_text_find(company uuid, entities text[], phrase text, every text[], most integer)
RETURNS TABLE (entity_id text, record_id uuid, file_name text,
  page integer, sheet text, heading text, line integer, sure boolean, said text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; one_word tsquery; wanted tsquery; asks uuid; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF i.tenant_id IS NULL OR i.environment_id IS NULL OR i.principal_id IS NULL OR company IS NULL THEN RETURN; END IF;
  IF platform.is_ai_employee(i.tenant_id, i.environment_id, i.principal_id) THEN
    SELECT x.human_id INTO asks FROM platform.ai_employee_issuances x
      WHERE (x.tenant_id, x.environment_id, x.issuance_id) = (i.tenant_id, i.environment_id,
          nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid)
        AND platform.ai_employee_may_act(x.issuance_id, x.human_id, company);
    IF asks IS NULL OR NOT north_star_internal.file_text_opens(company, asks) THEN RETURN; END IF; END IF;
  IF NOT north_star_internal.file_text_opens(company, i.principal_id) THEN RETURN; END IF;
  -- The search's own words hold no sign that means something in a question; one that does is no word of it.
  IF phrase = '' OR phrase ~ '[''\\[:space:]*]' OR EXISTS (SELECT FROM unnest(every) w WHERE w !~ '^[^''\\[:space:]*]+[*]?$') THEN RETURN; END IF;
  one_word := format('''%s''', phrase)::tsquery;
  wanted := one_word;
  IF cardinality(every) > 0 THEN
    wanted := one_word || (SELECT string_agg(format('''%s''%s', rtrim(w, '*'), CASE WHEN w LIKE '%*' THEN ':*' ELSE '' END), ' & ')
      FROM unnest(every) w)::tsquery; END IF;
  RETURN QUERY
    WITH hits AS MATERIALIZED (
      SELECT DISTINCT ON (t.owner_scope, t.digest) t.owner_scope, t.digest, t.piece
        FROM platform.file_texts t
       WHERE (t.tenant_id, t.environment_id) = (i.tenant_id, i.environment_id)
         AND t.owner_scope IN (company::text, 'shared') AND t.words @@ wanted
       ORDER BY t.owner_scope, t.digest, (t.words @@ one_word) DESC, t.piece
    ), files AS MATERIALIZED (
      SELECT v.*, h.piece FROM hits h
        JOIN platform.document_versions v ON (v.tenant_id, v.environment_id, v.owner_scope, v.digest)
          = (i.tenant_id, i.environment_id, h.owner_scope, h.digest)
       WHERE v.entity_id = ANY(entities) AND v.generated_source IS NULL
    ), may AS MATERIALIZED (
      SELECT f.owner_scope, f.entity_id, north_star_internal.file_text_fields(f.owner_scope, f.entity_id, i.principal_id) AS fields,
          asks IS NULL OR north_star_internal.file_text_fields(f.owner_scope, f.entity_id, asks) IS NOT NULL AS asker_may
        FROM (SELECT DISTINCT o.owner_scope, o.entity_id FROM files o) f
    )
    SELECT v.entity_id, v.record_id, v.file_name, t.page, t.sheet, t.heading, t.line, t.sure, t.said
      FROM files v
      JOIN may m ON (m.owner_scope, m.entity_id) = (v.owner_scope, v.entity_id)
      JOIN platform.document_blobs b ON (b.tenant_id, b.environment_id, b.owner_scope, b.digest)
        = (v.tenant_id, v.environment_id, v.owner_scope, v.digest)
      JOIN platform.file_texts t ON (t.tenant_id, t.environment_id, t.owner_scope, t.digest, t.piece)
        = (v.tenant_id, v.environment_id, v.owner_scope, v.digest, v.piece)
     WHERE m.fields IS NOT NULL AND m.asker_may
       AND EXISTS (SELECT FROM platform.document_file_policy(m.fields, v.field_id, v.category_id, b.content_type, b.byte_length) policy
         WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class)
       AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
     ORDER BY v.created_at DESC, v.link_id LIMIT greatest(1, least(most, 2000)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.file_text_wanted(), north_star_internal.file_text_goes(), north_star_internal.file_reader_only(),
  north_star_internal.file_text_fields(text,text,uuid), north_star_internal.file_text_opens(uuid,uuid), platform.file_text_back(uuid),
  platform.file_text_take(integer), platform.file_text_bytes(uuid,integer), platform.file_text_keep(uuid,integer,jsonb),
  platform.file_text_find(uuid,text[],text,text[],integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_text_take(integer), platform.file_text_bytes(uuid,integer),
  platform.file_text_keep(uuid,integer,jsonb), platform.file_text_back(uuid) TO north_star_file_reader;
GRANT EXECUTE ON FUNCTION platform.file_text_find(uuid,text[],text,text[],integer) TO north_star_runtime;
