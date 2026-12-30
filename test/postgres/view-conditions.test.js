"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-653 (estimate 200 s)
/**
 * SMART-LIST-1 on PostgreSQL: a repair shop's bills that are late, and the
 * machines a rental company waits for, by the company's own day. The page, the
 * count on the tab and the card hold the same rows, and a person who may not
 * see amounts is told nothing by them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const company_days_js_1 = require("../helpers/company-days.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const without_permission_js_1 = require("../helpers/without-permission.js");
const condition_sql_js_1 = require("../../packages/postgres-provider/src/condition-sql.js");
const condition_js_1 = require("../../packages/canonical-model/src/condition.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
(0, node_test_1.default)('lists that know what is due', async (t) => {
    const compiledApplication = (0, role_reads_fixture_js_1.roleReadsRelease)(...view_condition_fixture_js_1.types, ...view_condition_fixture_js_1.viewChanges, (0, role_reads_fixture_js_1.hide)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LEFT));
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('view-conditions', compiledApplication);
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
    const page = (type, view, company = agent_world_js_1.COMPANY, actor, more = {}) => get({
        surface: (0, view_condition_fixture_js_1.listOf)(type),
        [`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`]: company,
        ...(view && { view: (0, view_condition_fixture_js_1.viewId)(type, view) }),
        ...more,
    }, actor);
    const shown = (html, all) => all.filter((name) => html.includes(`>${name}<`));
    const tab = (html, type, view) => new RegExp(`data-view-id="${(0, view_condition_fixture_js_1.viewId)(type, view)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`, 'u').exec(html)?.[1];
    const NAME = `${agent_world_js_1.NS}:field.${view_condition_fixture_js_1.BILL}_name`;
    const BILLS = ['Pump', 'Saw', 'Lamp', 'Mower', 'Drill'];
    try {
        await t.test('late is before today with something left to pay', async () => {
            const bill = (name, due, left, hours = '1') => w.made(view_condition_fixture_js_1.BILL, { name, ...(due && { due }), left, hours });
            await bill('Pump', '2026-06-29', '80');
            await bill('Saw', '2026-06-30', '50');
            await bill('Lamp', '2026-05-31', '0');
            await bill('Mower', '2026-05-30', '120');
            await bill('Drill', null, '15', '2.5');
            const late = await page(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE);
            strict_1.default.equal(late.status, 200);
            strict_1.default.deepEqual(shown(late.body, BILLS), ['Pump', 'Mower'], 'late');
            strict_1.default.equal(tab(late.body, view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE), '2', 'the tab');
            strict_1.default.match(late.body, /This view keeps only records where Due is before today and Left is more than CAD 0\./u);
            const plain = await page(view_condition_fixture_js_1.BILL);
            strict_1.default.deepEqual(shown(plain.body, BILLS), BILLS);
            strict_1.default.equal(tab(plain.body, view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE), '2', 'from another tab');
            const today = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` });
            strict_1.default.match(today.body.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' '), /Late bills 2\b|\b2 Late bills\b/u);
        });
        await t.test('any of them: no date, long ago, or some hours', async () => {
            const { body } = await page(view_condition_fixture_js_1.BILL, 'Look at these');
            strict_1.default.deepEqual(shown(body, BILLS), ['Lamp', 'Mower', 'Drill']);
            strict_1.default.equal(tab(body, view_condition_fixture_js_1.BILL, 'Look at these'), '3');
        });
        await t.test('a page is cut after the rows are chosen', async () => {
            const ask = (cursor) => w.list(w.ana, view_condition_fixture_js_1.BILL, {
                pageSize: 1,
                cursor,
                conditions: {
                    where: (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThan', (0, view_condition_fixture_js_1.day)('2026-06-30')), (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThan', (0, view_condition_fixture_js_1.number)('0', 'CAD'))),
                },
                sort: [{ fieldId: view_condition_fixture_js_1.DUE, direction: 'ascending' }],
            });
            const first = await ask(null);
            strict_1.default.deepEqual((0, role_reads_world_js_1.names)(first, view_condition_fixture_js_1.BILL), ['Mower']);
            strict_1.default.equal(first.listCoverage.totalCount, 2);
            const next = await ask(first.listCoverage.nextCursor);
            strict_1.default.deepEqual((0, role_reads_world_js_1.names)(next, view_condition_fixture_js_1.BILL), ['Pump']);
            strict_1.default.equal(next.listCoverage.hasMore, false);
        });
        await t.test('each day test, by hand', async () => {
            const by = async (where) => (0, role_reads_world_js_1.names)(await w.list(w.ana, view_condition_fixture_js_1.BILL, { conditions: { where } }), view_condition_fixture_js_1.BILL);
            const due = (0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE);
            // 30 June 2026 is a Tuesday: its week begins on Monday the 29th.
            strict_1.default.deepEqual(await by((0, view_condition_fixture_js_1.compare)(due, 'equal', (0, view_condition_fixture_js_1.today)())), ['Saw']);
            for (const of of ['week', 'month'])
                strict_1.default.deepEqual(await by((0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)(due, 'greaterThanOrEqual', (0, view_condition_fixture_js_1.today)(0, of)), (0, view_condition_fixture_js_1.compare)(due, 'lessThan', (0, view_condition_fixture_js_1.today)(1, of)))), ['Pump', 'Saw'], of);
            strict_1.default.deepEqual(await by((0, view_condition_fixture_js_1.compare)(due, 'greaterThan', (0, view_condition_fixture_js_1.today)())), []);
            strict_1.default.deepEqual(await by((0, view_condition_fixture_js_1.compare)(due, 'greaterThanOrEqual', (0, view_condition_fixture_js_1.today)(-30))), ['Lamp', 'Pump', 'Saw']);
            strict_1.default.deepEqual(await by((0, view_condition_fixture_js_1.compare)(due, 'lessThan', (0, view_condition_fixture_js_1.today)(-30))), [
                'Mower',
            ]);
            strict_1.default.deepEqual(await by((0, view_condition_fixture_js_1.empty)(due)), ['Drill']);
            strict_1.default.equal((await by((0, view_condition_fixture_js_1.filled)(due))).length, 4);
            // Neither before nor not before: no date is no answer.
            strict_1.default.deepEqual(await by({
                kind: 'not',
                schemaVersion: 'v6',
                term: (0, view_condition_fixture_js_1.compare)(due, 'lessThan', (0, view_condition_fixture_js_1.today)()),
            }), ['Saw']);
        });
        await t.test('the database and the server give one answer, on both sides of two midnights', async () => {
            const rows = [
                ['a', '2026-06-29', '80', 'CAD'],
                ['a', '2026-06-30', null, 'CAD'],
                ['b', '2026-06-29', '900', 'USD'],
                ['b', '2026-06-30', '0.5', 'CAD'],
                ['b', null, '-3', null],
            ];
            const conditions = [
                (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThan', (0, view_condition_fixture_js_1.today)()),
                (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThan', (0, view_condition_fixture_js_1.today)(1, 'month')),
                view_condition_fixture_js_1.lateBills,
                (0, view_condition_fixture_js_1.any)((0, view_condition_fixture_js_1.empty)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE)), (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'lessThan', (0, view_condition_fixture_js_1.number)('1', 'CAD'))),
                {
                    kind: 'not',
                    schemaVersion: 'v6',
                    term: (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThan', (0, view_condition_fixture_js_1.number)('0', 'CAD')),
                },
            ];
            const zones = { a: 'America/Chicago', b: 'America/Los_Angeles' };
            const client = await w.admin.connect();
            try {
                for (const instant of [
                    // The shop's midnight has just passed, the yard's is still to come.
                    '2026-06-30T05:30:00.000Z',
                    '2026-06-30T06:59:59.000Z',
                    '2026-06-30T07:00:00.000Z',
                ]) {
                    const { rows: days } = await client.query(`SELECT company, zone, '00:00' AS boundary, to_char($1::timestamptz AT TIME ZONE zone, 'YYYY-MM-DD') AS day
                 FROM unnest($2::text[], $3::text[]) z(company, zone)`, [instant, Object.keys(zones), Object.values(zones)]);
                    for (const where of conditions) {
                        const values = [JSON.stringify(rows)];
                        const sql = (0, condition_sql_js_1.conditionSql)(where, {
                            bind: (one) => `$${String(values.push(one))}`,
                            // The rows here name their company by a letter.
                            days: days.map((one) => ({
                                ...one,
                                company: `00000000-0000-4000-8000-00000000000${one.company}`,
                            })),
                            company: `('00000000-0000-4000-8000-00000000000' || (r.v->>0))::uuid`,
                            column: (operand) => operand.kind === 'field' && operand.fieldId === view_condition_fixture_js_1.DUE
                                ? { sql: '(r.v->>1)::date', as: 'day' }
                                : {
                                    sql: '(r.v->>2)::numeric',
                                    as: 'number',
                                    currency: '(r.v->>3)',
                                },
                            refuse: (message) => {
                                throw new Error(message);
                            },
                        });
                        const { rows: kept } = await client.query(`SELECT ${sql} AS kept FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY r(v, at) ORDER BY at`, values);
                        strict_1.default.deepEqual(kept.map((one) => one.kept), rows.map(([company, due, left, currency]) => (0, condition_js_1.conditionTruth)(where, (operand) => operand.kind === 'field' && operand.fieldId === view_condition_fixture_js_1.DUE
                            ? due && { kind: 'date', value: due }
                            : left === null
                                ? null
                                : {
                                    kind: 'decimal',
                                    value: left,
                                    precision: 38,
                                    scale: 18,
                                    currency,
                                    unit: null,
                                }, days.find((one) => one.company === company).day) === 'true'), `${instant} ${JSON.stringify(where).slice(0, 200)}`);
                    }
                }
            }
            finally {
                client.release();
            }
        });
        await t.test('a rental company whose day is behind: not late yet at its midnight', async () => {
            const rental = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke('legal_entity_create', {
                recordId: rental,
                relations: {},
                values: {
                    [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Hire yard',
                    [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'YARD',
                    [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            const MACHINES = ['Loader', 'Roller'];
            for (const company of [agent_world_js_1.COMPANY, rental]) {
                const depot = await w.made(view_condition_fixture_js_1.DEPOT, { name: 'North', ramp: true }, {}, w.ana, company);
                for (const [name, back, currency, rate, links] of [
                    ['Loader', '2026-06-30', 'USD', '100', { depot }],
                    ['Roller', '2026-06-29', 'CAD', '400', { depot }],
                ])
                    await w.made(view_condition_fixture_js_1.HIRE, { name, back, currency, rate }, links, w.ana, company);
            }
            await itIs(agent_world_js_1.COMPANY, '2026-07-01');
            await itIs(rental, '2026-06-30');
            const late = async (company) => shown((await page(view_condition_fixture_js_1.HIRE, 'Late back', company)).body, MACHINES);
            strict_1.default.deepEqual(await late(agent_world_js_1.COMPANY), MACHINES);
            strict_1.default.deepEqual(await late(rental), ['Roller'], 'its own day');
            await itIs(rental, '2026-07-01');
            strict_1.default.deepEqual(await late(rental), MACHINES);
            // 400 in another currency is not more than 99.50 US dollars.
            const dear = await page(view_condition_fixture_js_1.HIRE, 'Dear in dollars', rental);
            strict_1.default.deepEqual(shown(dear.body, MACHINES), ['Loader']);
            strict_1.default.match(dear.body, /1 is in another currency and not compared\./u);
            const ramp = await page(view_condition_fixture_js_1.HIRE, 'From a depot with a ramp', rental);
            strict_1.default.deepEqual(shown(ramp.body, MACHINES), MACHINES);
            strict_1.default.match(ramp.body, /This view keeps only records where Depot: Ramp is yes\./u);
            await itIs(agent_world_js_1.COMPANY, '2026-06-30');
        });
        await t.test('who may not see what is left is offered no such view, and told no count', async () => {
            const ben = w.ben.actor;
            // Starting the application gives the demo roles their own keys back.
            await w.roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
            const { body } = await page(view_condition_fixture_js_1.BILL, undefined, agent_world_js_1.COMPANY, ben);
            strict_1.default.deepEqual(shown(body, BILLS), BILLS);
            strict_1.default.ok(!body.includes((0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE)), 'a view that goes by a hidden amount was offered');
            strict_1.default.equal(tab(body, view_condition_fixture_js_1.BILL, 'Look at these'), '3');
            const asked = await page(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE, agent_world_js_1.COMPANY, ben);
            strict_1.default.doesNotMatch(asked.body, /Left is more than/u);
            const today = await get({ surface: `${agent_world_js_1.NS}:surface.inventory_today` }, ben);
            strict_1.default.doesNotMatch(today.body.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' '), /Late bills \d|\d Late bills/u, 'a card counted by a hidden amount');
            // Asked directly, the gateway itself refuses, for the rows and a count.
            for (const more of [
                { conditions: { where: view_condition_fixture_js_1.lateBills } },
                { conditions: { where: (0, view_condition_fixture_js_1.filled)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT)) } },
                {
                    viewCounts: [
                        {
                            viewId: (0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE),
                            filters: [],
                            conditions: { where: view_condition_fixture_js_1.lateBills },
                        },
                    ],
                },
            ])
                await strict_1.default.rejects(w.list(w.ben, view_condition_fixture_js_1.BILL, more), /LIST_FIELD_NOT_AUTHORIZED|a field the list query selects/u, JSON.stringify(more));
            // The currency beside an amount is a value of its own.
            await strict_1.default.rejects(w.list(w.ana, view_condition_fixture_js_1.HIRE, {
                conditions: {
                    where: (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.RATE), 'greaterThan', (0, view_condition_fixture_js_1.number)('1', 'USD')),
                    currencies: [{ of: view_condition_fixture_js_1.RATE, by: `${view_condition_fixture_js_1.CURRENCY}_of_nobody` }],
                },
            }), /a field the list query selects/u);
            // Nor is anything told by a depot somebody may not see.
            await (0, without_permission_js_1.withoutPermission)(w, w.ben, `${agent_world_js_1.NS}:permission.${view_condition_fixture_js_1.DEPOT}_read`);
            const cut = await page(view_condition_fixture_js_1.HIRE, 'From a depot with a ramp', agent_world_js_1.COMPANY, ben);
            strict_1.default.match(cut.body, /This view chooses its rows by Depot, which you may not see/u);
        });
        // SOURCES-MORE-1: Today had two tables of its own for this.
        await t.test('what is due in the next days, past 25 late ones, and what is new', async () => {
            for (let one = 1; one <= 25; one += 1)
                await w.made(view_condition_fixture_js_1.BILL, {
                    name: `Late ${String(one)}`,
                    due: `2026-05-${String((one % 20) + 1).padStart(2, '0')}`,
                    left: '1',
                });
            for (const name of ['Next A', 'Next B', 'Next C'])
                await w.made(view_condition_fixture_js_1.BILL, { name, due: '2026-07-01', left: '1' });
            const by = async (from, to, direction) => {
                const found = await w.list(w.ana, view_condition_fixture_js_1.BILL, {
                    pageSize: 6,
                    conditions: {
                        where: (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'greaterThanOrEqual', (0, view_condition_fixture_js_1.today)(from)), (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThanOrEqual', (0, view_condition_fixture_js_1.today)(to))),
                    },
                    sort: [{ fieldId: view_condition_fixture_js_1.DUE, direction }],
                });
                strict_1.default.equal(found.listCoverage.totalCount, found.records.length);
                return found.records.map(({ values }) => String(values[NAME]));
            };
            const due = await by(0, 7, 'ascending');
            strict_1.default.equal(due[0], 'Saw', 'what is due today comes first');
            strict_1.default.deepEqual(due.slice(1).sort(), ['Next A', 'Next B', 'Next C']);
            strict_1.default.deepEqual(await by(-7, 0, 'descending'), ['Saw', 'Pump']);
        });
    }
    finally {
        await app.close();
    }
});
