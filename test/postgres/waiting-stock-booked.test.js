"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-518 (estimate 260 s)
/**
 * WAITING-STOCK-1 on PostgreSQL: where units of an item are kept for booking,
 * what comes in is given to nobody by itself. A unit is recorded and booked
 * before it is here; the truck that brings it must not serve a line that
 * waits. At another place the same line gets what comes.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
(0, node_test_1.default)('WAITING-STOCK-1: what comes where units are booked is held for no line', { timeout: 900_000 }, async () => {
    const stocked = (0, unit_stock_fixture_js_1.costedUnitStock)();
    const orders = (0, part_for_record_designs_js_1.withOrders)(stocked.app);
    // A visit stands in its first step here: its lines wait there only because
    // the owner says so.
    const ordering = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(orders, (0, part_for_record_designs_js_1.orderingChange)(orders, 'custom_visit')), (0, part_for_record_designs_js_1.waitsChange)('Planned', 'custom_visit'));
    const release = (0, unit_stock_fixture_js_1.unitStockRelease)({
        ...ordering,
        package: { ...ordering.package, provenance: 'firstParty' },
    });
    await (0, agent_world_js_1.withAgentWorlds)('waiting-stock-booked', async (worlds) => {
        const world = await worlds.fresh('waiting-stock-booked', release);
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
            const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} WHERE archived_at IS NULL LIMIT 1`)).rows[0].id;
            const work = (0, unit_stock_costs_js_1.costedStockWork)({
                world,
                admin,
                supplier,
                take: stocked.take,
                back: stocked.back,
            });
            const [yard, shop, out] = [
                await u.location('Yard'),
                await u.location('Shop'),
                await u.location('Out'),
            ];
            const item = await work.newItem();
            // The unit is recorded in the yard and booked; its goods come later.
            await u.confirmedVisit(await u.unitOf(yard, out, item));
            const waits = async (place) => {
                const visit = await world.create('custom_visit', { name: 'Waits' });
                return (await world.create(unit_stock_fixture_js_1.VISIT_LINES, { line_number: '1', qty: '1' }, { parent: visit.recordId, item, take_from: place })).recordId;
            };
            const [inYard, inShop] = [await waits(yard), await waits(shop)];
            const entry = {
                line_number: '1',
                description: 'Entry',
                unit: 'EA',
            };
            const act = async (type, id, local) => world.invoke(`${type}_action_${local}`, {
                recordId: id,
                expectedRevision: (await world.read(type, id)).revision,
            });
            /** One is ordered for nobody and received at `place`. */
            const arrives = async (place) => {
                const order = await world.create(part_for_record_designs_js_1.ORDER, { name: 'Order', currency: 'CAD' }, { supplier, location: place });
                const { recordId: origin } = await world.create(`${part_for_record_designs_js_1.ORDER}_lines`, { ...entry, requested: '1', unit_rate: '4', amount: '4' }, { parent: order.recordId, product: item });
                await act(part_for_record_designs_js_1.ORDER, order.recordId, 'open');
                const truck = await world.create(part_for_record_designs_js_1.ARRIVAL, {
                    name: 'Truck',
                    currency: 'CAD',
                    received_at: {
                        schemaVersion: 'northstar.date-time-value/v1',
                        civil: `${(0, part_for_record_designs_js_1.companyDay)(-1)}T12:00`,
                    },
                }, { source: order.recordId, location: place });
                await world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, { ...entry, arrived: '1', unit_cost: '4' }, {
                    parent: truck.recordId,
                    product: item,
                    origin,
                    stock_location: place,
                });
                await act(part_for_record_designs_js_1.ARRIVAL, truck.recordId, 'mark_ready');
                await (await work.reviewed(`${agent_world_js_1.NS}:operation.${part_for_record_designs_js_1.ARRIVAL}_action_receive_stock`, truck.recordId))();
            };
            const reservation = u.storage.entities.find((e) => e.entityId === (0, part_for_record_designs_js_1.entity)('reservation'));
            const column = (name) => pg_1.default.escapeIdentifier(reservation.columns.find((c) => c.canonicalFieldId === `${agent_world_js_1.NS}:field.reservation_${name}`).physicalName);
            const heldFor = async (line) => (await admin.query(`SELECT trim_scale(coalesce(sum(${column('quantity')}),0))::text AS n
                 FROM ${u.table('reservation')}
                WHERE ${column('held_for_line')}=$1 AND ${column('state')}=$2`, [line, `${agent_world_js_1.NS}:option.reservation_state_active`])).rows[0].n;
            await arrives(yard);
            strict_1.default.equal(await u.onHand(yard, item), 1);
            strict_1.default.equal(await heldFor(inYard), '0', 'what came for a booked unit was held for a line that waits');
            await arrives(shop);
            strict_1.default.equal(await heldFor(inShop), '1');
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
});
