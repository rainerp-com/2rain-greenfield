"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STARTER_CHART = exports.ISSUE_COLUMNS = void 0;
exports.recordNamed = recordNamed;
exports.stockMovements = stockMovements;
exports.clickedDocument = clickedDocument;
exports.assertBrowserOnly = assertBrowserOnly;
exports.companyTask = companyTask;
exports.stockAccounting = stockAccounting;
exports.clickFirstLocation = clickFirstLocation;
exports.clickProductAndParties = clickProductAndParties;
exports.clickSupply = clickSupply;
exports.companyToday = companyToday;
exports.booksOnScreen = booksOnScreen;
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
// OWNER-JOURNEYS-4. Reads only: what the clicked steps stored, and the ERP
// listener's record of who sent each request.
const ns = 'northstar.app:';
var from_blank_journey_js_1 = require("./from-blank-journey.js");
Object.defineProperty(exports, "ISSUE_COLUMNS", { enumerable: true, get: function () { return from_blank_journey_js_1.ISSUE_PREVIEW_COLUMNS; } });
/** The one live record of `entity` whose `field` is `name`. */
async function recordNamed(f, entity, field, name) {
    const { rows } = await f.pool.query(`SELECT record_id AS id FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + entity)}
      WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL
        AND ${(0, storage_js_1.physicalNameFor)('column', ns + 'field.' + field)}=$3`, [f.realm.tenantId, f.realm.environmentId, name]);
    strict_1.default.equal(rows.length, 1, 'expected one ' + entity + ' named ' + name);
    return rows[0].id;
}
/** Every stock movement of the company: its document, quantity and value. */
async function stockMovements(f) {
    const { rows } = await f.pool.query(`SELECT m.source_record_id::text AS record,
            trim_scale(m.quantity_delta)::text AS quantity,
            trim_scale(c.minor_delta / power(10::numeric, c.minor_scale))::text AS value
       FROM platform.inventory_movement_facts m
       LEFT JOIN platform.inventory_cost_components c
         USING (tenant_id, environment_id, company_id, movement_id)
      WHERE (m.tenant_id, m.environment_id, m.company_id) = ($1,$2,$3)
      ORDER BY m.recorded_at, m.movement_id`, [f.realm.tenantId, f.realm.environmentId, f.company]);
    return rows;
}
/** State, number and balance of a stored document (null where it has none). */
async function clickedDocument(f, type, id) {
    const table = (0, storage_js_1.physicalNameFor)('table', ns + 'entity.' + type);
    const column = (name) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + type + '_' + name);
    const present = new Set((await f.pool.query(`SELECT column_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND table_name=$1`, [table])).rows.map((row) => row.name));
    const optional = (name, cast) => present.has(column(name))
        ? cast.replaceAll('$', () => column(name))
        : 'NULL';
    const { rows } = await f.pool.query(`SELECT ${(0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + type)} AS state,
            ${optional('number', '$')} AS number,
            ${optional('balance', 'trim_scale($)::text')} AS balance
       FROM north_star_module.${table}
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`, [f.realm.tenantId, f.realm.environmentId, f.company, id]);
    strict_1.default.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
    const row = rows[0];
    return { ...row, state: row.state.replace(ns + 'state.' + type + '_', '') };
}
/** What remains of `from` after taking out each of `taken` once. */
const without = (from, taken) => {
    const left = [...from];
    for (const entry of taken) {
        const at = left.indexOf(entry);
        if (at >= 0)
            left.splice(at, 1);
    }
    return left.sort();
};
/**
 * OWNER-JOURNEYS-4 (review M1, ruling 5). The ERP listener's log of one
 * clicked stretch, compared one for one (method and path) with the owner's
 * page's own log of the requests it sent. A request the test sends itself
 * (whatever headers it declares, a browser's user agent included) is in the
 * first and not the second and fails here; so does a request the page made
 * that never reached the listener.
 */
function assertBrowserOnly(listener, browser, 
/** Searches dropped during a fast pick: they may never reach the ERP. */
aborted = [], 
/** Whose log `listener` is, for the message. */
service = 'ERP') {
    strict_1.default.ok(browser.length > 0, 'the browser sent nothing');
    const received = listener.map((request) => request.method + ' ' + request.path);
    strict_1.default.deepEqual(without(received, browser), [], `a request reached the ${service} beside the browser`);
    strict_1.default.deepEqual(without(without(browser, received), aborted), [], `a request the browser sent never reached the ${service} listener`);
}
/**
 * A task on the company record page: press it, type each value, press
 * Review, check what the review page shows, press Confirm, read "done".
 */
async function companyTask(o, label, values, shown) {
    await o.press(label);
    for (const [name, value] of Object.entries(values))
        await o.fill(name, value);
    await o.press('Review ' + label);
    const reviewed = await o.reviewed();
    for (const [name, value] of Object.entries(shown))
        strict_1.default.equal(reviewed[name], value, label + ' review: ' + name);
    await o.press('Confirm ' + label);
    strict_1.default.match(await o.text(), new RegExp(label + ': done', 'u'), label + ' did not finish');
    await o.press('Back to order');
}
exports.STARTER_CHART = Object.freeze({
    'Starter (canada)': 'canada',
    'Starter version (3 includes inventory, customer credits and Price difference)': '3',
    'Country or province (CA, or CA-BC, CA-SK, CA-MB)': 'CA',
});
/** Stock accounting for one stock action, by account code. */
function stockAccounting(action, cost) {
    return [
        {
            'Stock action to enable': action,
            'Inventory account code': '1200',
            'Goods received not billed account code': '2400',
            ...(cost && {
                'Cost of sales account code (only for an action that sells or issues stock)': cost,
            }),
            'These accounts cannot be changed later. Type yes to confirm': 'yes',
        },
        { 'Stock action to enable': action },
    ];
}
/**
 * OWNER-JOURNEYS-4 (review B1, ruling 1): the first warehouse, clicked on
 * the ordinary Location form (Locations > New), before any design exists.
 */
