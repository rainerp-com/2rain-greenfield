"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-300 (estimate 363 s)
/**
 * STOCK-DIMENSIONS-1 on PostgreSQL, through the Customize service a person
 * uses: a record type built in Customize whose lines take stock in a unit
 * the person enters. Two cases of four leave stock as eight each, through
 * the same slip a person confirms; half a case and an unknown unit are
 * refused before anything is stored. A work order is a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const stock_dimensions_fixture_js_1 = require("../helpers/stock-dimensions-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_speed_answers_js_1 = require("../helpers/stock-speed-answers.js");
const NS = 'northstar.app:';
const LINES = 'work_order_lines';
const SLIP = (0, line_stock_fixture_js_1.ent)(`${LINES}_stock_slip`);
const SLIP_LINES = (0, line_stock_fixture_js_1.ent)(`${LINES}_stock_slip_lines`);
const TAKE = `custom_${LINES}_stock_draft_take`;
const ISSUE = `${NS}operation.custom_${LINES}_stock_slip_take`;
(0, node_test_1.default)('STOCK-DIMENSIONS-1: lines entered in cases take each from stock through a confirmed slip', { timeout: 1_200_000 }, async () => {
    // STOCK-SPEED-1: the stock functions as they stood say the same of cases.
    const twins = (0, stock_speed_answers_js_1.answersBeforeAndNow)(false);
    await (0, postgres_js_1.withEphemeralPostgres)('stock-dimensions', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'stock-dimensions', { lineStock: false });
        try {
            await w.ship((0, stock_dimensions_fixture_js_1.sellingUnitHost)());
            // NOT A PRODUCT PATH (see the packet record): a release with a
            // quantity entry is verified under live grants, and Customize
            // grants a release's new permissions only after verification, so
            // the new Unit conversion read would be refused at activation.
            // The fixture grants exactly the new permissions first, as the
            // local demo does right after verification.
            const permissionsOf = (chain) => {
                const applied = (0, line_stock_fixture_js_1.applyChain)(chain);
                strict_1.default.equal(applied.status, 'applied');
                return applied.authored.permissions;
            };
            const before = new Set(permissionsOf([(0, stock_dimensions_fixture_js_1.sellingUnitHost)()]).map((p) => p.permissionId));
            const added = (0, current_policy_js_1.currentPolicyBindingsFromPermissions)(permissionsOf([(0, stock_dimensions_fixture_js_1.sellingUnitHost)(), (0, stock_dimensions_fixture_js_1.sellingUnitMember)()]).filter((p) => !before.has(p.permissionId)));
            const identities = await (0, composed_application_runtime_js_1.ensureScope)(pool, 'stock-dimensions', 'production');
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, identities.runtime, added);
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, identities.manager, added, 'local-demo-manager');
            await w.ship((0, stock_dimensions_fixture_js_1.sellingUnitMember)());
            twins.begin();
            // The world's storage plan predates these types; names are derived.
            const table = (entityId) => `north_star_module."${(0, storage_js_1.physicalNameFor)('table', entityId)}"`;
            const column = (_entityId, fieldId) => `"${(0, storage_js_1.physicalNameFor)('column', fieldId)}"`;
            const relation = (relationId) => `"${(0, storage_js_1.physicalNameFor)('column', `${relationId}/target-record-id`)}"`;
            const create = async (operation, values, relations = {}, company = true) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke(operation, {
                    recordId,
                    ...(company ? { legalEntityId: agent_world_js_1.COMPANY } : {}),
                    values,
                    relations,
                }));
                return recordId;
            };
            const unit = (code) => create('custom_unit_create', {
                [(0, line_stock_fixture_js_1.fld)('unit_code')]: code,
                [(0, line_stock_fixture_js_1.fld)('unit_name')]: code,
                [(0, line_stock_fixture_js_1.fld)('unit_places')]: '0',
            }, {}, false);
            const base = await unit(w.baseUnit);
            const caseUnit = await unit('CS');
            await create('custom_unit_conversion_create', {
                [(0, line_stock_fixture_js_1.fld)('unit_conversion_name')]: 'Case of 4',
                [(0, line_stock_fixture_js_1.fld)('unit_conversion_stock_units')]: '4',
                [(0, line_stock_fixture_js_1.fld)('unit_conversion_entered_units')]: '1',
            }, {
                [(0, line_stock_fixture_js_1.rel)('unit_conversion_from_unit')]: caseUnit,
                [(0, line_stock_fixture_js_1.rel)('unit_conversion_to_unit')]: base,
                [(0, line_stock_fixture_js_1.rel)('unit_conversion_item')]: w.item,
            });
            const order = await create('custom_work_order_create', { [(0, line_stock_fixture_js_1.fld)('work_order_name')]: 'WO-1' }, { [(0, line_stock_fixture_js_1.rel)('work_order_take_from')]: w.van });
            let n = 0;
            const line = (quantity, code) => ({
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_stock_fixture_js_1.fld)(`${LINES}_line_number`)]: String(++n),
                    [(0, line_stock_fixture_js_1.fld)(`${LINES}_description`)]: 'Filters',
                    [(0, line_stock_fixture_js_1.fld)(`${LINES}_entered_qty`)]: quantity,
                    [(0, line_stock_fixture_js_1.fld)(`${LINES}_entered_unit`)]: code,
                },
                relations: {
                    [(0, line_stock_fixture_js_1.rel)(`${LINES}_parent`)]: order,
                    [(0, line_stock_fixture_js_1.rel)(`${LINES}_item`)]: w.item,
                },
            });
            const lineId = w.succeeded(await w.world.invoke(`custom_${LINES}_create`, line('2', 'CS'))).recordId;
            const stored = (await pool.query(`SELECT trim_scale(${column((0, line_stock_fixture_js_1.ent)(LINES), (0, line_stock_fixture_js_1.fld)(`${LINES}_qty`))})::text AS quantity,
                      ${column((0, line_stock_fixture_js_1.ent)(LINES), (0, line_stock_fixture_js_1.fld)(`${LINES}_stock_unit`))} AS unit
                 FROM ${table((0, line_stock_fixture_js_1.ent)(LINES))} WHERE record_id = $1`, [lineId])).rows[0];
            strict_1.default.deepEqual(stored, { quantity: '8', unit: w.baseUnit }, 'two cases of four were not stored as eight in the stock unit');
            for (const [quantity, code, expected] of [
                ['0.5', 'CS', 'UNIT_CONVERSION_NOT_EXACT'],
                ['2', 'BOX', 'UNIT_CONVERSION_UNAVAILABLE'],
            ])
                await strict_1.default.rejects(w.world.invoke(`custom_${LINES}_create`, line(quantity, code)), (e) => e.code === expected, `${quantity} ${code} was stored`);
            const stockBefore = await w.onHand();
            w.succeeded(await w.world.invoke(TAKE, { recordId: order }));
            strict_1.default.equal(await w.onHand(), stockBefore, 'Take moved stock by itself');
            const slip = (await pool.query(`SELECT record_id::text AS id FROM ${table(SLIP)}
                WHERE ${relation((0, line_stock_fixture_js_1.rel)(`${LINES}_stock_slip_work_order`))} = $1`, [order])).rows;
            strict_1.default.equal(slip.length, 1);
            const slipLines = (await pool.query(`SELECT trim_scale(${column(SLIP_LINES, (0, line_stock_fixture_js_1.fld)(`${LINES}_stock_slip_lines_quantity`))})::text AS quantity,
                      ${column(SLIP_LINES, (0, line_stock_fixture_js_1.fld)(`${LINES}_stock_slip_lines_unit`))} AS unit
                 FROM ${table(SLIP_LINES)}
                WHERE ${relation((0, line_stock_fixture_js_1.rel)(`${LINES}_stock_slip_lines_parent`))} = $1`, [slip[0].id])).rows;
            strict_1.default.deepEqual(slipLines, [{ quantity: '8', unit: w.baseUnit }]);
            const posted = await w.post(await w.review(slip[0].id, ISSUE), ISSUE);
            strict_1.default.equal(posted.outcome, 'succeeded', JSON.stringify(posted));
            strict_1.default.equal(await w.onHand(), stockBefore - 8, 'two cases did not leave stock as eight each');
            twins.same({ check: 1, finish: 1 });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME).finally(() => twins.stop());
});
