"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-750 (estimate 90 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: clocked time as rows of lists that Customize
 * makes, in a repair shop whose record types the code names nowhere. The hours
 * were worked out by hand. Whoever may not see the time on a type is told of it
 * by no row, no sum and no count, and a part is never told as the whole.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const clocks_fixture_js_1 = require("../helpers/clocks-fixture.js");
const clocks_world_js_1 = require("../helpers/clocks-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const LISTS = {
    entries: `${agent_world_js_1.NS}:surface.custom_time_list`,
    days: `${agent_world_js_1.NS}:surface.custom_time_by_day_list`,
    shifts: `${agent_world_js_1.NS}:surface.custom_whole_days_list`,
};
const JOBS = `${agent_world_js_1.NS}:surface.${line_host_fixture_js_1.JOB}_list`;
const JUNE = '2031-06-03';
function design() {
    let authored = (0, clocks_fixture_js_1.repairAuthored)();
    for (const source of [
        index_js_1.TIME_SOURCES.entries,
        index_js_1.TIME_SOURCES.days,
        index_js_1.TIME_SOURCES.shifts,
    ])
        authored = (0, line_host_fixture_js_1.applied)(authored, [
            (0, source_lists_js_1.readyList)(source)(authored),
        ]);
    // The hours beside a record, for whoever wants them there.
    const made = (0, line_host_fixture_js_1.applied)(authored, [
        {
            kind: 'saveListView',
            surface: JOBS,
            label: 'With hours',
            columns: [`${agent_world_js_1.NS}:list_column.${line_host_fixture_js_1.JOB}_list_name`, (0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID)],
            sort: [{ column: (0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID), direction: 'descending' }],
            filters: [],
            totals: [(0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID)],
        },
    ]);
    return { ...(0, line_host_fixture_js_1.applied)(made, [HOURS]), package: (0, clocks_fixture_js_1.repairAuthored)().package };
}
/** BOOKS-REPORT-1's report over the same source: the hours of each record. */
const HOURS = (0, source_report_designs_js_1.sourceReportPatch)((0, clocks_fixture_js_1.repairAuthored)(), JOBS, { reads: index_js_1.TIME_SOURCES.entries }, {
    label: 'Hours by record',
    'by0.column': index_js_1.TIME.title,
    'figure0.column': index_js_1.TIME.hours,
    'figure0.label': 'Hours',
    day: index_js_1.TIME.day,
});
(0, node_test_1.default)('clocked time as rows of any list, in the figures worked out by hand', async (t) => {
    const c = await (0, clocks_world_js_1.clocksWorld)('time-sources', (0, clocks_fixture_js_1.releaseOf)(design()));
    const { w } = c;
    const gateway = w.world.runtime.queryGateway;
    const read = (list, label, who = w.ana, company = agent_world_js_1.COMPANY) => w.run(who.actor, (view) => (0, source_lists_js_1.readSourceView)(gateway, view, LISTS[list], label, company));
    const said = ({ rows }, ...columns) => rows.map(({ text }) => columns.map((column) => text[column] ?? ''));
    const job = await w.record(line_host_fixture_js_1.JOB, 'Gearbox');
    const other = await w.record(line_host_fixture_js_1.JOB, 'Pump');
    const task = (0, node_crypto_1.randomUUID)();
    const made = await w.world.invoke(`${line_host_fixture_js_1.TASK}_create`, {
        recordId: task,
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_line_number`]: '1',
            [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_description`]: 'Strip it',
        },
        relations: { [line_host_fixture_js_1.TASK_PARENT]: job },
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    // Ana: 08:00 to 10:15 on the task, 10:35 to 10:55 on the pump, day to 16:30.
    await w.clock((0, clocks_world_js_1.at)(JUNE, '08:00'));
    await w.clockIn(w.ana, line_host_fixture_js_1.TASK, task);
    await w.clock((0, clocks_world_js_1.at)(JUNE, '09:00'));
    await w.clockIn(w.ben, line_host_fixture_js_1.JOB, other);
    await w.clock((0, clocks_world_js_1.at)(JUNE, '10:15'));
    await c.stop(w.ana, false);
    await w.clock((0, clocks_world_js_1.at)(JUNE, '10:35'));
    await w.clockIn(w.ana, line_host_fixture_js_1.JOB, other);
    await w.clock((0, clocks_world_js_1.at)(JUNE, '10:55'));
    await c.stop(w.ana, false);
    await w.clock((0, clocks_world_js_1.at)(JUNE, '16:30'));
    await c.stop(w.ana, true);
    await t.test('each time is a row, newest first, with its record', async () => {
        const all = await read('entries', 'Everybody');
        strict_1.default.deepEqual(said(all, index_js_1.TIME.title, index_js_1.TIME.person, index_js_1.TIME.hours, index_js_1.TIME.state), [
            ['Pump', 'Ana Ruiz', '0.33 h', 'Closed'],
            ['Pump', 'Ben Okafor', '', 'Still running'],
            ['Strip it', 'Ana Ruiz', '2.25 h', 'Closed'],
        ]);
        strict_1.default.deepEqual(all.rows.map(({ recordId }) => recordId), [other, other, task]);
        // What is still running is in no sum.
        strict_1.default.deepEqual(all.totals, [
            { fieldId: index_js_1.TIME.hours, sums: [{ in: 'h', value: '2.58' }] },
        ]);
        strict_1.default.equal(all.rows[2].values[index_js_1.TIME.from], '2031-06-03T14:00:00.000Z');
    });
    await t.test('a report over clocked time adds up the hours and says how far it goes back', async () => {
        const report = async (parameters) => {
            const page = await w.run(w.ana.actor, (view) => gateway.invokeGrouped(view, {
                company: agent_world_js_1.COMPANY,
                queryId: String(HOURS.reportId).replace(':report.custom_', ':query.custom_report_'),
                parameters,
                pageSize: 50,
            }));
            strict_1.default.equal(page.kind, 'source', JSON.stringify(page));
            strict_1.default.ok(page.kind === 'source');
            return {
                said: page.said.join(' '),
                rows: page.parts[0].rows.map(({ keys, cells }) => [
                    keys[0],
                    cells[0][0].amounts.map(({ value }) => value).join(),
                    cells[0][0].unknown,
                ]),
            };
        };
        const june = await report({ from: JUNE, through: JUNE });
        strict_1.default.deepEqual(june.rows, [
            ['Pump', '0.33', 1],
            ['Strip it', '2.25', 0],
            [null, '2.58', 1],
        ]);
        strict_1.default.match(june.said, /goes back to \d{4}-\d{2}-\d{2}: nothing before that day is counted/u);
        strict_1.default.deepEqual((await report({ from: '2031-05-01', through: '2031-05-31' })).rows, [[null, '', 0]]);
    });
    await t.test('“Mine” is the time of the person who looks', async () => {
        strict_1.default.deepEqual(said(await read('entries', 'Mine'), index_js_1.TIME.title), [
            ['Pump'],
            ['Strip it'],
        ]);
        const ben = await read('entries', 'Mine', w.ben);
        strict_1.default.deepEqual(said(ben, index_js_1.TIME.title, index_js_1.TIME.hours), [['Pump', '']]);
    });
    await t.test('a day is one row of one person with its sum', async () => {
        const days = await read('days', 'Everybody');
        // 8,100 and 1,200 seconds are 9,300: 2.58 hours, rounded once.
        strict_1.default.deepEqual(said(days, index_js_1.TIME.person, index_js_1.TIME.hours, index_js_1.TIME.entries, index_js_1.TIME.running).sort(), [
            ['Ana Ruiz', '2.58 h', '2', 'No'],
            ['Ben Okafor', '0 h', '1', 'Yes'],
        ]);
    });
    await t.test('a whole day says how much of it was on jobs', async () => {
        strict_1.default.deepEqual(said(await read('shifts', 'Mine'), index_js_1.TIME.day, index_js_1.TIME.hours, index_js_1.TIME.onJobs, index_js_1.TIME.onNoJob), [['Jun 3, 2031', '8.5 h', '2.58 h', '5.92 h']]);
        // Ben's day still runs: 09:00 to 16:30, all of it on the pump.
        strict_1.default.deepEqual(said(await read('shifts', 'Mine', w.ben), index_js_1.TIME.hours, index_js_1.TIME.onJobs, index_js_1.TIME.onNoJob, index_js_1.TIME.to), [['7.5 h', '7.5 h', '0 h', '']]);
    });
    await t.test('the hours of a record stand beside it, added up', async () => {
        const { records, listCoverage } = await w.run('manager', (view) => gateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${agent_world_js_1.NS}:query.${line_host_fixture_js_1.JOB}_list`,
            arguments: {
                [`${agent_world_js_1.NS}:parameter.${line_host_fixture_js_1.JOB}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                includeArchived: false,
                list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 25,
                    relationLabels: [],
                    schemaVersion: 'northstar.shared-list-query/v1',
                    search: '',
                    sort: [
                        { fieldId: (0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID), direction: 'descending' },
                    ],
                    engine: [(0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID)],
                    totals: [(0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID)],
                },
            },
        }));
        strict_1.default.deepEqual(records.map(({ recordId, values }) => [
            recordId,
            values[(0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID)] ?? null,
        ]), [
            [other, '0.33'],
            [job, null],
        ]);
        strict_1.default.deepEqual(listCoverage.totals, [
            { fieldId: (0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID), sums: [{ in: 'h', value: '0.33' }] },
        ]);
    });
    await t.test('another company is told nothing of it', async () => {
        for (const list of ['entries', 'days', 'shifts']) {
            const there = await read(list, 'Everybody', w.ana, w.companyB);
            strict_1.default.deepEqual([there.total, there.rows.length], [0, 0]);
        }
    });
    await t.test('without the right to the time on tasks', async () => {
        const without = async (work) => {
            const permission = (0, time_clock_world_js_1.ENTRIES_PERMISSION)(line_host_fixture_js_1.TASK);
            const { rows } = await w.admin.query('DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *', [permission]);
            strict_1.default.ok(rows.length);
            try {
                await work();
            }
            finally {
                await w.admin.query('INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_recordset(NULL::platform.current_policy_permission_grants,$1)', [JSON.stringify(rows)]);
            }
        };
        await without(async () => {
            const all = await read('entries', 'Everybody');
            strict_1.default.deepEqual([all.total, all.partly], [2, true]);
            strict_1.default.deepEqual(all.totals[0].sums, [{ in: 'h', value: '0.33' }]);
            // A day's sum would be another figure, and so would "on jobs": neither is
            // shown at all, on nobody's day, so that no row tells what is missing.
            const kept = (sourceId) => w.run(w.ana.actor, async (view) => [
                ...(await gateway.previewSourceColumns(view, sourceId, agent_world_js_1.COMPANY)),
            ].sort());
            strict_1.default.deepEqual(await kept(index_js_1.TIME_SOURCES.days), [
                index_js_1.TIME.break,
                index_js_1.TIME.entries,
                index_js_1.TIME.from,
                index_js_1.TIME.hours,
                index_js_1.TIME.leftOut,
                index_js_1.TIME.running,
                index_js_1.TIME.to,
            ]);
            strict_1.default.deepEqual(await kept(index_js_1.TIME_SOURCES.shifts), [
                index_js_1.TIME.leftOut,
                index_js_1.TIME.onJobs,
                index_js_1.TIME.onNoJob,
            ]);
            strict_1.default.deepEqual(await kept(index_js_1.TIME_SOURCES.entries), []);
        });
    });
    await t.test('time in another company is not said to be on no job', async () => {
        // He is clocked in at the other company inside his day here.
        const { rows } = await w.admin.query('SELECT entry_id FROM platform.time_entry_heads WHERE principal_id=$1 AND NOT is_day', [w.ben.principal]);
        const move = (company) => w.admin.query(`BEGIN; SET LOCAL session_replication_role='replica';
           UPDATE platform.time_entry_heads SET company_id='${company}' WHERE entry_id='${rows[0].entry_id}';
           COMMIT`);
        await move(w.companyB);
        try {
            const his = (await read('shifts', 'Everybody')).rows.find(({ text }) => text[index_js_1.TIME.person] === 'Ben Okafor');
            strict_1.default.deepEqual([his.text[index_js_1.TIME.hours], his.text[index_js_1.TIME.onJobs], his.text[index_js_1.TIME.onNoJob]], ['7.5 h', null, null], 'time that is not told was called time on no job');
            strict_1.default.match(String(his.text[index_js_1.TIME.leftOut]), /not shown here/u);
        }
        finally {
            await move(agent_world_js_1.COMPANY);
        }
    });
    await t.test('it says how far back it goes', async () => {
        strict_1.default.equal((await read('entries', 'Everybody')).reaches?.days, 92);
    });
    await t.test('without one list, each in turn', async () => {
        const { asked } = await (0, one_list_away_js_1.oneListAway)({
            admin: w.admin,
            gateway,
            run: (work) => w.run(w.ana.actor, (view) => work(view)),
            company: agent_world_js_1.COMPANY,
        });
        strict_1.default.deepEqual(asked, [
            'northstar.time:source.clocked',
            'northstar.time:source.days',
            'northstar.time:source.shifts',
            (0, index_js_1.timeFigureId)(line_host_fixture_js_1.JOB_ID),
        ]);
    });
    await t.test('10,000 entries cost no more statements than three', async () => {
        /** The quickest of three, and the fewest transactions: the application's
         * own workers look at the same database now and then. */
        const cost = async (work) => {
            const commits = async () => {
                await new Promise((done) => setTimeout(done, 1_100));
                const { rows } = await w.admin.query('SELECT xact_commit + xact_rollback AS n FROM pg_stat_database WHERE datname = current_database()');
                return Number(rows[0].n);
            };
            let [ms, transactions] = [Infinity, Infinity];
            for (let n = 0; n < 3; n += 1) {
                const before = await commits();
                const began = performance.now();
                await work();
                ms = Math.min(ms, Math.round(performance.now() - began));
                transactions = Math.min(transactions, (await commits()) - before);
            }
            return { ms, transactions };
        };
        const page = () => read('entries', 'Everybody');
        await page();
        const few = await cost(page);
        // 40 people, an hour each on the same record and a day around it: 10,000
        // jobs and 3,200 days, over the last 80 days.
        const template = async (day) => (await w.admin.query("SELECT entry_id AS id FROM platform.time_entry_heads WHERE is_day = $1 AND state = 'closed' LIMIT 1", [day])).rows[0].id;
        const [job, day] = [await template(false), await template(true)];
        const client = await w.admin.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await client.query(`CREATE TEMP TABLE people ON COMMIT DROP AS SELECT n, gen_random_uuid() AS id FROM generate_series(0, 39) n;
         INSERT INTO platform.staff_accounts SELECT (jsonb_populate_record(a, jsonb_build_object('principal_id', p.id, 'display_name', 'Hand ' || p.n,
            'user_handle', '\\x' || md5(p.id::text) || md5(p.id::text)))).*
           FROM people p, platform.staff_accounts a WHERE a.principal_id = '${w.ana.principal}';
         CREATE TEMP TABLE more ON COMMIT DROP AS
           SELECT gen_random_uuid() AS id, p.id AS person, '${job}'::uuid AS of_entry, d.begins + make_interval(mins => 90 * (g.n / 3200)) AS began, interval '1 hour' AS long
             FROM generate_series(0, 9999) AS g(n) JOIN people p ON p.n = g.n % 40
            CROSS JOIN LATERAL (SELECT date_trunc('day', now()) - make_interval(days => 1 + (g.n / 40) % 80) + interval '14 hours' AS begins) d
           UNION ALL
           SELECT gen_random_uuid(), p.id, '${day}'::uuid, date_trunc('day', now()) - make_interval(days => 1 + g.n / 40) + interval '14 hours', interval '8 hours'
             FROM generate_series(0, 3199) AS g(n) JOIN people p ON p.n = g.n % 40`);
            for (const table of ['time_entry_revisions', 'time_entry_heads'])
                await client.query(`INSERT INTO platform.${table} SELECT (jsonb_populate_record(t, jsonb_build_object('entry_id', m.id, 'principal_id', m.person, 'revision', 1,
              'started_at', m.began, 'ended_at', m.began + m.long, 'seconds', extract(epoch FROM m.long)::bigint, 'work_day', m.began::date))).*
             FROM more m JOIN platform.time_entry_heads h ON h.entry_id = m.of_entry
             JOIN platform.${table} t ON (t.entry_id, t.revision) = (h.entry_id, h.revision)`);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
        const loaded = await cost(page);
        await w.admin.query('ANALYZE platform.time_entry_heads; ANALYZE platform.time_entry_revisions');
        const many = await cost(page);
        const days = await cost(() => read('days', 'Everybody'));
        const shifts = await cost(() => read('shifts', 'Everybody'));
        t.diagnostic(JSON.stringify({ few, loaded, many, days, shifts }));
        const all = await page();
        strict_1.default.equal(all.total, 10_003);
        strict_1.default.equal(all.totals[0].sums[0].value, '10002.58');
        strict_1.default.ok(many.transactions <= few.transactions + 2);
        for (const { ms } of [loaded, many, days, shifts])
            strict_1.default.ok(ms < 1_500, `${String(ms)} ms`);
    });
    await t.test('only what lies inside a day counts as on jobs, and a night stays one day', async () => {
        const put = async (isDay, from, to, rest) => {
            const [begins, ends] = (rest ?? [from, from]).map((moment) => Date.parse(moment) / 1000);
            const pause = ends - begins;
            const breaks = JSON.stringify([{ from: begins, to: ends }]);
            const client = await w.admin.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role='replica'");
                const entry = (0, node_crypto_1.randomUUID)();
                for (const table of ['time_entry_revisions', 'time_entry_heads'])
                    await client.query(`INSERT INTO platform.${table} SELECT (jsonb_populate_record(t, jsonb_build_object('entry_id', $1::uuid, 'principal_id', $2::uuid,
                 'revision', 1, 'started_at', $3::timestamptz, 'ended_at', $4::timestamptz,
                 'seconds', extract(epoch FROM $4::timestamptz - $3::timestamptz)::bigint - $7::bigint, 'work_day', left($5, 10)::date)
                 || CASE WHEN $7::bigint > 0 THEN jsonb_build_object('break_seconds', $7::bigint, 'breaks', $8::jsonb) ELSE '{}' END)).*
               FROM (SELECT * FROM platform.time_entry_heads h WHERE h.is_day = $6 AND h.state = 'closed' AND h.principal_id = $2 LIMIT 1) h
               JOIN platform.${table} t ON (t.entry_id, t.revision) = (h.entry_id, h.revision)`, [entry, w.ana.principal, from, to, from, isDay, pause, breaks]);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        const [monday, tuesday, night, after] = [
            '2031-05-12',
            '2031-05-13',
            '2031-05-14',
            '2031-05-15',
        ];
        await put(true, (0, clocks_world_js_1.at)(monday, '08:00'), (0, clocks_world_js_1.at)(monday, '16:30'));
        await put(false, (0, clocks_world_js_1.at)(monday, '08:15'), (0, clocks_world_js_1.at)(monday, '10:15'));
        await put(false, (0, clocks_world_js_1.at)(monday, '11:00'), (0, clocks_world_js_1.at)(monday, '14:30'));
        // A quarter of an hour of the first and half an hour of the second.
        await put(true, (0, clocks_world_js_1.at)(tuesday, '08:00'), (0, clocks_world_js_1.at)(tuesday, '16:30'));
        await put(false, (0, clocks_world_js_1.at)(tuesday, '07:00'), (0, clocks_world_js_1.at)(tuesday, '08:15'));
        await put(false, (0, clocks_world_js_1.at)(tuesday, '16:00'), (0, clocks_world_js_1.at)(tuesday, '18:00'));
        await put(true, (0, clocks_world_js_1.at)(night, '22:00'), (0, clocks_world_js_1.at)(after, '06:00'));
        await put(false, (0, clocks_world_js_1.at)(night, '23:30'), (0, clocks_world_js_1.at)(after, '01:00'));
        // Two jobs at one time, and a break on either while the other ran: all
        // five hours are on jobs. A break on both at once is on none.
        const [second, first, both] = ['2031-05-19', '2031-05-20', '2031-05-21'];
        const paused = (day) => [(0, clocks_world_js_1.at)(day, '10:00'), (0, clocks_world_js_1.at)(day, '11:00')];
        for (const day of [second, first, both]) {
            await put(true, (0, clocks_world_js_1.at)(day, '08:00'), (0, clocks_world_js_1.at)(day, '13:15'));
            await put(false, (0, clocks_world_js_1.at)(day, '08:00'), (0, clocks_world_js_1.at)(day, '12:00'), day === second ? undefined : paused(day));
            await put(false, (0, clocks_world_js_1.at)(day, '09:00'), (0, clocks_world_js_1.at)(day, '13:00'), day === first ? undefined : paused(day));
        }
        const mine = said(await read('shifts', 'Mine'), index_js_1.TIME.hours, index_js_1.TIME.onJobs, index_js_1.TIME.onNoJob);
        strict_1.default.equal(mine.filter((row) => row.join() === '5.25 h,5 h,0.25 h').length, 2, JSON.stringify(mine));
        for (const figures of [
            ['5.25 h', '4 h', '1.25 h'],
            ['8.5 h', '5.5 h', '3 h'],
            ['8.5 h', '0.75 h', '7.75 h'],
            ['8 h', '1.5 h', '6.5 h'],
        ])
            strict_1.default.ok(mine.some((row) => row.join() === figures.join()), `${figures.join(', ')} is not among ${JSON.stringify(mine)}`);
    });
});
