"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.writableColumns = void 0;
exports.unitStockWorld = unitStockWorld;
/**
 * UNIT-STOCK-1: the arrangement the custody suites share. Every step a person
 * takes goes through the runtime's own gateways; `admin` only reads.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
/** The columns a copied row may carry: a generated one cannot be written. */
const writableColumns = async (db, table) => (await db.query(`SELECT string_agg(quote_ident(attname),',') AS names FROM pg_attribute
        WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`, [table])).rows[0].names;
exports.writableColumns = writableColumns;
async function unitStockWorld(world, admin, 
/** UNIT-STOCK-2: the Visit's role, and what its Equipment is made with. */
made = { role: 'rental', values: { status: (0, booking_rule_fixture_js_1.statusValue)('ready') } }) {
    const item = (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.notebook);
    const zone = (await admin.query('SELECT time_zone FROM platform.inventory_tenant_calendars')).rows[0].time_zone;
    const storage = (await admin.query('SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers LIMIT 1')).rows[0].plan;
    /** Wall time in the business zone, as a person types it. */
    const local = (hours) => {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
            timeZone: zone,
            hourCycle: 'h23',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
        })
            .formatToParts(new Date(Date.now() + hours * 3_600_000))
            .map((p) => [p.type, p.value]));
        return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
    };
    // Items and locations are the tenant's; a unit and its stock are a company's.
    const location = async (name) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await world.invoke('location_create', {
            recordId,
            values: {
                [`${agent_world_js_1.NS}:field.location_code`]: `L-${recordId.slice(0, 8)}`,
                [`${agent_world_js_1.NS}:field.location_name`]: name,
                [`${agent_world_js_1.NS}:field.location_type`]: `${agent_world_js_1.NS}:option.warehouse`,
            },
            relations: {},
        });
        return recordId;
    };
    const unitOf = async (from, out, of = item) => (await world.create('custom_equipment', { name: `U-${(0, node_crypto_1.randomUUID)().slice(0, 6)}`, ...made.values }, {
        stock_item: of,
        available_at: from,
        out_at: out,
    })).recordId;
    const table = (local) => 'north_star_module.' +
        pg_1.default.escapeIdentifier(storage.entities.find((e) => e.entityId === `${agent_world_js_1.NS}:entity.${local}`)
            .physicalTableName);
    const onHand = async (at, of = item) => {
        const movement = storage.entities.find((e) => e.factStorage);
        const c = movement.factStorage.fieldColumns;
        const { rows } = await admin.query(`SELECT coalesce(sum(${pg_1.default.escapeIdentifier(c.quantityDelta)}),0)::float8::text AS n FROM ${table('inventory_movement')}
      WHERE legal_entity_id=$1 AND ${pg_1.default.escapeIdentifier(c.itemId)}=$2 AND ${pg_1.default.escapeIdentifier(c.locationId)}=$3`, [agent_world_js_1.COMPANY, of, at]);
        return Number(rows[0].n);
    };
    const transfers = async (booking) => (await admin.query(`SELECT g.reviewed#>>'{custody,phase}' AS phase, m.effect, m.location_id::text AS location
         FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE g.consumed_at IS NOT NULL AND g.reviewed#>>'{custody,bookingId}'=$1 ORDER BY phase DESC, effect DESC`, [booking])).rows;
    const booked = async (booking) => (await admin.query('SELECT state,revision FROM platform.booking_commitments WHERE booking_id=$1', [booking])).rows[0];
    /** What the review page shows for this press, read as the person's page
     * does. Null when it moves no stock. */
    const review = (visit, verb, booking) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => world.runtime.operationGateway.previewUnitStock(view, `${agent_world_js_1.NS}:operation.custom_visit_${made.role}_${verb}`, visit, booking, agent_world_js_1.COMPANY));
    /** A visit whose booking of `unit` is confirmed and covers this moment. */
    async function confirmedVisit(unit) {
        const visit = (await world.create('custom_visit', { name: 'Visit' }))
            .recordId;
        const press = async (verb, args, options = {}) => {
            const { unreviewed, ...sent } = options;
            // A press that cannot be reviewed is still sent: the executor refuses it.
            const reviewed = (verb === 'start' || verb === 'return') &&
                !unreviewed &&
                !('stockItem' in args)
                ? await review(visit, verb, String(args.bookingId)).catch(() => null)
                : null;
            return (await world.invoke(`custom_visit_${made.role}_${verb}`, {
                recordId: visit,
                expectedRevision: (await world.read('custom_visit', visit))
                    .revision,
                arguments: { ...args, ...reviewed?.arguments },
            }, sent)).capabilityResult;
        };
        const held = await press('hold', {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'now', end: local(6) },
        });
        const confirmed = await press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        const bookingId = held.bookingId;
        return {
            visit,
            bookingId,
            revision: confirmed.revision,
            press,
            handOver: (idempotencyKey = (0, node_crypto_1.randomUUID)(), revision = confirmed.revision) => press('start', { bookingId, bookingRevision: revision, reason: null }, { idempotencyKey }),
            giveBack: (revision, idempotencyKey = (0, node_crypto_1.randomUUID)()) => press('return', { bookingId, bookingRevision: revision, reason: null }, { idempotencyKey }),
        };
    }
    async function stockedUnit() {
        const from = await location('Yard');
        const out = await location('Out with customers');
        const unit = await unitOf(from, out);
        await (0, arrange_js_1.openingStock)(world, item, from, '1');
        return { from, out, unit };
    }
    const sides = async (s) => [
        await onHand(s.from),
        await onHand(s.out),
    ];
    return {
        booked,
        confirmedVisit,
        item,
        local,
        location,
        onHand,
        review,
        sides,
        stockedUnit,
        storage,
        table,
        transfers,
        unitOf,
    };
}
