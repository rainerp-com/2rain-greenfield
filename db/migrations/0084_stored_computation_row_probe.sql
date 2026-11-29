-- X12 fix round 2 (ADR-0094 gaps b and c). The release-activation kernel asks,
-- on its own swap transaction after the live pointer row is locked, whether a
-- module table holds a live row in the trusted tenant environment before it
-- moves the pointer across a changed stored computation. Every caller of the
-- kernel (Customize, rollback, the staff verifier) reaches it this way, and
-- neither swap role reads module tables itself. It answers one boolean, and
-- NULL when no such table exists, so a table a rolled-back release left
-- behind is checked and only a table that is really absent is skipped.
CREATE FUNCTION north_star_internal.module_table_holds_live_rows(
  table_name text, archived_column text
) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
-- An owner that row security would filter errors here rather than answering
-- "no rows", so the probe cannot pass a populated table by undercounting.
SET row_security = off AS $$
DECLARE
  t uuid := nullif(current_setting('north_star.tenant_id', true), '')::uuid;
  e uuid := nullif(current_setting('north_star.environment_id', true), '')::uuid;
  relation oid; archived boolean; held boolean; BEGIN
  IF t IS NULL OR e IS NULL
     OR nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN
    RAISE EXCEPTION 'module.trustedScopeRequired'; END IF;
  IF table_name IS NULL OR archived_column IS NULL
     OR table_name !~ '^[a-z_][a-z0-9_]{0,62}$'
     OR archived_column !~ '^[a-z_][a-z0-9_]{0,62}$' THEN
    RAISE EXCEPTION 'module.invalidTableName'; END IF;
  SELECT relation_row.oid INTO relation
    FROM pg_catalog.pg_class AS relation_row
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation_row.relnamespace
   WHERE namespace.nspname = 'north_star_module'
     AND relation_row.relname = table_name
     AND relation_row.relkind IN ('r', 'p');
  IF relation IS NULL THEN RETURN NULL; END IF;
  archived := EXISTS (
    SELECT FROM pg_catalog.pg_attribute
     WHERE attrelid = relation AND attname = archived_column
       AND attnum > 0 AND NOT attisdropped);
  IF archived THEN
    EXECUTE format(
      'SELECT EXISTS (SELECT FROM north_star_module.%I
         WHERE tenant_id = $1 AND environment_id = $2 AND %I IS NULL)',
      table_name, archived_column) INTO held USING t, e;
  ELSE
    EXECUTE format(
      'SELECT EXISTS (SELECT FROM north_star_module.%I
         WHERE tenant_id = $1 AND environment_id = $2)',
      table_name) INTO held USING t, e;
  END IF;
  RETURN held; END $$;
REVOKE ALL ON FUNCTION north_star_internal.module_table_holds_live_rows(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.module_table_holds_live_rows(text, text)
  TO north_star_runtime, north_star_activation_verifier;
