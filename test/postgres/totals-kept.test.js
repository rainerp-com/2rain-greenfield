"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-122 (estimate 515 s)
/**
 * TOTALS-KEPT-1: in one configured company, a total stands on the record type
 * of each engine and on a type that one links to: a price rule (rentals total
 * their extras, their unit counts them), a booked unit's stock move (a group
 * counts its units) and a goods receipt (it totals what came in, its order
 * counts it). Each engine is run by its button while somebody else saves a
 * record the same total reads, on a connection of its own: both are held at
 * the rows they need until both wait. Every shown total is then compared with
 * the rows counted by hand in the database.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const capability_inserts_js_1 = require("../../packages/canonical-model/src/capability-inserts.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const totals_kept_steps_js_1 = require("../helpers/totals-kept-steps.js");
/** Where the installed release stores a type, and one of its columns. */
async function stored({ f }, local, member) {
    const { rows } = await f.pool.query(`SELECT e->>'physicalTableName' AS name,
            coalesce((SELECT c->>'physicalName' FROM jsonb_array_elements(e->'columns') c WHERE c->>'canonicalFieldId'=$2),
                     (SELECT r->'relationColumn'->>'physicalName' FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=$3)) AS col
       FROM (SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers LIMIT 1) p,
            jsonb_array_elements(plan->'entities') e WHERE e->>'entityId'=$1`, [
        `northstar.app:entity.${local}`,
        `northstar.app:field.${member ?? ''}`,
        `northstar.app:relation.${member ?? ''}`,
    ]);
    strict_1.default.ok(rows[0], local);
    return { table: `north_star_module."${rows[0].name}"`, column: rows[0].col };
}
let revision;
/** The record types an action says it makes, by the design's own statement. */
function made(local) {
    revision ??= (0, index_js_1.normalizeApplicationPackage)(structuredClone((0, three_in_one_setup_js_1.composeThreeInOne)(totals_kept_steps_js_1.TOTALS_STEPS).authored));
    const action = revision.operations.find((o) => o.operationId === `northstar.app:operation.${local}`);
    strict_1.default.ok(action, local);
    const inserts = (0, capability_inserts_js_1.capabilityInserts)(action, revision);
    strict_1.default.equal(inserts.kind, 'entities', `${local} does not say what it makes`);
    return new Set((inserts.kind === 'entities' ? inserts.ids : []).map((id) => id.split(':entity.')[1]));
}
/** Every record type of the design and how many rows it holds. */
async function census({ f }) {
    const { rows } = await f.pool.query(`SELECT split_part(e->>'entityId',':entity.',2) AS type,
            (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM north_star_module.%I', e->>'physicalTableName'),false,true,'')))[1]::text::int AS n
       FROM (SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers LIMIT 1) p,
            jsonb_array_elements(plan->'entities') e`);
    return new Map(rows.map((row) => [row.type, row.n]));
}
/** What `run` made is what the action says, and what people saved beside it. */
async function makesOnly(shop, action, people, run) {
    const before = await census(shop);
    await run();
    const grown = [...(await census(shop))]
        .filter(([type, n]) => n > (before.get(type) ?? 0))
        .map(([type]) => type);
    const says = made(action);
    strict_1.default.ok(grown.some((type) => says.has(type)), `${action} made nothing, so nothing was observed`);
    for (const type of people)
        strict_1.default.ok(grown.includes(type), `nobody saved ${type} beside ${action}`);
    strict_1.default.deepEqual(grown.filter((type) => !says.has(type) && !people.includes(type)), [], `${action} made records it does not say it makes`);
}
/** The live rows whose `link` is `record`, counted or added up by hand. */
async function byHand(shop, local, link, record, sum) {
    const by = await stored(shop, local, link);
    const add = sum ? (await stored(shop, local, sum)).column : null;
    strict_1.default.ok(by.column && (!sum || add), `${local} ${link}`);
    const { rows } = await shop.f.pool.query(`SELECT ${add ? `trim_scale(coalesce(sum("${add}"),0))` : 'count(*)'}::text AS n FROM ${by.table}
      WHERE "${by.column}"=$1 AND archived_at IS NULL`, [record]);
    return Number(rows[0].n);
}
/** The figure beside `label` on the page of the record. */
async function shown(o, address, label) {
    await o.visit(address);
    const text = await o.text();
    const found = new RegExp(`${label}\\s+(-?[\\d,]+(?:\\.\\d+)?)`, 'u').exec(text);
    strict_1.default.ok(found, `“${label}” is not on the page: ${text.slice(0, 1500)}`);
    return Number(found[1].replaceAll(',', ''));
}
/**
 * Both presses at the same moment: the rows they need are held until each
 * waits on a connection of its own, the engine's first, then let go.
 */
