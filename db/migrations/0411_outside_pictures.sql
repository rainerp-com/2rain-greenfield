-- OUTSIDE-1, the pictures (docs/design-notes/OUTSIDE-1-WINDOW.md, section 9): a
-- picture goes out only as a small copy, written anew from its points by the
-- staff worker, never by a visitor's question. Nothing here opens anything:
-- what goes out is still only what `outside_out` (outside_door) says.

-- 1. The small copies, by the digest of the picture each was made of. Of one
-- that could not be made it says why, so that it is not tried again. No login
-- reads or writes it; the functions below do. A file that is taken off is kept
-- by the product (0370), and so may its copy be until the round comes to it.
-- Whoever builds a real erasing of files must take the copies of that file away
-- here in the same commit.
CREATE TABLE platform.outside_pictures (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  record_id uuid NOT NULL, field_id text NOT NULL,
  original text NOT NULL CHECK (original ~ '^[0-9a-f]{64}$'),
  -- How a copy of the worker begins. It says nothing of what follows: that no
  -- note of a camera and no comment stands in it is the work of the program
  -- (small-picture-worker.mjs) and of its control.
  copy bytea CHECK (octet_length(copy) <= 524288
    AND substring(copy FROM 1 FOR 24) = '\xffd8ffe000104a46494600010100000100010000ffdb0084'),
  why text CHECK (why IN ('kind','broken','large')),
  made_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id, record_id, field_id, original),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id),
  CONSTRAINT outside_pictures_made CHECK ((copy IS NULL) = (why IS NOT NULL))
);
ALTER TABLE platform.outside_pictures ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_pictures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.outside_pictures FROM PUBLIC;

