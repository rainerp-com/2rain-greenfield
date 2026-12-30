"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-688 (estimate 200 s)
/**
 * SMART-LIST-1 on PostgreSQL: a list whose rows an engine gives, where the
 * engine is one only this test registers and every record type is made up. The
 * page, each tab, the total, the card, the file and a second company hold the
 * amounts worked out by hand, and who may not see an amount is told nothing by
 * it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_days_js_1 = require("../helpers/company-days.js");
const money_out_engine_js_1 = require("../helpers/money-out-engine.js");
const money_out_reader_js_1 = require("../helpers/money-out-reader.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const LIST = `${agent_world_js_1.NS}:surface.custom_money_out_list`;
const view = (label) => `${agent_world_js_1.NS}:list_view.custom_custom_money_out_list_${label.toLowerCase().replaceAll(' ', '_')}`;
const value = (valueId) => ({ kind: 'engine', schemaVersion: 'v6', valueId });
const left = (more = '0', currency = 'CAD') => (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.left), 'greaterThan', (0, view_condition_fixture_js_1.number)(more, currency));
const DEAR = `${agent_world_js_1.NS}:surface.custom_dear_money_list`;
const late = (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.due), 'lessThan', (0, view_condition_fixture_js_1.today)()), left());
const COLUMNS = [
    money_out_engine_js_1.OUT.name,
    money_out_engine_js_1.OUT.kind,
    money_out_engine_js_1.OUT.due,
    money_out_engine_js_1.OUT.late,
    money_out_engine_js_1.OUT.left,
    money_out_engine_js_1.OUT.currency,
    money_out_engine_js_1.OUT.said,
];
const saved = (surface, label, more) => ({
    kind: 'saveListView',
    surface,
    label,
    columns: COLUMNS,
    sort: [{ column: money_out_engine_js_1.OUT.due, direction: 'ascending' }],
    filters: [],
    ...more,
});
const changes = [
    saved(money_out_engine_js_1.MONEY_OUT, 'Late', {
        listLabel: 'Money out',
        conditions: late,
        totals: [money_out_engine_js_1.OUT.left],
    }),
    saved(LIST, 'Everything', {
        columns: [money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.due, money_out_engine_js_1.OUT.late],
    }),
    // It goes by no amount, but a condition of it may not be told either.
    saved(LIST, 'Dear', {
        columns: [money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.due],
        conditions: left('100'),
    }),
    // A list with this one view, and none beside it.
    saved(money_out_engine_js_1.MONEY_OUT, 'Very dear', {
        listLabel: 'Dear money',
        columns: [money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.due],
        conditions: left('100'),
    }),
    {
        kind: 'addMetricCard',
        label: 'Late money',
        surface: LIST,
        view: view('Late'),
    },
    {
        kind: 'addMetricCard',
        label: 'All that is open',
        surface: LIST,
        view: view('Everything'),
    },
];
(0, node_test_1.default)('a list over an engine only this test knows', async (t) => {
    const compiledApplication = (0, role_reads_fixture_js_1.roleReadsRelease)(...view_condition_fixture_js_1.types, ...changes, (0, role_reads_fixture_js_1.hide)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LEFT));
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('source-lists', compiledApplication);
    const itIs = await (0, company_days_js_1.companyDays)(w.admin);
    await itIs(agent_world_js_1.COMPANY, '2026-06-30');
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: compiledApplication,
    });
    const get = async (parameters, actor = w.ana.actor) => {
        const response = await fetch(`${app.baseUrl}/?${new URLSearchParams(parameters).toString()}`, { headers: { cookie: `northstar-demo-actor=${actor}` } });
        return { status: response.status, body: await response.text() };
    };
    const page = (label, more = {}, company = agent_world_js_1.COMPANY, actor) => get({
        surface: LIST,
        [`${agent_world_js_1.NS}:parameter.${view_condition_fixture_js_1.BILL}_list_legal_entity_scope`]: company,
        ...(label && { view: view(label) }),
        ...more,
    }, actor);
    /** What the assistant answers a person who asks it for a figure or a view. */
    const assistant = (ask, actor = w.ana.actor) => (0, source_lists_js_1.assistantReads)(w.world.runtime, actor, agent_world_js_1.COMPANY, `${agent_world_js_1.NS}:query.${view_condition_fixture_js_1.BILL}_list`, ask);
    const lateMoney = { metric: `${agent_world_js_1.NS}:metric.custom_late_money` };
    /** The rows as they are read: each cell by the words above it. */
    const rows = (html) => [...html.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu)].map(([, row]) => Object.fromEntries([
        ...row.matchAll(/<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu),
    ].map(([, label, cell]) => [
        label,
        cell.replace(/<[^>]+>/gu, '').trim(),
    ])));
    const named = (html) => rows(html).map((row) => row.Name);
    const tab = (html, label) => new RegExp(`data-view-id="${view(label)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`, 'u').exec(html)?.[1];
    const words = (html) => html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
    const bill = (name, due, amount, company) => w.made(view_condition_fixture_js_1.BILL, { name, ...(due && { due }), left: amount }, {}, w.ana, company);
    try {
        const mower = await (async () => {
            await bill('Pump', '2026-06-29', '80');
            await bill('Saw', '2026-06-30', '50');
            await bill('Lamp', '2026-05-31', '0');
            return bill('Mower', '2026-05-30', '120');
        })();
        await t.test('late: two bills, 200.00, 31 days and 1 day', async () => {
            const { status, body } = await page('Late');
            strict_1.default.equal(status, 200, words(body).slice(0, 400));
            strict_1.default.deepEqual(rows(body), [
                {
                    Name: 'Mower',
                    'What it is': 'A bill',
                    Due: 'May 30, 2026',
                    'Days late': '31',
                    Left: '120.00 CAD',
                    Currency: 'CAD',
                    'In words': 'Mower is shown',
                },
                {
                    Name: 'Pump',
                    'What it is': 'A bill',
                    Due: 'Jun 29, 2026',
                    'Days late': '1',
                    Left: '80.00 CAD',
                    Currency: 'CAD',
                    'In words': 'Pump is shown',
                },
            ]);
            strict_1.default.match(words(body), /Left in all 200\.00 CAD/u);
            strict_1.default.match(words(body), /Worked out for 2026-06-30\./u);
            strict_1.default.match(words(body), /This view keeps only records where Due is before today and Left is more than CAD 0\./u);
            strict_1.default.deepEqual(['Late', 'Everything', 'Dear'].map((label) => tab(body, label)), ['2', '4', '1']);
            // A row opens the record it stands for, on that record's own page.
            const [, link] = /<a class="record-link" href="([^"]+)" aria-label="Open Money out Mower"/u.exec(body);
            strict_1.default.ok(link.includes(mower), link);
            const opened = await fetch(app.baseUrl + link.replaceAll('&amp;', '&'), {
                headers: { cookie: `northstar-demo-actor=${w.ana.actor}` },
            });
            strict_1.default.match(await opened.text(), /Mower/u);
        });
        await t.test('the card on Today and the file hold the same', async () => {
            const day = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` });
            strict_1.default.match(words(day.body), /Late money 2\b/u);
            // The assistant too: the rows of the list, never the bills beneath it.
            const told = await assistant(lateMoney);
            strict_1.default.equal(told.isError, false, JSON.stringify(told.content));
            strict_1.default.equal(told.content.value, 2);
            strict_1.default.doesNotMatch(JSON.stringify(told.content), /note/u);
            const asked = await assistant({ view: view('Late') });
            strict_1.default.equal(asked.isError, true);
            strict_1.default.match(JSON.stringify(asked.content), /cannot be listed here.*name the list to open/u);
            // The bills themselves are read as ever.
            strict_1.default.equal((await assistant({ search: 'Mower' })).isError, false);
            const file = await page('Late', { export: 'csv' });
            strict_1.default.equal(file.body.replace(/^\uFEFF/u, ''), [
                'Name,What it is,Due,Days late,Left,Currency,In words',
                'Mower,A bill,2026-05-30,31,120.00,CAD,Mower is shown',
                'Pump,A bill,2026-06-29,1,80.00,CAD,Pump is shown',
                '',
            ].join('\r\n'));
        });
        await t.test('search, another order and a second page', async () => {
            const everything = await page('Everything');
            strict_1.default.deepEqual(named(everything.body), [
                'Mower',
                'Lamp',
                'Pump',
                'Saw',
            ]);
            strict_1.default.deepEqual(named((await page('Everything', { q: 'aw' })).body), [
                'Saw',
            ]);
            const by = await page('Everything', { sort: money_out_engine_js_1.OUT.name, dir: 'desc' });
            strict_1.default.deepEqual(named(by.body), ['Saw', 'Pump', 'Mower', 'Lamp']);
        });
        await t.test('each company by its own day: two hours behind, the 30th is not late yet', async () => {
            const behind = (0, node_crypto_1.randomUUID)();
            const yard = await w.world.invoke('legal_entity_create', {
                recordId: behind,
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Hire company two hours behind',
                    [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'YARD',
                    [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(yard.outcome, 'succeeded');
            await bill('Saw of the other', '2026-06-30', '50', behind);
            await itIs(agent_world_js_1.COMPANY, '2026-07-01');
            await itIs(behind, '2026-06-30');
            const names = async (company) => named((await page('Late', {}, company)).body);
            strict_1.default.deepEqual(await names(agent_world_js_1.COMPANY), ['Mower', 'Pump', 'Saw']);
            strict_1.default.deepEqual(await names(behind), []);
            await itIs(behind, '2026-07-01');
            strict_1.default.deepEqual(await names(behind), ['Saw of the other']);
            await itIs(agent_world_js_1.COMPANY, '2026-06-30');
        });
        await t.test('amounts in two currencies are never one sum', async () => {
            await w.made(view_condition_fixture_js_1.HIRE, {
                name: 'Roller',
                back: '2026-06-01',
                currency: 'USD',
                rate: '99.5',
            });
            const { body } = await page('Late');
            strict_1.default.deepEqual(named(body), ['Mower', 'Pump']);
            strict_1.default.match(words(body), /1 is in another currency and not compared\./u);
            strict_1.default.match(words(body), /Left in all 200\.00 CAD\b(?!,)/u);
            const { listCoverage } = await w.list(w.ana, view_condition_fixture_js_1.BILL, {
                source: money_out_engine_js_1.MONEY_OUT,
                totals: [money_out_engine_js_1.OUT.left],
            });
            strict_1.default.deepEqual(listCoverage.totals, [
                {
                    fieldId: money_out_engine_js_1.OUT.left,
                    sums: [
                        { in: 'CAD', value: '250' },
                        { in: 'USD', value: '99.5' },
                    ],
                },
            ], 'two currencies stand in one sum');
        });
        await t.test('without one list, each in turn, no other value', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.admin,
                gateway: w.world.runtime.queryGateway,
                run: (work) => w.run(w.ana.actor, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual(asked, [money_out_engine_js_1.MONEY_OUT]);
        });
        await t.test('who may not see what is left gets neither the column nor a view or a sum that goes by it', async () => {
            const ben = w.ben.actor;
            await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
            const { status, body } = await page(undefined, {}, agent_world_js_1.COMPANY, ben);
            strict_1.default.equal(status, 200, words(body).slice(0, 300));
            strict_1.default.deepEqual(named(body), [
                'Mower',
                'Lamp',
                'Roller',
                'Pump',
                'Saw',
            ]);
            for (const label of ['Late', 'Dear'])
                strict_1.default.ok(!body.includes(view(label)), `${label} was offered`);
            strict_1.default.doesNotMatch(body, /120\.00|80\.00|Left in all|>Left</u);
            strict_1.default.match(words(body), /Left, Currency: not shown to you\./u);
            const day = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` }, ben);
            strict_1.default.doesNotMatch(words(day.body), /Late money \d/u);
            // Asked by hand: a condition, an order, a sum and the count of a tab
            // are refused in the words of a column that is not there at all.
            const asked = (columnId) => {
                const where = (0, view_condition_fixture_js_1.compare)(value(columnId), 'greaterThan', (0, view_condition_fixture_js_1.number)('100', 'CAD'));
                const conditions = {
                    where,
                    currencies: [{ of: columnId, by: money_out_engine_js_1.OUT.currency }],
                };
                return [
                    { conditions },
                    { sort: [{ fieldId: columnId, direction: 'ascending' }] },
                    { totals: [columnId] },
                    { viewCounts: [{ viewId: view('Dear'), filters: [], conditions }] },
                ];
            };
            const refusals = async (columnId) => {
                const said = [];
                for (const more of asked(columnId))
                    said.push(await w.list(w.ben, view_condition_fixture_js_1.BILL, { source: money_out_engine_js_1.MONEY_OUT, ...more }).then(() => 'ANSWERED', (error) => error.message.replaceAll(columnId, '…')));
                return said;
            };
            const hidden = await refusals(money_out_engine_js_1.OUT.left);
            strict_1.default.equal(hidden.length, 4);
            strict_1.default.ok(!hidden.includes('ANSWERED'), hidden.join('\n'));
            strict_1.default.deepEqual(hidden, await refusals('acme.moneyout:column.none'));
            // The amount is not in the answer under any name either.
            const answer = await w.list(w.ben, view_condition_fixture_js_1.BILL, { source: money_out_engine_js_1.MONEY_OUT });
            // Nor the currency beside it, which would say that there is one.
            strict_1.default.doesNotMatch(
            // Without the IDs, whose digits are chance.
            JSON.stringify(answer).replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, '#'), /120|column\.left|column\.currency/u);
        });
        await t.test('a list whose only view goes by a hidden amount opens without it', async () => {
            const open = (actor) => get({
                surface: DEAR,
                [`${agent_world_js_1.NS}:parameter.${view_condition_fixture_js_1.BILL}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }, actor);
            const whole = await open(w.ana.actor);
            strict_1.default.match(whole.body, />Very dear</u);
            strict_1.default.ok(named(whole.body).includes('Mower'));
            const { status, body } = await open(w.ben.actor);
            strict_1.default.equal(status, 200, words(body).slice(0, 300));
            strict_1.default.deepEqual(named(body), ['Mower', 'Lamp', 'Roller', 'Pump', 'Saw'], words(body).slice(0, 600));
            strict_1.default.doesNotMatch(body, /Very dear|120\.00|data-view-count/u);
        });
        await t.test('who may open one of its lists alone reads those rows, and that something is left out', async () => {
            await w.holdsOnly(w.ben, {
                key: role_reads_fixture_js_1.TECHNICIAN,
                may: (id) => id.includes(`custom_machine_hire`) ||
                    id.includes('northstar.runtime:') ||
                    id.includes('legal_entity'),
            });
            const { status, body } = await page('Everything', {}, agent_world_js_1.COMPANY, w.ben.actor);
            strict_1.default.equal(status, 200, words(body).slice(0, 300));
            strict_1.default.deepEqual(named(body), ['Roller'], 'rows of a list that is not theirs');
            strict_1.default.match(words(body), /Something else can be on this list too, but it is not shown/u);
            strict_1.default.doesNotMatch(body, /Mower|Pump|Repair bill/u);
            strict_1.default.match(JSON.stringify((await assistant(lateMoney, w.ben.actor)).content), /goes by is not shown to this person/u);
            strict_1.default.match(JSON.stringify((await assistant({ metric: `${agent_world_js_1.NS}:metric.custom_all_that_is_open` }, w.ben.actor)).content), /"value":1,.*Not everything is shown to this person/u);
            // The file says so as well, and still not what.
            const { body: file } = await page('Everything', { export: 'csv' }, agent_world_js_1.COMPANY, w.ben.actor);
            strict_1.default.match(file, /\r\nRoller,[^\r]*\r\nNot everything is shown to you\.\r\n$/u);
            await w.holdsOnly(w.ben, {
                key: role_reads_fixture_js_1.TECHNICIAN,
                may: (id) => id.includes('northstar.runtime:') || id.includes('legal_entity'),
            });
            const none = await page('Everything', {}, agent_world_js_1.COMPANY, w.ben.actor);
            strict_1.default.doesNotMatch(none.body, /Mower|Roller|data-list-total/u);
            const told = await assistant(lateMoney, w.ben.actor);
            strict_1.default.equal(told.isError, true);
            strict_1.default.doesNotMatch(JSON.stringify(told.content), /value/u);
            const menu = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` }, w.ben.actor);
            strict_1.default.ok(!menu.body.includes(LIST), 'it is in the menu');
        });
        await t.test('page 2: the rows that page 1 left, the same tabs and the same sum', async () => {
            // 60 more bills of 1.00, late since a day of June: many share a day.
            const parts = Array.from({ length: 60 }, (_, at) => `Part ${String(at + 1).padStart(2, '0')}`);
            for (let at = 0; at < parts.length; at += 4)
                await Promise.all(parts
                    .slice(at, at + 4)
                    .map((name, n) => bill(name, `2026-06-${String(((at + n) % 7) + 1).padStart(2, '0')}`, '1')));
            const first = await page('Late');
            const second = await page('Late', { page: '2' });
            for (const [at, { status, body }] of [first, second].entries()) {
                strict_1.default.equal(status, 200, words(body).slice(0, 400));
                strict_1.default.match(words(body), new RegExp(`Page ${String(at + 1)} of 2\\b`, 'u'));
                // By hand: Mower, Pump and 60; all of 65 but Lamp, Saw and Roller.
                strict_1.default.deepEqual(['Late', 'Everything', 'Dear'].map((label) => tab(body, label)), ['62', '65', '1']);
                strict_1.default.match(words(body), /Left in all 260\.00 CAD/u);
            }
            strict_1.default.equal(named(first.body).length, 50);
            strict_1.default.equal(named(second.body).length, 12);
            strict_1.default.equal(named(first.body)[0], 'Mower');
            strict_1.default.equal(named(second.body).at(-1), 'Pump');
            const onFirst = new Set(named(first.body));
            strict_1.default.deepEqual(named(second.body).filter((name) => onFirst.has(name)), [], 'a row of page 1 stands on page 2');
            strict_1.default.deepEqual([...named(first.body), ...named(second.body)].sort(), ['Mower', 'Pump', ...parts].sort());
        });
        await t.test('more than its engine can look at is never shown as the whole', async () => {
            const { rows: stored } = await w.admin.query(`SELECT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' GROUP BY table_name`);
            // As many more bills as the engine's limit, each a copy of one.
            let copied = false;
            for (const { name } of stored) {
                const { rows: found } = await w.admin.query(`SELECT to_jsonb(r) AS row FROM north_star_module."${name}" r WHERE to_jsonb(r)::text LIKE '%' || $1 || '%' LIMIT 1`, [mower]);
                const row = found[0]?.row;
                const id = row && Object.keys(row).find((key) => row[key] === mower);
                if (!id || !Object.values(row).includes('Mower'))
                    continue;
                const { rows: columns } = await w.admin.query(`SELECT attname AS name FROM pg_attribute WHERE attrelid = ('north_star_module."' || $1 || '"')::regclass
                AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`, [name]);
                const names = columns.map((column) => `"${column.name}"`);
                const client = await w.admin.connect();
                try {
                    await client.query("SET session_replication_role = 'replica'");
                    await client.query(`INSERT INTO north_star_module."${name}" (${names.join(',')})
               SELECT ${names.map((one) => (one === `"${id}"` ? 'gen_random_uuid()' : `r.${one}`)).join(',')}
                 FROM north_star_module."${name}" r, generate_series(1, ${String(money_out_engine_js_1.OUT_LIMIT)}) WHERE r."${id}" = $1`, [mower]);
                }
                finally {
                    await client.query("SET session_replication_role = 'origin'");
                    client.release();
                }
                copied = true;
            }
            strict_1.default.ok(copied);
            const { body } = await page('Everything');
            strict_1.default.match(words(body), /Too much to work out at once/u);
            strict_1.default.doesNotMatch(body, /data-list-total|>Mower</u);
            const day = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` });
            strict_1.default.match(words(day.body), /Late money Unavailable Too much to count at once/u);
            // Another list of the same page is not harmed.
            const others = await get({
                surface: `${agent_world_js_1.NS}:surface.${view_condition_fixture_js_1.HIRE}_list`,
                [`${agent_world_js_1.NS}:parameter.${view_condition_fixture_js_1.HIRE}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            });
            strict_1.default.match(others.body, />Roller</u);
        });
        strict_1.default.ok(money_out_reader_js_1.moneyOutAsked.source > 0 && money_out_reader_js_1.moneyOutAsked.shown > 0);
    }
    finally {
        await app.close();
    }
});
