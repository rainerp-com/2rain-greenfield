"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-211 (estimate 420 s)
/**
 * SMALL-GAPS-271, REPAIR S33 on PostgreSQL, with real orders. By hand:
 *
 * | step                                   | posted | ordered | together |
 * | the order for 120.00 is a draft        |   0.00 |    0.00 |     0.00 |
 * | it is opened                           |   0.00 |  120.00 |   120.00 |
 * | the other shop bills 135.00, a draft   |   0.00 |  120.00 |   120.00 |
 * | the bill is issued                     | 135.00 |    0.00 |   135.00 |
 * | the bill is void                       |   0.00 |  120.00 |   120.00 |
 * | billed again at 110.00                 | 110.00 |   10.00 |   120.00 |
 * | the order is closed                    | 110.00 |    0.00 |   110.00 |
 *
 * The same for an assembly whose order names it straight. Goods kept in stock
 * are left out, and a hidden cost is told by no ordered figure.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const without_permission_js_1 = require("../helpers/without-permission.js");
(0, node_test_1.default)('what is ordered for a record counts until its bill comes', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('ordered-cost', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordService)((0, ordered_cost_designs_js_1.orderedCostBase)(), { kind: 'changeSet', patches: [ordered_cost_designs_js_1.countsForJobs, ordered_cost_designs_js_1.countsForAssemblies] }, 'ordered-cost', connection, pool);
    try {
        const { drafted, ledger } = await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
        const service = (sku) => w.item(sku, {
            inventory_policy: `${agent_world_js_1.NS}:option.item_inventory_policy_non_stocked`,
        });
        const page = async (type, recordId, actor = 'manager') => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${type}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(`${agent_world_js_1.NS}:parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            const response = await fetch(url, {
                headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            strict_1.default.equal(response.status, 200);
            const html = await response.text();
            return (0, record_part_pages_js_1.orderedText)(html);
        };
        const figures = async (type, recordId) => /CAD (\S+) (\S+) (\S+)/u
            .exec((await page(type, recordId)) ?? '')
            ?.slice(1) ?? null;
        const voided = async (type, recordId) => {
            const done = await w.world.invoke(`${type}_action_void`, {
                recordId,
                expectedRevision: (await w.world.read(type, recordId)).revision,
                arguments: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const issued = async (type, links, total) => {
            const bill = await drafted(type, { item: 'Work' }, links, total);
            return {
                bill,
                issue: () => w.posted(`${agent_world_js_1.NS}:operation.${type}_action_issue`, bill),
            };
        };
        await t.test('a repair job: grinding ordered at 120.00', async () => {
            const grinding = await service('GRIND');
            const job = await w.job('Job 1', [[grinding, '1']], true);
            const order = await w.order('Order 1', [
                {
                    item: grinding,
                    quantity: '1',
                    rate: '120',
                    for: job.lines[0],
                },
            ], true);
            const books = await ledger();
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId)), /Nothing is ordered for this record that is not billed\./u, 'a draft order counted');
            await w.move(ordered_cost_designs_js_1.ORDER, order.recordId, 'open');
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job.recordId), ['0.00', '120.00', '120.00'], 'the job costs nothing before the other shop has billed');
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId)), /Posted cost Ordered, not billed Posted and ordered together .* not posted and is in no margin on this page\..* Entry, Order 1: 120\.00 CAD/u);
            strict_1.default.deepEqual(await ledger(), books, 'an order was posted');
            const links = { job: job.recordId, ordered_as: order.lines[0] };
            const first = await issued(part_for_record_books_js_1.OUTSIDE, links, '135');
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job.recordId), ['0.00', '120.00', '120.00'], 'a bill nobody issued took the place of the order');
            await first.issue();
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job.recordId), ['135.00', '0.00', '135.00'], 'the work counts twice once it is billed');
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId)), /ordered 120\.00, billed 135\.00 CAD, 15\.00 more\./u);
            await voided(part_for_record_books_js_1.OUTSIDE, first.bill);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job.recordId), ['0.00', '120.00', '120.00'], 'the order stays gone after its bill is void');
            await (await issued(part_for_record_books_js_1.OUTSIDE, links, '110')).issue();
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job.recordId), [
                '110.00',
                '10.00',
                '120.00',
            ]);
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId)), /ordered 120\.00, billed 110\.00 CAD\. The other 10\.00 still counts as ordered\./u);
            // Nobody but a person knows that the 10.00 never come.
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId)), /ends it by moving the order out of Open, for example by closing it\./u);
            await w.move(ordered_cost_designs_js_1.ORDER, order.recordId, 'close');
            strict_1.default.equal(await figures(ordered_cost_designs_js_1.JOB, job.recordId), null, 'a closed order still counts');
        });
        await t.test('an assembly: galvanising ordered straight for it', async () => {
            const galvanise = await service('GALV');
            const assembly = (await w.world.create(ordered_cost_designs_js_1.ASSEMBLY, { name: 'Gate frame' })).recordId;
            const other = (await w.world.create(ordered_cost_designs_js_1.ASSEMBLY, { name: 'Other' }))
                .recordId;
            const { recordId: orderId } = await w.world.create(ordered_cost_designs_js_1.ORDER, { name: 'Order 2', currency: 'CAD' }, { supplier: w.supplier, location: w.main });
            const line = async (number, amount, of) => (await w.world.create(`${ordered_cost_designs_js_1.ORDER}_lines`, {
                line_number: number,
                description: `Galvanising ${number}`,
                requested: '1',
                unit: 'EA',
                unit_rate: amount,
                amount,
            }, { parent: orderId, product: galvanise, for_assembly: of })).recordId;
            const one = await line('1', '80.5', assembly);
            await line('2', '19.5', assembly);
            await line('3', '7', other);
            await w.move(ordered_cost_designs_js_1.ORDER, orderId, 'open');
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), [
                '0.00',
                '100.00',
                '100.00',
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, other), [
                '0.00',
                '7.00',
                '7.00',
            ]);
            // On a bill that names another assembly as its cost: still ordered.
            const wrong = await issued(ordered_cost_designs_js_1.SUBCONTRACT, { assembly: other, ordered_as: one }, '80.5');
            await wrong.issue();
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), [
                '0.00',
                '100.00',
                '100.00',
            ]);
            strict_1.default.match((await page(ordered_cost_designs_js_1.ASSEMBLY, assembly)), /1 of these ordered lines is on a bill that does not name this record as its cost/u);
            await voided(ordered_cost_designs_js_1.SUBCONTRACT, wrong.bill);
            await (await issued(ordered_cost_designs_js_1.SUBCONTRACT, { assembly, ordered_as: one }, '80.5')).issue();
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), [
                '80.50',
                '19.50',
                '100.00',
            ]);
            // Closed counts here, because its owner ticked it; a job's does not.
            await w.move(ordered_cost_designs_js_1.ORDER, orderId, 'close');
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), [
                '80.50',
                '19.50',
                '100.00',
            ]);
        });
        await t.test('goods kept in stock, and an order that ends', async () => {
            const part = await w.item('PART');
            const weld = await service('WELD');
            const job = await w.job('Job 2', [
                [part, '2'],
                [weld, '1'],
            ], true);
            const order = await w.order('Order 3', [
                { item: part, quantity: '2', rate: '16', for: job.lines[0] },
                { item: weld, quantity: '1', rate: '30', for: job.lines[1] },
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job.recordId), [
                '0.00',
                '30.00',
                '30.00',
            ]);
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId)), /1 ordered line of goods kept in stock is not counted here: they cost this record when they are taken\./u);
            await w.move(ordered_cost_designs_js_1.ORDER, order.recordId, 'cancel');
            strict_1.default.equal(await figures(ordered_cost_designs_js_1.JOB, job.recordId), null);
        });
        await t.test('who may not read one part of it is told no figure', async () => {
            const weld = await service('WELD-2');
            const job = await w.job('Job 3', [[weld, '1']], true);
            await w.order('Order 4', [
                {
                    item: weld,
                    quantity: '1',
                    rate: '64.13',
                    for: job.lines[0],
                },
            ]);
            strict_1.default.match((await page(ordered_cost_designs_js_1.JOB, job.recordId, 'buyer')), /64\.13/u);
            const { rows } = await pool.query(`SELECT tenant_id::text AS tenant, environment_id::text AS environment, principal_id::text AS principal
               FROM platform.current_policy_memberships WHERE principal_id = $1 LIMIT 1`, [
                await w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => Promise.resolve(view.principalId)),
            ]);
            const { tenant, environment, principal } = rows[0];
            for (const permission of [
                `${agent_world_js_1.NS}:permission.${ordered_cost_designs_js_1.ORDER}_read`,
                `${agent_world_js_1.NS}:permission.${part_for_record_books_js_1.OUTSIDE}_read`,
                'northstar.ledger:permission.journal_read',
            ]) {
                const restore = await (0, without_permission_js_1.withoutPermission)({ admin: pool, tenant, environment }, { principal }, permission);
                try {
                    const told = await page(ordered_cost_designs_js_1.JOB, job.recordId, 'buyer');
                    strict_1.default.ok(told === null || !/\d{2}\.\d{2}/u.test(told), `the ordered cost was told without ${permission}: ${String(told)}`);
                }
                finally {
                    await restore();
                }
            }
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
