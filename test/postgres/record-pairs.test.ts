// postgres-suite: postgres-594 (estimate 120 s)
/**
 * RECORD-FOLLOWS-2 on a database: two rules on one record type. Order A goes
 * out on 3 June and comes back on 10 June: one Job Out and one Job Back stand
 * in ONE list, and each is told apart by the button that made it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { RecordFollowsRefusal } from '../../packages/runtime/src/record-follows.js';
import { followsRelease, id, LINE } from '../helpers/record-follows-fixture.js';
import { followsWorld } from '../helpers/record-follows-world.js';
import { BACK, OUT, pairChain } from '../helpers/record-pairs-fixture.js';
import { jobsOf, told } from '../helpers/record-pairs-world.js';

const J3 = '2031-06-03';
const J10 = '2031-06-10';
const J12 = '2031-06-12';
const at = (civil: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
});

test('one list of jobs for both ways: each follows its own rule', async (t) => {
  await followsWorld(
    async (w) => {
      const order = async (name: string, out = J3, back = J10) => {
        const { recordId } = await w.add('order', {
          name,
          goes_out: out,
          comes_back: back,
        });
        const { read } = await w.move('order', recordId, 'confirm');
        return { recordId, read };
      };
      await t.test(
        'A: out on 3 June, back on 10 June; the stop on 12 June moves only the way back; called off, both are, unless begun',
        async () => {
          const { recordId, read } = await order('A');
          assert.deepEqual([...read].sort(), [
            'Job (Back) for 10 June 2031 is planned (Order “A”).',
            'Job (Out) for 3 June 2031 is planned (Order “A”).',
          ]);
          const [out, back] = await jobsOf(w, recordId);
          assert.deepEqual(told([out!, back!]), [
            `out planned ${J3}`,
            `back planned ${J10}`,
          ]);
          // One list has both; a second order stands between them by its days.
          await order('B', '2031-06-05', '2031-06-08');
          const listed = await w.world.list(id('query', 'job_list'));
          const days = listed
            .map(({ values }) => String(values[id('field', 'job_day')]))
            .sort();
          assert.deepEqual(days, [J3, '2031-06-05', '2031-06-08', J10]);

          const moved = await w.edit('order', recordId, { comes_back: J12 });
          assert.deepEqual(moved.read, [
            'Job (Back) “A” moves from 10 June 2031 to 12 June 2031 (Order “A”).',
          ]);
          assert.deepEqual(told(await jobsOf(w, recordId)), [
            `out planned ${J3}`,
            `back planned ${J12}`,
          ]);
          assert.deepEqual(
            (await jobsOf(w, recordId)).map((one) => one.recordId),
            [out!.recordId, back!.recordId],
            'the same two jobs',
          );
          const quoted = await w.move('order', recordId, 'back_to_quote');
          assert.equal(quoted.read.length, 2);
          assert.deepEqual(told(await jobsOf(w, recordId)), [
            `out not_needed ${J3}`,
            `back not_needed ${J12}`,
          ]);
          const again = await w.move('order', recordId, 'confirm');
          assert.deepEqual([...again.read].sort(), [
            'Job (Back) “A” is taken up again for 12 June 2031 (Order “A”).',
            'Job (Out) “A” is taken up again for 3 June 2031 (Order “A”).',
          ]);
          await w.move('job', out!.recordId, 'start');
          const begun = await w.move('order', recordId, 'back_to_quote');
          assert.deepEqual([...begun.read].sort(), [
            'Job (Back) “A” for 12 June 2031 is called off (Order “A”).',
            'Job (Out) “A” is started already, so it stays as it is, on 3 June 2031 (Order “A”).',
          ]);
          assert.deepEqual(told(await jobsOf(w, recordId)), [
            `out under_way ${J3}`,
            `back not_needed ${J12}`,
          ]);
        },
      );

      await t.test(
        'C: a job typed by hand never follows, also where nothing else stands; a corrected choice changes no rule',
        async () => {
          const { recordId } = await w.add('order', { name: 'C' });
          await w.move('order', recordId, 'confirm');
          const hand = await w.add(
            'job',
            { name: 'By hand', direction: BACK, day: '2031-06-20' },
            { order: recordId },
          );
          const given = await w.edit('order', recordId, { comes_back: J10 });
          assert.deepEqual(given.read, [
            'Job (Back) for 10 June 2031 is planned (Order “C”).',
          ]);
          const made = (await jobsOf(w, recordId)).find(
            (one) => one.recordId !== hand.recordId,
          )!;
          // Somebody corrects the choice: it stays the job of its rule.
          await w.edit('job', made.recordId, { direction: OUT });
          await w.edit('order', recordId, { comes_back: J12, goes_out: J3 });
          assert.deepEqual(told(await jobsOf(w, recordId)), [
            `out planned ${J3}`,
            `out planned ${J12}`,
            'back planned 2031-06-20',
          ]);
          const off = await w.edit('order', recordId, { comes_back: null });
          assert.deepEqual(off.read, [
            'Job (Back) “C” for 12 June 2031 is called off (Order “C”).',
          ]);
          assert.deepEqual(told(await jobsOf(w, recordId)), [
            `out planned ${J3}`,
            `out not_needed ${J12}`,
            'back planned 2031-06-20',
          ]);
        },
      );

      await t.test(
        'D: a job the first button made before it wrote a choice stays that button’s, and in nobody’s way',
        async () => {
          const { recordId } = await w.add('order', { name: 'D' });
          await w.move('order', recordId, 'confirm');
          await w.edit('order', recordId, { goes_out: J3 });
          const [out] = await jobsOf(w, recordId);
          // As 0274 wrote it: "all of the record".
          await w.admin.query(
            'ALTER TABLE platform.docgen_raised_records DISABLE TRIGGER docgen_raised_records_forward',
          );
          const { rowCount } = await w.admin.query(
            `UPDATE platform.docgen_raised_records SET source_table = '' WHERE target_record_id = $1`,
            [out!.recordId],
          );
          await w.admin.query(
            'ALTER TABLE platform.docgen_raised_records ENABLE TRIGGER docgen_raised_records_forward',
          );
          assert.equal(rowCount, 1);
          await w.edit('order', recordId, { comes_back: J10 });
          await w.edit('order', recordId, { goes_out: '2031-06-04' });
          assert.deepEqual(told(await jobsOf(w, recordId)), [
            'out planned 2031-06-04',
            `back planned ${J10}`,
          ]);
        },
      );

      await t.test('E: an exchange has a pair of its own', async () => {
        const { recordId } = await order('E');
        const exchange = await w.add(
          'exchange',
          { name: 'E, other one', day: '2031-06-06' },
          { order: recordId },
        );
        assert.equal(exchange.read.length, 2);
        assert.deepEqual(told(await jobsOf(w, exchange.recordId)).sort(), [
          'back planned 2031-06-06',
          'out planned 2031-06-06',
        ]);
        await w.edit('exchange', exchange.recordId, { day: '2031-06-07' });
        assert.deepEqual(told(await jobsOf(w, exchange.recordId)).sort(), [
          'back planned 2031-06-07',
          'out planned 2031-06-07',
        ]);
        assert.deepEqual(told(await jobsOf(w, recordId)), [
          `out planned ${J3}`,
          `back planned ${J10}`,
        ]);
      });

      await t.test(
        'L: each thing on an order has a pair of its own; taken off, both go with it, and one typed by hand holds it',
        async () => {
          const { recordId } = await w.add('order', { name: 'L' });
          const add = (name: string, number: string) =>
            w.add(
              LINE,
              { line_number: number, name, goes_out: J3, comes_back: J10 },
              { parent: recordId },
            );
          const [one, two] = [await add('L1', '1'), await add('L2', '2')];
          assert.equal(one.read.length, 2);
          await w.edit(LINE, two.recordId, { comes_back: J12 });
          assert.deepEqual(told(await jobsOf(w, one.recordId)), [
            `out planned ${J3}`,
            `back planned ${J10}`,
          ]);
          assert.deepEqual(told(await jobsOf(w, two.recordId)), [
            `out planned ${J3}`,
            `back planned ${J12}`,
          ]);
          const remove = async (line: string) =>
            w.press(id('operation', `${LINE}_archive`), {
              recordId: line,
              expectedRevision: (await w.stored(LINE, line)).revision,
            });
          const gone = await remove(one.recordId);
          assert.equal(gone.read.length, 2);
          assert.deepEqual(told(await jobsOf(w, one.recordId)), [
            `out not_needed ${J3}`,
            `back not_needed ${J10}`,
          ]);
          await w.add(
            'job',
            { name: 'By hand', day: '2031-06-20' },
            { line: two.recordId },
          );
          await assert.rejects(
            remove(two.recordId),
            (error: unknown) =>
              error instanceof RecordFollowsRefusal &&
              error.sentence.includes('stays, so the Line is not removed'),
          );
          assert.deepEqual(told(await jobsOf(w, two.recordId)), [
            `out planned ${J3}`,
            `back planned ${J12}`,
            'undefined planned 2031-06-20',
          ]);
        },
      );

      await t.test(
        'V: a visit at an hour: the trip gets it, moves by the hour, and stays where somebody planned it',
        async () => {
          const visit = await w.add('visit', {
            name: 'V',
            picked_up: at('2031-06-03T09:00'),
            brought_back: at('2031-06-10T16:30'),
          });
          assert.deepEqual([...visit.read].sort(), [
            'Trip (Back) for 10 June 2031, 16:30 is planned (Visit “V”).',
            'Trip (Out) for 3 June 2031, 09:00 is planned (Visit “V”).',
          ]);
          assert.deepEqual(told(await jobsOf(w, visit.recordId, 'trip')), [
            'out planned 2031-06-03T09:00',
            'back planned 2031-06-10T16:30',
          ]);
          const later = await w.edit('visit', visit.recordId, {
            brought_back: at('2031-06-10T17:00'),
          });
          assert.deepEqual(later.read, [
            'Trip (Back) “V” moves from 10 June 2031, 16:30 to 10 June 2031, 17:00 (Visit “V”).',
          ]);
          const [out] = await jobsOf(w, visit.recordId, 'trip');
          await w.edit('trip', out!.recordId, { at: at('2031-06-03T11:00') });
          const kept = await w.edit('visit', visit.recordId, {
            picked_up: at('2031-06-03T10:00'),
          });
          assert.deepEqual(kept.read, [
            'Trip (Out) “V” is on 3 June 2031, 11:00, not on 3 June 2031, 09:00, so it stays there (Visit “V”). Change its day on its own page.',
          ]);
        },
      );
    },
    'record-pairs',
    followsRelease(pairChain()),
  );
});
