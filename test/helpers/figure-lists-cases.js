"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.figureLists = figureLists;
/**
 * LIST-SPEED-1: the cases of `figure-lists.test.ts`, which stands on the
 * application as it ships, and of `figure-lists-orders.test.ts`, which asks the
 * same of the retired orders on the frozen design (BUILT-IN-OUT-1).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const buying_needs_js_1 = require("../../packages/postgres-provider/src/buying-needs.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const figure_lists_world_js_1 = require("./figure-lists-world.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const role_reads_world_js_1 = require("./role-reads-world.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
const RECORDS = 1_000;
const LINES = RECORDS * 10;
const N = 'northstar.app:';
/** Rows a statement took from each table, those it threw away counted too. */
function readFrom(node, into = new Map()) {
    const table = node['Relation Name'];
    if (table)
        into.set(table, (into.get(table) ?? 0) +
            node['Actual Loops'] *
                (node['Actual Rows'] +
                    (node['Rows Removed by Filter'] ?? 0) +
                    (node['Rows Removed by Index Recheck'] ?? 0)));
    into.set(COMPARED, (into.get(COMPARED) ?? 0) +
        node['Actual Loops'] * (node['Rows Removed by Join Filter'] ?? 0));
    for (const part of node.Plans ?? [])
        readFrom(part, into);
    return into;
}
/** Under this name: pairs of rows compared one by one and thrown away. */
const COMPARED = 'compared';
/** What each statement of a list read, while something listens. In place before
 * the application is, which keeps the way to ask it finds. */
