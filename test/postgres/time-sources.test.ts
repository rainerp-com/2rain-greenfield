// postgres-suite: postgres-750 (estimate 90 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: clocked time as rows of lists that Customize
 * makes, in a repair shop whose record types the code names nowhere. The hours
 * were worked out by hand. Whoever may not see the time on a type is told of it
 * by no row, no sum and no count, and a part is never told as the whole.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  TIME,
  TIME_SOURCES,
  timeFigureId,
} from '../../packages/canonical-model/src/index.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { releaseOf, repairAuthored } from '../helpers/clocks-fixture.js';
import { at, clocksWorld } from '../helpers/clocks-world.js';
import {
  applied,
  JOB,
  JOB_ID,
  TASK,
  TASK_PARENT,
} from '../helpers/line-host-fixture.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';
import { sourceReportPatch } from '../helpers/source-report-designs.js';
import { ENTRIES_PERMISSION } from '../helpers/time-clock-world.js';

const LISTS = {
  entries: `${NS}:surface.custom_time_list`,
  days: `${NS}:surface.custom_time_by_day_list`,
  shifts: `${NS}:surface.custom_whole_days_list`,
};
const JOBS = `${NS}:surface.${JOB}_list`;
const JUNE = '2031-06-03';

function design() {
  let authored = repairAuthored();
  for (const source of [
    TIME_SOURCES.entries,
    TIME_SOURCES.days,
    TIME_SOURCES.shifts,
  ])
    authored = applied(authored, [
      readyList(source)(authored) as unknown as CustomizationPatch,
    ]);
  // The hours beside a record, for whoever wants them there.
  const made = applied(authored, [
    {
      kind: 'saveListView',
      surface: JOBS,
      label: 'With hours',
      columns: [`${NS}:list_column.${JOB}_list_name`, timeFigureId(JOB_ID)],
      sort: [{ column: timeFigureId(JOB_ID), direction: 'descending' }],
      filters: [],
      totals: [timeFigureId(JOB_ID)],
    } as unknown as CustomizationPatch,
  ]);
  return { ...applied(made, [HOURS]), package: repairAuthored().package };
}
/** BOOKS-REPORT-1's report over the same source: the hours of each record. */
const HOURS = sourceReportPatch(
  repairAuthored() as never,
  JOBS,
  { reads: TIME_SOURCES.entries },
  {
    label: 'Hours by record',
    'by0.column': TIME.title,
    'figure0.column': TIME.hours,
    'figure0.label': 'Hours',
    day: TIME.day,
  },
) as unknown as CustomizationPatch;

