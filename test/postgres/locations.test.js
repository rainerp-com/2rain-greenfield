"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-586 (estimate 115 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const visible_text_js_1 = require("../helpers/visible-text.js");
const node_test_1 = __importDefault(require("node:test"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const option = (local) => `${ns}:option.${local}`;
const status = (local) => option(`location_status_${local}`);
function url(fixture, surface, parameters = {}) {
    const target = new URL(fixture.app.baseUrl);
    target.searchParams.set('surface', `${ns}:surface.${surface}`);
    for (const [name, value] of Object.entries(parameters))
        target.searchParams.set(name, value);
    return target.href;
}
const scoped = (fixture, query) => ({
    [`${ns}:parameter.${query}_legal_entity_scope`]: fixture.scope,
});
async function read(target) {
    const response = await fetch(target, { redirect: 'manual' });
    return { status: response.status, html: await response.text() };
}
async function post(target, form) {
    const response = await fetch(target, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(form).toString(),
        redirect: 'manual',
    });
    return { status: response.status, html: await response.text() };
}
function hidden(html, name) {
    const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
    strict_1.default.ok(value, `no ${name}`);
    return value;
}
/** A declared List's rows, or a page dataset's, read as a person reads them. */
function rows(html, dataset) {
    const section = dataset
        ? (new RegExp(`<section id="${ns}:dataset\\.${dataset}"[\\s\\S]*?</section>`, 'u').exec(html)?.[0] ?? '')
        : html;
    return new Map([
        ...section.matchAll(/<tr data-compact-card="true"(?: data-presented-row="true")? data-record-id="([^"]+)"[^>]*>([\s\S]*?)<\/tr>/gu),
    ].map((match) => [
        match[1],
        Object.fromEntries([
            ...match[2].matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
        ].map((cell) => [cell[1], (0, visible_text_js_1.visibleText)(cell[2]).trim()])),
    ]));
}
/** Exact decimals as units of 10^-18, the scale every quantity column has. */
function units(value) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(String(value));
    strict_1.default.ok(match, `not an exact decimal: ${String(value)}`);
    const magnitude = BigInt(`${match[2]}${(match[3] ?? '').padEnd(18, '0')}`);
    return match[1] ? -magnitude : magnitude;
}
function decimal(value) {
    const negative = value < 0n;
    const digits = (negative ? -value : value).toString().padStart(19, '0');
    const fraction = digits.slice(-18).replace(/0+$/u, '');
    return `${negative ? '-' : ''}${digits.slice(0, -18)}${fraction ? `.${fraction}` : ''}`;
}
/** Stored rows of one entity, read directly, never through a List. */
async function stored(fixture, local, columns) {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const entity = target.entities.find((value) => value.entityId === `${ns}:entity.${local}`);
    const column = (name) => name.startsWith('relation.')
        ? target.relations.find((value) => value.relationId === `${ns}:${name}`)
            .relationColumn.physicalName
        : (0, fulfillment_js_1.fulfillmentColumn)(entity, name);
    return (await fixture.pool.query(`SELECT record_id::text AS record_id, ${Object.entries(columns)
        .map(([alias, name]) => `"${column(name)}"::text AS "${alias}"`)
        .join(', ')}
         FROM ${(0, fulfillment_js_1.fulfillmentTable)(entity)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND archived_at IS NULL${entity.legalEntity ? ` AND "${entity.legalEntity.column}" = $3` : ''}`, [
        fixture.app.runtime.identity.tenantId,
        fixture.app.runtime.identity.environmentId,
        ...(entity.legalEntity ? [fixture.scope] : []),
    ])).rows;
}
/**
 * Independent figures for one item: on hand everywhere, and usable and
 * available only at a live location whose stored status is usable --
 * computed here from stored rows, never through the list statement.
 */
