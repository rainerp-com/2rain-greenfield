-- OUTSIDE-1, more of the pages (docs/design-notes/OUTSIDE-1-SITE.md, sections 2,
-- 3 and 16, C3), and what the read of outside_site asked for. Nothing here opens
-- anything: the login has no password, no address is written, and what goes out
-- is still only what `outside_out` (outside_door) says.

-- 1. What an owner signs names the words of a text that a form offers as a
-- choice, as it names the choices of a choice: they go out as well.
CREATE FUNCTION north_star_internal.outside_offered(items jsonb, item text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(' (' || (SELECT string_agg(o.value->>'label', ', ' ORDER BY o.key) FROM jsonb_each(items) o WHERE o.value->>'above' = item) || ')',
    ' (' || (SELECT string_agg(w.value, ', ' ORDER BY w.key) FROM jsonb_each_text(items #> ARRAY[item, 'words']) w) || ')', '')
$$;
-- outside_customer whole, but for that.
CREATE OR REPLACE FUNCTION north_star_internal.outside_said_beside(items jsonb, above text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH parts AS MATERIALIZED (
    SELECT p.value->>'above' AS above, p.value->>'kind' AS kind, string_agg((p.value->>'label') || north_star_internal.outside_offered(items, p.key), ', ' ORDER BY p.key) AS said
      FROM jsonb_each(items) p WHERE p.value->>'kind' IN ('field','linked') GROUP BY 1, 2)
  SELECT coalesce((SELECT ', from the linked record: ' || p.said FROM parts p WHERE p.above = $2 AND p.kind = 'linked'), '')
      || coalesce((SELECT string_agg(', and the lines of each record, “' || (l.value->>'label') || '”, with ' || coalesce((SELECT p.said FROM parts p WHERE p.above = l.key AND p.kind = 'field'), 'nothing')
            || coalesce(', from the linked record: ' || (SELECT p.said FROM parts p WHERE p.above = l.key AND p.kind = 'linked'), ''), '' ORDER BY l.key)
          FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines'), '')
      || CASE WHEN NOT items->$2 ? 'ofLink' THEN '' ELSE '. Each customer sees only the records whose link “' || (items #>> ARRAY[$2, 'whose']) || '” names them'
        || coalesce((SELECT CASE WHEN NOT l.value ? 'theirs' THEN ', with their lines'
            WHEN l.value->'theirs' = '[]' THEN '. No list says which customer a line names, so no line is shown, and the customer reads that there are more lines'
            ELSE ', with their lines. A line that names another customer is left out, and the customer reads that there are more lines' END
          FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines'), '')
        || CASE WHEN EXISTS (SELECT FROM jsonb_each(items) l WHERE l.value->>'above' = $2 AND l.value->>'kind' = 'lines' AND l.value ? 'theirs')
            AND EXISTS (SELECT FROM jsonb_each(items) f WHERE f.value->>'above' = $2 AND f.value ? 'total')
          THEN '. The total also counts lines that this customer does not see' ELSE '' END
        || CASE WHEN EXISTS (SELECT FROM parts p WHERE p.kind = 'linked' AND (p.above = $2 OR items #>> ARRAY[p.above, 'above'] = $2))
          THEN '. Of a linked record that names a customer, or is one, these fields go only to that same customer; one of a kind that names no customer goes along as it is. Else it reads “not available”' ELSE '' END END
      -- By the kind of the field; of a line and through a link too.
      || coalesce((SELECT string_agg('. “' || (a.value->>'label') || '” is an address. '
              || CASE WHEN items->$2 ? 'ofLink' THEN 'The customer can read it' ELSE 'Everybody who opens the page can read it' END, '' ORDER BY a.key)
          FROM jsonb_each(items) a WHERE a.value ? 'isAddress' AND $2 IN (a.value->>'above', items #>> ARRAY[a.value->>'above', 'above'])), '')
$$;
-- outside_pictures whole, but for that and for what no yes covers.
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
              || CASE WHEN f.v->>'kind' = 'picture' THEN ' (the picture, as a small copy without place and device)' ELSE '' END || north_star_internal.outside_offered(d.signed, f.key), ', ' ORDER BY f.key) FROM i f
            WHERE f.v->>'above' = g.key AND f.v->>'kind' IN ('field','picture')), 'nothing')
          || north_star_internal.outside_said_beside(d.signed, g.key), '; ' ORDER BY g.key)
          -- It needs no yes of its own (outside_read).
          || CASE WHEN EXISTS (SELECT FROM i WHERE i.v->>'kind' = 'linked') THEN '. A linked record is shown there also when it is not on the site itself' ELSE '' END
        FROM i g WHERE g.v->>'kind' = 'view'),
      'amountsThatGoOut', coalesce((SELECT string_agg((i.v->>'label') || ' in “' || (d.signed #>> ARRAY[i.v->>'above', 'label']) || '”', ', ' ORDER BY i.key)
          FROM i WHERE i.v->'amount' = 'true'), 'none'),
      'whatTheYesDoesNotCover', 'what people and the company’s own code write, '
        || CASE WHEN EXISTS (SELECT FROM i WHERE i.v->>'kind' = 'picture') THEN 'which picture stands on a record, ' ELSE '' END || 'the order of parts, by which of the shown fields people order, narrow or search them, and the company’s name at the head of the page. '
        || 'A change of these is seen at once, without another yes',
      'closedSince', (SELECT max(x.stopped_at) FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience)
        = (t, e, company, d.audience) AND x.opened_at IS NOT NULL),
      'audience', d.audience, 'door', d.door_id, 'release', d.release_id, 'fence', d.fence,
      'items', encode(sha256(convert_to(d.signed::text, 'UTF8')), 'hex'))); END $$;

-- 2. Whether a site is there: outside_site whole, and it asks the door again
-- before it answers, as every other question of a visitor does. Pages that are
-- open and were written anew in between are there again in a moment.
CREATE OR REPLACE FUNCTION north_star_internal.outside_site_now(host text, restore_number uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE s platform.outside_sites; d platform.outside_doors; x platform.outside_plans; dark text; goes jsonb; first text; name text; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT o.* INTO s FROM platform.outside_sites o WHERE o.host = $1 AND north_star_internal.outside_host_apart(o.host)
    AND EXISTS (SELECT FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id, r.restore_generation) = (o.tenant_id, o.environment_id, $2));
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', s.tenant_id::text, true), set_config('north_star.environment_id', s.environment_id::text, true);
  SELECT * INTO d FROM north_star_internal.outside_door_at($1);
  dark := north_star_internal.outside_dark(d);
  IF dark IS NULL THEN
    goes := north_star_internal.outside_out(d);
    SELECT * INTO x FROM platform.outside_plans o WHERE (o.tenant_id, o.environment_id, o.door_id) = (d.tenant_id, d.environment_id, d.door_id);
    SELECT g.key INTO first FROM jsonb_each(x.pages) g WHERE goes ? (g.value->>'item')
      ORDER BY (g.value->>'first')::boolean DESC, (g.value->>'at')::integer, g.key LIMIT 1; END IF;
  IF first IS NULL THEN RETURN jsonb_build_object('state', CASE WHEN dark = 'checking' THEN 'shortly' ELSE 'none' END, 'language', s.language); END IF; BEGIN
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id, environment_id, record_id) = ($1, $2, $3)', x.company->>'name', x.company->>'table')
      INTO name USING d.tenant_id, d.environment_id, d.company_id;
  -- The words of an error can hold a value; its number cannot.
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors o WHERE o.door_id = d.door_id;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans o
      WHERE (o.tenant_id, o.environment_id, o.door_id, o.pages) = (d.tenant_id, d.environment_id, d.door_id, x.pages)) THEN
    RETURN jsonb_build_object('state', CASE WHEN coalesce(north_star_internal.outside_dark(d), 'checking') = 'checking' THEN 'shortly' ELSE 'none' END, 'language', s.language); END IF;
  RETURN jsonb_build_object('state', 'open', 'language', s.language, 'door', d.door_id, 'name', name, 'look', x.look, 'first', first); END $$;

-- 3. Looking further. By which of its shown fields a view is ordered, by which
-- it can be narrowed and whether its texts can be searched stands in the plan,
-- by item, after outside_plan_says by its name. The order of the records is
-- `sorted`: `order` is the place of each part among the fields. No yes covers
-- it, as with the order of the parts: it only ever works on what goes out.
CREATE FUNCTION north_star_internal.outside_plan_seeks() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.reads = '{}' THEN RETURN NEW; END IF;
  SELECT coalesce(jsonb_object_agg(v.key, v.value || coalesce((SELECT jsonb_strip_nulls(jsonb_build_object(
          'sorted', CASE WHEN i ? 'orderBy' THEN jsonb_build_object('item', v.key || ' field ' || (i->>'orderBy'), 'down', i->'down') END,
          'narrow', (SELECT jsonb_agg(v.key || ' field ' || n) FROM jsonb_array_elements_text(i->'narrowBy') n), 'search', i->'search'))
        FROM (SELECT n.note->d.audience->v.key AS i) one), '{}')), '{}') INTO NEW.reads
    FROM jsonb_each(NEW.reads) v, platform.outside_notes n JOIN platform.outside_doors d USING (tenant_id, environment_id)
   WHERE (n.tenant_id, n.environment_id, n.fence, n.release_id, d.door_id) = (NEW.tenant_id, NEW.environment_id, NEW.fence, NEW.release_id, NEW.door_id);
  RETURN NEW; END $$;
CREATE TRIGGER outside_plan_seeks BEFORE INSERT OR UPDATE ON platform.outside_plans
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_plan_seeks();

-- Whether people may search it: it shows a text of its own.
CREATE FUNCTION north_star_internal.outside_searchable(place jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(place->'search' = 'true', false) AND EXISTS (SELECT FROM jsonb_array_elements(place->'fields') f WHERE f->>'kind' = 'textFieldType' AND f->>'column' IS NOT NULL)
$$;
-- By which fields a view can be narrowed now, each by its name, with the words
-- that go out by what they are kept; a yes or a no has none.
CREATE FUNCTION north_star_internal.outside_narrows(place jsonb) RETURNS TABLE (at bigint, name text, label text, kept_in text, kind text, words jsonb)
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.at, x.label || CASE WHEN x.twin > 1 THEN format(' (%s)', x.twin) ELSE '' END, x.label, x.kept_in, x.kind, x.words
    FROM (SELECT f.ordinality AS at, f.value->>'label' AS label, f.value->>'column' AS kept_in, f.value->>'kind' AS kind,
          CASE f.value->>'kind' WHEN 'enumFieldType' THEN f.value->'choices'
            WHEN 'textFieldType' THEN place #> ARRAY['says', f.value->>'item', 'words'] END AS words,
          row_number() OVER (PARTITION BY f.value->>'label' ORDER BY f.ordinality) AS twin
        FROM jsonb_array_elements(place->'fields') WITH ORDINALITY f WHERE place->'narrow' ? (f.value->>'item') AND f.value->>'column' IS NOT NULL) x
   WHERE x.kind = 'booleanFieldType' OR x.words <> '{}'
$$;
-- As a page is told it: never by what a word is kept.
CREATE FUNCTION north_star_internal.outside_told_narrows(place jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*) = 0 THEN '{}' ELSE jsonb_build_object('narrow', jsonb_agg(jsonb_build_object('name', n.name, 'label', n.label)
      || CASE WHEN n.kind = 'booleanFieldType' THEN '{}' ELSE jsonb_build_object('words', (SELECT jsonb_agg(w.word ORDER BY w.word COLLATE "C")
        FROM (SELECT DISTINCT value AS word FROM jsonb_each_text(n.words)) w)) END ORDER BY n.at)) END
    FROM north_star_internal.outside_narrows(place) n
$$;
-- What somebody asks of a view, for its reader: at most five words out of eighty
-- letters, and by which column what they chose is known. A word that nobody
-- signed finds nothing; a name that the view does not have is not looked at.
CREATE FUNCTION north_star_internal.outside_asked(place jsonb, asked jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('words', to_jsonb(ARRAY(SELECT lower(w) FROM regexp_split_to_table(left(asked->>'search', 80), '\s+') WITH ORDINALITY x(w, n)
        WHERE w <> '' AND north_star_internal.outside_searchable(place) ORDER BY n LIMIT 5)),
      'by', (SELECT coalesce(jsonb_agg(jsonb_build_object('column', n.kept_in) || CASE WHEN n.kind = 'booleanFieldType' AND a.value IN ('yes','no') THEN jsonb_build_object('is', a.value = 'yes')
          ELSE jsonb_build_object('text', n.kind = 'textFieldType', 'values', to_jsonb(ARRAY(SELECT w.key FROM jsonb_each_text(n.words) w WHERE w.value = a.value))) END ORDER BY n.at), '[]')
        FROM north_star_internal.outside_narrows(place) n JOIN jsonb_each_text(CASE jsonb_typeof(asked->'by') WHEN 'object' THEN asked->'by' ELSE '{}' END) a ON a.key = n.name))
$$;

-- 4. The one statement that reads record tables: outside_site whole. New in it
-- are `asked`, the order of the view, the condition for what was asked, and that
-- "on from a record" means on from its place of now.
DROP FUNCTION north_star_internal.outside_read(uuid, uuid, uuid, jsonb, uuid, uuid, boolean, uuid);
CREATE FUNCTION north_star_internal.outside_read(t uuid, e uuid, company uuid, place jsonb, after uuid, one uuid, counting boolean, whose uuid DEFAULT NULL, asked jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on SET "TimeZone" = 'UTC' SET "DateStyle" = 'ISO, YMD' AS $$
DECLARE at_most constant integer := 24; lines_at_most constant integer := 100; found_rows text;
  like_id constant text := '^([0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*)$';
  by_value text; texts text; further text; in_order text; changed boolean := false;
  own text; own_links text; of_lines text; line_links text; line_company text; line_fits text; lines jsonb := CASE WHEN one IS NOT NULL THEN nullif(place->'lines', 'null') END; answer jsonb; BEGIN
  -- Never every record there is; and none without a customer where the view is
  -- for customers, nor for a customer where it says nothing of whose they are.
  IF t IS NULL OR e IS NULL OR company IS NULL OR (place->>'only' IS NULL AND place->>'state' IS NULL AND place->'customer' IS NULL)
    OR (place->'customer' IS NULL) <> (whose IS NULL) THEN RETURN NULL; END IF;
  found_rows := format('FROM north_star_module.%I r WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.%I IS NULL', place->>'table', place->>'archived')
    || CASE WHEN place->>'company' IS NULL THEN '' ELSE format(' AND r.%I = $3', place->>'company') END
    || CASE WHEN place->>'only' IS NULL THEN '' ELSE format(' AND r.%I IS TRUE', place->>'only') END
    || CASE WHEN place->>'state' IS NULL THEN '' ELSE format(' AND r.%I = ANY($4)', place->>'state') END
    || CASE WHEN place->'customer' IS NULL THEN '' ELSE format(' AND r.%I = $7', place #>> '{customer,by}') END;
  IF counting THEN
    EXECUTE 'SELECT to_jsonb(count(*)) ' || found_rows INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one, whose;
    RETURN answer; END IF;
  -- How somebody looks further, by values that go out alone: `said` is null for
  -- one that is left out below, by the same conditions, so it stands with the
  -- empty ones at the end and is not found.
  WITH compared AS (SELECT f.ordinality AS at, f.value->>'item' AS item, f.value->>'kind' AS kind, CASE
      WHEN f.value->>'column' IS NULL OR f.value->>'unitColumn' = '' OR s.s->>'local' = '' THEN NULL
      WHEN f.value->>'kind' IN ('quantityFieldType','moneyFieldType') AND f.value->>'unit' IS NULL AND f.value->>'unitColumn' IS NULL THEN NULL
      WHEN f.value->>'unitColumn' IS NOT NULL THEN format('CASE WHEN r.%I::text ~ ''^[A-Z]{3}$'' THEN r.%I END', f.value->>'unitColumn', f.value->>'column')
      WHEN f.value->>'kind' = 'textFieldType' THEN format('CASE WHEN r.%1$I::text !~ %2$L THEN %3$s END', f.value->>'column', like_id,
        CASE WHEN s.s ? 'words' THEN format('%L::jsonb->>(r.%I::text)', s.s->'words', f.value->>'column') ELSE format('r.%I::text', f.value->>'column') END)
      WHEN f.value->>'kind' = 'dateTimeFieldType' AND s.s ? 'day' THEN format('r.%I::date', f.value->>'column')
      WHEN f.value->>'kind' = 'dateTimeFieldType' AND s.s ? 'local' THEN format('CASE WHEN r.%I IS NOT NULL THEN r.%I END', f.value->>'column', s.s->>'local')
      WHEN f.value->>'kind' IN ('integerFieldType','exactDecimalFieldType','moneyFieldType','quantityFieldType','dateFieldType','timeFieldType','dateTimeFieldType')
        THEN format('r.%I', f.value->>'column') END AS said
      FROM jsonb_array_elements(place->'fields') WITH ORDINALITY f CROSS JOIN LATERAL (SELECT place #> ARRAY['says', f.value->>'item'] AS s) s)
  SELECT (SELECT c.said FROM compared c WHERE c.item = place #>> '{sorted,item}'),
      (SELECT string_agg(c.said, ', ' ORDER BY c.at) FROM compared c WHERE c.kind = 'textFieldType' AND c.said IS NOT NULL) INTO by_value, texts;
  in_order := CASE WHEN by_value IS NULL THEN '' ELSE 'r.outside_by' || CASE WHEN place #> '{sorted,down}' = 'true' THEN ' DESC' ELSE '' END || ' NULLS LAST, ' END
    || format('r.%I', place->>'id');
  -- What was asked, as outside_asked resolved it: words that each must be found,
  -- and what a field is kept by where it reads as was chosen.
  further := CASE WHEN jsonb_array_length(asked->'words') > 0 THEN format(' AND (SELECT bool_and(strpos(lower(concat_ws(E''\n'', %s)), w) > 0) FROM unnest($8) w)', texts) ELSE '' END
    || coalesce((SELECT string_agg(CASE WHEN b ? 'is' THEN format(' AND r.%I IS %s', b->>'column', CASE WHEN b->'is' = 'true' THEN 'TRUE' ELSE 'FALSE' END)
        ELSE format(' AND r.%1$I::text = ANY(%2$L::text[]) AND r.%1$I::text !~ %3$L', b->>'column', ARRAY(SELECT jsonb_array_elements_text(b->'values')), CASE WHEN b->'text' = 'true' THEN like_id ELSE '^$' END) END, '')
      FROM jsonb_array_elements(asked->'by') b), '');
  -- On from a record means on from its place of now. One that is not shown any
  -- more has none: it begins again, and the answer says so.
  IF after IS NOT NULL THEN
    EXECUTE format('SELECT NOT EXISTS (SELECT %s AND r.%I = $5)', found_rows, place->>'id')
      INTO changed USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one, whose;
    IF changed THEN after := NULL; END IF; END IF;
  IF after IS NOT NULL THEN
    further := further || CASE WHEN by_value IS NULL THEN format(' AND r.%I > $5', place->>'id')
      ELSE format(' AND CASE WHEN %4$s IS NULL THEN %1$s IS NULL AND r.%2$I > $5 ELSE %1$s IS NULL OR %1$s %3$s %4$s OR %1$s = %4$s AND r.%2$I > $5 END',
        by_value, place->>'id', CASE WHEN place #> '{sorted,down}' = 'true' THEN '<' ELSE '>' END, format('(SELECT %s %s AND r.%I = $5)', by_value, found_rows, place->>'id')) END; END IF;
  -- A choice nobody signed, a kind of field nobody named here and an amount
  -- whose currency the record does not say in plain letters are left out, and
  -- so is a text offered as a choice whose words nobody signed: what it is
  -- called and its kind stand there without a value, so that no other value
  -- moves into its place. An empty field says that it is empty. `s`: what else
  -- must be known to say it (outside_says). A linked record that may not
  -- be shown says one thing, whatever the reason, and so does a link that names
  -- none: `x` is not there then.
  WITH parts AS (
    SELECT false AS line, coalesce((place->'order'->>(f.value->>'item'))::bigint, f.ordinality) AS at, f.value AS f
      FROM jsonb_array_elements((place->'fields') || coalesce(place->'linked', '[]')) WITH ORDINALITY f
    UNION ALL SELECT true, f.ordinality, f.value FROM jsonb_array_elements(lines->'fields') WITH ORDINALITY f
  ), placed AS (
    SELECT p.line, p.at, p.f, p.f #>> '{link,by}' AS x, coalesce(p.f #>> '{link,by}', CASE WHEN p.line THEN 'l' ELSE 'r' END) AS t,
        CASE WHEN p.line AND NOT coalesce((p.f->>'unitAbove')::boolean, false) THEN 'l' ELSE 'r' END AS u,
        coalesce(place #> ARRAY['says', p.f->>'item'], '{}') AS s,
        jsonb_strip_nulls(jsonb_build_object('label', p.f->'label', 'unit', p.f->'unit', 'kind',
          CASE WHEN place #> ARRAY['says', p.f->>'item'] ? 'day' THEN 'date' ELSE regexp_replace(p.f->>'kind', 'FieldType$', '') END)) AS said
      FROM parts p
  ), written AS (
    SELECT w.line, w.at, w.f, w.x, CASE
      WHEN w.f->>'column' IS NULL THEN format('%L::jsonb', w.said)
      WHEN w.f->>'unitColumn' = '' THEN format('CASE WHEN %3$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' ELSE %2$L::jsonb END', w.f->>'column', w.said, w.t)
      WHEN w.f->>'unitColumn' IS NOT NULL THEN format('CASE WHEN %5$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %4$I.%3$I::text ~ ''^[A-Z]{3}$''
          THEN %2$L::jsonb || jsonb_build_object(''value'', %5$I.%1$I::text, ''unit'', %4$I.%3$I::text) ELSE %2$L::jsonb END', w.f->>'column', w.said, w.f->>'unitColumn', w.u, w.t)
      WHEN w.f->>'kind' = 'enumFieldType' THEN format('CASE WHEN %4$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' WHEN %3$L::jsonb ? %4$I.%1$I::text
          THEN %2$L::jsonb || jsonb_build_object(''value'', %3$L::jsonb->%4$I.%1$I::text) ELSE %2$L::jsonb END', w.f->>'column', w.said, w.f->'choices', w.t)
      -- A quantity whose unit has no name is no known quantity, and a text that
      -- is nothing but an ID of a record or of a design tells no name.
      WHEN w.f->>'kind' = 'quantityFieldType' AND w.f->>'unit' IS NULL
        THEN format('CASE WHEN %3$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}'' ELSE %2$L::jsonb END', w.f->>'column', w.said, w.t)
      WHEN w.f->>'kind' = 'textFieldType' AND w.s ? 'words' THEN format('CASE WHEN %4$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}''
          WHEN %3$L::jsonb ? %4$I.%1$I::text AND %4$I.%1$I::text !~ %5$L THEN %2$L::jsonb || jsonb_build_object(''value'', %3$L::jsonb->%4$I.%1$I::text) ELSE %2$L::jsonb END',
        w.f->>'column', w.said, w.s->'words', w.t, like_id)
      WHEN w.f->>'kind' = 'textFieldType' THEN format('CASE WHEN %4$I.%1$I IS NULL OR %4$I.%1$I::text !~ %3$L THEN %2$L::jsonb || jsonb_build_object(''value'', %4$I.%1$I::text) ELSE %2$L::jsonb END',
        w.f->>'column', w.said, like_id, w.t)
      -- A day that a form keeps as midnight is that day. A date with a time that
      -- a company made says the hour of the place where it was entered; one that
      -- does not know it is left out. Any other is its moment alone.
      WHEN w.f->>'kind' = 'dateTimeFieldType' AND w.s ? 'day' THEN format('%2$L::jsonb || jsonb_build_object(''value'', to_char(%3$I.%1$I, ''YYYY-MM-DD''))', w.f->>'column', w.said, w.t)
      WHEN w.f->>'kind' = 'dateTimeFieldType' AND w.s->>'local' = '' THEN format('%L::jsonb', w.said)
      WHEN w.f->>'kind' = 'dateTimeFieldType' AND w.s ? 'local' THEN format('CASE WHEN %3$I.%1$I IS NULL THEN %2$L::jsonb || ''{"value":null}''
          WHEN %3$I.%4$I IS NOT NULL THEN %2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I, ''local'', to_char(%3$I.%4$I, ''YYYY-MM-DD"T"HH24:MI:SS'')) ELSE %2$L::jsonb END',
        w.f->>'column', w.said, w.t, w.s->>'local')
      WHEN w.f->>'kind' IN ('booleanFieldType','dateTimeFieldType') THEN format('%2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I)', w.f->>'column', w.said, w.t)
      WHEN w.f->>'kind' IN ('integerFieldType','exactDecimalFieldType','moneyFieldType','dateFieldType','timeFieldType','quantityFieldType')
        THEN format('%2$L::jsonb || jsonb_build_object(''value'', %3$I.%1$I::text)', w.f->>'column', w.said, w.t)
      ELSE format('%L::jsonb', w.said) END AS value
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
        || CASE WHEN o.link->>'company' IS NULL THEN '' ELSE format(' AND %I.%I = $3', o.link->>'by', o.link->>'company') END
        -- One that is a customer must be this one. One that names customers: each
        -- link that is filled names this one, and one is filled.
        || CASE WHEN o.link->'whose' IS NULL THEN '' WHEN o.link->>'whose' = 'itself' THEN format(' AND %I.%I = $7', o.link->>'by', o.link->>'id')
          ELSE coalesce((SELECT string_agg(format(' AND coalesce(%I.%I = $7, true)', o.link->>'by', n), '')
              || format(' AND num_nonnulls(%s) > 0', string_agg(format('%I.%I', o.link->>'by', n), ', '))
            FROM jsonb_array_elements_text(o.link->'whose') n), ' AND false') END, '') AS tables
      FROM (SELECT DISTINCT w.line, w.f->'link' AS link FROM written w WHERE w.x IS NOT NULL AND w.value IS NOT NULL) o GROUP BY o.line)
  SELECT (SELECT v.said FROM values_ v WHERE NOT v.line), (SELECT j.tables FROM joined j WHERE NOT j.line),
         (SELECT v.said FROM values_ v WHERE v.line), (SELECT j.tables FROM joined j WHERE j.line)
    INTO own, own_links, of_lines, line_links;
  line_company := CASE WHEN lines->>'company' IS NULL THEN '' ELSE format('AND l.%I = $3', lines->>'company') END;
  -- Of a kind of lines that can name customers: each link is empty, for the
  -- record says whose it is, or names this one.
  IF lines ? 'whose' THEN
    SELECT coalesce(string_agg(format('(l.%1$I IS NULL OR l.%1$I = $7)', n), ' AND '), 'false') INTO line_fits FROM jsonb_array_elements_text(lines->'whose') n; END IF;
  EXECUTE format('SELECT jsonb_build_object(''records'', coalesce(jsonb_agg(jsonb_build_object(''id'', r.%1$I, ''fields'',
        (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'') FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n))) %6$s
        ORDER BY r.place) FILTER (WHERE r.place <= %3$s), ''[]''), ''more'', count(*) > %3$s)
      FROM (SELECT r.*, row_number() OVER (ORDER BY %8$s) AS place FROM (SELECT r.*, %9$s AS outside_by %4$s %5$s ORDER BY %10$s LIMIT %3$s + 1) r) r %7$s',
      place->>'id', coalesce(own, 'NULL::jsonb'), at_most, found_rows,
      further || CASE WHEN one IS NULL THEN '' ELSE format(' AND r.%I = $6', place->>'id') END,
      CASE WHEN of_lines IS NULL THEN '' ELSE format('|| jsonb_build_object(''lines'', (SELECT jsonb_build_object(''label'', %1$L::text, ''lines'',
            coalesce(jsonb_agg(jsonb_build_object(''fields'', (SELECT coalesce(jsonb_agg(v ORDER BY n) FILTER (WHERE v IS NOT NULL), ''[]'')
              FROM unnest(ARRAY[%2$s]::jsonb[]) WITH ORDINALITY x(v, n))) ORDER BY l.place) FILTER (WHERE l.place <= %3$s), ''[]''), ''more'', count(*) > %3$s%11$s)
          FROM (SELECT l.*, row_number() OVER (ORDER BY %4$s) AS place FROM (SELECT l.* FROM north_star_module.%5$I l
            WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.%6$I = r.%7$I AND l.%8$I IS NULL %9$s ORDER BY %4$s LIMIT %3$s + 1) l) l %10$s))',
          lines->>'label', of_lines, lines_at_most, CASE WHEN lines->>'number' IS NULL THEN '' ELSE format('l.%I, ', lines->>'number') END || format('l.%I', lines->>'id'),
          lines->>'table', lines->>'parent', place->>'id', lines->>'archived',
          line_company || coalesce(' AND ' || line_fits, ''), line_links,
          CASE WHEN line_fits IS NULL THEN '' ELSE format(' OR EXISTS (SELECT FROM north_star_module.%1$I l WHERE l.tenant_id = $1 AND l.environment_id = $2
              AND l.%2$I = r.%3$I AND l.%4$I IS NULL %5$s AND (%6$s) IS NOT TRUE)', lines->>'table', lines->>'parent', place->>'id', lines->>'archived',
            line_company, line_fits) END) END, own_links,
      in_order, coalesce(by_value, 'NULL::integer'), CASE WHEN by_value IS NULL THEN in_order ELSE replace(in_order, 'r.outside_by', 'outside_by') END)
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one, whose, ARRAY(SELECT jsonb_array_elements_text(asked->'words'));
  RETURN answer || CASE WHEN changed THEN '{"changed":true}'::jsonb ELSE '{}' END; END $$;
ALTER FUNCTION north_star_internal.outside_read(uuid, uuid, uuid, jsonb, uuid, uuid, boolean, uuid, jsonb) OWNER TO north_star_outside_reader;

-- 5. outside_customer whole, and hands on what was asked.
DROP FUNCTION north_star_internal.outside_window(uuid, text, uuid, uuid, text, bytea);
CREATE FUNCTION north_star_internal.outside_window(door uuid, view text, after uuid, one uuid, for_audience text DEFAULT 'everyone', session bytea DEFAULT NULL, asked jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; goes jsonb; kept jsonb; place jsonb; answer jsonb; whose uuid; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door AND x.audience = for_audience;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  SELECT x.reads INTO kept FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  IF for_audience <> 'everyone' THEN
    whose := north_star_internal.outside_customer(session, d, kept #> ARRAY['view ' || view, 'customer']);
    IF whose IS NULL THEN RETURN NULL; END IF; END IF;
  goes := north_star_internal.outside_out(d);
  place := north_star_internal.outside_place(goes, kept, 'view ' || view);
  IF place IS NULL THEN RETURN NULL; END IF; BEGIN
    answer := north_star_internal.outside_read(d.tenant_id, d.environment_id, d.company_id, place, after, one, false, whose, north_star_internal.outside_asked(place, asked));
    answer := north_star_internal.outside_picture_marks(d.tenant_id, d.environment_id, d.company_id, place, answer);
  -- The words of an error can hold a value; its number cannot.
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'outside.failed %', SQLSTATE; END;
  SELECT * INTO d FROM platform.outside_doors x WHERE x.door_id = door;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans x
      WHERE (x.tenant_id, x.environment_id, x.door_id, x.reads) = (d.tenant_id, d.environment_id, d.door_id, kept))
    OR (for_audience <> 'everyone' AND north_star_internal.outside_customer(session, d, place->'customer') IS DISTINCT FROM whose) THEN RETURN NULL; END IF;
  RETURN answer; END $$;
-- The visitor's question for a page of records, with what they ask of it. It
-- takes the place of the one without; no other function is given to a login.
DROP FUNCTION platform.outside_records(uuid, text, uuid);
CREATE FUNCTION platform.outside_records(door uuid, view text, after uuid, asked jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_window(door, view, after, NULL, 'everyone', NULL, asked)
$$;
-- outside_site whole, and tells of each view by what it can be narrowed and
-- whether it can be searched.
CREATE OR REPLACE FUNCTION north_star_internal.outside_page_now(host text, address text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; x platform.outside_plans; goes jsonb; page jsonb; parts jsonb; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'outside.requiresReadCommitted'; END IF;
  SELECT * INTO d FROM north_star_internal.outside_door_at($1);
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.tenant_id', d.tenant_id::text, true), set_config('north_star.environment_id', d.environment_id::text, true);
  goes := north_star_internal.outside_out(d);
  SELECT * INTO x FROM platform.outside_plans o WHERE (o.tenant_id, o.environment_id, o.door_id) = (d.tenant_id, d.environment_id, d.door_id);
  page := x.pages->$2;
  IF page IS NULL OR goes IS NULL OR NOT goes ? (page->>'item') THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(t.told ORDER BY p.ordinality) FILTER (WHERE t.told IS NOT NULL), '[]') INTO parts
    FROM jsonb_array_elements(page->'parts') WITH ORDINALITY p CROSS JOIN LATERAL (SELECT CASE
      WHEN NOT goes ? (p.value->>'item') THEN NULL
      WHEN p.value->>'kind' = 'words' THEN jsonb_build_object('kind', 'words', 'text', p.value->'says')
      WHEN p.value->>'kind' = 'records' THEN (SELECT jsonb_build_object('kind', 'records', 'view', substr(p.value->>'opens', length('view ') + 1),
          'as', p.value->'as', 'title', p.value->'says', 'alone', coalesce(jsonb_typeof(v->'lines') = 'object', false))
            || north_star_internal.outside_told_narrows(v) || CASE WHEN north_star_internal.outside_searchable(v) THEN '{"search":true}'::jsonb ELSE '{}' END
        FROM north_star_internal.outside_place(goes, x.reads, p.value->>'opens') v WHERE v IS NOT NULL)
      WHEN p.value->>'kind' = 'button' AND NOT p.value ? 'through' THEN (SELECT jsonb_build_object('kind', 'page', 'title', p.value->'says', 'address', g.key)
        FROM jsonb_each(x.pages) g WHERE g.value->'item' = p.value->'opens' AND goes ? (g.value->>'item')) END AS told) t;
  SELECT * INTO d FROM platform.outside_doors o WHERE o.door_id = d.door_id;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans o
      WHERE (o.tenant_id, o.environment_id, o.door_id, o.pages, o.reads) = (d.tenant_id, d.environment_id, d.door_id, x.pages, x.reads)) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('door', d.door_id, 'title', page->'title', 'parts', parts); END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
        AND p.proname IN ('outside_offered','outside_plan_seeks','outside_searchable','outside_narrows',
          'outside_told_narrows','outside_asked','outside_read','outside_window')
      OR p.pronamespace = 'platform'::regnamespace AND p.proname = 'outside_records' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.outside_records(uuid, text, uuid, jsonb) TO north_star_visitor;