let heard = null;
const prototype = pg_1.default.Client.prototype;
const asked = prototype.query;
prototype.query = function (...of) {
    const [given, values] = of;
    const config = given;
    const text = typeof given === 'string' ? given : config?.text;
    const into = heard;
    if (into === null ||
        !text?.includes('"table_source"') ||
        typeof of.at(-1) === 'function')
        return asked.apply(this, of);
    return (async () => {
        const { rows } = (await asked.call(this, `EXPLAIN (ANALYZE, FORMAT JSON) ${text}`, values ?? config.values));
        into.push(readFrom(rows[0]['QUERY PLAN'][0].Plan));
        return asked.apply(this, of);
    })();
};
async function watched(run) {
    const read = [];
    heard = read;
    try {
        await run();
        return read;
    }
    finally {
        heard = null;
    }
}
const SEARCHES = [
    ['begins', 'Кр'],
    ['begins', '12'],
    ['begins', 'Ωμ'],
    ['begins', '北'],
    ['begins', 'stras'],
    ['begins', 'i'],
    ['begins', 'İst'],
    ['begins', 'cr'],
    ['exactly', 'КРАН'],
    ['exactly', 'кран 12'],
    ['exactly', '12'],
    ['exactly', 'ωμεγα'],
    ['exactly', '北京'],
    ['exactly', 'STRASSE'],
    ['exactly', 'straße'],
    ['exactly', 'İstanbul'],
    ['exactly', 'istanbul'],
    ['nearly', 'Крон'],
    ['nearly', 'ωμηγα'],
    ['nearly', 'strase'],
    ['nearly', 'istambul'],
    ['nearly', 'crame'],
    [undefined, 'ран'],
    [undefined, '京'],
    [undefined, 'RASS'],
];
/** What the same words found before lists were made faster (main 5d5a975ddf). */
const FOUND = {
    'begins 12': ['12'],
    'begins cr': ['Crane'],
    'begins i': ['İstanbul'],
    'begins stras': ['Straße'],
    'begins İst': [],
    'begins Ωμ': ['Ωμεγα'],
    'begins Кр': ['Кран', 'Кран 12'],
    'begins 北': ['北京', '北京 12'],
    'exactly 12': ['12'],
    'exactly STRASSE': ['Straße'],
    'exactly istanbul': ['İstanbul'],
    'exactly straße': ['Straße'],
    'exactly İstanbul': [],
    'exactly ωμεγα': ['Ωμεγα'],
    'exactly КРАН': ['Кран'],
    'exactly кран 12': ['Кран 12'],
    'exactly 北京': ['北京'],
    'holds RASS': ['Straße'],
    'holds ран': ['Кран', 'Кран 12'],
    'holds 京': ['北京', '北京 12'],
    'nearly crame': ['Crane'],
    'nearly istambul': ['İstanbul'],
    'nearly strase': ['Straße'],
    'nearly ωμηγα': ['Ωμεγα'],
    'nearly Крон': ['Кран', 'Кран 12'],
};
/** `old`: only what is asked of the retired orders, on the frozen design. */
async function figureLists(t, name, old = false) {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)(name, (0, figure_lists_world_js_1.figureListsRelease)());
    const { rows: pointers } = await w.admin.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
         FROM platform.active_release_pointers WHERE tenant_id = $1`, [w.tenant]);
    const storage = pointers[0].plan;
    const writer = await w.admin.connect();
    try {
        await writer.query('SET session_replication_role = replica');
        await (0, figure_lists_world_js_1.fillFigureLists)(writer, storage, {
            tenant: w.tenant,
            environment: w.environment,
            otherCompany: w.companyB,
            keepers: [w.ana.worker, w.ben.worker],
        }, RECORDS);
    }
    finally {
        await writer.query('RESET session_replication_role');
        writer.release();
    }
    const bare = (local) => (0, figure_lists_world_js_1.tableOf)(storage, local).found.physicalTableName;
    const ask = (who, what, offset = 0) => w.run(who.actor, async (view) => {
        const read = (0, figure_lists_world_js_1.listAsker)(w.world.runtime.queryGateway, view);
        if (offset === 0)
            return read(what);
        const first = await read(what);
        strict_1.default.ok(first.next, 'there is no other page');
        return read(what, (0, figure_lists_world_js_1.cursorAt)(first.next, offset));
    });
    /** What each kiln's figures are, from the stored rows one by one. */
    const [kiln, firing, load] = [figure_lists_world_js_1.KILN, figure_lists_world_js_1.FIRING, figure_lists_world_js_1.LOAD].map((local) => (0, figure_lists_world_js_1.tableOf)(storage, local));
    const stage = firing.column(`${N}derived_state_field.machine.${figure_lists_world_js_1.FIRING}`);
    const { rows: loads } = await w.admin.query(`SELECT l.${load.link((0, role_reads_fixture_js_1.relation)(`${figure_lists_world_js_1.LOAD}_kiln`))}::text AS kiln,
              l.${load.column((0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.LOAD}_quantity`))}::text AS quantity,
              coalesce(l.${load.column((0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.LOAD}_used`))}, 0)::text AS used,
              split_part(f.${stage}, 'firings_', 2) AS stage
         FROM ${load.name} l
         JOIN ${firing.name} f ON f.record_id = l.${load.link((0, role_reads_fixture_js_1.relation)(`${figure_lists_world_js_1.LOAD}_parent`))}
        WHERE l.archived_at IS NULL AND l.legal_entity_id <> $1`, [w.companyB]);
    const { rows: kilns } = await w.admin.query(`SELECT record_id::text AS id, ${kiln.column((0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.KILN}_name`))} AS name,
              ${kiln.column((0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.KILN}_level`))}::text AS level,
              ${kiln.link((0, role_reads_fixture_js_1.relation)(`${figure_lists_world_js_1.KILN}_keeper`))}::text AS keeper
         FROM ${kiln.name} WHERE archived_at IS NULL AND legal_entity_id <> $1`, [w.companyB]);
    const truth = new Map(kilns.map(({ id, name, level, keeper }) => {
        const own = loads.filter((one) => one.kiln === id);
        const sum = (rows) => rows.reduce((all, { quantity }) => all + Number(quantity), 0);
        const open = own
            .filter((one) => one.stage === 'burning')
            .reduce((all, { quantity, used }) => all + Math.max(Number(quantity) - Number(used), 0), 0);
        return [
            id,
            {
                name: name,
                keeper: keeper,
                loaded: sum(own),
                done: sum(own.filter((one) => one.stage === 'done')),
                open,
                left: Number(level) - open,
                level: Number(level),
            },
        ];
    }));
    const short = [...truth].flatMap(([id, { left }]) => (left < 0 ? [id] : []));
    strict_1.default.ok(short.length > 20, `too few to say anything: ${short.length}`);
    const right = ({ records }, what) => {
        for (const { recordId, values } of records)
            for (const name of ['loaded', 'done', 'open', 'left'])
                strict_1.default.equal(Number(values[(0, figure_lists_world_js_1.FIGURE)(name)]), truth.get(recordId)?.[name], `${what}: ${name} of ${recordId}`);
    };
    /** What stands beside the items: the lines of the retired orders too. */
    const ordered = old
        ? ['purchase_order_line', 'sales_order_line']
        : [];
    /** Asked once, on the application as it ships. */
    const ships = old ? () => Promise.resolve() : (what, run) => t.test(what, run);
    await ships('the figures are those of the stored rows', async () => {
        const first = await ask(w.ana, { surface: figure_lists_world_js_1.KILNS });
        strict_1.default.equal(first.total, RECORDS);
        strict_1.default.equal(first.records.length, 100);
        right(first, 'the first page');
        const last = await ask(w.ana, { surface: figure_lists_world_js_1.KILNS }, RECORDS - 100);
        strict_1.default.equal(last.records.length, 100);
        strict_1.default.equal(last.next, null);
        strict_1.default.equal(last.total, RECORDS);
        right(last, 'the last page');
        const past = await ask(w.ana, { surface: figure_lists_world_js_1.KILNS }, RECORDS + 100);
        strict_1.default.deepEqual([past.records.length, past.total], [0, RECORDS]);
    });
    await ships('a view keeps every row its figure says, and counts them', async () => {
        const found = await ask(w.ana, {
            surface: figure_lists_world_js_1.KILNS,
            view: 'Too much',
            pageSize: 100,
        });
        strict_1.default.equal(found.total, short.length);
        right(found, 'too much');
        const ids = found.records.map(({ recordId }) => recordId);
        for (const id of ids)
            strict_1.default.ok(short.includes(id), `${id} is not short`);
        strict_1.default.equal(ids.length, Math.min(100, short.length));
    });
    await ships('a list sorted by a figure keeps its order over pages', async () => {
        const sort = { field: figure_lists_world_js_1.DAYS_LATE, descending: true };
        const seen = [];
        for (let offset = 0; offset < 300; offset += 100)
            for (const { values } of (await ask(w.ana, { surface: figure_lists_world_js_1.KILNS, sort }, offset)).records)
                seen.push(Number(values[figure_lists_world_js_1.DAYS_LATE] ?? -1));
        strict_1.default.ok(seen[0] > 0, 'no kiln is late');
        strict_1.default.deepEqual(seen, [...seen].sort((a, b) => b - a));
    });
    await ships('whoever sees their own sees no other', async () => {
        const own = [...truth].filter(([, { keeper }]) => keeper === w.ben.worker);
        strict_1.default.ok(own.length > 0 && own.length < RECORDS);
        const found = await ask(w.ben, { surface: figure_lists_world_js_1.KILNS });
        strict_1.default.equal(found.total, own.length);
        right(found, 'own');
        const kept = await ask(w.ben, { surface: figure_lists_world_js_1.KILNS, view: 'Too much' });
        strict_1.default.equal(kept.total, own.filter(([, { left }]) => left < 0).length, 'a count told of kilns that are not theirs');
    });
    await t.test('another company’s stock moves no row in or out', async () => {
        const onHand = `${N}list_figure.item_stock_list_on_hand`;
        const all = await ask(w.ana, {
            surface: figure_lists_world_js_1.STOCK,
            view: 'All',
            search: 'S-0',
        });
        for (const { values } of all.records)
            strict_1.default.ok(Number(values[onHand]) < 1_000, 'another company was counted');
        // Each item short of its point stays short, whatever the other one has.
        const projected = `${N}list_figure.item_buying_list_projected`;
        const point = `${N}list_figure.item_buying_list_reorder_point`;
        const stock = `${N}list_figure.item_stock_list_projected`;
        const due = await ask(w.ana, { surface: figure_lists_world_js_1.BUYING });
        const shown = new Map();
        const items = (await ask(w.ana, { surface: figure_lists_world_js_1.STOCK, view: 'All' })).total;
        for (let offset = 0; offset < items; offset += 100)
            for (const { recordId, values } of (await ask(w.ana, { surface: figure_lists_world_js_1.STOCK, view: 'All' }, offset)).records)
                if (values[`${N}list_figure.item_stock_list_reorder_point`] !== null)
                    shown.set(recordId, Number(values[stock]) -
                        Number(values[`${N}list_figure.item_stock_list_reorder_point`]));
        const wanted = [...shown].filter(([, over]) => over <= 0);
        strict_1.default.ok(wanted.length > 20);
        strict_1.default.equal(due.total, wanted.length, 'items to buy went missing');
        for (const { values } of due.records)
            strict_1.default.ok(Number(values[projected]) <= Number(values[point]));
    });
    await t.test('a page reads the lines of its own rows, by an index', async () => {
        for (const [what, surface, offset, tables] of [
            ...(old
                ? []
                : [
                    ['kilns, first page', figure_lists_world_js_1.KILNS, 0, [figure_lists_world_js_1.LOAD]],
                    ['kilns, last page', figure_lists_world_js_1.KILNS, RECORDS - 100, [figure_lists_world_js_1.LOAD]],
                ]),
            [
                'items, last page',
                figure_lists_world_js_1.STOCK,
                RECORDS - 100,
                [...ordered, 'posted_stock_balance'],
            ],
        ]) {
            const first = await ask(w.ana, { surface });
            const read = await watched(() => w.run(w.ana.actor, (view) => (0, figure_lists_world_js_1.listAsker)(w.world.runtime.queryGateway, view)({ surface }, offset ? (0, figure_lists_world_js_1.cursorAt)(first.next, offset) : null)));
            strict_1.default.equal(read.length, 1, `${what}: the count is read apart again`);
            for (const table of tables) {
                const rows = read[0].get(bare(table)) ?? 0;
                strict_1.default.ok(rows > 0, `${what}: nothing of ${table} was read`);
                strict_1.default.ok(rows <= 101 * 10 * 6, `${what}: ${String(rows)} rows of ${table} were read for a hundred records: a figure has lost its index`);
            }
        }
    });
    await t.test('a view by a figure reads the lines once for all', async () => {
        for (const [what, surface, view, tables] of [
            ...(old ? [] : [['kilns', figure_lists_world_js_1.KILNS, 'Too much', [figure_lists_world_js_1.LOAD]]]),
            ['items', figure_lists_world_js_1.STOCK, 'Shortage', [...ordered, 'posted_stock_balance']],
        ]) {
            const read = await watched(() => ask(w.ana, { surface, view }));
            strict_1.default.equal(read.length, 1, `${what}: the count is read apart again`);
            for (const table of tables)
                strict_1.default.ok((read[0].get(bare(table)) ?? 0) <= 4 * LINES, `${what}: ${String(read[0].get(bare(table)))} rows of ${table} were read`);
        }
    });
    await ships('rows with the same figure stand once each, in one order, over all pages', async () => {
        const rank = new Map([...truth]
            .sort(([a, x], [b, y]) => x.level - y.level || (a < b ? -1 : 1))
            .map(([id], at) => [id, at]));
        for (const sort of [
            { field: (0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.KILN}_level`) },
            { field: figure_lists_world_js_1.DAYS_LATE, descending: true },
        ]) {
            const seen = [];
            for (let offset = 0; offset < RECORDS; offset += 100)
                for (const { recordId, values } of (await ask(w.ana, { surface: figure_lists_world_js_1.KILNS, sort }, offset)).records)
                    seen.push({
                        id: recordId,
                        late: Number(values[figure_lists_world_js_1.DAYS_LATE] ?? -1),
                    });
            strict_1.default.equal(seen.length, RECORDS);
            strict_1.default.equal(new Set(seen.map(({ id }) => id)).size, RECORDS);
            if (!('descending' in sort))
                strict_1.default.deepEqual(seen.map(({ id }) => rank.get(id)), [...rank.values()]);
            else
                strict_1.default.deepEqual(seen, [...seen].sort((a, b) => b.late - a.late || (a.id < b.id ? -1 : 1)));
        }
    });
    await t.test('a text that is nearly the ID of an item counts for no item', async () => {
        const figures = async (what) => {
            const { records, total } = await ask(w.ana, what);
            return { total, rows: records.map(({ values }) => values) };
        };
        const asks = [
            { surface: figure_lists_world_js_1.STOCK, view: 'All' },
            { surface: figure_lists_world_js_1.STOCK, view: 'Shortage' },
            { surface: figure_lists_world_js_1.BUYING },
        ];
        const before = await Promise.all(asks.map(figures));
        const editor = await w.admin.connect();
        try {
            await editor.query('SET session_replication_role = replica');
            for (const [local, column] of [
                ['posted_stock_balance', 'posted_stock_balance_item_id'],
                ...ordered.map((one) => [one, `${one}_item_id`]),
            ]) {
                const table = (0, figure_lists_world_js_1.tableOf)(storage, local);
                const item = table.column((0, role_reads_fixture_js_1.field)(column));
                const columns = (await (0, unit_stock_world_js_1.writableColumns)(editor, table.name)).split(',');
                const { rowCount } = await editor.query(`INSERT INTO ${table.name} (${columns.join(', ')})
               SELECT ${columns
                    .map((one) => one.replaceAll('"', '') === 'record_id'
                    ? 'gen_random_uuid()'
                    : one.replaceAll('"', '') === item
                        ? 'near.text'
                        : `r.${one}`)
                    .join(', ')}
                 FROM (SELECT * FROM ${table.name} WHERE archived_at IS NULL AND legal_entity_id <> $1 ORDER BY record_id LIMIT 200) r
                CROSS JOIN LATERAL (VALUES (upper(r.${item})), (' ' || r.${item}), (r.${item} || ' '), ('no item'), ('')) AS near(text)`, [w.companyB]);
                strict_1.default.equal(rowCount, 1_000, local);
            }
        }
        finally {
            await editor.query('RESET session_replication_role');
            editor.release();
        }
        strict_1.default.deepEqual(await Promise.all(asks.map(figures)), before);
    });
    if (old)
        await t.test('three of the retired orders read their own lines', async () => {
            const orders = await ask(w.ana, { surface: figure_lists_world_js_1.SALES, view: 'To ship' });
            const some = orders.records.slice(0, 3);
            strict_1.default.equal(some.length, 3);
            const open = {
                surface: figure_lists_world_js_1.SALES,
                view: 'To ship',
                narrow: { recordIds: some.map(({ recordId }) => recordId) },
            };
            const shown = await ask(w.ana, open);
            strict_1.default.equal(shown.total, 3);
            for (const one of shown.records)
                strict_1.default.deepEqual(one, some.find(({ recordId }) => recordId === one.recordId));
            for (const table of ['sales_order_line', 'sales_order_shipped']) {
                const [read] = await watched(() => ask(w.ana, open));
                const rows = read.get(bare(table)) ?? 0;
                // PostgreSQL rounds the rows of a step to a whole number for each time
                // it ran, so a few shipped lines may be told as none.
                strict_1.default.ok(rows > 0 || table === 'sales_order_shipped', `nothing of ${table} was read`);
                strict_1.default.ok(rows <= 3 * 10 * 12, `${String(rows)} rows of ${table} were read for three records`);
            }
        });
    await ships('a view of a few records reads the lines of those and no others', async () => {
        const few = short.slice(0, 3);
        const kept = {
            surface: figure_lists_world_js_1.KILNS,
            view: 'Too much',
            narrow: { recordIds: few },
        };
        const found = await ask(w.ana, kept);
        strict_1.default.deepEqual(found.records.map(({ recordId }) => recordId).sort(), [...few].sort());
        right(found, 'a few kilns');
        const [read] = await watched(() => ask(w.ana, kept));
        const rows = read.get(bare(figure_lists_world_js_1.LOAD)) ?? 0;
        strict_1.default.ok(rows > 0, 'nothing of the loads was read');
        strict_1.default.ok(rows <= 3 * 10 * 12, `${String(rows)} loads were read for three records`);
        // One keeper's own kilns, by the link: the same rows, all of them.
        const own = [...truth].filter(([, { keeper, left }]) => keeper === w.ben.worker && left < 0);
        const by = await ask(w.ana, {
            surface: figure_lists_world_js_1.KILNS,
            view: 'Too much',
            narrow: {
                referenceScope: {
                    relationId: (0, role_reads_fixture_js_1.relation)(`${figure_lists_world_js_1.KILN}_keeper`),
                    recordId: w.ben.worker,
                },
            },
        });
        strict_1.default.deepEqual(by.records.map(({ recordId }) => recordId).sort(), own.map(([id]) => id).sort());
        right(by, 'one keeper');
    });
    await ships('the server reads a whole stock list at once, and nobody else does', async () => {
        const of = (local, portion) => w.run(w.ana.actor, (view) => (0, buying_needs_js_1.stockListRows)(w.world.runtime.queryGateway, view, local, '_all', agent_world_js_1.COMPANY, portion));
        let all;
        const read = await watched(async () => {
            all = await of('item_stock_list');
        });
        const listed = [];
        for (let offset = 0; offset < all.total; offset += 100)
            listed.push(...(await ask(w.ana, { surface: figure_lists_world_js_1.STOCK, view: 'All' }, offset))
                .records);
        strict_1.default.equal(all.total, listed.length);
        // One by one: a difference names its row.
        const page = new Map(listed.map((one) => [
            one.recordId,
            one,
        ]));
        strict_1.default.equal(new Set(all.rows.map((one) => one.recordId)).size, page.size);
        for (const one of all.rows)
            strict_1.default.deepEqual(one.values, page.get(one.recordId)?.values);
        strict_1.default.equal(read.length, 1, 'the list was read page by page');
        // A portion is no bound: whatever its size, the whole list comes.
        const parts = await of('item_stock_list', 300);
        strict_1.default.deepEqual(parts, all);
        const ids = [...truth.keys()];
        const named = (portions, recordIds) => w.run(w.ana.actor, (view) => (0, figure_lists_world_js_1.listAsker)({
            invoke: (asker, request) => w.world.runtime.queryGateway.invoke(asker, request, portions ? { listPortions: true } : {}),
        }, view)({
            surface: figure_lists_world_js_1.KILNS,
            view: 'Too much',
            pageSize: 2_000,
            narrow: { recordIds },
        }));
        const portion = await named(true, ids);
        strict_1.default.equal(portion.records.length, short.length);
        right(portion, 'a portion of named kilns');
        // From outside a page stays a hundred, and names a hundred at most.
        const wide = await ask(w.ana, { surface: figure_lists_world_js_1.STOCK, pageSize: 2_000 });
        strict_1.default.equal(wide.records.length, 100);
        strict_1.default.ok(wide.next);
        await strict_1.default.rejects(named(false, ids.slice(0, 101)), /a hundred/u);
        for (const narrow of [
            { listPortions: true },
            { portions: true },
            { outputMode: 'listPortions' },
        ])
            await strict_1.default.rejects(ask(w.ana, { surface: figure_lists_world_js_1.STOCK, pageSize: 2_000, narrow }), index_js_1.SharedListContractError);
    });
    await ships('a word of any alphabet is found in a text outside the search key', async () => {
        const glaze = (0, figure_lists_world_js_1.tableOf)(storage, figure_lists_world_js_1.GLAZE).found;
        const nickname = glaze.columns.find(({ canonicalFieldId }) => canonicalFieldId === (0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.GLAZE}_nickname`));
        strict_1.default.ok(!glaze.searchKey?.segments.some(({ sourceColumn }) => sourceColumn === nickname.physicalName) &&
            !glaze.foldedColumns.some(({ sourceColumn }) => sourceColumn === nickname.physicalName), `${figure_lists_world_js_1.NICKNAME} stands in the key: this asks nothing`);
        for (const [at, text] of [
            'Кран',
            'Кран 12',
            'Ωμεγα',
            '北京',
            '北京 12',
            'Straße',
            'İstanbul',
            'Crane',
            '12',
        ].entries())
            await w.made(figure_lists_world_js_1.GLAZE, { name: `G${String(at)}`, nickname: text });
        const found = async (matchMode, search) => (await ask(w.ana, {
            surface: `${N}surface.${figure_lists_world_js_1.GLAZE}_list`,
            search,
            ...(matchMode && { matchMode }),
        })).records
            .map(({ values }) => String(values[(0, role_reads_fixture_js_1.field)(`${figure_lists_world_js_1.GLAZE}_nickname`)]))
            .sort();
        const answers = {};
        for (const [how, search] of SEARCHES)
            answers[`${how ?? 'holds'} ${search}`] = await found(how, search);
        strict_1.default.deepEqual(answers, FOUND);
    });
    await ships('a company among fifty others is not compared line by line', async () => {
        // Where many companies share a table PostgreSQL expects one row of
        // each, and would meet every record with every sum in turn.
        const editor = await w.admin.connect();
        try {
            await editor.query('SET session_replication_role = replica');
            await editor.query('CREATE TEMP TABLE others AS SELECT gen_random_uuid() AS tenant_id, gen_random_uuid() AS environment_id, gen_random_uuid() AS legal_entity_id FROM generate_series(1, 50)');
            for (const [table, rows] of [
                [kiln, 500],
                [firing, 250],
                [load, 2_500],
            ]) {
                const columns = (await (0, unit_stock_world_js_1.writableColumns)(editor, table.name)).split(',');
                await editor.query(`INSERT INTO ${table.name} (${columns.join(', ')})
               SELECT ${columns
                    .map((one) => ['tenant_id', 'environment_id', 'legal_entity_id'].includes(one.replaceAll('"', '').trim())
                    ? `o.${one}`
                    : `r.${one}`)
                    .join(', ')}
                 FROM others o CROSS JOIN (SELECT * FROM ${table.name} WHERE tenant_id = $1 AND legal_entity_id <> $2 ORDER BY record_id LIMIT ${String(rows)}) r`, [w.tenant, w.companyB]);
                await editor.query(`ANALYZE ${table.name}`);
            }
        }
        finally {
            await editor.query('RESET session_replication_role');
            editor.release();
        }
        const what = { surface: figure_lists_world_js_1.KILNS, view: 'Too much' };
        const found = await ask(w.ana, what);
        strict_1.default.equal(found.total, short.length);
        right(found, 'among others');
        const [read] = await watched(() => ask(w.ana, what));
        const compared = read.get(COMPARED) ?? 0;
        strict_1.default.ok(compared <= 4 * LINES, `${String(compared)} pairs of rows were compared one by one`);
        const lines = read.get(bare(figure_lists_world_js_1.LOAD)) ?? 0;
        strict_1.default.ok(lines <= 4 * LINES, `${String(lines)} loads were read`);
    });
    await w.close();
}
