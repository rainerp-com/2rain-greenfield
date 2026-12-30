// postgres-suite: postgres-878 (estimate 60 s)
/**
 * OUTSIDE-1-A5: one press makes a record with several lists of lines, choices,
 * an address and dates with a time, on types that no line of the program names.
 * Whole or not at all; no line in two lists; once for one record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import {
  answer,
  crew,
  CREW,
  field,
  GAFFLE,
  gaffles,
  HELPERS,
  LENT,
  lent,
  link,
  MAKE,
  makeQuillon,
  N,
  QUIL,
  quillonHouse,
  sold,
  SOLD,
  THINGS,
  ZIB,
} from '../helpers/button-lists-design.js';
import {
  COMPANY,
  withTeaHouse,
  type TeaWorld,
} from '../helpers/record-copy-world.js';

/** What happens after each list a press reads. In place before the application
 * is, which keeps the way to ask it finds. */
let afterEachList: (() => Promise<void>) | undefined;
const prototype = pg.Client.prototype as unknown as {
  query: (...of: unknown[]) => unknown;
};
const asked = prototype.query;
prototype.query = function (this: unknown, ...of: unknown[]) {
  const [given] = of;
  const text =
    typeof given === 'string'
      ? given
      : (given as { readonly text?: string } | undefined)?.text;
  const then = afterEachList;
  return then && text?.includes(') AS place')
    ? (async () => {
        const answered: unknown = await asked.apply(this, of);
        await then();
        return answered;
      })()
    : asked.apply(this, of);
};

const local = MAKE.split(':operation.')[1]!;
const moment = (civil: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
});
const spot = {
  schemaVersion: 'northstar.address-value/v1',
  text: '7 Reed Lane, Marl',
  lines: ['7 Reed Lane'],
  city: 'Marl',
  country: 'CA',
  pin: { kind: 'user', latitude: '49.25', longitude: '-123.1' },
};
type Thing = readonly [
  what: string,
  count: string,
  use: string | null,
  more?: object,
];
type Values = Record<string, unknown>;

function house({ world, pool }: TeaWorld) {
  const make = async (
    of: string,
    values: Values,
    relations: Record<string, string> = {},
    company: string = COMPANY,
  ) => {
    const made = await world.invoke(`${of}_create`, {
      recordId: randomUUID(),
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [field(of, name), value]),
      ) as never,
      relations,
    });
    assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return made.readBack!;
  };
  const zibbet = async (
    things: readonly Thing[],
    {
      helpers = [],
      company = COMPANY,
      links = {},
      ...values
    }: {
      readonly helpers?: readonly string[];
      readonly company?: string;
      readonly links?: Record<string, string>;
      readonly [name: string]: unknown;
    } = {},
  ) => {
    const head = await make(ZIB, { name: 'Zib', ...values }, links, company);
    const lines: string[] = [];
    for (const [at, [what, count, use, more = {}]] of things.entries())
      lines.push(
        (
          await make(
            THINGS,
            {
              line_number: String(at + 1),
              what,
              count,
              ...(use && { use: answer(THINGS, 'use', use) }),
              ...more,
            },
            { [link(THINGS, 'parent')]: head.recordId },
            company,
          )
        ).recordId,
      );
    for (const [at, who] of helpers.entries())
      await make(
        HELPERS,
        { line_number: String(at + 1), who },
        { [link(HELPERS, 'parent')]: head.recordId },
        company,
      );
    return { ...head, lines };
  };
  const press = (
    head: { readonly recordId: string; readonly revision: number },
    options: Parameters<typeof world.invoke>[2] = {},
  ) =>
    world.invoke(
      local,
      { recordId: head.recordId, expectedRevision: head.revision },
      options,
    );
  /** What the press says it made from this one, and that still stands. */
  const quillons = async (from: string) =>
    (
      await pool.query<{ recordId: string }>(
        `SELECT target_record_id::text AS "recordId"
           FROM platform.docgen_raised_records WHERE source_record_id = $1`,
        [from],
      )
    ).rows;
  const linesOf = async (of: string, parent: string) =>
    (
      await world.list(`${N}query.${of}_list`, {
        parentScope: { recordId: parent, relationId: link(of, 'parent') },
      })
    )
      .map(({ values }) => values)
      .sort(
        (a, b) =>
          Number(a[field(of, 'line_number')]) -
          Number(b[field(of, 'line_number')]),
      );
  /** Every record of the made types, whoever and whatever made it. */
  const all = async () => {
    const plan = await world.list(`${N}query.${QUIL}_list`);
    let lines = 0;
    for (const { recordId } of plan)
      for (const of of [LENT, SOLD, CREW])
        lines += (await linesOf(of, recordId)).length;
    return { quillons: plan.length, lines };
  };
  return { zibbet, press, quillons, linesOf, all };
}

