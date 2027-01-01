-- FILE-SEARCH-3: a person is told which files a search did not look into, and why.
--
-- WHAT IS GENERAL. A file on a record of any type; no type, trade or kind of paper stands here.
--
-- WHOSE. Only of files this person may open now, asked as `file_text_find` (0485) asks it, for an AI
-- employee of it and of the person it works for. Who may open none is given no row, so no number.
--
-- WHAT COUNTS. A page or a photo without words is no fault and is not told. A paper made here from
-- records is never read (0485), and what is on it stands in the records: it is not told either.
ALTER TABLE platform.file_text_reads
  -- 'waiting': not looked at yet; 'noProgram': pictures this server cannot read; 'unread': not
  -- read, or not all of it; NULL: all there is was read.
  ADD COLUMN missed text GENERATED ALWAYS AS (CASE
    WHEN reader = 0 THEN 'waiting'
    WHEN why IS NOT NULL THEN 'unread'
    WHEN pictures_why IN ('waiting','noProgram') THEN pictures_why
    WHEN pictures_why IN ('unsupported','tooLarge','damaged','failed') OR cut OR hidden THEN 'unread' END) STORED;
CREATE INDEX file_text_reads_missed ON platform.file_text_reads
  (tenant_id, environment_id, owner_scope, missed, queued_at DESC) WHERE missed IS NOT NULL;

