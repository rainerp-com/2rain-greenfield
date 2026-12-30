import { readFile } from 'node:fs/promises';

/** One line for each right a login really has, by whatever way it came. */
export const LOGIN_RIGHTS = `
  SELECT 'role ' || r.rolname AS one FROM pg_roles r WHERE r.rolname <> $1 AND pg_has_role($1, r.oid, 'MEMBER')
  UNION ALL SELECT 'power ' || v.p FROM pg_roles r CROSS JOIN LATERAL (VALUES ('super', rolsuper), ('inherit', rolinherit), ('bypassrls', rolbypassrls),
    ('createrole', rolcreaterole), ('createdb', rolcreatedb), ('replication', rolreplication)) v(p, has) WHERE r.rolname = $1 AND v.has
  UNION ALL SELECT 'database ' || p FROM unnest(ARRAY['CREATE','CONNECT','TEMPORARY']) p WHERE has_database_privilege($1, current_database(), p)
  UNION ALL SELECT 'schema ' || n.nspname || ' ' || p FROM pg_namespace n CROSS JOIN unnest(ARRAY['CREATE','USAGE']) p
    WHERE has_schema_privilege($1, n.oid, p)
  UNION ALL SELECT DISTINCT 'relation ' || c.oid::regclass || ' ' || p FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
    WHERE c.relkind IN ('r','p','v','m','f') AND (p <> 'SELECT' OR n.nspname NOT IN ('pg_catalog','information_schema'))
      AND CASE WHEN p IN ('DELETE','TRUNCATE','TRIGGER') THEN has_table_privilege($1, c.oid, p)
        ELSE has_table_privilege($1, c.oid, p) OR has_any_column_privilege($1, c.oid, p) END
  UNION ALL SELECT 'sequence ' || c.oid::regclass || ' ' || p FROM pg_class c CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) p
    WHERE c.relkind = 'S' AND has_sequence_privilege($1, c.oid, p)
  UNION ALL SELECT 'language ' || l.lanname FROM pg_language l WHERE has_language_privilege($1, l.oid, 'USAGE')
  UNION ALL SELECT 'tablespace ' || t.spcname FROM pg_tablespace t WHERE has_tablespace_privilege($1, t.oid, 'CREATE')
  UNION ALL SELECT 'setting ' || a.parname FROM pg_parameter_acl a WHERE has_parameter_privilege($1, a.parname, 'SET, ALTER SYSTEM')
  -- Of PostgreSQL's own, those that can do more than work something out.
  UNION ALL SELECT DISTINCT 'function ' || CASE WHEN n.nspname = 'pg_catalog' THEN p.proname ELSE p.oid::regprocedure::text END
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE has_schema_privilege($1, n.oid, 'USAGE') AND has_function_privilege($1, p.oid, 'EXECUTE') AND (n.nspname <> 'pg_catalog' OR p.provolatile = 'v')
      AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  ORDER BY 1`;

/** The closed list in a file. PostgreSQL's own `binary_upgrade_*` functions
 * come and go with its minor versions: such a line falls out only where this
 * PostgreSQL has no function of that name. Every other line is asked. */
export const rightsListed = async (
  pool: { query: (text: string) => Promise<{ rows: { proname: string }[] }> },
  file: string,
): Promise<string[]> => {
  const { rows } = await pool.query(
    "SELECT DISTINCT proname FROM pg_catalog.pg_proc WHERE pronamespace = 'pg_catalog'::regnamespace AND proname LIKE 'binary\\_upgrade\\_%'",
  );
  const here = new Set(rows.map(({ proname }) => `function ${proname}`));
  return (await readFile(file, 'utf8'))
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .filter(
      (line) => !line.startsWith('function binary_upgrade_') || here.has(line),
    )
    .sort();
};
