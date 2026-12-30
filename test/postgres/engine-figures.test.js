"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-650 (estimate 200 s)
/**
 * SMART-LIST-1 on PostgreSQL: figures an engine declares, beside the records of
 * an ordinary list: a column, an order, a condition, a sum and the count of a
 * tab all go by the value the page shows. The engine is one only this test
 * registers. Who may not see what a figure rests on is told nothing by it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_days_js_1 = require("../helpers/company-days.js");
const money_out_engine_js_1 = require("../helpers/money-out-engine.js");
require("../helpers/money-out-reader.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const value = (valueId) => ({ kind: 'engine', schemaVersion: 'v6', valueId });
const late = (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.BILL_LATE), 'greaterThan', (0, view_condition_fixture_js_1.number)('0'));
const dear = (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.BILL_TWICE), 'greaterThan', (0, view_condition_fixture_js_1.number)('100', 'CAD'));
const NAME = `${agent_world_js_1.NS}:list_column.${view_condition_fixture_js_1.BILL}_list_name`;
const saved = (label, more) => ({
    kind: 'saveListView',
    surface: (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL),
    label,
    sort: [],
    filters: [],
    ...more,
});
const changes = [
    saved('Late and dear', {
        columns: [NAME, money_out_engine_js_1.BILL_LATE, money_out_engine_js_1.BILL_TWICE, money_out_engine_js_1.BILL_SAID],
        sort: [{ column: money_out_engine_js_1.BILL_LATE, direction: 'descending' }],
        conditions: (0, view_condition_fixture_js_1.all)(late, dear),
        totals: [money_out_engine_js_1.BILL_TWICE],
    }),
    saved('Late', {
        columns: [NAME, money_out_engine_js_1.BILL_LATE],
        sort: [{ column: money_out_engine_js_1.BILL_LATE, direction: 'ascending' }],
        conditions: late,
    }),
    {
        kind: 'addMetricCard',
        label: 'Late and dear bills',
        surface: (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL),
        view: (0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, 'Late and dear'),
    },
];
(0, node_test_1.default)('figures of an engine beside the records of a list', async (t) => {
    const compiledApplication = (0, role_reads_fixture_js_1.roleReadsRelease)(...view_condition_fixture_js_1.types, ...changes, (0, role_reads_fixture_js_1.hide)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LEFT));
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('engine-figures', compiledApplication);
    const itIs = await (0, company_days_js_1.companyDays)(w.admin);
    await itIs(agent_world_js_1.COMPANY, '2026-06-30');
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: compiledApplication,
    });
    const page = async (label, more = {}, actor = w.ana.actor) => {
        const response = await fetch(`${app.baseUrl}/?${new URLSearchParams({
            surface: (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL),
            [`${agent_world_js_1.NS}:parameter.${view_condition_fixture_js_1.BILL}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            view: (0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, label),
            ...more,
        }).toString()}`, { headers: { cookie: `northstar-demo-actor=${actor}` } });
        return { status: response.status, body: await response.text() };
    };
    const words = (html) => html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
    const cells = (html) => [...html.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu)].map(([, row]) => [
        ...row.matchAll(/<td data-column-label="(?!Select)[^"]+"[^>]*>([\s\S]*?)<\/td>/gu),
    ].map(([, cell]) => cell.replace(/<[^>]+>/gu, '').trim()));
    const tab = (html, label) => new RegExp(`data-view-id="${(0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, label)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`, 'u').exec(html)?.[1];
    try {
        const ids = new Map();
        for (const [name, due, left] of [
            ['Pump', '2026-06-29', '80'],
            ['Saw', '2026-06-30', '50'],
            ['Lamp', '2026-05-31', '0'],
            ['Mower', '2026-05-30', '120'],
            ['Drill', null, '15'],
        ])
            ids.set(name, await w.made(view_condition_fixture_js_1.BILL, { name, ...(due && { due }), left }));
        await t.test('shown, sorted, compared and added up', async () => {
            const { status, body } = await page('Late and dear');
            strict_1.default.equal(status, 200, words(body).slice(0, 400));
            strict_1.default.deepEqual(cells(body), [
                ['Mower', '31', '240.00 CAD', `Bill ${ids.get('Mower')}`],
                ['Pump', '1', '160.00 CAD', `Bill ${ids.get('Pump')}`],
            ]);
            strict_1.default.match(words(body), /Twice what is left in all 400\.00 CAD/u);
            strict_1.default.match(words(body), /This view keeps only records where Days late is more than 0 and Twice what is left is more than CAD 100\./u);
            strict_1.default.equal(tab(body, 'Late and dear'), '2');
            strict_1.default.equal(tab(body, 'Late'), '3');
            // The assistant's figure goes by the same values as the view.
            const told = await (0, source_lists_js_1.assistantReads)(w.world.runtime, w.ana.actor, agent_world_js_1.COMPANY, `${agent_world_js_1.NS}:query.${view_condition_fixture_js_1.BILL}_list`, { metric: `${agent_world_js_1.NS}:metric.custom_late_and_dear_bills` });
            strict_1.default.equal(told.isError, false, JSON.stringify(told.content));
            strict_1.default.equal(told.content.value, 2);
            const { body: other } = await page('Late');
            strict_1.default.deepEqual(cells(other), [
                ['Pump', '1'],
                ['Lamp', '30'],
                ['Mower', '31'],
            ]);
            const file = await page('Late', { export: 'csv' });
            // The company's own record types have no file yet; their lists over an
            // engine's rows have (source-lists.test.ts).
            strict_1.default.equal(file.status, 404);
        });
        await t.test('the page is cut after the figure is compared', async () => {
            const ask = (cursor) => w.list(w.ana, view_condition_fixture_js_1.BILL, {
                pageSize: 1,
                cursor,
                engine: [money_out_engine_js_1.BILL_LATE],
                conditions: { where: late },
                sort: [{ fieldId: money_out_engine_js_1.BILL_LATE, direction: 'descending' }],
            });
            const first = await ask(null);
            strict_1.default.deepEqual((0, role_reads_world_js_1.names)(first, view_condition_fixture_js_1.BILL), ['Mower']);
            strict_1.default.equal(first.records[0].values[money_out_engine_js_1.BILL_LATE], '31');
            strict_1.default.equal(first.listCoverage.totalCount, 3);
            const next = await ask(first.listCoverage.nextCursor);
            strict_1.default.deepEqual((0, role_reads_world_js_1.names)(next, view_condition_fixture_js_1.BILL), ['Lamp']);
        });
        await t.test('without one list, each in turn, no other value', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.admin,
                gateway: w.world.runtime.queryGateway,
                run: (work) => w.run(w.ana.actor, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual(asked, [money_out_engine_js_1.BILL_LATE, money_out_engine_js_1.BILL_SAID, money_out_engine_js_1.BILL_TWICE]);
        });
        await t.test('an empty figure is empty, not nought', async () => {
            const where = {
                kind: 'not',
                schemaVersion: 'v6',
                term: {
                    kind: 'required',
                    schemaVersion: 'v6',
                    operand: value(money_out_engine_js_1.BILL_LATE),
                },
            };
            const { records } = await w.list(w.ana, view_condition_fixture_js_1.BILL, {
                engine: [money_out_engine_js_1.BILL_LATE],
                conditions: { where },
            });
            strict_1.default.deepEqual(records.map((one) => one.values[money_out_engine_js_1.BILL_LATE]), [null]);
        });
        await t.test('who may not see what it rests on: four refusals, in the words of a figure that is not there', async () => {
            await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
            const { status, body } = await page('Late', {}, w.ben.actor);
            strict_1.default.equal(status, 200);
            strict_1.default.deepEqual(cells(body), [
                ['Pump', '1'],
                ['Lamp', '30'],
                ['Mower', '31'],
            ]);
            strict_1.default.ok(!body.includes((0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, 'Late and dear')), 'a view that goes by a hidden amount is named');
            strict_1.default.doesNotMatch(body, /240\.00|160\.00/u);
            const asked = (figureId) => {
                const engine = [figureId];
                const conditions = {
                    where: (0, view_condition_fixture_js_1.compare)(value(figureId), 'greaterThan', (0, view_condition_fixture_js_1.number)('100', 'CAD')),
                    currencies: [{ of: figureId, by: money_out_engine_js_1.BILL_TWICE_IN }],
                };
                return [
                    { engine, conditions },
                    { engine, sort: [{ fieldId: figureId, direction: 'ascending' }] },
                    { engine, totals: [figureId] },
                    {
                        engine,
                        viewCounts: [
                            {
                                viewId: (0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, 'Late and dear'),
                                filters: [],
                                conditions,
                            },
                        ],
                    },
                ];
            };
            const refusals = async (figureId, named = true) => {
                const said = [];
                for (const { engine, ...more } of asked(figureId))
                    said.push(await w
                        .list(w.ben, view_condition_fixture_js_1.BILL, { ...(named && { engine }), ...more })
                        .then(() => 'ANSWERED', (error) => `${error.code ?? ''} ${error.message.replaceAll(figureId, '…')}`));
                return said;
            };
            const hidden = await refusals(money_out_engine_js_1.BILL_TWICE);
            strict_1.default.equal(hidden.length, 4);
            strict_1.default.ok(!hidden.includes('ANSWERED'), hidden.join('\n'));
            strict_1.default.deepEqual(hidden, await refusals('acme.moneyout:figure.of_nothing'));
            // Nor by leaving out that the request goes by it.
            for (const one of await refusals(money_out_engine_js_1.BILL_TWICE, false))
                strict_1.default.match(one, /LIST_FIELD_NOT_AUTHORIZED|not an authorized/u);
            // What is known for shown rows only is compared by nobody.
            await strict_1.default.rejects(w.list(w.ana, view_condition_fixture_js_1.BILL, {
                engine: [money_out_engine_js_1.BILL_SAID],
                sort: [{ fieldId: money_out_engine_js_1.BILL_SAID, direction: 'ascending' }],
            }), /LIST_FIELD_NOT_AUTHORIZED|not an authorized/u);
        });
    }
    finally {
        await app.close();
    }
});
