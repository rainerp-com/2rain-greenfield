"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-213 (estimate 60 s)
/**
 * BUILT-IN-OUT-1 on PostgreSQL: a database set up with the version that still
 * shipped orders, slips and bills is not taken over. It goes on as it was, and
 * whoever installs reads why, and what to do, in a sentence.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('a database from before goes on as it was, and says why', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('release-from-before', async ({ connection: c, pool }) => {
        const open = (release) => (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: 'release-from-before',
            compiledApplication: (0, compiled_release_files_js_1.readCompiledRelease)(release),
            port: 0,
        });
        const live = async () => (await pool.query(`SELECT p.release_id::text AS release,
                    (SELECT count(*)::text FROM pg_tables WHERE schemaname='north_star_module') AS tables
               FROM platform.active_release_pointers p`)).rows;
        await (await open('test/fixtures/orders-design/app.compiled')).close();
        const before = await live();
        const app = await open('apps/web/release/app.compiled');
        try {
            strict_1.default.match(app.runtime.customizationUpgrade
                ?.message ?? '', /^This database was set up with an earlier version, and \d+ of its record types are not in this version any more\. Nothing in it was changed, and it goes on with the earlier version\. To use this version, set the company up again in an empty database/u);
            strict_1.default.deepEqual(await live(), before);
        }
        finally {
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
