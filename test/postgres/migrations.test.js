"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-190 (estimate 47 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const migration_list_js_1 = require("../helpers/migration-list.js");
const checkedInMigrations = (0, node_path_1.resolve)('db/migrations');
const checkedInSnapshot = (0, node_path_1.resolve)('db/schema.snapshot.json');
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
(0, node_test_1.default)('empty, concurrent, and previously migrated databases converge', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('migration-convergence', async ({ connection, pool }) => {
        const migrations = await (0, migrations_js_1.loadMigrations)(checkedInMigrations);
        const left = await pool.connect();
        const right = await pool.connect();
        try {
            const results = await Promise.all([
                (0, migrations_js_1.runMigrations)(left, migrations),
                (0, migrations_js_1.runMigrations)(right, migrations),
            ]);
            strict_1.default.equal(results.reduce((count, result) => count + result.applied.length, 0), migrations.length);
            strict_1.default.deepEqual(results.map((result) => result.verified), [
                migrations.map(({ name }) => name),
                migrations.map(({ name }) => name),
            ]);
            const repeated = await (0, migrations_js_1.runMigrations)(left, migrations);
            strict_1.default.deepEqual(repeated.applied, []);
            await (0, migrations_js_1.assertSchemaMatchesSnapshot)(left, checkedInSnapshot);
            const history = await left.query('SELECT count(*) FROM north_star_internal.schema_migrations');
            strict_1.default.equal(history.rows[0]?.count, String(migrations.length));
            const cli = await execFileAsync('node', ['--import', 'tsx', 'packages/postgres-provider/src/migrate.ts'], {
                cwd: process.cwd(),
                encoding: 'utf8',
                env: {
                    ...process.env,
                    DATABASE_URL: `postgresql://postgres@127.0.0.1:${String(connection.port)}/postgres`,
                },
            });
            strict_1.default.match(cli.stdout, new RegExp(`migrations: PASS \\(0 applied, ${String(migrations.length)} verified\\)`));
        }
        finally {
            left.release();
            right.release();
        }
    });
});
(0, node_test_1.default)('every application SECURITY DEFINER puts pg_temp last', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('definer-search-paths', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(checkedInMigrations));
            const definers = await client.query(`
        SELECT p.oid::regprocedure::text AS signature,
               (SELECT option_value FROM pg_options_to_table(p.proconfig)
                 WHERE option_name = 'search_path') AS path
          FROM pg_proc AS p JOIN pg_namespace AS ns ON ns.oid = p.pronamespace
         WHERE p.prosecdef AND ns.nspname !~ '^pg_' AND ns.nspname <> 'information_schema'`);
            strict_1.default.ok(definers.rows.length > 0);
            for (const { signature, path } of definers.rows) {
                const schemas = path?.split(',').map((name) => name.trim()) ?? [];
                strict_1.default.equal(schemas.at(-1), 'pg_temp', signature);
                strict_1.default.ok(!schemas.slice(0, -1).includes('pg_temp'), signature);
            }
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.default)('archive uniqueness migration replaces both legacy indexes without renaming them', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('archive-unique-index-migration', async ({ pool }) => {
        const client = await pool.connect();
        try {
            const tableName = `nsm_t_${'a'.repeat(52)}`;
            const semanticIndexName = `nsm_k_${'b'.repeat(52)}`;
            const caseInsensitiveIndexName = `nsm_i_${'c'.repeat(52)}`;
            const foldedColumnName = `nsm_c_${'d'.repeat(52)}`;
            const unrelatedIndexName = 'permanently_reserved_code';
            const migrations = await (0, migrations_js_1.loadMigrations)(checkedInMigrations);
            const replacementIndex = migrations.findIndex((migration) => migration.name === '0014_archive_excluding_module_uniqueness.sql');
            const replacement = migrations[replacementIndex];
            strict_1.default.equal(replacement?.name, '0014_archive_excluding_module_uniqueness.sql');
            await (0, migrations_js_1.runMigrations)(client, migrations.slice(0, replacementIndex));
            await client.query(`
          CREATE TABLE north_star_module.${tableName} (
            tenant_id uuid NOT NULL,
            environment_id uuid NOT NULL,
            record_id uuid NOT NULL,
            archived_at timestamptz,
            code text NOT NULL,
            ${foldedColumnName} text GENERATED ALWAYS AS (lower(code)) STORED,
            PRIMARY KEY (tenant_id, environment_id, record_id)
          );
          CREATE UNIQUE INDEX ${semanticIndexName}
            ON north_star_module.${tableName}
            (tenant_id, environment_id, ${foldedColumnName});
          CREATE UNIQUE INDEX ${caseInsensitiveIndexName}
            ON north_star_module.${tableName}
            (tenant_id, environment_id, ${foldedColumnName});
          CREATE UNIQUE INDEX ${unrelatedIndexName}
            ON north_star_module.${tableName}
            (tenant_id, environment_id, code);
          ALTER TABLE north_star_module.${tableName}
            OWNER TO north_star_module_materializer;
        `);
            const before = await client.query(`SELECT index_relation.relname AS name,
                  pg_get_expr(index_record.indpred, index_record.indrelid, true) AS predicate
             FROM pg_index AS index_record
             JOIN pg_class AS index_relation
               ON index_relation.oid = index_record.indexrelid
             JOIN pg_class AS table_relation
               ON table_relation.oid = index_record.indrelid
             JOIN pg_namespace AS namespace
               ON namespace.oid = table_relation.relnamespace
            WHERE namespace.nspname = 'north_star_module'
              AND table_relation.relname = $1
              AND NOT index_record.indisprimary
            ORDER BY index_relation.relname`, [tableName]);
            strict_1.default.deepEqual(before.rows, [
                { name: caseInsensitiveIndexName, predicate: null },
                { name: semanticIndexName, predicate: null },
                { name: unrelatedIndexName, predicate: null },
            ]);
            await strict_1.default.rejects((0, migrations_js_1.runMigrations)(client, migrations.slice(0, replacementIndex + 1)), /is not a generated managed business-key index/);
            const afterRefusal = await client.query(`SELECT index_relation.relname AS name,
                  pg_get_expr(index_record.indpred, index_record.indrelid, true) AS predicate
             FROM pg_index AS index_record
             JOIN pg_class AS index_relation
               ON index_relation.oid = index_record.indexrelid
             JOIN pg_class AS table_relation
               ON table_relation.oid = index_record.indrelid
             JOIN pg_namespace AS namespace
               ON namespace.oid = table_relation.relnamespace
            WHERE namespace.nspname = 'north_star_module'
              AND table_relation.relname = $1
              AND NOT index_record.indisprimary
            ORDER BY index_relation.relname`, [tableName]);
            strict_1.default.deepEqual(afterRefusal.rows, before.rows);
            await client.query(`DROP INDEX north_star_module.${unrelatedIndexName}`);
            const upgraded = await (0, migrations_js_1.runMigrations)(client, migrations.slice(0, replacementIndex + 1));
            strict_1.default.deepEqual(upgraded.applied, [replacement.name]);
            const after = await client.query(`SELECT index_relation.relname AS name,
                  pg_get_userbyid(index_relation.relowner) AS owner,
                  pg_get_expr(index_record.indpred, index_record.indrelid, true) AS predicate
             FROM pg_index AS index_record
             JOIN pg_class AS index_relation
               ON index_relation.oid = index_record.indexrelid
             JOIN pg_class AS table_relation
               ON table_relation.oid = index_record.indrelid
             JOIN pg_namespace AS namespace
               ON namespace.oid = table_relation.relnamespace
            WHERE namespace.nspname = 'north_star_module'
              AND table_relation.relname = $1
              AND NOT index_record.indisprimary
            ORDER BY index_relation.relname`, [tableName]);
            strict_1.default.deepEqual(after.rows, [
                {
                    name: caseInsensitiveIndexName,
                    owner: 'north_star_module_materializer',
                    predicate: 'archived_at IS NULL',
                },
                {
                    name: semanticIndexName,
                    owner: 'north_star_module_materializer',
                    predicate: 'archived_at IS NULL',
                },
            ]);
            const scope = [
                '10000000-0000-4000-8000-000000000001',
                '10000000-0000-4000-8000-000000000002',
            ];
            await client.query(`INSERT INTO north_star_module.${tableName}
             (tenant_id, environment_id, record_id, archived_at, code)
           VALUES ($1,$2,$3,clock_timestamp(),'WH-A'),
                  ($1,$2,$4,clock_timestamp(),'wh-a'),
                  ($1,$2,$5,NULL,'WH-A')`, [
                ...scope,
                '10000000-0000-4000-8000-000000000003',
                '10000000-0000-4000-8000-000000000004',
                '10000000-0000-4000-8000-000000000005',
            ]);
            await strict_1.default.rejects(client.query(`INSERT INTO north_star_module.${tableName}
               (tenant_id, environment_id, record_id, code)
             VALUES ($1,$2,$3,'wh-a')`, [...scope, '10000000-0000-4000-8000-000000000006']), (error) => error instanceof Error &&
                error.code === '23505');
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.default)('inventory migration owns exactly two platform relations and no managed-module DDL', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('inventory-base-unit-upgrade', async ({ pool }) => {
        const client = await pool.connect();
        try {
            const migrations = await (0, migrations_js_1.loadMigrations)(checkedInMigrations);
            strict_1.default.equal(migrations.at(-1)?.name, (0, migration_list_js_1.expectedMigrationNames)().at(-1));
            const inventoryMigrationIndex = migrations.findIndex((migration) => migration.name === '0015_inventory_storage_foundation.sql');
            strict_1.default.notEqual(inventoryMigrationIndex, -1);
            const inventoryMigration = migrations[inventoryMigrationIndex];
            strict_1.default.equal(inventoryMigration?.name, '0015_inventory_storage_foundation.sql');
            strict_1.default.doesNotMatch(inventoryMigration.sql, /(?:CREATE|ALTER|DROP|TRUNCATE)\s+(?:TABLE\s+)?north_star_module\./iu);
            await (0, migrations_js_1.runMigrations)(client, migrations.slice(0, inventoryMigrationIndex));
            const applied = await (0, migrations_js_1.runMigrations)(client, migrations.slice(0, inventoryMigrationIndex + 1));
            strict_1.default.deepEqual(applied.applied, [inventoryMigration.name]);
            const relations = await client.query(`SELECT relation.relname AS name
             FROM pg_class AS relation
             JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
            WHERE namespace.nspname = 'platform'
              AND relation.relkind IN ('r', 'p')
              AND relation.relname LIKE 'inventory_%'
            ORDER BY relation.relname`);
            strict_1.default.deepEqual(relations.rows, [
                { name: 'inventory_posting_configurations' },
                { name: 'inventory_tenant_calendars' },
            ]);
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.default)('edited and missing applied migrations fail deterministically', async () => {
    await withMigrationDirectory(async (directory) => {
        const original = 'CREATE SCHEMA fixture;\n';
        const path = (0, node_path_1.join)(directory, '0001_fixture.sql');
        await (0, promises_1.writeFile)(path, original);
        await (0, postgres_js_1.withEphemeralPostgres)('migration-history-drift', async ({ pool }) => {
            const client = await pool.connect();
            try {
                await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(directory));
                await (0, promises_1.writeFile)(path, `${original}-- edited after apply\n`);
                await strict_1.default.rejects((0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(directory)), (error) => error instanceof migrations_js_1.MigrationDriftError &&
                    /differs from its checked-in file/.test(error.message));
                await (0, promises_1.unlink)(path);
                await strict_1.default.rejects((0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(directory)), (error) => error instanceof migrations_js_1.MigrationDriftError &&
                    /no checked-in file exists/.test(error.message));
            }
            finally {
                client.release();
            }
        });
    });
});
(0, node_test_1.default)('gapped and self-transactional migration streams are rejected', async () => {
    await withMigrationDirectory(async (directory) => {
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0002_gap.sql'), 'SELECT 1;\n');
        await strict_1.default.rejects((0, migrations_js_1.loadMigrations)(directory), (error) => error instanceof migrations_js_1.MigrationDriftError &&
            /must be contiguous/.test(error.message));
    });
    await withMigrationDirectory(async (directory) => {
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0001_transaction.sql'), 'BEGIN;\nSELECT 1;\nCOMMIT;\n');
        await strict_1.default.rejects((0, migrations_js_1.loadMigrations)(directory), (error) => error instanceof migrations_js_1.MigrationDriftError &&
            /runner owns the transaction/.test(error.message));
    });
    await withMigrationDirectory(async (directory) => {
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0001_end_alias.sql'), 'SELECT 1;\nEND;\n');
        await strict_1.default.rejects((0, migrations_js_1.loadMigrations)(directory), (error) => error instanceof migrations_js_1.MigrationDriftError &&
            /runner owns the transaction/.test(error.message));
    });
    await withMigrationDirectory(async (directory) => {
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0001_abort_alias.sql'), 'SELECT 1;\nABORT;\n');
        await strict_1.default.rejects((0, migrations_js_1.loadMigrations)(directory), (error) => error instanceof migrations_js_1.MigrationDriftError &&
            /runner owns the transaction/.test(error.message));
    });
    await withMigrationDirectory(async (directory) => {
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0001_start_alias.sql'), 'START TRANSACTION;\nSELECT 1;\n');
        await strict_1.default.rejects((0, migrations_js_1.loadMigrations)(directory), (error) => error instanceof migrations_js_1.MigrationDriftError &&
            /runner owns the transaction/.test(error.message));
    });
});
(0, node_test_1.default)('a failed stream rolls back schema and migration history together', async () => {
    await withMigrationDirectory(async (directory) => {
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0001_fixture.sql'), 'CREATE SCHEMA fixture;\nCREATE TABLE fixture.example (id integer PRIMARY KEY);\n');
        await (0, promises_1.writeFile)((0, node_path_1.join)(directory, '0002_broken.sql'), 'ALTER TABLE fixture.missing ADD COLUMN value text;\n');
        await (0, postgres_js_1.withEphemeralPostgres)('migration-rollback', async ({ pool }) => {
            const client = await pool.connect();
            try {
                await strict_1.default.rejects((0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(directory)));
                const state = await client.query(`
          SELECT to_regclass('north_star_internal.schema_migrations')::text AS history,
                 to_regnamespace('fixture')::text AS schema
        `);
                strict_1.default.deepEqual(state.rows[0], { history: null, schema: null });
            }
            finally {
                client.release();
            }
        });
    });
});
(0, node_test_1.default)('plain physical schema drift fails the checked-in snapshot', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('physical-schema-drift', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(checkedInMigrations));
            await (0, migrations_js_1.assertSchemaMatchesSnapshot)(client, checkedInSnapshot);
            await client.query('ALTER TABLE platform.tenants ADD COLUMN ambient_tenant text');
            await strict_1.default.rejects((0, migrations_js_1.assertSchemaMatchesSnapshot)(client, checkedInSnapshot), (error) => error instanceof migrations_js_1.SchemaDriftError &&
                /physical schema differs/.test(error.message));
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.default)('dropping the fold-function DDL witness fails the checked-in snapshot', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('event-trigger-drift', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(checkedInMigrations));
            await (0, migrations_js_1.assertSchemaMatchesSnapshot)(client, checkedInSnapshot);
            const witness = await client.query(`SELECT evtenabled AS enabled, evtevent AS event,
                pg_get_userbyid(evtowner) AS owner
           FROM pg_event_trigger
          WHERE evtname = 'module_fold_function_ddl_witness'`);
            strict_1.default.deepEqual(witness.rows, [
                { enabled: 'O', event: 'ddl_command_end', owner: 'postgres' },
            ]);
            await client.query('DROP EVENT TRIGGER module_fold_function_ddl_witness');
            await strict_1.default.rejects((0, migrations_js_1.assertSchemaMatchesSnapshot)(client, checkedInSnapshot), (error) => error instanceof migrations_js_1.SchemaDriftError &&
                /physical schema differs/.test(error.message));
        }
        finally {
            client.release();
        }
    });
});
(0, node_test_1.default)('a failing callback still removes its ephemeral container', async () => {
    let containerName = '';
    await strict_1.default.rejects((0, postgres_js_1.withEphemeralPostgres)('failure-cleanup', async (database) => {
        containerName = database.containerName;
        throw new Error('intentional fixture failure');
    }), /intentional fixture failure/);
    strict_1.default.notEqual(containerName, '');
    await strict_1.default.rejects(execFileAsync('docker', ['inspect', containerName]));
});
async function withMigrationDirectory(run) {
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'north-star-migrations-'));
    try {
        await run(directory);
    }
    finally {
        await (0, promises_1.rm)(directory, { force: true, recursive: true });
    }
}
