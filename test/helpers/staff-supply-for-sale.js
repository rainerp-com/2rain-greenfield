"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishSupplyForSale = publishSupplyForSale;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_fresh_inflow_js_1 = require("./staff-fresh-inflow.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
const from_blank_journey_js_1 = require("./from-blank-journey.js");
const staff_record_pages_js_1 = require("./staff-record-pages.js");
const ns = 'northstar.app:';
const order = 'custom_source_requests';
const receipt = 'custom_arrivals';
const receive = receipt + '_action_receive_stock';
// Published after the sale and collection designs, or first of all where the
// application brings in no goods at a cost of its own. No stock is carried over
// from another tenant, release, or supplied purchase operation.
async function publishSupplyForSale(f, session, 
/** Null: published first, before anything takes goods at a cost. */
takeOperationId, probes = true) {
    const { pool, tenantId, environmentId, handle, active } = session;
    const { grant } = await (0, staff_fresh_inflow_js_1.publishInflowDesign)(f, session, 'booked', false, probes);
    const released = await active();
    strict_1.default.deepEqual(released.flows.map((flow) => flow.settledStockOperationId).sort(), [
        ns + 'operation.' + receive,
        ...(takeOperationId ? [takeOperationId] : []),
    ].sort(), 'the final release lost one side of stock');
    for (const id of [
        order + '_create',
        order + '_lines_create',
        order + '_action_open',
        receipt + '_create',
        receipt + '_read',
        receipt + '_lines_create',
        receipt + '_lines_read',
        receipt + '_action_mark_ready',
        receive,
    ])
        await grant(ns + 'permission.' + id);
    return async (books, item, check, 
    // OWNER-JOURNEYS-3: every entry, step and the receipt on the signed-in
    // pages, its preview read from the page.
    pages) => {
        const scope = [tenantId, environmentId, f.company];
        const movements = async () => (await pool.query(`SELECT movement_id, operation_id, source_entity_id, source_record_id, source_line_id,
        cost_object_entity_id, cost_object_record_id, item_id, location_id, base_unit_id,
        effect, trim_scale(quantity_delta)::text AS quantity
       FROM platform.inventory_movement_facts
       WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`, scope)).rows;
        strict_1.default.deepEqual(await movements(), [], 'stock existed before the first receipt');
        const operationId = ns + 'operation.' + receive;
        const confirmedMovement = async (id, line, request) => {
            const stored = await movements();
            strict_1.default.equal(stored.length, 1, 'expected exactly one confirmed incoming movement');
            const movement = stored[0].movement_id;
            strict_1.default.deepEqual(stored, [
                {
                    movement_id: movement,
                    operation_id: operationId,
                    source_entity_id: ns + 'entity.' + receipt,
                    source_record_id: id,
                    source_line_id: line,
                    cost_object_entity_id: ns + 'entity.' + order,
                    cost_object_record_id: request,
                    item_id: item,
                    location_id: f.locationId,
                    base_unit_id: 'EA',
                    effect: 'receive',
                    quantity: '10',
                },
            ], 'the opening stock came from another route');
            await check(0, 0, 10);
            return movement;
        };
        if (pages) {
            const { request, id, line } = await enterSupplyOnPages(f, pages, item, check);
            await books.enable(operationId);
            await pages.record('Arrivals', id);
            const received = await pages.command('Receive stock', operationId);
            strict_1.default.ok(received.preview, 'Receive stock showed no preview');
            // OWNER-JOURNEYS-4: each value under its heading; records by the label a person reads.
            (0, staff_record_pages_js_1.assertColumns)(received.preview.columns, staff_record_pages_js_1.RECEIVE_PREVIEW_COLUMNS);
            (0, staff_record_pages_js_1.assertShownRows)(received.preview.rows, [
                [
                    'Seal kit (PART-AX19)',
                    'North depot (NORTH)',
                    '10',
                    'EA',
                    'Purchase 1',
                    'CAD 2.5',
                    'complete',
                    'CAD 25.00',
                    '0/1',
                ],
            ], 'the receipt page did not show the value of the actual price');
            await check(10, 0, 0);
            strict_1.default.deepEqual(await movements(), [], 'the preview moved stock');
            await received.confirm();
            await received.retry();
            return confirmedMovement(id, line, request);
        }
        const { create, invoke } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
        const supplier = await create('party', {
            number: 'S-01',
            name: 'Supplier A',
        });
        const request = await create(order, { name: 'Purchase 1', currency: 'CAD' }, { location: f.locationId, supplier });
        const requestLine = await create(order + '_lines', {
            description: 'Ten pieces',
            line_number: '1',
            requested: '10',
            unit: 'EA',
            unit_rate: '3',
            amount: '30',
        }, { parent: request, product: item });
        await invoke(order + '_action_open', {
            recordId: request,
            expectedRevision: 1,
        });
        await check(10, 0, 0);
        const id = (0, node_crypto_1.randomUUID)();
        const day = new Date();
        day.setUTCDate(day.getUTCDate() - 1);
        await invoke(receipt + '_create', {
            recordId: id,
            legalEntityId: f.company,
            values: {
                [ns + 'field.' + receipt + '_name']: 'Delivery 1',
                [ns + 'field.' + receipt + '_currency']: 'CAD',
                [ns + 'field.' + receipt + '_received_at']: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: day.toISOString().slice(0, 10) + 'T12:00',
                },
            },
            relations: {
                [ns + 'relation.' + receipt + '_location']: f.locationId,
                [ns + 'relation.' + receipt + '_source']: request,
            },
        });
        const line = await create(receipt + '_lines', {
            description: 'Ten pieces',
            line_number: '1',
            arrived: '10',
            unit_cost: '2.5',
            unit: 'EA',
        }, {
            parent: id,
            product: item,
            stock_location: f.locationId,
            origin: requestLine,
        });
        await invoke(receipt + '_action_mark_ready', {
            recordId: id,
            expectedRevision: 1,
        });
        await books.enable(operationId);
        const { entry, operationGateway, operationMediation } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const { review, grant: approval } = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, id, f.company));
        strict_1.default.deepEqual(review.rows, [
            [
                // UI-GAPS-1: the review names the item, location and request.
                'Seal kit (PART-AX19)',
                'North depot (NORTH)',
                '10',
                'EA',
                'Purchase 1',
                'CAD 2.5',
                'complete',
                'CAD 25.00',
                '0/1',
            ],
        ], 'the reviewed value did not follow the actual price');
        await check(10, 0, 0);
        strict_1.default.deepEqual(await movements(), [], 'preparation moved stock');
        const command = {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            confirmationGrant: approval,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        };
        const post = () => entry.run({}, (view) => operationGateway.invoke(view, command, operationMediation.issueInvocation(view, 'UI')));
        const posted = await post();
        strict_1.default.equal(posted.outcome, 'succeeded');
        strict_1.default.ok(posted.trust?.invocationId);
        strict_1.default.deepEqual((await post()).trust, posted.trust, 'receipt posted twice');
        return confirmedMovement(id, line, request);
    };
}
/** OWNER-JOURNEYS-3: the supplier, the request and the delivery on pages. */
async function enterSupplyOnPages(f, pages, item, check) {
    const supplier = await pages.createRecord('Customers and suppliers', {
        party_number: 'S-01',
        party_name: 'Supplier A',
    });
    const here = { search: 'North depot', id: f.locationId };
    const product = { search: 'Seal kit', id: item };
    const request = await pages.enterDocument('Source requests', order, {
        values: { name: 'Purchase 1', currency: 'CAD' },
        links: {
            location: here,
            supplier: { search: 'Supplier A', id: supplier },
        },
    }, [
        {
            values: {
                description: 'Ten pieces',
                requested: '10',
                unit: 'EA',
                unit_rate: '3',
                amount: '30',
            },
            links: { product },
        },
    ]);
    const [requestLine] = await (0, from_blank_journey_js_1.linesOf)(f, order, request);
    strict_1.default.ok(requestLine, 'the request line was not saved');
    await pages.record('Source requests', request);
    await pages.step('Open', ns + 'operation.' + order + '_action_open');
    await check(10, 0, 0);
    const id = await pages.enterDocument('Arrivals', receipt, {
        values: {
            name: 'Delivery 1',
            currency: 'CAD',
            received_at: (0, from_blank_journey_js_1.yesterdayNoon)(),
        },
        links: { location: here, source: { search: 'Purchase 1', id: request } },
    }, [
        {
            values: {
                description: 'Ten pieces',
                arrived: '10',
                unit_cost: '2.5',
                unit: 'EA',
            },
            links: {
                product,
                stock_location: here,
                origin: { search: 'Ten pieces', id: requestLine },
            },
        },
    ]);
    const [line] = await (0, from_blank_journey_js_1.linesOf)(f, receipt, id);
    strict_1.default.ok(line, 'the delivery line was not saved');
    await pages.record('Arrivals', id);
    await pages.step('Mark ready', ns + 'operation.' + receipt + '_action_mark_ready');
    return { request, id, line };
}