-- 2. A picture is now an item an owner signs. The migration of the lines
-- (outside_lines) whole, but for the kind 'picture'.
CREATE OR REPLACE FUNCTION north_star_internal.outside_sorted(today jsonb, costs jsonb, wanted jsonb, struck text[], storage jsonb)
RETURNS TABLE (item text, why text, kept_in text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH RECURSIVE placed AS MATERIALIZED (
    SELECT i.key, i.value AS now, CASE i.value->>'kind'
        WHEN 'view' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', NULL)
        WHEN 'field' THEN north_star_internal.outside_stored(storage, today #>> ARRAY[i.value->>'above', 'entityId'], i.value->>'fieldId')
        WHEN 'lines' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', NULL)
        WHEN 'linked' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', i.value->>'fieldId') END AS kept_in
      FROM jsonb_each(today) i
  ), own AS (
    SELECT p.key, p.now, p.kept_in, CASE
        WHEN costs ?| ARRAY(SELECT jsonb_array_elements_text(coalesce(p.now->'shows', '[]'))) THEN 'cost'
        WHEN coalesce(p.now->>'kind', '') NOT IN ('page','words','button','records','view','stage','field','choice','picture','linked','lines') THEN 'later'
        -- Noted before small copies were made: nobody has said yet which files it takes.
        WHEN p.now->>'kind' = 'picture' AND NOT p.now ? 'files' THEN 'later'
        -- Of a page for customers, for whom no reader is there yet.
        WHEN p.now->>'kind' IN ('linked','lines') AND NOT p.now ? 'entityId' THEN 'later'
        WHEN p.now->>'kind' IN ('view','field','linked','lines') AND p.kept_in IS NULL THEN 'workedOut'
        WHEN p.key = ANY(struck) OR p.now->>'digest' IS DISTINCT FROM wanted #>> ARRAY[p.key, 'digest'] THEN 'waits' END AS why
      FROM placed p
  ), firm AS (
    SELECT o.key, o.now->>'above' AS above, o.kept_in, CASE WHEN o.why IS NULL AND (EXISTS (SELECT FROM own c
          WHERE c.now->>'above' = o.key AND c.now->>'kind' IN ('stage','choice') AND c.why = 'waits')
        OR o.now->>'kind' = 'view' AND NOT EXISTS (SELECT FROM own r JOIN own g ON g.key = r.now->>'above'
          WHERE r.now->>'opens' = o.key AND r.why IS NULL AND g.why IS NULL)
        OR o.now->>'kind' = 'button' AND NOT o.now ? 'through' AND NOT EXISTS (SELECT FROM own g
          WHERE g.key = o.now->>'opens' AND g.why IS NULL)) THEN 'waits' ELSE o.why END AS why
      FROM own o
  ), down AS (
    SELECT f.key, f.why, f.kept_in FROM firm f WHERE f.above IS NULL
    UNION ALL
    SELECT f.key, CASE WHEN d.why IS NULL THEN f.why ELSE 'above' END, f.kept_in FROM firm f JOIN down d ON d.key = f.above)
  SELECT d.key, d.why, d.kept_in FROM down d
$$;
-- outside_visitor whole, with the pictures of a view beside its fields.
CREATE OR REPLACE FUNCTION north_star_internal.outside_reads(items jsonb, storage jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH kept AS MATERIALIZED (
    SELECT i.key AS item, i.value AS v, x.value AS entity,
        (SELECT jsonb_object_agg(c->>'canonicalFieldId', jsonb_build_object('column', c->>'physicalName', 'kind', c #>> '{fieldContract,fieldKind}'))
          FROM jsonb_array_elements(x.value->'columns') c) AS columns
      FROM jsonb_each(items) i
      JOIN jsonb_array_elements(storage->'entities') x ON x.value->>'entityId' = i.value->>'entityId'
        AND x.value->>'lifecycle' = 'active' AND x.value->>'storageClass' = 'dedicatedTable'
     WHERE i.value->>'kind' = 'view'
  ), placed AS (
    SELECT k.*, k.columns #>> ARRAY[v->>'onlyField', 'column'] AS only_column, coalesce(k.columns #>> ARRAY[v->>'stateField', 'column'],
        (SELECT s->>'physicalName' FROM jsonb_array_elements(k.entity->'derivedStateFields') s WHERE s->>'fieldId' = v->>'stateField')) AS state_column
      FROM kept k)
  SELECT coalesce(jsonb_object_agg(p.item, jsonb_build_object('label', p.v->'label', 'entity', p.v->'entityId', 'table', p.entity->'physicalTableName',
      'id', p.entity #> '{recordIdentity,column}', 'archived', p.entity #> '{archive,archivedAtColumn}',
      -- Null: a type that all companies of the tenant share.
      'company', p.entity #> '{legalEntity,column}', 'only', p.only_column, 'state', p.state_column,
      'stages', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', s.key, 'of', s.value->'of') ORDER BY s.key), '[]')
        FROM jsonb_each(items) s WHERE s.value->>'above' = p.item AND s.value->>'kind' = 'stage'),
      -- With the files the design takes there, and by a name that is no ID of
      -- the design: such an ID keeps words a field had before.
      'pictures', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', f.key, 'label', f.value->'label', 'field', f.value->'fieldId',
            'name', left(encode(sha256(convert_to(f.value->>'fieldId', 'UTF8')), 'hex'), 32), 'files', f.value->'files') ORDER BY (f.value->>'at')::integer, f.key), '[]')
        FROM jsonb_each(items) f WHERE f.value->>'above' = p.item AND f.value->>'kind' = 'picture' AND f.value ? 'files'),
      'fields', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', f.key, 'label', f.value->'label', 'unit', f.value->'unit',
            'unitColumn', CASE WHEN f.value ? 'unitField' THEN coalesce(p.columns #>> ARRAY[f.value->>'unitField', 'column'], '') END,
            'column', p.columns #> ARRAY[f.value->>'fieldId', 'column'], 'kind', p.columns #> ARRAY[f.value->>'fieldId', 'kind'],
            'choices', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', c.key, 'of', c.value->'of', 'label', c.value->'label') ORDER BY c.key), '[]')
              FROM jsonb_each(items) c WHERE c.value->>'above' = f.key AND c.value->>'kind' = 'choice')) ORDER BY (f.value->>'at')::integer, f.key), '[]')
        FROM jsonb_each(items) f WHERE f.value->>'above' = p.item AND f.value->>'kind' = 'field'))), '{}')
    FROM placed p
   WHERE p.v ?| ARRAY['onlyField', 'stateField'] AND (p.v ? 'onlyField') = (p.only_column IS NOT NULL)
     AND (p.v ? 'stateField') = (p.state_column IS NOT NULL)