async function clickFirstLocation(o) {
    await o.home();
    await o.sidebar('Locations');
    await o.press('New');
    await o.fill('Code', 'NORTH');
    await o.fill('Name', 'North depot');
    await o.fill('Type', 'Warehouse');
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit North depot');
}
/** A product and a party on their ordinary forms. */
async function clickProductAndParties(o, parties) {
    await o.sidebar('Items');
    await o.press('New');
    await o.fill('SKU', 'PART-AX19');
    await o.fill('Name', 'Seal kit');
    await o.fill('Base unit', 'EA');
    await o.fill('Inventory policy', 'Stocked');
    await o.press('Save');
    strict_1.default.equal(await o.heading(), 'Edit Seal kit');
    for (const [number, name] of parties) {
        await o.sidebar('Customers and suppliers');
        await o.press('New');
        await o.fill('Number', number);
        await o.fill('Name', name);
        await o.press('Save');
        strict_1.default.equal(await o.heading(), 'Edit ' + name);
    }
}
/**
 * A request with one line, opened, and an arrival against it, marked ready;
 * the caller presses Receive stock and reads its preview. Returns the two
 * records the address bar named.
 */
async function clickSupply(o, spec) {
    const { product = 'Seal kit', place = 'North depot' } = spec;
    const words = (name) => name.split(' ')[0];
    await o.sidebar('Source requests');
    await o.press('New');
    await o.fill('Name', spec.request);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', words(place), place);
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    await o.fill('Line 1 description', spec.line);
    await o.fill('Line 1 requested', spec.quantity);
    await o.fill('Line 1 unit', 'EA');
    await o.fill('Line 1 unit rate', spec.rate);
    await o.fill('Line 1 amount', spec.amount);
    await o.choose('Line 1 product', words(product), product);
    await o.press('Save draft');
    strict_1.default.equal(await o.heading(), spec.request);
    strict_1.default.deepEqual((await o.table('Entries')).rows, [
        [
            '1',
            spec.line,
            spec.quantity,
            'EA',
            spec.rate,
            Number(spec.amount).toFixed(2) + ' CAD',
            product,
        ],
    ], 'the saved request did not show its line');
    const request = o.record();
    await o.press('Open');
    strict_1.default.equal((await o.preview()).title, 'Confirm Open');
    await o.press('Confirm Open');
    strict_1.default.match(await o.text(), / Open Open complete\./u);
    await o.sidebar('Arrivals');
    await o.press('New');
    await o.fill('Name', spec.arrival);
    await o.fill('Currency', 'CAD');
    const received = new Date();
    received.setUTCDate(received.getUTCDate() - (spec.receivedDaysAgo ?? 1));
    await o.fill('Received at', spec.receivedAt
        ? await spec.receivedAt()
        : received.toISOString().slice(0, 10) + 'T12:00');
    await o.choose('Location', words(place), place);
    await o.choose('Source', spec.request.split(' ')[0], spec.request);
    await o.fill('Line 1 description', spec.line);
    await o.fill('Line 1 arrived', spec.quantity);
    await o.fill('Line 1 unit cost', spec.cost);
    await o.fill('Line 1 unit', 'EA');
    await o.choose('Line 1 product', words(product), product);
    await o.choose('Line 1 stock location', words(place), place);
    await o.choose('Line 1 origin', spec.line.split(' ')[0], (0, owner_clicks_js_1.lineOf)(spec.line));
    await o.press('Save draft');
    strict_1.default.equal(await o.heading(), spec.arrival);
    const arrival = o.record();
    await o.press('Mark ready');
    strict_1.default.equal((await o.preview()).title, 'Confirm Mark ready');
    await o.press('Confirm Mark ready');
    return { request, arrival };
}
/** Today in the company's time zone, as a date field takes it. */
function companyToday() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Edmonton',
    }).format(new Date());
}
/**
 * BATCH-250B (OWNER-JOURNEYS-5 review, books and stock): what the owner reads
 * on the product's own pages at the end of a cycle, opened by clicking: the
 * stock on hand of `item` on "Stock by item", its value on "Inventory value",
 * and the company's "Trial balance" report on the company page.
 */
async function booksOnScreen(o, item) {
    await o.sidebar('Stock by item');
    const stock = await o.table();
    const stockRow = stock.rows.find((row) => row.includes(item));
    await o.sidebar('Inventory value');
    const value = await o.table();
    const valueRow = value.rows.find((row) => row.includes(item));
    await o.sidebar('Companies');
    await o.open('DEFAULT');
    await o.open('Trial balance');
    const trial = await o.tables();
    return {
        stock: stockRow &&
            Object.fromEntries(stock.columns.map((c, i) => [c, stockRow[i] ?? ''])),
        value: valueRow &&
            Object.fromEntries(value.columns.map((c, i) => [c, valueRow[i] ?? ''])),
        trial,
    };
}
