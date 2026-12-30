"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-224 (estimate 412 s)
/**
 * MAKE-STOCK-1: a link to an item, added later to a record type that is kept
 * per company, goes live. Before, any such link was refused by its own foreign
 * key: the storage login reads the rows of the company's type and none of the
 * items. The probe that replaces that read still finds a link to nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
(0, node_test_1.default)('MAKE-STOCK-1: an item link added later to a company type goes live', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('link-later-item', async ({ connection, pool }) => {
        await t.test('it goes live, and no other link is probed', async () => {
            await pool.query(`ALTER DATABASE "${String(connection.database)}" SET track_functions = 'pl'`);
            const link = (label, target) => ({
                kind: 'addLink',
                entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                label,
                target: (0, part_for_record_designs_js_1.entity)(target),
            });
            // With a link to another type kept per company, which goes live as
            // before.
            const w = await (0, part_for_record_world_js_1.partForRecordService)((0, finish_world_js_1.stockCostBase)(), {
                kind: 'changeSet',
                patches: [link('Came with', part_for_record_designs_js_1.ARRIVAL), link('Makes', 'item')],
            }, 'link-later-item', connection, pool);
            try {
                const { rows } = await pool.query(`SELECT convalidated AS valid, confrelid::regclass::text AS on FROM pg_constraint
              WHERE contype='f' AND conrelid=$1::regclass AND confrelid=$2::regclass`, [w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).name, w.table((0, part_for_record_designs_js_1.entity)('item')).name]);
                strict_1.default.deepEqual(rows, [
                    { valid: true, on: w.table((0, part_for_record_designs_js_1.entity)('item')).name },
                ]);
            }
            finally {
                await w.close();
            }
            // The probe was asked for the item link, which the check before going
            // live stored once, and for no other of this app: neither at its
            // installation nor for the other link.
            const asked = async () => (await pool.query("SELECT coalesce(sum(calls),0)::int AS n FROM pg_stat_user_functions WHERE funcname='module_links_unmatched'")).rows[0].n;
            for (let n = 0; n < 50 && (await asked()) === 0; n += 1)
                await new Promise((resolve) => setTimeout(resolve, 200));
            strict_1.default.equal(await asked(), 1, 'another link is probed too');
        });
        await t.test('a stored link to nothing is still found', async () => {
            const db = await pool.connect();
            try {
                await db.query('BEGIN');
                await db.query('CREATE TABLE north_star_module.probe_from(a uuid, b uuid); CREATE TABLE north_star_module.probe_to(a uuid, b uuid)');
                const unmatched = async () => (await db.query("SELECT north_star_internal.module_links_unmatched('probe_from',ARRAY['a','b'],'probe_to',ARRAY['a','b']) AS is")).rows[0].is;
                await db.query('INSERT INTO north_star_module.probe_from VALUES (gen_random_uuid(), NULL)');
                strict_1.default.equal(await unmatched(), false, 'an empty link is no link');
                await db.query('INSERT INTO north_star_module.probe_from VALUES (gen_random_uuid(), gen_random_uuid())');
                strict_1.default.equal(await unmatched(), true, 'a link to nothing passes');
                await db.query('INSERT INTO north_star_module.probe_to SELECT * FROM north_star_module.probe_from');
                strict_1.default.equal(await unmatched(), false);
            }
            finally {
                await db.query('ROLLBACK');
                db.release();
            }
        });
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
