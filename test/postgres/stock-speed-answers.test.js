"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-607 (estimate 240 s)
/**
 * STOCK-SPEED-1: the repaired functions of a stock press say what the old ones
 * said. Documents of every kind in a random order in a company that keeps its
 * stock in the books: receive (some at a cost nobody knows), ship, put back,
 * send back, count, move and scrap, with presses that are refused. Then the
 * person's rights are taken away at random, and every route is asked again.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const count_books_world_js_1 = require("../helpers/count-books-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
const stock_speed_answers_js_1 = require("../helpers/stock-speed-answers.js");
const stock_speed_before_js_1 = require("../helpers/stock-speed-before.js");
const STEPS = 48;
/** A small repeatable generator (mulberry32); a failure names its step. */
function generator(seed) {
    let state = seed;
    return (below) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) % below;
    };
}
(0, node_test_1.default)('the fast stock functions answer as the old ones did', { timeout: 900_000 }, async (t) => {
    // Before the first connection: each keeps the `query` it began with.
    const twins = (0, stock_speed_answers_js_1.answersBeforeAndNow)();
    await (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
        const p = await (0, part_return_world_js_1.partReturns)(w, true);
        const c = await (0, count_books_world_js_1.countBooks)(w, p);
        await c.account();
        try {
            const pick = generator(275);
            const items = [
                await p.newItem(),
                await p.newItem(),
                await p.newItem(),
            ];
            const slips = [];
            const said = {};
            const why = new Set();
            /** One press: done, or refused in words; both are answers. */
            const press = async (name, run) => {
                let how = 'done';
                try {
                    await run();
                }
                catch (error) {
                    // Words of the program, never the database's own or the test's.
                    const { code } = error;
                    strict_1.default.ok(code !== undefined && !/^(?:[0-9A-Z]{5}|ERR_.*)$/u.test(code), `${name}: ${String(error.stack)}`);
                    why.add(`${name}: ${String(error.message)}`);
                    how = 'refused';
                }
                const key = `${name} ${how}`;
                said[key] = (said[key] ?? 0) + 1;
            };
            const elsewhere = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal((await w.world.invoke('location_create', {
                recordId: elsewhere,
                values: {
                    [`${w.ns}field.location_code`]: 'OTHER',
                    [`${w.ns}field.location_name`]: 'Other place',
                    [`${w.ns}field.location_type`]: `${w.ns}option.warehouse`,
                },
                relations: {},
            })).outcome, 'succeeded');
            /** A stock document of the supplied kind, read and confirmed. */
            const reviewed = async (recordId) => {
                const posting = `${w.ns}operation.inventory_transaction_post`;
                const read = await w.review(recordId, posting);
                await w.post(read, (0, node_crypto_1.randomUUID)(), read.grant, posting);
            };
            const kinds = {
                receive: (item) => p.receive(item, [
                    [
                        String(1 + pick(9)),
                        `${String(pick(90))}.${String(pick(100)).padStart(2, '0')}`,
                    ],
                    [String(1 + pick(4)), pick(5) === 0 ? null : '3.33'],
                ]),
                ship: async (item) => {
                    // Now and then more than there can be.
                    slips.push(await p.take(item, String(pick(5) ? 1 + pick(4) : 90)));
                },
                back: async () => {
                    const slip = slips[pick(slips.length || 1)];
                    if (slip)
                        await p.putBack(slip, pick(3) === 0 ? undefined : String(1 + pick(5)));
                },
                count: async (item) => {
                    const step = await c.reviewed([
                        { item, physical: String(pick(12)) },
                    ]);
                    await c.confirm(step, await c.preview(step));
                },
                scrap: async (item) => {
                    const step = await c.adjustment([
                        { item, quantity: `-${String(1 + pick(3))}` },
                    ]);
                    await reviewed(step.recordId);
                },
                move: async (item) => {
                    const id = (0, node_crypto_1.randomUUID)();
                    const at = new Date().toISOString();
                    await w.world.create('inventory_transaction', {
                        actor_id: 'fixture',
                        effective_at: at,
                        recorded_at: at,
                        reason_code: 'MOVE',
                        reason_narrative: 'To the other place',
                        source_id: id,
                        source_type: 'inventoryTransaction',
                        state: `${w.ns}option.inventory_transaction_state_draft`,
                        type: `${w.ns}option.inventory_transaction_type_transfer`,
                    }, {}, id);
                    await w.world.create('inventory_transaction_line', {
                        item_id: item,
                        from_location_id: w.location,
                        to_location_id: elsewhere,
                        line_number: '1',
                        quantity: String(1 + pick(3)),
                        unit_id: 'EA',
                    }, { transaction: id });
                    await reviewed(id);
                },
            };
            await t.test('documents of every kind', async () => {
                for (const item of items)
                    await press('receive', () => kinds.receive(item));
                const names = Object.keys(kinds);
                const often = [...names, 'receive', 'ship', 'ship', 'back', 'back'];
                for (let step = 0; step < STEPS; step++) {
                    const name = often[pick(often.length)];
                    await press(name, () => kinds[name](items[pick(items.length)]));
                    twins.same();
                }
                for (const name of names)
                    strict_1.default.ok(said[`${name} done`], `${name}: ${JSON.stringify(said)} ${[...why].join(' | ')}`);
                strict_1.default.ok(said['ship refused'], JSON.stringify(said));
            });
            await t.test('goods that go back to the supplier', async () => {
                const item = await p.newItem();
                const received = await p.receive(item, [['6', '2.5']]);
                const { rows: [came], } = await w.pool.query('SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1', [received.receipt]);
                for (const quantity of ['2', '9', '4']) {
                    const books = (0, stock_books_fixture_js_1.stockReceipts)({ ...w, item }, p.supplier);
                    await press('send back', async () => w.world.invoke('goods_receipt_return', await books.supplierReturn(received, [
                        {
                            orderLine: 0,
                            movement: came.id,
                            quantity,
                            unitCost: '2.5',
                        },
                    ], agent_world_js_1.COMPANY), { idempotencyKey: (0, node_crypto_1.randomUUID)() }));
                }
                strict_1.default.ok(said['send back done'], JSON.stringify(said));
                strict_1.default.ok(said['send back refused'], JSON.stringify(said));
            });
            twins.same({
                book: 20,
                basis: 5,
                check: 20,
                finish: 10,
                commit: 5,
                refused: 1,
            });
            await p.agrees('after all of it');
        }
        finally {
            // Its statements are compared one by one below.
            twins.stop();
        }
        await t.test('a person whose rights are taken at random', async () => {
            const db = await w.pool.connect();
            try {
                await db.query('BEGIN');
                await db.query(`SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                      set_config('north_star.principal_id',$3,true)`, [
                    w.scope.t,
                    w.scope.e,
                    await w.runtime.entry.run(w.manager, async (v) => v.principalId),
                ]);
                const answers = async () => (await db.query(`WITH stock AS (SELECT p.release_id AS r,v FROM platform.active_release_pointers p,
                       jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)#>'{documentStock,operations}') v
                     UNION ALL SELECT gen_random_uuid(),'{"operationId":"nobody"}'),
                   slip AS (SELECT DISTINCT source_record_id AS id FROM platform.inventory_document_grants
                     WHERE consumed_at IS NOT NULL ORDER BY 1 LIMIT 2)
                   SELECT jsonb_agg(jsonb_build_array(v->'operationId',
                       north_star_internal.inventory_press_route(v->>'operationId',$1,r),
                       north_star_internal.inventory_valued_route(v->>'operationId',$1,r),
                       (SELECT jsonb_agg(north_star_internal.inventory_return_basis(v->>'operationId',$1,slip.id,NULL)) FROM slip),
                       (SELECT jsonb_agg(north_star_internal.stock_read_held($1,need,effect) ORDER BY n,effect)
                         FROM jsonb_array_elements(coalesce(v->'reads','[]')||'[{},{"permissionId":"x"},{"resourceId":"y"}]') WITH ORDINALITY x(need,n),
                           unnest(ARRAY['issue','return','receive',NULL]) effect)) ORDER BY v->>'operationId')::text AS told,
                     count(north_star_internal.inventory_press_route(v->>'operationId',$1,r))::text AS held FROM stock`, [agent_world_js_1.COMPANY])).rows[0];
                const held = new Set();
                const told = new Set();
                // Rights as they are; then some gone, some only in another company,
                // some replaced by the list tick or by "takes stock, cost unseen".
                const changes = [
                    'SELECT 1',
                    ...Array.from({ length: 32 }, (_, k) => {
                        const some = `(hashtext(resource_id||permission_id||'${String(k)}') & 1023)<${String([4, 20, 60, 400][k % 4])}`;
                        return `
                  ${k % 5 === 1
                            ? `UPDATE platform.current_policy_memberships SET legal_entity_id=${k % 2 ? `'${agent_world_js_1.COMPANY}'` : 'gen_random_uuid()'} WHERE legal_entity_id IS NULL;`
                            : ''}
                  INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                    SELECT DISTINCT tenant_id,environment_id,role_id,north_star_internal.staff_record_mark(resource_id),resource_id
                      FROM platform.current_policy_permission_grants
                     WHERE north_star_internal.staff_record_mark(resource_id) IS NOT NULL AND ${String(k % 3 === 0)} ON CONFLICT DO NOTHING;
                  INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                    SELECT DISTINCT tenant_id,environment_id,role_id,'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost'
                      FROM platform.current_policy_permission_grants WHERE ${String(k % 2 === 0)} ON CONFLICT DO NOTHING;
                  UPDATE platform.current_policy_permission_grants SET revoked_at=now()
                    WHERE permission_id<>'northstar.roles:permission.stock_cost_unseen' AND ${some}
                      ${k % 4 === 3 ? "AND split_part(resource_id,':entity.',2) IN ('item','location','inventory_movement','goods_receipt','vendor_bill')" : ''}`;
                    }),
                ];
                await db.query('SET LOCAL session_replication_role=replica');
                for (const [index, change] of changes.entries()) {
                    await db.query('SAVEPOINT rights');
                    await db.query(change);
                    const now = await answers();
                    await db.query(stock_speed_before_js_1.STOCK_BEFORE);
                    strict_1.default.deepEqual(await answers(), now, `rights ${String(index)}`);
                    held.add(now.held);
                    told.add(now.told);
                    await db.query('ROLLBACK TO SAVEPOINT rights');
                }
                // Some of them could press all, some a part and some nothing.
                strict_1.default.ok(held.has('0') && held.size > 1, [...held].join());
                strict_1.default.ok(told.size > 8, String(told.size));
            }
            finally {
                await db.query('ROLLBACK');
                db.release();
            }
        });
    }, true, 'returns').finally(() => twins.stop());
});
