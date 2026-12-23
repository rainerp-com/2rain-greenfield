// postgres-suite: postgres-255 (estimate 150 s)
/**
 * EARLY-OUT-1, review round 1, on PostgreSQL. Time that is billed keeps its
 * prices however often the start moves: the agreed start edited twice, or put
 * back, under a rule that charges from it and under a rule older than the
 * choice; a hand-over corrected twice under a rule that charges from it. And
 * before the yes at Hold and Hand over the page says what early time costs.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  controls,
  databaseSize,
  DAY,
  FOUR,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const ONE = { units: ['day'], prices: ['100'], schedule: 'days28' } as const;
const TYPES = [
  {
    ...ONE,
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    rule: 'From agreed',
    earlyStart: 'agreedStart',
  },
  {
    ...ONE,
    local: 'custom_out_hires',
    label: 'Out hires',
    tools: 'Machines',
    rule: 'From hand over',
    earlyStart: 'handOver',
  },
  {
    ...ONE,
    local: 'custom_old_hires',
    label: 'Old hires',
    tools: 'Lifts',
    rule: 'As before',
  },
  {
    ...FOUR,
    local: 'custom_month_hires',
    label: 'Month hires',
    tools: 'Pumps',
    rule: 'Month by month',
    schedule: 'end',
    eachPeriod: true,
  },
  {
    ...ONE,
    local: 'custom_list_hires',
    label: 'List hires',
    tools: 'Vans',
    rule: 'From May',
  },
] as const;
const [AGREED, OUT, OLD, MONTHS, LIST] = TYPES;
const START = '2026-05-04T09:00';
const TEN_MINUTES = 10 * 60_000;

test(
  'EARLY-OUT-1: a start that moves again and again never prices billed time anew',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires('early-out-moves', TYPES, false, async (world) => {
      const { pool, hire, review } = world;
      type Hire = Awaited<ReturnType<typeof hire>>;
      const cents = async (on: Hire) =>
        (await on.lines()).map((line) => Number(line.cents));
      const publish = async (
        type: (typeof TYPES)[number],
        on: Hire,
        factor: number,
      ) => {
        const shown = await review(
          on,
          type.prices.map((price) => String(Number(price) * factor)),
          undefined,
          // This one's prices apply only from the day its hires start.
          type === LIST ? '2026-05-04' : '2026-01-01',
        );
        const done = await on.post(controls(shown.html, 'confirmationGrant'));
        assert.equal(done.status, 303, words(done.html));
      };
      const nothingMore = async (on: Hire, before: number[], when: string) => {
        assert.match(
          words(await on.get()),
          /Not yet billed CAD 0\.00/u,
          `the page asks for billed time again, ${when}`,
        );
        assert.match(
          await on.generate(),
          /Nothing new to charge\./u,
          `billed time was charged again, ${when}`,
        );
        assert.deepEqual(await cents(on), before);
      };
      const holders: Hire[] = [];
      for (const type of TYPES) {
        const on = await hire(type, START, 2);
        await publish(type, on, 1);
        holders.push(on);
      }

      // Two bills of 28 days, the start moved between them.
      const twice = async (type: typeof AGREED | typeof OUT) => {
        const on = await hire(type, START, 60);
        const early = type === OUT ? -HOUR : 0;
        await on.out(56 * DAY - 5 * HOUR, 60, early);
        await on.generate();
        await on.issue();
        if (type === OUT) await on.correct({ start: -TEN_MINUTES });
        else await on.startAt('2026-05-04T08:00');
        await on.generate();
        await on.issue();
        assert.deepEqual(await cents(on), [280000, 280000], type.rule);
        return on;
      };
      const edited = await twice(AGREED);
      const corrected = await twice(OUT);
      const once = async (
        type: typeof OLD | typeof MONTHS | typeof LIST,
        bill: number,
      ) => {
        const on = await hire(type, START, 60);
        await on.out(21 * DAY - 5 * HOUR, 60);
        await on.generate();
        await on.issue();
        assert.deepEqual(await cents(on), [bill], type.rule);
        return on;
      };
      const old = await once(OLD, 210000);
      const months = await once(MONTHS, 100000);
      const listed = await once(LIST, 210000);
      for (const [k, type] of TYPES.entries())
        await publish(type, holders[k]!, 1.2);

      await t.test(
        'the agreed start edited a second time, then put back: nothing more',
        async () => {
          for (const civil of ['2026-05-04T07:00', START]) {
            await edited.startAt(civil);
            await nothingMore(edited, [280000, 280000], `start ${civil}`);
          }
        },
      );
      await t.test(
        'the hand-over corrected a second time, then put back: nothing more',
        async () => {
          for (const start of [-TEN_MINUTES, 2 * TEN_MINUTES]) {
            await corrected.correct({ start });
            await nothingMore(corrected, [280000, 280000], String(start));
          }
        },
      );
      await t.test(
        'a rule older than the choice, one price or month by month, the agreed start corrected by an hour: nothing more',
        async () => {
          for (const [on, bill] of [
            [old, 210000],
            [months, 100000],
          ] as const) {
            await on.startAt('2026-05-04T08:00');
            await nothingMore(on, [bill], 'start 08:00');
          }
        },
      );
      await t.test(
        'a price list that applies only from the old start, the start moved ten days earlier: nothing more, and no refusal',
        async () => {
          await listed.startAt('2026-04-24T09:00');
          await nothingMore(listed, [210000], 'start 24 April');
        },
      );
      await t.test(
        'a line names its start only once the start has moved',
        async () => {
          const { rows } = await pool.query<{ at: string | null }>(
            `SELECT l.fence->>'agreedAt' AS at FROM platform.billing_charge_lines l
               JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
              WHERE s.service_record=$1 ORDER BY l.period_start, l.line_id`,
            [edited.recordId],
          );
          assert.deepEqual(
            rows.map(({ at }) => at),
            [null, '2026-05-04T14:00:00.000Z'],
          );
        },
      );

      /** What the page says before the yes; the yes itself stays offered. */
      const asked = async (
        type: (typeof TYPES)[number],
        on: Hire,
        verb: 'hold' | 'start',
        inputs: Record<string, string>,
      ) => {
        const name = `${type.local}_${type.tools.toLowerCase()}_${verb}`;
        const launch = { compositionAction: `northstar.app:action.${name}` };
        const task = await on.post(launch);
        const taskToken = /name="taskToken" value="([^"]+)"/u.exec(
          task.html,
        )?.[1];
        assert.ok(taskToken, words(task.html).slice(-900));
        const shown = await on.post({
          ...launch,
          taskToken,
          taskStage: 'prepare',
          ...Object.fromEntries(
            Object.entries(inputs).map(([key, value]) => [
              key === 'bookingWhen'
                ? key
                : `northstar.app:input.${name}_${key}`,
              value,
            ]),
          ),
        });
        assert.match(
          shown.html,
          /name="taskStage" value="confirm"/u,
          words(shown.html).slice(-1500),
        );
        return (
          /<div role="status" data-task-early-charge><p>([^<]*)<\/p>/u.exec(
            shown.html,
          )?.[1] ?? null
        );
      };
      const FREE =
        'The contract starts at 09:00. It is charged from then: the time before is not charged.';
      const CHARGED =
        'The contract starts at 09:00. This time is charged from 08:00.';
      for (const [type, early, name] of [
        [AGREED, FREE, 'charged from the agreed start'],
        [OUT, CHARGED, 'charged from the hand-over'],
        [OLD, null, 'without the choice'],
      ] as const)
        await t.test(
          `Hold and Hand over an hour early, ${name}: said before the yes, and nothing when it is on time`,
          async () => {
            const held = await hire(type, START, 5);
            const resource = await held.unit();
            const booked = await hire(type, START, 5);
            await booked.book(5, -HOUR);
            for (const [at, said] of [
              ['2026-05-04T08:00', early],
              [START, null],
            ] as const) {
              assert.equal(
                await asked(type, held, 'hold', {
                  resource,
                  'when:start': at,
                  'when:end': '2026-05-09T09:00',
                }),
                said,
                `Hold from ${at}`,
              );
              assert.equal(
                await asked(type, booked, 'start', {
                  bookingWhen: at,
                  reason: 'Entered later',
                }),
                said,
                `Hand over at ${at}`,
              );
            }
          },
        );
      t.diagnostic(await databaseSize(pool));
    });
  },
);
