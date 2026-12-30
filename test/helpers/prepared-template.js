"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.plainJsonDigest = plainJsonDigest;
exports.migrationsDigest = migrationsDigest;
exports.preparedTemplateKey = preparedTemplateKey;
exports.databaseFingerprint = databaseFingerprint;
exports.preparedTemplates = preparedTemplates;
/**
 * CI-SPEED-1: a prepared template database, made once inside one test
 * process's own PostgreSQL container and cloned per test.
 *
 * Measured on run 50582763592: a test of resource-allocation spent about 36 s
 * opening the composed runtime over the file's one compiled application (the
 * release install) and about 1 s on its own assertions, sixteen times over.
 * The first world over a given compiled application now opens it on a
 * template database; every later world over the byte-identical application
 * is `CREATE DATABASE ... TEMPLATE` of it and opens the runtime there again.
 *
 * What is shared, exactly: the database state after the first open of that
 * compiled application over that container's seeded base, which was itself
 * migrated from this tree's db/migrations in this process. Nothing outlives
 * the container (no image, no cache across commits or files), every test
 * still gets its own database, and a world asked for as a fresh install
 * (`freshInstall`) still runs the real install on the migration-only template.
 *
 * Two checks bind the template to what it claims to be:
 *  - the key is the digest of the compiled application's exact JSON bytes (in
 *    its own key order) and of every migration file's name and bytes, so a
 *    different application or a changed migration never reuses a template;
 *  - the template's content fingerprint (every row of every table, plus the
 *    schema catalog) is taken when it is made, and every clone is
 *    fingerprinted again before a test receives it; a template changed after
 *    it was made is refused (PREPARED_TEMPLATE_REFUSED).
 */
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
/**
 * The digest of a JSON value's exact serialization, or undefined when the
 * value is not plain JSON (a Map, a typed array, a function, undefined,
 * a non-finite number): such a value cannot be keyed safely, so its world is
 * opened the slow, real way. Keys keep their own order: two applications that
 * differ only in key order are different bytes and never share a template.
 */
function plainJsonDigest(value) {
    const hash = (0, node_crypto_1.createHash)('sha256');
    const write = (current) => {
        if (current === null || typeof current === 'boolean') {
            hash.update(JSON.stringify(current));
            return true;
        }
        if (typeof current === 'number') {
            if (!Number.isFinite(current))
                return false;
            hash.update(JSON.stringify(current));
            return true;
        }
        if (typeof current === 'string') {
            hash.update(JSON.stringify(current));
            return true;
        }
        if (Array.isArray(current)) {
            hash.update('[');
            for (let index = 0; index < current.length; index += 1) {
                if (!(index in current))
                    return false;
                if (index)
                    hash.update(',');
                if (!write(current[index]))
                    return false;
            }
            hash.update(']');
            return true;
        }
        if (typeof current === 'object') {
            const prototype = Object.getPrototypeOf(current);
            if (prototype !== Object.prototype && prototype !== null)
                return false;
            if (Object.getOwnPropertySymbols(current).length)
                return false;
            hash.update('{');
            let first = true;
            for (const [key, entry] of Object.entries(current)) {
                if (!first)
                    hash.update(',');
                first = false;
                hash.update(JSON.stringify(key));
                hash.update(':');
                if (!write(entry))
                    return false;
            }
            hash.update('}');
            return true;
        }
        return false;
    };
    return write(value) ? hash.digest('hex') : undefined;
}
/** The digest of every migration file's name and bytes, in name order. */
function migrationsDigest(directory = 'db/migrations') {
    const hash = (0, node_crypto_1.createHash)('sha256');
    for (const name of (0, node_fs_1.readdirSync)(directory).sort()) {
        hash.update(`${name}\0`);
        hash.update((0, node_fs_1.readFileSync)((0, node_path_1.join)(directory, name)));
        hash.update('\0');
    }
    return hash.digest('hex');
}
/** The template key: the application's bytes and the migrations' bytes. */
function preparedTemplateKey(applicationDigest, migrations) {
    return (0, node_crypto_1.createHash)('sha256')
        .update(`prepared-template/1\0${applicationDigest}\0${migrations}`)
        .digest('hex');
}
/**
 * The content fingerprint of the database a pool is connected to: every row
 * of every ordinary table and populated materialized view outside the system
 * schemas (each one's rows digested in a sorted order, so the physical order
 * a copy keeps does not matter), and the catalog of relations (with their
 * row security flags and options), view definitions, sequence positions,
 * schemas, enum and domain types, columns (with their grants), constraints,
 * indexes, functions, triggers and row policies (CI-SPEED-2, review L1);
 * relation owners, each policy's permissive flag, rules and event triggers
 * (BATCH-248, review L3).
 */
