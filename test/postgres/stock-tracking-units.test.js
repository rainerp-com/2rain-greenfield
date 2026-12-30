"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-322 (estimate 353 s)
/**
 * LOT-SERIAL-2: a booked record leaves and comes back under its own number,
 * and part of an owner-built slip comes back under the number it left with.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
(0, node_test_1.default)('LOT-SERIAL-2 units: a booked unit moves under its own number', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-tracking-units', async ({ connection, pool }) => {
        const booking = (0, index_js_1.draftStockedBooking)(customization_fixture_js_1.firstPartyAuthored, 'Visit', {
            record: 'Tool',
            itemLink: 'Stock item',
            homeLink: 'Kept at',
            outLink: 'Out at',
            // UNIT-EXCHANGE-1: see the exchange below.
            exchange: true,
        });
        strict_1.default.ok(booking);
        // BATCH-258: the same stock, drawn by "New record with a booked period".
        const hires = (0, index_js_1.draftBookedRecord)(customization_fixture_js_1.firstPartyAuthored, {
            label: 'Hire',
            customer: { target: `${line_stock_world_js_1.NS}entity.party`, label: 'Customer' },
            booked: { newLabel: 'Lift' },
            stock: {
                itemLink: 'Stock item',
                homeLink: 'Kept at',
                outLink: 'Out at',
            },
        });
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'stock-tracking-units', { before: [booking, hires], lineStock: false });
        try {
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
            const drill = await (0, tracked_documents_js_1.itemsOf)(w)('unit', 'DRILL');
            await (0, tracked_documents_js_1.comesIn)(w.world, drill, w.van, [
                ['D-1', '1'],
                ['D-2', '1'],
                ['D-3', '1'],
            ]);
            const held = (id) => (0, tracked_documents_js_1.ledger)(pool, id, w.van);
            await t.test('LOT-SERIAL-2 units booking: the unit leaves and returns under its own number', async () => {
                const tool = async (name, type = 'tool') => {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    w.succeeded(await w.world.invoke(`custom_${type}_create`, {
                        recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: { [`${line_stock_world_js_1.NS}field.custom_${type}_name`]: name },
                        relations: {
                            [`${line_stock_world_js_1.NS}relation.custom_${type}_stock_item`]: drill,
                            [`${line_stock_world_js_1.NS}relation.custom_${type}_kept_at`]: w.van,
                            [`${line_stock_world_js_1.NS}relation.custom_${type}_out_at`]: out,
                        },
                    }));
                    return recordId;
                };
                const place = (await w.world.read('location', w.van)).values;
                const out = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('location_create', {
                    recordId: out,
                    values: {
                        ...Object.fromEntries(Object.entries(place).filter(([, v]) => v !== null)),
                        [`${line_stock_world_js_1.NS}field.location_code`]: 'OUT-1',
                        [`${line_stock_world_js_1.NS}field.location_name`]: 'Out',
                    },
                    relations: {},
                }));
                const wall = (hours) => new Intl.DateTimeFormat('sv-SE', {
                    timeZone: 'America/Edmonton',
                    dateStyle: 'short',
                    timeStyle: 'short',
                })
                    .format(new Date(Date.now() + hours * 3_600_000))
                    .replace(' ', 'T');
                const book = async (unit, hiredBy) => {
                    const [host, role] = hiredBy
                        ? ['custom_hire', 'lift']
                        : ['custom_visit', 'tool'];
                    const field = (name) => `${line_stock_world_js_1.NS}field.${host}_${name}`;
                    const at = (hours) => ({
                        schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
                        civil: wall(hours),
                    });
                    const visit = (0, node_crypto_1.randomUUID)();
                    w.succeeded(await w.world.invoke(`${host}_create`, {
                        recordId: visit,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [field('name')]: 'Visit',
                            ...(hiredBy && {
                                [field('currency')]: 'CAD',
                                [field('starts_at')]: at(0),
                                [field('ends_at')]: at(5),
                            }),
                        },
                        relations: hiredBy
                            ? { [`${line_stock_world_js_1.NS}relation.${host}_customer`]: hiredBy }
                            : {},
                    }));
                    const press = async (verb, args) => {
                        const stock = verb === 'start' || verb === 'return' || verb === 'exchange'
                            ? await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => w.app.runtime.operationGateway.previewUnitStock(view, `${line_stock_world_js_1.NS}operation.${host}_${role}_${verb}`, visit, String(args.bookingId), agent_world_js_1.COMPANY, args.replacementResourceId))
                            : null;
                        return (await w.world.invoke(`${host}_${role}_${verb}`, {
                            recordId: visit,
                            expectedRevision: (await w.world.read(host, visit))
                                .revision,
                            arguments: { ...args, ...stock?.arguments },
                        })).capabilityResult;
                    };
                    const hold = await press('hold', {
                        resourceId: unit,
                        quantity: '1',
                        interval: {
                            kind: 'now',
                            end: wall(5),
                        },
                    });
                    const { bookingId } = hold;
                    const confirmed = await press('confirm', {
                        bookingId,
                        bookingRevision: hold.revision,
                    });
                    return {
                        start: () => press('start', {
                            bookingId,
                            bookingRevision: confirmed.revision,
                            reason: null,
                        }),
                        exchange: (bookingRevision, other) => press('exchange', {
                            bookingId,
                            bookingRevision,
                            replacementResourceId: other,
                            reason: null,
                        }),
                        back: (bookingRevision) => press('return', {
                            bookingId,
                            bookingRevision,
                            reason: null,
                        }),
                    };
                };
                const two = await tool('d-2');
                const visit = await book(two);
                const gone = await visit.start();
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2@out': '1',
                    'D-3': '1',
                });
                await visit.back(gone.revision);
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2': '1',
                    'D-3': '1',
                });
                // Renamed while it is out: it comes back as what left.
                const renamed = await tool('d-3');
                // UNIT-EXCHANGE-1: each of the two moves under its own number.
                const changed = await book(two);
                const taken = await changed.start();
                const { revision: now } = await changed.exchange(taken.revision, renamed);
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2': '1',
                    'D-3@out': '1',
                });
                await changed.back(now);
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2': '1',
                    'D-3': '1',
                });
                const trip = await book(renamed);
                const away = await trip.start();
                const { revision } = await w.world.read('custom_tool', renamed);
                w.succeeded(await w.world.invoke('custom_tool_update', {
                    recordId: renamed,
                    expectedRevision: revision,
                    patch: { [`${line_stock_world_js_1.NS}field.custom_tool_name`]: 'D-1' },
                }));
                await trip.back(away.revision);
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2': '1',
                    'D-3': '1',
                });
                // Its number is not one of this item's: nothing leaves.
                const stranger = await book(await tool('D-77'));
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(stranger.start()), /INVENTORY_STOCK_NEGATIVE/u);
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2': '1',
                    'D-3': '1',
                });
                // BATCH-257: one order holds D-1 and another D-2. D-2's Hand
                // over names the order that holds D-2, not every order that
                // holds one of these drills.
                const customer = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('party_create', {
                    recordId: customer,
                    values: {
                        [`${line_stock_world_js_1.NS}field.party_name`]: 'Harbour',
                        [`${line_stock_world_js_1.NS}field.party_number`]: 'C-1',
                    },
                    relations: {},
                }));
                w.succeeded(await w.world.invoke('party_role_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [`${line_stock_world_js_1.NS}field.party_role_kind`]: `${line_stock_world_js_1.NS}option.customer`,
                        [`${line_stock_world_js_1.NS}field.party_role_status`]: `${line_stock_world_js_1.NS}option.active`,
                    },
                    relations: { [`${line_stock_world_js_1.NS}relation.party_role_party`]: customer },
                }));
                const reserve = async (number) => {
                    const sale = await (0, arrange_js_1.salesOrder)(w.world, customer, [
                        { item: drill, quantity: '1', price: '25.00' },
                    ]);
                    const { recordId } = await w.world.create('reservation', {
                        item_id: drill,
                        location_id: w.van,
                        number: `RSV-${number}`,
                        quantity: '1',
                        reason: 'Arranged',
                        state: `${line_stock_world_js_1.NS}option.reservation_state_draft`,
                        tracking_number: number,
                        unit_id: 'EA',
                    }, { order_line: sale.lines[0] });
                    const press = async (verb) => w.succeeded(await w.world.invoke(`reservation_${verb}`, {
                        recordId,
                        expectedRevision: (await w.world.read('reservation', recordId)).revision,
                    }));
                    await press('reserve');
                    return { order: sale.number, letGo: () => press('release') };
                };
                const [first, second] = [
                    await reserve('D-1'),
                    await reserve('D-2'),
                ];
                const wanted = await book(await tool('ｄ-2'));
                const said = await (0, tracked_documents_js_1.refused)(wanted.start());
                strict_1.default.match(said, /^INVENTORY_UNIT_RESERVED/u);
                strict_1.default.ok(said.includes(`its stock there is reserved for sales order ${second.order}. Nothing was moved.`), 'Hand over names an order that reserved another number: ' +
                    said);
                strict_1.default.ok(!said.includes(first.order));
                await second.letGo();
                await wanted.start();
                strict_1.default.deepEqual(await held(drill), {
                    'D-1': '1',
                    'D-2@out': '1',
                    'D-3': '1',
                });
                // BATCH-258 (BOOKED-STAGES-1): the other form draws the unit's
                // Name as its number too; a Name that is no number moves nothing.
                const hired = await book(await tool('D-3', 'lift'), customer);
                const gone3 = await hired.start();
                const during = await held(drill);
                strict_1.default.equal(during['D-3@out'], '1', JSON.stringify(during));
                await hired.back(gone3.revision);
                strict_1.default.equal((await held(drill))['D-3'], '1');
                const unnamed = await book(await tool('Blue lift', 'lift'), customer);
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(unnamed.start()), /INVENTORY_STOCK_NEGATIVE/u);
                strict_1.default.equal((await held(drill))['D-3'], '1');
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('LOT-SERIAL-2 units part: part of a slip comes back under the number of the line it names', { timeout: 600_000 }, async () => (0, document_stock_world_js_1.withStockDocuments)('partNumbered', async (w) => {
    const scope = { tenantId: w.scope.t, environmentId: w.scope.e };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(w.pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(w.pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
    const seeded = (await w.world.read('item', w.item)).values;
    const paint = (0, node_crypto_1.randomUUID)();
    const created = await w.world.invoke('item_create', {
        recordId: paint,
        values: {
            ...Object.fromEntries(Object.entries(seeded).filter(([key, value]) => value !== null && !key.startsWith(`${line_stock_world_js_1.NS}derived_`))),
            [w.field('item_sku')]: 'PAINT-P',
            [w.field('item_tracking')]: `${line_stock_world_js_1.NS}option.item_tracking_batch`,
        },
        relations: {},
    });
    strict_1.default.equal(created.outcome, 'succeeded');
    await (0, tracked_documents_js_1.comesIn)(w.world, paint, w.location, [
        ['P-1', '10'],
        ['P-2', '10'],
    ]);
    const slip = await w.draft('7', { quantity: '4', cost: w.cost }, false, paint, w.cost, ['P-1', 'P-2']);
    strict_1.default.equal((await w.post(await w.review(slip.id))).outcome, 'succeeded');
    const held = () => (0, tracked_documents_js_1.ledger)(w.pool, paint, w.location);
    strict_1.default.deepEqual(await held(), { 'P-1': '3', 'P-2': '6' });
    const returnOp = w.f.fullReturn.operation.operationId;
    const back = await w.createReturn(slip.id, new Date().toISOString(), [
        { line: slip.rows[1].id, quantity: '3' },
    ]);
    const review = await w.review(back, returnOp);
    strict_1.default.deepEqual(review.review.rows.map((r) => r.includes('P-2')), [true]);
    strict_1.default.equal((await w.post(review, (0, node_crypto_1.randomUUID)(), review.grant, returnOp)).outcome, 'succeeded');
    strict_1.default.deepEqual(await held(), { 'P-1': '3', 'P-2': '9' });
}));
