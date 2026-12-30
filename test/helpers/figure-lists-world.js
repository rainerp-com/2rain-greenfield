"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RECORDS = exports.tableOf = exports.FIGURE = exports.DAYS_LATE = exports.NICKNAME = exports.GLAZE = exports.BUYING = exports.SALES = exports.STOCK = exports.KILNS = exports.LOAD = exports.FIRING = exports.KILN = void 0;
exports.figureListsRelease = figureListsRelease;
exports.cursorAt = cursorAt;
exports.listAsker = listAsker;
exports.fillFigureLists = fillFigureLists;
/**
 * LIST-SPEED-1: a company with 10,000 records in lists that work figures out:
 * its own kilns with their firings, and the built-in items with their stock and,
 * on the frozen design, the retired orders. Kilns are a test case only: no runtime code knows them. The rows are
 * written straight into the tables the design was given, with triggers off, and
 * the list is read as its page reads it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const keyed_release_js_1 = require("./keyed-release.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
const N = 'northstar.app:';
exports.KILN = 'custom_kilns';
exports.FIRING = 'custom_firings';
exports.LOAD = `${exports.FIRING}_lines`;
exports.KILNS = `${N}surface.${exports.KILN}_list`;
exports.STOCK = `${N}surface.item_stock_list`;
exports.SALES = `${N}surface.sales_order_list`;
exports.BUYING = `${N}surface.item_buying_list`;
const number = (label) => ({ label, type: 'decimal', scale: 2 });
const type = (label, more = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, role_reads_fixture_js_1.entity)(from),
    label,
    target: (0, role_reads_fixture_js_1.entity)(to),
    required: false,
});
/** A type with more texts than a search key takes: its last one stands outside
 * the key, and has no folded copy. */