-- Who has to have the right to a file that is told of: the one who asks and, where that is an AI
-- employee, the person it works for (as in `file_text_find`). NULL: one of them may open no file at all.
CREATE FUNCTION north_star_internal.file_text_askers(company uuid) RETURNS uuid[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; askers uuid[]; asks uuid; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  IF i.tenant_id IS NULL OR i.environment_id IS NULL OR i.principal_id IS NULL THEN RETURN NULL; END IF;
  askers := ARRAY[i.principal_id];
  IF platform.is_ai_employee(i.tenant_id, i.environment_id, i.principal_id) THEN
    SELECT x.human_id INTO asks FROM platform.ai_employee_issuances x
      WHERE (x.tenant_id, x.environment_id, x.issuance_id) = (i.tenant_id, i.environment_id,
          nullif(current_setting('north_star.ai_issuance_id', true), '')::uuid)
        AND platform.ai_employee_may_act(x.issuance_id, x.human_id, company);
    IF asks IS NULL THEN RETURN NULL; END IF;
    askers := askers || asks; END IF;
  IF EXISTS (SELECT FROM unnest(askers) one WHERE NOT north_star_internal.file_text_opens(company, one)) THEN RETURN NULL; END IF;
  RETURN askers; END $$;

-- What the first of them may see of the files of a type, if each may open them; else NULL.
CREATE FUNCTION north_star_internal.file_text_open_to(scope text, entity text, askers uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM unnest(askers[2:]) one WHERE north_star_internal.file_text_fields(scope, entity, one) IS NULL) THEN RETURN NULL; END IF;
  RETURN north_star_internal.file_text_fields(scope, entity, askers[1]); END $$;

-- Of the files of one record, those that were not read, or not all, and what is known of why. Whether
-- this person may see the record is asked before, as for the list of its files. `nothing_read`: no
-- file was ever read on this server, so its reader is not on.
CREATE FUNCTION platform.file_missed_on(scope text, entity text, record_key uuid)
RETURNS TABLE (link_id uuid, missed text, nothing_read boolean, photo boolean, why text, pages integer[],
  pictures text, hidden boolean, cut boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; askers uuid[]; fields jsonb; BEGIN
  SELECT * INTO i FROM platform.document_identity();
  -- The rights read the whole design: not for a record of which all files were read.
  IF NOT EXISTS (SELECT FROM platform.document_versions v JOIN platform.file_text_reads x USING (tenant_id, environment_id, owner_scope, digest)
    WHERE (v.tenant_id, v.environment_id, v.owner_scope, v.entity_id, v.record_id) = (i.tenant_id, i.environment_id, scope, entity, record_key)
      AND x.missed IS NOT NULL) THEN RETURN; END IF;
  askers := north_star_internal.file_text_askers(CASE WHEN scope <> 'shared' THEN scope::uuid END);
  IF askers IS NULL THEN RETURN; END IF;
  fields := north_star_internal.file_text_open_to(scope, entity, askers);
  IF fields IS NULL THEN RETURN; END IF;
  RETURN QUERY
    SELECT v.link_id, x.missed, NOT EXISTS (SELECT FROM platform.file_text_reads y WHERE y.reader > 0),
        b.content_type LIKE 'image/%', x.why, x.unseen_pages, x.pictures_why, x.hidden, x.cut
      FROM platform.document_versions v
      JOIN platform.file_text_reads x USING (tenant_id, environment_id, owner_scope, digest)
      JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
     WHERE (v.tenant_id, v.environment_id, v.owner_scope, v.entity_id, v.record_id) = (i.tenant_id, i.environment_id, scope, entity, record_key)
       AND x.missed IS NOT NULL AND v.generated_source IS NULL
       AND EXISTS (SELECT FROM platform.document_file_policy(fields, v.field_id, v.category_id, b.content_type, b.byte_length) policy
         WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class)
       AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id); END $$;

-- The same over every record of these types in this company or shared that is not archived, counted
-- for each record: of each kind of `missed` the 1,000 newest files are looked at. A person who sees
-- only their own records of a type is told of a record only after the list of that type gave it to
-- them: the caller asks it (file-text-place.ts), and names those types in `own_only`. Where nothing was
-- ever read there is one sentence to say, so the first other type with a row is enough.
CREATE FUNCTION platform.file_missed(company uuid, entities text[], own_only text[])
RETURNS TABLE (entity_id text, record_id uuid, missed text, files integer, nothing_read boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE i record; askers uuid[]; links uuid[]; storage jsonb; target jsonb; kind record; fields jsonb; nothing boolean; BEGIN
  IF company IS NULL THEN RETURN; END IF;
  askers := north_star_internal.file_text_askers(company);
  IF askers IS NULL THEN RETURN; END IF;
  SELECT * INTO i FROM platform.document_identity();
  links := ARRAY(SELECT v.link_id
    FROM unnest(ARRAY[company::text, 'shared']) s CROSS JOIN unnest(ARRAY['waiting','noProgram','unread']) m
    CROSS JOIN LATERAL (SELECT x.digest FROM platform.file_text_reads x
      WHERE (x.tenant_id, x.environment_id, x.owner_scope, x.missed) = (i.tenant_id, i.environment_id, s, m)
      ORDER BY x.queued_at DESC LIMIT 1000) x
    JOIN platform.document_versions v ON (v.tenant_id, v.environment_id, v.owner_scope, v.digest) = (i.tenant_id, i.environment_id, s, x.digest)
    WHERE v.entity_id = ANY(entities) AND v.generated_source IS NULL);
  IF cardinality(links) = 0 THEN RETURN; END IF;
  nothing := NOT EXISTS (SELECT FROM platform.file_text_reads y WHERE y.reader > 0);
  storage := platform.document_storage(i.tenant_id, i.environment_id);
  FOR kind IN SELECT DISTINCT v.owner_scope, v.entity_id, v.entity_id = ANY(own_only) AS own FROM platform.document_versions v
      WHERE (v.tenant_id, v.environment_id) = (i.tenant_id, i.environment_id) AND v.link_id = ANY(links) ORDER BY own LOOP
    SELECT value INTO target FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = kind.entity_id AND value->>'lifecycle' = 'active';
    CONTINUE WHEN target->>'storageClass' IS DISTINCT FROM 'dedicatedTable'
      OR (target ? 'legalEntity') IS DISTINCT FROM (kind.owner_scope <> 'shared');
    fields := north_star_internal.file_text_open_to(kind.owner_scope, kind.entity_id, askers);
    CONTINUE WHEN fields IS NULL;
    RETURN QUERY EXECUTE format($q$
      SELECT v.entity_id, v.record_id, x.missed, count(*)::integer, $7
        FROM platform.document_versions v
        JOIN platform.file_text_reads x USING (tenant_id, environment_id, owner_scope, digest)
        JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
        JOIN north_star_module.%I r ON (r.tenant_id, r.environment_id, r.%I) = (v.tenant_id, v.environment_id, v.record_id)
       WHERE (v.tenant_id, v.environment_id, v.owner_scope, v.entity_id) = ($1, $2, $3, $4) AND v.link_id = ANY($5)
         AND x.missed IS NOT NULL AND r.%I IS NULL%s
         AND EXISTS (SELECT FROM platform.document_file_policy($6, v.field_id, v.category_id, b.content_type, b.byte_length) policy
           WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class)
         AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
       GROUP BY v.entity_id, v.record_id, x.missed ORDER BY max(v.created_at) DESC, v.record_id$q$,
      target->>'physicalTableName', target #>> '{recordIdentity,column}', target #>> '{archive,archivedAtColumn}',
      CASE WHEN kind.owner_scope = 'shared' THEN '' ELSE format(' AND r.%I = $3::uuid', target #>> '{legalEntity,column}') END)
      USING i.tenant_id, i.environment_id, kind.owner_scope, kind.entity_id, links, fields, nothing;
    EXIT WHEN nothing AND FOUND AND NOT kind.own; END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.file_text_askers(uuid), north_star_internal.file_text_open_to(text,text,uuid[]),
  platform.file_missed_on(text,text,uuid), platform.file_missed(uuid,text[],text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.file_missed_on(text,text,uuid), platform.file_missed(uuid,text[],text[]) TO north_star_runtime;

-- It holds no words of a record (0486).
INSERT INTO north_star_internal.erasing_columns (schema_name, table_name, column_name, answer)
  VALUES ('platform','file_text_reads','missed','none');
