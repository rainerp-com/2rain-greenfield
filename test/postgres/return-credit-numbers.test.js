"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-504 (estimate 264 s)
/**
 * RETURN-CREDIT-1: a line billed in cases whose goods come back one by one, and
 * serial numbers named on the credit. The design enters quantities in any unit.
 *
 * 2 cases of 12 are 24 each, billed at 100.00. 3 each back:
 *   100.00 * 3 / 24 = 12.50; 1 more: 100.00 * 4 / 24 = 16.67, less 12.50 = 4.17.
 * 5 serials billed at 100.00: S-2 back is 20.00, then S-4 is 20.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const ns = 'northstar.app:';
const SLUG = 'return-credit-numbers';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('cases come back one by one, and a serial number is named', async (t) => {
    const { compiled: compiledApplication } = (0, return_credit_world_js_1.returnCreditInitial)({ stock: true, enteredUnits: true }, true);
    await (0, postgres_js_1.withEphemeralPostgres)(SLUG, async ({ pool, connection }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)('db/migrations'));
        }
        finally {
            client.release();
        }
        // A design with entered units reads its conversions while it is verified,
        // so its grants come first (ENTERED-UNITS-ACTIVATION-1).
        const scope = await (0, composed_application_runtime_js_1.ensureScope)(pool, SLUG, 'production');
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, scope.runtime, (0, serving_gateways_js_1.releasePolicyBindings)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
            .normalizedDefinitionBytes, true));
        const runtime = await (0, customization_fixture_js_1.startRuntime)(`postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`, SLUG, {
            compiledApplication,
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
            const { day } = (await pool.query("SELECT (current_timestamp AT TIME ZONE 'America/Edmonton')::date::text AS day")).rows[0];
            const over = (customer, locationId) => {
                const moves = (0, return_credit_world_js_1.returnCreditMoves)({
                    operationGateway: runtime.operationGateway,
                    operationMediation: runtime.operationMediation,
                    run: (press) => runtime.entry.run(MANAGER, press),
                    pool,
                    company: agent_world_js_1.COMPANY,
                    locationId,
                    customer,
                    day,
                    create: (type, values, relations) => create(type, values, relations),
                    issue: (type, id) => moves.post(`${ns}operation.${type}_action_issue`, id),
                    opens: false,
                });
                return moves;
            };
            const setup = over('', '');
            const create = async (local, values, relations = {}, company = true) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const own = (kind, of) => Object.fromEntries(Object.entries(of).map(([key, value]) => [
                    `${ns}${kind}.${local}_${key}`,
                    value,
                ]));
                await setup.done(setup.press(`${ns}operation.${local}_create`, {
                    recordId,
                    ...(company && { legalEntityId: agent_world_js_1.COMPANY }),
                    values: own('field', values),
                    relations: own('relation', relations),
                }));
                return recordId;
            };
            const w = over(await create('party', { number: 'C-01', name: 'Customer A' }, {}, false), await create('location', {
                code: 'NORTH',
                name: 'North depot',
                type: `${ns}option.warehouse`,
            }, {}, false));
            const unit = (code) => create('custom_unit', { code, name: code, places: '0' }, {}, false);
            const [each, cased] = [await unit('EA'), await unit('CS')];
            const drafted = async (invoice) => (await w.credits()).find((c) => c.state === 'draft' && c.invoice === invoice);
            await t.test('billed in cases, back in each', async () => {
                const kit = await w.item('CASED', '100');
                await create('custom_unit_conversion', { name: 'Case of 12', stock_units: '12', entered_units: '1' }, { from_unit: cased, to_unit: each, item: kit });
                const order = await w.order('Cases', [kit, '2', '100', 'CS']);
                const [line] = order.lines;
                const slip = await w.ship(order.id);
                const invoice = await w.billed(order.id);
                for (const [back, amount] of [
                    ['3', '12.5'],
                    ['1', '4.17'],
                ]) {
                    await w.back(order.id, slip, [[line, back]]);
                    await w.done(w.draftCredit(order.id));
                    const draft = await drafted(invoice.id);
                    strict_1.default.deepEqual(draft.lines, [
                        {
                            line: invoice.lines[0],
                            amount,
                            quantity: back,
                            words: `${back} EA of Item CASED came back`,
                        },
                    ]);
                    await w.post(`${ns}operation.${staff_held_money_js_1.CREDIT}_action_issue`, draft.id);
                }
            });
            await t.test('the serial that came back is named, not the others', async () => {
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope.runtime, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope.runtime, 'staff-owner'), agent_world_js_1.COMPANY);
                const serials = ['S-1', 'S-2', 'S-3', 'S-4', 'S-5'];
                const drill = await w.item('DRILL', '5', serials);
                const order = await w.order('Serials', [drill, '5', '100', 'EA']);
                const [line] = order.lines;
                const slip = await w.ship(order.id, {
                    quantities: serials.map((trackingNumber) => ({
                        lineId: line,
                        quantity: '1',
                        trackingNumber,
                    })),
                });
                const invoice = await w.billed(order.id);
                const number = `${ns}field.${return_credit_world_js_1.STOCK.slipLineEntityId.split('entity.')[1]}_lot_or_serial`;
                const out = await w.rows(`SELECT record_id::text AS id, "${w.column(number.slice((ns + 'field.').length))}" AS number
             FROM ${w.table(return_credit_world_js_1.STOCK.slipLineEntityId)} WHERE ${w.link(`custom_${return_credit_world_js_1.STOCK.stem}_slip_lines_parent`)}=$1`, [slip]);
                for (const serial of ['S-2', 'S-4']) {
                    await w.backLines(order.id, slip, [
                        [out.find((one) => one.number === serial).id, '1'],
                    ]);
                    await w.done(w.draftCredit(order.id));
                    const draft = await drafted(invoice.id);
                    strict_1.default.deepEqual(draft.lines.map((l) => [l.quantity, l.amount, l.words]), [['1', '20', `1 EA of Item DRILL came back (number ${serial})`]]);
                    await w.post(`${ns}operation.${staff_held_money_js_1.CREDIT}_action_issue`, draft.id);
                }
            });
        }
        finally {
            await runtime.close();
        }
    });
});
