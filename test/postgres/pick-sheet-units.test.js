"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-700 (estimate 240 s)
/**
 * PICK-LIST-1 on PostgreSQL: a box of twelve. One order is entered in boxes and
 * keeps its line in pieces, another keeps the box on its line; both count in
 * pieces, by the company's own conversion. Where nobody said how many a unit
 * is, it stands apart and nothing is guessed.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_dimensions_fixture_js_1 = require("../helpers/stock-dimensions-fixture.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
(0, node_test_1.default)('PICK-LIST-1: a box of twelve counts as twelve', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('pick-sheet-units', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'pick-sheet-units', { lineStock: false, before: [daily_stock_world_js_1.PICKS] });
        try {
            await w.ship({
                kind: 'addField',
                entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
                field: { label: 'Unit', type: 'text' },
            });
            await w.ship((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts', unit: true }));
            await w.ship((0, stock_dimensions_fixture_js_1.sellingUnitHost)());
            // As stock-dimensions-selling-unit: the fixture grants the new
            // permissions of the unit lists before the release is verified.
            const permissionsOf = (chain) => {
                const applied = (0, line_stock_fixture_js_1.applyChain)(chain);
                strict_1.default.equal(applied.status, 'applied');
                return applied.authored.permissions;
            };
            const before = new Set(permissionsOf([(0, stock_dimensions_fixture_js_1.sellingUnitHost)()]).map((p) => p.permissionId));
            const added = (0, current_policy_js_1.currentPolicyBindingsFromPermissions)(permissionsOf([(0, stock_dimensions_fixture_js_1.sellingUnitHost)(), (0, stock_dimensions_fixture_js_1.sellingUnitMember)()]).filter((p) => !before.has(p.permissionId)));
            const identities = await (0, composed_application_runtime_js_1.ensureScope)(pool, 'pick-sheet-units', 'production');
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, identities.runtime, added);
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, identities.manager, added, 'local-demo-manager');
            await w.ship((0, stock_dimensions_fixture_js_1.sellingUnitMember)());
            await w.reloadPlan();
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
            const piece = await unit(w.baseUnit);
            const box = await unit('BOX');
            const washer = await w.stockItem('WASHER', '30');
            await create('custom_unit_conversion_create', {
                [(0, line_stock_fixture_js_1.fld)('unit_conversion_name')]: 'Box of 12',
                [(0, line_stock_fixture_js_1.fld)('unit_conversion_stock_units')]: '12',
                [(0, line_stock_fixture_js_1.fld)('unit_conversion_entered_units')]: '1',
            }, {
                [(0, line_stock_fixture_js_1.rel)('unit_conversion_from_unit')]: box,
                [(0, line_stock_fixture_js_1.rel)('unit_conversion_to_unit')]: piece,
                [(0, line_stock_fixture_js_1.rel)('unit_conversion_item')]: washer,
            });
            const entered = await create('custom_work_order_create', { [(0, line_stock_fixture_js_1.fld)('work_order_name')]: 'Work 1' }, { [(0, line_stock_fixture_js_1.rel)('work_order_take_from')]: w.van });
            await create('custom_work_order_lines_create', {
                [(0, line_stock_fixture_js_1.fld)('work_order_lines_line_number')]: '1',
                [(0, line_stock_fixture_js_1.fld)('work_order_lines_entered_qty')]: '2',
                [(0, line_stock_fixture_js_1.fld)('work_order_lines_entered_unit')]: 'BOX',
            }, {
                [(0, line_stock_fixture_js_1.rel)('work_order_lines_parent')]: entered,
                [(0, line_stock_fixture_js_1.rel)('work_order_lines_item')]: washer,
            });
            const inUnit = async (name, qty, code) => {
                const made = await w.order(name, [
                    { description: 'Washers', qty, item: washer },
                ]);
                const recordId = made.lineIds[0];
                w.succeeded(await w.world.invoke('custom_repair_order_lines_update', {
                    recordId,
                    expectedRevision: (await w.world.read('custom_repair_order_lines', recordId)).revision,
                    patch: { [(0, line_stock_fixture_js_1.fld)('repair_order_lines_unit')]: code },
                }));
            };
            await inUnit('Repair 1', '1', 'BOX');
            await inUnit('Repair 2', '3', 'DRUM');
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList']);
            for (const [type, stages] of [
                ['work_order', []],
                ['repair_order', [`${line_stock_world_js_1.NS}state.custom_repair_order_open`]],
            ])
                strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(w.app.baseUrl, (0, line_stock_fixture_js_1.ent)(type), { stages })).status, 303, type);
            const html = await (await fetch((0, daily_stock_world_js_1.pickListUrl)(w.app.baseUrl), {
                headers: line_stock_world_js_1.MANAGER.headers,
            })).text();
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(html).map((row) => row.slice(1)), [
                [
                    'WASHER (WASHER)',
                    `36 ${w.baseUnit}`,
                    '30',
                    '6',
                    `Repair 1 takes 6 of 12 (change the line to ${w.baseUnit} before it is taken); Work 1 takes 24`,
                ],
                [
                    'WASHER (WASHER)',
                    '3 DRUM',
                    'Not known',
                    'Not known',
                    `Repair 2 needs 3 (change the line to ${w.baseUnit} before it is taken)`,
                ],
            ]);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /Of 1 item it is not known whether anything is short/u);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
