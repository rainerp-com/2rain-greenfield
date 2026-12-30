"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-590 (estimate 90 s)
/**
 * HISTORY-1 on PostgreSQL: who changed what on a record and its lines, from
 * the change documents the platform stores, as each person may read it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const { buyer: ANNA, manager: BEN } = change_history_world_js_1.PEOPLE;
const LEFT_OUT = /left out/u;
(0, node_test_1.default)('the changes of a record, its lines and an item, as each person may read them', async (t) => {
    await (0, change_history_world_js_1.withHistoryWorld)(async (w) => {
        const { f } = w;
        const pool = f.pool;
        const order = await w.add('custom_order', {
            name: 'Rope order',
            currency: 'CAD',
            price: '85',
        });
        await t.test('85.00 to 90.00 on 3 March and back on 5 March: two rows, right names, right order', async () => {
            const second = await w.edit('custom_order', order, { price: '90' }, 'buyer');
            await w.edit('custom_order', second, { price: '85' }, 'manager');
            await w.onDays(order.recordId, [
                '2026-03-01T18:00:00Z',
                '2026-03-03T18:00:00Z',
                '2026-03-05T18:00:00Z',
            ]);
            const told = await w.rows(change_history_fixture_js_1.ORDER, order.recordId);
            strict_1.default.deepEqual(told.cells, [
                [BEN, 'Price', '90.00 CAD', '85.00 CAD'],
                [ANNA, 'Price', '85.00 CAD', '90.00 CAD'],
                [ANNA, 'Created', '', ''],
            ]);
            strict_1.default.match(told.when[0], /^Mar 5, 2026/u);
            strict_1.default.match(told.when[1], /^Mar 3, 2026/u);
            strict_1.default.deepEqual(told.found.complete, { kind: 'whole' });
            strict_1.default.deepEqual(told.notes, []);
        });
        await t.test('a line added, changed and removed', async () => {
            const line = await w.add('custom_order_lines', { line_number: '4', item: 'Rope', quantity: '2', unit_price: '7' }, { parent: order.recordId });
            const changed = await w.edit('custom_order_lines', line, { unit_price: '7.5' }, 'manager');
            await w.archive('custom_order_lines', changed, 'manager');
            const { cells, notes } = await w.rows(change_history_fixture_js_1.ORDER, order.recordId);
            // Ben may read everything: nothing is left out, so nothing says so.
            strict_1.default.deepEqual(notes, []);
            strict_1.default.deepEqual(cells.slice(0, 3), [
                [BEN, 'Lines Rope (no. 4): removed', '', ''],
                [BEN, 'Lines Rope (no. 4): Unit price', '7.00 CAD', '7.50 CAD'],
                [ANNA, 'Lines Rope (no. 4): added', '', ''],
            ]);
        });
        await t.test('an item cost is shown to who may read it, and to nobody else', async () => {
            const at = await w.edit('item', { recordId: item_cost_people_js_1.ITEM, revision: 2 }, { standard_cost_cad: '7.31', price_cad: '13' }, 'manager');
            await w.edit('item', at, { standard_cost_cad: '5.19' }, 'manager');
            const give = await w.rolesFor('buyer');
            await give({ company: null });
            const whole = await w.rows(change_history_fixture_js_1.ITEM_TYPE, item_cost_people_js_1.ITEM, 'buyer');
            strict_1.default.match(JSON.stringify(whole.cells), /7\.31.*5\.19|5\.19.*7\.31/u);
            strict_1.default.ok(!whole.notes.some((note) => LEFT_OUT.test(note)));
            await give({ company: null, without: ['vendor_bill_read'] });
            const less = await w.rows(change_history_fixture_js_1.ITEM_TYPE, item_cost_people_js_1.ITEM, 'buyer');
            strict_1.default.doesNotMatch(JSON.stringify(less.found), /7\.31|5\.19/u);
            strict_1.default.ok(!JSON.stringify(less.found).includes(item_cost_people_js_1.costField));
            strict_1.default.match(JSON.stringify(less.cells), /"13"/u);
            strict_1.default.ok(less.notes.some((note) => LEFT_OUT.test(note)));
            await give({ company: null });
        });
        await t.test('without the right to its lines, they are left out and said to be', async () => {
            const give = await w.rolesFor('buyer');
            await give({ company: null, without: ['custom_order_lines_read'] });
            const told = await w.rows(change_history_fixture_js_1.ORDER, order.recordId, 'buyer');
            strict_1.default.ok(!told.found.changes.some(({ line }) => line));
            strict_1.default.doesNotMatch(JSON.stringify(told.found), /no\. 4|7\.5/u);
            strict_1.default.ok(told.notes.some((note) => LEFT_OUT.test(note)));
            strict_1.default.ok(told.cells.some(([who]) => who === BEN));
            await give({ company: null });
        });
        await t.test('who may not read the record, or not in its company, reads nothing, not even a name', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            await f.create('legal_entity', {
                name: 'Second company',
                code: 'HISTB',
                is_default: false,
                status: `${change_history_fixture_js_1.NS}:option.legal_entity_status_active`,
            }, {}, false, other);
            const give = await w.rolesFor('buyer');
            await give({ company: null, without: ['custom_order_read'] });
            // The database asks again: names go only to who may read the type.
            const names = async (company) => {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    for (const [key, value] of [
                        ['tenant_id', f.app.runtime.identity.tenantId],
                        ['environment_id', f.app.runtime.identity.environmentId],
                        ['principal_id', w.principals.buyer],
                    ])
                        await client.query('SELECT set_config($1,$2,true)', [
                            `north_star.${key}`,
                            value,
                        ]);
                    await client.query('SET LOCAL ROLE north_star_runtime');
                    const { rows } = await client.query(`SELECT DISTINCT name FROM platform.record_change_people($1,$2,$3,
                 ARRAY(SELECT change_document_id FROM platform.trust_business_change_documents WHERE record_id=$4))
                ORDER BY name`, [
                        `${change_history_fixture_js_1.NS}:permission.custom_order_read`,
                        change_history_fixture_js_1.ORDER,
                        company,
                        order.recordId,
                    ]);
                    return rows.map(({ name }) => name);
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            try {
                strict_1.default.equal((await w.read(change_history_fixture_js_1.ORDER, order.recordId, 'buyer')).found, 'withheld');
                strict_1.default.deepEqual(await names(f.scope), []);
                await give({ company: other });
                for (const company of [f.scope, other])
                    strict_1.default.equal((await w.read(change_history_fixture_js_1.ORDER, order.recordId, 'buyer', company)).found, 'withheld');
                strict_1.default.deepEqual(await names(f.scope), []);
            }
            finally {
                await give({ company: null });
            }
            strict_1.default.deepEqual(await names(f.scope), [ANNA, BEN]);
        });
        await t.test('a value changed past the platform is said to have, with no name', async () => {
            const bare = await w.add('custom_order', {
                name: 'Bare',
                currency: 'CAD',
                price: '10',
            });
            const { rows } = await pool.query(`SELECT e->>'physicalTableName' AS table, c->>'physicalName' AS column
             FROM platform.release_artifact_blobs blob,
                  jsonb_array_elements(CASE WHEN blob.artifact_kind='projectionChunk' AND convert_from(blob.canonical_bytes,'UTF8') LIKE '%"storageTargetPayload"%'
                    THEN convert_from(blob.canonical_bytes,'UTF8')::jsonb->'entities' ELSE '[]'::jsonb END) e,
                  jsonb_array_elements(e->'columns') c
            WHERE e->>'entityId'=$1 AND c->>'canonicalFieldId'=$2`, [change_history_fixture_js_1.ORDER, `${change_history_fixture_js_1.NS}:field.custom_order_price`]);
            await pool.query(`UPDATE north_star_module."${rows[0].table}" SET "${rows[0].column}"=12, revision=revision+1 WHERE record_id=$1`, [bare.recordId]);
            const { cells, when } = await w.rows(change_history_fixture_js_1.ORDER, bare.recordId);
            strict_1.default.deepEqual(cells, [
                ['Not recorded', 'Price', '10.00 CAD', '12.00 CAD'],
                [ANNA, 'Created', '', ''],
            ]);
            strict_1.default.match(when[0], /^After /u);
        });
        await t.test('a type nobody asked it for shows nothing; reading writes nothing', async () => {
            const plain = await w.add('custom_plain', { name: 'Plain' });
            strict_1.default.equal((await w.read(change_history_fixture_js_1.PLAIN, plain.recordId)).found, null);
            // A line has no list of its own.
            strict_1.default.equal((await w.read(change_history_fixture_js_1.LINES, plain.recordId)).found, null);
            const page = async (entity, id) => (await fetch(`${f.app.baseUrl}/?surface=${encodeURIComponent(`${change_history_fixture_js_1.NS}:surface.${entity}_detail`)}&record=${id}&${encodeURIComponent(`${change_history_fixture_js_1.NS}:parameter.${entity}_get_legal_entity_scope`)}=${f.scope}`, { headers: { cookie: 'northstar-demo-actor=manager' } })).text();
            const counted = async () => (await pool.query(`SELECT (SELECT count(*) FROM platform.trust_action_invocations)::text || '/' ||
                      (SELECT count(*) FROM platform.trust_business_change_documents)::text AS n`)).rows[0].n;
            const before = await counted();
            strict_1.default.doesNotMatch(await page('custom_plain', plain.recordId), /history:source\.changes/u);
            const shown = await page('custom_order', order.recordId);
            strict_1.default.ok(shown.includes('data-known="northstar.history:source.changes"'));
            strict_1.default.ok(shown.includes(BEN));
            strict_1.default.equal(await counted(), before);
        });
    });
});
