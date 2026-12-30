"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.keptBy = exports.wallTime = void 0;
exports.withBookedNumbers = withBookedNumbers;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
const postgres_js_1 = require("./postgres.js");
const tracked_documents_js_1 = require("./tracked-documents.js");
const tracked_stock_world_js_1 = require("./tracked-stock-world.js");
/** Wall time in the company's calendar, `hours` from now, as a person types it. */
const wallTime = (hours) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(new Date(Date.now() + hours * 3_600_000))
    .replace(' ', 'T');
exports.wallTime = wallTime;
/** "Which work may use it": a Tool suits the Visit that has its name. Advice
 * only, so any Visit may still book any Tool. */
function toolSuitsVisit(booking) {
    const booked = (0, index_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [booking]);
    strict_1.default.equal(booked.status, 'applied');
    const offers = (0, index_js_1.customizationTargets)(booked.authored).bookingRules;
    return (0, index_js_1.draftResourceEligibility)(offers, {
        kind: 'declareResourceEligibility',
        eligibility: {
            action: 'declare',
            holdOperationId: `${line_stock_world_js_1.NS}operation.custom_visit_tool_hold`,
            condition: {
                source: 'candidate',
                required: false,
                fieldId: `${line_stock_world_js_1.NS}field.custom_tool_name`,
                workFields: [`${line_stock_world_js_1.NS}field.custom_visit_name`],
            },
        },
    });
}
/**
 * BOOKED-NUMBER-1: one company that follows lots and serials, whose Visits book
 * Tools that are also stock, whose repair orders take stock on their lines, and
 * whose own purchase and sales pages are pressed over HTTP.
 */
