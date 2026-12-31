// postgres-suite: postgres-754 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: a rule of the company's own on every line. What it reads is
 * a part of what the person said yes to: a change of that alone, between the
 * look and the press, is said and nothing is made. So is every link the design
 * fills in by itself, and a moment is taken whole or not at all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  doubtWords,
  filledWords,
  thereWords,
  type RecordWithLinesLook,
  type RecordWithLinesReady,
} from '../../packages/runtime/src/record-with-lines.js';
import {
  FESTIVAL,
  festivalRelease,
  keepers,
  KITES,
  kites,
  MAKER,
  mostPieces,
  of,
  STALLS,
  stalls,
  withFestival,
} from '../helpers/given-record-world.js';

const ready = (found: RecordWithLinesLook): RecordWithLinesReady => {
  assert.equal(found.status, 'ready', JSON.stringify(found).slice(0, 2000));
  return found as RecordWithLinesReady;
};

test('a record with its lines, and a rule on every line', async (t) => {
  await withFestival(
    async (w) => {
      let maker = await w.add('custom_kite_maker', {
        name: 'Breeze Works',
        code: 'BW',
        usual_price: '11.5',
        most_pieces: '1000',
      });
      const makes = async (most: string) => {
        maker = await w.edit(
          'custom_kite_maker',
          maker,
          { most_pieces: most },
          'manager',
        );
      };
      const lines = (count: number) => [
        {
          entityId: KITES,
          rows: kites(count).map((row) => ({
            ...row,
            links: { [of(KITES, 'relation', 'maker')]: 'BW' },
          })),
        },
      ];
      await w.counts();

      await t.test('what a rule reads is a part of the yes', async () => {
        const request = w.ask({ lines: lines(20) });
        const first = ready(await w.look(request));
        // It would come out the same, and yet it is not what was read.
        await makes('900');
        const press = await w.make(request, first.seen);
        assert.ok(press.status === 'changed', JSON.stringify(press));
        assert.equal(press.rules, true);
        // Now the rule refuses the lines above eighteen, each by its number.
        await makes('18');
        const refused = await w.make(request, press.now.seen);
        assert.ok(refused.status === 'doubts', JSON.stringify(refused));
        assert.deepEqual(refused.doubts.map(doubtWords), [
          'Line 19 of Kites, Pieces: The maker does not make so many.',
          'Line 20 of Kites, Pieces: The maker does not make so many.',
        ]);
        assert.deepEqual(await w.counts(), [0, 0, 0]);
        await makes('1000');
      });

      await t.test('five hundred lines with a rule on each', async () => {
        const request = w.ask({ lines: lines(500) });
        let at = performance.now();
        const seen = ready(await w.look(request));
        const looked = performance.now() - at;
        at = performance.now();
        const made = await w.make(request, seen.seen);
        t.diagnostic(
          `500 lines with a rule each: look ${String(Math.round(looked))} ms, press ${String(Math.round(performance.now() - at))} ms`,
        );
        assert.equal(made.status, 'made', JSON.stringify(made).slice(0, 900));
      });
    },
    festivalRelease([mostPieces]),
  );
});

