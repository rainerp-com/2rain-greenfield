"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNIT = void 0;
exports.withPostingsWorld = withPostingsWorld;
/**
 * HISTORY-1: the built-in documents that post stock, and a booked unit that is
 * stock and has stages of its own, each with its changes on its page. Every
 * step goes through the served operations; only the people's names are put in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const field_value_format_js_1 = require("../../apps/web/src/field-value-format.js");
const record_changes_js_1 = require("../../apps/web/src/record-changes.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const change_history_world_js_1 = require("./change-history-world.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const unit_stock_fixture_js_1 = require("./unit-stock-fixture.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
exports.UNIT = booking_rule_fixture_js_1.equipmentId;
const entity = (local) => `${agent_world_js_1.NS}:entity.${local}`;
async function withPostingsWorld(run) {
    const release = (0, unit_stock_fixture_js_1.unitStockRelease)((0, unit_stock_fixture_js_1.unitStockDefinition)(true, false, false, [
        {
            kind: 'declareLifecycle',
            entity: exports.UNIT,
            initial: 'Available',
            states: [
                { label: 'Available', role: 'success' },
                { label: 'In repair', role: 'blocked' },
            ],
            transitions: [
                { label: 'Send to repair', from: 'Available', to: 'In repair' },
                { label: 'Back in service', from: 'In repair', to: 'Available' },
            ],
        },
        ...[
            exports.UNIT,
            ...[
                'goods_receipt',
                'shipment',
                'stock_count',
                'inventory_transaction',
            ].map(entity),
        ].map((shown) => ({
            kind: 'declareChangeHistory',
            entity: shown,
            show: true,
        })),
    ].map(line_stock_fixture_js_1.parse)));
    await (0, agent_world_js_1.withAgentWorlds)('history-postings', async (worlds) => {
        const world = await worlds.fresh('history', release);
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const as = (actor, read) => world.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, read);
        try {
            for (const actor of ['buyer', 'manager']) {
                const [tenant, environment, principal] = await as(actor, (view) => Promise.resolve([
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                ]));
                await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,$5,'attended','active')`, [tenant, environment, principal, (0, node_crypto_1.randomBytes)(32), change_history_world_js_1.PEOPLE[actor]]);
            }
            await run({
                world,
                admin,
                units: await (0, unit_stock_world_js_1.unitStockWorld)(world, admin),
                told: (entityId, recordId) => as('manager', async (view) => {
                    const found = await world.runtime.recordChanges(view, agent_world_js_1.COMPANY, { entityId, recordId }, true);
                    strict_1.default.ok(found && found !== 'withheld', String(found));
                    const { rows, notes } = (0, record_changes_js_1.changeWords)(view, found, field_value_format_js_1.displayFieldValue);
                    return { cells: rows.map(({ cells }) => cells.slice(1)), notes };
                }),
                step: async (local, action, recordId, actor = 'manager') => {
                    const { revision } = await world.read(local, recordId);
                    const result = await world.invoke(`${local}_${action}`, { recordId, expectedRevision: revision }, { actor });
                    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                },
            });
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
}