$$;
-- The migration of the lines whole, with the pictures that go out.
CREATE OR REPLACE FUNCTION north_star_internal.outside_place(goes jsonb, reads jsonb, view text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v || jsonb_build_object(
      'stages', (SELECT coalesce(jsonb_agg(s->'of'), '[]') FROM jsonb_array_elements(v->'stages') s WHERE goes ? (s->>'item')),
      'pictures', (SELECT coalesce(jsonb_agg(f.value ORDER BY f.ordinality), '[]')
        FROM jsonb_array_elements(coalesce(v->'pictures', '[]')) WITH ORDINALITY f WHERE goes ? (f.value->>'item')),
      'fields', (SELECT coalesce(jsonb_agg(f.value || jsonb_build_object('choices',
            (SELECT coalesce(jsonb_object_agg(c->>'of', c->'label'), '{}') FROM jsonb_array_elements(f.value->'choices') c WHERE goes ? (c->>'item')))
          ORDER BY f.ordinality), '[]')
        FROM jsonb_array_elements(v->'fields') WITH ORDINALITY f WHERE goes ? (f.value->>'item'))) || north_star_internal.outside_place_beside(goes, v)
    FROM (SELECT reads->view AS v) one
   WHERE goes ? view AND v IS NOT NULL AND (v->>'state' IS NULL
     OR EXISTS (SELECT FROM jsonb_array_elements(v->'stages') s WHERE goes ? (s->>'item')))
$$;

-- 3. Which of these records a view shows: the condition of `outside_read`, for
-- many records at once, by the same owner under the same policy. For the worker
-- alone; a visitor's question asks `outside_read` itself.
CREATE FUNCTION north_star_internal.outside_which(t uuid, e uuid, company uuid, place jsonb, records uuid[])
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on AS $$
DECLARE answer uuid[]; BEGIN
  IF t IS NULL OR e IS NULL OR company IS NULL OR (place->>'only' IS NULL AND place->>'state' IS NULL) THEN RETURN '{}'; END IF;
  EXECUTE format('SELECT coalesce(array_agg(r.%1$I), ''{}'') FROM north_star_module.%2$I r
      WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%1$I = ANY($5) AND r.%3$I IS NULL', place->>'id', place->>'table', place->>'archived')
    || CASE WHEN place->>'company' IS NULL THEN '' ELSE format(' AND r.%I = $3', place->>'company') END
    || CASE WHEN place->>'only' IS NULL THEN '' ELSE format(' AND r.%I IS TRUE', place->>'only') END
    || CASE WHEN place->>'state' IS NULL THEN '' ELSE format(' AND r.%I = ANY($4)', place->>'state') END
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), records;
  RETURN answer; END $$;
ALTER FUNCTION north_star_internal.outside_which(uuid, uuid, uuid, jsonb, uuid[]) OWNER TO north_star_outside_reader;

-- The picture that stands in a field of these records now, by its digest: what
-- staff see there (list_document_versions, 0370), and none where there are two.
CREATE FUNCTION north_star_internal.outside_originals(t uuid, e uuid, company uuid, place jsonb, picture jsonb, records uuid[])
RETURNS TABLE (record uuid, original text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v.record_id, min(v.digest) FROM platform.document_versions v
    JOIN platform.document_blobs b USING (tenant_id, environment_id, owner_scope, digest)
   WHERE (v.tenant_id, v.environment_id, v.entity_id, v.field_id) = (t, e, place->>'entity', picture->>'field')
     AND v.owner_scope = CASE WHEN place->>'company' IS NULL THEN 'shared' ELSE company::text END
     AND v.record_id = ANY(records) AND v.generated_source IS NULL AND b.content_type LIKE 'image/%'
     AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
     AND EXISTS (SELECT FROM platform.document_file_policy(picture->'files', v.field_id, v.category_id, b.content_type, b.byte_length) policy
       WHERE policy IS NOT NULL AND (policy->>'retention') IS NOT DISTINCT FROM v.retention_class)
   GROUP BY v.record_id HAVING count(*) = 1
$$;
-- The small copy of that very picture, where there is one. A copy of another
-- picture than the one that stands there now is not found.
CREATE FUNCTION north_star_internal.outside_copies(t uuid, e uuid, company uuid, place jsonb, picture jsonb, records uuid[])
RETURNS TABLE (record uuid, copy bytea) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p.record_id, p.copy FROM north_star_internal.outside_originals(t, e, company, place, picture, records) o
    JOIN platform.outside_pictures p ON (p.tenant_id, p.environment_id, p.company_id, p.record_id, p.field_id)
      = (t, e, company, o.record, picture->>'field') AND p.original = o.original
   WHERE p.copy IS NOT NULL
$$;

-- 4. What a visitor may ask. Beside the fields of a record stands which of its
-- pictures are there to be asked for: what people read over it, and the name of
-- the field to ask with, which tells no word (outside_reads).
CREATE FUNCTION north_star_internal.outside_picture_marks(t uuid, e uuid, company uuid, place jsonb, answer jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN answer IS NULL OR place->'pictures' = '[]' THEN answer ELSE (
    WITH there AS MATERIALIZED (
      SELECT c.record, p.ordinality AS n, jsonb_build_object('field', p.value->'name', 'label', p.value->'label') AS said
        FROM jsonb_array_elements(place->'pictures') WITH ORDINALITY p CROSS JOIN LATERAL north_star_internal.outside_copies(t, e, company, place, p.value,
          ARRAY(SELECT (r->>'id')::uuid FROM jsonb_array_elements(answer->'records') r)) c)
    SELECT answer || jsonb_build_object('records', coalesce(jsonb_agg(r.value || jsonb_build_object('pictures',
        (SELECT coalesce(jsonb_agg(x.said ORDER BY x.n), '[]') FROM there x WHERE x.record = (r.value->>'id')::uuid)) ORDER BY r.ordinality), '[]'))
      FROM jsonb_array_elements(answer->'records') WITH ORDINALITY r) END
$$;
-- outside_visitor whole, with those marks.
CREATE OR REPLACE FUNCTION north_star_internal.outside_window(door uuid, view text, after uuid, one uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; goes jsonb; kept jsonb; place jsonb; answer jsonb; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door AND x.audience = 'everyone';
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  goes := north_star_internal.outside_out(d);
  SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  place := north_star_internal.outside_place(goes, kept, 'view ' || view);
  IF place IS NULL THEN RETURN NULL; END IF; BEGIN
    answer := north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place, after, one, false);
    answer := north_star_internal.outside_picture_marks(d.tenant_id, d.environment_id, d.company_id, place, answer);
  -- The words of an error can hold a value; its number cannot.
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, kept)) THEN RETURN NULL; END IF;
  RETURN answer; END $$;
-- The bytes of one small copy, by the three steps of `outside_window`: door,
-- holder and plan are asked, then whether the record is shown and whether THIS
-- view shows THAT field, then the copy is read, and door, holder and plan are
-- asked again. One answer for whatever is not so: none.
CREATE FUNCTION north_star_internal.outside_picture_window(door uuid, view text, one uuid, wanted text) RETURNS bytea
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; goes jsonb; kept jsonb; place jsonb; picture jsonb; answer bytea; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door AND x.audience = 'everyone';
  IF NOT FOUND OR one IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  goes := north_star_internal.outside_out(d);
  SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  place := north_star_internal.outside_place(goes, kept, 'view ' || view);
  SELECT p INTO picture FROM jsonb_array_elements(place->'pictures') p WHERE p->>'name' = wanted;
  IF picture IS NULL THEN RETURN NULL; END IF; BEGIN
    IF north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place || '{"fields":[],"lines":null,"linked":[]}', NULL, one, false) #> '{records,0}' IS NULL
      THEN RETURN NULL; END IF;
    SELECT c.copy INTO answer FROM north_star_internal.outside_copies(d.tenant_id, d.environment_id, d.company_id, place, picture, ARRAY[one]) c;
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, kept)) THEN RETURN NULL; END IF;
  RETURN answer; END $$;