async function atOnce(shop, rows, presses, 
/** A press after the first may also be answered while the first one waits. */
mayAnswer = false) {
    let answered = 0;
    const holder = await shop.f.pool.connect();
    const running = [];
    try {
        await holder.query('BEGIN');
        for (const [local, record] of rows)
            await holder.query(`SELECT 1 FROM ${(await stored(shop, local)).table} WHERE record_id=$1 FOR UPDATE`, [record]);
        for (const press of presses) {
            const run = press();
            run.catch(() => undefined);
            if (mayAnswer && running.length)
                run.then(() => (answered += 1), () => (answered += 1));
            running.push(run);
            const until = performance.now() + 30_000;
            for (;;) {
                const { rows: waiting } = await shop.f.pool.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid))>0');
                if (waiting[0].n >= running.length - answered)
                    break;
                strict_1.default.ok(performance.now() < until, `press ${String(running.length)} did not wait for the rows, so nothing met`);
                await new Promise((done) => setTimeout(done, 50));
            }
        }
    }
    finally {
        await holder.query('COMMIT');
        holder.release();
    }
    await Promise.all(running);
}
(0, node_test_1.default)('totals beside a price rule, a unit’s stock move and a goods receipt equal the rows counted by hand, also when two write at once', { timeout: 1_500_000 }, async (t) => {
    await (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
        const { f, o, page, mark } = shop;
        /** Another page of the same business, with its own requests. */
        const beside = async () => {
            const other = await page.context().newPage();
            other.setDefaultTimeout(15_000);
            const clicks = (0, owner_clicks_js_1.ownerClicks)(other, f.realm.erpOrigin, f.realm.identityOrigin);
            await clicks.watch();
            shop.joins(clicks);
            await clicks.home();
            return clicks;
        };
        const second = await beside();
        const third = await beside();
        await (0, three_in_one_js_1.setUpCompany)(shop, []);
        await (0, three_in_one_js_1.newItem)(o, { sku: 'LOADER', name: 'Compact loader' });
        await (0, three_in_one_js_1.newParty)(o, 'S-01', 'Supplier A');
        await (0, three_in_one_js_1.newParty)(o, 'C-01', 'Customer A');
        mark('company');
        // ---- a goods receipt ----
        /** A press that may be refused: what stands after it is what counts. */
        const either = (press) => press.then(() => 'done', (error) => String(error));
        const arrival = async (who, name, quantity) => {
            await (0, three_in_one_js_1.ownList)(who, 'Goods receipts');
            await who.press('New');
            await who.fill('Name', name);
            await who.fill('Currency', 'CAD');
            await who.fill('Received at', (0, three_in_one_js_1.wall)(-5));
            await who.chooseFast('Location', 'North', 'North depot');
            await who.chooseFast('Purchase order', 'Lot', 'Lot 1');
            await who.fill('Line 1 description', 'Loaders');
            await who.fill('Line 1 received', quantity);
            await who.fill('Line 1 unit cost', '5000');
            await who.fill('Line 1 unit', 'EA');
            await who.chooseFast('Line 1 product', 'Compact', 'Compact loader');
            await who.chooseFast('Line 1 stock location', 'North', 'North depot');
            await who.chooseFast('Line 1 origin', 'Goods', (0, owner_clicks_js_1.lineOf)('Goods of Lot 1'));
        };
        await (0, three_in_one_js_1.ownList)(o, 'Purchase orders');
        await o.press('New');
        await o.fill('Name', 'Lot 1');
        await o.fill('Currency', 'CAD');
        await o.chooseFast('Location', 'North', 'North depot');
        await o.chooseFast('Supplier', 'Supplier', 'Supplier A');
        await o.fill('Line 1 description', 'Goods of Lot 1');
        await o.fill('Line 1 ordered', '4');
        await o.fill('Line 1 unit', 'EA');
        await o.fill('Line 1 unit price', '5000');
        await o.fill('Line 1 amount', '20000.00');
        await o.chooseFast('Line 1 product', 'Compact', 'Compact loader');
        await o.press('Save draft');
        const order = { record: o.record(), address: o.address() };
        await o.press('Open');
        await o.press('Confirm Open');
        await arrival(o, 'Delivery 1', '2');
        await o.press('Save draft');
        const receipt = { record: o.record(), address: o.address() };
        await o.press('Mark ready');
        await o.press('Confirm Mark ready');
        await o.press('Receive stock');
        await arrival(second, 'Delivery 2', '1');
        await makesOnly(shop, `custom_goods_receipts_action_receive_stock`, [totals_kept_steps_js_1.RECEIPT, `${totals_kept_steps_js_1.RECEIPT}_lines`], () => atOnce(shop, [
            [totals_kept_steps_js_1.RECEIPT, receipt.record],
            [totals_kept_steps_js_1.PURCHASE, order.record],
        ], [
            () => o.press('Confirm Receive stock'),
            () => second.press('Save draft'),
        ]));
        strict_1.default.match(await o.text(), /Receive stock complete\./u);
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, 'Compact loader')).onHand, '2');
        strict_1.default.equal(await byHand(shop, totals_kept_steps_js_1.RECEIPT, `${totals_kept_steps_js_1.RECEIPT}_purchase_order`, order.record), 2);
        strict_1.default.equal(await shown(o, order.address, 'Arrivals'), 2, 'an order does not count the receipts that name it');
        const units = await byHand(shop, `${totals_kept_steps_js_1.RECEIPT}_lines`, `${totals_kept_steps_js_1.RECEIPT}_lines_parent`, receipt.record, `${totals_kept_steps_js_1.RECEIPT}_lines_received`);
        strict_1.default.equal(units, 2);
        strict_1.default.equal(await shown(o, receipt.address, 'Received in all'), units, 'a received receipt does not total its lines');
        // BATCH-260: a line of the very document that is being posted is
        // edited at the same moment, on a connection of its own.
        const late = { record: second.record(), address: second.address() };
        // A line is edited in the first stage only: the form is opened there.
        await second.press('Edit');
        await second.fill('Line 1 received', '2');
        await o.visit(late.address);
        await o.press('Mark ready');
        await o.press('Confirm Mark ready');
        await o.press('Receive stock');
        const answers = [];
        await atOnce(shop, [[totals_kept_steps_js_1.RECEIPT, late.record]], [
            async () => answers.push(await either(o.press('Confirm Receive stock'))),
            async () => answers.push(await either(second.press('Save'))),
        ], 
        // The form was opened before the stage moved on: refused at once.
        true);
        const held = await byHand(shop, `${totals_kept_steps_js_1.RECEIPT}_lines`, `${totals_kept_steps_js_1.RECEIPT}_lines_parent`, late.record, `${totals_kept_steps_js_1.RECEIPT}_lines_received`);
        const onHand = Number((await (0, three_in_one_js_1.stockOf)(o, 'Compact loader')).onHand);
        strict_1.default.equal(await shown(o, late.address, 'Received in all'), held, `a receipt does not total the lines it holds: ${answers.join(' | ')}`);
        // The edit is refused, and what the receipt says is what came in.
        strict_1.default.deepEqual([held, onHand], [1, 3], `what came in is not what the receipt says: ${answers.join(' | ')}; ${await second.text()}`);
        mark('goods receipt');
        // ---- a booked unit's stock move ----
        await o.sidebar('Locations');
        await o.press('New');
        await o.fill('Code', 'OUT');
        await o.fill('Name', three_in_one_js_1.OUT);
        await o.fill('Type', 'Warehouse');
        await o.press('Save');
        await o.sidebar('Unit groups');
        await o.press('New');
        await o.fill('Name', 'Loaders');
        await o.press('Save');
        await o.sidebar('Unit groups');
        await o.open('Loaders');
        const group = { record: o.record(), address: o.address() };
        const unitForm = async (who, name) => {
            await who.sidebar('Fleet units');
            await who.press('New');
            await who.fill('Name', name);
            await who.fill('Stock item', 'Compact loader');
            await who.fill('Kept at', 'North depot');
            await who.fill('Out at', three_in_one_js_1.OUT);
            await who.fill('Group', 'Loaders');
        };
        await unitForm(o, 'Loader 1');
        await o.press('Save');
        await o.sidebar('Fleet units');
        await o.open('Loader 1');
        const unit = { record: o.record(), address: o.address() };
        const agreed = (0, three_in_one_js_1.twoDays)();
        const rentalForm = async (who, name, extra) => {
            await who.sidebar('Rental orders');
            await who.press('New');
            await who.fill('Name', name);
            await who.chooseFast('Customer', 'Customer', 'Customer A');
            await who.fill('Currency', 'CAD');
            await who.fill('Starts at', agreed[0]);
            await who.fill('Ends at', agreed[1]);
            await who.chooseFast('Rented unit', 'Loader', 'Loader 1');
            await who.fill('Line 1 description', 'Fuel');
            await who.fill('Line 1 amount', extra);
        };
        await rentalForm(o, 'Rental 1', '12.50');
        await o.press('Add line');
        await o.fill('Line 2 description', 'Cleaning');
        await o.fill('Line 2 amount', '40');
        await o.press('Save draft');
        const rental = { record: o.record(), address: o.address() };
        await (0, three_in_one_js_1.publishRentalPrices)(o);
        await o.visit(rental.address);
        await (0, three_in_one_js_1.move)(o, 'Agree');
        const opens = await (0, three_in_one_js_1.bookUnit)(o, 'Loader 1', rental.address, agreed[1]);
        await unitForm(second, 'Loader 2');
        await rentalForm(third, 'Rental 2', '3.25');
        while ((0, three_in_one_js_1.wall)(0) < opens)
            await new Promise((r) => setTimeout(r, 500));
        await makesOnly(shop, `${three_in_one_setup_js_1.TYPES.rental}_unit_move_stock`, [three_in_one_setup_js_1.TYPES.unit, three_in_one_setup_js_1.TYPES.rental, `${three_in_one_setup_js_1.TYPES.rental}_lines`], () => atOnce(shop, [
            [three_in_one_setup_js_1.TYPES.rental, rental.record],
            [three_in_one_setup_js_1.TYPES.unit, unit.record],
            [totals_kept_steps_js_1.GROUP, group.record],
        ], [
            () => (0, three_in_one_js_1.handOver)(o, rental.address, opens),
            () => second.press('Save'),
            () => third.press('Save draft'),
        ]));
        strict_1.default.equal((await (0, three_in_one_js_1.stockOf)(o, 'Compact loader')).onHand, '3');
        strict_1.default.equal(await byHand(shop, three_in_one_setup_js_1.TYPES.unit, `${three_in_one_setup_js_1.TYPES.unit}_group`, group.record), 2);
        strict_1.default.equal(await shown(o, group.address, 'Units in group'), 2, 'a group does not count its units while one moves in stock');
        strict_1.default.equal(await byHand(shop, three_in_one_setup_js_1.TYPES.rental, `${three_in_one_setup_js_1.TYPES.rental}_rented_unit`, unit.record), 2);
        strict_1.default.equal(await shown(o, unit.address, 'Rentals so far'), 2, 'a unit does not count the rentals that name it');
        mark('hand over');
        // ---- a price rule ----
        await o.visit(rental.address);
        await (0, three_in_one_js_1.task)(o, 'Return Fleet unit');
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        await rentalForm(second, 'Rental 3', '7');
        await makesOnly(shop, `${three_in_one_setup_js_1.TYPES.rental}_billing_generate`, [three_in_one_setup_js_1.TYPES.rental, `${three_in_one_setup_js_1.TYPES.rental}_lines`], () => atOnce(shop, [
            [three_in_one_setup_js_1.TYPES.rental, rental.record],
            [three_in_one_setup_js_1.TYPES.unit, unit.record],
        ], [
            () => o.press('Confirm Generate charges'),
            () => second.press('Save draft'),
        ]));
        strict_1.default.match(await o.text(), /Generate charges: done/u);
        const extras = await byHand(shop, `${three_in_one_setup_js_1.TYPES.rental}_lines`, `${three_in_one_setup_js_1.TYPES.rental}_lines_parent`, rental.record, `${three_in_one_setup_js_1.TYPES.rental}_lines_amount`);
        strict_1.default.equal(extras, 52.5);
        strict_1.default.equal(await shown(o, rental.address, 'Extras total'), extras, 'a rental with a price rule does not total its own lines');
        strict_1.default.equal(await shown(o, unit.address, 'Rentals so far'), await byHand(shop, three_in_one_setup_js_1.TYPES.rental, `${three_in_one_setup_js_1.TYPES.rental}_rented_unit`, unit.record));
        // The charges stand on the invoice, not among the rental's extras.
        const lines = await byHand(shop, `${three_in_one_setup_js_1.TYPES.rental}_lines`, `${three_in_one_setup_js_1.TYPES.rental}_lines_parent`, rental.record);
        strict_1.default.equal(lines, 2, 'Generate charges wrote a line on the rental');
        await o.visit(rental.address);
        strict_1.default.match(await (0, three_in_one_js_1.task)(o, 'Generate charges'), /Nothing new to charge\./u);
        mark('price rule');
    }, { worker: true, steps: totals_kept_steps_js_1.TOTALS_STEPS, place: totals_kept_steps_js_1.placeTotals });
});