test('clocked time as rows of any list, in the figures worked out by hand', async (t) => {
  const c = await clocksWorld('time-sources', releaseOf(design()));
  const { w } = c;
  const gateway = w.world.runtime.queryGateway;
  const read = (
    list: keyof typeof LISTS,
    label: string,
    who = w.ana,
    company: string = COMPANY,
  ) =>
    w.run(who.actor, (view) =>
      readSourceView(gateway, view, LISTS[list], label, company),
    );
  const said = (
    { rows }: Awaited<ReturnType<typeof read>>,
    ...columns: string[]
  ) => rows.map(({ text }) => columns.map((column) => text[column] ?? ''));

  const job = await w.record(JOB, 'Gearbox');
  const other = await w.record(JOB, 'Pump');
  const task = randomUUID();
  const made = await w.world.invoke(`${TASK}_create`, {
    recordId: task,
    legalEntityId: COMPANY,
    values: {
      [`${NS}:field.${TASK}_line_number`]: '1',
      [`${NS}:field.${TASK}_description`]: 'Strip it',
    },
    relations: { [TASK_PARENT]: job },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  // Ana: 08:00 to 10:15 on the task, 10:35 to 10:55 on the pump, day to 16:30.
  await w.clock(at(JUNE, '08:00'));
  await w.clockIn(w.ana, TASK, task);
  await w.clock(at(JUNE, '09:00'));
  await w.clockIn(w.ben, JOB, other);
  await w.clock(at(JUNE, '10:15'));
  await c.stop(w.ana, false);
  await w.clock(at(JUNE, '10:35'));
  await w.clockIn(w.ana, JOB, other);
  await w.clock(at(JUNE, '10:55'));
  await c.stop(w.ana, false);
  await w.clock(at(JUNE, '16:30'));
  await c.stop(w.ana, true);

  await t.test(
    'each time is a row, newest first, with its record',
    async () => {
      const all = await read('entries', 'Everybody');
      assert.deepEqual(
        said(all, TIME.title, TIME.person, TIME.hours, TIME.state),
        [
          ['Pump', 'Ana Ruiz', '0.33 h', 'Closed'],
          ['Pump', 'Ben Okafor', '', 'Still running'],
          ['Strip it', 'Ana Ruiz', '2.25 h', 'Closed'],
        ],
      );
      assert.deepEqual(
        all.rows.map(({ recordId }) => recordId),
        [other, other, task],
      );
      // What is still running is in no sum.
      assert.deepEqual(all.totals, [
        { fieldId: TIME.hours, sums: [{ in: 'h', value: '2.58' }] },
      ]);
      assert.equal(all.rows[2]!.values[TIME.from], '2031-06-03T14:00:00.000Z');
    },
  );

  await t.test(
    'a report over clocked time adds up the hours and says how far it goes back',
    async () => {
      const report = async (parameters: Record<string, string>) => {
        const page = await w.run(w.ana.actor, (view) =>
          gateway.invokeGrouped(view, {
            company: COMPANY,
            queryId: String((HOURS as { reportId?: unknown }).reportId).replace(
              ':report.custom_',
              ':query.custom_report_',
            ),
            parameters,
            pageSize: 50,
          }),
        );
        assert.equal(page.kind, 'source', JSON.stringify(page));
        assert.ok(page.kind === 'source');
        return {
          said: page.said.join(' '),
          rows: page.parts[0]!.rows.map(({ keys, cells }) => [
            keys[0],
            cells[0]![0]!.amounts.map(({ value }) => value).join(),
            cells[0]![0]!.unknown,
          ]),
        };
      };
      const june = await report({ from: JUNE, through: JUNE });
      assert.deepEqual(june.rows, [
        ['Pump', '0.33', 1],
        ['Strip it', '2.25', 0],
        [null, '2.58', 1],
      ]);
      assert.match(
        june.said,
        /goes back to \d{4}-\d{2}-\d{2}: nothing before that day is counted/u,
      );
      assert.deepEqual(
        (await report({ from: '2031-05-01', through: '2031-05-31' })).rows,
        [[null, '', 0]],
      );
    },
  );

  await t.test('“Mine” is the time of the person who looks', async () => {
    assert.deepEqual(said(await read('entries', 'Mine'), TIME.title), [
      ['Pump'],
      ['Strip it'],
    ]);
    const ben = await read('entries', 'Mine', w.ben);
    assert.deepEqual(said(ben, TIME.title, TIME.hours), [['Pump', '']]);
  });

  await t.test('a day is one row of one person with its sum', async () => {
    const days = await read('days', 'Everybody');
    // 8,100 and 1,200 seconds are 9,300: 2.58 hours, rounded once.
    assert.deepEqual(
      said(days, TIME.person, TIME.hours, TIME.entries, TIME.running).sort(),
      [
        ['Ana Ruiz', '2.58 h', '2', 'No'],
        ['Ben Okafor', '0 h', '1', 'Yes'],
      ],
    );
  });

  await t.test('a whole day says how much of it was on jobs', async () => {
    assert.deepEqual(
      said(
        await read('shifts', 'Mine'),
        TIME.day,
        TIME.hours,
        TIME.onJobs,
        TIME.onNoJob,
      ),
      [['Jun 3, 2031', '8.5 h', '2.58 h', '5.92 h']],
    );
    // Ben's day still runs: 09:00 to 16:30, all of it on the pump.
    assert.deepEqual(
      said(
        await read('shifts', 'Mine', w.ben),
        TIME.hours,
        TIME.onJobs,
        TIME.onNoJob,
        TIME.to,
      ),
      [['7.5 h', '7.5 h', '0 h', '']],
    );
  });

  await t.test('the hours of a record stand beside it, added up', async () => {
    const { records, listCoverage } = await w.run('manager', (view) =>
      gateway.invoke(
        view as never,
        {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${NS}:query.${JOB}_list`,
          arguments: {
            [`${NS}:parameter.${JOB}_list_legal_entity_scope`]: COMPANY,
            includeArchived: false,
            list: {
              cursor: null,
              matchMode: 'substring',
              pageSize: 25,
              relationLabels: [],
              schemaVersion: 'northstar.shared-list-query/v1',
              search: '',
              sort: [
                { fieldId: timeFigureId(JOB_ID), direction: 'descending' },
              ],
              engine: [timeFigureId(JOB_ID)],
              totals: [timeFigureId(JOB_ID)],
            },
          },
        } as never,
      ),
    );
    assert.deepEqual(
      records.map(({ recordId, values }) => [
        recordId,
        values[timeFigureId(JOB_ID)] ?? null,
      ]),
      [
        [other, '0.33'],
        [job, null],
      ],
    );
    assert.deepEqual(listCoverage!.totals, [
      { fieldId: timeFigureId(JOB_ID), sums: [{ in: 'h', value: '0.33' }] },
    ]);
  });

  await t.test('another company is told nothing of it', async () => {
    for (const list of ['entries', 'days', 'shifts'] as const) {
      const there = await read(list, 'Everybody', w.ana, w.companyB);
      assert.deepEqual([there.total, there.rows.length], [0, 0]);
    }
  });

  await t.test('without the right to the time on tasks', async () => {
    const without = async (work: () => Promise<void>) => {
      const permission = ENTRIES_PERMISSION(TASK);
      const { rows } = await w.admin.query<Record<string, unknown>>(
        'DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *',
        [permission],
      );
      assert.ok(rows.length);
      try {
        await work();
      } finally {
        await w.admin.query(
          'INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_recordset(NULL::platform.current_policy_permission_grants,$1)',
          [JSON.stringify(rows)],
        );
      }
    };
    await without(async () => {
      const all = await read('entries', 'Everybody');
      assert.deepEqual([all.total, all.partly], [2, true]);
      assert.deepEqual(all.totals[0]!.sums, [{ in: 'h', value: '0.33' }]);
      // A day's sum would be another figure, and so would "on jobs": neither is
      // shown at all, on nobody's day, so that no row tells what is missing.
      const kept = (sourceId: string) =>
        w.run(w.ana.actor, async (view) =>
          [
            ...(await gateway.previewSourceColumns(
              view as never,
              sourceId,
              COMPANY,
            ))!,
          ].sort(),
        );
      assert.deepEqual(await kept(TIME_SOURCES.days), [
        TIME.break,
        TIME.entries,
        TIME.from,
        TIME.hours,
        TIME.leftOut,
        TIME.running,
        TIME.to,
      ]);
      assert.deepEqual(await kept(TIME_SOURCES.shifts), [
        TIME.leftOut,
        TIME.onJobs,
        TIME.onNoJob,
      ]);
      assert.deepEqual(await kept(TIME_SOURCES.entries), []);
    });
  });

  await t.test(
    'time in another company is not said to be on no job',
    async () => {
      // He is clocked in at the other company inside his day here.
      const { rows } = await w.admin.query<{ entry_id: string }>(
        'SELECT entry_id FROM platform.time_entry_heads WHERE principal_id=$1 AND NOT is_day',
        [w.ben.principal],
      );
      const move = (company: string) =>
        w.admin.query(
          `BEGIN; SET LOCAL session_replication_role='replica';
           UPDATE platform.time_entry_heads SET company_id='${company}' WHERE entry_id='${rows[0]!.entry_id}';
           COMMIT`,
        );
      await move(w.companyB);
      try {
        const his = (await read('shifts', 'Everybody')).rows.find(
          ({ text }) => text[TIME.person] === 'Ben Okafor',
        )!;
        assert.deepEqual(
          [his.text[TIME.hours], his.text[TIME.onJobs], his.text[TIME.onNoJob]],
          ['7.5 h', null, null],
          'time that is not told was called time on no job',
        );
        assert.match(String(his.text[TIME.leftOut]), /not shown here/u);
      } finally {
        await move(COMPANY);
      }
    },
  );

  await t.test('it says how far back it goes', async () => {
    assert.equal((await read('entries', 'Everybody')).reaches?.days, 92);
  });

  await t.test('without one list, each in turn', async () => {
    const { asked } = await oneListAway({
      admin: w.admin,
      gateway,
      run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
      company: COMPANY,
    });
    assert.deepEqual(asked, [
      'northstar.time:source.clocked',
      'northstar.time:source.days',
      'northstar.time:source.shifts',
      timeFigureId(JOB_ID),
    ]);
  });

  await t.test(
    '10,000 entries cost no more statements than three',
    async () => {
      /** The quickest of three, and the fewest transactions: the application's
       * own workers look at the same database now and then. */
      const cost = async (work: () => Promise<unknown>) => {
        const commits = async () => {
          await new Promise((done) => setTimeout(done, 1_100));
          const { rows } = await w.admin.query<{ n: string }>(
            'SELECT xact_commit + xact_rollback AS n FROM pg_stat_database WHERE datname = current_database()',
          );
          return Number(rows[0]!.n);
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
      const template = async (day: boolean) =>
        (
          await w.admin.query<{ id: string }>(
            "SELECT entry_id AS id FROM platform.time_entry_heads WHERE is_day = $1 AND state = 'closed' LIMIT 1",
            [day],
          )
        ).rows[0]!.id;
      const [job, day] = [await template(false), await template(true)];
      const client = await w.admin.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query(
          `CREATE TEMP TABLE people ON COMMIT DROP AS SELECT n, gen_random_uuid() AS id FROM generate_series(0, 39) n;
         INSERT INTO platform.staff_accounts SELECT (jsonb_populate_record(a, jsonb_build_object('principal_id', p.id, 'display_name', 'Hand ' || p.n,
            'user_handle', '\\x' || md5(p.id::text) || md5(p.id::text)))).*
           FROM people p, platform.staff_accounts a WHERE a.principal_id = '${w.ana.principal}';
         CREATE TEMP TABLE more ON COMMIT DROP AS
           SELECT gen_random_uuid() AS id, p.id AS person, '${job}'::uuid AS of_entry, d.begins + make_interval(mins => 90 * (g.n / 3200)) AS began, interval '1 hour' AS long
             FROM generate_series(0, 9999) AS g(n) JOIN people p ON p.n = g.n % 40
            CROSS JOIN LATERAL (SELECT date_trunc('day', now()) - make_interval(days => 1 + (g.n / 40) % 80) + interval '14 hours' AS begins) d
           UNION ALL
           SELECT gen_random_uuid(), p.id, '${day}'::uuid, date_trunc('day', now()) - make_interval(days => 1 + g.n / 40) + interval '14 hours', interval '8 hours'
             FROM generate_series(0, 3199) AS g(n) JOIN people p ON p.n = g.n % 40`,
        );
        for (const table of ['time_entry_revisions', 'time_entry_heads'])
          await client.query(
            `INSERT INTO platform.${table} SELECT (jsonb_populate_record(t, jsonb_build_object('entry_id', m.id, 'principal_id', m.person, 'revision', 1,
              'started_at', m.began, 'ended_at', m.began + m.long, 'seconds', extract(epoch FROM m.long)::bigint, 'work_day', m.began::date))).*
             FROM more m JOIN platform.time_entry_heads h ON h.entry_id = m.of_entry
             JOIN platform.${table} t ON (t.entry_id, t.revision) = (h.entry_id, h.revision)`,
          );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const loaded = await cost(page);
      await w.admin.query(
        'ANALYZE platform.time_entry_heads; ANALYZE platform.time_entry_revisions',
      );
      const many = await cost(page);
      const days = await cost(() => read('days', 'Everybody'));
      const shifts = await cost(() => read('shifts', 'Everybody'));
      t.diagnostic(JSON.stringify({ few, loaded, many, days, shifts }));
      const all = await page();
      assert.equal(all.total, 10_003);
      assert.equal(all.totals[0]!.sums[0]!.value, '10002.58');
      assert.ok(many.transactions <= few.transactions + 2);
      for (const { ms } of [loaded, many, days, shifts])
        assert.ok(ms < 1_500, `${String(ms)} ms`);
    },
  );

  await t.test(
    'only what lies inside a day counts as on jobs, and a night stays one day',
    async () => {
      const put = async (
        isDay: boolean,
        from: string,
        to: string,
        rest?: readonly [from: string, to: string],
      ) => {
        const [begins, ends] = (rest ?? [from, from]).map(
          (moment) => Date.parse(moment) / 1000,
        ) as [number, number];
        const pause = ends - begins;
        const breaks = JSON.stringify([{ from: begins, to: ends }]);
        const client = await w.admin.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role='replica'");
          const entry = randomUUID();
          for (const table of ['time_entry_revisions', 'time_entry_heads'])
            await client.query(
              `INSERT INTO platform.${table} SELECT (jsonb_populate_record(t, jsonb_build_object('entry_id', $1::uuid, 'principal_id', $2::uuid,
                 'revision', 1, 'started_at', $3::timestamptz, 'ended_at', $4::timestamptz,
                 'seconds', extract(epoch FROM $4::timestamptz - $3::timestamptz)::bigint - $7::bigint, 'work_day', left($5, 10)::date)
                 || CASE WHEN $7::bigint > 0 THEN jsonb_build_object('break_seconds', $7::bigint, 'breaks', $8::jsonb) ELSE '{}' END)).*
               FROM (SELECT * FROM platform.time_entry_heads h WHERE h.is_day = $6 AND h.state = 'closed' AND h.principal_id = $2 LIMIT 1) h
               JOIN platform.${table} t ON (t.entry_id, t.revision) = (h.entry_id, h.revision)`,
              [entry, w.ana.principal, from, to, from, isDay, pause, breaks],
            );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      const [monday, tuesday, night, after] = [
        '2031-05-12',
        '2031-05-13',
        '2031-05-14',
        '2031-05-15',
      ];
      await put(true, at(monday, '08:00'), at(monday, '16:30'));
      await put(false, at(monday, '08:15'), at(monday, '10:15'));
      await put(false, at(monday, '11:00'), at(monday, '14:30'));
      // A quarter of an hour of the first and half an hour of the second.
      await put(true, at(tuesday, '08:00'), at(tuesday, '16:30'));
      await put(false, at(tuesday, '07:00'), at(tuesday, '08:15'));
      await put(false, at(tuesday, '16:00'), at(tuesday, '18:00'));
      await put(true, at(night, '22:00'), at(after, '06:00'));
      await put(false, at(night, '23:30'), at(after, '01:00'));
      // Two jobs at one time, and a break on either while the other ran: all
      // five hours are on jobs. A break on both at once is on none.
      const [second, first, both] = ['2031-05-19', '2031-05-20', '2031-05-21'];
      const paused = (day: string) =>
        [at(day, '10:00'), at(day, '11:00')] as const;
      for (const day of [second, first, both]) {
        await put(true, at(day, '08:00'), at(day, '13:15'));
        await put(
          false,
          at(day, '08:00'),
          at(day, '12:00'),
          day === second ? undefined : paused(day),
        );
        await put(
          false,
          at(day, '09:00'),
          at(day, '13:00'),
          day === first ? undefined : paused(day),
        );
      }
      const mine = said(
        await read('shifts', 'Mine'),
        TIME.hours,
        TIME.onJobs,
        TIME.onNoJob,
      );
      assert.equal(
        mine.filter((row) => row.join() === '5.25 h,5 h,0.25 h').length,
        2,
        JSON.stringify(mine),
      );
      for (const figures of [
        ['5.25 h', '4 h', '1.25 h'],
        ['8.5 h', '5.5 h', '3 h'],
        ['8.5 h', '0.75 h', '7.75 h'],
        ['8 h', '1.5 h', '6.5 h'],
      ])
        assert.ok(
          mine.some((row) => row.join() === figures.join()),
          `${figures.join(', ')} is not among ${JSON.stringify(mine)}`,
        );
    },
  );
});
