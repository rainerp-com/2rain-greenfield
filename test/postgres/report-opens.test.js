"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-792 (estimate 300 s)
/**
 * REPORT-OPENS-1 on PostgreSQL, from Customize to the page: what an invoice
 * was raised from groups it and its lines, a figure opens the records it adds
 * up and they add up to it, and void papers are left out.
 *
 * L-1 is out three days in two orders (2 x 270.00), L-2 fourteen days in the
 * first of them (1,230.00) on the same invoice; a third order is billed for
 * L-1 and its invoice voided.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const report_opens_world_js_1 = require("../helpers/report-opens-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const REPORTS = {
    machine: 'Income by machine',
    order: 'Invoices by order',
    mixed: 'Invoices by machine',
    state: 'Invoices, by state',
    before: 'Invoices with void ones',
};
const MACHINE = 'Raised from Units list › Pumps (booked) (linked record)';
const STEPS = [
    ...several_units_js_1.UNIT_STEPS,
    several_units_js_1.price,
    (0, report_opens_world_js_1.reportStep)({
        name: REPORTS.machine,
        on: report_opens_world_js_1.LINES,
        groups: [MACHINE],
        sums: ['Sum Amount', 'Count lines'],
    }),
    (0, report_opens_world_js_1.reportStep)({
        name: REPORTS.order,
        on: several_units_js_1.INVOICE,
        groups: ['Raised from Orders (linked record)'],
        sums: ['Sum Total'],
        filters: [
            { kind: 'membership', fieldId: report_opens_world_js_1.STATE },
            { kind: 'dateRange', fieldId: report_opens_world_js_1.DAY_OF },
        ],
    }),
    (0, report_opens_world_js_1.reportStep)({
        name: REPORTS.mixed,
        on: several_units_js_1.INVOICE,
        groups: [MACHINE],
        sums: ['Sum Total'],
    }),
    (0, report_opens_world_js_1.reportStep)({
        name: REPORTS.state,
        on: several_units_js_1.INVOICE,
        groups: ['Raised from Orders (linked record)'],
        sums: ['Sum Total'],
        more: {
            columns: { kind: 'direct', fieldId: report_opens_world_js_1.STATE },
            voidPapers: 'counted',
        },
    }),
    (0, report_opens_world_js_1.reportStep)({
        name: REPORTS.before,
        on: several_units_js_1.INVOICE,
        groups: ['Currency'],
        sums: ['Sum Total'],
        more: { voidPapers: 'counted' },
    }),
];
/** Linked records stand in no order of their names. */
const byName = (rows) => [...rows].sort(([a], [b]) => (a < b ? -1 : 1));
(0, node_test_1.default)('reports of papers', { timeout: 1_500_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('report-opens', STEPS, async (w) => {
        const s = await (0, several_units_js_1.severalUnits)(w, '3');
        const l1 = await s.pump('L-1');
        const l2 = await s.pump('L-2');
        const alder = await w.party('Alder');
        const billed = [];
        const bill = async (order, line, day) => {
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, order), 'succeeded');
            const [charge] = await w.charges(line, several_units_js_1.INVOICE);
            strict_1.default.ok(charge);
            billed.push(charge.invoice);
            strict_1.default.equal(await w.issue(several_units_js_1.INVOICE, charge.invoice, day), 'succeeded');
            return charge.invoice;
        };
        const hired = async (name, from, until, ...things) => {
            const order = await s.order(alder, name);
            const units = [];
            for (const [thing, end] of things)
                units.push({
                    end,
                    thing,
                    unit: await order.unit(from, end),
                });
            if (name === 'First')
                await w.publish(several_units_js_1.UNIT, units[0].unit.line, several_units_js_1.RULE, {
                    day: '90',
                    week: '615',
                    fourWeek: '2460',
                });
            await order.move('agree');
            for (const { unit, thing } of units) {
                await unit.move('agree');
                await unit.hold(thing);
                await unit.confirm();
            }
            await w.clock(from);
            for (const { unit } of units)
                await unit.out();
            for (const { unit, end } of units) {
                await w.clock(end);
                await unit.back();
            }
            return { id: order.id, line: units[0].unit.line, until };
        };
        await w.clock('2027-05-31T09:00');
        const first = await hired('First', '2027-06-01T09:00', '2027-06-15T09:00', [l1, '2027-06-04T09:00'], [l2, '2027-06-15T09:00']);
        const both = await bill(first.id, first.line, '2027-06-15');
        const second = await hired('Second', '2027-06-16T09:00', '2027-06-19T09:00', [l1, '2027-06-19T09:00']);
        await bill(second.id, second.line, '2027-06-19');
        const third = await hired('Third', '2027-06-20T09:00', '2027-06-21T09:00', [
            l1,
            '2027-06-21T09:00',
        ]);
        const gone = await bill(third.id, third.line, '2027-06-21');
        strict_1.default.equal(await w.voided(several_units_js_1.INVOICE, gone), 'succeeded');
        const pages = (0, report_opens_world_js_1.reportPages)(w);
        await t.test('income by machine, by the lines of the invoices', async () => {
            const page = await pages.report(REPORTS.machine);
            strict_1.default.deepEqual(byName(page.cells), [
                ['All groups', 'CAD', '1,770.00', '3'],
                ['L-1', 'CAD', '540.00', '2'],
                ['L-2', 'CAD', '1,230.00', '1'],
            ]);
            strict_1.default.match(page.note, /^Void papers are left out\. Count them too$/u);
        });
        await t.test('540.00 opens its two invoices of 270.00', async () => {
            const page = await pages.report(REPORTS.machine);
            const opened = await pages.open(page, 'L-1');
            strict_1.default.equal(opened.status, 200, opened.text.slice(0, 600));
            strict_1.default.deepEqual(opened.cells.map((row) => row.at(-1)), ['270.00', '270.00', '540.00']);
            strict_1.default.equal(opened.cells.at(-1)[0], '2 lines');
            strict_1.default.match(opened.text, /Pumps \(booked\) › Name: L-1 · CAD/u);
            strict_1.default.match(opened.cells[0][0], /^OI-\d+$/u);
            const invoice = await pages.read(opened.rows[0][0].href);
            strict_1.default.equal(invoice.status, 200);
            strict_1.default.match(invoice.text, /Raised from/u);
            // The second page keeps the whole figure below.
            const later = new URL(page.rows.find(([cell]) => cell.text === 'L-1').at(-1).href, w.app.baseUrl);
            later.searchParams.set('openFrom', '1');
            strict_1.default.deepEqual((await pages.read(later)).cells.map((row) => row.at(-1)), ['270.00', '540.00']);
            for (const [group, count] of [
                ['L-2', '1 line'],
                ['All groups', '3 lines'],
            ]) {
                const other = await pages.open(page, group);
                strict_1.default.equal(other.cells.at(-1)[0], count);
                strict_1.default.equal(other.cells.at(-1).at(-1), page.cells.find(([name]) => name === group)[2]);
            }
        });
        await t.test('void papers, asked for on the page', async () => {
            const page = await pages.report(REPORTS.machine, {
                voidPapers: 'counted',
            });
            strict_1.default.deepEqual(byName(page.cells)[1], ['L-1', 'CAD', '630.00', '3']);
            strict_1.default.match(page.note, /counted, because you asked .* Leave them out/u);
            const opened = await pages.open(page, 'L-1');
            strict_1.default.deepEqual(opened.cells.map((row) => row.at(-1)).sort(), [
                '270.00',
                '270.00',
                '630.00',
                '90.00',
            ]);
        });
        await t.test('the invoices by order, and by State', async () => {
            const page = await pages.report(REPORTS.order);
            strict_1.default.deepEqual(byName(page.cells), [
                ['All groups', 'CAD', '1,770.00'],
                ['First', 'CAD', '1,500.00'],
                ['Second', 'CAD', '270.00'],
            ]);
            const voids = await pages.report(REPORTS.order, {
                [report_opens_world_js_1.STATE]: report_opens_world_js_1.STATE.replace(':derived_state_field.machine.', ':state.') + '_void',
            });
            strict_1.default.deepEqual(voids.cells, [
                ['Third', 'CAD', '90.00'],
                ['All groups', 'CAD', '90.00'],
            ]);
            const opened = await pages.open(voids, 'Third');
            strict_1.default.deepEqual(opened.cells.at(-1), ['1 record', '90.00']);
            // A figure of a period opens the invoices of that period only.
            const week = await pages.report(REPORTS.order, {
                [`${report_opens_world_js_1.DAY_OF}.from`]: '2027-06-16',
                [`${report_opens_world_js_1.DAY_OF}.until`]: '2027-06-20',
            });
            const all = await pages.open(week, 'All groups');
            strict_1.default.deepEqual(all.cells.at(-1), ['1 record', '270.00']);
        });
        await t.test('one invoice of two machines is of neither alone', async () => {
            const page = await pages.report(REPORTS.mixed);
            strict_1.default.deepEqual(byName(page.cells), [
                ['All groups', 'CAD', '1,770.00'],
                ['L-1', 'CAD', '270.00'],
                ['Several records', 'CAD', '1,500.00'],
            ]);
            const opened = await pages.open(page, 'Several records');
            strict_1.default.deepEqual(opened.cells.at(-1), ['1 record', '1,500.00']);
            strict_1.default.ok(opened.rows[0][0].href.includes(both));
        });
        await t.test('each cell of a pivot opens its own', async () => {
            const page = await pages.report(REPORTS.state);
            let opened = 0;
            for (const row of page.rows)
                for (const { text, href } of row) {
                    if (!href)
                        continue;
                    const behind = await pages.read(href);
                    strict_1.default.equal(behind.status, 200);
                    strict_1.default.equal(behind.cells.at(-1).at(-1), text);
                    const cents = (amount) => Math.round(Number(amount.replaceAll(',', '')) * 100);
                    strict_1.default.equal(behind.cells
                        .slice(0, -1)
                        .reduce((sum, cells) => sum + cents(cells.at(-1)), 0), cents(text));
                    opened += 1;
                }
            strict_1.default.ok(opened >= 12, `only ${String(opened)} figures open`);
        });
        const without = async (permission, run) => {
            const id = `${proof_names_js_1.N}permission.${permission}`;
            const { rows } = await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id::text AS id', [id]);
            strict_1.default.ok(rows.length, `nobody held ${id}`);
            try {
                await run();
            }
            finally {
                await w.pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])', [id, rows.map((row) => row.id)]);
            }
        };
        await t.test('a right that is missing shows no figure and no name', async () => {
            const whole = await pages.report(REPORTS.machine);
            const figure = whole.rows
                .find(([cell]) => cell.text === 'L-1')
                .at(-1).href;
            // The bookings, the machines, the units, the invoices, and the amount.
            for (const permission of [
                `${several_units_js_1.UNIT}_bookings`,
                `${several_units_js_1.PUMP}_read`,
                `${several_units_js_1.UNIT}_read`,
                `${several_units_js_1.INVOICE}_read`,
                `${report_opens_world_js_1.LINES}_read`,
                `custom_report_field_${report_opens_world_js_1.LINES}_amount`,
            ])
                await without(permission, async () => {
                    for (const page of [
                        await pages.report(REPORTS.machine),
                        await pages.read(figure),
                    ]) {
                        strict_1.default.equal(page.status, 404, permission);
                        strict_1.default.doesNotMatch(page.text, /L-1|540|270|OI-/u, permission);
                    }
                });
            await without(`${several_units_js_1.ORDER}_read`, async () => {
                const page = await pages.report(REPORTS.order);
                strict_1.default.deepEqual(page.cells, [
                    ['Restricted', 'CAD', '1,770.00'],
                    ['All groups', 'CAD', '1,770.00'],
                ]);
                const opened = await pages.open(page, 'Restricted');
                strict_1.default.doesNotMatch(opened.text, /First|Second/u);
                strict_1.default.deepEqual(opened.cells.at(-1), ['2 records', '1,770.00']);
            });
        });
        await t.test('another company, and another tenant, read nothing', async () => {
            const [tenant, environment] = [
                w.app.runtime.identity.tenantId,
                w.app.runtime.identity.environmentId,
            ];
            const asked = async (company, asTenant) => {
                const client = await w.pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [asTenant, environment]);
                    const { rows } = await client.query(`SELECT (SELECT count(*) FROM north_star_internal.report_raised_from($1,$2,false,$3::uuid[]))::int AS raised,
                    (SELECT count(*) FROM north_star_internal.report_booked_by($1,$4,$5,$6::uuid[]))::int AS booked`, [
                        company,
                        (0, proof_names_js_1.entity)(several_units_js_1.ORDER),
                        billed,
                        several_units_js_1.SLOT,
                        (0, proof_names_js_1.entity)(several_units_js_1.PUMP),
                        [first.line, second.line],
                    ]);
                    return rows[0];
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            };
            strict_1.default.deepEqual(await asked(agent_world_js_1.COMPANY, tenant), {
                raised: 3,
                booked: 2,
            });
            strict_1.default.deepEqual(await asked((0, node_crypto_1.randomUUID)(), tenant), {
                raised: 0,
                booked: 0,
            });
            strict_1.default.deepEqual(await asked(agent_world_js_1.COMPANY, (0, node_crypto_1.randomUUID)()), {
                raised: 0,
                booked: 0,
            });
        });
        await t.test('a CSV says what it does with void papers', async () => {
            const page = await pages.report(REPORTS.machine);
            const href = /<a download href="([^"]+)"/u.exec(page.html)?.[1];
            strict_1.default.ok(href);
            const file = await pages.read(href.replaceAll('&amp;', '&'));
            strict_1.default.match(file.html, /"Void papers"/u);
            strict_1.default.match(file.html, /"Left out","L-1","CAD","540\.00"/u);
        });
        await t.test('a report that counts void papers says so', async () => {
            const page = await pages.report(REPORTS.before);
            strict_1.default.deepEqual(page.cells.at(-1), ['All groups', 'CAD', '1,860.00']);
            strict_1.default.match(page.note, /^Void papers are counted in these figures\./u);
            // A report of before opens its figures too.
            for (const [first] of page.cells) {
                const opened = await pages.open(page, first);
                strict_1.default.deepEqual(opened.cells.at(-1), ['3 records', '1,860.00']);
            }
        });
    });
});
