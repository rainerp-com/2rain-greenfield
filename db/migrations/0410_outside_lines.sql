-- OUTSIDE-1, the lines of a record and the records it links to
-- (docs/design-notes/OUTSIDE-1-WINDOW.md, sections 7, 10 and 11): they go out
-- beside the fields of a record that is shown, by the same two functions of the
-- visitor's login. Nothing here opens anything, no login gets a function more,
-- and what goes out is still only what `outside_out` (outside_door) says.

-- 1. Each of these parts rests on rights of its own: to the type of the lines,
-- to the type a link names, and for an amount on a line to the price lists. They
-- stand beside the plan, by item, and the holder is asked for them at each read:
-- one that is missing takes that part off and not the page. [right, what it is
-- about], and 'all' for a type that all companies share: a role in one company
-- alone opens nothing of it to staff either.
ALTER TABLE platform.outside_plans ADD COLUMN asks jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(asks) = 'object');
CREATE FUNCTION north_star_internal.outside_held(d platform.outside_doors, needed jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM north_star_internal.standing_live_grants(d.tenant_id, d.environment_id, d.holder_principal_id,
      d.company_id, needed->>0, needed->>1) g WHERE needed->>2 IS NULL OR g.legal_entity_id IS NULL)
$$;
-- Of parts that rest on rights of their own, {part: [right]}, those that whoever
-- opened the pages may not read now. Each right is asked once, however many
-- parts rest on it: a design can have hundreds of parts and a handful of rights.
CREATE FUNCTION north_star_internal.outside_unheld(d platform.outside_doors, asks jsonb) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH resting AS MATERIALIZED (SELECT i.key, n.value AS needed FROM jsonb_each(asks) i, jsonb_array_elements(i.value) n),
  -- Kept apart, or the question would be asked before the same ones are put together.
  rights AS MATERIALIZED (SELECT DISTINCT r.needed FROM resting r),
  missing AS MATERIALIZED (SELECT r.needed FROM rights r WHERE NOT north_star_internal.outside_held(d, r.needed))
  SELECT coalesce(array_agg(DISTINCT r.key), '{}') FROM resting r JOIN missing m USING (needed)
$$;
-- outside_door whole, but for that question.
CREATE OR REPLACE FUNCTION north_star_internal.outside_out(d platform.outside_doors) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN north_star_internal.outside_dark(d) IS NULL THEN (SELECT coalesce(jsonb_object_agg(i.key, i.value), '{}')
      FROM platform.outside_plans x CROSS JOIN LATERAL (SELECT north_star_internal.outside_unheld(d, x.asks) AS parts OFFSET 0) unheld, jsonb_each(x.shown) i
     WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id)
       AND i.key <> ALL (unheld.parts)
       AND (NOT i.value ? 'through' OR EXISTS (SELECT FROM platform.outside_doors o
         JOIN platform.outside_plans q USING (tenant_id, environment_id, door_id)
         WHERE (o.tenant_id, o.environment_id, o.company_id, o.audience, o.state)
             = (d.tenant_id, d.environment_id, d.company_id, i.value->>'through', 'live')
           AND q.shown ? (i.value->>'opens') AND north_star_internal.outside_dark(o) IS NULL))) END