async function truth(fixture, item) {
    const usableLocations = new Set((await stored(fixture, 'location', { status: 'location_status' }))
        .filter((row) => row.status === status('usable'))
        .map((row) => row.record_id));
    const balances = (await stored(fixture, 'posted_stock_balance', {
        item: 'posted_stock_balance_item_id',
        location: 'posted_stock_balance_location_id',
        quantity: 'posted_stock_balance_posted_quantity',
    })).filter((row) => row.item === item);
    const reservations = (await stored(fixture, 'reservation', {
        item: 'reservation_item_id',
        location: 'reservation_location_id',
    })).filter((row) => row.item === item);
    const remaining = await stored(fixture, 'reservation_balance', {
        reservation: 'relation.reservation_balance_reservation',
        quantity: 'reservation_balance_remaining_quantity',
    });
    const sum = (values) => values.reduce((total, value) => total + value, 0n);
    const held = (rows) => sum(rows.flatMap((row) => remaining
        .filter((entry) => entry.reservation === row.record_id)
        .map((entry) => units(entry.quantity))));
    const usable = sum(balances
        .filter((row) => usableLocations.has(row.location))
        .map((row) => units(row.quantity)));
    return {
        onHand: decimal(sum(balances.map((row) => units(row.quantity)))),
        usable: decimal(usable),
        reserved: decimal(held(reservations)),
        available: decimal(usable -
            held(reservations.filter((row) => usableLocations.has(row.location)))),
    };
}
(0, node_test_1.default)('LOCATIONS: a quarantined location holds stock that is on hand but neither usable nor available, until its status changes back through its page with a reason', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const scenario = (await fixture.measure('locations'));
        // Stored: the location the seed created reads usable, the declared
        // default of a location released before its status existed; the hold
        // states its status, reason and instant.
        const locations = new Map((await stored(fixture, 'location', {
            code: 'location_code',
            type: 'location_type',
            status: 'location_status',
            reason: 'location_status_reason',
            changed: 'location_status_changed_at',
        })).map((row) => [row.record_id, row]));
        strict_1.default.equal(locations.get(scenario.warehouse).status, status('usable'));
        strict_1.default.equal(locations.get(scenario.warehouse).reason, null);
        strict_1.default.deepEqual([
            locations.get(scenario.hold).type,
            locations.get(scenario.hold).status,
            locations.get(scenario.hold).reason,
        ], [
            option('location_type_quarantine'),
            status('quarantine'),
            'Water damage on an inbound pallet',
        ]);
        strict_1.default.notEqual(locations.get(scenario.hold).changed, null);
        // Stock by item: the notebook's 10 on hand, 6 of them usable at
        // CAL-WH; nothing reserved, so 6 available; 8 still to ship, so
        // projected 6 - 8 = -2: a shortage the quarantined 4 does not hide.
        const stockList = async () => rows((await read(url(fixture, 'item_stock_list', scoped(fixture, 'item_stock_list')))).html).get(scenario.notebook);
        const before = await truth(fixture, scenario.notebook);
        strict_1.default.deepEqual(before, {
            onHand: '10',
            usable: '6',
            reserved: '0',
            available: '6',
        });
        const stock = await stockList();
        strict_1.default.deepEqual([
            stock['On hand'],
            stock.Usable,
            stock.Reserved,
            stock.Available,
            stock['Open demand'],
            stock.Projected,
            stock.Status,
        ], [
            before.onHand,
            before.usable,
            before.reserved,
            before.available,
            '8',
            '-2',
            'Shortage',
        ]);
        const buying = rows((await read(url(fixture, 'item_buying_list', scoped(fixture, 'item_buying_list')))).html).get(scenario.notebook);
        // The notebook has no reorder point: it is never on the worklist.
        strict_1.default.equal(buying, undefined);
        // The Location List: its status filter keeps the hold alone, with its
        // type, status and reason.
        const quarantined = rows((await read(url(fixture, 'location_list', {
            [`${ns}:list_filter.location_list_status`]: status('quarantine'),
        }))).html);
        strict_1.default.deepEqual([...quarantined.keys()], [scenario.hold]);
        const held = quarantined.get(scenario.hold);
        strict_1.default.deepEqual([
            held.Code,
            held.Name,
            held.Type,
            held['Inventory status'],
            held['Status reason'],
        ], [
            'QA-HOLD',
            'Quality hold',
            'Quarantine',
            'Quarantine',
            'Water damage on an inbound pallet',
        ]);
        // The item page: each location's status beside its stock, and nothing
        // available at the hold.
        const itemStock = async () => rows((await read(url(fixture, 'item_detail', {
            record: scenario.notebook,
            ...scoped(fixture, 'posted_stock_balance_list'),
        }))).html, 'item_stock');
        const pageRows = [...(await itemStock()).values()].map((row) => [
            row.Location,
            row.Status,
            row['On hand'],
            row.Reserved,
            row.Available,
        ]);
        strict_1.default.deepEqual(pageRows, [
            ['CAL-WH', 'Usable', '6', '0', '6'],
            ['QA-HOLD', 'Quarantine', '4', '0', '0'],
        ]);
        // The order's line: free stock now is the usable 6, so it is short 2.
        // Short is a quantity cell; free stock now one of its supporting
        // details.
        const orderLine = async () => {
            const html = (await read(url(fixture, 'sales_order_detail', {
                record: scenario.order,
                ...scoped(fixture, 'commercial_order_get'),
            }))).html;
            // The order lists the line again among its priced lines: read the
            // Fulfillment section's row alone.
            const section = new RegExp(`<section id="${ns}:dataset\\.fulfillment_lines"[\\s\\S]*?</section>`, 'u').exec(html)?.[0] ?? '';
            const row = new RegExp(`<tr data-compact-card="true" data-presented-row="true" data-record-id="${scenario.line}"[^>]*>([\\s\\S]*?)</tr>`, 'u').exec(section)?.[1] ?? '';
            return [
                rows(html, 'fulfillment_lines').get(scenario.line)?.Short,
                /<span class="composition-cell-label">Free stock now<\/span> ([^<]*)<\/span>/u.exec(row)?.[1],
            ];
        };
        strict_1.default.deepEqual(await orderLine(), ['2', '6']);
        // "Change status" on the hold's page: inspected and released, with a
        // reason, through the real served Task.
        const page = url(fixture, 'location_detail', { record: scenario.hold });
        const shown = await read(page);
        strict_1.default.equal(shown.status, 200);
        strict_1.default.match(shown.html, /<span class="composition-business-status"(?: data-status-role="[a-zA-Z]+")?>Quarantine<\/span>/u);
        const action = `${ns}:action.location_change_status`;
        const started = await post(page, { compositionAction: action });
        const token = hidden(started.html, 'taskToken');
        const review = await post(page, {
            taskToken: token,
            compositionAction: action,
            taskStage: 'prepare',
            [`${ns}:input.location_status`]: status('usable'),
            [`${ns}:input.location_status_reason`]: 'Inspected and released',
        });
        strict_1.default.match(review.html, /name="preparedId"/u, review.html.slice(-4000));
        await post(page, {
            taskToken: token,
            compositionAction: action,
            taskStage: 'confirm',
            preparedId: hidden(review.html, 'preparedId'),
        });
        const released = (await stored(fixture, 'location', {
            status: 'location_status',
            reason: 'location_status_reason',
            changed: 'location_status_changed_at',
        })).find((row) => row.record_id === scenario.hold);
        strict_1.default.equal(released.status, status('usable'));
        strict_1.default.equal(released.reason, 'Inspected and released');
        strict_1.default.ok(Date.parse(String(released.changed)) >=
            Date.parse(String(locations.get(scenario.hold).changed)));
        // Every figure follows: all 10 usable and available, no longer short.
        const after = await truth(fixture, scenario.notebook);
        strict_1.default.deepEqual(after, {
            onHand: '10',
            usable: '10',
            reserved: '0',
            available: '10',
        });
        const restocked = await stockList();
        strict_1.default.deepEqual([restocked.Usable, restocked.Available, restocked.Projected], [after.usable, after.available, '2']);
        strict_1.default.deepEqual([...(await itemStock()).values()].map((row) => [
            row.Location,
            row.Status,
            row.Available,
        ]), [
            ['CAL-WH', 'Usable', '6'],
            ['QA-HOLD', 'Usable', '4'],
        ]);
        strict_1.default.deepEqual(await orderLine(), ['0', '10']);
        // The generic form leaves the status to the page, and a location it
        // creates reads usable; a widened type is admitted by the released
        // constraint.
        const form = await read(url(fixture, 'location_form'));
        strict_1.default.match(form.html, new RegExp(`name="value:${ns}:field\\.location_code"`, 'u'));
        strict_1.default.doesNotMatch(form.html, /name="value:[^"]*location_status/u);
        const yard = await fixture.create('location', {
            code: 'YARD-1',
            name: 'Outdoor yard',
            type: option('location_type_yard'),
        }, {}, false);
        const created = (await stored(fixture, 'location', {
            type: 'location_type',
            status: 'location_status',
        })).find((row) => row.record_id === yard.recordId);
        strict_1.default.deepEqual([created.type, created.status], [option('location_type_yard'), status('usable')]);
        // Slice 2: a bin inside Calgary warehouse, placed when it is created.
        const bin = await fixture.create('location', {
            code: 'CAL-A1',
            name: 'Aisle 1',
            type: option('location_type_storage'),
        }, { parent: scenario.warehouse }, false);
        const parents = new Map((await stored(fixture, 'location', {
            parent: 'relation.location_parent',
        })).map((row) => [row.record_id, row.parent]));
        strict_1.default.equal(parents.get(bin.recordId), scenario.warehouse);
        strict_1.default.equal(parents.get(scenario.warehouse), null);
        // The bin names its warehouse; the warehouse lists the bin inside it.
        const binPage = await read(url(fixture, 'location_detail', { record: bin.recordId }));
        strict_1.default.match(binPage.html, /<dt>Inside<\/dt><dd>Calgary warehouse<\/dd>/u);
        const inside = rows((await read(url(fixture, 'location_detail', { record: scenario.warehouse }))).html, 'location_children');
        strict_1.default.deepEqual([...inside.values()].map((row) => [row.Code, row.Type]), [['CAL-A1', 'Storage']]);
        // Containment never loops: a location names only one that exists when
        // it is created -- not itself, not one that is not there -- and never
        // changes it after.
        const refused = (input) => fixture.invoke('location_create', input).then((result) => result.outcome, () => 'refused');
        const self = '72000000-0000-4000-8000-0000000000aa';
        for (const target of [self, '72000000-0000-4000-8000-0000000000ab'])
            strict_1.default.notEqual(await refused({
                recordId: self,
                values: {
                    [`${ns}:field.location_code`]: `LOOP-${target.slice(-2)}`,
                    [`${ns}:field.location_name`]: 'Loop',
                    [`${ns}:field.location_type`]: option('location_type_storage'),
                },
                relations: { [`${ns}:relation.location_parent`]: target },
            }), 'succeeded');
        // A warehouse holding a location cannot be archived first.
        const warehouseRevision = Number((await fixture.pool.query(`SELECT revision::text AS revision FROM ${(0, fulfillment_js_1.fulfillmentTable)((await (0, governed_storage_target_js_1.governedStorageTarget)()).entities.find((value) => value.entityId === `${ns}:entity.location`))} WHERE record_id = $1`, [scenario.warehouse])).rows[0].revision);
        strict_1.default.notEqual(await fixture
            .invoke('location_archive', {
            recordId: scenario.warehouse,
            expectedRevision: warehouseRevision,
        })
            .then((result) => result.outcome, () => 'refused'), 'succeeded');
    });
});
