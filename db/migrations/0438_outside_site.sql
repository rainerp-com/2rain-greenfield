-- OUTSIDE-1, the pages (docs/design-notes/OUTSIDE-1-SITE.md, sections 2 and 16,
-- C1): which company a web address belongs to, and two functions more for the
-- visitor's login, which give it the pages of an open door; and what the reader
-- must know to say a value as people read it. Nothing here opens anything: the
-- login has no password, no address is written, and what goes out is still only
-- what `outside_out` (outside_door) says.

-- 1. One host for each company's site; two companies never share one, for they
-- would share what a browser keeps for it. Only the installer's command writes it.
CREATE TABLE platform.outside_sites (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  host text NOT NULL UNIQUE CHECK (length(host) <= 253 AND host ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$'),
  -- Of the platform's own words there; the company writes its own.
  language text NOT NULL CHECK (language ~ '^[a-z]{2}$'),
  written_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, company_id),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
ALTER TABLE platform.outside_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_sites FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.outside_sites FROM PUBLIC;

-- A passkey belongs to a domain and to every host below it, so a page there
-- could ask for one: no site stands on such a host, whoever wrote it down and
-- whichever came first.
CREATE FUNCTION north_star_internal.outside_host_apart(host text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT NOT EXISTS (SELECT FROM (SELECT p.rp_id FROM platform.staff_relying_parties p UNION ALL SELECT r.rp_id FROM platform.contact_realms r) k
    WHERE $1 = lower(k.rp_id) OR right($1, length(k.rp_id) + 1) = '.' || lower(k.rp_id))
$$;

-- 2. The pages stand in the plan of a door, made with it from the worker's note:
-- by address, each part with its item and its place. A page is never drawn from
-- a design, and the look is that of the release the plan is of.
ALTER TABLE platform.outside_plans ADD COLUMN pages jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(pages) = 'object'),
  ADD COLUMN look jsonb CHECK (jsonb_typeof(look) = 'object');
CREATE FUNCTION north_star_internal.outside_pages(items jsonb, shown jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(g.value->>'address', jsonb_build_object('item', g.key, 'title', g.value->'label',
      'first', g.value ? 'first', 'at', g.value #> '{stands,0}', 'parts',
      (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', p.key, 'kind', p.value->'kind', 'says', p.value->'label', 'as', p.value->'as',
            'opens', p.value->'opens', 'through', p.value->'through')) ORDER BY s.at::integer, p.key), '[]')
        FROM jsonb_each(items) p CROSS JOIN LATERAL jsonb_array_elements_text(p.value->'stands') s(at)
       WHERE p.value->>'above' = g.key AND shown ? p.key))), '{}')
    FROM jsonb_each(items) g WHERE g.value->>'kind' = 'page' AND shown ? g.key
$$;
-- By view and by item, what else its reader must know: that a date with a time
-- is kept as a day alone, in which column stands the hour of the place where it
-- was entered (none found: nothing is said), and the words of a text that a
-- form offers as a choice.
CREATE FUNCTION north_star_internal.outside_says(items jsonb, storage jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_object_agg(one.view, one.says), '{}') FROM (
    SELECT coalesce(up.value->>'above', up.key) AS view, jsonb_object_agg(i.key, jsonb_strip_nulls(jsonb_build_object('day', i.value->'day', 'words', i.value->'words'))
        || CASE WHEN NOT i.value ? 'local' THEN '{}' ELSE jsonb_build_object('local', coalesce((SELECT c->>'physicalName'
          FROM jsonb_array_elements(storage->'entities') x, jsonb_array_elements(x->'columns') c
         WHERE x->>'entityId' = CASE i.value->>'kind' WHEN 'linked' THEN i.value->>'entityId' ELSE up.value->>'entityId' END
           AND x->>'lifecycle' = 'active' AND c->>'canonicalFieldId' = i.value->>'local'), '')) END) AS says
      FROM jsonb_each(items) i JOIN jsonb_each(items) up ON up.key = i.value->>'above'
     WHERE i.value->>'kind' IN ('field','linked') AND i.value ?| ARRAY['day','local','words'] GROUP BY 1) one
$$;
-- After outside_plan_reads, by its name: beside the places of a view what its
-- values need.
CREATE FUNCTION north_star_internal.outside_plan_says() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE noted jsonb; items jsonb; says jsonb; BEGIN
  NEW.pages := '{}'; NEW.look := NULL;
  IF NEW.shown = '{}' THEN RETURN NEW; END IF;
  SELECT n.note, n.note->d.audience INTO noted, items FROM platform.outside_notes n JOIN platform.outside_doors d USING (tenant_id, environment_id)
    WHERE (n.tenant_id, n.environment_id, n.fence, n.release_id, d.door_id)
      = (NEW.tenant_id, NEW.environment_id, NEW.fence, NEW.release_id, NEW.door_id);
  IF items IS NULL THEN RETURN NEW; END IF;
  NEW.pages := north_star_internal.outside_pages(items, NEW.shown);
  NEW.look := noted->'look';
  says := north_star_internal.outside_says(items, CASE WHEN EXISTS (SELECT FROM jsonb_each(items) i WHERE i.value ? 'local')
    THEN platform.document_storage(NEW.tenant_id, NEW.environment_id) END);
  SELECT coalesce(jsonb_object_agg(v.key, v.value || jsonb_build_object('says', coalesce(says->v.key, '{}'))), '{}') INTO NEW.reads FROM jsonb_each(NEW.reads) v;
  RETURN NEW; END $$;