$$;
-- outside_door whole, but that a part whose right is missing says so.
CREATE OR REPLACE FUNCTION platform.outside_door_shown(c uuid, for_audience text) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH who AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e,
      north_star_internal.address_principal() AS p),
  latest AS (SELECT x.* FROM who JOIN platform.outside_doors x ON (x.tenant_id, x.environment_id) = (t, e)
    WHERE (x.company_id, x.audience) = (c, for_audience) AND x.opened_at IS NOT NULL ORDER BY x.state = 'live' DESC, x.opened_at DESC LIMIT 1)
  SELECT CASE WHEN north_star_internal.schedule_member(c)
      AND (north_star_internal.outside_word(t, e) OR EXISTS (SELECT FROM latest)) THEN jsonb_build_object(
    'mayOpen', north_star_internal.outside_word(t, e) AND north_star_internal.standing_is_owner(t, e, p),
    'mayClose', north_star_internal.standing_is_owner(t, e, p),
    'door', (SELECT jsonb_build_object('state', d.state, 'dark', north_star_internal.outside_dark(d.*::platform.outside_doors), 'openedAt', d.opened_at,
        'openedBy', (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, d.holder_principal_id)),
        'stoppedAt', d.stopped_at, 'stopReason', d.stop_reason,
        'stoppedBy', (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, d.stopped_by)),
        'leftOut', coalesce((SELECT o.left_out || coalesce((SELECT jsonb_agg(jsonb_build_object('item', i.key, 'label', d.signed #>> ARRAY[i.key, 'label'],
              'why', CASE WHEN o.asks ? i.key THEN 'right' ELSE 'otherDoor' END) ORDER BY i.key) FROM jsonb_each(o.shown) i, north_star_internal.outside_out(d.*::platform.outside_doors) goes
              WHERE goes IS NOT NULL AND NOT goes ? i.key), '[]')
          FROM platform.outside_plans o WHERE (o.tenant_id, o.environment_id, o.door_id) = (t, e, d.door_id)), '[]'))
      FROM latest d)) END FROM who
$$;

-- 2. Lines and linked records are now items an owner signs. outside_door whole, but for
-- these two kinds.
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
        WHEN coalesce(p.now->>'kind', '') NOT IN ('page','words','button','records','view','stage','field','choice','linked','lines') THEN 'later'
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