test(
  'OUTSIDE-1-A5: one press, one record, all its lists or nothing',
  { timeout: 600_000 },
  async (t) => {
    await withTeaHouse(
      'button-lists',
      async (w) => {
        const { zibbet, press, quillons, linesOf, all } = house(w);
        const { world } = w;
        const things: readonly Thing[] = [
          [
            'Ladder',
            '1',
            'lend',
            { needed: moment('2027-03-04T08:30:00.000') },
          ],
          ['Rope', '4', 'sell', { shade: answer(THINGS, 'shade', 'red') }],
          ['Tent', '2', 'lend'],
          ['Pegs', '10', 'sell', { shade: answer(THINGS, 'shade', 'blue') }],
        ];

        await t.test(
          'everything goes along, each to its own place',
          async () => {
            const from = await zibbet(things, {
              helpers: ['Ada', 'Bo'],
              name: 'First',
              pace: answer(ZIB, 'pace', 'slow'),
              spot,
              from: moment('2027-03-04T07:15:00.000'),
            });
            const done = await press(from);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.equal(
              done.capabilityResult ?? null,
              null,
              'nothing was left behind, so nothing is said',
            );
            const [made, ...others] = await quillons(from.recordId);
            assert.equal(others.length, 0);
            const { values } = await world.read(QUIL, made!.recordId);
            assert.equal(values[field(QUIL, 'name')], 'First');
            assert.equal(
              values[field(QUIL, 'speed')],
              answer(QUIL, 'speed', 'calm'),
              'Slow became Calm',
            );
            const { revision, ...site } = values[field(QUIL, 'site')] as Values;
            const source = await world.read(ZIB, from.recordId);
            const { revision: own, ...typed } = source.values[
              field(ZIB, 'spot')
            ] as Values;
            assert.deepEqual(site, typed, 'the address whole, with its pin');
            assert.equal(site.text, spot.text);
            assert.notEqual(revision, own, 'and with a revision of its own');
            assert.equal(
              (values[field(QUIL, 'begins')] as Values).civil,
              '2027-03-04T07:15:00.000',
            );
            assert.equal(
              (values[field(QUIL, 'begins')] as Values).instant,
              (source.values[field(ZIB, 'from')] as Values).instant,
            );
            const lent = await linesOf(LENT, made!.recordId);
            assert.deepEqual(
              lent.map((one) => [
                one[field(LENT, 'line_number')],
                one[field(LENT, 'what')],
                one[field(LENT, 'count')],
                (one[field(LENT, 'starts')] as Values | null)?.civil ?? null,
              ]),
              [
                ['1', 'Ladder', '1', '2027-03-04T08:30:00.000'],
                ['2', 'Tent', '2', null],
              ],
            );
            assert.deepEqual(
              (await linesOf(SOLD, made!.recordId)).map((one) => [
                one[field(SOLD, 'line_number')],
                one[field(SOLD, 'what')],
                one[field(SOLD, 'colour')],
              ]),
              [
                ['1', 'Rope', answer(SOLD, 'colour', 'rose')],
                ['2', 'Pegs', answer(SOLD, 'colour', 'navy')],
              ],
            );
            assert.deepEqual(
              (await linesOf(CREW, made!.recordId)).map(
                (one) => one[field(CREW, 'who')],
              ),
              ['Ada', 'Bo'],
            );
          },
        );

        await t.test('a line of no list stays behind and is said', async () => {
          const from = await zibbet([
            ['Ladder', '1', 'lend'],
            ['Bell', '1', 'look_at'],
            ['Jar', '1', null],
          ]);
          const done = await press(from);
          assert.match(
            JSON.stringify(done.capabilityResult),
            /2 lines were left behind: their answer is in none of the lists/u,
          );
          const [made] = await quillons(from.recordId);
          assert.equal((await linesOf(LENT, made!.recordId)).length, 1);
          assert.equal((await linesOf(SOLD, made!.recordId)).length, 0);
        });

        await t.test(
          'an error in the last list leaves no record and no line of the first',
          async () => {
            const before = await all();
            const from = await zibbet([
              ['Ladder', '1', 'lend'],
              ['Pegs', '11', 'sell'],
            ]);
            await assert.rejects(press(from), /No more than ten of one thing/u);
            assert.deepEqual(await all(), before, 'nothing at all was made');
            // Nor does it count as made: put right, it is made after all.
            const pegs = await world.read(THINGS, from.lines[1]!);
            const put = await world.invoke(`${THINGS}_update`, {
              recordId: pegs.recordId,
              expectedRevision: pegs.revision,
              patch: { [field(THINGS, 'count')]: '10' },
            });
            assert.equal(put.outcome, 'succeeded', JSON.stringify(put));
            assert.equal((await press(from)).outcome, 'succeeded');
            assert.equal((await quillons(from.recordId)).length, 1);
          },
        );

        await t.test(
          'a line that changes sides between two readings makes nothing',
          async () => {
            const from = await zibbet([
              ['Ladder', '1', 'lend'],
              ['Rope', '1', 'sell'],
            ]);
            const line = await world.read(THINGS, from.lines[0]!);
            // The first list is read, then the line goes to the second one,
            // then the second list is read: without a second look it would
            // stand in both.
            let read = 0;
            afterEachList = async () => {
              if (++read > 1) return;
              const moved = await world.invoke(`${THINGS}_update`, {
                recordId: line.recordId,
                expectedRevision: line.revision,
                patch: {
                  [field(THINGS, 'use')]: answer(THINGS, 'use', 'sell'),
                },
              });
              assert.equal(moved.outcome, 'succeeded');
            };
            try {
              await assert.rejects(
                press(from),
                /Something changed on this record while you were raising it/u,
              );
            } finally {
              afterEachList = undefined;
            }
            assert.equal(read, 3, 'the line moved between the readings');
            assert.equal((await quillons(from.recordId)).length, 0);
            assert.equal((await press(from)).outcome, 'succeeded');
            const [made] = await quillons(from.recordId);
            assert.deepEqual(
              [
                (await linesOf(LENT, made!.recordId)).length,
                (await linesOf(SOLD, made!.recordId)).length,
              ],
              [0, 2],
            );
          },
        );

        await t.test(
          'an answer that was added later refuses, on the record and on a line',
          async () => {
            const slow = await zibbet([], {
              pace: answer(ZIB, 'pace', 'dawdling'),
            });
            await assert.rejects(
              press(slow),
              /this record holds an answer that has none beside it/u,
            );
            const green = await zibbet([
              ['Rope', '1', 'sell', { shade: answer(THINGS, 'shade', 'red') }],
              ['Net', '1', 'sell', { shade: answer(THINGS, 'shade', 'green') }],
            ]);
            await assert.rejects(
              press(green),
              /Line 2 holds an answer that has none beside it/u,
            );
            for (const { recordId } of [slow, green])
              assert.equal((await quillons(recordId)).length, 0);
          },
        );

        await t.test('two presses at once make one record', async () => {
          const before = await all();
          const from = await zibbet(things, { helpers: ['Cy'] });
          const pressed = await Promise.allSettled([
            press(from),
            press(from, { actor: 'buyer' }),
            press(from),
          ]);
          assert.equal(
            pressed.filter(({ status }) => status === 'fulfilled').length,
            1,
          );
          for (const one of pressed)
            if (one.status === 'rejected')
              assert.match(String(one.reason), /already raised one/u);
          assert.deepEqual(await all(), {
            quillons: before.quillons + 1,
            lines: before.lines + 5,
          });
          await assert.rejects(press(from), /already raised one/u);
        });

        await t.test('the same press sent again answers the same', async () => {
          const from = await zibbet(things);
          const idempotencyKey = randomUUID();
          await press(from, { idempotencyKey });
          const before = await all();
          const again = await press(from, { idempotencyKey });
          assert.equal(again.outcome, 'succeeded');
          assert.deepEqual(await all(), before);
        });

        await t.test('a hundred lines in all, over all lists', async () => {
          const many = (count: number): readonly Thing[] =>
            Array.from({ length: count }, (_, k) => [
              `T${String(k)}`,
              '1',
              k % 2 ? 'lend' : 'sell',
            ]);
          const over = await zibbet(many(100), { helpers: ['Di'] });
          await assert.rejects(press(over), /more than 100 lines/u);
          assert.equal((await quillons(over.recordId)).length, 0);
          const full = await zibbet(many(99), { helpers: ['Ed'] });
          const at = performance.now();
          assert.equal((await press(full)).outcome, 'succeeded');
          t.diagnostic(
            `100 lines in three lists: ${String(Math.round(performance.now() - at))} ms`,
          );
        });

        await t.test('each part is closed by a word of its own', async () => {
          const plain = {
            addresses: undefined,
            answers: undefined,
            moments: undefined,
            lines: crew,
            moreLines: undefined,
          };
          const closed = async (target: object) =>
            (
              await w.pool.query<{ closed: boolean }>(
                'SELECT north_star_internal.staff_member_closed_part($1::jsonb) AS closed',
                [JSON.stringify(makeQuillon({ ...plain, ...target }))],
              )
            ).rows[0]!.closed;
          assert.equal(await closed({}), false, 'a button of before is not');
          const { target } = makeQuillon();
          for (const part of [
            { addresses: target.addresses },
            { answers: target.answers },
            { moreLines: [lent] },
            { lines: { ...crew, only: sold.only } },
            { kind: 'answers', button: MAKE, answers: target.answers },
          ])
            assert.equal(await closed(part), true, JSON.stringify(part));
        });

        await t.test(
          'it stays in the company of what it is made from',
          async () => {
            const company = await w.secondCompany();
            const from = await zibbet([['Ladder', '1', 'lend']], { company });
            assert.equal((await press(from)).outcome, 'succeeded');
            const seen = await world.list(`${N}query.${QUIL}_list`);
            const [made] = await quillons(from.recordId);
            assert.ok(
              !seen.some(({ recordId }) => recordId === made!.recordId),
              'the first company has none of it',
            );
            const { rows } = await w.pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM platform.docgen_raised_records
              WHERE source_record_id = $1 AND legal_entity_id = $2`,
              [from.recordId, company],
            );
            assert.equal(rows[0]!.n, 1);
          },
        );
      },
      quillonHouse([
        makeQuillon(),
        // Added after the button was made, without a partner.
        ...[
          [field(ZIB, 'pace'), 'Dawdling'],
          [field(THINGS, 'shade'), 'Green'],
        ].map(([enumField, option]) => ({
          kind: 'addChoice',
          enumField,
          option,
        })),
      ]),
    );
  },
);

test(
  'OUTSIDE-1-A5: one press for each linked record takes all lists of its own button',
  { timeout: 600_000 },
  async () => {
    await withTeaHouse(
      'button-lists-linked',
      async (w) => {
        const { zibbet, quillons, linesOf } = house(w);
        const gaffle = await w.world.create(GAFFLE, { name: 'Gaff' });
        const of = { links: { [link(ZIB, 'gaffle')]: gaffle.recordId } };
        const one = await zibbet(
          [
            [
              'Ladder',
              '1',
              'lend',
              { needed: moment('2027-03-04T08:30:00.000') },
            ],
            ['Rope', '1', 'sell', { shade: answer(THINGS, 'shade', 'red') }],
            ['Bell', '1', 'look_at'],
          ],
          {
            ...of,
            name: 'One',
            helpers: ['Ada'],
            pace: answer(ZIB, 'pace', 'quick'),
            spot,
          },
        );
        const two = await zibbet([['Tent', '1', 'sell']], {
          ...of,
          name: 'Two',
        });
        const done = await w.world.invoke('custom_gaffle_quillon_generate', {
          recordId: gaffle.recordId,
          expectedRevision: gaffle.revision,
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        assert.match(
          JSON.stringify(done.capabilityResult),
          /Made 2, one for each linked record.*1 line was left behind/u,
        );
        const counts = async (from: string) => {
          const [made] = await quillons(from);
          return Promise.all(
            [LENT, SOLD, CREW].map(
              async (list) => (await linesOf(list, made!.recordId)).length,
            ),
          );
        };
        assert.deepEqual(await counts(one.recordId), [1, 1, 1]);
        assert.deepEqual(await counts(two.recordId), [0, 1, 0]);
        const [made] = await quillons(one.recordId);
        const { values } = await w.world.read(QUIL, made!.recordId);
        assert.equal(
          values[field(QUIL, 'speed')],
          answer(QUIL, 'speed', 'fast'),
        );
        assert.equal((values[field(QUIL, 'site')] as Values).text, spot.text);
        const [lentOne] = await linesOf(LENT, made!.recordId);
        assert.equal(
          (lentOne![field(LENT, 'starts')] as Values).civil,
          '2027-03-04T08:30:00.000',
        );
      },
      quillonHouse(gaffles),
    );
  },
);
