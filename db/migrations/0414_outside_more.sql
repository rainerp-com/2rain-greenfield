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
-- outside_pictures whole, but for that.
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
        || CASE WHEN EXISTS (SELECT FROM i WHERE i.v->>'kind' = 'picture') THEN 'which picture stands on a record, ' ELSE '' END || 'the order of parts, and the company’s name at the head of the page. '
        || 'A change of these is seen at once, without another yes',
      'closedSince', (SELECT max(x.stopped_at) FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience)
        = (t, e, company, d.audience) AND x.opened_at IS NOT NULL),
      'audience', d.audience, 'door', d.door_id, 'release', d.release_id, 'fence', d.fence,
      'items', encode(sha256(convert_to(d.signed::text, 'UTF8')), 'hex'))); END $$;

-- 2. Whether a site is there: outside_site whole, and it asks the door again
-- before it answers, as every other question of a visitor does.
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
    RETURN jsonb_build_object('state', CASE WHEN north_star_internal.outside_dark(d) = 'checking' THEN 'shortly' ELSE 'none' END, 'language', s.language); END IF;
  RETURN jsonb_build_object('state', 'open', 'language', s.language, 'door', d.door_id, 'name', name, 'look', x.look, 'first', first); END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'north_star_internal'::regnamespace
        AND p.proname IN ('outside_offered') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