CREATE FUNCTION platform.outside_picture(door uuid, view text, record uuid, field text) RETURNS bytea
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_picture_window(door, view, record, field)
$$;

-- 5. Which small copies there should be. Asked for one door, and for some
-- records of one field, never for everything there is.
--
-- A door for everyone wants copies while it is open, and for an hour after an
-- owner wrote it down to sign it, so that they see the copies before their yes.
CREATE FUNCTION north_star_internal.outside_picture_door(d platform.outside_doors) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.audience = 'everyone' AND (d.state = 'live' OR d.state = 'prepared' AND d.prepared_at > clock_timestamp() - interval '1 hour')
$$;
-- By this the next of them is found, however many are closed.
CREATE INDEX outside_doors_with_copies ON platform.outside_doors (door_id) WHERE state IN ('live','prepared');
-- The pictures this door shows, each with its view, as [{place, picture}]; none
-- where nothing goes out. Null: dark only until its new design is checked, so
-- its company keeps the copies it has. From here on the connection reads as the
-- tenant of the door; the functions that ask this put back what was there.
CREATE FUNCTION north_star_internal.outside_picture_places(d platform.outside_doors) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE goes jsonb; kept jsonb; storage jsonb; BEGIN
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  IF d.state = 'live' THEN
    goes := north_star_internal.outside_out(d);
    IF goes IS NULL AND north_star_internal.outside_dark(d) = 'checking' THEN RETURN NULL; END IF;
    SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  ELSE
    storage := platform.document_storage(d.tenant_id, d.environment_id);
    goes := CASE WHEN north_star_internal.outside_word(d.tenant_id, d.environment_id) AND north_star_internal.outside_holder_lapse(d) IS NULL
      AND EXISTS (SELECT FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id, a.release_id, a.fence)
        = (d.tenant_id, d.environment_id, d.release_id, d.fence))
      AND north_star_internal.outside_company_live(north_star_internal.outside_company(storage), d.tenant_id, d.environment_id, d.company_id, false) THEN d.signed END;
    kept := CASE WHEN goes IS NOT NULL THEN north_star_internal.outside_reads(goes, storage) END; END IF;
  IF goes IS NULL OR kept IS NULL THEN RETURN '[]'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('place', p.place, 'picture', f.value) ORDER BY k, f.ordinality), '[]')
    FROM jsonb_object_keys(kept) k CROSS JOIN LATERAL (SELECT north_star_internal.outside_place(goes, kept, k) AS place OFFSET 0) p
      CROSS JOIN LATERAL jsonb_array_elements(p.place->'pictures') WITH ORDINALITY f WHERE p.place IS NOT NULL); END $$;
