"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-431 (estimate 300 s)
/**
 * MADE-PLAN-1, part 1, on PostgreSQL: goods that are partly finished, parts
 * that are partly taken, lists inside lists, another company's records, and
 * people who may not read or make all of it. Worked out by hand.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const made_plan_world_js_1 = require("../helpers/made-plan-world.js");
const part_for_record_bills_js_1 = require("../helpers/part-for-record-bills.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
/** The same business, whose finished goods go into stock at their cost. */
function finishing() {
    const costed = (0, part_for_record_designs_js_1.changed)((0, part_for_record_bills_js_1.withBills)((0, made_plan_js_1.withoutPlan)()), {
        kind: 'declareStockCosts',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_bills_js_1.OUTSIDE),
    });
    // A field somebody called "Unit". The design does not say that it is the
    // unit of the stock, so taking a line counts in the item's own.
    return (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(costed, (0, finish_world_js_1.finishChange)(costed)), {
        kind: 'addField',
        entity: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`),
        field: { label: 'Unit', type: 'text' },
    });
}
(0, node_test_1.default)('MADE-PLAN-1: what is half made, half taken, elsewhere or not to be seen', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-plan-edges', async ({ connection, pool }) => {
        const design = (0, part_for_record_designs_js_1.changed)(finishing(), made_plan_js_1.PLANNING_DAYS);
        const service = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)(design, undefined, 'plan'), 'made-plan-edges', connection, pool);
        try {
            const w = await (0, finish_world_js_1.finishSteps)(service, pool);
            const p = (0, buying_orders_pages_js_1.buyingPages)(service, pool, 'plan');
            const m = (0, made_plan_world_js_1.madeSteps)(service);
            /** Needed, on hand, promised, on the way, on drafts, missing. */
            const figures = (page, sku) => {
                const row = p.row(page, sku);
                return [
                    'Needed for made parts',
                    'On hand',
                    'Promised',
                    'On the way',
                    'On drafts',
                    'Missing',
                ].map((label) => row[label].split(' EA')[0]);
            };
            const job = async (name, makes, count, parts) => {
                const { recordId } = await w.world.create(part_for_record_designs_js_1.JOB, { name, how_many: count }, { location: w.main, makes });
                for (const [k, [product, needed, unit]] of parts.entries())
                    await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, {
                        line_number: String(k + 1),
                        description: 'Part',
                        needed,
                        ...(unit && { unit }),
                    }, { parent: recordId, product });
                await w.move(part_for_record_designs_js_1.JOB, recordId, 'open');
                return recordId;
            };
            const frame = await w.item('FRAME', { lead_time_days: '5' });
            const sub = await w.item('SUB', { lead_time_days: '2' });
            const tube = await w.item('TUBE', { lead_time_days: '10' });
            const bolt = await w.item('BOLT');
            // A frame: 2 subs, and a set of bolts built inside: 6 bolts make 3.
            const set = await m.partsList('Set of bolts', null, [[bolt, '6']], {
                makes: '3',
            });
            const list = await m.partsList('Frame list', frame, [[sub, '2']], {
                usual_one: true,
            });
            await w.world.create(`${made_plan_js_1.LIST}_lines`, { line_number: '2', qty: '1' }, { parent: list, sub_list: set });
            await m.partsList('Sub list', sub, [[tube, '3']], {
                usual_one: true,
            });
            await w.shelf([
                [sub, '1', '4'],
                [tube, '20', '1'],
                [bolt, '100', '0.1'],
            ]);
            await m.sale('Sale 1', [[frame, '4']], (0, part_for_record_designs_js_1.companyDay)(60));
            await t.test('each level takes off its own stock first', async () => {
                const page = await p.open();
                strict_1.default.deepEqual(figures(page, 'FRAME'), [
                    '0',
                    '0',
                    '4',
                    '0',
                    '0',
                    '4',
                ]);
                // 4 x 2 - 1.
                strict_1.default.deepEqual(figures(page, 'SUB'), [
                    '8',
                    '1',
                    '0',
                    '0',
                    '0',
                    '7',
                ]);
                // 7 x 3 - 20.
                strict_1.default.deepEqual(figures(page, 'TUBE'), [
                    '21',
                    '20',
                    '0',
                    '0',
                    '0',
                    '1',
                ]);
                // 4 frames, 6 bolts for 3 sets: 2 each.
                strict_1.default.deepEqual(figures(page, 'BOLT'), [
                    '8',
                    '100',
                    '0',
                    '0',
                    '0',
                    '0',
                ]);
                strict_1.default.equal(p.row(page, 'SUB')['Order or start by'], (0, part_for_record_designs_js_1.companyDay)(53));
                strict_1.default.equal(p.row(page, 'TUBE')['Order or start by'], (0, part_for_record_designs_js_1.companyDay)(43));
            });
            await t.test('what is finished stands in stock and is not still to come', async () => {
                const making = await job('Job 1', frame, '4', [
                    [sub, '1'],
                    [bolt, '8'],
                ]);
                await w.take(making);
                const taken = await p.open();
                strict_1.default.deepEqual(figures(taken, 'FRAME'), [
                    '0',
                    '0',
                    '4',
                    '4',
                    '0',
                    '0',
                ]);
                // Its parts are out, so nothing of them is promised any more.
                strict_1.default.deepEqual(figures(taken, 'BOLT').slice(2), [
                    '0',
                    '0',
                    '0',
                    '0',
                ]);
                await w.putIn(await w.finished(making, frame, '1'));
                const half = await p.open();
                strict_1.default.deepEqual(figures(half, 'FRAME'), ['0', '1', '4', '3', '0', '0'], 'a finished frame is counted in stock and as still to come');
                await w.move(part_for_record_designs_js_1.JOB, making, 'close');
                strict_1.default.deepEqual(figures(await p.open(), 'FRAME'), [
                    '0',
                    '1',
                    '4',
                    '0',
                    '0',
                    '3',
                ]);
            });
            await t.test('two default lists of one item: named, not proposed', async () => {
                const second = await m.partsList('Frame list B', frame, [[tube, '1']], {
                    usual_one: true,
                });
                const page = await p.open();
                strict_1.default.match(page.text, /Sample FRAME has more than one parts list: “Frame list”, “Frame list B”/u);
                strict_1.default.equal(p.box(page, frame), false);
                const refused = await p.press({ [`tick_${frame}`]: '1' });
                strict_1.default.equal(refused.status, 422, refused.text.slice(-600));
                strict_1.default.match(refused.text, /more than one parts list/u);
                const lines = await pool.query(`SELECT record_id::text AS id FROM ${w.table((0, part_for_record_designs_js_1.entity)(`${made_plan_js_1.LIST}_lines`)).name}
                WHERE ${w.table((0, part_for_record_designs_js_1.entity)(`${made_plan_js_1.LIST}_lines`)).link((0, part_for_record_designs_js_1.relation)(`${made_plan_js_1.LIST}_lines_parent`))} = $1`, [second]);
                for (const [type, id] of [
                    [`${made_plan_js_1.LIST}_lines`, lines.rows[0].id],
                    [made_plan_js_1.LIST, second],
                ])
                    w.succeeded(await w.world.invoke(`${type}_archive`, {
                        recordId: id,
                        expectedRevision: (await w.world.read(type, id)).revision,
                    }));
            });
            await t.test('what another company makes covers nothing here', async () => {
                const elsewhere = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('legal_entity_create', {
                    recordId: elsewhere,
                    relations: {},
                    values: {
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_name`]: 'Second company',
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_code`]: 'SECOND',
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_is_default`]: false,
                        [`${part_for_record_designs_js_1.ns}field.legal_entity_status`]: `${part_for_record_designs_js_1.ns}option.legal_entity_status_active`,
                    },
                }));
                w.succeeded(await w.world.invoke(`${part_for_record_designs_js_1.JOB}_create`, {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: elsewhere,
                    values: {
                        [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_name`)]: 'Made elsewhere',
                        [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_how_many`)]: '9',
                    },
                    relations: {
                        [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_location`)]: w.main,
                        [(0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`)]: frame,
                    },
                }));
                const page = await p.open();
                strict_1.default.deepEqual(figures(page, 'FRAME'), ['0', '1', '4', '0', '0', '3'], 'another company’s draft covers this one’s need');
                strict_1.default.doesNotMatch(page.text, /Made elsewhere/u);
            });
            const right = async (local, on) => {
                const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
                WHERE permission_id=$1 AND revoked_at IS ${on ? 'NOT NULL' : 'NULL'}`, [`${part_for_record_designs_js_1.ns}permission.${local}`]);
                strict_1.default.ok(rowCount, `nobody holds ${local}`);
            };
            await t.test('without one list, each in turn, no other plan', async () => {
                const { asked } = await (0, one_list_away_js_1.oneListAway)({
                    admin: pool,
                    gateway: service.runtime.queryGateway,
                    run: (work) => service.runtime.entry.run(service.manager, (view) => work(view)),
                    company: agent_world_js_1.COMPANY,
                });
                strict_1.default.deepEqual(asked, ['northstar.buying:source.made_plan']);
            });
            await t.test('one kind of record not to be read: no plan, and it says so', async () => {
                await right(`${made_plan_js_1.LIST}_read`, false);
                const page = await p.open();
                await right(`${made_plan_js_1.LIST}_read`, true);
                strict_1.default.equal(page.status, 422);
                strict_1.default.match(page.text, /You may not open Plan for made parts/u);
                strict_1.default.doesNotMatch(page.text, /Sample/u);
            });
            await t.test('who may only read sees no tick for what they may not make', async () => {
                // 4 frames now, 8 subs, 24 tubes and 20 on hand: 4 to buy.
                await m.sale('Sale 2', [[frame, '1']], (0, part_for_record_designs_js_1.companyDay)(60));
                const open = await p.open();
                strict_1.default.equal(figures(open, 'TUBE')[5], '4');
                await right(`${part_for_record_designs_js_1.JOB}_create`, false);
                const page = await p.open();
                const forced = await p.ask(open, [frame]);
                await right(`${part_for_record_designs_js_1.JOB}_create`, true);
                // It is read, and only what may be made has a box.
                strict_1.default.equal(figures(page, 'FRAME')[5], '4');
                strict_1.default.equal(p.box(page, frame), false);
                strict_1.default.equal(p.box(page, tube), true);
                strict_1.default.equal(forced.status, 422);
                strict_1.default.match(forced.text, /None of the rows you ticked can be opened now/u);
            });
            await t.test('all or none: a refused job leaves no order behind', async () => {
                const page = await p.open();
                const asked = await p.ask(page, [frame, tube]);
                const typed = {
                    madeAt: w.main,
                    place: w.main,
                    [`supplier_${tube}`]: w.supplier,
                    [`currency_${tube}`]: 'CAD',
                    [`price_${tube}`]: '1',
                };
                const before = await p.count();
                const jobs = await m.jobs(pool);
                // The orders are written first; the number of the job is none a
                // job may have, which only writing it tells.
                const refused = await p.read(asked, {
                    ...typed,
                    [`quantity_${frame}`]: '99999999999999999999',
                });
                strict_1.default.equal(refused.status, 422, refused.text.slice(-600));
                strict_1.default.equal(await p.count(), before, 'a press that failed part way left an order behind');
                strict_1.default.deepEqual(await m.jobs(pool), jobs);
                const review = await p.read(asked, typed);
                strict_1.default.equal(review.status, 200, review.text.slice(-600));
                const made = await p.confirm(review);
                strict_1.default.match(made.text, /Done: 2 rows/u);
            });
            await t.test('a field called Unit that the design gives no meaning changes nothing', async () => {
                const clamp = await w.item('CLAMP');
                const clip = await w.item('CLIP');
                const making = await job('Job in boxes', clamp, '1', [
                    [clip, '2', 'BOX'],
                ]);
                const page = await p.open();
                strict_1.default.doesNotMatch(page.text, /BOX on Job in boxes cannot be counted/u, 'the field is read as the unit of the line');
                strict_1.default.deepEqual(figures(page, 'CLIP'), [
                    '0',
                    '0',
                    '2',
                    '0',
                    '0',
                    '2',
                ]);
                // Taking it takes two as well.
                await w.shelf([[clip, '2', '1']]);
                await w.take(making);
                const { rows } = await pool.query(`SELECT trim_scale(-sum(quantity_delta))::text AS taken FROM platform.inventory_movement_facts WHERE item_id = $1 AND effect = 'issue'`, [clip]);
                strict_1.default.deepEqual(rows, [{ taken: '2' }]);
            });
        }
        finally {
            await service.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