exports.GLAZE = 'custom_glazes';
exports.NICKNAME = 'Nickname';
const texts = Array.from({ length: 12 }, (_, at) => ({
    label: `Remark ${String(at + 1)}`,
    type: 'text',
}));
const state = (local) => `${N}state.${local}`;
const DESIGN = [
    {
        kind: 'changeSet',
        patches: [
            type('Kilns', [number('Level'), { label: 'Promised', type: 'date' }]),
            link(exports.KILN, 'Keeper', 'party'),
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(exports.KILN),
                initial: 'Cold',
                states: [{ label: 'Cold' }, { label: 'Hot' }],
                transitions: [
                    { label: 'Heat', from: 'Cold', to: 'Hot' },
                    { label: 'Cool', from: 'Hot', to: 'Cold' },
                ],
            },
            type('Firings'),
            {
                kind: 'addLineTable',
                entity: (0, role_reads_fixture_js_1.entity)(exports.FIRING),
                label: 'Loads',
                fields: [
                    { label: 'What', type: 'text', required: true },
                    { ...number('Quantity'), required: true },
                    number('Used'),
                ],
            },
            link(exports.LOAD, 'Kiln', exports.KILN),
            type('Glazes', [...texts, { label: exports.NICKNAME, type: 'text' }]),
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(exports.FIRING),
                initial: 'Planned',
                states: [{ label: 'Planned' }, { label: 'Burning' }, { label: 'Done' }],
                transitions: [
                    { label: 'Light', from: 'Planned', to: 'Burning' },
                    { label: 'Finish', from: 'Burning', to: 'Done' },
                ],
            },
        ],
    },
];
const lateKilns = {
    kind: 'declareStepDeadline',
    entity: (0, role_reads_fixture_js_1.entity)(exports.KILN),
    state: state(`${exports.KILN}_hot`),
    dayField: (0, role_reads_fixture_js_1.field)(`${exports.KILN}_promised`),
};
/** Whoever has the role sees the kilns they keep, and no other. */
const ownKilns = { ...(0, role_reads_fixture_js_1.hide)(exports.KILN), ownBy: (0, role_reads_fixture_js_1.relation)(`${exports.KILN}_keeper`) };
/** A figure an engine works out for every kiln, which a list may be sorted by. */
exports.DAYS_LATE = `northstar.steps:figure.late_${exports.KILN}`;
const FIGURE = (name) => `${N}list_figure.${exports.KILN}_list_${name}`;
exports.FIGURE = FIGURE;
const BAND = (name) => `${N}list_band.${exports.KILN}_list_${name}`;
/** Figures on the kilns' own list, in the words every list has for them. */
function withFigures(authored) {
    const query = (local) => ({
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId: `${N}query.${local}`,
    });
    const rows = {
        query: query(`${exports.LOAD}_list`),
        match: (0, role_reads_fixture_js_1.relation)(`${exports.LOAD}_kiln`),
        relation: true,
        quantity: (0, role_reads_fixture_js_1.field)(`${exports.LOAD}_quantity`),
    };
    const within = (...states) => ({
        relation: (0, role_reads_fixture_js_1.relation)(`${exports.LOAD}_parent`),
        query: query(`${exports.FIRING}_list`),
        field: `${N}derived_state_field.machine.${exports.FIRING}`,
        values: states.map((one) => state(`${exports.FIRING}_${one}`)),
    });
    const figures = {
        sums: [
            { figureId: (0, exports.FIGURE)('loaded'), rows, sum: 'rows' },
            {
                figureId: (0, exports.FIGURE)('done'),
                rows,
                within: within('done'),
                sum: 'rows',
            },
            {
                figureId: (0, exports.FIGURE)('open'),
                rows,
                within: within('burning'),
                settled: (0, role_reads_fixture_js_1.field)(`${exports.LOAD}_used`),
                sum: 'remaining',
            },
        ],
        totals: [
            {
                figureId: (0, exports.FIGURE)('left'),
                plus: [{ field: (0, role_reads_fixture_js_1.field)(`${exports.KILN}_level`) }],
                minus: [{ figure: (0, exports.FIGURE)('open') }],
            },
        ],
        bands: [
            {
                figureId: (0, exports.FIGURE)('state'),
                of: (0, exports.FIGURE)('left'),
                cases: [
                    { value: BAND('short'), label: 'Too much', below: { value: '0' } },
                ],
                otherwise: { value: BAND('fine'), label: 'Fine' },
            },
        ],
    };
    const surfaces = authored.surfaces.map((surface) => {
        if (surface.surfaceId !== exports.KILNS)
            return surface;
        const list = surface.list;
        const shown = ['loaded', 'done', 'open', 'left'].map((name, index) => ({
            columnId: `${N}list_column.${exports.KILN}_list_${name}`,
            field: (0, exports.FIGURE)(name),
            label: name,
            orderKey: 500 + index,
            role: 'value',
            priority: 50 + index,
            sortable: false,
        }));
        const slots = surface.slots;
        return {
            ...surface,
            slots: slots.some(({ slot }) => slot === 'savedViews')
                ? slots
                : [
                    ...slots,
                    {
                        ...slots[0],
                        slot: 'savedViews',
                        slotId: `${N}slot.${exports.KILN}_list_saved_views`,
                        orderKey: 15,
                    },
                ],
            list: {
                ...list,
                columns: [
                    ...list.columns,
                    ...shown,
                    {
                        columnId: exports.DAYS_LATE,
                        field: exports.DAYS_LATE,
                        figure: true,
                        label: 'Days late',
                        orderKey: 600,
                        role: 'value',
                        priority: 60,
                        sortable: true,
                    },
                ],
                figures,
                views: [
                    ...(list.views.length
                        ? list.views
                        : [
                            {
                                viewId: `${N}list_view.${exports.KILN}_list_all`,
                                label: 'All',
                                orderKey: 10,
                                filters: [],
                            },
                        ]),
                    {
                        viewId: `${N}list_view.${exports.KILN}_list_short`,
                        label: 'Too much',
                        orderKey: 900,
                        filters: [],
                        band: { figure: (0, exports.FIGURE)('state'), values: [BAND('short')] },
                    },
                ],
            },
        };
    });
    return { ...authored, surfaces };
}
function figureListsRelease(...more) {
    const { authored, said } = (0, role_reads_fixture_js_1.shopOf)(DESIGN, (made) => (0, role_reads_fixture_js_1.technicianRole)(made), lateKilns, ownKilns, ...more);
    strict_1.default.equal(said, null);
    // Installed as a next version of the shipped application.
    return (0, keyed_release_js_1.keyedRelease)({
        ...withFigures(authored),
        package: customization_fixture_js_1.firstPartyAuthored.package,
    });
}
/** The cursor of another page of the same list, `offset` rows from its start. */
function cursorAt(cursor, offset) {
    const { checksum, ...page } = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    strict_1.default.ok(checksum);
    const moved = { ...page, offset };
    return Buffer.from((0, index_js_1.canonicalize)({
        ...moved,
        checksum: (0, node_crypto_1.createHash)('sha256').update((0, index_js_1.canonicalize)(moved)).digest('hex'),
    })).toString('base64url');
}
/** One page of a list, asked for with the page's own arguments. */
function listAsker(gateway, view) {
    return async (ask, cursor = null) => {
        const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((one) => one.surfaceId === ask.surface);
        strict_1.default.ok(surface?.list, `no list ${ask.surface}`);
        const binding = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface);
        const list = { ...surface.list, pageSize: ask.pageSize ?? 100 };
        const url = new URL('http://list.local/');
        if (ask.view) {
            const chosen = list.views.find(({ label }) => label === ask.view);
            strict_1.default.ok(chosen, `no view ${ask.view}`);
            url.searchParams.set('view', chosen.viewId);
        }
        if (ask.search)
            url.searchParams.set('q', ask.search);
        const args = (0, list_declaration_js_1.declaredListArguments)(list, (0, list_declaration_js_1.readDeclaredListState)(list, url), {
            mode: 'page',
            now: new Date(),
            queryId: binding.query.queryId,
            scopeArguments: {
                [binding.query.legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
            },
        });
        const answer = await gateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: binding.query.queryId,
            arguments: {
                ...args,
                list: {
                    ...args.list,
                    ...ask.narrow,
                    ...(ask.matchMode && { matchMode: ask.matchMode }),
                    ...(ask.search !== undefined && { search: ask.search }),
                    ...(ask.sort && {
                        sort: [
                            {
                                fieldId: ask.sort.field,
                                direction: ask.sort.descending ? 'descending' : 'ascending',
                            },
                        ],
                    }),
                    cursor,
                },
            },
        });
        return {
            records: answer.records,
            total: answer.listCoverage.totalCount,
            next: answer.listCoverage.nextCursor,
        };
    };
}
const tableOf = (storage, local) => {
    const found = storage.entities.find((e) => e.entityId === (0, role_reads_fixture_js_1.entity)(local));
    strict_1.default.ok(found, `no table for ${local}`);
    return {
        name: `north_star_module.${found.physicalTableName}`,
        found,
        column: (fieldId) => {
            const column = found.columns.find((c) => c.canonicalFieldId === fieldId) ??
                found.derivedStateFields.find((c) => c.fieldId === fieldId);
            strict_1.default.ok(column, `no column ${fieldId}`);
            return column.physicalName;
        },
        link: (relationId) => storage.relations.find((r) => r.relationId === relationId).relationColumn
            .physicalName,
    };
};
exports.tableOf = tableOf;
exports.RECORDS = 10_000;
/** Of them, those anything is said about: ten lines each. */
const USED = 1_500;
/**
 * Fills both lists. Each row is a copy of one the start of the application made
 * and put away, so it holds whatever its table asks for; only what is said here
 * differs. `writer` has its triggers off.
 */
