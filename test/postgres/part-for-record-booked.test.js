"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-408 (estimate 305 s)
/**
 * PART-FOR-JOB-1, review round 1: a unit that is booked is not free on the
 * shelf. Five are on hand and a booking holds one, so a record that needs five
 * is short of one: the same one its own Take is refused.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const ordered_for_read_js_1 = require("../../packages/postgres-provider/src/ordered-for-read.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
(0, node_test_1.default)('PART-FOR-JOB-1: what a booking keeps back is not free for a record', { timeout: 900_000 }, async () => {
    const stocked = (0, unit_stock_fixture_js_1.costedUnitStock)();
    const orders = (0, part_for_record_designs_js_1.withOrders)(stocked.app);
    const ordering = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.withGoodsBack)((0, part_for_record_designs_js_1.changed)(orders, (0, part_for_record_designs_js_1.orderingChange)(orders, 'custom_visit'))), {
        kind: 'extendLifecycle',
        entity: (0, part_for_record_designs_js_1.entity)('custom_visit'),
        states: [],
        transitions: [],
        editableIn: ['Started'],
    });
    const release = (0, unit_stock_fixture_js_1.unitStockRelease)({
        ...ordering,
        package: { ...ordering.package, provenance: 'firstParty' },
    });
    await (0, agent_world_js_1.withAgentWorlds)('part-for-record-booked', async (worlds) => {
        const world = await worlds.fresh('part-for-record-booked', release);
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const login = new URL(world.databaseUrl);
        login.username = 'north_star_runtime';
        const reader = new pg_1.default.Pool({ connectionString: login.href, max: 4 });
        try {
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
            const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`)).rows[0].id;
            const work = (0, unit_stock_costs_js_1.costedStockWork)({
                world,
                admin,
                supplier,
                take: stocked.take,
                back: stocked.back,
            });
            const [yard, out] = [await u.location('Yard'), await u.location('Out')];
            const item = await work.newItem();
            await work.receive(item, yard);
            await work.takeOut(item, yard, '15');
            await u.confirmedVisit(await u.unitOf(yard, out, item));
            const { recordId } = await world.create('custom_visit', {
                name: 'Parts',
            });
            await world.invoke(`${unit_stock_fixture_js_1.VISIT_LINES}_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [`${agent_world_js_1.NS}:field.${unit_stock_fixture_js_1.VISIT_LINES}_line_number`]: '1',
                    [`${agent_world_js_1.NS}:field.${unit_stock_fixture_js_1.VISIT_LINES}_qty`]: '5',
                },
                relations: {
                    [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_parent`]: recordId,
                    [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_item`]: item,
                    [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_take_from`]: yard,
                },
            });
            const gateway = world.runtime.queryGateway;
            const page = (hidden) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => (0, ordered_for_read_js_1.orderedForRead)({
                previewEligibility: (...asked) => gateway.previewEligibility(...asked),
                invoke: (v, request) => request.queryId === hidden
                    ? Promise.reject(new Error('denied'))
                    : gateway.invoke(v, request),
            }, reader).forRecord(view, agent_world_js_1.COMPANY, {
                entityId: (0, part_for_record_designs_js_1.entity)('custom_visit'),
                recordId,
            })));
            const supply = await page();
            strict_1.default.ok(supply?.status === 'ready', JSON.stringify(supply));
            strict_1.default.deepEqual([supply.shelfRead, supply.lines.map((l) => [l.owed, l.toOrder])], [true, [['5', '1']]], 'a booked unit is counted as free on the shelf');
            // Who may not read the units is told no shelf at all.
            const blind = await page(`${agent_world_js_1.NS}:query.custom_equipment_list`);
            strict_1.default.ok(blind?.status === 'ready', JSON.stringify(blind));
            strict_1.default.deepEqual([blind.shelfRead, blind.lines.map((l) => l.toOrder)], [false, ['5']]);
            await strict_1.default.rejects(world.invoke('custom_visit_action_begin', {
                recordId,
                expectedRevision: (await world.read('custom_visit', recordId))
                    .revision,
            }), { code: 'INVENTORY_STOCK_BOOKED' });
            // BATCH-260, with BOOKED-NUMBER-1: 3 of the booked item arrive for a
            // record's line and 1 goes back. The rule that keeps the booked unit
            // back reads the hold in the transaction that writes and lowers it.
            const other = await work.newItem();
            const liveSupplier = (await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} WHERE archived_at IS NULL LIMIT 1`)).rows[0].id;
            const shelf = await u.location('Shelf');
            const act = async (type, id, local) => world.invoke(`${type}_action_${local}`, {
                recordId: id,
                expectedRevision: (await world.read(type, id)).revision,
            });
            const post = async (operation, id) => (await work.reviewed(`${agent_world_js_1.NS}:operation.${operation}`, id))();
            // Everything is dated yesterday: a cost is fixed in the order of time.
            const at = (time) => ({
                schemaVersion: 'northstar.date-time-value/v1',
                civil: `${(0, part_for_record_designs_js_1.companyDay)(-1)}T${time}`,
            });
            const link = u.storage.relations
                .find((r) => r.sourceEntityId === (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`) &&
                r.targetEntityId === (0, part_for_record_designs_js_1.entity)(unit_stock_fixture_js_1.VISIT_LINES))
                .relationId.slice(`${agent_world_js_1.NS}:relation.${part_for_record_designs_js_1.ORDER}_lines_`.length);
            const entry = { line_number: '1', description: 'Entry', unit: 'EA' };
            /** Ordered and received, for the line of a record or for nobody. */
            const arrives = async (time, quantity, of) => {
                const order = await world.create(part_for_record_designs_js_1.ORDER, { name: `Order ${time}`, currency: 'CAD' }, { supplier: liveSupplier, location: shelf });
                const { recordId: orderLine } = await world.create(`${part_for_record_designs_js_1.ORDER}_lines`, { ...entry, requested: quantity, unit_rate: '4', amount: '4' }, {
                    parent: order.recordId,
                    product: other,
                    ...(of && { [link]: of }),
                });
                await act(part_for_record_designs_js_1.ORDER, order.recordId, 'open');
                const truck = await world.create(part_for_record_designs_js_1.ARRIVAL, { name: `Truck ${time}`, currency: 'CAD', received_at: at(time) }, { source: order.recordId, location: shelf });
                const { recordId: came } = await world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, { ...entry, arrived: quantity, unit_cost: '4' }, {
                    parent: truck.recordId,
                    product: other,
                    origin: orderLine,
                    stock_location: shelf,
                });
                await act(part_for_record_designs_js_1.ARRIVAL, truck.recordId, 'mark_ready');
                await post(`${part_for_record_designs_js_1.ARRIVAL}_action_receive_stock`, truck.recordId);
                return { truck: truck.recordId, orderLine, came };
            };
            await arrives('10:00', '1');
            await u.confirmedVisit(await u.unitOf(shelf, out, other));
            const visit = await world.create('custom_visit', { name: 'Three' });
            const { recordId: line } = await world.create(unit_stock_fixture_js_1.VISIT_LINES, { line_number: '1', qty: '3' }, { parent: visit.recordId, item: other, take_from: shelf });
            const { truck, orderLine, came } = await arrives('12:00', '3', line);
            const reservation = u.storage.entities.find((e) => e.entityId === (0, part_for_record_designs_js_1.entity)('reservation'));
            const column = (name) => pg_1.default.escapeIdentifier(reservation.columns.find((c) => c.canonicalFieldId === `${agent_world_js_1.NS}:field.reservation_${name}`).physicalName);
            const heldNow = async (of = line) => (await admin.query(`SELECT trim_scale(coalesce(sum(${column('quantity')}),0))::text AS quantity
                 FROM ${u.table('reservation')}
                WHERE ${column('held_for_line')}=$1 AND ${column('state')}=$2`, [of, `${agent_world_js_1.NS}:option.reservation_state_active`])).rows[0].quantity;
            strict_1.default.deepEqual([await heldNow(), await u.onHand(shelf, other)], ['3', 4]);
            const sent = await world.create(part_for_record_designs_js_1.SENT, { name: 'Return', sent_back_at: at('13:00') }, { arrival: truck });
            await world.create(`${part_for_record_designs_js_1.SENT}_lines`, { ...entry, quantity: '1' }, { parent: sent.recordId, arrival_line: came, order_line: orderLine });
            await act(part_for_record_designs_js_1.SENT, sent.recordId, 'mark_ready');
            await post(`${part_for_record_designs_js_1.SENT}_action_move_goods`, sent.recordId);
            strict_1.default.deepEqual([await heldNow(), await u.onHand(shelf, other)], ['2', 3], 'what went back is still held beside the booked unit');
            // TAKEN-LINE-1: a part added to a record that is under way already. 5
            // are on hand and 1 is booked: 4 are held, and the save goes through.
            const underWay = await world.create('custom_visit', { name: 'Later' });
            await act('custom_visit', underWay.recordId, 'begin');
            const { recordId: added } = await world.create(unit_stock_fixture_js_1.VISIT_LINES, { line_number: '1', qty: '5' }, { parent: underWay.recordId, item, take_from: yard });
            strict_1.default.equal(await heldNow(added), '4', 'a line saved beside a booked unit holds what the booking keeps');
        }
        finally {
            await reader.end();
            await admin.end();
            await world.close();
        }
    });
});