async function withBookedNumbers(slug, work, { rule = false, more = [], } = {}) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const booking = (0, index_js_1.draftStockedBooking)(customization_fixture_js_1.firstPartyAuthored, 'Visit', {
            record: 'Tool',
            itemLink: 'Stock item',
            homeLink: 'Kept at',
            outLink: 'Out at',
            exchange: true,
        });
        strict_1.default.ok(booking);
        const line = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, slug, {
            before: [booking, ...(rule ? [toolSuitsVisit(booking)] : []), ...more],
        });
        try {
            await work(await bookedNumberWorld(line, pool));
        }
        finally {
            await line.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function bookedNumberWorld(line, pool) {
    const { world, succeeded } = line;
    const place = (await world.read('location', line.van)).values;
    const location = async (code) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        succeeded(await world.invoke('location_create', {
            recordId,
            values: {
                ...Object.fromEntries(Object.entries(place).filter(([, value]) => value !== null)),
                [`${line_stock_world_js_1.NS}field.location_code`]: code,
                [`${line_stock_world_js_1.NS}field.location_name`]: code,
            },
            relations: {},
        }));
        return recordId;
    };
    const [yard, out] = [await location('YARD'), await location('OUT')];
    const party = (0, node_crypto_1.randomUUID)();
    succeeded(await world.invoke('party_create', {
        recordId: party,
        values: {
            [`${line_stock_world_js_1.NS}field.party_name`]: 'Harbour',
            [`${line_stock_world_js_1.NS}field.party_number`]: 'C-1',
        },
        relations: {},
    }));
    for (const role of ['customer', 'supplier'])
        succeeded(await world.invoke('party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [`${line_stock_world_js_1.NS}field.party_role_kind`]: `${line_stock_world_js_1.NS}option.${role}`,
                [`${line_stock_world_js_1.NS}field.party_role_status`]: `${line_stock_world_js_1.NS}option.active`,
            },
            relations: { [`${line_stock_world_js_1.NS}relation.party_role_party`]: party },
        }));
    /** The same doors `trackedStockWorld` presses in the order entry company. */
    const pages = await (0, tracked_stock_world_js_1.trackedStockWorld)({
        app: line.app,
        pool,
        scope: agent_world_js_1.COMPANY,
        location: yard,
        customer: party,
        invoke: (local, input, idempotencyKey = (0, node_crypto_1.randomUUID)(), actor = 'manager') => world.invoke(local, input, { idempotencyKey, actor }),
        create: async (local, values, relations = {}, scoped = true, recordId = (0, node_crypto_1.randomUUID)()) => scoped
            ? world.create(local, values, relations, recordId)
            : succeeded(await world.invoke(`${local}_create`, {
                recordId,
                values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    `${line_stock_world_js_1.NS}field.${local}_${name}`,
                    value,
                ])),
                relations: {},
            })),
    });
    const tool = async (name, item, at = yard) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        succeeded(await world.invoke('custom_tool_create', {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [`${line_stock_world_js_1.NS}field.custom_tool_name`]: name },
            relations: {
                [`${line_stock_world_js_1.NS}relation.custom_tool_stock_item`]: item,
                [`${line_stock_world_js_1.NS}relation.custom_tool_kept_at`]: at,
                [`${line_stock_world_js_1.NS}relation.custom_tool_out_at`]: out,
            },
        }));
        return recordId;
    };
    const rename = async (unit, name) => succeeded(await world.invoke('custom_tool_update', {
        recordId: unit,
        expectedRevision: (await world.read('custom_tool', unit)).revision,
        patch: { [`${line_stock_world_js_1.NS}field.custom_tool_name`]: name },
    }));
    /** A Visit called `name` whose booking of `unit` is confirmed. */
    const book = async (unit, name = 'Visit', interval = { kind: 'now', end: (0, exports.wallTime)(5) }, confirm = true, relations = {}) => {
        const visit = (0, node_crypto_1.randomUUID)();
        succeeded(await world.invoke('custom_visit_create', {
            recordId: visit,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [`${line_stock_world_js_1.NS}field.custom_visit_name`]: name },
            relations,
        }));
        let revision = 0;
        let bookingId = '';
        const press = async (verb, args) => {
            const booked = bookingId
                ? { bookingId, bookingRevision: revision, ...args }
                : args;
            const stock = ['start', 'return', 'exchange'].includes(verb)
                ? await line.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => line.app.runtime.operationGateway.previewUnitStock(view, `${line_stock_world_js_1.NS}operation.custom_visit_tool_${verb}`, visit, bookingId, agent_world_js_1.COMPANY, args.replacementResourceId))
                : null;
            const done = (await world.invoke(`custom_visit_tool_${verb}`, {
                recordId: visit,
                expectedRevision: (await world.read('custom_visit', visit)).revision,
                arguments: { ...booked, ...stock?.arguments },
            })).capabilityResult;
            ({ bookingId, revision } = done);
        };
        await press('hold', { resourceId: unit, quantity: '1', interval });
        if (confirm)
            await press('confirm', {});
        return {
            visit,
            handOver: () => press('start', { reason: null }),
            giveBack: () => press('return', { reason: null }),
            /** UNIT-EXCHANGE-1: another unit for the one that is out. */
            exchange: (other) => press('exchange', { replacementResourceId: other, reason: null }),
            cancel: () => press('cancel', { reason: 'released' }),
            move: (days) => press('change_interval', { interval: days }),
        };
    };
    /** One stock document of the supplied adjustment or transfer, one line. */
    const move = async (kind, item, number, quantity, from, to) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'MOVE',
            reason_narrative: 'Moved',
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
            type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_${kind}`,
        }, {}, recordId);
        await world.create('inventory_transaction_line', {
            item_id: item,
            ...(from && { from_location_id: from }),
            ...(to && { to_location_id: to }),
            line_number: '1',
            quantity,
            unit_id: 'EA',
            ...(number !== null && { tracking_number: number }),
        }, { transaction: recordId });
        return () => world.invoke('inventory_transaction_post', {
            recordId,
            expectedRevision: 1,
        });
    };
    /** One adjustment that takes one of each number from the yard. */
    const slip = async (item, numbers) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'MOVE',
            reason_narrative: 'Moved',
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
            type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_adjustment`,
        }, {}, recordId);
        for (const [index, number] of numbers.entries())
            await world.create('inventory_transaction_line', {
                item_id: item,
                from_location_id: yard,
                line_number: String(index + 1),
                quantity: '-1',
                unit_id: 'EA',
                tracking_number: number,
            }, { transaction: recordId });
        return () => world.invoke('inventory_transaction_post', {
            recordId,
            expectedRevision: 1,
        });
    };
    /** An order line's hold, made and reserved. */
    const reserve = async (item, number, quantity = '1', at = yard) => {
        const sale = await pages.sell([[item, quantity]]);
        const { recordId } = await world.create('reservation', {
            item_id: item,
            location_id: at,
            number: `RSV-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
            quantity,
            reason: 'Arranged',
            state: `${line_stock_world_js_1.NS}option.reservation_state_draft`,
            tracking_number: number,
            unit_id: 'EA',
        }, { order_line: sale.lines[0] });
        const press = async (verb) => succeeded(await world.invoke(`reservation_${verb}`, {
            recordId,
            expectedRevision: (await world.read('reservation', recordId))
                .revision,
        }));
        await press('reserve');
        return { recordId, sale, letGo: () => press('release') };
    };
    /** A shipment of one order line, posted without the page's own look. */
    const ship = async (sale, reservation, item, number, quantity = '1', at = yard) => {
        const header = await world.create('shipment', {
            state: `${line_stock_world_js_1.NS}option.shipment_state_draft`,
            kind: `${line_stock_world_js_1.NS}option.shipment_kind_initial`,
            effective_at: new Date().toISOString(),
            location_id: at,
            ...arrange_js_1.SHIP_TO,
            external_reference: null,
            reason_code: 'SHIP',
            reason_narrative: 'Arranged',
            carrier: 'Northline Freight',
            shipping_reference_kind: `${line_stock_world_js_1.NS}option.shipment_shipping_reference_kind_tracking`,
            shipping_reference: `TRK-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        }, { order: sale.orderId });
        await world.create('shipment_line', {
            line_number: '1',
            item_id: item,
            quantity,
            unit_id: 'EA',
            reversal_of_movement_id: null,
            tracking_number: number,
        }, {
            shipment: header.recordId,
            order_line: sale.lines[0],
            reservation,
        });
        return () => world.invoke('shipment_post', {
            recordId: header.recordId,
            expectedRevision: header.revision,
        });
    };
    return {
        line,
        world,
        pool,
        pages,
        yard,
        out,
        location,
        tool,
        rename,
        book,
        move,
        slip,
        reserve,
        ship,
        held: (item, home = yard) => (0, tracked_documents_js_1.ledger)(pool, item, home),
    };
}
/** Refused because a booking keeps this very number, in these words. */
const keptBy = (number, words, details = {}) => (error) => {
    const e = error;
    strict_1.default.equal(e.code, 'INVENTORY_STOCK_BOOKED', String(error));
    strict_1.default.equal(e.details?.trackingNumber, number, 'the number itself is judged: ' + e.message);
    strict_1.default.match(e.message, words);
    for (const [key, value] of Object.entries(details))
        strict_1.default.equal(e.details?.[key], value, key);
    return true;
};
exports.keptBy = keptBy;