async function fillFigureLists(writer, storage, at, records = exports.RECORDS) {
    const text = (value) => `'${value.replaceAll("'", "''")}'`;
    // A made-up ID of the kind the product gives out.
    const id = (seed, n = 'g') => `overlay(overlay(md5('${seed}' || (${n})) placing '4' from 13) placing '8' from 17)::uuid`;
    // Every other sixth record is used, so that they lie across the whole list.
    const used = (n) => `((${n}) % ${String(Math.min(USED, records))}) * ${String(Math.max(1, Math.floor(records / USED)))} + 1`;
    const copy = async (local, count, changes, company = at.company ?? agent_world_js_1.COMPANY) => {
        const { name, found } = (0, exports.tableOf)(storage, local);
        const columns = (await (0, unit_stock_world_js_1.writableColumns)(writer, name)).split(',');
        const set = {
            tenant_id: `${text(at.tenant)}::uuid`,
            environment_id: `${text(at.environment)}::uuid`,
            legal_entity_id: `${text(company)}::uuid`,
            revision: '1',
            archived_at: 'NULL',
            ...changes,
        };
        const template = await writer.query(`SELECT 1 FROM ${name} LIMIT 1`);
        // A table nothing was ever written to has all its columns said here.
        const from = template.rowCount
            ? `(SELECT * FROM ${name} ORDER BY record_id LIMIT 1) r CROSS JOIN`
            : '';
        await writer.query(`INSERT INTO ${name} (${columns.join(', ')})
       SELECT ${columns
            .map((column) => {
            const bare = column.replaceAll('"', '');
            strict_1.default.ok(from || set[bare], `${local} ${bare} has no value`);
            return set[bare] ?? `r.${column}`;
        })
            .join(', ')}
         FROM ${from} generate_series(1, ${String(count)}) g`);
        strict_1.default.ok(found);
    };
    const option = (name) => text(`${N}option.${name}`);
    const [kiln, firing, load] = [exports.KILN, exports.FIRING, exports.LOAD].map((local) => (0, exports.tableOf)(storage, local));
    const kilns = (seed) => ({
        record_id: id(seed),
        [kiln.column((0, role_reads_fixture_js_1.field)(`${exports.KILN}_name`))]: `'Kiln ' || lpad(g::text, 6, '0')`,
        [kiln.column((0, role_reads_fixture_js_1.field)(`${exports.KILN}_level`))]: '(g % 50)::numeric',
        [kiln.column(`${N}derived_state_field.machine.${exports.KILN}`)]: `CASE WHEN g % 3 = 0 THEN ${text(state(`${exports.KILN}_hot`))} ELSE ${text(state(`${exports.KILN}_cold`))} END`,
        [kiln.column((0, role_reads_fixture_js_1.field)(`${exports.KILN}_promised`))]: "CASE WHEN g % 5 > 0 THEN date '2026-01-01' + g % 300 END",
        [kiln.link((0, role_reads_fixture_js_1.relation)(`${exports.KILN}_keeper`))]: `(CASE WHEN g % 20 = 1 THEN ${text(at.keepers[1])} ELSE ${text(at.keepers[0])} END)::uuid`,
    });
    const firings = (seed) => ({
        record_id: id(seed),
        [firing.column((0, role_reads_fixture_js_1.field)(`${exports.FIRING}_name`))]: `'Firing ' || g`,
        [firing.column(`${N}derived_state_field.machine.${exports.FIRING}`)]: `(ARRAY[${['planned', 'burning', 'done'].map((one) => text(state(`${exports.FIRING}_${one}`))).join(', ')}])[g % 3 + 1]`,
    });
    const loads = (seed, of, parent) => ({
        record_id: id(seed),
        archived_at: 'CASE WHEN g % 97 = 0 THEN now() END',
        [load.column((0, role_reads_fixture_js_1.field)(`${exports.LOAD}_line_number`))]: '(g % 10 + 1)::numeric',
        [load.column((0, role_reads_fixture_js_1.field)(`${exports.LOAD}_what`))]: `'Load ' || g`,
        [load.column((0, role_reads_fixture_js_1.field)(`${exports.LOAD}_quantity`))]: '(g % 7 + 1)::numeric',
        [load.column((0, role_reads_fixture_js_1.field)(`${exports.LOAD}_used`))]: 'CASE WHEN g % 4 = 0 THEN 9 WHEN g % 4 = 1 THEN 1 END::numeric',
        [load.link((0, role_reads_fixture_js_1.relation)(`${exports.LOAD}_kiln`))]: id(of, used('g')),
        [load.link((0, role_reads_fixture_js_1.relation)(`${exports.LOAD}_parent`))]: id(parent, '(g - 1) / 10 + 1'),
    });
    const lines = Math.min(USED, records) * 10;
    await copy(exports.KILN, records, kilns('kiln'));
    await copy(exports.FIRING, lines / 10, firings('firing'));
    await copy(exports.LOAD, lines, loads('load', 'kiln', 'firing'));
    // Another company has its own, which count nowhere here.
    await copy(exports.KILN, 1_000, kilns('far-kiln'), at.otherCompany);
    await copy(exports.FIRING, 100, firings('far-firing'), at.otherCompany);
    await copy(exports.LOAD, 1_000, loads('far', 'far-kiln', 'far-firing'), at.otherCompany);
    const item = (0, exports.tableOf)(storage, 'item');
    const its = (name) => item.column((0, role_reads_fixture_js_1.field)(`item_${name}`));
    await copy('item', records, {
        record_id: id('item'),
        [its('sku')]: `'S-' || lpad(g::text, 6, '0')`,
        [its('name')]: `'Sample ' || g`,
        [its('reorder_rule')]: option('item_reorder_rule_manual'),
        [its('inventory_policy')]: option('item_inventory_policy_stocked'),
        [its('reorder_point')]: 'CASE WHEN g % 8 = 1 THEN 5 END::numeric',
        [its('reorder_up_to')]: 'CASE WHEN g % 8 = 1 THEN 20 END::numeric',
    });
    const place = (0, exports.tableOf)(storage, 'location');
    for (const [seed, status] of [
        ['here', 'usable'],
        ['aside', 'quarantine'],
    ])
        await copy('location', 1, {
            record_id: id(seed),
            [place.column((0, role_reads_fixture_js_1.field)('location_code'))]: text(`LS-${seed}`),
            [place.column((0, role_reads_fixture_js_1.field)('location_status'))]: option(`location_status_${status}`),
        });
    const placed = (n) => `(CASE WHEN (${n}) % 2 = 0 THEN ${id('here', '1')} ELSE ${id('aside', '1')} END)::text`;
    const balance = (0, exports.tableOf)(storage, 'posted_stock_balance');
    const has = (name) => balance.column((0, role_reads_fixture_js_1.field)(`posted_stock_balance_${name}`));
    await copy('posted_stock_balance', Math.min(USED, records) * 2, {
        record_id: id('balance'),
        [has('item_id')]: `${id('item', used('g / 2'))}::text`,
        [has('location_id')]: placed('g'),
        [has('posted_quantity')]: '(g % 30)::numeric',
        [has('unit_id')]: `'EA'`,
    });
    // Items are shared: another company's stock of the same ones counts nowhere.
    await copy('posted_stock_balance', Math.min(USED, records), {
        record_id: id('far-balance'),
        [has('item_id')]: `${id('item', used('g'))}::text`,
        [has('location_id')]: `${id('here', '1')}::text`,
        [has('posted_quantity')]: '1000::numeric',
        [has('unit_id')]: `'EA'`,
    }, at.otherCompany);
    const hold = (0, exports.tableOf)(storage, 'reservation');
    const held = (name) => hold.column((0, role_reads_fixture_js_1.field)(`reservation_${name}`));
    const kept = (0, exports.tableOf)(storage, 'reservation_balance');
    await copy('reservation', Math.min(USED, records), {
        record_id: id('hold'),
        [held('number')]: `'H-LS-' || g`,
        [held('state')]: option('reservation_state_active'),
        [held('item_id')]: `${id('item', used('g'))}::text`,
        [held('location_id')]: placed('g'),
        [held('quantity')]: '2',
    });
    await copy('reservation_balance', Math.min(USED, records), {
        record_id: id('kept'),
        [kept.column((0, role_reads_fixture_js_1.field)('reservation_balance_remaining_quantity'))]: '(g % 3)::numeric',
        [kept.column((0, role_reads_fixture_js_1.field)('reservation_balance_unit_id'))]: `'EA'`,
        [kept.link((0, role_reads_fixture_js_1.relation)('reservation_balance_reservation'))]: id('hold'),
    });
    // Only the frozen design has the retired orders (BUILT-IN-OUT-1).
    const retired = storage.entities.some((e) => e.entityId === (0, role_reads_fixture_js_1.entity)('sales_order_line'));
    for (const [order, done, amount] of retired
        ? [
            ['purchase_order', 'purchase_order_received', 'received'],
            ['sales_order', 'sales_order_shipped', 'shipped'],
        ]
        : []) {
        const [head, line, part] = [order, `${order}_line`, done].map((local) => (0, exports.tableOf)(storage, local));
        await copy(order, lines / 20, {
            record_id: id(order),
            [head.column((0, role_reads_fixture_js_1.field)(`${order}_number`))]: `'LS-${order}-' || g`,
            [head.column(`${N}derived_state_field.machine.${order}_lifecycle`)]: `CASE WHEN g % 3 = 0 THEN ${text(state(`${order}_draft`))} ELSE ${text(state(`${order}_released`))} END`,
        });
        await copy(`${order}_line`, lines / 2, {
            record_id: id(`${order}_line`),
            [line.column((0, role_reads_fixture_js_1.field)(`${order}_line_line_number`))]: '(g % 10 + 1)::numeric',
            [line.column((0, role_reads_fixture_js_1.field)(`${order}_line_item_id`))]: `${id('item', used('g'))}::text`,
            [line.column((0, role_reads_fixture_js_1.field)(`${order}_line_ordered_quantity`))]: order === 'sales_order'
                ? '(CASE WHEN g % 100 < 25 THEN 60 ELSE g % 9 + 1 END)::numeric'
                : '(g % 9 + 1)::numeric',
            [line.link((0, role_reads_fixture_js_1.relation)(`${order}_line_order`))]: id(order, '(g - 1) / 10 + 1'),
        });
        await copy(done, lines / 4, {
            record_id: id(done),
            [part.column((0, role_reads_fixture_js_1.field)(`${done}_${amount}_quantity`))]: '(g % 4 + 1)::numeric',
            [part.column((0, role_reads_fixture_js_1.field)(`${done}_unit_id`))]: `'EA'`,
            [part.link((0, role_reads_fixture_js_1.relation)(`${done}_order_line`))]: id(`${order}_line`, 'g * 2'),
        });
    }
    await writer.query('ANALYZE');
}
