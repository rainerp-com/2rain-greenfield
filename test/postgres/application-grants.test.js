"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-165 (estimate 20 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const allowlist = 'test/postgres/application-grants.tsv';
async function checkApplicationGrants(client, mode = 'unclaimed') {
    // has_*_privilege accounts for ownership, PUBLIC and inherited memberships.
    // Check SET ROLE targets in their own right too. The bootstrap administrator
    // (OID 10) and PostgreSQL's predefined non-login roles are infrastructure.
    const { rows } = await client.query(`
    WITH roles AS (
      SELECT oid, rolname FROM pg_roles
      WHERE oid <> 10 AND (rolcanlogin OR rolname !~ '^pg_')
    ), tables AS (
      SELECT c.oid, format('%I.%I', n.nspname, c.relname) AS qualified_name
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p', 'f', 'v', 'm')
        AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
    ), privileges AS (
      SELECT privilege_type, privilege_type || suffix AS permission
      FROM aclexplode(acldefault('r', 10))
      CROSS JOIN (VALUES (''), (' WITH GRANT OPTION')) AS options(suffix)
    ), checks AS MATERIALIZED (
      SELECT r.oid AS role_id, r.rolname, t.oid AS relation_id, t.qualified_name,
             p.privilege_type, p.permission,
             has_table_privilege(r.oid, t.oid, p.permission) AS whole_table
      FROM roles r CROSS JOIN tables t CROSS JOIN privileges p
    ), grants AS (
      SELECT rolname, qualified_name, permission, '*' AS columns FROM checks WHERE whole_table
      UNION ALL
      SELECT c.rolname, c.qualified_name, c.permission,
             string_agg(quote_ident(a.attname), ',' ORDER BY a.attname COLLATE "C")
      FROM checks c JOIN pg_attribute a ON a.attrelid = c.relation_id
      WHERE NOT c.whole_table AND NOT a.attisdropped
        AND CASE WHEN c.privilege_type IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                 THEN has_column_privilege(c.role_id, c.relation_id, a.attnum, c.permission)
                 ELSE false END
      GROUP BY c.rolname, c.qualified_name, c.permission
    )
    SELECT format('%I', rolname) || chr(9) || qualified_name || chr(9) ||
           permission || chr(9) || columns AS entry FROM grants ORDER BY entry
  `);
    const allowed = new Set();
    const file = await (0, promises_1.readFile)(allowlist, 'utf8');
    for (const line of file.trimEnd().split('\n').slice(1)) {
        const fields = line.split('\t');
        strict_1.default.ok(fields.length === 5 && fields[4]?.trim(), `Invalid allowlist row: ${line}`);
        const entry = fields.slice(0, 4).join('\t');
        strict_1.default.ok(!allowed.has(entry), `Duplicate allowlist row: ${entry}`);
        allowed.add(entry);
    }
    const modeRows = await (0, promises_1.readFile)('test/postgres/application-grants-by-mode.tsv', 'utf8');
    for (const line of modeRows.trimEnd().split('\n').slice(1)) {
        const [store, action, role, table, privilege, columns, reason] = line.split('\t');
        strict_1.default.ok((store === 'demo' || store === 'pilot') &&
            (action === 'add' || action === 'remove') &&
            reason?.trim() &&
            columns, `Invalid mode allowlist row: ${line}`);
        if (store !== mode)
            continue;
        const entry = [role, table, privilege, columns].join('\t');
        if (action === 'add') {
            strict_1.default.ok(!allowed.has(entry), `Duplicate ${mode} allowlist row: ${entry}`);
            allowed.add(entry);
        }
        else {
            strict_1.default.ok(allowed.delete(entry), `Unknown ${mode} exclusion: ${entry}`);
        }
    }
    const unexpected = rows.filter(({ entry }) => !allowed.delete(entry));
    if (unexpected.length > 0) {
        strict_1.default.fail(`Unexpected application privileges. Use a SECURITY DEFINER function instead:\n${unexpected.map(({ entry }) => entry).join('\n')}`);
    }
    strict_1.default.deepEqual([...allowed], [], 'Remove stale application privilege exceptions');
}
(0, node_test_1.default)('effective application grants match the reviewed allowlist', async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('application-grants', async ({ pool }) => {
        const client = await pool.connect();
        try {
            const migrations = await (0, migrations_js_1.loadMigrations)('db/migrations');
            await (0, migrations_js_1.runMigrations)(client, migrations);
            await checkApplicationGrants(client);
            for (const mode of ['pilot', 'demo']) {
                await t.test(`${mode} grants match after claiming the store`, async () => {
                    await client.query('BEGIN');
                    try {
                        await client.query('SELECT platform.claim_staff_store_mode($1)', [
                            mode,
                        ]);
                        await checkApplicationGrants(client, mode);
                        await client.query('CREATE TABLE platform.mode_grant_probe (enabled boolean)');
                        await client.query('GRANT INSERT ON platform.mode_grant_probe TO north_star_runtime');
                        await strict_1.default.rejects(checkApplicationGrants(client, mode), (error) => error.message
                            .split('\n')
                            .includes([
                            'north_star_runtime',
                            'platform.mode_grant_probe',
                            'INSERT',
                            '*',
                        ].join('\t')));
                    }
                    finally {
                        await client.query('ROLLBACK');
                    }
                });
            }
            await t.test('a temporary migration cannot widen table or inherited column access', async () => {
                const sql = `
          CREATE TABLE platform.grant_probe (enabled boolean, private_value text);
          GRANT INSERT ON platform.grant_probe TO north_star_runtime;
          CREATE ROLE grant_probe_reader NOLOGIN;
          CREATE ROLE grant_probe_login LOGIN INHERIT IN ROLE grant_probe_reader;
          GRANT SELECT (enabled) ON platform.grant_probe TO grant_probe_reader;
        `;
                await (0, migrations_js_1.runMigrations)(client, [
                    ...migrations,
                    {
                        name: 'grant-probe.sql',
                        sql,
                        checksum: (0, node_crypto_1.createHash)('sha256').update(sql).digest('hex'),
                    },
                ]);
                await strict_1.default.rejects(checkApplicationGrants(client), (error) => {
                    strict_1.default.match(error.message, /Use a SECURITY DEFINER function instead/);
                    strict_1.default.match(error.message, /^north_star_runtime\tplatform\.grant_probe\tINSERT\t\*$/m);
                    strict_1.default.match(error.message, /^grant_probe_login\tplatform\.grant_probe\tSELECT\tenabled$/m);
                    return true;
                });
            });
        }
        finally {
            client.release();
        }
    });
});
