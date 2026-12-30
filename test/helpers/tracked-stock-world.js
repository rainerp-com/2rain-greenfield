"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.words = exports.trackingRefusal = exports.OTHER_PLACE = void 0;
exports.trackedStockWorld = trackedStockWorld;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const governed_storage_target_js_1 = require("./governed-storage-target.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const ns = 'northstar.app';
exports.OTHER_PLACE = '71000000-0000-4000-8000-000000000023';
const trackingRefusal = (code) => (error) => {
    strict_1.default.ok(error instanceof inventory_posting_error_js_1.InventoryPostingError && error.code === code, `expected ${code}, got ${String(error)}`);
    return true;
};
exports.trackingRefusal = trackingRefusal;
/**
 * LOT-SERIAL-2: one company that follows lots and serial numbers, driven the
 * way people drive it: records as the editor or the assistant saves them, and
 * the application's own Task pages over HTTP. Balances are read from the
 * movement ledger in PostgreSQL, never from a page.
 */
async function trackedStockWorld(f) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const movement = target.entities.find((entity) => entity.entityId === `${ns}:entity.inventory_movement`);
    const m = (name) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(movement, `inventory_movement_${name}`));
    const scope = {
        tenantId: f.app.runtime.identity.tenantId,
        environmentId: f.app.runtime.identity.environmentId,
    };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(f.pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(f.pool, scope, 'staff-owner'), f.scope);
    const item = async (mode, name) => (await f.create('item', {
        sku: `${name}-${(0, node_crypto_1.randomUUID)().slice(0, 6)}`,
        name,
        base_unit: 'EA',
        price_cad: '25',
        tracking: `${ns}:option.item_tracking_${mode}`,
        preferred_location_id: f.location,
    }, {}, false)).recordId;
    /** What the ledger holds of an item, by number: `{ 'L-1@main': '4' }`. */
    const stock = async (itemId) => Object.fromEntries((await f.pool.query(`SELECT coalesce(${m('tracking_number')}, '-') ||
                  CASE ${m('location_id')}::text WHEN $4 THEN '' ELSE '@other' END AS key,
                  trim_scale(sum(${m('quantity_delta')}))::text AS quantity
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
            WHERE tenant_id = $1 AND environment_id = $2 AND ${m('item_id')} = $3
              AND archived_at IS NULL
            GROUP BY 1 HAVING sum(${m('quantity_delta')}) <> 0 ORDER BY 1`, [scope.tenantId, scope.environmentId, itemId, f.location])).rows.map((row) => [row.key, row.quantity]));
    const movementsOf = async (source) => (await f.pool.query(`SELECT record_id::text AS id, ${m('tracking_number')} AS number,
                ${m('source_line')} AS line,
                trim_scale(${m('quantity_delta')})::text AS quantity
           FROM ${(0, fulfillment_js_1.fulfillmentTable)(movement)}
          WHERE tenant_id = $1 AND ${m('source_id')} = $2 ORDER BY 2`, [scope.tenantId, source])).rows;
    const operate = async (operation, record, actor) => {
        const result = await f.invoke(operation, { recordId: record.recordId, expectedRevision: record.revision }, (0, node_crypto_1.randomUUID)(), actor);
        strict_1.default.equal(result.outcome, 'succeeded', operation);
        return result;
    };
    // --- the application's pages ------------------------------------------------
    const page = async (at, form) => {
        const response = await fetch(at, {
            headers: {
                cookie: 'northstar-demo-actor=manager',
                'content-type': 'application/x-www-form-urlencoded',
            },
            redirect: 'manual',
            ...(form
                ? { method: 'POST', body: new URLSearchParams(form).toString() }
                : {}),
        });
        return { status: response.status, html: await response.text() };
    };
    const pageOf = (surface, query, parameters) => {
        const at = new URL(f.app.baseUrl);
        at.searchParams.set('surface', `${ns}:surface.${surface}`);
        at.searchParams.set(`${ns}:parameter.${query}_legal_entity_scope`, f.scope);
        for (const [name, value] of Object.entries(parameters))
            at.searchParams.set(name, value);
        return at.href;
    };
    const hidden = (html, name) => {
        const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
        strict_1.default.ok(value, `no ${name} in ${(0, exports.words)(html).slice(-1500)}`);
        return value;
    };
    /**
     * One Task: opened, filled, reviewed and confirmed. `fill` names its inputs
     * by their local id, a row's by `<input>@<row>`, a chosen lot's by
     * `<input>@<row>~<number>`.
     */
    const task = async (at, action, fill) => {
        const compositionAction = `${ns}:action.${action}`;
        const started = await page(at, { compositionAction });
        const common = {
            taskToken: hidden(started.html, 'taskToken'),
            compositionAction,
        };
        const typed = Object.fromEntries(Object.entries(fill).map(([name, value]) => [
            `${ns}:input.${name}`,
            value,
        ]));
        const review = await page(at, {
            ...common,
            taskStage: 'prepare',
            ...typed,
        });
        return {
            form: started.html,
            review: review.html,
            /** `more`: what the review itself asks, such as the day of a lot. */
            confirm: async (more = {}) => {
                const done = await page(at, {
                    ...common,
                    taskStage: 'confirm',
                    preparedId: hidden(review.html, 'preparedId'),
                    ...more,
                });
                return done.html;
            },
        };
    };
    // --- buying -----------------------------------------------------------------
    const buy = async (lines) => {
        const order = await f.create('purchase_order', {
            supplier_party_id: f.customer,
            order_date: new Date().toISOString(),
            expected_date: null,
            currency: 'CAD',
            notes: null,
            payment_terms: `${ns}:option.purchase_order_payment_terms_net_30`,
            receiving_location_id: f.location,
        });
        const ids = [];
        for (const [index, [itemId, quantity, price]] of lines.entries())
            ids.push((await f.create('purchase_order_line', {
                line_number: String(index + 1),
                item_id: itemId,
                ordered_quantity: quantity,
                unit_price: price,
            }, { order: order.recordId })).recordId);
        await operate('purchase_order_release', order);
        return { orderId: order.recordId, lines: ids };
    };
    const purchasePage = (orderId, selected) => {
        const receipts = `${ns}:dataset.purchasing_receipts`;
        return pageOf('purchase_order_detail', 'commercial_purchase_order_get', {
            record: orderId,
            ...(selected
                ? { dataset: receipts, selected, [`select:${receipts}`]: selected }
                : {}),
        });
    };
    // --- selling ----------------------------------------------------------------
    const sell = async (lines, release = true) => {
        const now = new Date().toISOString();
        const order = await f.create('sales_order', {
            customer_party_id: f.customer,
            order_date: now,
            requested_date: now,
            currency: 'CAD',
            notes: null,
            ship_to_name: 'Receiving dock',
            ship_to_street: '100 Industrial Way',
            ship_to_city: 'Calgary',
            ship_to_region: 'AB',
            ship_to_postal_code: 'T2P 0A1',
            ship_to_country: 'Canada',
        });
        const ids = [];
        for (const [index, [itemId, quantity]] of lines.entries())
            ids.push((await f.create('sales_order_line', {
                line_number: String(index + 1),
                item_id: itemId,
                ordered_quantity: quantity,
                unit_id: 'EA',
                unit_price: '25',
            }, { order: order.recordId })).recordId);
        if (release)
            await operate('sales_order_release', order);
        return { orderId: order.recordId, lines: ids };
    };
    const salesPage = (orderId) => pageOf('sales_order_detail', 'commercial_order_get', {
        record: orderId,
    });
    const entity = (local) => target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const link = (relation) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)(target.relations.find((value) => value.relationId === `${ns}:relation.${relation}`).relationColumn.physicalName);
    /** The order's posted shipment and the hold each of its lines shipped. */
    const lastShipment = async (orderId) => {
        const { rows } = await f.pool.query(`SELECT s.record_id::text AS shipment, l.record_id::text AS line,
              l.${link('shipment_line_reservation')}::text AS reservation
         FROM ${(0, fulfillment_js_1.fulfillmentTable)(entity('shipment'))} s
         JOIN ${(0, fulfillment_js_1.fulfillmentTable)(entity('shipment_line'))} l
           ON l.${link('shipment_line_shipment')} = s.record_id
        WHERE s.${link('shipment_order')} = $1`, [orderId]);
        return {
            shipmentId: rows[0].shipment,
            reservations: new Map(rows.map((row) => [row.line, row.reservation])),
        };
    };
    /** A count, started, filled line by line, reviewed and posted. */
    const count = async (place, found, extra = []) => {
        const option = (name) => `${ns}:option.stock_count_${name}`;
        const field = (name) => `${ns}:field.stock_count_line_${name}`;
        const header = await f.create('stock_count', {
            state: option('state_draft'),
            kind: option('kind_initial'),
            counted_at: new Date().toISOString(),
            location_id: place,
            count_type: option('count_type_cycle'),
            counting_mode: option('counting_mode_open'),
            reason_code: 'CYCLE',
            reason_narrative: 'Counted',
        });
        await operate('stock_count_start', header);
        const line = entity('stock_count_line');
        const c = (name) => (0, fulfillment_js_1.quoteFulfillmentIdentifier)((0, fulfillment_js_1.fulfillmentColumn)(line, `stock_count_line_${name}`));
        const { rows } = await f.pool.query(`SELECT record_id::text AS id, revision::integer AS revision,
              ${c('item_id')}::text AS item, ${c('tracking_number')} AS number
         FROM ${(0, fulfillment_js_1.fulfillmentTable)(line)}
        WHERE ${link('stock_count_line_session')} = $1 ORDER BY ${c('line_number')}`, [header.recordId]);
        const lines = [];
        for (const row of rows) {
            const held = await stock(row.item);
            lines.push({ ...row, expected: held[row.number ?? '-'] ?? '0' });
        }
        const physical = await found(lines);
        for (const row of rows)
            await f.invoke('stock_count_line_update', {
                recordId: row.id,
                expectedRevision: row.revision,
                patch: { [field('physical_quantity')]: physical.get(row.id) },
            });
        for (const [index, row] of extra.entries())
            await f.create('stock_count_line', {
                line_number: String(rows.length + index + 1),
                item_id: row.item,
                unit_id: 'EA',
                expected_quantity: '0',
                counted_quantity: '0',
                variance_quantity: '0',
                physical_quantity: row.physical,
                ...(row.number === null ? {} : { tracking_number: row.number }),
            }, { session: header.recordId });
        await operate('stock_count_review', {
            ...header,
            revision: header.revision + 1,
        });
        await operate('stock_count_post', {
            ...header,
            revision: header.revision + 2,
        });
        return header.recordId;
    };
    return {
        buy,
        count,
        item,
        lastShipment,
        movementsOf,
        operate,
        page,
        pageOf,
        purchasePage,
        salesPage,
        scope,
        sell,
        stock,
        target,
        task,
    };
}
/** A page's words, for a message a person can read. */
const words = (html) => html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ')
    .trim();
exports.words = words;
