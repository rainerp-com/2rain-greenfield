"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-636 (estimate 420 s)
/**
 * ORDERED-PARTS-1 on PostgreSQL: an order that is billed in parts. By hand:
 *
 * | step, a workshop that sends grinding out    | posted | ordered | together |
 * | 10 at 12.00 ordered                         |   0.00 |  120.00 |   120.00 |
 * | 5 billed at 13.00                           |  65.00 |   60.00 |   125.00 |
 * | the other 5 billed at 13.00                 | 130.00 |    0.00 |   130.00 |
 * | the second bill is void                     |  65.00 |   60.00 |   125.00 |
 * | 2 of the first bill credited at 13.00       |  39.00 |   84.00 |   123.00 |
 * | a credit of 10.00 for no line of a bill     |  29.00 |   84.00 |   113.00 |
 *
 * | 10 at 12.00, all billed for 120.00          | 120.00 |    0.00 |   120.00 |
 * | 20.00 credited for the price, no quantity   | 100.00 |    0.00 |   100.00 |
 * | 5 of 10 billed for 100.00, 35.00 credited   |  65.00 |   60.00 |   125.00 |
 *
 * | step, an assembly, amounts only             |        |         |          |
 * | 120.00 and 80.00 ordered for it             |   0.00 |  200.00 |   200.00 |
 * | a bill of 60.00 for the first               |  60.00 |  140.00 |   200.00 |
 * | a bill of 50.00 and 25.00 for it, 80.00 for |        |         |          |
 * |   the second order                          | 215.00 |    0.00 |   215.00 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const without_permission_js_1 = require("../helpers/without-permission.js");
(0, node_test_1.default)('an order billed in parts counts for what is still to come', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('ordered-parts', async ({ connection, pool }) => {
    const w = await (0, part_for_record_world_js_1.partForRecordService)(
    // The bill's lines can name an ordered line in three ways, which is
    // more links than one question may ask for.
    (0, ordered_cost_designs_js_1.changed)((0, ordered_cost_designs_js_1.orderedPartsBase)(), {
        kind: 'changeSet',
        patches: ['Ordered also', 'Ordered too'].map((label) => ({
            kind: 'addLink',
            entity: (0, ordered_cost_designs_js_1.entity)(`${part_for_record_books_js_1.OUTSIDE}_lines`),
            label,
            target: (0, ordered_cost_designs_js_1.entity)(`${ordered_cost_designs_js_1.ORDER}_lines`),
        })),
    }), {
        kind: 'changeSet',
        patches: [ordered_cost_designs_js_1.countsByQuantity, ordered_cost_designs_js_1.countsForAssemblies],
    }, 'ordered-parts', connection, pool);
    try {
        await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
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
            const said = (0, record_part_pages_js_1.orderedText)(html);
            strict_1.default.ok(said, 'the page says nothing of what is ordered');
            return said;
        };
        const figures = async (type, recordId) => /CAD (\S+) (\S+) (\S+)/u
            .exec(await page(type, recordId))
            ?.slice(1) ?? null;
        /** An issued bill or credit; the IDs of it and of its lines. */
        const paper = async (type, entries, currency = 'CAD') => {
            const { recordId } = await w.world.create(type, { name: 'Paper', currency, document_date: (0, part_for_record_designs_js_1.companyDay)() }, { supplier: w.supplier });
            const lines = [];
            for (const [at, [values, links]] of entries.entries())
                lines.push((await w.world.create(`${type}_lines`, { line_number: String(at + 1), item: 'Work', ...values }, { parent: recordId, ...links })).recordId);
            await w.posted(`${agent_world_js_1.NS}:operation.${type}_action_issue`, recordId);
            return { recordId, lines };
        };
        const voided = async (type, recordId) => {
            const done = await w.world.invoke(`${type}_action_void`, {
                recordId,
                expectedRevision: (await w.world.read(type, recordId)).revision,
                arguments: {},
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        /** A job with one line of work, ordered at this price for each. */
        const ordered = async (name, quantity, rate) => {
            const work = await service(name);
            const job = (await w.job(name, [[work, '1']], true));
            const order = await w.order(`Order ${name}`, [
                { item: work, quantity, rate, for: job.lines[0] },
            ]);
            return { job: job.recordId, order, line: order.lines[0] };
        };
        await t.test('grinding by quantity: 10 at 12.00', async () => {
            const { job, line } = await ordered('GRIND', '10', '12');
            const links = { job, ordered_as: line };
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), [
                '0.00',
                '120.00',
                '120.00',
            ]);
            const five = { quantity: '5', unit: 'EA', amount: '65' };
            const first = await paper(part_for_record_books_js_1.OUTSIDE, [[five, links]]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), ['65.00', '60.00', '125.00'], 'half is billed, and the other half is not what is still ordered');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, job), /10 EA ordered for 120\.00, 5 EA billed for 65\.00 CAD\. The 5 EA not billed yet still count, at the ordered price: 60\.00\./u);
            const second = await paper(part_for_record_books_js_1.OUTSIDE, [[five, links]]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), ['130.00', '0.00', '130.00'], 'all is billed, and something still counts as ordered');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, job), /10 EA billed for 130\.00 CAD\. All of it is billed/u);
            await voided(part_for_record_books_js_1.OUTSIDE, second.recordId);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), [
                '65.00',
                '60.00',
                '125.00',
            ]);
            await paper(part_for_record_books_js_1.OUTSIDE_CREDIT, [
                [
                    { quantity: '2', unit: 'EA', amount: '26' },
                    { job, bill_line: first.lines[0] },
                ],
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), ['39.00', '84.00', '123.00'], 'what the supplier credited did not come back');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, job), /3 EA billed for 39\.00 CAD, after 26\.00 the supplier credited\. The 7 EA not billed yet/u);
            strict_1.default.doesNotMatch(await page(ordered_cost_designs_js_1.JOB, job), /gives nothing back/u);
            await paper(part_for_record_books_js_1.OUTSIDE_CREDIT, [
                [{ amount: '10' }, { job, ordered_as: line }],
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), ['29.00', '84.00', '113.00'], 'a credit for no line of a bill changed what is ordered');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, job), /1 line of a supplier’s credit gives nothing back to what is ordered/u);
            // Its cost is taken off another job, so nothing is off this one.
            const other = await ordered('GRIND-2', '1', '1');
            await paper(part_for_record_books_js_1.OUTSIDE_CREDIT, [
                [
                    { quantity: '1', unit: 'EA', amount: '13' },
                    { job: other.job, bill_line: first.lines[0] },
                ],
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), ['29.00', '84.00', '113.00'], 'a credit of another job gave back what is ordered for this one');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, job), /2 lines of a supplier’s credit give nothing back/u);
        });
        await t.test('a credit for the price gives no quantity back', async () => {
            const billedAndCredited = async (name, quantity, amount, credit, link = 'ordered_as') => {
                const { job, line } = await ordered(name, '10', '12');
                const bill = await paper(part_for_record_books_js_1.OUTSIDE, [
                    [
                        { quantity, unit: 'EA', amount },
                        { job, [link]: line },
                    ],
                ]);
                const back = await paper(part_for_record_books_js_1.OUTSIDE_CREDIT, [
                    [{ amount: credit }, { job, bill_line: bill.lines[0] }],
                ]);
                return { job, back };
            };
            const all = await billedAndCredited('PLANE', '10', '120', '20');
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, all.job), ['100.00', '0.00', '100.00'], 'a lower price made finished work ordered again');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, all.job), /10 EA billed for 100\.00 CAD, after 20\.00 the supplier credited\. All of it is billed, .* A credit without a quantity in EA lowers what was billed and gives no quantity back/u);
            const half = await billedAndCredited('DRILL', '5', '100', '35', 'ordered_too');
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, half.job), [
                '65.00',
                '60.00',
                '125.00',
            ]);
            // A credit that is void takes nothing off.
            await voided(part_for_record_books_js_1.OUTSIDE_CREDIT, half.back.recordId);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, half.job), [
                '100.00',
                '60.00',
                '160.00',
            ]);
            strict_1.default.doesNotMatch(await page(ordered_cost_designs_js_1.JOB, half.job), /credit/u);
        });
        await t.test('another unit, or none, goes by the amounts until the order is closed', async () => {
            const { job, order, line } = await ordered('TURN', '10', '12');
            const links = { job, ordered_as: line };
            const hours = await paper(part_for_record_books_js_1.OUTSIDE, [
                [{ quantity: '5', unit: 'HR', amount: '65' }, links],
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), ['65.00', '55.00', '120.00'], 'five hours were taken for five pieces');
            await voided(part_for_record_books_js_1.OUTSIDE, hours.recordId);
            await paper(part_for_record_books_js_1.OUTSIDE, [[{ amount: '110' }, links]]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.JOB, job), [
                '110.00',
                '10.00',
                '120.00',
            ]);
            await w.move(ordered_cost_designs_js_1.ORDER, order.recordId, 'close');
            strict_1.default.equal(await figures(ordered_cost_designs_js_1.JOB, job), null);
        });
        await t.test('an assembly: amounts, two orders, one bill', async () => {
            const coat = await service('COAT');
            const assembly = (await w.world.create(ordered_cost_designs_js_1.ASSEMBLY, { name: 'Gate frame' })).recordId;
            const orderOf = async (name, amount, currency = 'CAD') => {
                const { recordId } = await w.world.create(ordered_cost_designs_js_1.ORDER, { name, currency }, { supplier: w.supplier, location: w.main });
                const line = await w.world.create(`${ordered_cost_designs_js_1.ORDER}_lines`, {
                    line_number: '1',
                    description: 'Coating',
                    requested: '1',
                    unit: 'EA',
                    unit_rate: amount,
                    amount,
                }, { parent: recordId, product: coat, for_assembly: assembly });
                await w.move(ordered_cost_designs_js_1.ORDER, recordId, 'open');
                return line.recordId;
            };
            const one = await orderOf('Order A', '120');
            const two = await orderOf('Order B', '80');
            const for_ = (line) => ({ assembly, ordered_as: line });
            await paper(ordered_cost_designs_js_1.SUBCONTRACT, [[{ amount: '60' }, for_(one)]]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), ['60.00', '140.00', '200.00'], 'the first bill took the place of the whole order');
            strict_1.default.match(await page(ordered_cost_designs_js_1.ASSEMBLY, assembly), /ordered 120\.00, billed 60\.00 CAD\. The other 60\.00 still counts as ordered\./u);
            // One bill for both orders, two of its lines for the first.
            const joint = await paper(ordered_cost_designs_js_1.SUBCONTRACT, [
                [{ amount: '50' }, for_(one)],
                [{ amount: '25' }, for_(one)],
                [{ amount: '80' }, for_(two)],
            ]);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), ['215.00', '0.00', '215.00'], 'more than was ordered is billed, and it is not 0.00 ordered');
            strict_1.default.match(await page(ordered_cost_designs_js_1.ASSEMBLY, assembly), /ordered 120\.00, billed 135\.00 CAD, 15\.00 more\./u);
            strict_1.default.match(await page(ordered_cost_designs_js_1.ASSEMBLY, assembly), /Nothing is ordered for this record that is not billed\./u);
            await voided(ordered_cost_designs_js_1.SUBCONTRACT, joint.recordId);
            strict_1.default.deepEqual(await figures(ordered_cost_designs_js_1.ASSEMBLY, assembly), [
                '60.00',
                '140.00',
                '200.00',
            ]);
            // An order in another currency than its bill: said, not compared.
            const abroad = await orderOf('Order C', '50', 'USD');
            strict_1.default.match(await page(ordered_cost_designs_js_1.ASSEMBLY, assembly), /USD 0\.00 50\.00 50\.00/u);
            await paper(ordered_cost_designs_js_1.SUBCONTRACT, [[{ amount: '70' }, for_(abroad)]]);
            const shown = await page(ordered_cost_designs_js_1.ASSEMBLY, assembly);
            strict_1.default.match(shown, /CAD 130\.00 140\.00 270\.00/u);
            strict_1.default.doesNotMatch(shown, /USD 0\.00/u);
            strict_1.default.match(shown, /ordered 50\.00 USD, billed in another currency, so the two are not compared\./u);
        });
        await t.test('who may not read the credits is told no figure', async () => {
            const { job } = await ordered('WELD', '2', '64.13');
            strict_1.default.match(await page(ordered_cost_designs_js_1.JOB, job, 'buyer'), /128\.26/u);
            const { rows } = await pool.query(`SELECT tenant_id::text AS tenant, environment_id::text AS environment, principal_id::text AS principal
               FROM platform.current_policy_memberships WHERE principal_id = $1 LIMIT 1`, [
                await w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => Promise.resolve(view.principalId)),
            ]);
            const { tenant, environment, principal } = rows[0];
            const restore = await (0, without_permission_js_1.withoutPermission)({ admin: pool, tenant, environment }, { principal }, `${agent_world_js_1.NS}:permission.${part_for_record_books_js_1.OUTSIDE_CREDIT}_read`);
            try {
                strict_1.default.doesNotMatch(await page(ordered_cost_designs_js_1.JOB, job, 'buyer'), /\d{2}\.\d{2}/u, 'the figure was told without the credits it leaves out');
            }
            finally {
                await restore();
            }
        });
    }
    finally {
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