-- 3. Where the reader looks for them, by view, made with the plan. `order`: the
-- place of each part among the fields. A link is the column that holds it and the
-- table it leads to; one that is not found in the storage is not in it.
CREATE FUNCTION north_star_internal.outside_reads_beside(items jsonb, storage jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH types AS MATERIALIZED (
    SELECT x.value->>'entityId' AS entity, jsonb_build_object('table', x.value->'physicalTableName', 'id', x.value #> '{recordIdentity,column}',
        'archived', x.value #> '{archive,archivedAtColumn}',
        -- Null: a type that all companies of the tenant share.
        'company', x.value #> '{legalEntity,column}') AS place,
        (SELECT jsonb_object_agg(c->>'canonicalFieldId', jsonb_build_object('column', c->>'physicalName', 'kind', c #>> '{fieldContract,fieldKind}'))
          FROM jsonb_array_elements(x.value->'columns') c) AS columns
      FROM jsonb_array_elements(storage->'entities') x
     WHERE x.value->>'lifecycle' = 'active' AND x.value->>'storageClass' = 'dedicatedTable'
       AND x.value->>'entityId' IN (SELECT i.value->>'entityId' FROM jsonb_each(items) i)
  ), links AS MATERIALIZED (
    SELECT l->>'relationId' AS relation, l->>'sourceEntityId' AS source, l->>'targetEntityId' AS target, l #>> '{relationColumn,physicalName}' AS by
      FROM jsonb_array_elements(storage->'relations') l
  ), parts AS MATERIALIZED (
    SELECT i.key, i.value->>'above' AS above, i.value->>'kind' AS kind, (i.value->>'at')::integer AS at,
        jsonb_build_object('item', i.key, 'label', i.value->'label', 'unit', i.value->'unit',
          'column', f.columns #> ARRAY[i.value->>'fieldId', 'column'], 'kind', f.columns #> ARRAY[i.value->>'fieldId', 'kind'],
          -- The currency of a line can stand on its record.
          'unitColumn', CASE WHEN i.value ? 'unitField' THEN coalesce((SELECT u.columns #>> ARRAY[i.value->>'unitField', 'column'] FROM types u
            WHERE u.entity = coalesce(i.value->>'unitOf', f.entity)), '') END, 'unitAbove', i.value ? 'unitOf',
          'link', CASE WHEN i.value->>'kind' = 'linked' THEN f.place || jsonb_build_object('by', k.by) END,
          'choices', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', c.key, 'of', c.value->'of', 'label', c.value->'label') ORDER BY c.key), '[]')
            FROM jsonb_each(items) c WHERE c.value->>'above' = i.key AND c.value->>'kind' = 'choice')) AS part
      FROM jsonb_each(items) i JOIN jsonb_each(items) up ON up.key = i.value->>'above' AND up.value->>'kind' IN ('view','lines')
      LEFT JOIN links k ON i.value->>'kind' = 'linked' AND (k.relation, k.source, k.target) = (i.value->>'relationId', up.value->>'entityId', i.value->>'entityId')
      JOIN types f ON f.entity = CASE i.value->>'kind' WHEN 'linked' THEN i.value->>'entityId' ELSE up.value->>'entityId' END
     WHERE i.value->>'kind' IN ('field','linked') AND f.columns ? (i.value->>'fieldId') AND (i.value->>'kind' = 'field' OR k.by IS NOT NULL))
  SELECT coalesce(jsonb_object_agg(v.key, jsonb_build_object(
      'order', (SELECT coalesce(jsonb_object_agg(p.key, p.at), '{}') FROM parts p WHERE p.above = v.key),
      'linked', (SELECT coalesce(jsonb_agg(p.part ORDER BY p.at, p.key), '[]') FROM parts p WHERE p.above = v.key AND p.kind = 'linked'),
      'lines', (SELECT t.place || jsonb_build_object('item', l.key, 'label', l.value->'label', 'parent', k.by,
            'number', t.columns #> ARRAY[l.value->>'numberField', 'column'],
            'fields', (SELECT coalesce(jsonb_agg(p.part ORDER BY p.at, p.key), '[]') FROM parts p WHERE p.above = l.key))
          FROM jsonb_each(items) l JOIN types t ON t.entity = l.value->>'entityId'
          JOIN links k ON (k.relation, k.source, k.target) = (l.value->>'relationId', l.value->>'entityId', v.value->>'entityId') AND k.by IS NOT NULL
         WHERE l.value->>'above' = v.key AND l.value->>'kind' = 'lines'))), '{}')
    FROM jsonb_each(items) v WHERE v.value->>'kind' = 'view'
$$;
-- outside_visitor, with those places and with what each item that goes out asks for.
CREATE OR REPLACE FUNCTION north_star_internal.outside_plan_reads() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE items jsonb; storage jsonb; beside jsonb; BEGIN
  NEW.reads := '{}'; NEW.asks := '{}';
  IF NEW.shown = '{}' THEN RETURN NEW; END IF;
  SELECT n.note->d.audience INTO items FROM platform.outside_notes n JOIN platform.outside_doors d USING (tenant_id, environment_id)
    WHERE (n.tenant_id, n.environment_id, n.fence, n.release_id, d.door_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.fence, NEW.release_id, NEW.door_id);
  IF items IS NULL THEN RETURN NEW; END IF;
  storage := platform.document_storage(NEW.tenant_id, NEW.environment_id);
  beside := north_star_internal.outside_reads_beside(items, storage);
  SELECT coalesce(jsonb_object_agg(v.key, v.value || (beside->v.key)), '{}') INTO NEW.reads
    FROM jsonb_each(north_star_internal.outside_reads(items, storage)) v;
  SELECT coalesce(jsonb_object_agg(i.key, i.value->'asks'), '{}') INTO NEW.asks FROM jsonb_each(items) i WHERE NEW.shown ? i.key AND i.value ? 'asks';
  RETURN NEW; END $$;

-- Of these parts, those that are in the answer of `outside_out`, each with the
-- choices that are.
CREATE FUNCTION north_star_internal.outside_kept(goes jsonb, parts jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(p.value || jsonb_build_object('choices',
        (SELECT coalesce(jsonb_object_agg(c->>'of', c->'label'), '{}') FROM jsonb_array_elements(p.value->'choices') c WHERE goes ? (c->>'item')))
      ORDER BY p.ordinality), '[]')
    FROM jsonb_array_elements(parts) WITH ORDINALITY p WHERE goes ? (p.value->>'item')
$$;
-- Lines of which nothing goes out are none.
CREATE FUNCTION north_star_internal.outside_place_beside(goes jsonb, v jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('linked', north_star_internal.outside_kept(goes, coalesce(v->'linked', '[]')),
    'lines', CASE WHEN goes ? (v #>> '{lines,item}') AND f.fields <> '[]' THEN (v->'lines') || jsonb_build_object('fields', f.fields) END)
    FROM (SELECT north_star_internal.outside_kept(goes, coalesce(v #> '{lines,fields}', '[]')) AS fields) f
$$;
-- outside_visitor whole, with these.
CREATE OR REPLACE FUNCTION north_star_internal.outside_place(goes jsonb, reads jsonb, view text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v || jsonb_build_object(
      'stages', (SELECT coalesce(jsonb_agg(s->'of'), '[]') FROM jsonb_array_elements(v->'stages') s WHERE goes ? (s->>'item')),
      'fields', (SELECT coalesce(jsonb_agg(f.value || jsonb_build_object('choices',
            (SELECT coalesce(jsonb_object_agg(c->>'of', c->'label'), '{}') FROM jsonb_array_elements(f.value->'choices') c WHERE goes ? (c->>'item')))
          ORDER BY f.ordinality), '[]')
        FROM jsonb_array_elements(v->'fields') WITH ORDINALITY f WHERE goes ? (f.value->>'item'))) || north_star_internal.outside_place_beside(goes, v)
    FROM (SELECT reads->view AS v) one
   WHERE goes ? view AND v IS NOT NULL AND (v->>'state' IS NULL
     OR EXISTS (SELECT FROM jsonb_array_elements(v->'stages') s WHERE goes ? (s->>'item')))
$$;

-- 4. The one statement that reads record tables: outside_visitor with the condition of a
-- record as it was. Beside each record stand the fields of the records it links
-- to, one step away; beside one record alone also its lines, by their number.
-- Lines are looked for only under a record that this statement found, and both
-- by the tenant, the environment and the company of the door as well. All of it
-- is seen at one moment.
CREATE OR REPLACE FUNCTION north_star_internal.outside_read(t uuid, e uuid, company uuid, place jsonb, after uuid, one uuid, counting boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on SET "TimeZone" = 'UTC' SET "DateStyle" = 'ISO, YMD' AS $$
DECLARE at_most constant integer := 24; lines_at_most constant integer := 100; found_rows text;
  own text; own_links text; of_lines text; line_links text; lines jsonb := CASE WHEN one IS NOT NULL THEN nullif(place->'lines', 'null') END; answer jsonb; BEGIN
  -- Never every record there is.
  IF t IS NULL OR e IS NULL OR company IS NULL OR (place->>'only' IS NULL AND place->>'state' IS NULL) THEN RETURN NULL; END IF;
  found_rows := format('FROM north_star_module.%I r WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%I IS NULL', place->>'table', place->>'archived')
    || CASE WHEN place->>'company' IS NULL THEN '' ELSE format(' AND r.%I = $3', place->>'company') END
    || CASE WHEN place->>'only' IS NULL THEN '' ELSE format(' AND r.%I IS TRUE', place->>'only') END
    || CASE WHEN place->>'state' IS NULL THEN '' ELSE format(' AND r.%I = ANY($4)', place->>'state') END;
  IF counting THEN
    EXECUTE 'SELECT to_jsonb(count(*)) ' || found_rows INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages'));
    RETURN answer; END IF;
  -- A choice nobody signed, a kind of field nobody named here and an amount
  -- whose currency the record does not say in plain letters are left out; an
  -- empty field that is known to be empty says so. A linked record that may not
  -- be shown says one thing, whatever the reason, and so does a link that names
  -- none: `x` is not there then.
  WITH parts AS (
    SELECT false AS line, coalesce((place->'order'->>(f.value->>'item'))::bigint, f.ordinality) AS at, f.value AS f
      FROM jsonb_array_elements((place->'fields') || coalesce(place->'linked', '[]')) WITH ORDINALITY f
    UNION ALL SELECT true, f.ordinality, f.value FROM jsonb_array_elements(lines->'fields') WITH ORDINALITY f
  ), placed AS (
    SELECT p.line, p.at, p.f, p.f #>> '{link,by}' AS x, coalesce(p.f #>> '{link,by}', CASE WHEN p.line THEN 'l' ELSE 'r' END) AS t,
        CASE WHEN p.line AND NOT coalesce((p.f->>'unitAbove')::boolean, false) THEN 'l' ELSE 'r' END AS u,
        jsonb_strip_nulls(jsonb_build_object('label', p.f->'label', 'unit', p.f->'unit', 'kind', regexp_replace(p.f->>'kind', 'FieldType$', ''))) AS said
      FROM parts p
  ), written AS (
    SELECT w.line, w.at, w.f, w.x, CASE
      WHEN w.f->>'unitColumn' = '' THEN NULL
      WHEN w.f->>'unitColumn' IS NOT NULL THEN format('CASE WHEN %5$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %4$I.%3$I::text ~ ''^[A-Z]{3}$''
          THEN %2$L::jsonb || jsonb_build_object(''value'', %5$I.%1$I::text, ''unit'', %4$I.%3$I::text) END', w.f->>'column', w.said, w.f->>'unitColumn', w.u, w.t)
      WHEN w.f->>'kind' = 'enumFieldType' THEN format('CASE WHEN %4$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %3$L::jsonb ? %4$I.%1$I::text
          THEN %2$L::jsonb || jsonb_build_object(''value'', %3$L::jsonb->%4$I.%1$I::text) END', w.f->>'column', w.said, w.f->'choices', w.t)
      -- A quantity whose unit has no name is no known quantity, and a text that
      -- is nothing but an ID of a record or of a design tells no name.
      WHEN w.f->>'kind' = 'quantityFieldType' AND w.f->>'unit' IS NULL THEN NULL
      WHEN w.f->>'kind' = 'textFieldType' THEN format('CASE WHEN %4$I.%1$I IS NULL OR %4$I.%1$I::text !~ %3$L THEN %2$L::jsonb || jsonb_build_object(''value'', %4$I.%1$I::text) END',
        w.f->>'column', w.said, '^([0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*)$', w.t)
      WHEN w.f->>'kind' IN ('booleanFieldType','dateTimeFieldType') THEN format('%2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I)', w.f->>'column', w.said, w.t)
      WHEN w.f->>'kind' IN ('integerFieldType','exactDecimalFieldType','moneyFieldType','dateFieldType','timeFieldType','quantityFieldType')
        THEN format('%2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I::text)', w.f->>'column', w.said, w.t) END AS value
      FROM placed w
  ), values_ AS (
    SELECT w.line, string_agg(CASE WHEN w.x IS NULL THEN w.value
        ELSE format('CASE WHEN %1$I.%2$I IS NULL THEN %3$L::jsonb ELSE %4$s END', w.x, w.f #>> '{link,id}',
          jsonb_build_object('label', w.f->'label', 'notAvailable', true), w.value) END, ', ' ORDER BY w.at) AS said
      FROM written w WHERE w.value IS NOT NULL GROUP BY w.line
  -- Each link is followed once, however many of its fields are shown.
  ), joined AS (
    SELECT o.line, string_agg(format(' LEFT JOIN north_star_module.%1$I %2$I ON %2$I.tenant_id = $1 AND %2$I.environment_id = $2 AND %2$I.%3$I = %4$s.%2$I AND %2$I.%5$I IS NULL',
          o.link->>'table', o.link->>'by', o.link->>'id', CASE WHEN o.line THEN 'l' ELSE 'r' END, o.link->>'archived')
        || CASE WHEN o.link->>'company' IS NULL THEN '' ELSE format(' AND %I.%I = $3', o.link->>'by', o.link->>'company') END, '') AS tables
      FROM (SELECT DISTINCT w.line, w.f->'link' AS link FROM written w WHERE w.x IS NOT NULL AND w.value IS NOT NULL) o GROUP BY o.line)
  SELECT (SELECT v.said FROM values_ v WHERE NOT v.line), (SELECT j.tables FROM joined j WHERE NOT j.line),
         (SELECT v.said FROM values_ v WHERE v.line), (SELECT j.tables FROM joined j WHERE j.line)
    INTO own, own_links, of_lines, line_links;
  EXECUTE format('SELECT jsonb_build_object(''records'', coalesce(jsonb_agg(jsonb_build_object(''id'', r.%1$I, ''fields'',
        (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'') FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n))) %6$s
        ORDER BY r.%1$I) FILTER (WHERE r.place <= %3$s), ''[]''), ''more'', count(*) > %3$s)
      FROM (SELECT r.*, row_number() OVER (ORDER BY r.%1$I) AS place FROM (SELECT r.* %4$s %5$s ORDER BY r.%1$I LIMIT %3$s + 1) r) r %7$s',
      place->>'id', coalesce(own, 'NULL::jsonb'), at_most, found_rows,
      CASE WHEN after IS NULL THEN '' ELSE format('AND r.%I > $5 ', place->>'id') END
        || CASE WHEN one IS NULL THEN '' ELSE format('AND r.%I = $6', place->>'id') END,
      CASE WHEN of_lines IS NULL THEN '' ELSE format('|| jsonb_build_object(''lines'', (SELECT jsonb_build_object(''label'', %1$L::text, ''lines'',
            coalesce(jsonb_agg(jsonb_build_object(''fields'', (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'')
              FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n))) ORDER BY l.place) FILTER (WHERE l.place <= %3$s), ''[]''), ''more'', count(*) > %3$s)
          FROM (SELECT l.*, row_number() OVER (ORDER BY %4$s) AS place FROM (SELECT l.* FROM north_star_module.%5$I l
            WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.%6$I = r.%7$I AND l.%8$I IS NULL %9$s ORDER BY %4$s LIMIT %3$s + 1) l) l %10$s))',
          lines->>'label', of_lines, lines_at_most, CASE WHEN lines->>'number' IS NULL THEN '' ELSE format('l.%I, ', lines->>'number') END || format('l.%I', lines->>'id'),
          lines->>'table', lines->>'parent', place->>'id', lines->>'archived',
          CASE WHEN lines->>'company' IS NULL THEN '' ELSE format('AND l.%I = $3', lines->>'company') END, line_links) END, own_links)
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one;
  RETURN answer; END $$;

-- 5. The words an owner signs: outside_door whole, and after the fields of each view its
-- linked records and its lines.
CREATE FUNCTION north_star_internal.outside_said_beside(items jsonb, above text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH parts AS MATERIALIZED (
    SELECT p.value->>'above' AS above, p.value->>'kind' AS kind, string_agg((p.value->>'label') || coalesce(' (' || (SELECT string_agg(o.value->>'label', ', ' ORDER BY o.key)
          FROM jsonb_each(items) o WHERE o.value->>'above' = p.key) || ')', ''), ', ' ORDER BY p.key) AS said
      FROM jsonb_each(items) p WHERE p.value->>'kind' IN ('field','linked') GROUP BY 1, 2)
  SELECT coalesce((SELECT ', from the linked record: ' || p.said FROM parts p WHERE p.above = $2 AND p.kind = 'linked'), '')
      || coalesce((SELECT string_agg(', and the lines of each record, “' || (l.value->>'label') || '”, with ' || coalesce((SELECT p.said FROM parts p WHERE p.above = l.key AND p.kind = 'field'), 'nothing')
            || coalesce(', from the linked record: ' || (SELECT p.said FROM parts p WHERE p.above = l.key AND p.kind = 'linked'), ''), '' ORDER BY l.key)
          FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines'), '')
$$;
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
          || coalesce((SELECT string_agg((f.v->>'label') || coalesce(' (' || (SELECT string_agg(o.v->>'label', ', ' ORDER BY o.key)
              FROM i o WHERE o.v->>'above' = f.key) || ')', ''), ', ' ORDER BY f.key) FROM i f
            WHERE f.v->>'above' = g.key AND f.v->>'kind' = 'field'), 'nothing')
          || north_star_internal.outside_said_beside(d.signed, g.key), '; ' ORDER BY g.key) FROM i g WHERE g.v->>'kind' = 'view'),
      'amountsThatGoOut', coalesce((SELECT string_agg((i.v->>'label') || ' in “' || (d.signed #>> ARRAY[i.v->>'above', 'label']) || '”', ', ' ORDER BY i.key)
          FROM i WHERE i.v->'amount' = 'true'), 'none'),
      'whatTheYesDoesNotCover', 'what people and the company’s own code write, the order of parts, and the company’s name at the head of the page. '
        || 'A change of these is seen at once, without another yes',
      'closedSince', (SELECT max(x.stopped_at) FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience)
        = (t, e, company, d.audience) AND x.opened_at IS NOT NULL),
      'audience', d.audience, 'door', d.door_id, 'release', d.release_id, 'fence', d.fence,
      'items', encode(sha256(convert_to(d.signed::text, 'UTF8')), 'hex'))); END $$;

-- 6. Identity, outside_visitor: beside the terms of a door that waits for its yes, for the
-- person whose door it is. Now also which parts this yes leaves off, for they may
-- not read them now. It stands beside the terms and is no part of them, for it
-- changes with their rights alone; it is told also when the records cannot be
-- counted for a table that somebody holds (`views` null).
CREATE OR REPLACE FUNCTION platform.outside_door_counted(t uuid, e uuid, identity_key bytea, company uuid, door uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.staff_sessions := north_star_internal.staff_decision_session(t, e, identity_key); d platform.outside_doors; stay_off text[]; views jsonb; BEGIN
  SELECT x.* INTO d FROM platform.outside_doors x JOIN platform.active_release_pointers a USING (tenant_id, environment_id, release_id, fence)
    WHERE (x.tenant_id, x.environment_id, x.door_id, x.state, x.audience) = (t, e, door, 'prepared', 'everyone')
      AND (x.company_id, x.holder_principal_id) = (company, s.principal_id)
      AND (t, e) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id());
  IF d.door_id IS NULL OR NOT north_star_internal.outside_word(t, e) OR north_star_internal.outside_holder_lapse(d) IS NOT NULL THEN RETURN NULL; END IF;
  stay_off := north_star_internal.outside_unheld(d, (SELECT coalesce(jsonb_object_agg(i.key, i.value->'asks'), '{}') FROM jsonb_each(d.signed) i WHERE i.value ? 'asks')); BEGIN
    views := north_star_internal.outside_counted(t, e, d.company_id, d.signed,
      north_star_internal.outside_reads(d.signed, platform.document_storage(t, e)));
  EXCEPTION WHEN lock_not_available THEN views := NULL; END;
  -- What stands on a part that stays off is not named again.
  RETURN jsonb_build_object('views', views, 'off', (SELECT coalesce(jsonb_agg((i.value->>'label') || ' in “' || (d.signed #>> ARRAY[i.value->>'above', 'label']) || '”' ORDER BY i.key), '[]')
    FROM jsonb_each(d.signed) i WHERE i.key = ANY (stay_off) AND (i.value->>'above') <> ALL (stay_off))); END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
      AND p.proname IN ('outside_held','outside_unheld','outside_reads_beside','outside_kept','outside_place_beside','outside_said_beside') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