CREATE TRIGGER outside_plan_says BEFORE INSERT OR UPDATE ON platform.outside_plans
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_plan_says();
-- outside_door whole, and where the company's name stands: it is read when
-- somebody looks, for no yes covers it.
CREATE OR REPLACE FUNCTION north_star_internal.outside_company(storage jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN count(*) = 1 THEN min(jsonb_build_object('table', x->>'physicalTableName', 'name', x #>> '{legalEntityMaster,fieldColumns,name}',
      'status', x #>> '{legalEntityMaster,fieldColumns,status}', 'live', x #>> '{legalEntityMaster,activeStatusValue}')::text)::jsonb END
    FROM jsonb_array_elements(storage->'entities') x WHERE x ? 'legalEntityMaster'
$$;
-- The terms an owner signs say as well that no yes covers the look.
CREATE FUNCTION north_star_internal.outside_decision_words(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid)
RETURNS jsonb LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT terms || jsonb_build_object('whatTheYesDoesNotCover', replace(terms->>'whatTheYesDoesNotCover', 'the order of parts,', 'the order of parts, the look,'))
    FROM north_star_internal.outside_decision_terms(t, e, p, company, kind, answer, target) terms
$$;
UPDATE platform.staff_decision_kinds SET terms_reader = 'outside_decision_words' WHERE kind = 'openOutside';

-- 3. What a visitor may ask of the pages. Neither function is told a tenant or a
-- company: the host says it, and nothing else does. The live door for everyone
-- of that company; none where the host is nobody's or stands under a passkey.
CREATE FUNCTION north_star_internal.outside_door_at(host text) RETURNS SETOF platform.outside_doors
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.* FROM platform.outside_sites s JOIN platform.outside_doors d USING (tenant_id, environment_id, company_id)
   WHERE s.host = $1 AND north_star_internal.outside_host_apart(s.host) AND (d.audience, d.state) = ('everyone', 'live')
$$;
-- Whether this site is there: null for a host nobody has, and for whoever does
-- not know the restore number of today. `shortly`: a new design waits to be
-- checked; `none`: closed, and nothing is said of why or of whose it is.
CREATE FUNCTION north_star_internal.outside_site_now(host text, restore_number uuid) RETURNS jsonb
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
  RETURN jsonb_build_object('state', 'open', 'language', s.language, 'door', d.door_id, 'name', name, 'look', x.look, 'first', first); END $$;
CREATE FUNCTION platform.outside_site(host text, restore_number uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_site_now(host, restore_number)
$$;
-- One page by its address: its title and the parts of it that go out now, in
-- their order. By the three steps of `outside_window`: door, holder and plan are
-- asked, the parts are put together, and all is asked again. A button to a page
-- for customers is not told, for those have no address yet; `alone`: a record of
-- this view has lines, and so a page of its own. One answer for every reason
-- why there is no such page: none.
CREATE FUNCTION north_star_internal.outside_page_now(host text, address text) RETURNS jsonb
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
        FROM north_star_internal.outside_place(goes, x.reads, p.value->>'opens') v WHERE v IS NOT NULL)
      WHEN p.value->>'kind' = 'button' AND NOT p.value ? 'through' THEN (SELECT jsonb_build_object('kind', 'page', 'title', p.value->'says', 'address', g.key)
        FROM jsonb_each(x.pages) g WHERE g.value->'item' = p.value->'opens' AND goes ? (g.value->>'item')) END AS told) t;
  SELECT * INTO d FROM platform.outside_doors o WHERE o.door_id = d.door_id;
  IF north_star_internal.outside_out(d) IS DISTINCT FROM goes OR NOT EXISTS (SELECT FROM platform.outside_plans o
      WHERE (o.tenant_id, o.environment_id, o.door_id, o.pages, o.reads) = (d.tenant_id, d.environment_id, d.door_id, x.pages, x.reads)) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('door', d.door_id, 'title', page->'title', 'parts', parts); END $$;
CREATE FUNCTION platform.outside_page(host text, address text) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET north_star.tenant_id = '' SET north_star.environment_id = '' AS $$
  SELECT north_star_internal.outside_page_now(host, address)
$$;

-- 4. The one statement that reads record tables: outside_customer whole, but for
-- how a value is said and that one which is left out keeps its place.
CREATE OR REPLACE FUNCTION north_star_internal.outside_read(t uuid, e uuid, company uuid, place jsonb, after uuid, one uuid, counting boolean, whose uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET row_security = on SET "TimeZone" = 'UTC' SET "DateStyle" = 'ISO, YMD' AS $$
DECLARE at_most constant integer := 24; lines_at_most constant integer := 100; found_rows text;
  like_id constant text := '^([0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*)$';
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
        ORDER BY r.%1$I) FILTER (WHERE r.place <= %3$s), ''[]''), ''more'', count(*) > %3$s)
      FROM (SELECT r.*, row_number() OVER (ORDER BY r.%1$I) AS place FROM (SELECT r.* %4$s %5$s ORDER BY r.%1$I LIMIT %3$s + 1) r) r %7$s',
      place->>'id', coalesce(own, 'NULL::jsonb'), at_most, found_rows,
      CASE WHEN after IS NULL THEN '' ELSE format('AND r.%I > $5 ', place->>'id') END
        || CASE WHEN one IS NULL THEN '' ELSE format('AND r.%I = $6', place->>'id') END,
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
            line_company, line_fits) END) END, own_links)
    INTO answer USING t, e, company, ARRAY(SELECT jsonb_array_elements_text(place->'stages')), after, one, whose;
  RETURN answer; END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
        AND p.proname IN ('outside_host_apart','outside_pages','outside_says','outside_plan_says','outside_decision_words','outside_door_at','outside_site_now','outside_page_now')
      OR p.pronamespace = 'platform'::regnamespace AND p.proname IN ('outside_site','outside_page') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.outside_site(text, uuid), platform.outside_page(text, text) TO north_star_visitor;