-- Of these records, the pictures that this door shows in this field.
CREATE FUNCTION north_star_internal.outside_pictures_wanted(d platform.outside_doors, places jsonb, field text, records uuid[])
RETURNS TABLE (record uuid, original text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT o.record, o.original FROM jsonb_array_elements(places) x
    CROSS JOIN LATERAL north_star_internal.outside_originals(d.tenant_id, d.environment_id, d.company_id, x.value->'place', x.value->'picture',
      north_star_internal.outside_which(d.tenant_id, d.environment_id, d.company_id, x.value->'place', records)) o
   WHERE x.value #>> '{picture,field}' = field
$$;

-- Worker: some pictures of ONE door that have no copy yet, among the records of
-- at most 500 files, read in the order of their index. It says where the next
-- turn of this door goes on, and whose turn is next, after the last the first. What
-- the caller hands in only says where to look: tenant, company, field and
-- records come from a door that wants copies, whatever is named. An error is
-- told by its number and the door, and the others have their turns; no table is
-- waited for longer than a second.
CREATE FUNCTION platform.outside_picture_due(of_door uuid, of_field text, after uuid)
RETURNS TABLE (door uuid, on_field text, on_after uuid, next_door uuid, failed text, record uuid, field text, original text, bytes bytea)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '1s'
SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE at_most constant integer := 500; none constant uuid := '00000000-0000-0000-0000-000000000000';
  d platform.outside_doors; places jsonb; entity text; scope text; stretch uuid[]; found_ones uuid[]; originals text[]; files bytea[]; BEGIN
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id >= coalesce(of_door, none) AND x.state IN ('live','prepared')
    AND north_star_internal.outside_picture_door(x) ORDER BY x.door_id LIMIT 1;
  IF NOT FOUND THEN SELECT * INTO d FROM platform.outside_doors x WHERE x.state IN ('live','prepared')
    AND north_star_internal.outside_picture_door(x) ORDER BY x.door_id LIMIT 1; END IF;
  IF NOT FOUND THEN RETURN; END IF;
  door := d.door_id;
  next_door := coalesce((SELECT x.door_id FROM platform.outside_doors x WHERE x.door_id > d.door_id AND x.state IN ('live','prepared')
      AND north_star_internal.outside_picture_door(x) ORDER BY x.door_id LIMIT 1),
    (SELECT x.door_id FROM platform.outside_doors x WHERE x.state IN ('live','prepared') AND north_star_internal.outside_picture_door(x) ORDER BY x.door_id LIMIT 1));
  -- A place in another door is none in this one.
  IF door IS DISTINCT FROM of_door THEN of_field := NULL; after := NULL; END IF; BEGIN
    places := north_star_internal.outside_picture_places(d);
    SELECT x.value #>> '{picture,field}', x.value #>> '{place,entity}', CASE WHEN x.value #>> '{place,company}' IS NULL THEN 'shared' ELSE d.company_id::text END
      INTO field, entity, scope FROM jsonb_array_elements(places) x
      ORDER BY x.value #>> '{picture,field}' >= coalesce(of_field, '') DESC, x.value #>> '{picture,field}' LIMIT 1;
    IF field IS NOT NULL THEN
      IF field IS DISTINCT FROM of_field THEN after := NULL; END IF;
      stretch := ARRAY(SELECT v.record_id FROM platform.document_versions v WHERE (v.tenant_id, v.environment_id, v.entity_id)
        = (d.tenant_id, d.environment_id, entity) AND v.record_id > coalesce(after, none) ORDER BY v.record_id LIMIT at_most);
      IF cardinality(stretch) = at_most THEN on_field := field; on_after := stretch[at_most];
      ELSE on_field := (SELECT min(x.value #>> '{picture,field}') FROM jsonb_array_elements(places) x WHERE x.value #>> '{picture,field}' > field); END IF;
      -- First those with a file whose copy is not there: the others cost no more.
      stretch := ARRAY(SELECT DISTINCT v.record_id FROM platform.document_versions v
        WHERE (v.tenant_id, v.environment_id, v.entity_id, v.owner_scope, v.field_id) = (d.tenant_id, d.environment_id, entity, scope, outside_picture_due.field)
          AND v.record_id = ANY(stretch) AND NOT EXISTS (SELECT FROM platform.outside_pictures p
            WHERE (p.tenant_id, p.environment_id, p.company_id, p.record_id, p.field_id, p.original)
              = (v.tenant_id, v.environment_id, d.company_id, v.record_id, v.field_id, v.digest)));
      -- At most ten, and of more than one no more than 20 MB together; any of
      -- them, so that none can stand before the others.
      IF stretch <> '{}' THEN
        SELECT array_agg(m.record), array_agg(m.original), array_agg(b.bytes) INTO found_ones, originals, files
          FROM (SELECT o.*, sum(o.byte_length) OVER (ORDER BY o.n) AS together FROM (
              SELECT w.record, w.original, f.byte_length, row_number() OVER (ORDER BY random()) AS n
                FROM north_star_internal.outside_pictures_wanted(d, places, outside_picture_due.field, stretch) w
                JOIN platform.document_blobs f ON (f.tenant_id, f.environment_id, f.owner_scope, f.digest) = (d.tenant_id, d.environment_id, scope, w.original)
               WHERE NOT EXISTS (SELECT FROM platform.outside_pictures p WHERE (p.tenant_id, p.environment_id, p.company_id, p.record_id, p.field_id, p.original)
                 = (d.tenant_id, d.environment_id, d.company_id, w.record, outside_picture_due.field, w.original))) o) m
          JOIN platform.document_blobs b ON (b.tenant_id, b.environment_id, b.owner_scope, b.digest) = (d.tenant_id, d.environment_id, scope, m.original)
         WHERE m.n = 1 OR m.n <= 10 AND m.together <= 20971520; END IF; END IF;
  EXCEPTION WHEN OTHERS THEN failed := SQLSTATE; on_field := of_field; on_after := after; found_ones := NULL; END;
  IF found_ones IS NULL THEN field := NULL; RETURN NEXT; RETURN; END IF;
  FOR record, original, bytes IN SELECT * FROM unnest(found_ones, originals, files) LOOP RETURN NEXT; END LOOP; END $$;

-- Worker: keeps what came of one of them, if this door still shows that very
-- picture. It asks for this one alone.
CREATE FUNCTION platform.outside_picture_keep(of_door uuid, record uuid, field text, original text, small bytea, reason text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '1s'
SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE d platform.outside_doors; BEGIN
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = of_door AND north_star_internal.outside_picture_door(x);
  IF NOT FOUND THEN RETURN false; END IF; BEGIN
    IF NOT EXISTS (SELECT FROM north_star_internal.outside_pictures_wanted(d, north_star_internal.outside_picture_places(d), $3, ARRAY[$2]) w
      WHERE w.original = $4) THEN RETURN false; END IF;
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE USING ERRCODE = SQLSTATE; END;
  INSERT INTO platform.outside_pictures (tenant_id, environment_id, company_id, record_id, field_id, original, copy, why)
    VALUES (d.tenant_id, d.environment_id, d.company_id, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING;
  RETURN FOUND; END $$;

-- Worker: takes away what nobody may see any more, of the next 500 copies of ONE
-- company, in the order of their own key. So a copy is come to whatever became
-- of its record, field, view or door. It says where the next turn goes on; what
-- the caller hands in only says where to look, and no copy that is wanted goes.
-- While one door of a company cannot be asked, its copies stay.
CREATE FUNCTION platform.outside_picture_gone(of_tenant uuid, of_environment uuid, of_company uuid, after uuid)
RETURNS TABLE (tenant uuid, environment uuid, company uuid, on_after uuid, gone integer, doors uuid[], door uuid, failed text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '1s'
SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
DECLARE at_most constant integer := 500; d platform.outside_doors; places jsonb; one text; taken uuid[]; keeps boolean := false; shows boolean := false;
  records uuid[] := '{}'; fields text[] := '{}'; originals text[] := '{}'; more_records uuid[]; more_originals text[]; BEGIN
  SELECT p.tenant_id, p.environment_id, p.company_id INTO tenant, environment, company FROM platform.outside_pictures p
    WHERE (p.tenant_id, p.environment_id, p.company_id, p.record_id) > (of_tenant, of_environment, of_company, after)
    ORDER BY p.tenant_id, p.environment_id, p.company_id, p.record_id LIMIT 1;
  IF NOT FOUND THEN SELECT p.tenant_id, p.environment_id, p.company_id INTO tenant, environment, company FROM platform.outside_pictures p
    ORDER BY p.tenant_id, p.environment_id, p.company_id, p.record_id LIMIT 1; after := NULL; END IF;
  IF NOT FOUND THEN RETURN; END IF;
  IF (tenant, environment, company) IS DISTINCT FROM (of_tenant, of_environment, of_company) THEN after := NULL; END IF;
  taken := ARRAY(SELECT p.record_id FROM platform.outside_pictures p WHERE (p.tenant_id, p.environment_id, p.company_id) = (tenant, environment, company)
    AND p.record_id > coalesce(after, '00000000-0000-0000-0000-000000000000') ORDER BY p.record_id LIMIT at_most);
  -- After its last one comes the next company.
  on_after := CASE WHEN cardinality(taken) = at_most THEN taken[at_most] ELSE 'ffffffff-ffff-ffff-ffff-ffffffffffff' END;
  gone := 0; doors := '{}'; BEGIN
    FOR d IN SELECT * FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id) = (tenant, environment, company)
        AND x.state IN ('live','prepared') AND north_star_internal.outside_picture_door(x) ORDER BY x.door_id LOOP
      door := d.door_id; doors := doors || door;
      places := north_star_internal.outside_picture_places(d);
      IF places IS NULL THEN keeps := true; CONTINUE; END IF;
      FOR one IN SELECT DISTINCT p.field_id FROM platform.outside_pictures p WHERE (p.tenant_id, p.environment_id, p.company_id) = (tenant, environment, company)
          AND p.record_id = ANY(taken) AND places @> jsonb_build_array(jsonb_build_object('picture', jsonb_build_object('field', p.field_id))) LOOP
        shows := true;
        SELECT coalesce(array_agg(w.record), '{}'), coalesce(array_agg(w.original), '{}') INTO more_records, more_originals
          FROM north_star_internal.outside_pictures_wanted(d, places, one, taken) w;
        records := records || more_records; originals := originals || more_originals;
        fields := fields || array_fill(one, ARRAY[cardinality(more_records)]); END LOOP; END LOOP;
    door := NULL;
    IF NOT keeps AND NOT shows THEN
      DELETE FROM platform.outside_pictures p WHERE p.record_id = ANY(taken) AND (p.tenant_id, p.environment_id, p.company_id) = (tenant, environment, company);
    ELSIF NOT keeps THEN
      DELETE FROM platform.outside_pictures p WHERE p.record_id = ANY(taken) AND (p.tenant_id, p.environment_id, p.company_id) = (tenant, environment, company)
        AND NOT EXISTS (SELECT FROM unnest(records, fields, originals) w(record, field, original)
          WHERE (w.record, w.field, w.original) = (p.record_id, p.field_id, p.original)); END IF;
    IF NOT keeps THEN GET DIAGNOSTICS gone = ROW_COUNT; END IF;
  EXCEPTION WHEN OTHERS THEN failed := SQLSTATE; gone := 0; END;
  RETURN NEXT; END $$;

-- 6. Runtime: the same small copy for staff in the preview, or why there is
-- none, for a person of the company who may open the file itself: by the
-- question of the file (0060).
CREATE FUNCTION platform.outside_picture_preview(c uuid, scope text, entity text, record_key uuid, link uuid, version uuid)
RETURNS TABLE (why text, copy bytea) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p.original IS NULL THEN 'waits' ELSE p.why END, p.copy
    FROM platform.document_identity() i JOIN platform.document_versions v USING (tenant_id, environment_id)
    LEFT JOIN platform.outside_pictures p ON (p.tenant_id, p.environment_id, p.company_id, p.record_id, p.field_id, p.original)
      = (v.tenant_id, v.environment_id, c, v.record_id, v.field_id, v.digest)
   WHERE (v.owner_scope, v.entity_id, v.record_id, v.link_id, v.version_id) = (scope, entity, record_key, link, version)
     AND scope IN (c::text, 'shared') AND north_star_internal.schedule_member(c)
     AND NOT platform.document_link_off(v.tenant_id, v.environment_id, v.link_id)
     AND EXISTS (SELECT FROM platform.read_document_version(scope, entity, record_key, link, version))
$$;

-- 7. The words an owner signs: the migration of the lines whole, but that a
-- picture is named, and that a linked record is shown whether or not a view of
-- its own shows it.
CREATE OR REPLACE FUNCTION north_star_internal.outside_decision_terms(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; generation uuid; BEGIN
  SELECT * INTO d FROM platform.outside_doors x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.door_id, x.holder_principal_id, x.state) = (t, e, company, target, p, 'prepared') FOR UPDATE;
  SELECT r.restore_generation INTO generation FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id) = (t, e);
  -- What was written down is of one release: under another one nothing opens.
  IF d.door_id IS NULL OR NOT north_star_internal.outside_word(t, e) OR north_star_internal.outside_holder_lapse(d) IS NOT NULL
    OR generation IS DISTINCT FROM d.restore_generation OR NOT north_star_internal.outside_company_live(
      north_star_internal.outside_company(platform.document_storage(t, e)), t, e, company, true)
    OR NOT EXISTS (SELECT FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id, a.release_id, a.fence)
      = (t, e, d.release_id, d.fence)) THEN RETURN NULL; END IF;
  RETURN (WITH i AS (SELECT s.key, s.value AS v FROM jsonb_each(d.signed) s)
    SELECT jsonb_build_object('label', CASE d.audience WHEN 'everyone' THEN 'Show this company’s pages to everyone on the internet'
          ELSE 'Show this company’s customers their own records' END,
      'pages', (SELECT string_agg('“' || (g.v->>'label') || '” at the address ' || (g.v->>'address')
          || CASE WHEN g.v ? 'first' THEN ', where a visit begins' ELSE '' END
          || coalesce(': ' || (SELECT string_agg(CASE w.v->>'kind' WHEN 'button' THEN 'a button “' || (w.v->>'label') || '”'
              || CASE w.v->>'through' WHEN 'customer' THEN ' (while the pages for customers are open)'
                WHEN 'everyone' THEN ' (while the pages for everyone are open)' ELSE '' END
            WHEN 'records' THEN 'the records “' || (w.v->>'label') || '”' ELSE w.v->>'label' END, ' / ' ORDER BY w.key)
          FROM i w WHERE w.v->>'above' = g.key), ''), '; ' ORDER BY g.key) FROM i g WHERE g.v->>'kind' = 'page'),
      'records', (SELECT string_agg('“' || (g.v->>'label') || '” shows of ' || (g.v->>'type')
          || coalesce(', to whom the link ' || (g.v->>'whose') || ' names', '') || coalesce(', where ' || (g.v->>'only') || ' says yes', '')
          || coalesce(', in the stages ' || (SELECT string_agg(s.v->>'label', ', ' ORDER BY s.key) FROM i s
            WHERE s.v->>'above' = g.key AND s.v->>'kind' = 'stage'), '') || ': '
          || coalesce((SELECT string_agg((f.v->>'label')
              || CASE WHEN f.v->>'kind' = 'picture' THEN ' (the picture, as a small copy without place and device)' ELSE '' END || coalesce(' (' || (SELECT string_agg(o.v->>'label', ', ' ORDER BY o.key)
              FROM i o WHERE o.v->>'above' = f.key) || ')', ''), ', ' ORDER BY f.key) FROM i f
            WHERE f.v->>'above' = g.key AND f.v->>'kind' IN ('field','picture')), 'nothing')
          || north_star_internal.outside_said_beside(d.signed, g.key), '; ' ORDER BY g.key)
          -- It needs no yes of its own (outside_read).
          || CASE WHEN EXISTS (SELECT FROM i WHERE i.v->>'kind' = 'linked') THEN '. A linked record is shown there also when it is not on the site itself' ELSE '' END
        FROM i g WHERE g.v->>'kind' = 'view'),
      'amountsThatGoOut', coalesce((SELECT string_agg((i.v->>'label') || ' in “' || (d.signed #>> ARRAY[i.v->>'above', 'label']) || '”', ', ' ORDER BY i.key)
          FROM i WHERE i.v->'amount' = 'true'), 'none'),
      'whatTheYesDoesNotCover', 'what people and the company’s own code write, '
        || CASE WHEN EXISTS (SELECT FROM i WHERE i.v->>'kind' = 'picture') THEN 'which picture stands on a record, ' ELSE '' END || 'the order of parts, and the company’s name at the head of the page. '
        || 'A change of these is seen at once, without another yes',
      'closedSince', (SELECT max(x.stopped_at) FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience)
        = (t, e, company, d.audience) AND x.opened_at IS NOT NULL),
      'audience', d.audience, 'door', d.door_id, 'release', d.release_id, 'fence', d.fence,
      'items', encode(sha256(convert_to(d.signed::text, 'UTF8')), 'hex'))); END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND (p.proname LIKE 'outside\_picture%' OR p.proname IN ('outside_which','outside_originals','outside_copies')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.outside_picture(uuid, text, uuid, text) TO north_star_visitor;
GRANT EXECUTE ON FUNCTION platform.outside_picture_due(uuid, text, uuid), platform.outside_picture_gone(uuid, uuid, uuid, uuid),
  platform.outside_picture_keep(uuid, uuid, text, text, bytea, text) TO north_star_workflow_worker;
GRANT EXECUTE ON FUNCTION platform.outside_picture_preview(uuid, text, text, uuid, uuid, uuid) TO north_star_runtime;
