"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-600 (estimate 400 s)
/**
 * BATCH-275: what the joined pieces come to together, the units of one order.
 * Two companies, each on a database of its own. Orders and shops are a test case
 * only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const press_followed_js_1 = require("../helpers/press-followed.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const unit_pair_steps_js_1 = require("../helpers/unit-pair-steps.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const result_report_world_js_1 = require("../helpers/result-report-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
/**
 * BATCH-275: two units of one order (SEVERAL-UNITS-1), each with its delivery
 * and its collection in one list of jobs (RECORD-FOLLOWS-2): four jobs, never
 * five. A unit that is taken off calls off its own two and no other.
 */
{
    (0, node_test_1.default)('two units, four jobs in one list', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-275-unit-pairs', [...several_units_js_1.OPEN_STEPS, ...unit_pair_steps_js_1.unitPairSteps], async (w) => {
        const s = await (0, several_units_js_1.openOrders)(w);
        const { runtime } = w.world;
        /** Every job in the list, as "unit direction stage day". */
        const jobs = async () => (await w.world.list(`${proof_names_js_1.N}query.${unit_pair_steps_js_1.JOBS}_list`))
            .map(({ values }) => {
            const part = (of) => Object.values(values)
                .map(String)
                .find((v) => v.includes(of))
                ?.split(of)[1];
            return [
                values[(0, proof_names_js_1.field)(`${unit_pair_steps_js_1.JOBS}_name`)],
                part(`:option.${unit_pair_steps_js_1.JOBS}_direction_`),
                part(`:state.${unit_pair_steps_js_1.JOBS}_`),
                values[(0, proof_names_js_1.field)(`${unit_pair_steps_js_1.JOBS}_day`)],
            ].join(' ');
        })
            .sort();
        const order = await s.order(s.alder, 'Two units');
        const unit = async (number, from, to) => {
            const line = (0, node_crypto_1.randomUUID)();
            const read = await (0, press_followed_js_1.pressFollowed)(runtime, `${proof_names_js_1.N}operation.${several_units_js_1.UNIT}_create`, {
                recordId: line,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_line_number`)]: number,
                    [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_what`)]: `Unit ${number}`,
                    [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_starts_at`)]: (0, proof_world_js_1.when)(from),
                    [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_ends_at`)]: (0, proof_world_js_1.when)(to),
                    [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_amount`)]: '5',
                },
                relations: { [(0, proof_names_js_1.relation)(`${several_units_js_1.UNIT}_parent`)]: order.id },
            });
            strict_1.default.equal(read.length, 2, read.join('\n'));
            return line;
        };
        const one = await unit('1', '2027-06-01T09:00', '2027-06-04T09:00');
        const two = await unit('2', '2027-06-02T09:00', '2027-06-09T09:00');
        const planned = [
            'Unit 1 back planned 2027-06-04',
            'Unit 1 out planned 2027-06-01',
            'Unit 2 back planned 2027-06-09',
            'Unit 2 out planned 2027-06-02',
        ];
        await t.test('each unit has its own two, in one list', async () => {
            strict_1.default.deepEqual(await jobs(), planned);
        });
        await t.test('another last day of one unit moves its collection alone, and makes none', async () => {
            const patched = async (patch) => (0, press_followed_js_1.pressFollowed)(runtime, `${proof_names_js_1.N}operation.${several_units_js_1.UNIT}_update`, {
                ...(await w.onRecord(several_units_js_1.UNIT, two)),
                patch,
            });
            const read = await patched({
                [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_ends_at`)]: (0, proof_world_js_1.when)('2027-06-11T09:00'),
            });
            strict_1.default.equal(read.length, 1, read.join('\n'));
            strict_1.default.match(read[0], /\(Back\).* moves from 9 June 2027 to 11/u);
            // A save that changes no day makes and moves nothing.
            strict_1.default.deepEqual(await patched({ [(0, proof_names_js_1.field)(`${several_units_js_1.UNIT}_what`)]: 'Unit two' }), []);
            planned[2] = 'Unit 2 back planned 2027-06-11';
            strict_1.default.deepEqual(await jobs(), planned);
        });
        await t.test('one unit taken off: its two are called off, the other two stay', async () => {
            const read = await (0, press_followed_js_1.pressFollowed)(runtime, `${proof_names_js_1.N}operation.${several_units_js_1.UNIT}_archive`, (await w.onRecord(several_units_js_1.UNIT, one)));
            strict_1.default.equal(read.length, 2, read.join('\n'));
            for (const sentence of read)
                strict_1.default.match(sentence, /called off/u);
            strict_1.default.deepEqual(await jobs(), [
                'Unit 1 back not_needed 2027-06-04',
                'Unit 1 out not_needed 2027-06-01',
                ...planned.slice(2),
            ]);
        });
    }));
}
/**
 * BATCH-275: units of an order (SEVERAL-UNITS-1) at a price per month by the
 * calendar (PRICE-DAYS-1), and the result of each shop (SHOP-RESULT-1B).
 * 930.00 a month: each day of July is 930.00 / 31 = 30.00, and a whole July is
 * 930.00 in the shop whose bill it is.
 */
{
    const SHOPS = 'custom_shops';
    const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
    const STEPS = [
        ...several_units_js_1.OPEN_STEPS.slice(0, -1),
        {
            name: 'A price per month for each unit',
            draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, several_units_js_1.priceOf)({ unit: 'month', also: [], schedule: 'calendarMonth' })),
        },
        {
            name: 'The shop on an invoice',
            draft: () => (0, three_in_one_setup_js_1.set)([
                (0, three_in_one_setup_js_1.recordType)('Shops', [
                    { label: 'Name', type: 'text', required: true },
                ]),
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(several_units_js_1.INVOICE), 'Shop', (0, proof_names_js_1.entity)(SHOPS), false),
            ]),
        },
        {
            name: 'Result by shop',
            draft: () => ({
                kind: 'declareResultMark',
                entity: (0, proof_names_js_1.entity)(SHOPS),
                name: 'Shop',
                sources: [(0, proof_names_js_1.relation)(`${several_units_js_1.INVOICE}_shop`)],
            }),
        },
    ];
    const [JULY, AUGUST] = ['2027-07-01T00:00', '2027-08-01T00:00'];
    (0, node_test_1.default)('a whole July is 930.00 per shop', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-275-units-shops', STEPS, async (w) => {
        const s = await (0, several_units_js_1.openOrders)(w);
        const { runtime } = w.app;
        const context = await runtime.entry.run(MANAGER, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view)));
        const books = await (0, result_report_world_js_1.reportOf)({
            pool: w.pool,
            scope: [context.tenantId, context.environmentId],
            principal: context.principalId,
            app: runtime,
        });
        /** The shop on a draft, past every page: the edit of a saved record takes
         * no link yet, so a person cannot choose it there (PROOF-3, row 10). */
        const inShop = async (invoice, where) => {
            const { rows } = await w.pool.query(`SELECT north_star_internal.booking_projection(tenant_id,environment_id,release_id,'storageTargetPayload') AS plan
           FROM platform.active_release_pointers WHERE tenant_id=$1`, [context.tenantId]);
            const link = rows[0].plan.relations.find(({ relationId }) => relationId === (0, proof_names_js_1.relation)(`${several_units_js_1.INVOICE}_shop`));
            const paper = rows[0].plan.entities.find(({ entityId }) => entityId === link.sourceEntityId);
            const done = await w.pool.query(`UPDATE north_star_module."${paper.physicalTableName}" SET "${link.relationColumn.physicalName}"=$2 WHERE record_id=$1`, [invoice, where]);
            strict_1.default.equal(done.rowCount, 1);
        };
        const shop = (name) => w.create(SHOPS, { name });
        const [north, south] = [await shop('North'), await shop('South')];
        await w.clock('2027-05-01T09:00');
        const priced = await s.order(s.alder, 'Prices');
        const holder = await priced.unit('2027-05-01T09:00', '2027-05-02T09:00');
        await w.publish(several_units_js_1.UNIT, holder.line, several_units_js_1.RULE, { price: '930' });
        const out = async (...ends) => {
            await w.clock((0, proof_hire_price_js_1.later)(JULY, -1));
            const o = await s.ordered(...ends.map((end) => [JULY, end]));
            await w.clock(JULY);
            for (const unit of o.units)
                await unit.out();
            return o;
        };
        /** Three units in one order: the whole of July, ten days of it, and one. */
        const many = await out(AUGUST, '2027-07-11T00:00', '2027-07-02T00:00');
        const one = await out(AUGUST);
        const [a, b, d] = many.units.map(({ line }) => line);
        const c = one.units[0].line;
        await t.test('July is 930.00, ten days of it 300.00 and one day 30.00, each bill in its shop', async () => {
            await w.clock('2027-07-02T00:00');
            await many.units[2].back();
            await w.clock('2027-07-11T00:00');
            await many.units[1].back();
            await w.clock(AUGUST);
            await many.units[0].back();
            await one.units[0].back();
            for (const id of [many.id, one.id])
                strict_1.default.equal(await s.generate(id), 'succeeded');
            strict_1.default.deepEqual([
                await s.cents(a),
                await s.cents(b),
                await s.cents(d),
                await s.cents(c),
            ], [['93000'], ['30000'], ['3000'], ['93000']]);
            const [first, ...more] = await s.invoicesOf(a, b, d);
            strict_1.default.equal(more.length, 0);
            const [second] = await s.invoicesOf(c);
            for (const [invoice, where] of [
                [first, north],
                [second, south],
            ]) {
                await inShop(invoice, where);
                strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, invoice, '2027-07-31'), 'succeeded');
            }
            const july = { from: '2027-07-01', asOf: '2027-07-31' };
            const { line } = await books.byShop(agent_world_js_1.COMPANY, july);
            strict_1.default.deepEqual(line('Marked so far'), {
                North: '1260.00',
                South: '930.00',
            });
            await books.agrees(agent_world_js_1.COMPANY, 'after both bills', july);
        });
    }));
}
