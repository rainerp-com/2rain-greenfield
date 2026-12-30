"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-816 (estimate 400 s)
/**
 * FIND-AND-NOTICE-1: a person is told what the company's own views say, on record
 * types nobody named: in a stage, given to them, past a day. It tells only what
 * this person may read at the moment they look, and never what is true for
 * somebody else.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const notice_source_js_1 = require("../../packages/canonical-model/src/notice-source.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const SCOPE = `${agent_world_js_1.NS}:parameter.`;
const READY = 'A job of yours is done. Have a look.';
const LATE = 'This machine is past its check.';
const LATE_HIDDEN = 'A costly machine of yours.';
const DEAR = 'A dear job of yours.';
const TODAY = { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 };
const mine = (type, link) => ({
    field: (0, role_reads_fixture_js_1.relation)(`${type}_${link}`),
    viewer: 'linkedRecord',
});
const view = (type, label, more) => ({
    kind: 'saveListView',
    surface: `${agent_world_js_1.NS}:surface.${type}_list`,
    label,
    columns: [`${agent_world_js_1.NS}:list_column.${type}_list_name`],
    sort: [],
    ...more,
});
const plain = (html) => html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();
(0, node_test_1.default)('a person is told', { timeout: 900_000 }, async (t) => {
    let report = {};
    const compiledApplication = (0, role_reads_fixture_js_1.roleReadsRelease)({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addLink',
                entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
                label: 'Keeper',
                target: (0, role_reads_fixture_js_1.entity)('party'),
                required: false,
            },
            {
                kind: 'addField',
                entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
                field: { label: 'Check by', type: 'date' },
            },
        ],
    }, view(role_reads_fixture_js_1.JOB, 'Done, tell the technician', {
        filters: [
            mine(role_reads_fixture_js_1.JOB, 'technician'),
            { field: `${agent_world_js_1.NS}:derived_state_field.machine.${role_reads_fixture_js_1.JOB}`, value: 'Done' },
        ],
        tells: READY,
    }), view(role_reads_fixture_js_1.MACHINE, 'Past its check', {
        filters: [mine(role_reads_fixture_js_1.MACHINE, 'keeper')],
        conditions: {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'lessThan',
            left: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_check_by`),
                select: 'value',
            },
            right: TODAY,
        },
        tells: LATE,
    }), view(role_reads_fixture_js_1.MACHINE, 'Costly', {
        filters: [mine(role_reads_fixture_js_1.MACHINE, 'keeper')],
        conditions: {
            kind: 'required',
            schemaVersion: 'v6',
            operand: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: role_reads_fixture_js_1.PRICE,
                select: 'value',
            },
        },
        tells: LATE_HIDDEN,
    }), (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), view(role_reads_fixture_js_1.JOB, 'Dear', {
        filters: [mine(role_reads_fixture_js_1.JOB, 'technician')],
        conditions: {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'greaterThan',
            left: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_value`),
                select: 'value',
            },
            right: {
                kind: 'literal',
                schemaVersion: 'v6',
                scalar: {
                    kind: 'decimal',
                    value: '1000',
                    precision: 38,
                    scale: 2,
                    currency: null,
                    unit: null,
                },
            },
        },
        tells: DEAR,
    }), (0, source_lists_js_1.readyList)(notice_source_js_1.NOTICE_SOURCE), {
        kind: 'addMetricCard',
        label: 'Told',
        surface: `${agent_world_js_1.NS}:surface.custom_notices_list`,
    }, (authored) => {
        report = (0, source_report_designs_js_1.sourceReportPatch)(authored, `${agent_world_js_1.NS}:surface.${role_reads_fixture_js_1.JOB}_list`, { reads: notice_source_js_1.NOTICE_SOURCE }, {
            label: 'Told by kind',
            'by0.column': notice_source_js_1.NOTICE.type,
            'figure0.column': source_report_js_1.ROWS_COLUMN,
            'figure0.label': 'How many',
        });
        return report;
    });
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('notice-person', compiledApplication);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: compiledApplication,
    });
    const get = async (surface, company, actor, more = {}) => {
        const parameters = new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${surface}`,
            [`${SCOPE}${surface === 'custom_notices_list' ? role_reads_fixture_js_1.JOB : surface.replace(/_list$/u, '')}_list_legal_entity_scope`]: company,
            ...more,
        });
        const response = await fetch(`${app.baseUrl}/?${parameters.toString()}`, {
            headers: { cookie: `northstar-demo-actor=${actor}` },
            redirect: 'manual',
        });
        return { status: response.status, body: await response.text() };
    };
    /** What one person is told, and what every page says of it. */
    const told = async (actor, company = agent_world_js_1.COMPANY, more) => {
        const { status, body } = await get('custom_notices_list', company, actor, more);
        strict_1.default.equal(status, 200, plain(body).slice(0, 600));
        const rows = [
            ...body.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu),
        ].map(([, row]) => [
            ...row.matchAll(/<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu),
        ].map(([, cell]) => plain(cell)));
        return {
            rows: rows.map(([name, words]) => [name, words]),
            since: rows.map(([, , , changed]) => changed),
            body,
        };
    };
    const counted = async (actor, company = agent_world_js_1.COMPANY, page = `${role_reads_fixture_js_1.VISIT}_list`) => {
        const { body } = await get(page, company, actor);
        return /data-shell-calls="([\d+]*)"/u.exec(body)?.[1];
    };
    try {
        await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
        const ben = w.ben.actor;
        const ana = w.ana.actor;
        let press = '';
        const job = await w.made(role_reads_fixture_js_1.JOB, { name: 'Reline the kiln', value: '10' }, { technician: w.ben.worker });
        // One view goes by a price that is kept from Ben: whatever he is told, his
        // number says that it may not be all. Ana's is whole.
        await t.test('not before it comes to the stage', async () => {
            strict_1.default.deepEqual((await told(ben)).rows, []);
            strict_1.default.equal(await counted(ben), '0+');
        });
        await t.test('told in the stage, counted on another page', async () => {
            await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', job);
            const { rows, body } = await told(ben);
            strict_1.default.deepEqual(rows, [['Reline the kiln', READY]]);
            strict_1.default.match(body, new RegExp(`record=${job}`, 'u'));
            strict_1.default.equal(await counted(ben), '1+');
            strict_1.default.deepEqual((await told(ana)).rows, [], 'and nobody else');
            strict_1.default.equal(await counted(ana), '0');
        });
        await t.test('gone when it goes back, there when it comes', async () => {
            await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_reopen', job);
            strict_1.default.deepEqual((await told(ben)).rows, []);
            await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', job);
            strict_1.default.equal((await told(ben)).rows.length, 1);
        });
        await t.test('a day that passed, and one that has not', async () => {
            press = await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Old press', check_by: '2020-01-01' }, { keeper: w.ben.worker });
            await w.made(role_reads_fixture_js_1.MACHINE, { name: 'New press', check_by: '2090-01-01' }, { keeper: w.ben.worker });
            await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Nobody’s', check_by: '2020-01-01' });
            const { rows } = await told(ben);
            strict_1.default.deepEqual(rows.sort(), [
                ['Old press', LATE],
                ['Reline the kiln', READY],
            ]);
        });
        await t.test('last changed: when something the view goes by did', async () => {
            const changed = async () => {
                const { body } = await get('custom_notices_list', agent_world_js_1.COMPANY, ben, {
                    export: 'csv',
                });
                const row = body
                    .split('\r\n')
                    .find((line) => line.startsWith('Old press,'));
                strict_1.default.ok(row, body.slice(0, 400));
                return Date.parse(row.split(',').at(-1));
            };
            const { rows, since } = await told(ben);
            strict_1.default.ok(since.every((at) => at), JSON.stringify(rows));
            const first = await changed();
            strict_1.default.ok(Math.abs(Date.now() - first) < 600_000);
            const write = async (patch) => {
                const read = await w.get(w.ana, role_reads_fixture_js_1.MACHINE, press);
                const done = await w.invokeAs(w.ana, `${role_reads_fixture_js_1.MACHINE}_update`, {
                    recordId: press,
                    expectedRevision: read.revision,
                    patch,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            // A value the view does not go by says nothing new.
            await write({ [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_remark`)]: 'Oiled' });
            strict_1.default.equal(await changed(), first);
            await write({ [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_check_by`)]: '2020-02-02' });
            strict_1.default.ok((await changed()) > first);
            // The newest stands first.
            strict_1.default.equal((await told(ben)).rows[0][0], 'Old press');
        });
        await t.test('another company is told there alone', async () => {
            const there = await w.made(role_reads_fixture_js_1.JOB, { name: 'Far away', value: '1' }, { technician: w.ben.worker }, w.ana, w.companyB);
            const read = await w.get(w.ana, role_reads_fixture_js_1.JOB, there, w.companyB);
            await w.invokeAs(w.ana, `${role_reads_fixture_js_1.JOB}_action_finish`, {
                recordId: there,
                expectedRevision: read.revision,
            });
            strict_1.default.deepEqual((await told(ben, w.companyB)).rows, [
                ['Far away', READY],
            ]);
            strict_1.default.equal(await counted(ben, w.companyB), '1+');
            const here = await told(ben);
            strict_1.default.equal(here.rows.length, 2);
            strict_1.default.doesNotMatch(here.body, /Far away/u);
        });
        await t.test('an archived record is told no more', async () => {
            const old = await w.made(role_reads_fixture_js_1.JOB, { name: 'Put away', value: '1' }, { technician: w.ben.worker });
            await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', old);
            strict_1.default.match((await told(ben)).body, /Put away/u);
            await w.act(w.ana, role_reads_fixture_js_1.JOB, 'archive', old);
            strict_1.default.doesNotMatch((await told(ben)).body, /Put away/u);
        });
        await t.test('the right ends between the notice and reading it', async () => {
            await w.made(role_reads_fixture_js_1.JOB, { name: 'Gilding', value: '5000' }, { technician: w.ben.worker });
            strict_1.default.equal(await counted(ben), '3+');
            await w.holdsOnly(w.ben, {
                key: role_reads_fixture_js_1.TECHNICIAN,
                may: (id) => !id.includes(`permission.${role_reads_fixture_js_1.JOB}`),
            });
            const { rows, body } = await told(ben);
            strict_1.default.deepEqual(rows, [['Old press', LATE]]);
            strict_1.default.doesNotMatch(body, /Gilding|Reline/u);
            strict_1.default.match(body, /data-list-partly/u, 'only that something is left out');
            strict_1.default.equal(await counted(ben), '1+', 'and so does the number');
            await w.holdsOnly(w.ben, { key: role_reads_fixture_js_1.TECHNICIAN, may: () => true });
            strict_1.default.equal(await counted(ben), '3+');
        });
        await t.test('by a field that is hidden from a role: not told', async () => {
            await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Gold lathe', purchase_price: '9' }, { keeper: w.ben.worker });
            const { rows, body } = await told(ben);
            strict_1.default.ok(!rows.some(([, words]) => words === LATE_HIDDEN));
            strict_1.default.doesNotMatch(body, new RegExp(LATE_HIDDEN, 'u'));
            strict_1.default.match(body, /data-list-partly/u);
        });
        await t.test('a slip also where a type has no search key', async () => {
            const found = async (search) => (await w.list(w.ana, role_reads_fixture_js_1.MACHINE, { matchMode: 'nearly', search })).records.map((one) => one.values[(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.MACHINE}_name`)]);
            strict_1.default.deepEqual(await found('old prses'), ['Old press']);
            strict_1.default.deepEqual(await found('odl prses'), [], 'two slips');
            strict_1.default.deepEqual(await found('old prsse x'), []);
        });
        await t.test('without one list, each in turn, no other notice', async () => {
            const mine = [
                [
                    role_reads_fixture_js_1.JOB,
                    await w.made(role_reads_fixture_js_1.JOB, { name: 'Regild', value: '2000' }, { technician: w.ana.worker }),
                ],
                [
                    role_reads_fixture_js_1.MACHINE,
                    await w.made(role_reads_fixture_js_1.MACHINE, { name: 'Gilt press', check_by: '2020-01-01' }, { keeper: w.ana.worker }),
                ],
            ];
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.admin,
                gateway: w.world.runtime.queryGateway,
                run: (work) => w.run(ana, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual(asked, ['northstar.notices:source.mine']);
            for (const [type, id] of mine)
                await w.act(w.ana, type, 'archive', id);
        });
        await t.test('500 notices: all counted, a page shown', async () => {
            for (let at = 0; at < 500; at += 10)
                await Promise.all(Array.from({ length: 10 }, (_, n) => w.made(role_reads_fixture_js_1.JOB, { name: `Dear ${String(at + n)}`, value: '2000' }, { technician: w.ana.worker })));
            const from = performance.now();
            const { rows } = await told(ana);
            const took = Math.round(performance.now() - from);
            strict_1.default.equal(rows.length, 50);
            strict_1.default.ok(rows.every(([, words]) => words === DEAR));
            const page = performance.now();
            strict_1.default.equal(await counted(ana), '500');
            t.diagnostic(`500 notices: the list ${String(took)} ms, another page with the count ${String(Math.round(performance.now() - page))} ms`);
        });
        await t.test('a card, the assistant and a report say the same', async () => {
            const asks = async (actor) => (await (0, source_lists_js_1.assistantReads)(w.world.runtime, actor, agent_world_js_1.COMPANY, `${agent_world_js_1.NS}:query.${role_reads_fixture_js_1.JOB}_list`, { metric: `${agent_world_js_1.NS}:metric.custom_told` })).content;
            const all = await asks(ana);
            strict_1.default.equal(Number(all.value), 500, JSON.stringify(all));
            const his = await asks(ben);
            strict_1.default.equal(Number(his.value), 3, JSON.stringify(his));
            strict_1.default.match(his.note ?? '', /Not everything is shown/u);
            const read = async (actor) => {
                const response = await fetch((0, source_report_designs_js_1.sourceReportUrl)(app.baseUrl, report, `${agent_world_js_1.NS}:surface.${role_reads_fixture_js_1.JOB}_list`, agent_world_js_1.COMPANY), { headers: { cookie: `northstar-demo-actor=${actor}` } });
                return await response.text();
            };
            const hers = await read(ana);
            strict_1.default.ok((0, source_report_designs_js_1.reportRows)(hers).some(([kind, many]) => kind === 'Jobs' && many === '500'), plain(hers).slice(0, 800));
            strict_1.default.doesNotMatch(plain(hers), /Not everything is shown to you/u);
            const theirs = await read(ben);
            strict_1.default.match(plain(theirs), /Not everything is shown to you/u);
            strict_1.default.ok(!(0, source_report_designs_js_1.reportRows)(theirs).some((row) => row.includes('500')));
        });
        await t.test('a page waits for no number', async () => {
            const page = async () => {
                const from = performance.now();
                const { status, body } = await get('item_stock_list', agent_world_js_1.COMPANY, ana);
                strict_1.default.equal(status, 200);
                return {
                    took: performance.now() - from,
                    number: /data-shell-calls="([\d+]*)"/u.exec(body)?.[1],
                };
            };
            await page();
            const free = await page();
            strict_1.default.equal(free.number, '500');
            const { rows } = await w.admin.query(`SELECT DISTINCT 'north_star_module.' || quote_ident(e->>'physicalTableName') AS name, e->>'entityId' AS type
           FROM platform.document_storage($1,$2) s, jsonb_array_elements(s->'entities') e
          WHERE e->>'entityId' = ANY($3)`, [w.tenant, w.environment, [(0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB), (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE)]]);
            const held = await w.admin.connect();
            const lock = async (tables) => held.query(`BEGIN; LOCK TABLE ${tables.map(({ name }) => name).join(', ')} IN ACCESS EXCLUSIVE MODE`);
            try {
                // One type is slow: what the others say is there, and that it is less.
                await lock(rows.filter(({ type }) => type === (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB)));
                const some = await page();
                strict_1.default.equal(some.number, '0+');
                strict_1.default.ok(some.took < free.took + 2_500, String(some.took));
                await held.query('ROLLBACK');
                await lock(rows);
                const none = await page();
                strict_1.default.equal(none.number, '', 'the way to the list, and no number');
                strict_1.default.ok(none.took < free.took + 2_500, String(none.took));
                t.diagnostic(`a page: ${String(Math.round(free.took))} ms, with every type held ${String(Math.round(none.took))} ms`);
            }
            finally {
                await held.query('ROLLBACK');
                held.release();
            }
            strict_1.default.equal((await page()).number, '500');
        });
    }
    finally {
        await app.close();
        await w.close();
    }
});
(0, node_test_1.default)('a list of notices that opens on some of them: its number, and its page', { timeout: 600_000 }, async (t) => {
    const LIST = `${agent_world_js_1.NS}:surface.custom_notices_list`;
    const compiledApplication = (0, role_reads_fixture_js_1.roleReadsRelease)({
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
        label: 'Guest',
        target: (0, role_reads_fixture_js_1.entity)('party'),
        required: false,
    }, view(role_reads_fixture_js_1.JOB, 'Yours', {
        filters: [mine(role_reads_fixture_js_1.JOB, 'technician')],
        tells: READY,
    }), view(role_reads_fixture_js_1.VISIT, 'You are met', {
        filters: [mine(role_reads_fixture_js_1.VISIT, 'guest')],
        tells: DEAR,
    }), (0, source_lists_js_1.readyList)(notice_source_js_1.NOTICE_SOURCE), {
        kind: 'saveListView',
        surface: LIST,
        view: `${agent_world_js_1.NS}:list_view.custom_custom_notices_list_for_you`,
        label: 'For you',
        columns: [notice_source_js_1.NOTICE.title, notice_source_js_1.NOTICE.words],
        sort: [],
        filters: [],
        conditions: {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'equal',
            left: { kind: 'engine', schemaVersion: 'v6', valueId: notice_source_js_1.NOTICE.type },
            right: {
                kind: 'literal',
                schemaVersion: 'v6',
                scalar: { kind: 'text', value: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT) },
            },
        },
    });
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('notice-narrowed', compiledApplication);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: compiledApplication,
    });
    const get = async (surface, scope) => {
        const response = await fetch(`${app.baseUrl}/?${new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${surface}`,
            [`${SCOPE}${scope}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`, { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } });
        const body = await response.text();
        return {
            status: response.status,
            body,
            number: /data-shell-calls="([\d+]*)"/u.exec(body)?.[1],
        };
    };
    try {
        await w.made(role_reads_fixture_js_1.JOB, { name: 'Reline the kiln', value: '1' }, { technician: w.ana.worker });
        await w.made(role_reads_fixture_js_1.VISIT, { name: 'Harbour visit' }, { guest: w.ana.worker });
        const { body: start } = await get(`${role_reads_fixture_js_1.MACHINE}_list`, role_reads_fixture_js_1.MACHINE);
        const href = /data-shell-calls="[^"]*"[^>]* href="([^"]+)"/u.exec(start)?.[1];
        strict_1.default.ok(href, plain(start).slice(0, 300));
        const scope = [
            ...new URL(href.replaceAll('&amp;', '&'), app.baseUrl).searchParams,
        ]
            .find(([, value]) => value === agent_world_js_1.COMPANY)?.[0]
            .slice(SCOPE.length)
            .replace(/_list_legal_entity_scope$/u, '');
        strict_1.default.ok(scope, 'every page leads to the list, in the company');
        await t.test('the number is of what the list opens on', async () => {
            strict_1.default.equal((await get(`${role_reads_fixture_js_1.MACHINE}_list`, role_reads_fixture_js_1.MACHINE)).number, '1');
            const { body } = await get('custom_notices_list', scope);
            strict_1.default.match(body, /Harbour visit/u);
            strict_1.default.doesNotMatch(body, /Reline the kiln/u);
        });
        await t.test('a number that had too little time takes nothing from the list', async () => {
            const reader = (0, engine_source_reads_js_1.engineSourceReader)('northstar.notices');
            const { prepare } = reader;
            let short = 0;
            try {
                // Whoever has a second gives up: just before it ends, and so late
                // that the page already waits for the same answer.
                for (const after of [700, 1_600]) {
                    reader.prepare = async (at) => {
                        if (at.remaining() > 1_500)
                            return prepare(at);
                        short += 1;
                        await new Promise((over) => setTimeout(over, after));
                        return { kind: 'tooMany' };
                    };
                    const { status, body } = await get('custom_notices_list', scope);
                    strict_1.default.equal(status, 200);
                    strict_1.default.match(body, /Harbour visit/u, `after ${String(after)} ms`);
                }
                strict_1.default.equal(short, 2, 'the number was asked first');
            }
            finally {
                reader.prepare = prepare;
            }
        });
    }
    finally {
        await app.close();
        await w.close();
    }
});
