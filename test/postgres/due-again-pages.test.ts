// postgres-suite: postgres-408 (estimate 175 s)
/**
 * SERVICE-DUE-1 on the pages, over HTTP: the Due page and its choices, the
 * Due part of a record, the note beside a booking, and how long the page
 * takes over ten thousand records.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  DUE,
  engineDue,
  DUE_NS,
  HIRE,
  dueBookingChain,
  dueRelease,
  dueView,
  DUE_LIST,
  withDueList,
} from '../helpers/due-fixture.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { plusDays, withDueWorld } from '../helpers/due-world.js';

const RECORDS = 10_000;

test('what is due again on the pages', { timeout: 900_000 }, async (t) => {
  await withDueWorld(
    'due-pages',
    async (w) => {
      const { today } = w;
      const page = async (path: string, status = 200) => {
        const response = await fetch(w.app.baseUrl + path, {
          headers: { cookie: 'northstar-demo-actor=manager' },
        });
        const html = await response.text();
        assert.equal(response.status, status, html.slice(0, 600));
        return html;
      };
      const recordPage = (type: string, id: string) =>
        page(
          `/?surface=${DUE_NS}:surface.custom_${type}_detail&record=${id}&${DUE_NS}:parameter.custom_${type}_get_legal_entity_scope=${w.company}`,
        );
      const text = (html: string) =>
        html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');

      const press = await w.add('machine', { name: 'Press' });
      const mill = await w.add('machine', { name: 'Mill' });
      const plan = await w.add(
        'plan',
        {
          name: 'Grease',
          every_hours: '50',
          last_done: plusDays(today, -30),
          last_hours: '100',
        },
        { machine: press.recordId },
      );
      await w.add(
        'reading',
        { read_on: plusDays(today, -1), hours: '172.5' },
        { machine: press.recordId },
      );
      // Due in 28 to 31 days less 20: before a booking that ends in 25.
      const monthly = await w.add(
        'plan',
        { name: 'Belts', months: '1', last_done: plusDays(today, -10) },
        { machine: mill.recordId },
      );

      /** One view of the list of what is due, with the count on each tab. */
      const due = async (label: string, more = '') => {
        const html = await page(
          `/?surface=${DUE_LIST}&view=${dueView(label)}&${DUE_NS}:parameter.custom_plan_list_legal_entity_scope=${w.company}${more}`,
        );
        const count = (of: string) =>
          Number(
            new RegExp(
              `data-view-id="${dueView(of)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`,
              'u',
            ).exec(html)?.[1],
          );
        return { html, text: text(html), count };
      };
      await t.test(
        'the list of what is due, its place and its views',
        async () => {
          const home = await page('/');
          assert.ok(home.includes(DUE_LIST), 'it is not in the menu');
          const all = await due('Everything');
          // Overdue 1, due soon 0, not known 2, not due yet 1.
          assert.deepEqual(
            ['Overdue', 'Due soon', 'Due now', 'Everything'].map(all.count),
            [1, 0, 3, 4],
          );
          // 172.5 - 100 = 72.5 used of 50: 22.5 over, due at 150.
          assert.match(
            all.text,
            /Grease Service Press Overdue .*150 Hours -22\.5 Hours/u,
          );
          assert.match(all.html, new RegExp(`record=${plan.recordId}`, 'u'));
          const now = await due('Due now');
          assert.match(now.text, /Grease/u);
          assert.doesNotMatch(now.text, /Belts/u);
          assert.match(now.text, /No day it was last done/u);
          // What is not a view of it is not opened as one.
          const nonsense = await due('nonsense');
          assert.doesNotMatch(nonsense.html, /data-view-id="[^"]*nonsense/u);
        },
      );

      await t.test('the record and what it is about', async () => {
        for (const html of [
          await recordPage('plan', plan.recordId),
          await recordPage('machine', press.recordId),
        ]) {
          assert.match(html, /data-known="northstar\.service:source\.due"/u);
          assert.match(text(html), /22\.5 over/u);
        }
        assert.doesNotMatch(
          text(await recordPage('machine', mill.recordId)),
          /Grease/u,
        );
        // A type nothing is due on says nothing.
        const job = await w.add('job', {});
        assert.doesNotMatch(
          await recordPage('job', job.recordId),
          /northstar\.service:source\.due/u,
        );
      });

      const hires: string[] = [];
      await t.test('beside a booking: due before it ends', async () => {
        const book = async (unit: string, from: number, to: number) => {
          const hire = await w.add('hire', {});
          const result = await w.world.invoke('custom_hire_machine_hold', {
            recordId: hire.recordId,
            expectedRevision: hire.revision,
            arguments: {
              resourceId: unit,
              quantity: '1',
              interval: {
                kind: 'time',
                start: `${plusDays(today, from)}T08:00`,
                end: `${plusDays(today, to)}T17:00`,
              },
            },
          });
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          hires.push(hire.recordId);
          return recordPage('hire', hire.recordId);
        };
        const { dueOn } = (
          await w.list({ record: { entityId: DUE.plan, id: monthly.recordId } })
        ).rows[0]!;
        const daysTo = (Date.parse(dueOn!) - Date.parse(today)) / 86_400_000;
        const note = /service:source\.before_booking_ends/u;
        // It ends the day before the belts are due: nothing is said.
        assert.doesNotMatch(await book(mill.recordId, 2, daysTo - 1), note);
        // It ends on the day itself.
        const late = await book(mill.recordId, daysTo, daysTo);
        assert.match(late, note);
        assert.match(
          text(late),
          new RegExp(`Mill is booked until ${dueOn!}\\. .*Belts`, 'u'),
        );
        // Its hours are not known, its months end inside the booking.
        const lathe = await w.add('machine', { name: 'Lathe' });
        const both = await w.add(
          'plan',
          {
            name: 'Chain',
            months: '1',
            every_hours: '250',
            last_done: plusDays(today, -10),
          },
          { machine: lathe.recordId },
        );
        assert.equal(
          (await w.list({ record: { entityId: DUE.plan, id: both.recordId } }))
            .rows[0]!.status,
          'unknown',
        );
        const chain = await book(lathe.recordId, 1, daysTo + 5);
        assert.match(chain, note, 'a day inside the booking was left out');
        assert.match(text(chain), new RegExp(`Chain .*${dueOn!}`, 'u'));
        // Overdue is said whatever the booking's end.
        assert.match(text(await book(press.recordId, 1, 1)), /22\.5 over/u);
        assert.equal(HIRE, `${DUE_NS}:entity.custom_hire`);
      });

      await t.test('due on the thing itself, said as numbers', async () => {
        const saw = await w.add('machine', { name: 'Saw' });
        await w.add(
          'reading',
          { read_on: plusDays(today, -2), hours: '500' },
          { machine: saw.recordId },
        );
        const row = async () =>
          (
            await w.list({
              record: { entityId: DUE.machine, id: saw.recordId },
            })
          ).rows[0]!;
        assert.equal((await row()).status, 'unknown');
        let job = await w.add(
          'job',
          { done_on: plusDays(today, -360), hours: '10' },
          { machine: saw.recordId },
        );
        job = await w.press('custom_job_action_start', job);
        await w.press('custom_job_action_finish', job);
        // 365 - 360 = 5 days, within 30. 500 - 10 = 490 of 500.5: 10.5 left.
        const done = await row();
        assert.deepEqual(
          [done.status, done.daysLeft, done.use?.used, done.use?.left],
          ['soon', 5, '490', '10.5'],
        );
      });

      await t.test('what is not counted is said on the page', async () => {
        const drill = await w.add('machine', { name: 'Drill' });
        const p = await w.add(
          'plan',
          { months: '0', last_done: plusDays(today, -9) },
          { machine: drill.recordId },
        );
        let job = await w.add('job', { name: 'May' }, { plan: p.recordId });
        job = await w.press('custom_job_action_start', job);
        await w.press('custom_job_action_finish', job);
        const html = text(await recordPage('plan', p.recordId));
        assert.match(html, /“May” is finished but not counted: it has no day/u);
        assert.match(html, /“Months” is 0: nothing can be due again after/u);
      });

      await t.test('without one list, each in turn, no other day', async () => {
        const { asked } = await oneListAway({
          admin: w.admin,
          gateway: w.app.runtime.queryGateway,
          run: (work) =>
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => work(view as never),
            ),
          company: w.company,
        });
        assert.deepEqual(asked, ['northstar.due:source.due']);
      });

      await t.test('ten thousand records in under a second', async () => {
        // Copies of three stored rows, made by the test's own database login.
        const { table, column } = await w.tables();
        const copy = async (
          entity: string,
          from: string,
          set: string,
          series: string,
        ) => {
          const name = table(entity);
          const { rows } = await w.admin.query<{ list: string }>(
            `SELECT string_agg(quote_ident(attname), ',') AS list FROM pg_attribute
              WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`,
            [name],
          );
          const { list } = rows[0]!;
          await w.admin.query(
            `INSERT INTO ${name}(${list}) SELECT ${list
              .split(',')
              .map((c) => `(p).${c}`)
              .join(',')}
               FROM (SELECT jsonb_populate_record(x, ${set}) AS p FROM ${name} x, ${series} WHERE x.record_id = '${from}') made`,
          );
        };
        const uuid = (kind: string, n: string) =>
          `md5('${kind}' || (${n})::text)::uuid`;
        const reading = await w.add(
          'reading',
          { read_on: plusDays(today, -60), hours: '0' },
          { machine: mill.recordId },
        );
        const each = `generate_series(1, ${String(RECORDS)}) n`;
        await copy(
          DUE.machine,
          mill.recordId,
          `jsonb_build_object('record_id', ${uuid('m', 'n')})`,
          each,
        );
        await copy(
          DUE.plan,
          plan.recordId,
          `jsonb_build_object('record_id', ${uuid('p', 'n')}, '${column(DUE.plan, DUE.relation('plan_machine'))}', ${uuid('m', 'n')},
             '${column(DUE.plan, DUE.field('plan_last_hours'))}', 0, '${column(DUE.plan, DUE.field('plan_every_hours'))}', 100)`,
          each,
        );
        // Three readings a machine: 0, then n mod 60, then n mod 120.
        await copy(
          DUE.reading,
          reading.recordId,
          `jsonb_build_object('record_id', ${uuid('r', "n || '-' || k")}, '${column(DUE.reading, DUE.relation('reading_machine'))}', ${uuid('m', 'n')},
             '${column(DUE.reading, DUE.field('reading_read_on'))}', DATE '${today}' - (4 - k),
             '${column(DUE.reading, DUE.field('reading_hours'))}', CASE k WHEN 1 THEN 0 WHEN 2 THEN n % 60 ELSE n % 120 END)`,
          `${each}, generate_series(1, 3) k`,
        );
        // By hand: of 10,000 with n mod 120 used of 100, 25 ahead of time.
        const used = Array.from({ length: RECORDS }, (_, i) => (i + 1) % 120);
        const want = {
          overdue: used.filter((u) => u > 100).length + 1,
          soon: used.filter((u) => u >= 75 && u <= 100).length + 1,
          later: used.filter((u) => u < 75).length + 1,
          // The machine's own rule: nobody said when any was last checked. And
          // Lathe and Drill, with a plan line each that cannot be told.
          unknown: RECORDS + 6,
        };
        const timed = async (label: string) => {
          const times: number[] = [];
          for (let k = 0; k < 5; k += 1) {
            const from = performance.now();
            const all = await due('Everything');
            times.push(performance.now() - from);
            assert.deepEqual(
              {
                overdue: all.count('Overdue'),
                soon: all.count('Due soon'),
                unknown:
                  all.count('Due now') -
                  all.count('Overdue') -
                  all.count('Due soon'),
                later: all.count('Everything') - all.count('Due now'),
              },
              want,
            );
            assert.match(all.text, /Page 1 of \d+/u);
          }
          t.diagnostic(
            `${label}: ${times.map((ms) => Math.round(ms)).join(', ')} ms`,
          );
          return Math.max(...times);
        };
        const fresh = await timed('10,000 records, just loaded');
        for (const id of [DUE.machine, DUE.plan, DUE.reading])
          await w.admin.query(`ANALYZE ${table(id)}`);
        const settled = await timed('10,000 records, analysed');
        assert.ok(
          Math.max(fresh, settled) < 1000,
          `the list of what is due took ${String(Math.round(Math.max(fresh, settled)))} ms`,
        );
      });

      await t.test('a booking says when an answer is withheld', async () => {
        const { rowCount } = await w.admin.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at = transaction_timestamp()
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id, r.environment_id, r.role_id) = (g.tenant_id, g.environment_id, g.role_id)
              AND g.permission_id = '${DUE_NS}:permission.custom_plan_read'`,
        );
        assert.ok(rowCount);
        const html = await recordPage('hire', hires.at(-1)!);
        assert.match(
          html,
          /service:source\.before_booking_ends/u,
          'nothing was said',
        );
        assert.match(text(html), /you may not open every list/u);
      });
    },
    dueRelease(withDueList(dueBookingChain())),
  );
});

test(
  'a booked thing whose meter sits on another record',
  { timeout: 600_000 },
  async () => {
    await withDueWorld(
      'due-elsewhere',
      async (w) => {
        const { today } = w;
        const engine = await w.add('engine', {});
        const truck = await w.add(
          'machine',
          { name: 'Truck' },
          { engine: engine.recordId },
        );
        const overhaul = async (day: number, hours: string) => {
          const made = await w.add(
            'overhaul',
            { done_on: plusDays(today, day), engine_hours: hours },
            { engine: engine.recordId, machine: truck.recordId },
          );
          return made;
        };
        await w.press(
          'custom_overhaul_action_finish',
          await overhaul(-90, '100'),
        );
        // Read since, not finished: 400 - 100 = 300 of 250.
        await overhaul(-2, '400');
        const hire = await w.add('hire', {});
        const held = await w.world.invoke('custom_hire_machine_hold', {
          recordId: hire.recordId,
          expectedRevision: hire.revision,
          arguments: {
            resourceId: truck.recordId,
            quantity: '1',
            interval: {
              kind: 'time',
              start: `${plusDays(today, 20)}T08:00`,
              end: `${plusDays(today, 22)}T17:00`,
            },
          },
        });
        assert.equal(held.outcome, 'succeeded', JSON.stringify(held));
        const page = async (type: string, id: string) => {
          const response = await fetch(
            `${w.app.baseUrl}/?surface=${DUE_NS}:surface.custom_${type}_detail&record=${id}&${DUE_NS}:parameter.custom_${type}_get_legal_entity_scope=${w.company}`,
            { headers: { cookie: 'northstar-demo-actor=manager' } },
          );
          assert.equal(response.status, 200);
          return (await response.text())
            .replace(/<(?!section)[^>]+>/gu, ' ')
            .replace(/\s+/gu, ' ');
        };
        assert.match(
          await page('machine', truck.recordId),
          /at 350 Hours, 50 over/u,
        );
        assert.match(
          await page('hire', hire.recordId),
          /reminders:source\.before_booking_ends.*Truck is booked until .*at 350 Hours, 50 over/u,
          'the booking says nothing of what is overdue',
        );

        // An Overhaul has no field for a new meter, so none is offered.
        const worn = await w.add('engine', {});
        const lorry = await w.add(
          'machine',
          { name: 'Lorry' },
          { engine: worn.recordId },
        );
        const measured = (day: number, hours: string, reason?: string) =>
          w.add(
            'overhaul',
            {
              name: `Overhaul at ${hours}`,
              done_on: plusDays(today, day),
              engine_hours: hours,
              ...(reason && { reason }),
            },
            { engine: worn.recordId, machine: lorry.recordId },
          );
        await measured(-90, '500');
        const low = await w.press(
          'custom_overhaul_action_finish',
          await measured(-80, '3', 'x'),
        );
        const { table, column } = await w.tables();
        const type = `${DUE_NS}:entity.custom_overhaul`;
        await w.admin.query(
          `UPDATE ${table(type)} SET "${column(type, DUE.field('overhaul_reason'))}" = NULL WHERE record_id = $1`,
          [low.recordId],
        );
        const unsaid = await page('machine', lorry.recordId);
        assert.match(
          unsaid,
          /The reading of “Overhaul at 3” on \S+ is lower than the one before it and does not say why, .* Say there why it is lower, or correct the wrong reading\./u,
        );
        assert.doesNotMatch(unsaid, /meter is new/u);

        // Another one goes out, then the overdue one in its place: the note is
        // about the one that is out now, not the one that came back.
        const sound = await w.add('engine', {});
        const van = await w.add(
          'machine',
          { name: 'Van' },
          { engine: sound.recordId },
        );
        await w.press(
          'custom_overhaul_action_finish',
          await w.add(
            'overhaul',
            { done_on: plusDays(today, -5), engine_hours: '10' },
            {
              engine: sound.recordId,
              machine: van.recordId,
            },
          ),
        );
        const visit = await w.add('hire', {});
        const step = async (verb: string, args: Record<string, unknown>) => {
          const { revision } = await w.world.read(
            'custom_hire',
            visit.recordId,
          );
          const done = await w.world.invoke(`custom_hire_machine_${verb}`, {
            recordId: visit.recordId,
            expectedRevision: revision,
            arguments: args as never,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          const { bookingId, revision: bookingRevision } =
            done.capabilityResult as unknown as {
              bookingId: string;
              revision: number;
            };
          return { bookingId, bookingRevision };
        };
        let booking = await step('hold', {
          resourceId: van.recordId,
          quantity: '1',
          interval: {
            kind: 'now',
            end: `${plusDays(today, 7)}T17:00`,
          },
        });
        booking = await step('confirm', booking);
        booking = await step('start', { ...booking, reason: null });
        assert.doesNotMatch(
          await page('hire', visit.recordId),
          /service:source\.before_booking_ends/u,
        );
        booking = await step('exchange', {
          ...booking,
          replacementResourceId: truck.recordId,
          reason: null,
        });
        assert.match(
          await page('hire', visit.recordId),
          /reminders:source\.before_booking_ends.*Truck is booked until .*at 350 Hours, 50 over/u,
          'the note is not about the one that is out now',
        );
        await step('exchange', {
          ...booking,
          replacementResourceId: van.recordId,
          reason: null,
        });
        assert.doesNotMatch(
          await page('hire', visit.recordId),
          /service:source\.before_booking_ends/u,
          'the note is still about the one that came back',
        );
      },
      dueRelease(dueBookingChain(engineDue(), true)),
    );
  },
);
