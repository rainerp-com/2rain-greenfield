// postgres-suite: postgres-930 (estimate 150 s)
/**
 * ASKED-SHORT-1 on PostgreSQL: fourteen times a dance school had no room on a
 * Tuesday evening in May, 1,120.00 not earned. Nothing of a refused booking
 * stays but the ask; the same ask counts once; pressing often fills nothing; and
 * whatever happens to the keeping, a booking goes on as ever.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ASKED_BY,
  ASKED_SHORT as A,
  ASKED_SHORT_SOURCE,
} from '../../packages/canonical-model/src/asked-short-source.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ASKED_LIST,
  EVENING,
  GROUP,
  HOLD,
  KEEP,
  keepAsks,
  ROOM,
  SCHOOL_STEPS,
} from '../helpers/asked-short-world.js';
import { entity, N, withProofWorld, words } from '../helpers/proof-world.js';
import { readyList, readSourceView } from '../helpers/source-lists.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** The Tuesdays of May 2027. */
const TUESDAYS = ['04', '11', '18', '25'];
const TAKEN = /booking\.noLongerAvailable/u;

test('asked for and not to be had', { timeout: 900_000 }, (t) =>
  withProofWorld('asked-short', SCHOOL_STEPS, async (w) => {
    await w.clock('2027-04-01T09:00');
    const room = await w.create(ROOM, { name: 'Big room' });
    const groups: string[] = [];
    for (let k = 1; k <= 14; k += 1)
      groups.push(await w.create(GROUP, { name: `Group ${String(k)}` }));
    const evening = (name: string, group?: string, fee: string | null = '80') =>
      w.create(EVENING, { name, ...(fee && { fee }) }, group ? { group } : {});
    const hold = async (id: string, from: string, to: string, at = room) =>
      w.tried(
        HOLD,
        await w.onRecord(EVENING, id, {
          resourceId: at,
          quantity: '1',
          interval: { kind: 'time', start: from, end: to },
        }),
      );
    const tuesday = (id: string, day: string, hour = 19, at?: string) =>
      hold(
        id,
        `2027-05-${day}T${String(hour)}:00`,
        `2027-05-${day}T${String(hour + 2)}:00`,
        at,
      );
    const settled = () => w.app.runtime.askedShort.settled();
    const kept = async () => {
      await settled();
      const { rows } = await w.pool.query<{
        ask_id: string;
        times: number;
        short: string;
        worth: string | null;
        more: boolean;
      }>('SELECT * FROM platform.asked_short ORDER BY asked_at, ask_id');
      return rows;
    };
    const bookings = async () =>
      (
        await w.pool.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM platform.booking_history',
        )
      ).rows[0]!.n;
    const read = (label = 'All') =>
      w.app.runtime.entry.run(manager, (view) =>
        readSourceView(
          w.app.runtime.queryGateway,
          view,
          ASKED_LIST,
          label,
          COMPANY,
        ),
      );
    for (const day of TUESDAYS)
      assert.equal(
        await tuesday(await evening(`Our own class ${day}`), day),
        'succeeded',
      );
    const early = await evening('Too early', groups[0]);
    const refusedBefore = await tuesday(early, '04');

    await t.test('nothing is kept until the company chooses it', async () => {
      assert.match(refusedBefore, TAKEN);
      assert.deepEqual(await kept(), [], 'an ask was kept without the choice');
    });

    await w.ship([
      KEEP,
      { name: 'The list of it', draft: readyList(ASKED_SHORT_SOURCE) as never },
    ]);

    let first = '';
    await t.test('fourteen groups, four Tuesdays: 1,120.00', async () => {
      const before = await bookings();
      for (const [k, group] of groups.entries()) {
        const id = await evening(`Evening ${String(k + 1)}`, group);
        first ||= id;
        assert.match(await tuesday(id, TUESDAYS[k % 4]!), TAKEN);
      }
      assert.equal(
        (await kept()).length,
        14,
        'an ask of a refused press is lost',
      );
      // The press itself left nothing, and says what it said without this.
      assert.equal(await bookings(), before);
      assert.equal(await tuesday(first, '04'), refusedBefore);
      await settled();
      const { rows } = await read();
      assert.equal(rows.length, 14);
      const cents = rows.reduce(
        (sum, { values }) => sum + Math.round(Number(values[A.worth]) * 100),
        0,
      );
      assert.equal(cents, 1_120_00);
      const one = rows.find(({ recordId }) => recordId === first)!;
      assert.deepEqual(
        [
          A.what,
          A.day,
          A.from,
          A.until,
          A.short,
          A.forWhom,
          A.worth,
          A.title,
        ].map((id) => one.text[id]),
        [
          'Big room',
          'May 4, 2027',
          'May 4, 2027, 7:00 PM',
          'May 4, 2027, 9:00 PM',
          '1 each',
          'Group 1',
          '80.00 CAD',
          'Evening 1',
        ],
      );
      assert.equal(one.values[A.by], ASKED_BY.you);
    });

    await t.test('a person reads it on the page, with its sum', async () => {
      const url = new URL('/', w.app.baseUrl);
      url.searchParams.set('surface', ASKED_LIST);
      const parameter = `${ASKED_LIST.replace(':surface.', ':parameter.')}_legal_entity_scope`;
      url.searchParams.set(parameter, COMPANY);
      const page = words(await (await fetch(url, manager)).text());
      assert.match(page, /Asked for and not to be had/u);
      assert.match(page, /1,120\.00/u);
      assert.match(page, /Group 14/u);
    });

    await t.test('the same ask within a day counts once', async () => {
      for (let k = 0; k < 4; k += 1)
        assert.match(await tuesday(first, '04'), TAKEN);
      // Another evening of the same group, for the same hours: the same ask.
      const again = await evening('Evening 1 once more', groups[0]);
      assert.match(await tuesday(again, '04'), TAKEN);
      const rows = await kept();
      assert.equal(
        rows.length,
        14,
        'the same ask of one customer counted twice',
      );
      assert.equal(Math.max(...rows.map(({ times }) => times)), 7);
      // Another group, or other hours, is another ask.
      assert.match(await tuesday(again, '04', 20), TAKEN);
      assert.equal((await kept()).length, 15);
      // Nobody is named: then the record is what it goes by.
      for (const name of ['A walk-in', 'Another walk-in'])
        assert.match(await tuesday(await evening(name), '04'), TAKEN);
      assert.equal((await kept()).length, 17);
      // A day later it is asked again.
      await w.pool.query(
        "UPDATE platform.asked_short SET asked_at = asked_at - interval '25 hours'",
      );
      assert.match(await tuesday(first, '04'), TAKEN);
      assert.equal((await kept()).length, 18, 'an ask of the next day is lost');
    });

    await t.test('an ask without an amount says none, never 0.00', async () => {
      const id = await evening('No fee yet', groups[1], null);
      assert.match(await tuesday(id, '11', 18), TAKEN);
      assert.equal((await kept()).at(-1)!.worth, null);
    });

    await t.test(
      'one evening that tries two rooms and other hours is worth its fee once',
      async () => {
        const small = await w.create(ROOM, { name: 'Small room' });
        const attic = await w.create(ROOM, { name: 'Attic' });
        assert.equal(
          await tuesday(await evening('Ours, small'), '18', 19, small),
          'succeeded',
        );
        const id = await evening('Tries them all', groups[5], '95');
        for (const [hour, at] of [
          [19, room],
          [19, small],
          [20, room],
        ] as const)
          assert.match(await tuesday(id, '18', hour, at), TAKEN);
        await settled();
        const mine = async () =>
          (await read()).rows
            .filter(({ recordId }) => recordId === id)
            .toReversed();
        assert.deepEqual(
          (await mine()).map(({ values }) => values[A.worth] ?? null),
          ['95.00', null, null],
          'the fee of one evening was counted more than once',
        );
        assert.deepEqual(
          (await mine()).map(({ values }) => values[A.met]),
          ['false', 'false', 'false'],
        );
        await w.pool.query(
          "UPDATE platform.asked_short SET asked_at = asked_at - interval '25 hours' WHERE asking_id = $1",
          [id],
        );
        assert.match(await tuesday(id, '18', 19), TAKEN);
        await settled();
        assert.deepEqual(
          (await mine())
            .map(({ values }) => values[A.worth])
            .filter((worth) => worth !== null && worth !== undefined),
          ['95.00'],
          'asked again a day later, the fee was counted again',
        );
        // It takes the attic: for those hours it has a room, for later ones not.
        assert.equal(await tuesday(id, '18', 19, attic), 'succeeded');
        const met = (await mine()).map(({ values, text }) => [
          text[A.from]!.slice(-7),
          values[A.met],
        ]);
        assert.equal(met.length, 4);
        for (const [from, has] of met)
          assert.equal(has, String(from === '7:00 PM'), JSON.stringify(met));
      },
    );

    await t.test(
      'the page says it before the yes: that is an ask too',
      async () => {
        const id = await evening('Only looked', groups[2]);
        const url = w.urlOf(EVENING, id);
        const post = async (values: Record<string, string>) =>
          (
            await fetch(url, {
              method: 'POST',
              redirect: 'manual',
              headers: { ...manager.headers, origin: url.origin },
              body: new URLSearchParams({
                compositionAction: `${N}action.${HOLD}`,
                ...values,
              }),
            })
          ).text();
        const token = /name="taskToken" value="([^"]+)"/u.exec(
          await post({}),
        )![1]!;
        const before = (await kept()).length;
        const shown = words(
          await post({
            taskToken: token,
            taskStage: 'prepare',
            [`${N}input.${HOLD}_resource`]: room,
            [`${N}input.${HOLD}_when:start`]: '2027-05-18T18:00',
            [`${N}input.${HOLD}_when:end`]: '2027-05-18T20:00',
          }),
        );
        assert.match(shown, /confirming this one will be refused/u);
        const rows = await kept();
        assert.equal(
          rows.length,
          before + 1,
          'an ask that was only read is lost',
        );
        assert.deepEqual(
          [rows.at(-1)!.short, rows.at(-1)!.worth],
          ['1', '80.00'],
        );
      },
    );

    await t.test(
      'whatever keeps the asks from being kept, a booking goes on',
      async () => {
        const before = (await kept()).length;
        const locked = await w.pool.connect();
        try {
          await locked.query('BEGIN');
          await locked.query(
            'LOCK TABLE platform.asked_short IN ACCESS EXCLUSIVE MODE',
          );
          const began = performance.now();
          const id = await evening('While nothing can be written', groups[3]);
          const pressed = performance.now();
          assert.equal(await tuesday(id, '25'), refusedBefore);
          const took = performance.now() - pressed;
          assert.ok(
            took < 1_500,
            `the refusal waited ${took.toFixed(0)} ms for the ask`,
          );
          assert.equal(
            await hold(id, '2027-06-01T19:00', '2027-06-01T21:00'),
            'succeeded',
            'a booking waited for an ask',
          );
          await settled();
          assert.ok(performance.now() - began < 20_000);
        } finally {
          await locked.query('ROLLBACK');
          locked.release();
        }
        assert.equal((await kept()).length, before);
        // The next one is kept again.
        assert.match(await tuesday(first, '25'), TAKEN);
        assert.equal((await kept()).length, before + 1);
      },
    );

    await t.test('nobody fills the table by pressing often', async () => {
      const id = await evening('Presses and presses', groups[4]);
      for (let minute = 0; minute < 75; minute += 1) {
        const at = `2027-05-04T19:${String(minute % 60).padStart(2, '0')}`;
        const day = minute < 60 ? at : at.replace('05-04', '05-11');
        assert.match(await hold(id, day, day.replace('T19', 'T20')), TAKEN);
        if (minute % 20 === 19) await settled();
      }
      const { rows } = await (async () => {
        await settled();
        return w.pool.query<{ n: number; more: number }>(
          `SELECT count(*)::int AS n, count(*) FILTER (WHERE more)::int AS more
             FROM platform.asked_short WHERE asked_at > now() - interval '1 day'`,
        );
      })();
      assert.deepEqual(
        rows[0],
        { n: 60, more: 1 },
        'pressing often filled the table',
      );
      const last = (await read()).rows.find(({ text }) => text[A.note]);
      assert.match(
        last!.text[A.note]!,
        /more was asked for than is written down/u,
      );
    });

    await t.test(
      'the database keeps the choice closed, alone and in a set',
      async () => {
        const member = keepAsks(entity(EVENING));
        const plain = { ...member, of: undefined };
        const closed = async (one: object) =>
          (
            await w.pool.query<{ alone: boolean; inSet: boolean }>(
              `SELECT north_star_internal.staff_member_closed_part($1) AS alone,
                    north_star_internal.staff_part_waits(gen_random_uuid(), gen_random_uuid(), $2) AS "inSet"`,
              [one, { kind: 'changeSet', patches: [one] }],
            )
          ).rows[0];
        assert.deepEqual(await closed(member), { alone: true, inSet: true });
        assert.deepEqual(await closed(plain), { alone: false, inSet: false });
      },
    );

    await t.test(
      'no login reaches the table, and nothing in it goes',
      async () => {
        for (const role of [
          'north_star_runtime',
          'north_star_module_runtime',
        ]) {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(`SET LOCAL ROLE ${role}`);
            await assert.rejects(
              client.query('SELECT FROM platform.asked_short'),
              /permission denied/u,
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        }
        await assert.rejects(
          w.pool.query('DELETE FROM platform.asked_short'),
          /askedShort\.stays/u,
        );
      },
    );
  }),
);