test('what the design fills in, and a moment on the clock of the place', async (t) => {
  await withFestival(async (w) => {
    const keeper = async (name: string) =>
      (await w.add('custom_kite_keeper', { name })).recordId;
    const [ana, ben] = [await keeper('Ana Invented'), await keeper('Ben Made')];
    const maker = await w.add(
      'custom_kite_maker',
      { name: 'Breeze Works', code: 'BW' },
      { usual_keeper: ana },
    );
    // Nobody may change this link on a saved maker here, so it is changed where
    // it is kept, as a company that may change it would leave it.
    const usual = async (target: string) => {
      const { rowCount } = await w.f.pool.query(
        `UPDATE north_star_module.${physicalNameFor('table', MAKER)}
            SET ${physicalNameFor('column', `${of(MAKER, 'relation', 'usual_keeper')}/target-record-id`)} = $2
          WHERE record_id = $1`,
        [maker.recordId, target],
      );
      assert.equal(rowCount, 1);
    };
    const name = { [of(FESTIVAL, 'field', 'name')]: 'Harbour kites' };
    const host = { [of(FESTIVAL, 'relation', 'host')]: 'BW' };
    const made = { [of(KITES, 'relation', 'maker')]: 'BW' };
    const HEAD_KEEPER = of(FESTIVAL, 'relation', 'keeper');
    const lines = (...links: Record<string, string>[]) => [
      {
        entityId: KITES,
        rows: kites(links.length).map((row, i) => ({
          ...row,
          links: links[i]!,
        })),
      },
    ];
    const cells = (one: RecordWithLinesReady['record'], column: string) =>
      one.cells.filter((cell) => cell.column === column).map((c) => c.value);
    await w.counts();

    await t.test(
      'a link the design fills in is read, and is in the yes',
      async () => {
        const request = w.ask({
          values: name,
          links: host,
          lines: lines(made, {}, made),
        });
        const first = ready(await w.look(request));
        assert.deepEqual(cells(first.record, 'Keeper'), ['Ana Invented']);
        assert.deepEqual(
          first.lines[0]!.rows.map((row) => cells(row, 'Keeper')),
          [['Ana Invented'], [], ['Ana Invented']],
        );
        assert.deepEqual(filledWords(first), ['Keeper', 'Keeper (Kites 1, 3)']);
        // Another keeper before the press: nothing is made, and it is read again.
        const before = await w.counts();
        await usual(ben);
        const press = await w.make(request, first.seen);
        assert.ok(press.status === 'changed', JSON.stringify(press));
        assert.equal(press.rules, undefined);
        assert.deepEqual(cells(press.now.record, 'Keeper'), ['Ben Made']);
        assert.deepEqual(await w.counts(), before);
        const done = await w.make(request, press.now.seen);
        assert.equal(done.status, 'made', JSON.stringify(done));
        await usual(ana);
      },
    );

    await t.test('a given link stays, and ours stands beside it', async () => {
      const request = w.ask({
        values: name,
        links: { ...host, [HEAD_KEEPER]: 'Ben Made' },
        lines: lines(
          { ...made, [of(KITES, 'relation', 'keeper')]: 'Ben Made' },
          { ...made, [of(KITES, 'relation', 'keeper')]: 'Ana Invented' },
        ),
      });
      const seen = ready(await w.look(request));
      assert.deepEqual(
        seen.differs.map(({ line, column, given, ours, kept }) => [
          line,
          column,
          given,
          ours,
          kept,
        ]),
        [
          [null, 'Keeper', 'Ben Made', 'Ana Invented', 'given'],
          [1, 'Keeper', 'Ben Made', 'Ana Invented', 'given'],
        ],
      );
      assert.deepEqual(filledWords(seen), []);
      const done = await w.make(request, seen.seen);
      assert.equal(done.status, 'made', JSON.stringify(done));
      // The same form with another keeper: that link is named.
      const other = await w.look({
        ...request,
        links: { ...host, [HEAD_KEEPER]: 'Ana Invented' },
      });
      assert.ok(other.status === 'there', JSON.stringify(other));
      assert.equal(
        thereWords(other),
        'This was made already, from other values: Kite festival Harbour kites. Keeper: given Ana Invented, there Ben Made. Nothing was made or changed now.',
      );
    });

    await t.test(
      'one line without an answer of ours hides no other',
      async () => {
        const keeper = { [of(STALLS, 'relation', 'keeper')]: 'Ben Made' };
        const seen = ready(
          await w.look(
            w.ask({
              values: name,
              lines: [
                {
                  entityId: STALLS,
                  rows: stalls(3).map((row, i) => ({
                    ...row,
                    links: {
                      ...keeper,
                      // The second has no host, so nothing could be filled in.
                      ...(i !== 1 && {
                        [of(STALLS, 'relation', 'host')]: 'BW',
                      }),
                    },
                  })),
                },
              ],
            }),
          ),
        );
        assert.deepEqual(
          seen.differs.map(({ line, given, ours }) => [line, given, ours]),
          [
            [1, 'Ben Made', 'Ana Invented'],
            [3, 'Ben Made', 'Ana Invented'],
          ],
        );
      },
    );

    await t.test('a moment is taken whole, or it is a doubt', async () => {
      const at = (opens: unknown) =>
        w.look(
          w.ask({
            values: {
              ...name,
              [of(FESTIVAL, 'field', 'opens')]: opens as string,
            },
            lines: lines({}),
          }),
        );
      for (const zoned of [
        '2026-12-10T15:00:00Z',
        '2026-12-10T15:00-06:00',
        '2026-12-10T15:00:00.000+02:00',
        '2026-12-10',
        '2026-02-30T09:00',
      ]) {
        const found = await at(zoned);
        assert.ok(found.status === 'doubts', `${zoned} was taken`);
        assert.equal(found.doubts.length, 1);
        assert.match(
          doubtWords(found.doubts[0]!),
          /^Opens: .*on the clock of the place itself, without “Z”/u,
        );
      }
      for (const [typed, shown] of [
        ['2026-12-10T09:00', '2026-12-10 09:00'],
        ['2026-12-10T09:00:00', '2026-12-10 09:00'],
        ['2026-12-10T09:00:30', '2026-12-10 09:00:30'],
      ])
        assert.deepEqual(cells(ready(await at(typed)).record, 'Opens'), [
          shown,
        ]);
      // An hour the clock skips is the create's own refusal, in its words.
      const skipped = await at('2026-03-08T02:30');
      assert.ok(skipped.status === 'doubts', JSON.stringify(skipped));
      assert.match(
        doubtWords(skipped.doubts[0]!),
        /^Opens: .*the clocks skip that time/u,
      );
      // The same moment sent again is no other value.
      const request = w.ask({
        values: {
          ...name,
          [of(FESTIVAL, 'field', 'opens')]: '2026-12-10T09:00',
        },
        lines: lines({}),
      });
      const done = await w.make(request, ready(await w.look(request)).seen);
      assert.equal(done.status, 'made', JSON.stringify(done));
      const other = await w.look({
        ...request,
        values: {
          ...request.values,
          [of(FESTIVAL, 'field', 'name')]: 'Another',
        },
      });
      assert.ok(other.status === 'there');
      assert.deepEqual(
        other.other?.differs.map(({ column }) => column),
        ['Name'],
      );
    });
  }, festivalRelease(keepers()));
});
