// postgres-suite: postgres-852 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: a rule of the company's own on every line. What it reads is
 * a part of what the person said yes to: a change of that alone, between the
 * look and the press, is said and nothing is made.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  doubtWords,
  type RecordWithLinesLook,
  type RecordWithLinesReady,
} from '../../packages/runtime/src/record-with-lines.js';
import {
  festivalRelease,
  KITES,
  kites,
  mostPieces,
  of,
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
