"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-236 (estimate 75 s)
/**
 * UNIVERSAL-CALCULATIONS-1 on PostgreSQL: three owner formulas, typed in the
 * Customize formula editor's syntax and placed through `addDerivedValue`,
 * stored by the server's evaluator on create and edit:
 *
 *   weekend rental (a line): weekend days, billable weekdays with a minimum
 *     duration, gross, the header's customer discount, net (half even)
 *   commission (a record): a percent of the margin, zero on a loss
 *   labour (a record): regular hours x rate plus overtime at 1.5 after 8
 *
 * and the amounts a released record holds never move. Each silent-harm
 * assertion names its control (test/evidence/UNIVERSAL-CALCULATIONS-1.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const universal_calculations_fixture_js_1 = require("../helpers/universal-calculations-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)}`;
const column = (fieldId) => (0, storage_js_1.physicalNameFor)('column', fieldId);
(0, node_test_1.default)('UNIVERSAL-CALCULATIONS-1: owner formulas store exact, half-even amounts; a lookup stays in its company; a released amount never moves', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('universal-calculations', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const authored = (0, universal_calculations_fixture_js_1.calculationsAuthored)();
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'universal-calculations', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, customization.customPermissionBindings(authored)),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const outcomeOf = async (run) => {
                try {
                    return await run();
                }
                catch (error) {
                    return { code: error.code };
                }
            };
            const header = async (values, legalEntityId = agent_world_js_1.COMPANY) => {
                const result = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId,
                    values: {
                        [(0, universal_calculations_fixture_js_1.h)('name')]: 'Contract',
                        [(0, universal_calculations_fixture_js_1.h)('currency')]: 'USD',
                        ...values,
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            let number = 0;
            const RENTAL = {
                [(0, universal_calculations_fixture_js_1.l)('start')]: '2026-12-18', // Friday
                [(0, universal_calculations_fixture_js_1.l)('end')]: '2026-12-21', // Monday
                [(0, universal_calculations_fixture_js_1.l)('minimum_days')]: '5',
                [(0, universal_calculations_fixture_js_1.l)('weekday_rate')]: '40.35',
                [(0, universal_calculations_fixture_js_1.l)('weekend_rate')]: '25',
            };
            const line = (headerId, legalEntityId = agent_world_js_1.COMPANY) => world.invoke('custom_rental_contract_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId,
                values: {
                    [(0, universal_calculations_fixture_js_1.l)('line_number')]: String(++number),
                    [(0, universal_calculations_fixture_js_1.l)('item')]: 'Lift',
                    ...RENTAL,
                },
                relations: { [universal_calculations_fixture_js_1.PARENT]: headerId },
            });
            const stored = async (entityId, recordId) => {
                const record = await world.read(entityId === universal_calculations_fixture_js_1.LINES
                    ? 'custom_rental_contract_lines'
                    : 'custom_rental_contract', recordId);
                return Object.fromEntries(Object.entries(record.values).map(([key, value]) => [
                    key,
                    canonical(value),
                ]));
            };
            const editHeader = async (recordId, patch) => {
                const current = await world.read('custom_rental_contract', recordId);
                return world.invoke('custom_rental_contract_update', {
                    recordId,
                    expectedRevision: current.revision,
                    patch,
                });
            };
            const contract = await header({
                [(0, universal_calculations_fixture_js_1.h)('customer_discount')]: '10',
                [(0, universal_calculations_fixture_js_1.h)('revenue')]: '1000.5',
                [(0, universal_calculations_fixture_js_1.h)('cost')]: '600.25',
                [(0, universal_calculations_fixture_js_1.h)('commission_rate')]: '0.1',
                [(0, universal_calculations_fixture_js_1.h)('hours')]: '10.5',
                [(0, universal_calculations_fixture_js_1.h)('labour_rate')]: '30.33',
            });
            const created = await line(contract.recordId);
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const lineId = created.readBack.recordId;
            await t.test('the weekend rental stores half even, and the editor preview shows the stored value', async () => {
                const values = await stored(universal_calculations_fixture_js_1.LINES, lineId);
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('weekend_days')], '2');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('billable_weekdays')], '3');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('rental_gross')], '171.05');
                // 171.05 x 0.9 = 153.945: half even 153.94, never 153.95.
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('rental_net')], '153.94', 'rounding drift: the stored rental net is not half even');
                const parsed = customization.parseFormula('round([Rental gross] - [Rental gross] * [Discount share], 2, half_even)', universal_calculations_fixture_js_1.LINE_PICKER);
                strict_1.default.equal(parsed.status, 'parsed');
                const preview = customization.previewFormula(parsed.term, { precision: 18, scale: 2 }, {
                    [(0, universal_calculations_fixture_js_1.l)('rental_gross')]: String(values[(0, universal_calculations_fixture_js_1.l)('rental_gross')]),
                    [(0, universal_calculations_fixture_js_1.l)('discount_share')]: String(values[(0, universal_calculations_fixture_js_1.l)('discount_share')]),
                });
                strict_1.default.deepEqual(preview, { status: 'value', value: values[(0, universal_calculations_fixture_js_1.l)('rental_net')] }, 'rounding drift: the preview differs from the stored amount');
            });
            await t.test('commission and labour store on the record from its own fields', async () => {
                const values = await stored(universal_calculations_fixture_js_1.CONTRACT, contract.recordId);
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('margin')], '400.25');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('commission')], '40.02');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('regular_hours')], '8');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('overtime_hours')], '2.5');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('labour')], '356.39');
                const loss = await header({
                    [(0, universal_calculations_fixture_js_1.h)('revenue')]: '100',
                    [(0, universal_calculations_fixture_js_1.h)('cost')]: '150',
                    [(0, universal_calculations_fixture_js_1.h)('commission_rate')]: '0.1',
                });
                const lossValues = await stored(universal_calculations_fixture_js_1.CONTRACT, loss.recordId);
                strict_1.default.equal(lossValues[(0, universal_calculations_fixture_js_1.h)('margin')], '-50');
                strict_1.default.equal(lossValues[(0, universal_calculations_fixture_js_1.h)('commission')], '0');
            });
            await t.test('a quotient under round stores the owner mode, rounded once (1.00 / 8 half even 0.12; 2.00 / 3 down 0.66)', async () => {
                const eighth = await header({ [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '1' });
                const values = await stored(universal_calculations_fixture_js_1.CONTRACT, eighth.recordId);
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.h)('eighth_share')], '0.12', 'double rounding: the stored quotient is not half even');
                const third = await header({ [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '2' });
                const thirds = await stored(universal_calculations_fixture_js_1.CONTRACT, third.recordId);
                strict_1.default.equal(thirds[(0, universal_calculations_fixture_js_1.h)('third_share')], '0.66', 'double rounding: the stored quotient is not rounded down');
                const parsed = customization.parseFormula('round([Split amount] / 8, 2, half_even)', universal_calculations_fixture_js_1.HEADER_PICKER);
                strict_1.default.deepEqual(customization.previewFormula(parsed.term, { precision: 18, scale: 2 }, { [(0, universal_calculations_fixture_js_1.h)('split_amount')]: '1.00' }), { status: 'value', value: values[(0, universal_calculations_fixture_js_1.h)('eighth_share')] }, 'rounding drift: the preview differs from the stored quotient');
            });
            await t.test('a draft edit recalculates in dependency order, in the same commit', async () => {
                const edited = await editHeader(contract.recordId, {
                    [(0, universal_calculations_fixture_js_1.h)('customer_discount')]: '20',
                    [(0, universal_calculations_fixture_js_1.h)('hours')]: '6',
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                const values = await stored(universal_calculations_fixture_js_1.LINES, lineId);
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('discount_share')], '0.2');
                strict_1.default.equal(values[(0, universal_calculations_fixture_js_1.l)('rental_net')], '136.84');
                const head = await stored(universal_calculations_fixture_js_1.CONTRACT, contract.recordId);
                strict_1.default.equal(head[(0, universal_calculations_fixture_js_1.h)('overtime_hours')], '0');
                strict_1.default.equal(head[(0, universal_calculations_fixture_js_1.h)('labour')], '181.98');
            });
            await t.test("a formula's header lookup never reads another company's record", async () => {
                const second = (0, node_crypto_1.randomUUID)();
                const company = await world.invoke('legal_entity_create', {
                    recordId: second,
                    values: {
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_code`]: 'CALC-B',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_status`]: `${line_totals_fixture_js_1.NS}:option.legal_entity_status_active`,
                    },
                });
                strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
                const foreign = await header({ [(0, universal_calculations_fixture_js_1.h)('customer_discount')]: '50' }, second);
                const crossed = await outcomeOf(() => line(foreign.recordId));
                strict_1.default.deepEqual(crossed, { code: 'MODULE_DERIVED_HEADER_NOT_FOUND' }, "a formula read another company's customer discount");
                const rows = await pool.query(`SELECT count(*)::int AS n FROM ${table(universal_calculations_fixture_js_1.LINES)}
                  WHERE ${column(`${universal_calculations_fixture_js_1.PARENT}/target-record-id`)} = $1`, [foreign.recordId]);
                strict_1.default.equal(rows.rows[0]?.n, 0);
            });
            await t.test('a released record keeps its amounts: no edit recalculates them', async () => {
                const before = await stored(universal_calculations_fixture_js_1.CONTRACT, contract.recordId);
                const lineBefore = await stored(universal_calculations_fixture_js_1.LINES, lineId);
                const current = await world.read('custom_rental_contract', contract.recordId);
                const released = await world.invoke('custom_rental_contract_action_release', {
                    recordId: contract.recordId,
                    expectedRevision: current.revision,
                });
                strict_1.default.equal(released.outcome, 'succeeded', JSON.stringify(released));
                const headerEdit = await outcomeOf(() => editHeader(contract.recordId, {
                    [(0, universal_calculations_fixture_js_1.h)('customer_discount')]: '30',
                    [(0, universal_calculations_fixture_js_1.h)('labour_rate')]: '99',
                }));
                strict_1.default.notEqual(headerEdit.outcome, 'succeeded', `a released record was recalculated: ${JSON.stringify(headerEdit)}`);
                const lineRecord = await world.read('custom_rental_contract_lines', lineId);
                const lineEdit = await outcomeOf(() => world.invoke('custom_rental_contract_lines_update', {
                    recordId: lineId,
                    expectedRevision: lineRecord.revision,
                    patch: { [(0, universal_calculations_fixture_js_1.l)('weekday_rate')]: '99' },
                }));
                strict_1.default.notEqual(lineEdit.outcome, 'succeeded', `a released record's line was recalculated: ${JSON.stringify(lineEdit)}`);
                const after = await stored(universal_calculations_fixture_js_1.CONTRACT, contract.recordId);
                const lineAfter = await stored(universal_calculations_fixture_js_1.LINES, lineId);
                strict_1.default.equal(after[(0, universal_calculations_fixture_js_1.h)('labour')], before[(0, universal_calculations_fixture_js_1.h)('labour')]);
                strict_1.default.equal(after[(0, universal_calculations_fixture_js_1.h)('commission')], before[(0, universal_calculations_fixture_js_1.h)('commission')]);
                strict_1.default.equal(lineAfter[(0, universal_calculations_fixture_js_1.l)('rental_net')], lineBefore[(0, universal_calculations_fixture_js_1.l)('rental_net')], "a released record's amount changed on recalculation");
            });
        }
        finally {
            await runtime.close();
        }
    });
});
