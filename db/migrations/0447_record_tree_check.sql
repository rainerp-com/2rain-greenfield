-- RECORD-TREE-1: whether records that are there already fit a tree a company now makes of their links. The switch to the
-- new release asks it on its own transaction, after the live pointer is locked, so no write of the old release is half
-- done or lands unseen. As with 0086, no login of the switch reads module tables: it is given the tables and columns of
-- the release, and answers one word: 'two' (a record has two places in one tree), 'deep' (more levels than there may be),
-- 'loop' (a record stands inside itself), or NULL. It names no record and counts none.
-- `types`: [{"table": .., "id": .., "company": .. or null, "links": [{"column": .., "to": place in this list, "within": ..}]}]
-- `within`: both sides belong to a company, which is then the same. A record of one company may stand in one all share.
CREATE FUNCTION north_star_internal.record_tree_fault(types jsonb, levels integer) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
-- An owner that row security would filter errors here rather than answering "no fault".
SET row_security = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  one jsonb; link jsonb; k integer; filled text; tops text := ''; steps text := ''; total bigint := 0; placed bigint;
  two boolean; deepest integer; reached bigint; BEGIN
  IF t IS NULL OR e IS NULL OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  IF jsonb_typeof(types) IS DISTINCT FROM 'array' OR jsonb_array_length(types) = 0 OR levels IS NULL OR levels < 1 THEN
    RAISE EXCEPTION 'module.invalidRecordTree'; END IF;
  FOR one, k IN SELECT value, ordinality - 1 FROM jsonb_array_elements(types) WITH ORDINALITY LOOP
    SELECT string_agg(format('c.%I', l->>'column'), ', ') INTO filled FROM jsonb_array_elements(one->'links') l;
    IF filled IS NOT NULL THEN
      EXECUTE format('SELECT count(*), coalesce(bool_or(num_nonnulls(%s) > 1), false) FROM north_star_module.%I c
         WHERE c.tenant_id = $1 AND c.environment_id = $2 AND num_nonnulls(%1$s) > 0', filled, one->>'table')
        INTO placed, two USING t, e;
      IF two THEN RETURN 'two'; END IF;
      total := total + placed; END IF;
    tops := tops || CASE tops WHEN '' THEN '' ELSE ' UNION ALL ' END || format(
      'SELECT %s::int AS t, c.%I AS id, %s AS company FROM north_star_module.%I c WHERE c.tenant_id = $1 AND c.environment_id = $2%s',
      k, one->>'id', CASE WHEN one->>'company' IS NULL THEN 'NULL::uuid' ELSE format('c.%I', one->>'company') END,
      one->>'table', CASE WHEN filled IS NULL THEN '' ELSE format(' AND num_nonnulls(%s) = 0', filled) END);
    FOR link IN SELECT value FROM jsonb_array_elements(one->'links') LOOP
      steps := steps || CASE steps WHEN '' THEN '' ELSE ' UNION ALL ' END || format(
        'SELECT %s::int AS t, c.%I AS id, %s AS company FROM north_star_module.%I c WHERE w.t = %s AND c.%I = w.id AND c.tenant_id = $1 AND c.environment_id = $2%s',
        k, one->>'id', CASE WHEN one->>'company' IS NULL THEN 'NULL::uuid' ELSE format('c.%I', one->>'company') END,
        one->>'table', (link->>'to')::int, link->>'column',
        CASE WHEN (link->>'within')::boolean THEN format(' AND c.%I = w.company', one->>'company') ELSE '' END); END LOOP; END LOOP;
  IF steps = '' THEN RAISE EXCEPTION 'module.invalidRecordTree'; END IF;
  -- Each record has one place at most, so whoever is not met on the way down from the tops stands inside itself, or
  -- under one that does.
  EXECUTE format('WITH RECURSIVE w(t, id, company, d) AS (
      SELECT s.t, s.id, s.company, 0 FROM (%s) s
      UNION ALL SELECT n.t, n.id, n.company, w.d + 1 FROM w CROSS JOIN LATERAL (%s) n WHERE w.d < $3)
    SELECT max(d), count(*) FILTER (WHERE d > 0) FROM w', tops, steps)
    INTO deepest, reached USING t, e, levels;
  IF deepest >= levels THEN RETURN 'deep'; END IF;
  IF reached < total THEN RETURN 'loop'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_tree_fault(jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.record_tree_fault(jsonb, integer)
  TO north_star_runtime, north_star_activation_verifier;