async function databaseFingerprint(pool) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const catalog = await client.query(`
      SELECT md5(string_agg(entry, E'\\n' ORDER BY entry)) AS digest FROM (
        SELECT 'rel ' || n.nspname || '.' || c.relname || ' ' || c.relkind::text
               || ' ' || coalesce(array_to_string(c.relacl, ','), '')
               || ' rls ' || c.relrowsecurity || ' ' || c.relforcerowsecurity
               || ' ' || coalesce(array_to_string(c.reloptions, ','), '')
               || ' owner ' || pg_get_userbyid(c.relowner) AS entry
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
           AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'
        UNION ALL
        SELECT 'view ' || n.nspname || '.' || c.relname || ' ' || pg_get_viewdef(c.oid)
          FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind IN ('v', 'm')
           AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        UNION ALL
        SELECT 'seq ' || schemaname || '.' || sequencename || ' '
               || coalesce(last_value::text, 'unused') || ' ' || start_value
               || ' ' || increment_by || ' ' || min_value || ' ' || max_value
               || ' ' || cycle
          FROM pg_sequences
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
        UNION ALL
        SELECT 'nsp ' || nspname || ' ' || coalesce(array_to_string(nspacl, ','), '')
          FROM pg_namespace
         WHERE nspname NOT IN ('pg_catalog', 'information_schema')
           AND nspname NOT LIKE 'pg_toast%' AND nspname NOT LIKE 'pg_temp%'
        UNION ALL
        SELECT 'typ ' || n.nspname || '.' || t.typname || ' ' || t.typtype::text
               || ' ' || coalesce((SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
                                     FROM pg_enum e WHERE e.enumtypid = t.oid), '')
               || ' ' || coalesce(format_type(t.typbasetype, t.typtypmod), '')
          FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
         WHERE t.typtype IN ('e', 'd')
           AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        UNION ALL
        SELECT 'col ' || n.nspname || '.' || c.relname || '.' || a.attname || ' '
               || format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull
               || ' ' || coalesce(pg_get_expr(d.adbin, d.adrelid), '')
               || ' ' || coalesce(array_to_string(a.attacl, ','), '')
          FROM pg_attribute a
          JOIN pg_class c ON c.oid = a.attrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace
          LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE a.attnum > 0 AND NOT a.attisdropped
           AND n.nspname NOT IN ('pg_catalog', 'information_schema')
           AND n.nspname NOT LIKE 'pg_toast%'
        UNION ALL
        SELECT 'con ' || n.nspname || '.' || c.conname || ' ' || pg_get_constraintdef(c.oid)
          FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
         WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        UNION ALL
        SELECT 'idx ' || schemaname || '.' || indexname || ' ' || indexdef
          FROM pg_indexes
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
        UNION ALL
        SELECT 'fun ' || n.nspname || '.' || p.proname || ' ' || md5(pg_get_functiondef(p.oid))
               || ' ' || coalesce(array_to_string(p.proacl, ','), '')
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND p.prokind IN ('f', 'p')
        UNION ALL
        SELECT 'trg ' || t.tgrelid::regclass::text || '.' || t.tgname || ' ' || pg_get_triggerdef(t.oid)
               || ' ' || t.tgenabled::text
          FROM pg_trigger t WHERE NOT t.tgisinternal
        UNION ALL
        SELECT 'pol ' || schemaname || '.' || tablename || '.' || policyname || ' '
               || coalesce(qual, '') || ' ' || coalesce(with_check, '') || ' '
               || array_to_string(roles, ',') || ' ' || cmd || ' ' || permissive
          FROM pg_policies
        UNION ALL
        SELECT 'rule ' || schemaname || '.' || tablename || '.' || rulename || ' ' || definition
          FROM pg_rules
         WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
        UNION ALL
        SELECT 'evt ' || evtname || ' ' || evtevent || ' ' || evtfoid::regprocedure::text
               || ' ' || evtenabled::text || ' ' || coalesce(array_to_string(evttags, ','), '')
               || ' owner ' || pg_get_userbyid(evtowner)
          FROM pg_event_trigger
      ) entries`);
        const tables = await client.query(`
      SELECT format('%I.%I', n.nspname, c.relname) AS name
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE (c.relkind IN ('r', 'p') OR (c.relkind = 'm' AND c.relispopulated))
         AND NOT c.relispartition
         AND n.nspname NOT IN ('pg_catalog', 'information_schema')
         AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp%'
       ORDER BY 1`);
        const hash = (0, node_crypto_1.createHash)('sha256').update(catalog.rows[0]?.digest ?? '');
        for (const { name } of tables.rows) {
            const rows = await client.query(`SELECT count(*)::text AS n,
                md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))) AS digest
           FROM ${name} t`);
            hash.update(`\0${name} ${rows.rows[0].n} ${rows.rows[0].digest ?? ''}`);
        }
        await client.query('COMMIT');
        return hash.digest('hex');
    }
    catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
    }
    finally {
        client.release();
    }
}
/**
 * The prepared templates of one container. `prepare(databaseName)` makes the
 * template's content (it receives a fresh database cloned from `base`);
 * `fingerprintOf(databaseName)` fingerprints a database of the same cluster.
 * `clone(key, ...)` returns a fresh database cloned from the key's template,
 * fingerprinted and compared with the template's recorded fingerprint first.
 */
function preparedTemplates(options) {
    const made = new Map();
    const template = (key, prepare) => {
        let pending = made.get(key);
        if (!pending) {
            pending = (async () => {
                const databaseName = `prepared_${key.slice(0, 16)}`;
                await options.admin.query(`CREATE DATABASE ${databaseName} TEMPLATE ${options.base}`);
                await prepare(databaseName);
                const fingerprint = await options.fingerprintOf(databaseName);
                // A template takes no connections, so nothing writes it after this.
                await options.admin.query(`ALTER DATABASE ${databaseName} WITH ALLOW_CONNECTIONS false IS_TEMPLATE true`);
                return { databaseName, key, fingerprint };
            })();
            made.set(key, pending);
        }
        return pending;
    };
    return {
        template,
        async clone(key, databaseName, prepare) {
            const prepared = await template(key, prepare);
            await options.admin.query(`CREATE DATABASE ${databaseName} TEMPLATE ${prepared.databaseName}`);
            const fingerprint = await options.fingerprintOf(databaseName);
            if (fingerprint !== prepared.fingerprint) {
                await options.admin.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
                throw new Error(`PREPARED_TEMPLATE_REFUSED: ${prepared.databaseName} no longer matches the fingerprint it was made with (${prepared.fingerprint.slice(0, 12)}, now ${fingerprint.slice(0, 12)}); no world is cloned from a changed template`);
            }
            return prepared;
        },
    };
}
